// Planning trail: plans are plans, not entries (rule C-PLAN). This module
// lays planned amounts and actual movements side by side over time.

const DAY_MS = 86400000;
const MAX_DAYS = 100000;

/** Returns milliseconds for a 'YYYY-MM-DD' day, or null if it is not a real day. */
function dayMs(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const ms = Date.UTC(Number(text.slice(0, 4)), Number(text.slice(5, 7)) - 1, Number(text.slice(8, 10)));
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10) === text ? ms : null;
}

/** Returns true when the text is a valid 'YYYY-MM-DD' calendar day. */
function isValidDate(text) {
  return dayMs(text) !== null;
}

/** Checks a plan object; returns { ok, plan, errors } with every error starting '[C-PLAN]'. */
export function loadPlan(obj) {
  const errors = [];

  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, plan: null, errors: ['[C-PLAN] plan is not an object'] };
  }

  if (obj.format !== 'meaat-plan') {
    errors.push('[C-PLAN] plan.format is not "meaat-plan"');
  }
  if (obj.version !== 1) {
    errors.push('[C-PLAN] plan.version is not 1');
  }

  const period = obj.period;
  if (!period || typeof period.from !== 'string' || typeof period.to !== 'string'
    || !isValidDate(period.from) || !isValidDate(period.to)) {
    errors.push('[C-PLAN] plan.period.from/to are not valid dates');
  } else if (period.from > period.to) {
    errors.push('[C-PLAN] plan.period.from is after plan.period.to');
  }

  const lines = Array.isArray(obj.lines) ? obj.lines : null;
  if (!lines) {
    errors.push('[C-PLAN] plan.lines is not an array');
  } else {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line === null || typeof line !== 'object' || Array.isArray(line)) {
        errors.push(`[C-PLAN] line ${i + 1} is not an object`);
        continue;
      }
      if (typeof line.id !== 'string' || line.id.length === 0) {
        errors.push(`[C-PLAN] line ${i + 1} has no id`);
      }
      if (typeof line.account !== 'string' || line.account.length === 0) {
        errors.push(`[C-PLAN] line ${i + 1} has no account`);
      }
      if (typeof line.date !== 'string' || !isValidDate(line.date)) {
        errors.push(`[C-PLAN] line ${i + 1} has an invalid date`);
      } else if (period && typeof period.from === 'string' && typeof period.to === 'string'
        && isValidDate(period.from) && isValidDate(period.to)) {
        if (line.date < period.from || line.date > period.to) {
          errors.push(`[C-PLAN] line ${i + 1} date is outside the period`);
        }
      }
      if (!Number.isInteger(line.amount) || line.amount <= 0) {
        errors.push(`[C-PLAN] line ${i + 1} amount must be a positive integer`);
      }
    }
  }

  return { ok: errors.length === 0, plan: obj, errors };
}

/** Returns one row per calendar day: { date, planned, actual, gap } running totals. */
export function planTrail(movements, plan, account) {
  if (!plan || !plan.period) return [];
  const start = dayMs(plan.period.from);
  const end = dayMs(plan.period.to);
  if (start === null || end === null || start > end) return [];

  const from = plan.period.from;
  const to = plan.period.to;

  const planByDate = new Map();
  if (Array.isArray(plan.lines)) {
    for (const line of plan.lines) {
      if (!line || line.account !== account || typeof line.date !== 'string') continue;
      planByDate.set(line.date, (planByDate.get(line.date) ?? 0) + line.amount);
    }
  }

  const actualByDate = new Map();
  for (const m of movements) {
    if (!m || m.account !== account) continue;
    if (typeof m.date !== 'string' || m.date < from || m.date > to) continue;
    actualByDate.set(m.date, (actualByDate.get(m.date) ?? 0) + m.signed);
  }

  const rows = [];
  let planned = 0;
  let actual = 0;
  let ms = start;
  let days = 0;

  while (ms <= end && days < MAX_DAYS) {
    const date = new Date(ms).toISOString().slice(0, 10);
    planned += planByDate.get(date) ?? 0;
    actual += actualByDate.get(date) ?? 0;
    rows.push({ date, planned, actual, gap: actual - planned });
    ms += DAY_MS;
    days += 1;
  }

  return rows;
}

/** Returns one summary row per account in plan.lines, in first-appearance order. */
export function planSummary(movements, plan) {
  if (!plan || !Array.isArray(plan.lines)) return [];

  const from = plan.period && typeof plan.period.from === 'string' ? plan.period.from : null;
  const to = plan.period && typeof plan.period.to === 'string' ? plan.period.to : null;

  const accounts = [];
  const seen = new Set();
  for (const line of plan.lines) {
    if (line && typeof line.account === 'string' && !seen.has(line.account)) {
      seen.add(line.account);
      accounts.push(line.account);
    }
  }

  const out = [];
  for (const account of accounts) {
    let planned = 0;
    for (const line of plan.lines) {
      if (line && line.account === account) planned += line.amount;
    }

    let actual = 0;
    let accountType = 'unknown';
    let foundType = false;

    for (const m of movements) {
      if (!m || m.account !== account) continue;
      if (!foundType) {
        accountType = m.accountType;
        foundType = true;
      }
      if (from !== null && to !== null && m.date >= from && m.date <= to) {
        actual += m.signed;
      }
    }

    const gap = actual - planned;
    let status;
    if (gap > 0) status = 'over';
    else if (gap < 0) status = 'under';
    else status = 'on';

    let meaning;
    if (status === 'on') {
      meaning = 'on plan';
    } else if (accountType === 'expense') {
      meaning = status === 'over' ? 'overspent' : 'underspent';
    } else if (accountType === 'revenue') {
      meaning = status === 'over' ? 'ahead' : 'behind';
    } else {
      meaning = status === 'over' ? 'above' : 'below';
    }

    out.push({ account, accountType, planned, actual, gap, status, meaning });
  }

  return out;
}
