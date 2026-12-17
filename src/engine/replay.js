// Rebuilds books inside the MEAAT engine, entry by entry, and checks that the
// engine's head hash equals the books' own head: a FULL hash check (every
// entry id recomputed from its body by the engine's own code), which the
// client cannot do alone (verifyBundle checks file hashes and prevHash links).
//
// The engine module is passed in (the vendor file, imported by the caller),
// so this file never imports vendor/. The full SDK lives only inside
// replayBooks; callers get readOnlyView(sdk) (rule C-MIRROR). The client
// only rebuilds books it already holds: it never writes anyone's money.

import { readOnlyView } from './port.js';

/** Turns a ledger line into an engine draft line, dropping the zero side. */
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

/** Replays a verified ledger in the engine; returns { ok, errors, view, head }. */
export async function replayBooks(engine, ledger) {
  try {
    if (!engine || typeof engine.openEngine !== 'function') {
      return { ok: false, errors: ['[C-UNKNOWN] engine module has no openEngine'], view: null, head: null };
    }
    if (!ledger || !Array.isArray(ledger.accounts) || !Array.isArray(ledger.entries)) {
      return { ok: false, errors: ['[C-UNKNOWN] ledger has no accounts or entries'], view: null, head: null };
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
        return { ok: false, errors: ['[R-CHAIN] engine refused entry ' + entry.seq + ': ' + describe(e)], view: null, head: null };
      }
    }

    const head = await sdk.head();
    const last = entries[entries.length - 1];
    const expected = last ? { seq: last.seq, hash: last.id } : { seq: 0, hash: null };
    if (!head || head.seq !== expected.seq || head.hash !== expected.hash) {
      const got = String(head && head.hash ? head.hash : '').slice(0, 12);
      const want = String(expected.hash || '').slice(0, 12);
      return {
        ok: false,
        errors: ['[R-CHAIN] full hash check failed: the engine rebuilt different books (head ' + got + ' ≠ ' + want + ')'],
        view: null,
        head,
      };
    }
    return { ok: true, errors: [], view: readOnlyView(sdk), head };
  } catch (e) {
    return { ok: false, errors: ['[C-UNKNOWN] engine replay failed: ' + describe(e)], view: null, head: null };
  }
}
