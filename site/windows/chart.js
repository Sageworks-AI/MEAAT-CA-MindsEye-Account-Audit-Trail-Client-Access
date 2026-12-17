// Chart window: balance over time, date × money and date × items, each at
// the full window width (never smaller than 960 drawing units, at least 420
// high), with the entries list for what is drawn underneath. Clicking a
// mark, bar or cell selects that entry for the whole app.

import { balanceSeries, dailySeries } from '../../src/model/balances.js';
import { dateMoney, dateItems, sameDay } from '../../src/trace/date.js';
import { listItems } from '../../src/trace/item.js';
import { twinTags } from '../../src/trace/twins.js';
import { formatMoney, lineChart, barChart, gridChart } from '../chart.js';
import { esc, stepDays, movedAccounts, seqsWhere, optionsHtml, subTabsHtml, entriesHtml, seqFromTarget, selectedLineHtml } from './common.js';

export const CHART_SUBS = Object.freeze([['balance', 'Balance over time'], ['money', 'Date × money'], ['items', 'Date × items']]);
export const MIN_WIDTH = 960;
export const MIN_HEIGHT = 420;

/** Returns the drawing size for a window of the given pixel width. */
export function chartSize(px) {
  return { width: Math.max(MIN_WIDTH, Math.floor(Number(px) || 0)), height: MIN_HEIGHT };
}

/** Balance over time for one account: movement points, daily points, closing, markers and seqs. */
export function balanceData(mv, account, from, to) {
  const points = balanceSeries(mv, account);
  const daily = dailySeries(mv, account, from, to);
  const markers = mv.filter((m) => m.account === account).map((m) => ({ date: m.date, side: m.side, label: `#${m.seq} ${m.memo}`, seq: m.seq }));
  return {
    points,
    daily,
    closing: daily.length ? daily[daily.length - 1].balance : 0,
    markers,
    seqs: seqsWhere(mv, (m) => m.account === account),
  };
}

/** Date × money for one account (and one item, when given): rows per day and seqs. */
export function moneyData(mv, from, to, account, item = '') {
  const filter = { account };
  if (item) filter.item = item;
  const rows = dateMoney(mv, from, to, filter);
  return { rows, seqs: seqsWhere(mv, (m) => m.account === account && (!item || m.item === item)) };
}

/** Date × items: one grid row per item (or just the chosen one), counts per day, and seqs. */
export function itemsData(mv, from, to, item = '') {
  const days = stepDays(from, to);
  const byDate = new Map(dateItems(mv, from, to).map((r) => [r.date, r.items]));
  const items = listItems(mv).map((i) => i.item).filter((i) => !item || i === item);
  const rows = items.map((label) => ({ label, counts: days.map((d) => (byDate.get(d) || {})[label] ?? 0) }));
  return { days, rows, seqs: seqsWhere(mv, (m) => !item || m.item === item) };
}

let root = null;
let current = null;
const st = { sub: 'balance', account: '1000', item: '' };

