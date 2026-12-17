// Item trace: follow one item (e.g. 'bread') through every entry and account.

/** Returns one summary per item, alphabetical with 'unknown' last. */
export function listItems(movements) {
  const byItem = new Map();

  for (const m of movements) {
    if (!m) continue;
    let entry = byItem.get(m.item);
    if (!entry) {
      entry = { item: m.item, seqs: new Set(), debit: 0, credit: 0 };
      byItem.set(m.item, entry);
    }
    entry.seqs.add(m.seq);
    if (m.side === 'debit') entry.debit += m.amount;
    else if (m.side === 'credit') entry.credit += m.amount;
  }

  const items = [...byItem.values()].map((e) => ({
    item: e.item,
    entries: e.seqs.size,
    debit: e.debit,
    credit: e.credit,
  }));

  items.sort((a, b) => {
    if (a.item === 'unknown' && b.item !== 'unknown') return 1;
    if (b.item === 'unknown' && a.item !== 'unknown') return -1;
    return a.item < b.item ? -1 : a.item > b.item ? 1 : 0;
  });

  return items;
}

/** Returns everything one item did: movements, seqs, signed total per account, date range. */
export function traceItem(movements, item) {
  const filtered = [];
  for (const m of movements) {
    if (m && m.item === item) filtered.push(m);
  }

  const seqs = [];
  const seenSeqs = new Set();
  const byAccount = {};
  let firstDate = null;
  let lastDate = null;

  for (const m of filtered) {
    if (!seenSeqs.has(m.seq)) {
      seenSeqs.add(m.seq);
      seqs.push(m.seq);
    }
    byAccount[m.account] = (byAccount[m.account] ?? 0) + m.signed;
    if (firstDate === null || m.date < firstDate) firstDate = m.date;
    if (lastDate === null || m.date > lastDate) lastDate = m.date;
  }

  return { item, movements: filtered, seqs, byAccount, firstDate, lastDate };
}
