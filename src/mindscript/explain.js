// MindScript: explains every movement with rule IDs from the codex.
// Explanations are computed from the data with fixed sentence templates.

import { amountPath } from '../trace/amount.js';
import { papersFor, PAPER_ORDER } from '../trace/overlay.js';
import { twinTags } from '../trace/twins.js';
import { naturalSide, accountIndex } from '../model/movements.js';

/** Recursively freezes a value so explainEntry records cannot be mutated. */
function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

/** Returns 'MS-' plus the number padded to 4 digits, e.g. msId(6) === 'MS-0006'. */
export function msId(n) {
  return 'MS-' + String(n).padStart(4, '0');
}

/** Returns the sort rank of a paper; unknown papers sort after the known ones. */
function rankOf(paper) {
  const index = PAPER_ORDER.indexOf(paper);
  return index === -1 ? PAPER_ORDER.length : index;
}

/** Returns a Set of papers as an array sorted by PAPER_ORDER, unknown last. */
function sortPapers(set) {
  return [...set].sort((a, b) => {
    const d = rankOf(a) - rankOf(b);
    if (d !== 0) return d;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

/** Returns a frozen MindScript record explaining one entry, or null if seq has no movements. */
export function explainEntry(ledger, movements, seq) {
  const list = [];
  for (const m of movements) {
    if (m && m.seq === seq) list.push(m);
  }
  if (list.length === 0) return null;

  const entryMap = new Map();
  if (ledger && Array.isArray(ledger.entries)) {
    for (const e of ledger.entries) {
      if (e && Number.isInteger(e.seq)) entryMap.set(e.seq, e);
    }
  }
  const entry = entryMap.get(seq) ?? null;

  const first = list[0];
  const move = amountPath(movements, seq);

  const paperSet = new Set();
  for (const m of list) {
    for (const paper of papersFor(m)) paperSet.add(paper);
  }
  const papers = sortPapers(paperSet);

  const codes = [];
  const seenCodes = new Set();
  for (const m of list) {
    if (!seenCodes.has(m.account)) {
      seenCodes.add(m.account);
      codes.push(m.account);
    }
  }

  const because = [];
  const total = move ? move.total : 0;
  because.push({ rule: 'R-BAL', text: `debits ${total} = credits ${total}` });
  because.push({ rule: 'R-MIN', text: `${list.length} lines, between 2 and 32` });
  because.push({ rule: 'R-ACC', text: `accounts ${codes.join(', ')} exist` });

  for (const m of list) {
    const ns = naturalSide(m.accountType);
    const verb = m.side === ns ? 'raises' : 'lowers';
    because.push({ rule: 'R-SIDE', text: `${m.accountName} is ${m.accountType}; a ${m.side} ${verb} it` });
  }

  if (entry && typeof entry.prevHash === 'string') {
    if (seq === 1) {
      if (entry.prevHash === '0'.repeat(64)) {
        because.push({ rule: 'R-CHAIN', text: 'first entry; links to genesis' });
      }
    } else {
      const prevEntry = entryMap.get(seq - 1);
      if (prevEntry && entry.prevHash === prevEntry.id) {
        because.push({ rule: 'R-CHAIN', text: `links to entry ${seq - 1}` });
      }
    }
  }

  if (entry && entry.reverses !== undefined && entry.reverses !== null) {
    because.push({ rule: 'R-REV', text: `reverses entry ${entry.reverses}; nothing was edited` });
  }

  if (first.reversedBy !== null && first.reversedBy !== undefined) {
    because.push({ rule: 'R-REV', text: `reversed later by entry ${first.reversedBy}` });
  }

  const tags = twinTags(movements);
  const kinds = tags[seq];
  if (kinds && kinds.length > 0) {
    because.push({ rule: 'C-TWIN', text: `twin (${kinds.join(', ')}); tagged for review, not merged` });
  }

  const effectAccounts = [];
  const seenEffect = new Set();
  for (const m of list) {
    if (!seenEffect.has(m.account)) {
      seenEffect.add(m.account);
      effectAccounts.push(m.account);
    }
  }

  const effect = [];
  for (const account of effectAccounts) {
    let before = 0;
    for (const m of movements) {
      if (m && m.account === account && m.seq < seq) before += m.signed;
    }
    let thisSigned = 0;
    for (const m of list) {
      if (m.account === account) thisSigned += m.signed;
    }
    const found = list.find((m) => m.account === account);
    const accountName = found ? found.accountName : 'unknown';
    effect.push({ account, accountName, before, after: before + thisSigned });
  }

  const record = {
    id: msId(seq),
    explains: seq,
    entryId: entry ? entry.id : first.entryId,
    date: entry ? entry.date : first.date,
    memo: entry ? entry.memo : first.memo,
    item: first.item,
    source: first.source,
    move: move ? { from: move.from, to: move.to, total: move.total } : { from: [], to: [], total: 0 },
    papers,
    because,
    effect,
  };

  return deepFreeze(record);
}

/** Checks a draft entry against the entry rules without posting anything. */
export function explainDraft(ledger, draft) {
  const checks = [];
  const lines = draft && Array.isArray(draft.lines) ? draft.lines : [];
  const n = lines.length;
  const accounts = accountIndex(ledger);

  const memoOk = draft && typeof draft.memo === 'string' && draft.memo.length > 0;
  checks.push({ rule: 'R-MEMO', pass: memoOk, text: memoOk ? 'memo given' : 'memo is required' });

  const minOk = n >= 2;
  checks.push({ rule: 'R-MIN', pass: minOk, text: minOk ? `${n} lines` : `needs at least 2 lines, has ${n}` });

  const maxOk = n <= 32;
  checks.push({ rule: 'R-MAX', pass: maxOk, text: maxOk ? `${n} lines` : `at most 32 lines, has ${n}` });

  let sidePass = true;
  let sideText = 'each line has one side';
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] || {};
    const debit = line.debit ?? 0;
    const credit = line.credit ?? 0;
    const valid = Number.isInteger(debit) && Number.isInteger(credit)
      && ((debit > 0 && credit === 0) || (credit > 0 && debit === 0));
    if (!valid) {
      sidePass = false;
      sideText = `line ${i + 1} must have exactly one of debit or credit`;
      break;
    }
  }
  checks.push({ rule: 'R-SIDE', pass: sidePass, text: sideText });

  let negPass = true;
  let negText = 'no negative amounts';
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] || {};
    const debit = line.debit ?? 0;
    const credit = line.credit ?? 0;
    if ((typeof debit === 'number' && debit < 0) || (typeof credit === 'number' && credit < 0)) {
      negPass = false;
      negText = `line ${i + 1} has a negative amount`;
      break;
    }
  }
  checks.push({ rule: 'R-NEG', pass: negPass, text: negText });

  let accPass = true;
  let accText = 'all accounts exist';
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] || {};
    if (typeof line.account !== 'string' || !accounts.has(line.account)) {
      accPass = false;
      accText = `account ${line.account} does not exist`;
      break;
    }
  }
  checks.push({ rule: 'R-ACC', pass: accPass, text: accText });

  let debits = 0;
  let credits = 0;
  for (const line of lines) {
    if (!line) continue;
    debits += line.debit ?? 0;
    credits += line.credit ?? 0;
  }
  const balPass = debits === credits;
  checks.push({
    rule: 'R-BAL',
    pass: balPass,
    text: balPass ? `debits ${debits} = credits ${credits}` : `debits ${debits} ≠ credits ${credits}`,
  });

  const zeroPass = debits > 0;
  checks.push({
    rule: 'R-ZERO',
    pass: zeroPass,
    text: zeroPass ? 'entry has value' : 'entry has zero value',
  });

  const ok = checks.every((ch) => ch.pass);
  return { ok, checks };
}

/** Renders an explainEntry record as plain text lines. */
export function toText(record) {
  const lines = [];
  lines.push(`${record.id}  explains entry ${record.explains}  ${record.date}`);

  const fromNames = (record.move.from || []).map((f) => `${f.account} ${f.accountName}`).join(' + ');
  const toNames = (record.move.to || []).map((f) => `${f.account} ${f.accountName}`).join(' + ');
  lines.push(`  move    ${record.move.total}  ${fromNames} -> ${toNames}`);

  for (const b of record.because) {
    lines.push(`  because ${b.rule.padEnd(8)}${b.text}`);
  }
  for (const e of record.effect) {
    lines.push(`  effect  ${e.account} ${e.accountName} ${e.before} -> ${e.after}`);
  }
  lines.push(`  papers  ${record.papers.join(', ')}`);

  return lines.join('\n');
}
