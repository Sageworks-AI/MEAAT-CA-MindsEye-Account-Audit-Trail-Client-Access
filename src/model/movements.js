// Turns ledger entries into a flat list of movements — one per non-zero line.
// Every trace in later batches reads movements, never raw entries.

export const NATURAL_SIDE = Object.freeze({
  asset: 'debit',
  expense: 'debit',
  liability: 'credit',
  equity: 'credit',
  revenue: 'credit',
});

/** Returns 'debit' or 'credit' for an account type, or null for an unknown type. */
export function naturalSide(type) {
  if (typeof type !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(NATURAL_SIDE, type) ? NATURAL_SIDE[type] : null;
}

/** Returns a Map of account code -> account object for the ledger. */
export function accountIndex(ledger) {
  const map = new Map();
  const accounts = Array.isArray(ledger && ledger.accounts) ? ledger.accounts : [];
  for (const account of accounts) {
    if (account && typeof account.code === 'string' && !map.has(account.code)) {
      map.set(account.code, account);
    }
  }
  return map;
}

/** Returns a frozen array of frozen movements, ordered by seq then line index. */
export function toMovements(ledger) {
  const accounts = accountIndex(ledger);
  const entries = Array.isArray(ledger && ledger.entries) ? ledger.entries : [];

  const entryBySeq = new Map();
  for (const entry of entries) {
    if (entry && Number.isInteger(entry.seq)) entryBySeq.set(entry.seq, entry);
  }

  // A reversal entry points backwards; the reversed entry points forwards via this map.
  const reversedBySeq = new Map();
  for (const entry of entries) {
    if (entry && Number.isInteger(entry.reverses) && Number.isInteger(entry.seq)) {
      reversedBySeq.set(entry.reverses, entry.seq);
    }
  }

  const ordered = [...entries].sort((a, b) => {
    const sa = a && Number.isInteger(a.seq) ? a.seq : 0;
    const sb = b && Number.isInteger(b.seq) ? b.seq : 0;
    return sa - sb;
  });

  const movements = [];

  for (const entry of ordered) {
    if (!entry || !Array.isArray(entry.lines)) continue;

    const seq = entry.seq;
    const date = entry.date;
    const tick = Object.freeze({ date, seq });
    const entryId = typeof entry.id === 'string' ? entry.id : 'unknown';
    const memo = typeof entry.memo === 'string' ? entry.memo : 'unknown';
    const reverses = Number.isInteger(entry.reverses) ? entry.reverses : null;

    const refs = entry.refs && typeof entry.refs === 'object' ? entry.refs : null;
    const refsItem = refs && typeof refs.item === 'string' && refs.item.length > 0 ? refs.item : null;

    let item = 'unknown';
    let itemFrom = 'unknown';
    if (refsItem !== null) {
      item = refsItem;
      itemFrom = 'refs';
    } else if (reverses !== null) {
      const target = entryBySeq.get(reverses);
      const targetRefs = target && target.refs && typeof target.refs === 'object' ? target.refs : null;
      const targetItem = targetRefs && typeof targetRefs.item === 'string' && targetRefs.item.length > 0
        ? targetRefs.item
        : null;
      if (targetItem !== null) {
        item = targetItem;
        itemFrom = 'reversal';
      }
    }

    const source = refs && typeof refs.source === 'string' && refs.source.length > 0 ? refs.source : 'unknown';
    const reversedBy = reversedBySeq.has(seq) ? reversedBySeq.get(seq) : null;

    for (let i = 0; i < entry.lines.length; i += 1) {
      const line = entry.lines[i];
      if (!line || typeof line !== 'object') continue;

      const debit = Number.isInteger(line.debit) ? line.debit : 0;
      const credit = Number.isInteger(line.credit) ? line.credit : 0;
      if (debit <= 0 && credit <= 0) continue;

      const side = debit > 0 ? 'debit' : 'credit';
      const amount = side === 'debit' ? debit : credit;

      const account = accounts.get(line.account);
      const accountName = account && typeof account.name === 'string' ? account.name : 'unknown';
      const accountType = account && typeof account.type === 'string' ? account.type : 'unknown';
      const cash = account ? account.cash === true : false;

      // TODO: when accountType is 'unknown' the natural side cannot be known,
      // so signed is 0 rather than a guess (rule C-UNKNOWN).
      const ns = naturalSide(accountType);
      const signed = ns === null ? 0 : (side === ns ? amount : -amount);

      movements.push(Object.freeze({
        seq,
        line: i,
        date,
        tick,
        entryId,
        memo,
        account: line.account,
        accountName,
        accountType,
        cash,
        side,
        amount,
        signed,
        item,
        itemFrom,
        source,
        reverses,
        reversedBy,
      }));
    }
  }

  return Object.freeze(movements);
}
