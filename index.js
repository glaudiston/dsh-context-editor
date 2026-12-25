/**
 * Host half of the session context editor bundle.
 *
 * Owns one Cordis Service (`contextEditor`) that inspects the open session's
 * model-visible surface — per-node sizes from @deepseek-ai/dsh-token-meter
 * plus total context pressure — and applies user edits as surface operations
 * of the session itself: a positional `replace` appended to the session log,
 * which keeps tool-call pairing, the system node, and compaction boundaries
 * intact and records the edit durably in the session history.
 *
 * The service is discovered by the Typert Gateway through its source-mode
 * binding and prototype method markers (no generated wire artifact needed);
 * the browser module of this package mounts the matching client contribution.
 */
import { Service } from '@deepseek-ai/cordis'
import { randomUUID } from 'node:crypto'

/** Prototype marker key read by the Gateway's source-mode discovery. */
const REMOTE_METHOD_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods'

/** Characters of node text shown as a preview excerpt. */
const EXCERPT_CHARS = 200

/** Instruction that turns the selected nodes into a resume-ready checkpoint. */
const COMPACT_INSTRUCTION = [
  'You are compacting the earlier part of an AI coding assistant conversation into a single checkpoint so the work can continue with no loss of essential context.',
  'Write a terse, structured summary in the same language as the conversation. Preserve: the user goals and evolving requests, key decisions and their reasons, important file paths and code, the current state and next steps, and any constraints or preferences the user stated.',
  'Output only the summary text, with no preamble.',
].join('\n')

/** The message object carried by a surface event, for either data shape. */
function messageOf(event) {
  const data = event.data
  if (data === null || typeof data !== 'object') return undefined
  return event.type === 'user/message' ? data : data.message
}

/** Concatenated text of one message's text blocks. */
function textOfMessage(message) {
  if (message === undefined || !Array.isArray(message.content)) return ''
  let text = ''
  for (const block of message.content) {
    if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      text += block.text
    }
  }
  return text
}

/** Whether one message carries provider tool calls that need paired results. */
function hasToolCall(message) {
  if (message === undefined || !Array.isArray(message.content)) return false
  return message.content.some(block => block !== null && typeof block === 'object' && block.type === 'tool-call')
}

// Fixed-density token estimation mirroring @deepseek-ai/dsh-token-meter's
// estimate.ts (CHARS_PER_TOKEN=4, BLOCK_OVERHEAD=4, ROLE_OVERHEAD=4). The
// context-pressure fold prices surface content with this exact estimator, so
// compaction budgets and shadow prices must use it too — route or text-only
// prices undercount tool-call arguments and reasoning blocks and let a run
// swallow far more than its 50% budget.
const CHARS_PER_TOKEN = 4
const BLOCK_OVERHEAD = 4
const ROLE_OVERHEAD = 4

/** Heuristic price of one message's content blocks (fixed-density estimator). */
function priceBlocks(blocks) {
  let tokens = 0
  for (const block of blocks ?? []) {
    if (block === null || typeof block !== 'object') continue
    if (block.type === 'text' || block.type === 'reasoning') {
      tokens += Math.ceil((block.text ?? '').length / CHARS_PER_TOKEN) + BLOCK_OVERHEAD
    } else if (block.type === 'tool-call') {
      tokens += Math.ceil((block.name ?? '').length / CHARS_PER_TOKEN)
        + Math.ceil((block.arguments ?? '').length / CHARS_PER_TOKEN)
        + BLOCK_OVERHEAD
    } else {
      tokens += BLOCK_OVERHEAD + Math.ceil(JSON.stringify(block).length / CHARS_PER_TOKEN)
    }
  }
  return tokens
}

/** Heuristic price of one model-visible message, system role included. */
function priceMessage(message) {
  if (message === undefined || !Array.isArray(message?.content)) return 0
  if (message.role === 'system') {
    let characters = 0
    for (const block of message.content) {
      const text = block?.type === 'text' ? (block.text ?? '').trim() : JSON.stringify(block ?? null)
      if (text.length === 0) continue
      if (characters > 0) characters += 2
      characters += text.length
    }
    return characters === 0 ? 0 : Math.ceil(characters / CHARS_PER_TOKEN) + ROLE_OVERHEAD
  }
  return priceBlocks(message.content) + ROLE_OVERHEAD
}

/** Non-negative safe integer guard for slice bounds. */
function readBound(value, field) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`context editor: ${field} must be a non-negative integer`)
  }
  return value
}

/**
 * Session context inspection and surface-edit service. Methods stay JSON in
 * and JSON out so the Gateway's source-mode codecs pass them unchanged.
 */
class ContextEditor extends Service {
  constructor(ctx) {
    super(ctx, 'contextEditor')
    // Visible binding consumed by the Gateway's source-mode discovery.
    this.typertRemote = Object.freeze({ service: this, serviceKey: 'contextEditor', namespace: 'contextEditor' })
  }

