# dsh-context-editor

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin that adds a **Session context** panel to the right sidebar: it lists every node of the open session's model-visible context (sizes in tokens and characters, plus total context pressure), lets you slice or replace a node's text, and — its headline feature — **compacts a range of context nodes into a single durable summary node** with one click.

Built for sessions that grow past the model's context window, where built-in automatic summarization can fail to produce a checkpoint.

![preview](docs/preview.svg)

## Features

- **Context node list** — every node of the current surface, in order, with token/character sizes and an excerpt; the panel refreshes as the session log changes.
- **Pressure header** — the last request's prompt-side pressure against the context window (percentage bar), or an estimate from the deployment's token meter when no usage sample exists yet.
- **Slice / Replace** — trim a node (keep N characters from the start and end) or rewrite its text, with a preview of the kept characters and estimated token savings before applying.
- **Compact** — condenses a contiguous run of nodes into one summary node:
  - reads at most **50% of the context window** of nodes — never the whole context at once;
  - emits the `compaction/summary` metering event before the replacement (the shadow-price protocol), so **projected context pressure drops immediately** — the receipt shows nodes replaced and pressure before → after;
  - refuses lossy compaction (if the summary is not smaller than the run, nothing is written);
  - preserves tool-call pairing, the system node, and compaction boundaries; never orphans a trailing tool call.

All edits are durable in-history surface operations — the same mechanism the built-in compaction uses — so the session history stays valid and the conversation continues correctly.

## Requirements

- DeepSeek Harness `^0.2.3-alpha.3` (web platform).
- A live (open) session — editing and compaction apply to the session currently on screen.

## Installation

1. Clone (or download) this repository.
2. In the DSH Web GUI, open **Plugins** → **Add plugin** and select this directory.
3. The **Session context** tab appears in the right sidebar and opens automatically when a conversation is on screen.

> If you already have an earlier local copy of this panel installed (for example one created with *Create plugin*), remove it first — two copies would render two panels.

## Usage

- **Refresh** re-reads the surface; the panel also refreshes automatically when the session log changes.
- **Compact** (next to Refresh) condenses the oldest context nodes into a single summary node. A notification reports how many nodes were replaced and the projected-pressure change.
- Read-only nodes (system nodes, compaction checkpoints, nodes that would break tool-call pairing) show why they cannot be edited.

## Notes

- Token estimates use the deployment's fixed estimator (the same one the token meter uses), so the shadow-price accounting matches the pressure projection exactly.
- The plugin is read-mostly: it never rewrites the session log in place; every change is an appended surface operation with source-event lineage.

## Community

Share it with the DSH community: tag your GitHub project with the [`dsh-plugin`](https://github.com/topics/dsh-plugin) topic so others can discover it. Feedback and issues are welcome on GitHub Discussions of [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness).

## License

[MIT](LICENSE)
