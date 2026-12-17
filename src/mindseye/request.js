// MindsEye step 1: what is asked. A request names the open papers, which one
// is Main (focus), the period and the selected entry. It is checked here and
// frozen, so what is asked is never wired straight to what is drawn.
// Zero imports. Runs in Node 20+ and in the browser.

/** Paper types a state may open: codex.papers keys except receipt. */
export const PAPER_TYPES = Object.freeze(['balance_sheet', 'income_statement', 'cash_flow', 'trial_balance']);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Builds a checked, frozen request; returns { ok, request, errors }. */
export function makeRequest({ papers, focus, period, select = null } = {}) {
  const errors = [];
  const list = Array.isArray(papers) ? papers : [];

  if (!Array.isArray(papers) || list.length === 0) {
    errors.push('[C-STATE] a state holds 1 or 3 papers');
  } else if (list.length !== 1 && list.length !== 3) {
    errors.push('[C-STATE] a state holds 1 or 3 papers');
  }
  if (new Set(list).size !== list.length) {
    errors.push('[C-STATE] a paper is listed twice');
  }
  for (const p of list) {
    if (!PAPER_TYPES.includes(p)) errors.push(`[C-UNKNOWN] unknown paper ${String(p)}`);
  }

  const main = focus == null ? list[0] : focus;
  if (list.length > 0 && !list.includes(main)) {
    errors.push(`[C-STATE] focus ${String(main)} is not one of the papers`);
  }

  const from = period && period.from;
  const to = period && period.to;
  if (typeof from !== 'string' || !DATE_RE.test(from) || typeof to !== 'string' || !DATE_RE.test(to)) {
    errors.push('[C-UNKNOWN] period needs from and to as YYYY-MM-DD');
  } else if (from > to) {
    errors.push('[C-UNKNOWN] period from is after to');
  }

  if (select !== null && !(Number.isInteger(select) && select > 0)) {
    errors.push('[C-UNKNOWN] select is not a positive integer seq');
  }

  if (errors.length > 0) return { ok: false, request: null, errors };

  const request = Object.freeze({
    papers: Object.freeze([...list]),
    focus: main,
    sub: Object.freeze(list.filter((p) => p !== main)),
    period: Object.freeze({ from, to, asOf: to }),
    select,
  });
  return { ok: true, request, errors: [] };
}
