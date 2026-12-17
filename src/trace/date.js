// Date traces: date x items (what moved each day) and date x money
// (how much moved each day). Always steps in UTC, never local time.

const DAY_MS = 86400000;
const MAX_DAYS = 100000;

/** Returns milliseconds for a 'YYYY-MM-DD' day, or null if it is not a real day. */
function dayMs(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const ms = Date.UTC(Number(text.slice(0, 4)), Number(text.slice(5, 7)) - 1, Number(text.slice(8, 10)));
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10) === text ? ms : null;
}

/** Returns sorted distinct dates that have at least one movement. */
export function activeDays(movements) {
  const set = new Set();
  for (const m of movements) {
    if (m && typeof m.date === 'string') set.add(m.date);
  }
  return [...set].sort();
}

/** Returns one row per calendar day: [{ date, items: { itemName: distinct seq count } }]. */
export function dateItems(movements, from, to) {
  const start = dayMs(from);
  const end = dayMs(to);
  if (start === null || end === null || start > end) return [];

  const byDate = new Map();

  for (const m of movements) {
    if (!m || typeof m.date !== 'string') continue;
    if (m.date < from || m.date > to) continue;

    let dayMap = byDate.get(m.date);
    if (!dayMap) {
      dayMap = new Map();
      byDate.set(m.date, dayMap);
    }
    let seqSet = dayMap.get(m.item);
    if (!seqSet) {
      seqSet = new Set();
      dayMap.set(m.item, seqSet);
    }
    seqSet.add(m.seq);
  }

  const rows = [];
  let ms = start;
  let days = 0;

  while (ms <= end && days < MAX_DAYS) {
    const date = new Date(ms).toISOString().slice(0, 10);
    const dayMap = byDate.get(date);
    const items = {};
    if (dayMap) {
      for (const [item, seqSet] of dayMap) items[item] = seqSet.size;
    }
    rows.push({ date, items });
    ms += DAY_MS;
    days += 1;
  }

  return rows;
}

/** Returns one row per calendar day: [{ date, debit, credit, count }], filterable. */
export function dateMoney(movements, from, to, filter = {}) {
  const start = dayMs(from);
  const end = dayMs(to);
  if (start === null || end === null || start > end) return [];

  const account = filter && typeof filter.account === 'string' ? filter.account : null;
  const item = filter && typeof filter.item === 'string' ? filter.item : null;

  const byDate = new Map();

  for (const m of movements) {
    if (!m || typeof m.date !== 'string') continue;
    if (m.date < from || m.date > to) continue;
    if (account !== null && m.account !== account) continue;
    if (item !== null && m.item !== item) continue;

    let bucket = byDate.get(m.date);
    if (!bucket) {
      bucket = { debit: 0, credit: 0, count: 0 };
      byDate.set(m.date, bucket);
    }
    if (m.side === 'debit') bucket.debit += m.amount;
    else if (m.side === 'credit') bucket.credit += m.amount;
    bucket.count += 1;
  }

  const rows = [];
  let ms = start;
  let days = 0;

  while (ms <= end && days < MAX_DAYS) {
    const date = new Date(ms).toISOString().slice(0, 10);
    const bucket = byDate.get(date);
    rows.push({
      date,
      debit: bucket ? bucket.debit : 0,
      credit: bucket ? bucket.credit : 0,
      count: bucket ? bucket.count : 0,
    });
    ms += DAY_MS;
    days += 1;
  }

  return rows;
}

/** Returns all movements on that date, in tick order. */
export function sameDay(movements, date) {
  const out = [];
  for (const m of movements) {
    if (m && m.date === date) out.push(m);
  }
  return out;
}
