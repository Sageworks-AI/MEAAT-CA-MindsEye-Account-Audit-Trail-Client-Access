// The overlay between papers: for any movement or entry, which accounting
// papers it shows up on. Lets one amount land on several papers at once.

import { papersForAccountType } from '../codex.js';

export const PAPER_ORDER = Object.freeze([
  'balance_sheet',
  'income_statement',
  'cash_flow',
  'trial_balance',
]);

/** Returns the papers one movement touches. */
export function papersFor(movement) {
  if (!movement) return ['unknown'];
  return papersForAccountType(movement.accountType, movement.cash);
}

/** Returns the sort rank of a paper; anything not in PAPER_ORDER (e.g. 'unknown') goes last. */
function rankOf(paper) {
  const index = PAPER_ORDER.indexOf(paper);
  return index === -1 ? PAPER_ORDER.length : index;
}

/** Returns the papers of a Set as an array sorted by PAPER_ORDER, unknown last. */
function sortPapers(set) {
  return [...set].sort((a, b) => {
    const d = rankOf(a) - rankOf(b);
    if (d !== 0) return d;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

/** Returns a Map of seq -> array of movements for that seq. */
function groupBySeq(movements) {
  const map = new Map();
  for (const m of movements) {
    if (!m) continue;
    const list = map.get(m.seq);
    if (list) list.push(m);
    else map.set(m.seq, [m]);
  }
  return map;
}

/** Returns the sorted union of papers touched by a list of movements. */
function papersOf(list) {
  const set = new Set();
  for (const m of list) {
    for (const paper of papersFor(m)) set.add(paper);
  }
  return sortPapers(set);
}

/** Returns { seq, date, item, papers, byPaper } for one entry, or null if it has no movements. */
export function overlayEntry(movements, seq) {
  const list = groupBySeq(movements).get(seq);
  if (!list || list.length === 0) return null;

  const papers = papersOf(list);
  const byPaper = {};
  for (const paper of papers) byPaper[paper] = [];
  for (const m of list) {
    for (const paper of papersFor(m)) byPaper[paper].push(m);
  }

  const first = list[0];
  return { seq, date: first.date, item: first.item, papers, byPaper };
}

/** Returns one small overlay per distinct seq, in seq order: { seq, date, item, papers, paperCount }. */
export function overlayAll(movements) {
  const grouped = groupBySeq(movements);
  const seqs = [...grouped.keys()].sort((a, b) => a - b);

  const out = [];
  for (const seq of seqs) {
    const list = grouped.get(seq);
    const papers = papersOf(list);
    const first = list[0];
    out.push({ seq, date: first.date, item: first.item, papers, paperCount: papers.length });
  }
  return out;
}

/** Returns the papers two entries both touch, in PAPER_ORDER. */
export function sharedPapers(movements, seqA, seqB) {
  const grouped = groupBySeq(movements);
  const listA = grouped.get(seqA) ?? [];
  const listB = grouped.get(seqB) ?? [];

  const setA = new Set(papersOf(listA));
  const setB = new Set(papersOf(listB));

  const shared = new Set();
  for (const paper of setA) {
    if (setB.has(paper)) shared.add(paper);
  }
  return sortPapers(shared);
}
