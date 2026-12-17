// Trace lab window: Amount, Item, Date and Twins, each at full width with
// its chart where it has one and its list. Reads the movements only; every
// result comes from src/trace. Clicking an entry selects it for the whole app.

import { traceAmount, amountPath } from '../../src/trace/amount.js';
import { listItems, traceItem } from '../../src/trace/item.js';
import { dateItems, dateMoney, sameDay } from '../../src/trace/date.js';
import { findTwins, twinTags } from '../../src/trace/twins.js';
import { formatMoney, barChart, gridChart } from '../chart.js';
import { esc, stepDays, optionsHtml, subTabsHtml, entriesHtml, seqFromTarget, selectedLineHtml } from './common.js';
import { chartSize } from './chart.js';

export const TRACELAB_SUBS = Object.freeze([['amount', 'Amount'], ['item', 'Item'], ['date', 'Date'], ['twins', 'Twins']]);

const PAPER_NAMES = { balance_sheet: 'Balance sheet', income_statement: 'Income statement', cash_flow: 'Cash flow', trial_balance: 'Trial balance', unknown: 'Unknown' };

/** Traces an amount in thebe: hits, sides, seqs and the from → to path of each entry hit. */
export function amountData(mv, amount) {
  const r = traceAmount(mv, Number(amount));
  return { ...r, paths: (r.seqs || []).map((seq) => amountPath(mv, seq)) };
}

/** Traces an item: its entries, totals by account and its money by date. */
export function itemData(mv, item, from, to) {
  const t = traceItem(mv, item);
  return { ...t, days: stepDays(from, to), rows: dateMoney(mv, from, to, { item }) };
}

/** What moved on one day: the movements in tick order and that day's date × items row. */
export function dateData(mv, date) {
  const row = dateItems(mv, date, date)[0] || { date, items: {} };
  const list = sameDay(mv, date);
  return { movements: list, items: row.items, seqs: [...new Set(list.map((m) => m.seq))] };
}

/** Twin groups as findTwins gives them (C-TWIN: tagged, never merged). */
export function twinsData(mv) {
  return findTwins(mv);
}

let root = null;
let current = null;
const st = { sub: 'amount', amount: '141275', item: 'bread', date: '' };

