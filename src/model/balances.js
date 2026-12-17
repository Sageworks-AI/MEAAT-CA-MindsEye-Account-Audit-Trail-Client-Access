// Running balances over time. Feeds the trading-style chart later:
// time on the x-axis, money on the y-axis. Works on movements.js output.

const DAY_MS = 86400000;
const MAX_DAYS = 100000;

/** Returns milliseconds for a 'YYYY-MM-DD' day, or null if it is not a real day. */
function dayMs(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const ms = Date.UTC(Number(text.slice(0, 4)), Number(text.slice(5, 7)) - 1, Number(text.slice(8, 10)));
  if (!Number.isFinite(ms)) return null;
  const roundTrip = new Date(ms).toISOString().slice(0, 10);
  if (roundTrip !== text) return null;
  return ms;
}

/** Returns one point per movement of that account: { date, seq, change, balance }. */
export function balanceSeries(movements, accountCode) {
  const points = [];
  let balance = 0;
  for (const m of movements) {
    if (!m || m.account !== accountCode) continue;
    balance += m.signed;
    points.push({ date: m.date, seq: m.seq, change: m.signed, balance });
  }
  return points;
}

/** Returns { accountCode: balance } summing signed amounts for movements on or before uptoDate. */
export function balancesAt(movements, uptoDate) {
  const out = {};
  for (const m of movements) {
    if (!m || typeof m.date !== 'string' || m.date > uptoDate) continue;
    out[m.account] = (out[m.account] ?? 0) + m.signed;
  }
  return out;
}

/** Returns one point per calendar day from 'from' to 'to': { date, balance, changes }. */
export function dailySeries(movements, accountCode, from, to) {
  const start = dayMs(from);
  const end = dayMs(to);
  if (start === null || end === null || start > end) return [];

  const byDate = new Map();
  // Anything dated before the window sets the opening balance so the range is correct
  // even when it starts mid-period. With no earlier movements the opening balance is 0.
  let opening = 0;

  for (const m of movements) {
    if (!m || m.account !== accountCode || typeof m.date !== 'string') continue;
    if (m.date < from) {
      opening += m.signed;
      continue;
    }
    if (m.date > to) continue;
    const bucket = byDate.get(m.date);
    if (bucket) {
      bucket.sum += m.signed;
      bucket.count += 1;
    } else {
      byDate.set(m.date, { sum: m.signed, count: 1 });
    }
  }

  const points = [];
  let balance = opening;
  let ms = start;
  let days = 0;

  // Stepping in UTC keeps the same day boundaries on every machine (never local time).
  while (ms <= end && days < MAX_DAYS) {
    const date = new Date(ms).toISOString().slice(0, 10);
    const bucket = byDate.get(date);
    if (bucket) balance += bucket.sum;
    points.push({ date, balance, changes: bucket ? bucket.count : 0 });
    ms += DAY_MS;
    days += 1;
  }

  return points;
}

/** Returns { debits, credits, balanced } with integer totals of movement amounts by side. */
export function trialBalance(movements) {
  let debits = 0;
  let credits = 0;
  for (const m of movements) {
    if (!m) continue;
    if (m.side === 'debit') debits += m.amount;
    else if (m.side === 'credit') credits += m.amount;
  }
  return { debits, credits, balanced: debits === credits };
}
