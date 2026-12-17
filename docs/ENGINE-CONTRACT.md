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

- [ ] A browser build of the engine as ONE ES module file the client can copy into
      `vendor/` (exports `createDemoApi` and `meaat`; includes the sha256 browser shim).
- [x] Replay is confirmed: posting the fixture's 16 drafts through `POST /api/entries`
      and its reversal through `POST /api/entries/11/reverse` in
      `createDemoApi({ chart: ledger.accounts })` reproduces head seq 17 with the
      identical hash `45080542…a1ea53`. (Seed drafts carry only `account` plus
      `debit` or `credit` per line — drop the zero side.)
- [ ] `verify()` is server-only; the replay check above replaces it in the browser.
- [ ] Budgets / plans stay client-side (C-PLAN) — no engine work.

## What never changes

- The engine is not modified by this repo.
- MindScript lives only in the client.
- The client never writes money (C-MIRROR) except through the SDK, and only in a
  later, explicit task. Until then the screen only sees `readOnlyView`.