/** Draws the Amount sub-tab. */
function amountHtml(ctx) {
  const d = amountData(ctx.mv, st.amount);
  const form = `<div class="toolbar"><label>Amount in thebe <input id="tl-amount" inputmode="numeric" value="${esc(st.amount)}" placeholder="e.g. 141275"></label></div>`;
  if (d.errors && d.errors.length) return form + d.errors.map((e) => `<p class="err">${esc(e)}</p>`).join('');
  if (d.hits.length === 0) return `${form}<p class="err">No movements of ${esc(formatMoney(Number(st.amount)))}.</p>`;
  const hits = d.hits.map((h) => `<tr data-seq="${esc(h.seq)}"><td>#${esc(h.seq)}</td><td>${esc(h.date)}</td><td>${esc(h.account)} ${esc(h.accountName)}</td>`
    + `<td class="${h.side === 'debit' ? 'cl-dr' : 'cl-cr'}">${h.side === 'debit' ? 'Debit' : 'Credit'}</td><td>${esc(h.item)}</td>`
    + `<td>${h.papers.map((p) => `<span class="chip">${esc(PAPER_NAMES[p] || p)}</span>`).join(' ')}</td></tr>`).join('');
  const paths = d.paths.filter(Boolean).map((p) => `<li data-seq="${esc(p.seq)}"><b>#${esc(p.seq)}</b> ${esc(p.date)} ${esc(p.memo)}: `
    + `${p.from.map((f) => `${esc(f.account)} ${esc(f.accountName)}`).join(' + ')} → ${p.to.map((f) => `${esc(f.account)} ${esc(f.accountName)}`).join(' + ')} · ${esc(formatMoney(p.total))}`
    + `${p.reversal.reverses != null ? ` · reverses #${esc(p.reversal.reverses)}` : ''}${p.reversal.reversedBy != null ? ` · reversed by #${esc(p.reversal.reversedBy)}` : ''}</li>`).join('');
  return `${form}<p class="summary-line">${esc(formatMoney(d.amount))} appears in entries ${esc(d.seqs.join(', '))} · ${d.sides.debit} debit + ${d.sides.credit} credit</p>
    <h3 class="cl-h3">Path: from → to</h3><ul class="paths">${paths}</ul>
    <h3 class="cl-h3">Hits and the papers each lands on</h3>
    <table class="cl-lines hits"><thead><tr><th>Entry</th><th>Date</th><th>Account</th><th>Side</th><th>Item</th><th>Papers</th></tr></thead><tbody>${hits}</tbody></table>
    <h3 class="cl-h3">Entries</h3>${entriesHtml(ctx.mv, d.seqs, { selected: ctx.selectedSeq, tags: twinTags(ctx.mv) })}`;
}

/** Draws the Item sub-tab. */
function itemHtml(ctx, size) {
  const items = listItems(ctx.mv).map((i) => i.item);
  if (!items.includes(st.item) && items.length) st.item = items[0];
  const d = itemData(ctx.mv, st.item, ctx.period.from, ctx.period.to);
  const by = Object.entries(d.byAccount).map(([code, v]) => `<span class="chip">${esc(code)} ${esc(formatMoney(v))}</span>`).join(' ');
  return `<div class="toolbar"><label>Item <select id="tl-item">${optionsHtml(items.map((i) => ({ value: i, label: i })), st.item)}</select></label></div>
    <p class="summary-line">${esc(st.item)}: ${d.seqs.length} entries · by account ${by}</p>
    <section class="chart-wrap"><div class="chart" style="min-width:${size.width}px">${barChart({ days: d.days, debit: d.rows.map((r) => r.debit), credit: d.rows.map((r) => r.credit), ...size })}</div></section>
    <h3 class="cl-h3">Entries</h3>${entriesHtml(ctx.mv, d.seqs, { selected: ctx.selectedSeq, tags: twinTags(ctx.mv) })}`;
}

/** Draws the Date sub-tab. */
function dateHtml(ctx, size) {
  if (!st.date) st.date = ctx.period.from || '';
  const d = dateData(ctx.mv, st.date);
  const itemsRow = Object.entries(d.items).map(([i, n]) => `<span class="chip">${esc(i)} × ${esc(n)}</span>`).join(' ') || '<span class="hint">no items</span>';
  const days = stepDays(ctx.period.from, ctx.period.to);
  const byDate = new Map(dateItems(ctx.mv, ctx.period.from, ctx.period.to).map((r) => [r.date, r.items]));
  const rows = listItems(ctx.mv).map((i) => ({ label: i.item, counts: days.map((day) => (byDate.get(day) || {})[i.item] ?? 0) }));
  const moves = d.movements.map((m) => `<tr data-seq="${esc(m.seq)}"><td>#${esc(m.seq)}</td><td>${esc(m.memo)}</td><td>${esc(m.account)} ${esc(m.accountName)}</td>`
    + `<td class="${m.side === 'debit' ? 'cl-dr' : 'cl-cr'}">${m.side === 'debit' ? 'Debit' : 'Credit'}</td><td>${esc(m.item)}</td><td class="cl-num-col">${esc(formatMoney(m.amount))}</td></tr>`).join('');
  return `<div class="toolbar"><label>Date <input id="tl-date" type="date" value="${esc(st.date)}" min="${esc(ctx.period.from)}" max="${esc(ctx.period.to)}"></label></div>
    <p class="summary-line">${esc(st.date)}: ${d.movements.length} movements in ${d.seqs.length} entries · items ${itemsRow}</p>
    <section class="chart-wrap"><div class="chart" style="min-width:${size.width}px">${gridChart({ days, rows, width: size.width })}</div></section>
    <h3 class="cl-h3">Same-day movements</h3>
    ${moves ? `<table class="cl-lines"><thead><tr><th>Entry</th><th>Memo</th><th>Account</th><th>Side</th><th>Item</th><th class="cl-num-col">Amount</th></tr></thead><tbody>${moves}</tbody></table>` : '<p class="hint">Nothing moved that day.</p>'}`;
}

/** Draws the Twins sub-tab. */
function twinsHtml(ctx) {
  const groups = twinsData(ctx.mv);
  if (groups.length === 0) return '<p class="hint">No twins.</p>';
  const open = groups.filter((g) => g.status === 'open').length;
  return `<p class="summary-line">${groups.length} groups · ${open} open · ${groups.length - open} resolved · C-TWIN tags twins, never merges them</p>
    ${groups.map((g) => `<article class="twin-card"><div class="twin-head"><b>${esc(g.kind)}</b> · <span class="${g.status === 'open' ? 'badge-twin' : 'badge-rev'}">${esc(g.status)}</span> · ${esc(g.rule)} · entries ${esc(g.seqs.join(', '))}</div>
      ${entriesHtml(ctx.mv, g.seqs, { selected: ctx.selectedSeq })}</article>`).join('')}`;
}

/** Draws the current sub-tab. */
function draw() {
  const ctx = current;
  const size = chartSize(root.clientWidth - 48);
  let body = '';
  if (st.sub === 'amount') body = amountHtml(ctx);
  else if (st.sub === 'item') body = itemHtml(ctx, size);
  else if (st.sub === 'date') body = dateHtml(ctx, size);
  else body = twinsHtml(ctx);
  root.innerHTML = subTabsHtml(TRACELAB_SUBS, st.sub) + selectedLineHtml(ctx.mv, ctx.selectedSeq) + `<div class="sub-body">${body}</div>`;
  const on = (sel, ev, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener(ev, fn); };
  on('#tl-amount', 'change', (e) => { st.amount = e.target.value.trim(); draw(); });
  on('#tl-item', 'change', (e) => { st.item = e.target.value; draw(); });
  on('#tl-date', 'change', (e) => { st.date = e.target.value; draw(); });
}

/** Mounts the Trace lab window into a container. */
export function mount(container, ctx) {
  root = container;
  current = ctx;
  root.addEventListener('click', (e) => {
    const sub = e.target.closest('[data-sub]');
    if (sub) { st.sub = sub.getAttribute('data-sub'); draw(); return; }
    const seq = seqFromTarget(e.target);
    if (seq) { current.select(seq); return; }
    const cell = e.target.closest('[data-date]');
    if (cell && st.sub === 'date') { st.date = cell.getAttribute('data-date'); draw(); }
    else if (cell) {
      const hit = sameDay(current.mv, cell.getAttribute('data-date')).find((m) => m.item === st.item);
      if (hit) current.select(hit.seq);
    }
  });
  draw();
}

/** Redraws the Trace lab window for new books or a new selection. */
export function update(ctx) {
  current = ctx;
  draw();
}
