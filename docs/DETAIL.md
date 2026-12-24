# Session context editor

A right-sidebar panel that follows the open conversation.

## What it does

- Lists every node of the open session's model-visible context surface, in order, with its size in tokens and characters and a short excerpt.
- Shows the total context pressure on top: the last request's prompt-side pressure against the model context window, with a percentage bar, or an estimated total when no usage sample exists yet. Token estimates come from the deployment's token meter when available.
- Lets you edit a node:
  - **Slice**: keep a number of characters from the start and from the end.
  - **Replace**: write new text for the node.
  - A preview shows the kept characters and the estimated token savings before you apply.
- **Compact** (next to Refresh): condenses a range of context nodes into a single summary node, freeing context budget in one step.
- Applying an edit appends a positional replacement to the session log as a surface operation of the session itself. The edit is recorded durably in the session history and takes effect on the next model request.

## Compacting context

The Compact action is built for sessions that are near — or over — the model's context window, where the built-in automatic summarization may fail to produce a checkpoint.

- It reads at most **50% of the context window** of nodes — never the whole context at once — and selects a contiguous run of nodes that fits that budget.
- It replaces the run with a **single durable summary node**, keeping later nodes valid so the conversation continues correctly.
- It emits the `compaction/summary` metering event immediately before the replacement (the shadow-price protocol), so the context-pressure and context-breakdown projections update **immediately** — projected pressure drops in the same step, with a receipt showing nodes replaced and projected pressure before → after.
- It **refuses lossy compaction**: if the generated summary is not smaller than the compacted run, nothing is written.
- Tool-call pairing, the system node, and existing compaction boundaries are preserved; trailing tool-call results are never orphaned (the run walk-back stops before a dangling tool call).

## Preserved invariants

- The initial system node and later system nodes are never editable.
- Tool results and nodes carrying tool calls are never edited in isolation, so tool-call pairing always survives.
- Compaction checkpoints are never edited, and only current surface nodes can be targeted, so compaction boundaries stay intact.
- Replaced nodes keep their source-event lineage in the replacement citation.

## Usage

Open the **Session context** tab in the right sidebar (it opens automatically when a conversation is on screen). Use **Refresh** to re-read the surface; the panel also refreshes when the session log changes. Use **Compact** to condense the oldest context nodes into one summary node. Read-only nodes show why they cannot be edited.

## Limits

- Only live (open) sessions can be inspected or edited.
- Single-node edits apply to one node; the Compact action works on an automatically computed range bounded by 50% of the context window.
- The replacement and summary text become user-role messages on the model surface, the same mechanism compaction uses for summaries.
