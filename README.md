# MEAAT-CA — MindsEye Account Audit Trail, Client Access

Trace-first client for the MEAAT accounting engine. Reads a verified export bundle and lets you trace amounts, items and dates across your papers, see twins, plan against actuals, and read why every movement happened. Never writes money.

## What it is / what it is not

- **It is** a read-only client: it loads a verified export bundle from the MEAAT engine and mirrors it for tracing.
- **It is not** the engine. Money, rules and the hash-chained journal belong to the engine and are never changed here.
- MindScript lives only in this client. It explains every movement using rule IDs from `fixtures/codex.json`; explanations are computed, never free text.
- Anything the code cannot identify is labelled `unknown`. It never guesses.

## Two repos

```
Engine (MindsEye: money, rules, hash-chained journal)
      |
      |  export bundle (manifest + ledger.json)
      v
Client (MEAAT-CA: mirror, codex, traces, MindScript)
```

The engine repo is read-only reference and is not a dependency in this batch.

## Traces

- **Amount** — where a given thebe amount lands.
- **Item** — everything under one `refs.item`.
- **Date** — date x items and date x money.
- **Paper overlay** — which papers each movement touches.
- **Twins** — same date / item / amount, tagged and never merged.
- **Planning trail** — plan against actuals.

## Rules

| ID | Meaning |
| --- | --- |
| R-MEMO | every entry has a memo |
| R-MIN | an entry has at least two lines |
| R-MAX | an entry has at most the allowed lines |
| R-SIDE | each line has exactly one side (debit or credit) |
| R-NEG | amounts are never negative |
| R-ACC | every line account exists in the ledger |
| R-BAL | debits equal credits |
| R-ZERO | no zero-amount lines |
| R-REFS | refs are well formed |
| R-REV | a reversal points at an earlier seq |
| R-CHAIN | prevHash links to the previous id, genesis first |
| C-STATE | state is derived, never stored |
| C-UNKNOWN | anything unidentified is `unknown` |
| C-PLAN | planning never writes money |
| C-MIRROR | this client never writes money |
| C-TWIN | same date/item/amount tagged, never merged |

## Quick start

Node 20 or newer.

```sh
npm test
```

The site arrives in batch 05.

## Connecting to the engine

Connected: the MEAAT engine runs in the page (`vendor/meaat-engine.browser.mjs`, checked against its header sha256). No PC, no server.
The site rebuilds the books inside the engine entry by entry; if the engine's head hash equals the bundle's, they pass a full hash check and the screen reads them back through a read-only view (C-MIRROR).
See [`docs/ENGINE-CONTRACT.md`](docs/ENGINE-CONTRACT.md) for the operations and the two verification levels.

## Papers (engine)

- Three panes: **Main** (the focus paper), **Sub** (the other open papers, same period) and **Ledger** (the selected entry).
- A state holds 1 or 3 papers (C-STATE): balance sheet, income statement, cash flow or trial balance — all computed by the engine.
- Overlay across papers: selecting an entry lights every row, on every open paper, whose engine `refs.entries` include it.
- The Ledger pane shows the entry's receipt card and the engine trace in lanes (Assets / Liabilities / Equity / Income / Expenses).
- Under them, the MindScript explanation of the entry; entry 6 is selected at start, so the detail is never empty.

## Workspace

- `site/workspace.html` is a one-to-one copy of the engine's own screen: Import → Record → Papers → Trace → Export.
- It runs on the real MEAAT engine in the browser (`vendor/`), starting from the demo shop or your own verified books (full hash check).
- Import and Record post entries inside that in-browser engine only; nothing leaves the browser unless you download an export.
- Reloading starts over.
- The Trace lab stays at `site/index.html`.

## Build status

- [x] 01 — setup + bundle source
- [ ] 02 — movements, balances, overlay
- [ ] 03 — amount, item, date, twins
- [ ] 04 — planning, MindScript
- [ ] 05 — site (time chart UI)
- [ ] 06 — CI + GitHub Pages

## License

MIT © 2026 SAGEWORKS AI.
