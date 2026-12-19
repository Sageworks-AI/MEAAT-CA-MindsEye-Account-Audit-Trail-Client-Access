# Engine contract — MEAAT-CA ↔ MEAAT engine SDK

This page is the list that drives the next tasks. The code that enforces it
lives in `src/engine/port.js` (the socket) and `src/source/index.js` (the one
door every set of books comes through).

## What the client uses today

The client may use exactly these SDK operations (`PORT_OPERATIONS`). The screen
only ever receives `readOnlyView(sdk)`, which carries the read-only ones.

| SDK call | HTTP route | Read-only |
|---|---|---|
| `health()` | GET /api/health | yes |
| `head()` | GET /api/head → `{ seq, hash }` | yes |
| `accounts.list()` | GET /api/accounts → `{ accounts }` | yes |
| `entries.post(draft)` | POST /api/entries → `{ entry }` | **no** |
| `entries.reverse(seq, { date, memo })` | POST /api/entries/:seq/reverse | **no** |
| `cards.get(types, query)` | GET /api/cards | yes |
| `trails.trace(q)` | GET /api/trace | yes |
| `import.preview(body)` | POST /api/import/csv (preview) | yes |
| `import.csv(body)` | POST /api/import/csv | **no** |
| `export({ format: 'bundle', from, to })` | GET /api/export → `{ manifest, files }` | yes |

All of these run in the in-browser engine. `verify()`, `command()`, `plan()`,
`strip()`, `events.*` and `trails.list/get/save` are server-only and are not
part of the port. SDK errors are `MeaatError` (`.status`, `.code`, `.message`);
`openBooks` turns any of them into `{ ok: false, errors }` and never throws.

## How it will connect

1. The engine's browser build lands in `vendor/` (one ES module, copied byte for byte).
2. `const sdk = meaat({ baseUrl: '', fetch: createDemoApi({ chart, seed }).makeFetch() })` —
   the engine answers `/api/*` inside the page.
3. `openBooks({ kind: 'engine', sdk })` — the client exports a bundle, verifies it
   exactly like a file, and checks the engine head against the bundle head.

No PC, no server.

## How the client's books get into the in-browser engine

Replay. The client gives `createDemoApi` the bundle's chart of accounts
(`ledger.accounts`) and its entries as seed drafts (date, memo, lines, refs), and
posts reversals with `entries.reverse`. Because the engine hashes the same bodies
in the same order, the replayed head hash must equal the bundle's head hash.

That is a FULL hash re-check — every entry id recomputed from its body — which
the client cannot do on its own (`verifyBundle` only checks file sha256 and the
prevHash links). If the replayed head differs, the books are refused.

## Gaps — engine work needed (input for the next task)

- [x] A browser build of the engine as ONE ES module file the client can copy into
      `vendor/` (exports `createDemoApi` and `meaat`; includes the sha256 browser shim).
      Vendored as `vendor/meaat-engine.browser.mjs` (format `meaat-browser-engine` v1),
      body sha256 `d19331a03095c41ae6d3372856b157d87355c9b68b1c48c811f7f4b05847d3cd`,
      checked by `src/engine/vendor-check.js`.
- [x] Replay is confirmed: posting the fixture's 16 drafts through `POST /api/entries`
      and its reversal through `POST /api/entries/11/reverse` in
      `createDemoApi({ chart: ledger.accounts })` reproduces head seq 17 with the
      identical hash `45080542…a1ea53`. (Seed drafts carry only `account` plus
      `debit` or `credit` per line — drop the zero side.)
- [ ] `verify()` is server-only; the replay check above replaces it in the browser.
- [ ] Budgets / plans stay client-side (C-PLAN) — no engine work.

## Verification levels

| Level | Who | What it proves |
|---|---|---|
| **Link check** | the client alone (`verifyBundle`) | file sha256 and byte lengths, every `prevHash` links to the previous entry id, the head matches the last entry, entries balance |
| **Full hash check** | the engine in the page (`replayBooks`) | the engine rebuilds the books entry by entry and reproduces the same head hash: every entry id recomputed from its body |

Why both exist: change one amount on both sides of entry 6 (124550 → 124560),
keep the links and ids, and re-seal the file hashes. The books still balance and
every link holds, so the link check passes. The engine rebuild gives head
`4546395b…` instead of `45080542…`, so the full hash check refuses them. The site
runs both; if the engine cannot load it shows `link check only`.

## What the client reads from the engine

`src/mindseye/` asks through the read-only view only (request → engine computes → MindsEye shapes the scene → the screen draws it).

- **Papers** — `view.cards.get(types, { asOf, from, to })` → `{ head, cards: [{ type, cacheKey, cacheState, card }] }`.
  At most 4 types a call (`codex.view.maxCardsPerRequest`). balance_sheet / trial_balance use `asOf`;
  income_statement / cash_flow use `from` + `to`.
- **Receipt** — `view.cards.get('receipt', { entryId: seq })`: `entryId` is the seq (a positive integer), not the hash id.
- **Card** — `{ kind: 'state_card', version: 2, type, title, period, headSeq, currency, columns: [{ key, label, align, format }],
  sections: [{ id, label, total?, rows: [{ id, code?, label, amount | debit/credit, refs: { entries, accounts } }] }], checks, ok, hash }`.
  `total` is a number, or `{ debit, credit }` on the trial balance and receipt. The client draws columns from `columns`, never per paper.
