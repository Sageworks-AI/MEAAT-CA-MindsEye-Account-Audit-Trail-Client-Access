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

To open the app locally (browsers refuse ES modules from `file://`):

```sh
node scripts/serve.js
```

Then open http://127.0.0.1:8080/site/ (GitHub Pages opens the same page through the root `index.html`).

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

## Filed by MEAAT-FL
Before the Papers window draws a paper, the filing layer [MEAAT-FL](https://github.com/Sageworks-AI/MEAAT-FL-Filing-Layer) (`vendor/meaat-filing.browser.mjs`) arranges it: section and row order, labels, and the layout's scale.
A Scale select switches between month and year layouts; a paper with no layout at that scale stays in engine order, with a note saying so.
Under every paper, a line names the laws it followed (for example `F-ORDER`, `F-PASS`), each with its sentence as a tooltip.
Amounts are never touched: every total and row amount is the engine's own (F-PASS). A row the layout does not list is drawn and marked unlisted, never dropped.
The filing file is checked before use (F-SEAL: its body sha256; F-LAW: its R- and C- rules match `fixtures/codex.json` word for word); if a check fails, the papers are drawn in engine order and the window says why.

## The app: one tab bar, one full window at a time

`site/index.html` is the whole app (`site/app-shell.js`, `site/app.css`). One top tab bar, hash-routed, one window
visible at a time, each using the full page width (up to 1400px):

**Import · Record · Papers · Trace · Chart · Trace lab · Plan · Explain · Export**

| Window | What it shows | Built from |
|---|---|---|
| Import | CSV import: file, date format, "Other side goes to", Preview, Import | `site/workspace/import.js` |
| Record | the plain-language entry flow | `site/workspace/record.js` |
| Papers | Main / Sub / Ledger panes from the engine, paper set, 70/20/10 or 60/20/20 | `src/mindseye/`, `site/papers.js`, `site/lanes.js` |
| Trace | engine trace by entry or amount, lanes and reconciliation; `#trace/<seq>` works | `site/workspace/trace.js` |
| Chart | Balance over time · Date × money · Date × items, the entries drawn underneath | `src/model/balances.js`, `src/trace/date.js`, `site/chart.js` |
| Trace lab | Amount · Item · Date · Twins | `src/trace/` |
| Plan | planned (dashed) vs actual (solid) and the plan summary, when the books' period is the plan's | `src/trace/plan.js`, `plans/` |
| Explain | MindScript for the selected entry, its papers, "Check the MindScript log" | `src/mindscript/`, `src/codex.js` |
| Export | export bundle, link check + full hash check, download | `site/workspace/export.js` |

- **Start**: *My books (tuck shop)* (default, full hash check), *Demo shop*, or *Open bundle…*.
- **One engine session** for the whole app. Import and Record post through the session's SDK; every other window reads only
  through the read-only view. After a post the app reads the books back once (head, export → `verifyBundle`, movements) and every
  window shows the new books — no reload, and no window keeps its own copy.
- **One selected entry** for the whole app (entry 6 at start, else the last); it shows in the header as *Entry #6*. Selecting an
  entry in any window updates the others.
- Reloading starts over; nothing leaves the browser unless you download an export.
- The old trace screen is kept as `site/classic.html` ("Classic view" in the footer). `site/workspace.html` now redirects to `index.html#import`.

## Build status

- [x] 01 — setup + bundle source
- [ ] 02 — movements, balances, overlay
- [ ] 03 — amount, item, date, twins
- [ ] 04 — planning, MindScript
- [x] 05 — site (time chart UI)
- [ ] 06 — CI + GitHub Pages

## License

MIT © 2026 SAGEWORKS AI.