/** Draws the chart, its summary line and the entries list. */
function draw() {
  const ctx = current;
  const { from, to } = ctx.period;
  const accounts = movedAccounts(ctx.mv);
  if (!accounts.some((a) => a.code === st.account) && accounts.length) st.account = accounts[0].code;
  const items = listItems(ctx.mv).map((i) => i.item);
  if (st.item && !items.includes(st.item)) st.item = '';

  const wrap = root.querySelector('.chart-wrap');
  const size = chartSize(wrap.clientWidth - 16);
  const days = stepDays(from, to);
  let svg = '';
  let summary = '';
  let seqs = [];
  if (st.sub === 'balance') {
    const d = balanceData(ctx.mv, st.account, from, to);
    svg = lineChart({ days, series: [{ name: st.account, values: d.daily.map((p) => p.balance), style: 'actual' }], markers: d.markers, ...size });
    summary = `${d.points.length} movement points · ${d.daily.length} daily points · closing ${formatMoney(d.closing)}`;
    seqs = d.seqs;
  } else if (st.sub === 'money') {
    const d = moneyData(ctx.mv, from, to, st.account, st.item);
    svg = barChart({ days, debit: d.rows.map((r) => r.debit), credit: d.rows.map((r) => r.credit), ...size });
    const dr = d.rows.reduce((a, r) => a + r.debit, 0);
    const cr = d.rows.reduce((a, r) => a + r.credit, 0);
    summary = `debit ${formatMoney(dr)} · credit ${formatMoney(cr)} · ${d.rows.reduce((a, r) => a + r.count, 0)} movements`;
    const sel = ctx.mv.find((m) => m.seq === ctx.selectedSeq);
    const day = sel ? d.rows.find((r) => r.date === sel.date) : null;
    if (day) summary += ` · on ${day.date}: debit ${formatMoney(day.debit)}, credit ${formatMoney(day.credit)}, ${day.count} movement${day.count === 1 ? '' : 's'}`;
    seqs = d.seqs;
  } else {
    const d = itemsData(ctx.mv, from, to, st.item);
    svg = gridChart({ days: d.days, rows: d.rows, width: size.width });
    summary = `${d.rows.length} item${d.rows.length === 1 ? '' : 's'} across ${d.days.length} days`;
    seqs = d.seqs;
  }

  root.querySelector('.subtabs-slot').innerHTML = subTabsHtml(CHART_SUBS, st.sub);
  root.querySelector('#ch-account').innerHTML = optionsHtml(accounts.map((a) => ({ value: a.code, label: `${a.code} ${a.name}` })), st.account);
  root.querySelector('#ch-account').closest('label').hidden = st.sub === 'items';
  root.querySelector('#ch-item').innerHTML = optionsHtml([{ value: '', label: 'All items' }, ...items.map((i) => ({ value: i, label: i }))], st.item);
  root.querySelector('#ch-item').closest('label').hidden = st.sub === 'balance';
  root.querySelector('.chart').innerHTML = svg;
  root.querySelector('.chart').style.minWidth = `${size.width}px`;
  root.querySelector('.chart-summary').innerHTML = `${st.sub !== 'items' ? '<span class="chip chip-debit">debit</span> <span class="chip chip-credit">credit</span> ' : ''}${esc(summary)}`;
  root.querySelector('.chart-selected').innerHTML = selectedLineHtml(ctx.mv, ctx.selectedSeq);
  root.querySelector('.chart-entries').innerHTML = entriesHtml(ctx.mv, seqs, { selected: ctx.selectedSeq, tags: twinTags(ctx.mv) });
}

/** Mounts the Chart window into a container. */
export function mount(container, ctx) {
  root = container;
  current = ctx;
  root.innerHTML = `<div class="subtabs-slot"></div>
    <div class="toolbar">
      <label>Account <select id="ch-account"></select></label>
      <label>Item <select id="ch-item"></select></label>
    </div>
    <section class="chart-wrap"><div class="chart"></div></section>
    <p class="chart-summary hint"></p>
    <div class="chart-selected"></div>
    <h3 class="cl-h3">Entries drawn</h3>
    <div class="chart-entries"></div>`;
  root.addEventListener('click', (e) => {
    const sub = e.target.closest('[data-sub]');
    if (sub) { st.sub = sub.getAttribute('data-sub'); draw(); return; }
    const seq = seqFromTarget(e.target);
    if (seq) { current.select(seq); return; }
    const cell = e.target.closest('[data-date]');
    if (cell) {
      const date = cell.getAttribute('data-date');
      const item = cell.getAttribute('data-item');
      const hit = sameDay(current.mv, date).find((m) => (st.sub === 'items' ? m.item === item : m.account === st.account));
      if (hit) current.select(hit.seq);
    }
  });
  root.querySelector('#ch-account').addEventListener('change', (e) => { st.account = e.target.value; draw(); });
  root.querySelector('#ch-item').addEventListener('change', (e) => { st.item = e.target.value; draw(); });
  draw();
}

/** Redraws the Chart window for new books or a new selection. */
export function update(ctx) {
  current = ctx;
  draw();
}
