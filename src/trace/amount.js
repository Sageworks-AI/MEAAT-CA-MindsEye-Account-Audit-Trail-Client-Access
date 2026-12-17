// Amount trace: every place one thebe amount appears, which side it sits on
// and which account it touches. Also the money path of a single entry.

import { papersFor } from './overlay.js';

/** Returns every movement whose amount equals the exact integer, plus summary facts. */
export function traceAmount(movements, amount) {
  const empty = {
    amount,
    hits: [],
    seqs: [],
    accounts: [],
    sides: { debit: 0, credit: 0 },
  };

  if (!Number.isInteger(amount) || amount <= 0) {
    return { ...empty, errors: ['[C-UNKNOWN] amount must be a positive integer'] };
  }

  const hits = [];
  const seqs = [];
  const seenSeqs = new Set();
  const accounts = [];
  const seenAccounts = new Set();
  let debitCount = 0;
  let creditCount = 0;

  for (const m of movements) {
    if (!m || m.amount !== amount) continue;

    hits.push({
      seq: m.seq,
      date: m.date,
      account: m.account,
      accountName: m.accountName,
      side: m.side,
      item: m.item,
      papers: papersFor(m),
      reverses: m.reverses,
      reversedBy: m.reversedBy,
    });

    if (!seenSeqs.has(m.seq)) {
      seenSeqs.add(m.seq);
      seqs.push(m.seq);
    }
    if (!seenAccounts.has(m.account)) {
      seenAccounts.add(m.account);
      accounts.push(m.account);
    }
    if (m.side === 'debit') debitCount += 1;
    else if (m.side === 'credit') creditCount += 1;
  }

  return { amount, hits, seqs, accounts, sides: { debit: debitCount, credit: creditCount } };
}

/** Returns the money path of one entry: credits (from) and debits (to), or null if absent. */
export function amountPath(movements, seq) {
  const list = [];
  for (const m of movements) {
    if (m && m.seq === seq) list.push(m);
  }
  if (list.length === 0) return null;

  const from = [];
  const to = [];
  let total = 0;

  for (const m of list) {
    const entry = { account: m.account, accountName: m.accountName, amount: m.amount };
    if (m.side === 'credit') from.push(entry);
    else if (m.side === 'debit') {
      to.push(entry);
      total += m.amount;
    }
  }

  const first = list[0];
  return {
    seq,
    date: first.date,
    memo: first.memo,
    item: first.item,
    from,
    to,
    total,
    reversal: { reverses: first.reverses, reversedBy: first.reversedBy },
  };
}