  /** @returns the live session, or a stable failure when it is not open. */
  resolveSession(sessionId) {
    const sessions = this.ctx.get('sessions')
    const session = sessions === undefined ? undefined : sessions.get(sessionId)
    if (session === undefined) {
      throw new Error(`context editor: session "${String(sessionId)}" is not live; open it in the chat first`)
    }
    return session
  }

  /** @returns the token-meter service when this deployment loads it. */
  meter() {
    return this.ctx.get('tokenMeter')
  }

  /**
   * Decide whether one surface event may be edited, and why not.
   * @param event - current surface event.
   * @returns the editability verdict with a stable reason code.
   */
  classify(event) {
    if (event.type === 'system/message') return { editable: false, reason: 'system-node' }
    if (event.type === 'tool/result') return { editable: false, reason: 'tool-result' }
    if (event.type !== 'user/message' && event.type !== 'assistant/message') {
      return { editable: false, reason: 'node-type' }
    }
    const message = messageOf(event)
    if (hasToolCall(message)) return { editable: false, reason: 'tool-call' }
    const source = message?.source
    if (source !== null && typeof source === 'object' && source.kind === 'compact-checkpoint') {
      return { editable: false, reason: 'compaction-checkpoint' }
    }
    return { editable: true, reason: undefined }
  }

  /**
   * Build one inspection snapshot of the session surface.
   * @param session - live session to read.
   * @returns plain JSON snapshot with pressure summary and node rows.
   */
  buildSnapshot(session) {
    const surface = session.surface
    const meter = this.meter()
    const measurement = meter === undefined ? undefined : meter.measure(session)
    const tokensBySeq = new Map((measurement?.nodes ?? []).map(node => [node.seq, node]))
    const nodes = []
    for (const [index, seq] of surface.nodes.entries()) {
      const event = session.eventAt(seq)
      if (event === undefined) continue
      const message = messageOf(event)
      const text = textOfMessage(message)
      const measured = tokensBySeq.get(seq)
      const classification = this.classify(event)
      nodes.push({
        seq,
        index,
        type: event.type,
        role: message?.role ?? event.type,
        chars: text.length,
        pricedTokens: priceMessage(message),
        tokens: measured?.tokens ?? null,
        heuristicTokens: measured?.heuristicTokens ?? null,
        excerpt: text.length <= EXCERPT_CHARS ? text : `${text.slice(0, EXCERPT_CHARS)}…`,
        editable: classification.editable,
        reason: classification.reason ?? null,
      })
    }
    const pressure = meter === undefined ? {} : meter.contextPressure(session)
    return {
      sessionId: session.id,
      pressure: {
        pressureTokens: pressure.pressureTokens ?? null,
        projectedTokens: pressure.projectedTokens ?? null,
        contextWindow: pressure.contextWindow ?? null,
        totalTokens: measurement?.totalTokens ?? null,
        surfaceTokens: measurement?.surfaceTokens ?? null,
      },
      nodes,
    }
  }

  /**
   * Read one session's context nodes and total pressure.
   * @param sessionId - live session to inspect.
   * @param signal - caller cancellation.
   * @returns the inspection snapshot.
   */
  async inspect(sessionId, signal) {
    signal?.throwIfAborted?.()
    return this.buildSnapshot(this.resolveSession(sessionId))
  }

