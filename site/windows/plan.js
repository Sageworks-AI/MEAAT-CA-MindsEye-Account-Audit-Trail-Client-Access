// Plan window: plan vs actual. A line chart of planned (dashed) against
// actual (solid) for one plan account at full width, and the plan summary
// for every plan account with its meaning. C-PLAN: plans are plans, never
// entries. Shown only when the books' period is the plan's period.

import { planTrail, planSummary } from '../../src/trace/plan.js';
import { formatMoney, lineChart } from '../chart.js';
import { esc, optionsHtml, entriesHtml, seqsWhere, seqFromTarget, selectedLineHtml } from './common.js';
import { chartSize } from './chart.js';

/** Plan vs actual for the books: whether the periods match, plan accounts, the trail of one account and the summary. */
export function planData(mv, plan, period, account = null) {
  const matches = Boolean(plan && plan.period && period
    && plan.period.from === period.from && plan.period.to === period.to);
  if (!matches) return { matches: false, accounts: [], account: null, trail: [], summary: [] };
  const accounts = [...new Set(plan.lines.map((l) => l.account))];
  const acct = accounts.includes(account) ? account : accounts[0];
  return { matches, accounts, account: acct, trail: planTrail(mv, plan, acct), summary: planSummary(mv, plan) };
}

/** Formats a gap with its sign: +P808.00, −P560.00, P0.00. */
export function gapText(gap) {
  if (gap > 0) return `+${formatMoney(gap)}`;
  if (gap < 0) return `−${formatMoney(-gap)}`;
  return formatMoney(0);
}

let root = null;
let current = null;
const st = { account: null };

/** Draws the Plan window. */
function draw() {
  const ctx = current;
  const d = planData(ctx.mv, ctx.plan, ctx.period, st.account);
  if (!d.matches) {
    const p = ctx.plan && ctx.plan.period;
    root.innerHTML = `<p class="hint">The plan covers ${esc(p ? `${p.from} to ${p.to}` : 'no period')}; these books cover ${esc(ctx.period.from)} to ${esc(ctx.period.to)}, so there is nothing to compare.</p>`;
    return;
  }
  st.account = d.account;
  const name = (code) => (ctx.mv.find((m) => m.account === code) || {}).accountName || '';
  const size = chartSize(root.clientWidth - 48);
  const svg = lineChart({
    days: d.trail.map((r) => r.date),
    series: [
      { name: 'planned', values: d.trail.map((r) => r.planned), style: 'planned' },
      { name: 'actual', values: d.trail.map((r) => r.actual), style: 'actual' },
    ],
    ...size,
  });
  const rows = d.summary.map((r) => `<tr class="${r.account === d.account ? 'on' : ''}" data-account="${esc(r.account)}"><td>${esc(r.account)} ${esc(name(r.account))}</td>`
    + `<td class="cl-num-col">${esc(formatMoney(r.planned))}</td><td class="cl-num-col">${esc(formatMoney(r.actual))}</td>`
    + `<td class="cl-num-col">${esc(gapText(r.gap))}</td><td class="meaning meaning-${esc(r.meaning.replace(/ /g, '-'))}">${esc(r.meaning)}</td></tr>`).join('');
  root.innerHTML = `<div class="toolbar">
      <label>Plan account <select id="pl-account">${optionsHtml(d.accounts.map((a) => ({ value: a, label: `${a} ${name(a)}` })), d.account)}</select></label>
      <span class="legend-line"><svg width="28" height="10" aria-hidden="true"><line x1="0" y1="5" x2="28" y2="5" class="line-planned"/></svg> planned</span>
      <span class="legend-line"><svg width="28" height="10" aria-hidden="true"><line x1="0" y1="5" x2="28" y2="5" class="line-actual"/></svg> actual</span>
      <span class="hint">${esc(ctx.plan.rule || 'C-PLAN')}</span>
    </div>
    <section class="chart-wrap"><div class="chart" style="min-width:${size.width}px">${svg}</div></section>
    <h3 class="cl-h3">Plan summary (${esc(ctx.plan.period.from)} to ${esc(ctx.plan.period.to)})</h3>
    <table class="cl-lines plan-summary"><thead><tr><th>Account</th><th class="cl-num-col">Planned</th><th class="cl-num-col">Actual</th><th class="cl-num-col">Gap</th><th>Meaning</th></tr></thead><tbody>${rows}</tbody></table>
    ${selectedLineHtml(ctx.mv, ctx.selectedSeq)}
    <h3 class="cl-h3">Entries on ${esc(d.account)} ${esc(name(d.account))}</h3>
    ${entriesHtml(ctx.mv, seqsWhere(ctx.mv, (m) => m.account === d.account), { selected: ctx.selectedSeq })}`;
  root.querySelector('#pl-account').addEventListener('change', (e) => { st.account = e.target.value; draw(); });
}

/** Mounts the Plan window into a container. */
export function mount(container, ctx) {
  root = container;
  current = ctx;
  root.addEventListener('click', (e) => {
    const row = e.target.closest('tr[data-account]');
    if (row) { st.account = row.getAttribute('data-account'); draw(); return; }
    const seq = seqFromTarget(e.target);
    if (seq) current.select(seq);
  });
  draw();
}

/** Redraws the Plan window for new books or a new selection. */
export function update(ctx) {
  current = ctx;
  draw();
}
