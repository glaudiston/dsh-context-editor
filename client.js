/**
 * Browser half of the session context editor bundle.
 *
 * Registers one right-sidebar tab kind that lists the open session's context
 * nodes (size in tokens/characters plus the total context pressure on top)
 * and edits them through the Host `contextEditor` service mounted here. The
 * service applies every edit as a positional replacement appended to the
 * session log, so tool-call pairing, the system node, and compaction
 * boundaries survive and the edit is recorded in the session history.
 *
 * Teardown is owned by this module: the auto-open subscription stops first,
 * then only this plugin's own tabs are closed, and the slot/type
 * registrations unwind with the fiber.
 */
window.__ModuleLoader__.load({
  id: '@dsh-local/view-9ec7862a-aa7a-4d22-ac1e-c4337b56bc2d',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useRef } = React

    const PACKAGE = '@dsh-local/view-9ec7862a-aa7a-4d22-ac1e-c4337b56bc2d'
    const NS = 'contextEditor'
    const KIND = 'context-editor'

    /** Plugin-owned dictionaries; routed through the Client locale service. */
    const dictionaries = {
      en: {
        'tab.title': 'Session context',
        'tab.description': 'Lists the open session\u2019s context nodes with their sizes and lets you slice or replace node text through the session history.',
        'pressure.title': 'Context pressure',
        'pressure.estimate': 'Estimated context',
        'pressure.unavailable': 'Pressure unavailable',
        'pressure.of': 'of the context window',
        'nodes.title': 'Context nodes',
        'refresh': 'Refresh',
        'compact': 'Compact',
        'compact.busy': 'Compacting…',
        'compact.done': 'Older context compacted into one checkpoint',
        'compact.pressure': 'projected context',
        'loading': 'Loading context\u2026',
        'failed': 'Could not read the session context',
        'retry': 'Retry',
        'empty': 'No context nodes yet',
        'tokens': 'tokens',
        'chars': 'chars',
        'edit': 'Edit',
        'cancel': 'Cancel',
        'apply': 'Apply',
        'applying': 'Applying\u2026',
        'mode.slice': 'Slice',
        'mode.replace': 'Replace',
        'slice.head': 'Keep from the start (characters)',
        'slice.tail': 'Keep from the end (characters)',
        'slice.over': 'The kept characters exceed the node text',
        'replace.placeholder': 'Edit the text kept for this node',
        'replace.loading': 'Loading node text\u2026',
        'preview.kept': 'Kept',
        'preview.savings': 'Estimated savings',
        'applied': 'Edit applied to the session history',
        'reason.systemNode': 'system node (protected)',
        'reason.toolResult': 'tool result (call pairing)',
        'reason.toolCall': 'carries tool calls (call pairing)',
        'reason.compactionCheckpoint': 'compaction checkpoint',
        'reason.nodeType': 'not editable',
        'readOnly': 'read-only',
      },
      pt: {
        'tab.title': 'Contexto da sess\u00e3o',
        'tab.description': 'Lista os n\u00f3s do contexto da sess\u00e3o aberta com seus tamanhos e permite fatiar ou substituir o texto dos n\u00f3s pelo hist\u00f3rico da sess\u00e3o.',
        'pressure.title': 'Press\u00e3o de contexto',
        'pressure.estimate': 'Contexto estimado',
        'pressure.unavailable': 'Press\u00e3o indispon\u00edvel',
        'pressure.of': 'da janela de contexto',
        'nodes.title': 'N\u00f3s do contexto',
        'refresh': 'Atualizar',
        'compact': 'Compactar',
        'compact.busy': 'Compactando…',
        'compact.done': 'Contexto antigo compactado em um único checkpoint',
        'compact.pressure': 'contexto projetado',
        'loading': 'Carregando contexto\u2026',
        'failed': 'N\u00e3o foi poss\u00edvel ler o contexto da sess\u00e3o',
        'retry': 'Tentar de novo',
        'empty': 'Ainda n\u00e3o h\u00e1 n\u00f3s de contexto',
        'tokens': 'tokens',
        'chars': 'caracteres',
        'edit': 'Editar',
        'cancel': 'Cancelar',
        'apply': 'Aplicar',
        'applying': 'Aplicando\u2026',
        'mode.slice': 'Fatiar',
        'mode.replace': 'Substituir',
        'slice.head': 'Manter do in\u00edcio (caracteres)',
        'slice.tail': 'Manter do fim (caracteres)',
        'slice.over': 'Os caracteres mantidos excedem o texto do n\u00f3',
        'replace.placeholder': 'Edite o texto mantido para este n\u00f3',
        'replace.loading': 'Carregando o texto do n\u00f3\u2026',
        'preview.kept': 'Mantido',
        'preview.savings': 'Economia estimada',
        'applied': 'Edi\u00e7\u00e3o aplicada ao hist\u00f3rico da sess\u00e3o',
        'reason.systemNode': 'n\u00f3 de sistema (protegido)',
        'reason.toolResult': 'resultado de ferramenta (pareamento)',
        'reason.toolCall': 'cont\u00e9m tool calls (pareamento)',
        'reason.compactionCheckpoint': 'checkpoint de compacta\u00e7\u00e3o',
        'reason.nodeType': 'n\u00e3o edit\u00e1vel',
        'readOnly': 'somente leitura',
      },
    }

    /** Reason code to dictionary key. */
    const REASON_KEYS = {
      'system-node': 'reason.systemNode',
      'tool-result': 'reason.toolResult',
      'tool-call': 'reason.toolCall',
      'compaction-checkpoint': 'reason.compactionCheckpoint',
    }

    /**
     * Lazy strict JSON codec accepted by the client mount; parsers stay
     * unused because the Host validates with its own source-mode codecs.
     * @param typeSymbol - declared type symbol for the registry.
     * @returns a strict codec record.
     */
    function jsonCodec(typeSymbol) {
      return {
        mode: 'strict',
        typeSymbol,
        create: () => { throw new Error('context editor: codec parsers are unused') },
        decode: value => value,
        encode: value => value,
        jsonSchema: {},
      }
    }

    /** Hand-written client contribution matching the Host source-mode endpoints. */
    const contribution = {
      package: PACKAGE,
      descriptors: [
        {
          id: `${PACKAGE}#contextEditor/inspect`,
          service: 'contextEditor',
          namespace: 'contextEditor',
          method: 'inspect',
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'sessionId', wire: 'sessionId', source: 'json', codec: jsonCodec(`${PACKAGE}#SessionId`), strictCodec: jsonCodec(`${PACKAGE}#SessionId`) },
          ],
          cancellation: { parameter: 'signal' },
          result: jsonCodec(`${PACKAGE}#ContextSnapshot`),
        },
        {
          id: `${PACKAGE}#contextEditor/applyEdit`,
          service: 'contextEditor',
          namespace: 'contextEditor',
          method: 'applyEdit',
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'sessionId', wire: 'sessionId', source: 'json', codec: jsonCodec(`${PACKAGE}#SessionId`), strictCodec: jsonCodec(`${PACKAGE}#SessionId`) },
            { name: 'edit', wire: 'edit', source: 'json', codec: jsonCodec(`${PACKAGE}#EditRequest`), strictCodec: jsonCodec(`${PACKAGE}#EditRequest`) },
          ],
          cancellation: { parameter: 'signal' },
          result: jsonCodec(`${PACKAGE}#EditReceipt`),
        },
        {
          id: `${PACKAGE}#contextEditor/nodeText`,
          service: 'contextEditor',
          namespace: 'contextEditor',
          method: 'nodeText',
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'sessionId', wire: 'sessionId', source: 'json', codec: jsonCodec(`${PACKAGE}#SessionId`), strictCodec: jsonCodec(`${PACKAGE}#SessionId`) },
            { name: 'seq', wire: 'seq', source: 'json', codec: jsonCodec(`${PACKAGE}#Seq`), strictCodec: jsonCodec(`${PACKAGE}#Seq`) },
          ],
          cancellation: { parameter: 'signal' },
          result: jsonCodec(`${PACKAGE}#NodeText`),
        },
        {
          id: `${PACKAGE}#contextEditor/compact`,
          service: 'contextEditor',
          namespace: 'contextEditor',
          method: 'compact',
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'sessionId', wire: 'sessionId', source: 'json', codec: jsonCodec(`${PACKAGE}#SessionId`), strictCodec: jsonCodec(`${PACKAGE}#SessionId`) },
          ],
          cancellation: { parameter: 'signal' },
          result: jsonCodec(`${PACKAGE}#CompactReceipt`),
        },
      ],
    }

    /** Grouped component styles inheriting the host theme tokens. */
    const STYLE = `
.ctx-root { display: flex; flex-direction: column; gap: 10px; padding: 10px; font-family: var(--dsw-font-family, inherit); font-size: 12px; color: var(--dsw-alias-label-primary); height: 100%; overflow-y: auto; box-sizing: border-box; }
.ctx-header { border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
.ctx-header-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ctx-title { font-weight: 600; }
.ctx-pressure-value { font-variant-numeric: tabular-nums; }
.ctx-bar { height: 6px; border-radius: 3px; background: var(--dsw-alias-border-l2); overflow: hidden; }
.ctx-bar-fill { height: 100%; border-radius: 3px; background: var(--dsw-alias-state-business-primary); }
.ctx-bar-fill-high { background: var(--dsw-alias-state-error-primary); }
.ctx-sub { color: var(--dsw-alias-label-secondary); }
.ctx-button { border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); font: inherit; padding: 2px 8px; cursor: pointer; }
.ctx-button:hover { background: var(--dsw-alias-interactive-bg-hover); }
.ctx-button:disabled { opacity: 0.5; cursor: default; }
.ctx-button-primary { border-color: var(--dsw-alias-state-business-primary); }
.ctx-section-title { font-weight: 600; display: flex; align-items: center; justify-content: space-between; }
.ctx-section-actions { display: flex; align-items: center; gap: 6px; }
.ctx-node { border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); padding: 6px 8px; display: flex; flex-direction: column; gap: 4px; }
.ctx-node-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ctx-badge { border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm); padding: 0 5px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.ctx-sizes { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.ctx-excerpt { color: var(--dsw-alias-label-secondary); white-space: pre-wrap; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.ctx-editor { border-top: 1px dashed var(--dsw-alias-border-l2); padding-top: 6px; display: flex; flex-direction: column; gap: 6px; }
.ctx-modes { display: flex; gap: 6px; }
.ctx-mode-active { border-color: var(--dsw-alias-state-business-primary); }
.ctx-field { display: flex; flex-direction: column; gap: 2px; }
.ctx-input, .ctx-textarea { border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); font: inherit; padding: 3px 6px; }
.ctx-textarea { resize: vertical; min-height: 56px; }
.ctx-preview { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.ctx-warning { color: var(--dsw-alias-state-error-primary); }
.ctx-error { color: var(--dsw-alias-state-error-primary); }
.ctx-actions { display: flex; gap: 6px; justify-content: flex-end; }
.ctx-message { color: var(--dsw-alias-label-secondary); padding: 8px; }
`

    /** @param value - number or null. @returns a locale-grouped string or a dash. */
    function fmt(value) {
      return typeof value === 'number' ? value.toLocaleString() : '—'
    }

    /** @param value - raw input value. @returns a non-negative integer, 0 when unset. */
    function parseCount(value) {
      const parsed = Number.parseInt(String(value), 10)
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
    }

    /**
     * Pressure summary pinned on top of the panel.
     * @param props - snapshot and copy.
     * @returns the header element.
     */
    function PressureHeader({ snapshot, t }) {
      const pressure = snapshot?.pressure ?? {}
      const used = pressure.pressureTokens ?? pressure.projectedTokens ?? null
      const percent = used !== null && typeof pressure.contextWindow === 'number' && pressure.contextWindow > 0
        ? Math.min(100, Math.round((used / pressure.contextWindow) * 100))
        : null
      const headline = used !== null && typeof pressure.contextWindow === 'number'
        ? `${fmt(used)} / ${fmt(pressure.contextWindow)} ${t('tokens')}`
        : used !== null
          ? `~${fmt(used)} ${t('tokens')}`
          : typeof pressure.totalTokens === 'number'
            ? `${t('pressure.estimate')}: ~${fmt(pressure.totalTokens)} ${t('tokens')}`
            : t('pressure.unavailable')
      return h('div', { className: 'ctx-header' },
        h('div', { className: 'ctx-header-row' },
          h('span', { className: 'ctx-title' }, t('pressure.title')),
          h('span', { className: 'ctx-pressure-value' }, headline),
        ),
        percent !== null && h('div', { className: 'ctx-bar', role: 'progressbar', 'aria-valuenow': percent, 'aria-valuemin': 0, 'aria-valuemax': 100 },
          h('div', { className: `ctx-bar-fill${percent >= 80 ? ' ctx-bar-fill-high' : ''}`, style: { width: `${percent}%` } }),
        ),
        h('div', { className: 'ctx-sub' },
          `${snapshot?.nodes?.length ?? 0} ${t('nodes.title').toLowerCase()}${percent !== null ? ` · ${percent}% ${t('pressure.of')}` : ''}`,
        ),
      )
    }

    /**
     * One node row with its sizes, excerpt, and edit affordance.
     * @param props - node data, copy, editor state, and handlers.
     * @returns the node element.
     */
    function NodeRow({ node, t, editor, onEdit, children }) {
      const reasonKey = node.reason !== null && REASON_KEYS[node.reason] !== undefined ? REASON_KEYS[node.reason] : 'reason.nodeType'
      return h('div', { className: 'ctx-node' },
        h('div', { className: 'ctx-node-row' },
          h('span', { className: 'ctx-badge' }, `#${node.index}`),
          h('span', { className: 'ctx-badge' }, node.type),
          h('span', { className: 'ctx-sizes' }, `${node.tokens === null ? '~' : ''}${fmt(node.tokens)} ${t('tokens')} · ${fmt(node.chars)} ${t('chars')}`),
          node.editable
            ? h('button', { type: 'button', className: 'ctx-button', onClick: () => onEdit(node) }, t('edit'))
            : h('span', { className: 'ctx-sub' }, t('readOnly'), ' · ', t(reasonKey)),
        ),
        node.excerpt !== '' && h('div', { className: 'ctx-excerpt' }, node.excerpt),
        editor !== null && children,
      )
    }

    /**
     * Slice/replace editor for one node with a savings preview before applying.
     * @param props - node, copy, draft state, and handlers.
     * @returns the editor element.
     */
    function NodeEditor({ node, t, draft, busy, onChange, onApply, onCancel }) {
      const head = draft.mode === 'slice' ? parseCount(draft.head) : 0
      const tail = draft.mode === 'slice' ? parseCount(draft.tail) : 0
      const over = draft.mode === 'slice' && head + tail > node.chars
      const kept = draft.mode === 'slice' ? Math.min(head + tail, node.chars) : draft.text.length
      const savedChars = node.chars - kept
      const ratio = node.tokens !== null && node.chars > 0 ? node.tokens / node.chars : null
      const savedTokens = ratio === null ? null : Math.round(savedChars * ratio)
      return h('div', { className: 'ctx-editor' },
        h('div', { className: 'ctx-modes' },
          h('button', {
            type: 'button',
            className: `ctx-button${draft.mode === 'slice' ? ' ctx-mode-active' : ''}`,
            onClick: () => onChange({ ...draft, mode: 'slice', head: draft.head === '' ? String(node.chars) : draft.head, tail: draft.tail === '' ? '0' : draft.tail }),
          }, t('mode.slice')),
          h('button', {
            type: 'button',
            className: `ctx-button${draft.mode === 'replace' ? ' ctx-mode-active' : ''}`,
            onClick: () => onChange({ ...draft, mode: 'replace' }),
          }, t('mode.replace')),
        ),
        draft.mode === 'slice'
          ? h(React.Fragment, null,
            h('label', { className: 'ctx-field' },
              h('span', { className: 'ctx-sub' }, t('slice.head')),
              h('input', { className: 'ctx-input', type: 'number', min: 0, max: node.chars, value: draft.head, onChange: event => onChange({ ...draft, head: event.target.value }) }),
            ),
            h('label', { className: 'ctx-field' },
              h('span', { className: 'ctx-sub' }, t('slice.tail')),
              h('input', { className: 'ctx-input', type: 'number', min: 0, max: node.chars, value: draft.tail, onChange: event => onChange({ ...draft, tail: event.target.value }) }),
            ),
          )
          : h(React.Fragment, null,
            draft.textLoaded === false && h('div', { className: 'ctx-sub' }, t('replace.loading')),
            h('label', { className: 'ctx-field' },
              h('textarea', {
                className: 'ctx-textarea', value: draft.text, placeholder: t('replace.placeholder'),
                onChange: event => onChange({ ...draft, text: event.target.value }),
              }),
            ),
          ),
        h('div', { className: 'ctx-preview' },
          `${t('preview.kept')}: ${fmt(kept)} ${t('chars')} (${fmt(savedChars >= 0 ? savedChars : 0)} ${t('chars')} −)`,
          savedTokens !== null && ` · ${t('preview.savings')}: ~${fmt(Math.max(savedTokens, 0))} ${t('tokens')}`,
        ),
        over && h('div', { className: 'ctx-warning' }, t('slice.over')),
        h('div', { className: 'ctx-actions' },
          h('button', { type: 'button', className: 'ctx-button', onClick: onCancel, disabled: busy }, t('cancel')),
          h('button', { type: 'button', className: 'ctx-button ctx-button-primary', onClick: onApply, disabled: busy || over }, busy ? t('applying') : t('apply')),
        ),
      )
    }

    /**
     * The tab body: pressure summary plus the session's context nodes.
     * @param props - framework session identity, host API, and copy.
     * @returns the panel element.
     */
    function Panel({ sessionId, inspect, applyEdit, nodeText, compact, subscribeEvents, t }) {
      const [snapshot, setSnapshot] = useState(null)
      const [status, setStatus] = useState('loading')
      const [failure, setFailure] = useState(null)
      const [editor, setEditor] = useState(null)
      const [busy, setBusy] = useState(false)
      const [compacting, setCompacting] = useState(false)
      const [notice, setNotice] = useState(null)
      const [tick, setTick] = useState(0)
      const mountedRef = useRef(true)

      useEffect(() => () => { mountedRef.current = false }, [])

      useEffect(() => {
        let alive = true
        const controller = new AbortController()
        void (async () => {
          try {
            const next = await inspect(sessionId, controller.signal)
            if (!alive) return
            // The host owns the snapshot shape; never trust it blindly. A
            // missing nodes array would otherwise throw inside the ready-state
            // render and abdicate the entry into a blank pane.
            if (next === null || typeof next !== 'object' || !Array.isArray(next.nodes)) {
              throw new Error('the host returned an invalid context snapshot (no nodes array)')
            }
            setSnapshot(next)
            setStatus('ready')
            setFailure(null)
          } catch (error) {
            if (!alive || controller.signal.aborted) return
            setFailure(String(error?.message ?? error))
            setStatus('error')
          }
        })()
        return () => { alive = false; controller.abort() }
      }, [sessionId, tick, inspect])

      useEffect(() => {
        let timer
        let unsubscribe = () => {}
        try {
          unsubscribe = subscribeEvents(sessionId, () => {
            clearTimeout(timer)
            timer = setTimeout(() => setTick(value => value + 1), 500)
          })
        } catch (error) {
          // Live updates are a convenience: a synchronous effect throw would
          // crash the entry through the error boundary (blank pane), so report
          // it as a failure and keep the panel usable without live refresh.
          setFailure(String(error?.message ?? error))
        }
        return () => { clearTimeout(timer); unsubscribe() }
      }, [sessionId, subscribeEvents])

      const openEditor = useCallback(node => {
        setNotice(null)
        setEditor(current => current?.seq === node.seq ? null : {
          seq: node.seq, mode: 'slice', head: String(node.chars), tail: '0', text: '', textLoaded: false,
        })
      }, [])

      // The replace editor must show the node's FULL text: the inspect
      // snapshot carries only a short excerpt, so fetch the whole text once
      // per opened node. Editing then modifies the real text instead of
      // blindly overwriting it. Keystrokes made before the load lands win.
      useEffect(() => {
        if (editor === null || editor.textLoaded) return
        const seq = editor.seq
        let alive = true
        void (async () => {
          let text = ''
          try {
            const result = await nodeText(sessionId, seq)
            text = typeof result?.text === 'string' ? result.text : ''
          } catch (error) {
            if (alive) setNotice(String(error?.message ?? error))
          }
          if (!alive) return
          setEditor(current => current !== null && current.seq === seq && !current.textLoaded
            ? { ...current, text: current.text === '' ? text : current.text, textLoaded: true }
            : current)
        })()
        return () => { alive = false }
      }, [editor?.seq, editor?.textLoaded, sessionId, nodeText])

      const apply = useCallback(async () => {
        if (editor === null || snapshot === null) return
        const request = editor.mode === 'slice'
          ? { seq: editor.seq, mode: 'slice', headChars: parseCount(editor.head), tailChars: parseCount(editor.tail) }
          : { seq: editor.seq, mode: 'replace', text: editor.text }
        setBusy(true)
        setFailure(null)
        try {
          await applyEdit(sessionId, request)
          setEditor(null)
          setNotice(t('applied'))
          setTick(value => value + 1)
        } catch (error) {
          setFailure(String(error?.message ?? error))
        } finally {
          setBusy(false)
        }
      }, [editor, snapshot, sessionId, applyEdit, t])

      // Compact the oldest context run into one model-written checkpoint node.
      const compactNow = useCallback(async () => {
        setNotice(null)
        setFailure(null)
        setCompacting(true)
        try {
          const result = await compact(sessionId)
          const before = result?.projectedBefore
          const after = result?.projectedAfter
          const drop = typeof before === 'number' && typeof after === 'number'
            ? ` · ${t('compact.pressure')}: ${before} → ${after}`
            : ''
          setNotice(`${t('compact.done')} (${result?.replacedCount ?? 0} → 1)${drop}`)
          setTick(value => value + 1)
        } catch (error) {
          setFailure(String(error?.message ?? error))
        } finally {
          setCompacting(false)
        }
      }, [sessionId, compact, t])

      const nodes = Array.isArray(snapshot?.nodes) ? snapshot.nodes : []
      try {
        return h(React.Fragment, null,
          h('style', null, STYLE),
          h('div', { className: 'ctx-root' },
            h(PressureHeader, { snapshot, t }),
            h('div', { className: 'ctx-section-title' },
              h('span', null, t('nodes.title')),
              h('div', { className: 'ctx-section-actions' },
                h('button', { type: 'button', className: 'ctx-button', disabled: compacting || busy, onClick: () => void compactNow() }, compacting ? t('compact.busy') : t('compact')),
                h('button', { type: 'button', className: 'ctx-button', onClick: () => setTick(value => value + 1) }, t('refresh')),
              ),
            ),
            status === 'loading' && h('div', { className: 'ctx-message', role: 'status' }, t('loading')),
            status === 'error' && h('div', { className: 'ctx-error', role: 'alert' },
              `${t('failed')}: ${failure ?? ''} `,
              h('button', { type: 'button', className: 'ctx-button', onClick: () => setTick(value => value + 1) }, t('retry')),
            ),
            status === 'ready' && nodes.length === 0 && h('div', { className: 'ctx-message' }, t('empty')),
            status === 'ready' && nodes.map(node => h(NodeRow, {
              key: node.seq, node, t, editor: editor?.seq === node.seq ? editor : null, onEdit: openEditor,
            }, editor?.seq === node.seq && h(NodeEditor, {
              node, t, draft: editor, busy,
              onChange: setEditor, onApply: () => void apply(), onCancel: () => setEditor(null),
            }))),
            failure !== null && status === 'ready' && h('div', { className: 'ctx-error', role: 'alert' }, failure),
            notice !== null && h('div', { className: 'ctx-sub', role: 'status' }, notice),
          ),
        )
      } catch (error) {
        // A render throw would otherwise reach the slot error boundary, which
        // abdicates the entry and leaves a blank pane with the diagnosis only
        // in the browser console. Show it inside the panel instead.
        const label = typeof t === 'function' ? t('failed') : 'Panel error'
        return h('div', {
          className: 'ctx-error', role: 'alert',
          style: { padding: 10, fontFamily: 'inherit', fontSize: 12 },
        }, `${label}: ${String(error?.message ?? error)}`)
      }
    }

    /**
     * The tab title chip: a small bracket icon plus the localized title.
     * @param props - framework copy.
     * @returns the title element.
     */
    function Title({ t }) {
      return h(React.Fragment, null,
        h('svg', {
          viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true,
          style: { display: 'inline-block', verticalAlign: '-2px', marginRight: 4 },
        },
          h('path', {
            d: 'M5 2H3v12h2M11 2h2v12h-2M6.5 8h3', fill: 'none',
            stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
          }),
        ),
        t('tab.title'),
      )
    }

    /**
     * Register the plugin for its fiber lifetime.
     * @param ctx - Client plugin context.
     */
    async function apply(ctx) {
      // Registering a locale the namespace already has throws; a re-apply
      // (HMR reload or fiber reactivation) must not die over copy it already
      // owns. Treat "already has locale" as success and keep the old disposer.
      ctx.effect(() => {
        try {
          return ctx.locale.register(NS, dictionaries)
        } catch (error) {
          if (String(error?.message ?? error).includes('already has locale')) return () => {}
          throw error
        }
      }, 'context-editor: dictionaries')

      let mountFailure = null
      try {
        await ctx.remote.$mount(contribution)
      } catch (error) {
        mountFailure = error
        console.error('context editor: the host service mount failed', error)
      }

      /** @returns the mounted Host namespace or a stable error. */
      const namespace = () => {
        if (mountFailure !== null) throw new Error(`context editor: host mount failed (${String(mountFailure?.message ?? mountFailure)})`)
        const service = ctx.get('remote.contextEditor')
        if (service === undefined) throw new Error('context editor: the host service is not available')
        return service
      }

      // Stable identities so the panel's effects do not restart on re-renders.
      // Mounted namespace methods resolve with the gateway's RemoteResult
      // envelope ({ ok, value } or { ok, error }) instead of throwing — every
      // host failure arrives as a resolved envelope — so unwrap it here and
      // turn a failed envelope into the rejection the panel already handles.
      const unwrap = async (call, what) => {
        const result = await call
        if (result === null || typeof result !== 'object' || !('ok' in result)) {
          throw new Error(`${what}: the gateway returned an unexpected response`)
        }
        if (result.ok !== true) {
          const error = result.error
          const message = typeof error?.message === 'string' && error.message !== ''
            ? error.message
            : typeof error?.code === 'string' && error.code !== ''
              ? error.code
              : JSON.stringify(error) ?? String(error)
          throw new Error(`${what}: ${message}`)
        }
        return result.value
      }
      const inspectCall = (id, signal) => unwrap(namespace().inspect(id, signal), 'inspect')
      const applyEditCall = (id, edit, signal) => unwrap(namespace().applyEdit(id, edit, signal), 'applyEdit')
      const nodeTextCall = (id, seq, signal) => unwrap(namespace().nodeText(id, seq, signal), 'nodeText')
      const compactCall = (id, signal) => unwrap(namespace().compact(id, signal), 'compact')
      const subscribeEvents = (id, listener) => {
        const binding = ctx.sessions.binding(id)
        const source = binding?.eventSource
        return source?.subscribe !== undefined ? source.subscribe(listener) : () => {}
      }

      const t = ctx.locale.bind(NS)
      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: PACKAGE,
        kind: KIND,
        title: () => t('tab.title'),
        guide: [{ id: 'open', order: 60, title: () => t('tab.title'), description: () => t('tab.description') }],
      }), 'context-editor: tab type')

      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: PACKAGE,
        locale: NS,
        inject: sessionId => ({
          sessionId,
          inspect: inspectCall,
          applyEdit: applyEditCall,
          nodeText: nodeTextCall,
          compact: compactCall,
          subscribeEvents,
        }),
      }, Panel)), 'context-editor: tab body')

      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab.title', key: PACKAGE, locale: NS,
      }, Title)), 'context-editor: tab title')

      // Follow the on-screen Session: open the panel once per Session so it
      // never multiplies, and never re-open a Session the user already saw.
      let disposed = false
      const followed = new Set()
      const follow = () => {
        if (disposed) return
        const sessionId = ctx.sidebarRight.mounted.getSnapshot()
        if (sessionId === undefined || followed.has(sessionId)) return
        followed.add(sessionId)
        try {
          const open = ctx.sidebarRight.openTabs.getSnapshot()
          if (open.some(tab => tab.sessionId === sessionId && tab.kind === KIND)) return
          ctx.sidebarRight.openTab(KIND)
        } catch (error) {
          console.error('context editor: auto-open failed', error)
        }
      }
      const unsubscribeMounted = ctx.sidebarRight.mounted.subscribe(follow)
      follow()

      // Owned teardown: stop following first, then close only this plugin's
      // tabs, leaving unrelated sidebar content untouched.
      ctx.effect(() => () => {
        disposed = true
        unsubscribeMounted()
        try {
          for (const tab of ctx.sidebarRight.openTabs.getSnapshot()) {
            if (tab.kind === KIND) {
              try { ctx.sidebarRight.closeIn(tab.sessionId, tab.tabId) } catch (error) { console.error('context editor: tab close failed', error) }
            }
          }
        } catch (error) {
          console.error('context editor: tab inventory read failed', error)
        }
      }, 'context-editor: teardown')
    }

    return {
      inject: ['slots', 'locale', 'remote', 'sessions', 'sidebarRightTabs', 'sidebarRight'],
      apply,
    }
  },
})