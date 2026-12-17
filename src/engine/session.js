// A working session inside the in-browser MEAAT engine, for the Workspace.
//
// Rule C-MIRROR, in this form: the client never alters a verified bundle and
// never writes money anywhere except inside the in-browser engine, through
// the SDK; reloading starts over; nothing leaves the browser unless the
// person downloads an export.
//
// The engine module and the demo seed are passed in by the caller, so this
// file never imports vendor/ or samples/.

import { readOnlyView } from './port.js';

/** Turns a ledger line into an engine draft line, dropping the zero side (as replay.js does). */
function draftLine(line) {
  const out = { account: line.account };
  if (line.debit) out.debit = line.debit;
  if (line.credit) out.credit = line.credit;
  return out;
}

/** Describes an error thrown by the SDK as text. */
function describe(e) {
  const code = e && e.code ? e.code : 'ERROR';
  const message = e && e.message ? e.message : String(e);
  return code + ' ' + message;
}

/** Builds a failed session result. */
function failed(errors, origin, head = null) {
  return { ok: false, errors, sdk: null, view: null, head, origin };
}

/** Rebuilds a verified ledger in a fresh engine (the replay.js steps) and requires the full hash check; returns the session. */
async function openBooks(engine, ledger) {
  if (!ledger || !Array.isArray(ledger.accounts) || !Array.isArray(ledger.entries)) {
    return failed(['[C-UNKNOWN] ledger has no accounts or entries'], 'books');
  }
  const { sdk } = engine.openEngine({ accounts: ledger.accounts });
  const entries = [...ledger.entries].sort((a, b) => a.seq - b.seq);
  for (const entry of entries) {
    try {
      if (entry.reverses != null) {
        await sdk.entries.reverse(entry.reverses, { date: entry.date, memo: entry.memo });
      } else {
        const draft = { date: entry.date, memo: entry.memo, lines: entry.lines.map(draftLine) };
        if (entry.refs) draft.refs = entry.refs;
        await sdk.entries.post(draft);
      }
    } catch (e) {
      return failed(['[R-CHAIN] engine refused entry ' + entry.seq + ': ' + describe(e)], 'books');
    }
  }
  const head = await sdk.head();
  const last = entries[entries.length - 1];
  const expected = last ? { seq: last.seq, hash: last.id } : { seq: 0, hash: null };
  if (!head || head.seq !== expected.seq || head.hash !== expected.hash) {
    const got = String(head && head.hash ? head.hash : '').slice(0, 12);
    const want = String(expected.hash || '').slice(0, 12);
    return failed(['[R-CHAIN] full hash check failed: the engine rebuilt different books (head ' + got + ' ≠ ' + want + ')'], 'books', head);
  }
  return { ok: true, errors: [], sdk, view: readOnlyView(sdk), head, origin: 'books' };
}

/** Opens a Workspace session: the demo shop (with seed) or verified books; returns { ok, errors, sdk, view, head, origin }. Never throws. */
export async function openSession(engine, { start, seed = [] } = {}) {
  const kind = start && start.kind;
  try {
    if (!engine || typeof engine.openEngine !== 'function') {
      return failed(['[C-UNKNOWN] engine module has no openEngine'], kind ?? null);
    }
    if (kind === 'demo') {
      const { sdk } = engine.openEngine({ accounts: engine.DEMO_CHART, seed: Array.isArray(seed) ? seed : [] });
      const head = await sdk.head();
      return { ok: true, errors: [], sdk, view: readOnlyView(sdk), head, origin: 'demo' };
    }
    if (kind === 'books') return await openBooks(engine, start.ledger);
    return failed(['[C-UNKNOWN] unknown session start'], null);
  } catch (e) {
    return failed(['[C-UNKNOWN] engine session failed: ' + describe(e)], kind ?? null);
  }
}
