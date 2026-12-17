// Rule C-TWIN: entries sharing date, item and/or amount are TAGGED for review,
// never merged. Reversal entries are fixes, not records, and are not grouped.

export const TWIN_KINDS = Object.freeze([
  'date+item+amount',
  'date+amount',
  'date+item',
  'item+amount',
]);

/** Builds one summary per seq from its movements, ordered by seq. */
function buildSummaries(movements) {
  const bySeq = new Map();

  for (const m of movements) {
    if (!m) continue;
    let s = bySeq.get(m.seq);
    if (!s) {
      s = {
        seq: m.seq,
        date: m.date,
        item: m.item,
        amount: 0,
        reverses: m.reverses,
        reversedBy: m.reversedBy,
      };
      bySeq.set(m.seq, s);
    }
    if (m.side === 'debit') s.amount += m.amount;
  }

  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/** Returns the grouping key for a summary under one twin kind. */
function keyFor(kind, s) {
  switch (kind) {
    case 'date+item+amount': return `${s.date}|${s.item}|${s.amount}`;
    case 'date+amount': return `${s.date}|${s.amount}`;
    case 'date+item': return `${s.date}|${s.item}`;
    case 'item+amount': return `${s.item}|${s.amount}`;
    default: return null;
  }
}

/** Returns all twin groups across entries, strongest kind first, then key order. */
export function findTwins(movements) {
  const all = buildSummaries(movements);
  const summaries = all.filter((s) => s.reverses === null);
  const summaryBySeq = new Map(summaries.map((s) => [s.seq, s]));

  const found = [];
  const seenSeqSets = new Set();

  for (const kind of TWIN_KINDS) {
    const groups = new Map();

    for (const s of summaries) {
      const key = keyFor(kind, s);
      if (key === null) continue;
      const list = groups.get(key);
      if (list) list.push(s.seq);
      else groups.set(key, [s.seq]);
    }

    const keys = [...groups.keys()].sort();

    for (const key of keys) {
      const seqs = groups.get(key);
      if (seqs.length < 2) continue;

      seqs.sort((a, b) => a - b);
      const sig = seqs.join(',');
      if (seenSeqSets.has(sig)) continue;
      seenSeqSets.add(sig);

      let unreversed = 0;
      for (const seq of seqs) {
        const s = summaryBySeq.get(seq);
        if (s && s.reversedBy === null) unreversed += 1;
      }
      const status = unreversed <= 1 ? 'resolved' : 'open';

      found.push({ kind, key, seqs, status, rule: 'C-TWIN' });
    }
  }

  return found;
}

/** Returns { seq: [kinds] } for every seq that sits in at least one twin group. */
export function twinTags(movements) {
  const found = findTwins(movements);
  const tags = {};

  for (const group of found) {
    for (const seq of group.seqs) {
      if (!tags[seq]) tags[seq] = [];
      tags[seq].push(group.kind);
    }
  }

  return tags;
}