- **Engine trace** — `view.trails.trace({ seq })` → `{ period, follow, currency, found, shown, lanes, traces: [{ id, index, seed, entries, nodes, links, steps, target, checks, status }] }`;
  lanes `Assets / Liabilities / Equity / Income / Expenses`; node `{ id, seq, lineIndex, account, side, amount, date, accountName, type, lane, memo, reverses, seed }`;
  link `{ from, to, kind, basis }` (`same_entry`, `same_ref`, `reversal`).
- **Overlay across papers** — a row is lit for entry *n* when its `refs.entries` includes *n*.

## The app (one session, separate windows)

`site/index.html` (`site/app-shell.js`) is one app with one engine session and nine windows. The Workspace windows below
(Import, Record, Papers-as-cards, Trace, Export) are the engine screen's own (`app/src/client/`), in plain JavaScript; the app
mounts Import, Record, Trace and Export from `site/workspace/` as they are. (`site/workspace.html` now redirects to `index.html#import`.)
It runs on a session from `src/engine/session.js`: `openSession(engine, { start: { kind: 'demo' }, seed })` or `{ kind: 'books', ledger }` (full hash check required).

| Tab | SDK calls |
|---|---|
| Import | `view.accounts.list()`, `view.import.preview(body)`, `sdk.import.csv(body)` — body `{ csv, dateFormat, counterAccount }` |
| Record | `view.accounts.list()`, `sdk.entries.post(draft)`, `view.cards.get('receipt', { entryId })`, `view.cards.get('trial_balance', { from, to })` |
| Papers | `view.cards.get('trial_balance,balance_sheet,income_statement,cash_flow', { from, to })` |
| Trace | `view.trails.trace({ seq \| amountMinor, from, to, follow })` |
| Export | `view.export({ format: 'bundle' })`, then `verifyBundle` and `replayBooks` in a fresh engine |

Only Import (commit) and Record use the write calls on `sdk`; every other call goes through `readOnlyView(sdk)`.

The app's other windows read the same session only through the view:

| Window | Calls |
|---|---|
| Papers | `computeScene(view, request)`: `view.cards.get(papers, { asOf, from, to })`, `view.cards.get('receipt', { entryId })`, `view.trails.trace({ seq })` |
| Chart, Trace lab, Plan, Explain | none: they read the shared movements (`toMovements` of the verified export) |

After every post the app refreshes once: `view.head()`, `view.export({ format: 'bundle' })` → `verifyBundle` (and the manifest
head must equal the engine head) → `toMovements`. Windows never keep their own copy of the books. Import and Record get an api
that can post; Trace and Export get a read-only api; every other window gets the read-only view and the shared state, never the SDK.
C-MIRROR in this form: the client never alters a verified bundle and never writes money anywhere except inside the in-browser engine,
through the SDK; reloading starts over; nothing leaves the browser unless the person downloads an export.

## Filing layer (MEAAT-FL)
The loop: the engine computes the papers, the filing layer arranges them, the client draws them.
- **The file.** `vendor/meaat-filing.browser.mjs` is MEAAT-FL's brain A browser build, copied byte-for-byte from Sageworks-AI/MEAAT-FL-Filing-Layer commit `d4839dc` (`filing/dist/`).
- **Its fingerprints.** An 8-line header:
  - line 1 is `// MEAAT filing layer — browser build (format meaat-filing-browser v1)`;
  - line 2 is `// brain: a (+ shared)`;
  - manifest digest `888d48b9e2311eb6bf368818d51e511113c2f2bc3fc00f3885409abce2624c2b`;
  - brain digest `1a4ab6ec4ae8013cfadc6e564de55e2ee576c92a402d703deebd5c3fa1b06395`;
  - body sha256 `22f93dd5c5bb74e786769b92aa4c3df81fbcc540f4c1e413e012485458693760` (the body is everything after line 8).
- **Checks at load,** once per app session, in `src/filing/load.js`:
  - **F-SEAL** (`src/filing/check.js`): the header lines are present and the body's sha256 equals the stated one.
  - **F-LAW** (`src/filing/law.js`): every R- and C- rule in `fixtures/codex.json` is in the filing layer's `RULES` with the same id, the same source and the byte-identical sentence, and `RULES` has no extra R- or C- rule.
  - Only then is `openFiling()` used.
- **Arranging.** `src/filing/file-scene.js` passes the scene's main, sub and receipt panes through `filing.arrange(pane, scale)`; receipts always use `month`. Each filed pane keeps its lit rows and carries its plan's `cites`, `layoutId` and `digest`. No amount changes (F-PASS).
- **Fallback.** A pane the filing layer cannot arrange (for example `cash_flow` at `year`) is drawn as the engine sent it, with `cites: ['C-UNKNOWN']` and a note. If the file is missing or a check fails, every paper is drawn in engine order and the Papers window shows `Filing layer not used: <first error>`. The books are never hidden.

## What never changes

- The engine is not modified by this repo.
- MindScript lives only in the client.
- The client never writes money (C-MIRROR) except through the SDK, and only in a
  later, explicit task. Until then the screen only sees `readOnlyView`.