  /**
   * Apply one node edit as a positional replacement appended to the session.
   * @param sessionId - live session to edit.
   * @param edit - `{ seq, mode, headChars, tailChars, text }` edit request.
   * @param signal - caller cancellation.
   * @returns the replacement event seq and character counts.
   */
  async applyEdit(sessionId, edit, signal) {
    signal?.throwIfAborted?.()
    if (edit === null || typeof edit !== 'object') throw new Error('context editor: edit must be an object')
    const session = this.resolveSession(sessionId)
    const seq = edit.seq
    if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) {
      throw new Error('context editor: seq must be a non-negative integer')
    }
    if (!session.surface.nodes.includes(seq)) {
      throw new Error('context editor: node is no longer on the session surface; refresh the panel and try again')
    }
    const event = session.eventAt(seq)
    if (event === undefined) throw new Error('context editor: node event is missing')
    const classification = this.classify(event)
    if (!classification.editable) {
      throw new Error(`context editor: node ${seq} cannot be edited (${classification.reason})`)
    }
    const text = textOfMessage(messageOf(event))
    let next
    if (edit.mode === 'slice') {
      const head = readBound(edit.headChars, 'headChars')
      const tail = readBound(edit.tailChars, 'tailChars')
      if (head + tail > text.length) {
        throw new Error('context editor: kept characters exceed the node text; refresh the panel and try again')
      }
      next = head === 0 ? text.slice(text.length - tail) : text.slice(0, head) + (tail === 0 ? '' : text.slice(text.length - tail))
    } else if (edit.mode === 'replace') {
      if (typeof edit.text !== 'string') throw new Error('context editor: replace mode requires text')
      next = edit.text
    } else {
      throw new Error(`context editor: unknown edit mode "${String(edit.mode)}"`)
    }
    // Cite every earlier source event of the replaced node plus the node itself,
    // so the replacement keeps the lineage the surface already recorded.
    const cited = [...new Set([...(Array.isArray(event.sourceEventSeqs) ? event.sourceEventSeqs : []), seq])]
    const appended = session.append('user/message', {
      id: randomUUID(),
      role: 'user',
      content: [{ type: 'text', text: next }],
      source: { kind: 'user' },
    }, {
      surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq },
      sourceEventSeqs: cited,
    })
    return {
      seq: appended.seq,
      replacedSeq: seq,
      charsBefore: text.length,
      charsAfter: next.length,
    }
  }

  /**
   * The full text of one editable node. The panel loads it on demand when
   * its editor opens: the inspect snapshot carries only a short excerpt,
   * and replacing a node's text needs the whole of it.
   * @param sessionId - live session to edit.
   * @param seq - surface sequence of the node.
   * @param signal - caller cancellation.
   * @returns the node's full text.
   */
  async nodeText(sessionId, seq, signal) {
    signal?.throwIfAborted?.()
    if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) {
      throw new Error('context editor: seq must be a non-negative integer')
    }
    const session = this.resolveSession(sessionId)
    if (!session.surface.nodes.includes(seq)) {
      throw new Error('context editor: node is no longer on the session surface; refresh the panel and try again')
    }
    const event = session.eventAt(seq)
    if (event === undefined) throw new Error('context editor: node event is missing')
    const classification = this.classify(event)
    if (!classification.editable) {
      throw new Error(`context editor: node ${seq} cannot be edited (${classification.reason})`)
    }
    return { seq, text: textOfMessage(messageOf(event)) }
  }

  /**
   * Compact the oldest run of context nodes into one summarized node.
   *
   * Reads at most half of the session's context window of node text — the
   * whole conversation may not fit the model at once — asks the session's
   * routed model for a condensed checkpoint, and replaces the run with a
   * single positional `replace`, so the nodes after it stay in place and the
   * surface remains valid. The leading system node is never touched.
   * @param sessionId - live session to compact.
   * @param signal - caller cancellation.
   * @returns the replacement event seq, the shadowed range, and the projected
   *   context-pressure tokens before and after the compaction.
   */
  async compact(sessionId, signal) {
    signal?.throwIfAborted?.()
    const session = this.resolveSession(sessionId)
    const llm = this.ctx.get('llm')
    if (llm === undefined) throw new Error('context editor: the llm service is not available; cannot summarize')
    const header = session.requestHeader()
    const provider = header?.config?.provider
    const model = header?.config?.model
    if (typeof provider !== 'string' || provider.length === 0 || typeof model !== 'string' || model.length === 0) {
      throw new Error('context editor: the session has no routed provider/model yet; send one message first')
    }
    const snapshot = this.buildSnapshot(session)
    const contextWindow = snapshot.pressure.contextWindow
    if (typeof contextWindow !== 'number' || contextWindow <= 0) {
      throw new Error('context editor: the session exposes no context window; cannot bound compaction')
    }
    const nodes = snapshot.nodes
    // The leading system node is protected context; start after it.
    let startIdx = 0
    while (startIdx < nodes.length && nodes[startIdx].type === 'system/message') startIdx += 1
    if (startIdx >= nodes.length) throw new Error('context editor: there are no context nodes to compact')
    // Read the oldest nodes while they fit within half the context window,
    // priced with the same fixed estimator the pressure fold uses.
    const budget = Math.floor(contextWindow * 0.5)
    const costOf = node => node.pricedTokens ?? Math.ceil(node.chars / 4)
    let endIdx = startIdx
    let used = 0
    while (endIdx < nodes.length) {
      const cost = costOf(nodes[endIdx])
      if (used + cost > budget && endIdx > startIdx) break
      used += cost
      endIdx += 1
    }
    // Never split a tool call from its results: walk the end back past any
    // tool-call-bearing node so the compacted run stays a valid surface.
    while (endIdx > startIdx + 1) {
      const event = session.eventAt(nodes[endIdx - 1].seq)
      if (event === undefined || !hasToolCall(messageOf(event))) break
      endIdx -= 1
    }
    if (endIdx <= startIdx) throw new Error('context editor: the oldest nodes cannot be compacted safely; refresh and try again')
    // Every surface node in the run is shadowed by the replacement, whether or
    // not its event resolves here; all of them must be named as sources.
    const runNodes = nodes.slice(startIdx, endIdx)
    const shadowedSeqs = runNodes.map(node => node.seq)
    const shadowedTokenCount = runNodes.reduce((total, node) => total + (node.pricedTokens ?? 0), 0)
    // Build a role-labelled transcript of the run for the summarizer.
    const lines = []
    for (const node of runNodes) {
      const event = session.eventAt(node.seq)
      if (event === undefined) continue
      const message = messageOf(event)
      const text = textOfMessage(message)
      if (text.trim().length === 0) continue
      lines.push(`[${message?.role ?? node.role ?? event.type}] ${text}`)
    }
    if (lines.length === 0) throw new Error('context editor: the selected nodes carry no text to summarize')
    const options = {
      provider,
      model,
      sessionId: session.id,
      messages: [{
        role: 'user',
        content: [{ type: 'text', text: `${COMPACT_INSTRUCTION}\n\n--- Conversation to compact ---\n\n${lines.join('\n\n')}\n--- end ---` }],
      }],
      ...(signal === undefined ? {} : { signal }),
    }
    let summary = ''
    for await (const chunk of llm.stream(options)) {
      if (chunk.type === 'text-delta') summary += chunk.text
    }
    summary = summary.trim()
    if (summary.length === 0) throw new Error('context editor: the model produced no summary text')
    const summaryMessage = { role: 'user', content: [{ type: 'text', text: summary }] }
    const summaryTokens = priceMessage(summaryMessage)
    if (summaryTokens >= shadowedTokenCount) {
      throw new Error(`context editor: the summary (${summaryTokens} tokens) is not smaller than the compacted run (${shadowedTokenCount} tokens); nothing to gain`)
    }
    const startSeq = nodes[startIdx].seq
    const endSeq = nodes[endIdx - 1].seq
    // Shadow-price protocol: the context-pressure fold prices a surface replace
    // only from the metering event immediately before it (compaction/summary or
    // compaction/prune). Without this event the replacement folds with zero
    // delta and the pressure meter never moves, no matter how much context the
    // replace shadows. The claim must name the replace's exact range.
    // Durable open/close bracket: the session log validator (v4 relationships)
    // requires every compaction/summary to have a matching compaction/start
    // (same compactionId, turn equal to the open turn at that log position),
    // closed by one compaction/end. Emitting the summary alone corrupts the
    // log on load ("compaction/summary has no matching compaction/start").
    const compactionId = randomUUID()
    let openTurn = null
    try {
      for (const e of session.snapshotEvents()) {
        if (e.type === 'turn/start') openTurn = e.data.turn
        else if (e.type === 'turn/end') openTurn = null
      }
    } catch { openTurn = null }
    session.append('compaction/start', { compactionId, turn: openTurn })
    const metered = session.append('compaction/summary', {
      compactionId,
      summary: [{ type: 'text', text: summary }],
      shadowedRange: { start: startSeq, end: endSeq },
      shadowedSeqs,
      shadowedTokenCount,
      provider,
      model,
      rawOutput: [{ type: 'text', text: summary }],
      llmStreamCall: true,
    })
    const appended = session.append('user/message', {
      id: randomUUID(),
      role: 'user',
      content: [{ type: 'text', text: summary }],
      source: { kind: 'user' },
    }, {
      surfaceOp: { op: 'replace', startSeq, endSeq },
      sourceEventSeqs: [metered.seq, ...shadowedSeqs],
    })
    session.append('compaction/end', { compactionId, turn: openTurn })
    const pressureAfter = this.meter()?.contextPressure(session) ?? {}
    return {
      seq: appended.seq,
      replacedSeqs: shadowedSeqs,
      replacedCount: shadowedSeqs.length,
      charsAfter: summary.length,
      shadowedTokenCount,
      summaryTokens,
      projectedBefore: snapshot.pressure.projectedTokens ?? null,
      projectedAfter: pressureAfter.projectedTokens ?? null,
    }
  }
}

// Source-mode method markers for the Gateway discovery; mirrors what the
// `@Remote` decorator stores for compiled services.
Object.defineProperty(ContextEditor.prototype, REMOTE_METHOD_DESCRIPTOR, {
  configurable: true,
  value: Object.freeze({
    version: 1,
    methods: Object.freeze([
      Object.freeze({ method: 'inspect', invocation: Object.freeze({ kind: 'direct' }) }),
      Object.freeze({ method: 'applyEdit', invocation: Object.freeze({ kind: 'direct' }) }),
      Object.freeze({ method: 'nodeText', invocation: Object.freeze({ kind: 'direct' }) }),
      Object.freeze({ method: 'compact', invocation: Object.freeze({ kind: 'direct' }) }),
    ]),
  }),
})

export default ContextEditor