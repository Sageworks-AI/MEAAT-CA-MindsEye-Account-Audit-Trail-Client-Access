// Papers window: the "Papers (engine)" view of the trace screen in its own
// full-width window. MindsEye asks the engine for the papers (request →
// engine → scene) through the read-only view; Main / Sub / Ledger panes at
// 70/20/10 or 60/20/20. Clicking a row or a trace node selects that entry
// for the whole app.

import { makeRequest } from '../../src/mindseye/request.js';
import { computeScene } from '../../src/mindseye/compute.js';
import { explainEntry, toText } from '../../src/mindscript/explain.js';
import { paperHtml, receiptHtml } from '../papers.js';
import { lanesSvg } from '../lanes.js';
import { esc, optionsHtml, decorateRuleIds } from './common.js';

export const PAPER_SETS = Object.freeze([
  { value: 'balance_sheet', label: 'Balance sheet (1 paper)' },
  { value: 'balance_sheet,income_statement,cash_flow', label: 'Balance sheet + income statement + cash flow (3 papers)' },
  { value: 'trial_balance', label: 'Trial balance (1 paper)' },
  { value: 'income_statement,balance_sheet,cash_flow', label: 'Income statement + balance sheet + cash flow (3 papers)' },
]);
export const SPLITS = Object.freeze(['70/20/10', '60/20/20']);

/** Builds the MindsEye request for a paper set, a period and the selected seq. */
export function papersRequest(paperSet, period, seq) {
  const papers = String(paperSet).split(',');
  return makeRequest({ papers, focus: papers[0], period: { from: period.from, to: period.to }, select: seq ?? null });
}

/** Asks the engine for the scene of a paper set; returns { ok, errors, scene }. */
export async function papersScene(view, paperSet, period, seq) {
  const req = papersRequest(paperSet, period, seq);
  if (!req.ok) return { ok: false, errors: req.errors, scene: null };
  return computeScene(view, req.request);
}

/** Reads a pane's section totals and row amounts by label: { totals, rows }. */
export function paperFigures(pane) {
  const totals = {};
  const rows = {};
  for (const s of (pane && pane.sections) || []) {
    totals[s.label] = typeof s.total === 'object' && s.total !== null ? { ...s.total } : s.total;
    for (const r of s.rows || []) rows[r.label] = r.amount;
  }
  return { totals, rows };
}

let root = null;
const st = { paperSet: 'balance_sheet', split: '70/20/10', token: 0 };

/** Draws the three panes for the current selection. */
async function draw(ctx) {
  const token = ++st.token;
  const [m, s, l] = st.split.split('/').map(Number);
  const grid = root.querySelector('.papers-view');
  grid.style.setProperty('--w-main', `${m}fr`);
  grid.style.setProperty('--w-sub', `${s}fr`);
  grid.style.setProperty('--w-ledger', `${l}fr`);
  const seq = ctx.selectedSeq;
  const rec = seq == null ? null : explainEntry(ctx.ledger, ctx.mv, seq);
  const msBlock = `<pre class="mindscript">${rec ? decorateRuleIds(esc(toText(rec)), ctx.codex) : ''}</pre>`;
  const res = await papersScene(ctx.view, st.paperSet, ctx.period, seq);
  if (token !== st.token || !root) return;
  const main = root.querySelector('.pane-main .pane-body');
  const sub = root.querySelector('.pane-sub .pane-body');
  const ledger = root.querySelector('.pane-ledger .pane-body');
  if (!res.ok) {
    main.innerHTML = res.errors.map((e) => `<div class="err">${esc(e)}</div>`).join('');
    sub.innerHTML = '';
    ledger.innerHTML = msBlock;
    return;
  }
  const { scene } = res;
  main.innerHTML = paperHtml(scene.main, { lit: scene.overlay[scene.main.type] || [] });
  sub.innerHTML = scene.sub.length === 0
    ? '<p class="hint">Pick a 3-paper set to compare.</p>'
    : scene.sub.map((p) => paperHtml(p, { lit: scene.overlay[p.type] || [] })).join('');
  let html = scene.ledger.receipt ? receiptHtml(scene.ledger.receipt) : '<p class="hint">Select an entry.</p>';
  if (scene.ledger.trace) html += `<div class="lanes-wrap">${lanesSvg(scene.ledger.trace)}</div>`;
  ledger.innerHTML = html + msBlock;
}

let current = null;

/** Mounts the Papers window into a container. */
export function mount(container, ctx) {
  root = container;
  current = ctx;
  root.innerHTML = `<div class="toolbar">
      <label>Papers <select id="pp-set" title="Papers to open (a state holds 1 or 3 papers)">${optionsHtml(PAPER_SETS, st.paperSet)}</select></label>
      <label>Panes <select id="pp-split" title="Pane widths: Main / Sub / Ledger">${optionsHtml(SPLITS.map((v) => ({ value: v, label: v.replace(/\//g, ' / ') })), st.split)}</select></label>
      <span class="hint">Click a row to select its entry everywhere.</span>
    </div>
    <section class="papers-view">
      <div class="pane pane-main"><div class="pane-label">Main</div><div class="pane-body"></div></div>
      <div class="pane pane-sub"><div class="pane-label">Sub</div><div class="pane-body"></div></div>
      <div class="pane pane-ledger"><div class="pane-label">Ledger</div><div class="pane-body"></div></div>
    </section>`;
  root.querySelector('#pp-set').addEventListener('change', (e) => { st.paperSet = e.target.value; draw(current); });
  root.querySelector('#pp-split').addEventListener('change', (e) => { st.split = e.target.value; draw(current); });
  root.querySelector('.papers-view').addEventListener('click', (e) => {
    const node = e.target.closest('[data-seq]');
    if (node) { current.select(Number(node.getAttribute('data-seq'))); return; }
    const row = e.target.closest('tr[data-entries]');
    if (!row) return;
    const first = row.getAttribute('data-entries').split(',').filter(Boolean)[0];
    if (first) current.select(Number(first));
  });
  return draw(ctx);
}

/** Redraws the Papers window for new books or a new selection. */
export function update(ctx) {
  current = ctx;
  return draw(ctx);
}
