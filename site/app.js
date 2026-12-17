// Wires the trace screen to the trace modules. Single module, no framework.
// Never writes money: only reads a verified bundle (rule C-MIRROR).

import { openBooks } from '../src/source/index.js';
import { replayBooks } from '../src/engine/replay.js';
import { checkVendorText } from '../src/engine/vendor-check.js';
import { loadCodex, ruleById } from '../src/codex.js';
import { toMovements } from '../src/model/movements.js';
import { dailySeries } from '../src/model/balances.js';
import { PAPER_ORDER, overlayEntry } from '../src/trace/overlay.js';
import { traceAmount, amountPath } from '../src/trace/amount.js';
import { listItems, traceItem } from '../src/trace/item.js';
import { dateItems, dateMoney, sameDay, activeDays } from '../src/trace/date.js';
import { findTwins, twinTags } from '../src/trace/twins.js';
import { loadPlan, planTrail, planSummary } from '../src/trace/plan.js';
import { explainEntry, toText } from '../src/mindscript/explain.js';
import { formatMoney, lineChart, barChart, gridChart } from './chart.js';
import { makeRequest } from '../src/mindseye/request.js';
import { computeScene } from '../src/mindseye/compute.js';
import { paperHtml, receiptHtml } from './papers.js';
import { lanesSvg } from './lanes.js';

const verifyEl = document.getElementById('verify');
const headEl = document.getElementById('head');
const chartEl = document.getElementById('chart');
const legendEl = document.getElementById('legend');
const entriesEl = document.getElementById('entries');
const papersEl = document.getElementById('papers');
const msEl = document.getElementById('mindscript');
const modeSel = document.getElementById('mode');
const accountSel = document.getElementById('account');
const itemSel = document.getElementById('item');
const amountInput = document.getElementById('amount');
const bundleFile = document.getElementById('bundle-file');
const openBundleBtn = document.getElementById('open-bundle');
const mainEl = document.querySelector('main');
const detailEl = document.getElementById('detail');
const papersViewEl = document.getElementById('papers-view');
const paneMainEl = document.getElementById('pane-main-body');
const paneSubEl = document.getElementById('pane-sub-body');
const paneLedgerEl = document.getElementById('pane-ledger-body');
const paperSetSel = document.getElementById('paper-set');
const splitSel = document.getElementById('split');

const DEFAULT_SEQ = 6;

const PAPER_NAMES = {
  balance_sheet: 'Balance sheet',
  income_statement: 'Income statement',
  cash_flow: 'Cash flow',
  trial_balance: 'Trial balance',
  unknown: 'Unknown',
};

const state = {
  ledger: null,
  head: null,
  mv: [],
  codex: null,
  plan: null,
  tags: {},
  twins: [],
  days: [],
  from: null,
  to: null,
  mode: 'papers',
  view: null,
  paperSet: 'balance_sheet',
  split: '70/20/10',
  account: '1000',
  item: 'bread',
  amount: '141275',
  selectedSeq: null,
};

/** Escapes text for safe insertion as HTML. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

/** Returns every 'YYYY-MM-DD' day from from to to inclusive, stepping in UTC. */
function stepDays(from, to) {
  const out = [];
  if (!from || !to) return out;
  const start = Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, Number(from.slice(8, 10)));
  const end = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)));
  for (let ms = start; ms <= end; ms += 86400000) {
    out.push(new Date(ms).toISOString().slice(0, 10));
  }
  return out;
}

/** Returns the display name for an account code from ledger.accounts, or 'unknown'. */
function accountNameOf(code) {
  if (state.ledger && Array.isArray(state.ledger.accounts)) {
    for (const a of state.ledger.accounts) {
      if (a && a.code === code) return a.name;
    }
  }
  return 'unknown';
}

/** Refills the account select, optionally restricted to a set of codes. */
function fillAccountSelect(onlyAccounts = null) {
  const list = [];
  const seen = new Set();

  if (onlyAccounts) {
    for (const code of onlyAccounts) {
      if (!seen.has(code)) { seen.add(code); list.push(code); }
    }
  } else {
    for (const m of state.mv) {
      if (!seen.has(m.account)) { seen.add(m.account); list.push(m.account); }
    }
  }

  accountSel.innerHTML = '';
  for (const code of list) {
    const opt = document.createElement('option');
    opt.value = code;
    opt.textContent = `${code} ${accountNameOf(code)}`;
    accountSel.appendChild(opt);
  }

  if (seen.has(state.account)) {
    accountSel.value = state.account;
  } else if (list.length > 0) {
    accountSel.value = list[0];
    state.account = list[0];
  }
}

/** Refills the item select from the current movements. */
function fillItemSelect() {
  const items = listItems(state.mv);
  itemSel.innerHTML = '';
  for (const it of items) {
    const opt = document.createElement('option');
    opt.value = it.item;
    opt.textContent = it.item;
    itemSel.appendChild(opt);
  }
  if (items.some((i) => i.item === state.item)) itemSel.value = state.item;
  else if (items.length > 0) {
    itemSel.value = items[0].item;
    state.item = items[0].item;
  }
}

/** Fills the controls from the current state, then triggers a render. */
function fillControls() {
  fillAccountSelect(null);
  fillItemSelect();
  amountInput.value = state.amount;
  modeSel.value = state.mode;
  paperSetSel.value = state.paperSet;
  splitSel.value = state.split;
}

/** Returns the default selection: seq 6 if the books have it, else the last entry. */
function defaultSeq() {
  const seqs = state.ledger && Array.isArray(state.ledger.entries) ? state.ledger.entries.map((e) => e.seq) : [];
  if (seqs.includes(DEFAULT_SEQ)) return DEFAULT_SEQ;
  return seqs.length > 0 ? Math.max(...seqs) : null;
}

/** Shows the unverified state: errors in the entries list, nothing else drawn. */
function failVerify(errors) {
  verifyEl.textContent = 'Books NOT verified';
  verifyEl.className = 'bad';
  entriesEl.innerHTML = '';
  for (const err of errors) {
    const li = document.createElement('li');
    li.textContent = err;
    entriesEl.appendChild(li);
  }
  chartEl.innerHTML = '';
  legendEl.innerHTML = '';
  papersEl.innerHTML = '';
  msEl.textContent = '';
  headEl.textContent = '';
  paneMainEl.innerHTML = '';
  paneSubEl.innerHTML = '';
  paneLedgerEl.innerHTML = '';
  papersViewEl.hidden = true;
  mainEl.hidden = false;
  detailEl.hidden = false;
}

/** Stores a verified bundle into state and rebuilds the derived data. */
function applyBundle(verified, codexObj, planObj) {
  state.ledger = verified.ledger;
  state.head = verified.head;
  state.mv = toMovements(verified.ledger);
  state.tags = twinTags(state.mv);
  state.twins = findTwins(state.mv);

  const codexLoaded = loadCodex(codexObj);
  state.codex = codexLoaded.ok ? codexLoaded.codex : null;

  const planLoaded = loadPlan(planObj);
  state.plan = planLoaded.ok ? planLoaded.plan : null;

  const ledger = verified.ledger;
  if (ledger.period && ledger.period.from && ledger.period.to) {
    state.from = ledger.period.from;
    state.to = ledger.period.to;
  } else {
    const days = activeDays(state.mv);
    state.from = days[0] || null;
    state.to = days[days.length - 1] || null;
  }
  state.days = stepDays(state.from, state.to);

  verifyEl.textContent = `Verified · ${verified.head.seq} entries · ${verified.origin}`;
  verifyEl.className = 'good';
  headEl.textContent = 'head ' + String(verified.head.hash || '').slice(0, 12);
}

/** Wraps rule IDs inside already-escaped text with <span title=…> spans. */
function decorateRuleIds(escapedText) {
  return escapedText.replace(/\b([RC]-[A-Z]+)\b/g, (match) => {
    const info = state.codex ? ruleById(state.codex, match) : null;
    if (info) {
      return `<span class="rule" title="${escapeHtml(info.rule)}">${match}</span>`;
    }
    return match;
  });
}

/** Builds one entry row (an <li>) for the entries list. */
function renderEntryLi(seq) {
  const movements = state.mv.filter((m) => m.seq === seq);
  const li = document.createElement('li');
  if (movements.length === 0) return li;

  li.dataset.seq = String(seq);
  if (state.selectedSeq === seq) li.classList.add('selected');

  const first = movements[0];
  const path = amountPath(state.mv, seq);
  const total = path ? path.total : 0;

  let html = `<div class="row">`
    + `<span class="seq">${seq}</span> `
    + `<span class="date">${escapeHtml(first.date)}</span> `
    + `<span class="memo">${escapeHtml(first.memo)}</span> `
    + `<span class="amount">${escapeHtml(formatMoney(total))}</span>`
    + `</div>`;

  html += '<div class="chips">';
  for (const m of movements) {
    const cls = m.side === 'debit' ? 'chip-debit' : 'chip-credit';
    html += `<span class="chip ${cls}">${escapeHtml(m.accountName)}</span>`;
  }
  if (state.tags[seq]) html += '<span class="badge-twin">twin</span>';
  if (first.reversedBy != null) html += '<span class="badge-rev">reversed</span>';
  if (first.reverses != null) html += '<span class="badge-rev">reversal</span>';
  html += '</div>';

  li.innerHTML = html;
  return li;
}

/** Renders the entries list for a list of seqs. */
function renderEntries(seqs) {
  entriesEl.innerHTML = '';
  for (const seq of seqs) {
    entriesEl.appendChild(renderEntryLi(seq));
  }
}

/** Draws the overlay tiles and MindScript explanation for one seq. */
function renderDetail(seq) {
  const ov = overlayEntry(state.mv, seq);
  const papers = ov ? ov.papers : [];

  papersEl.innerHTML = '';
  for (const paper of PAPER_ORDER) {
    const tile = document.createElement('div');
    const lit = papers.includes(paper);
    tile.className = 'tile' + (lit ? ' lit' : '');

    let inner = `<div class="tile-title">${escapeHtml(PAPER_NAMES[paper] || paper)}</div>`;
    if (lit && ov && ov.byPaper && ov.byPaper[paper]) {
      for (const m of ov.byPaper[paper]) {
        const cls = m.side === 'debit' ? 'chip-debit' : 'chip-credit';
        inner += `<div class="tile-row"><span class="chip ${cls}">${escapeHtml(m.accountName)}</span> ${escapeHtml(formatMoney(m.amount))}</div>`;
      }
    }
    tile.innerHTML = inner;
    papersEl.appendChild(tile);
  }

  const rec = explainEntry(state.ledger, state.mv, seq);
  if (rec) {
    msEl.innerHTML = decorateRuleIds(escapeHtml(toText(rec)));
  } else {
    msEl.textContent = '';
  }
}

/** Renders the balance-over-time view for the selected account. */
function renderBalance() {
  const acct = state.account;
  const series = dailySeries(state.mv, acct, state.from, state.to).map((p) => p.balance);

  const markers = [];
  const seqSet = new Set();
  for (const m of state.mv) {
    if (m.account !== acct) continue;
    markers.push({ date: m.date, side: m.side, label: m.memo, seq: m.seq });
    seqSet.add(m.seq);
  }

  chartEl.innerHTML = lineChart({
    days: state.days,
    series: [{ name: acct, values: series, style: 'actual' }],
    markers,
  });

  legendEl.innerHTML = '<span class="chip chip-debit">debit</span> <span class="chip chip-credit">credit</span>';
  renderEntries([...seqSet].sort((a, b) => a - b));
}

/** Renders the date × money view for the selected account. */
function renderMoney() {
  const acct = state.account;
  const rows = dateMoney(state.mv, state.from, state.to, { account: acct });

  chartEl.innerHTML = barChart({
    days: state.days,
    debit: rows.map((r) => r.debit),
    credit: rows.map((r) => r.credit),
  });

  const seqSet = new Set();
  for (const m of state.mv) if (m.account === acct) seqSet.add(m.seq);

  legendEl.innerHTML = '';
  renderEntries([...seqSet].sort((a, b) => a - b));
}

/** Renders the date × items grid for every item in the period. */
function renderItems() {
  const di = dateItems(state.mv, state.from, state.to);
  const byDate = new Map(di.map((r) => [r.date, r.items]));
  const items = listItems(state.mv);

  const rows = items.map((it) => ({
    label: it.item,
    counts: state.days.map((d) => {
      const dayItems = byDate.get(d);
      return dayItems ? (dayItems[it.item] ?? 0) : 0;
    }),
  }));

  chartEl.innerHTML = gridChart({ days: state.days, rows });

  const seqSet = new Set();
  for (const m of state.mv) seqSet.add(m.seq);
  legendEl.innerHTML = '';
  renderEntries([...seqSet].sort((a, b) => a - b));
}

/** Renders the trace-an-amount view for the amount in the input box. */
function renderAmount() {
  const n = Number(state.amount);
  const r = traceAmount(state.mv, n);

  if (r.errors && r.errors.length > 0) {
    legendEl.innerHTML = r.errors.map((e) => `<div class="err">${escapeHtml(e)}</div>`).join('');
    chartEl.innerHTML = '';
    renderEntries([]);
    return;
  }
  if (r.hits.length === 0) {
    legendEl.innerHTML = `<div class="err">No movements of ${escapeHtml(formatMoney(n))}</div>`;
    chartEl.innerHTML = '';
    renderEntries([]);
    return;
  }

  const firstAcct = r.hits[0].account;
  const series = dailySeries(state.mv, firstAcct, state.from, state.to).map((p) => p.balance);
  const markers = r.hits.map((h) => ({
    date: h.date,
    side: h.side,
    label: h.accountName,
    seq: h.seq,
  }));

  chartEl.innerHTML = lineChart({
    days: state.days,
    series: [{ name: firstAcct, values: series, style: 'actual' }],
    markers,
  });

  legendEl.innerHTML = `<div>${r.seqs.length} entries · debit ${r.sides.debit} · credit ${r.sides.credit}</div>`;
  renderEntries(r.seqs);
}

/** Renders the trace-an-item view with by-account chips in the legend. */
function renderItem() {
  const item = state.item;
  const t = traceItem(state.mv, item);

  const rows = dateMoney(state.mv, state.from, state.to, { item });
  chartEl.innerHTML = barChart({
    days: state.days,
    debit: rows.map((r) => r.debit),
    credit: rows.map((r) => r.credit),
  });

  let legend = '';
  for (const [code, val] of Object.entries(t.byAccount)) {
    legend += `<span class="chip">${escapeHtml(code)}: ${escapeHtml(formatMoney(val))}</span> `;
  }
  legendEl.innerHTML = legend;
  renderEntries(t.seqs);
}

/** Renders the plan-vs-actual view for the selected plan account. */
function renderPlan() {
  if (!state.plan) {
    legendEl.innerHTML = '<div class="err">No plan loaded</div>';
    chartEl.innerHTML = '';
    renderEntries([]);
    return;
  }

  const acct = state.account;
  const trail = planTrail(state.mv, state.plan, acct);
  const days = trail.map((r) => r.date);

  chartEl.innerHTML = lineChart({
    days,
    series: [
      { name: 'planned', values: trail.map((r) => r.planned), style: 'planned' },
      { name: 'actual', values: trail.map((r) => r.actual), style: 'actual' },
    ],
  });

  const summary = planSummary(state.mv, state.plan);
  const row = summary.find((s) => s.account === acct);
  if (row) {
    legendEl.innerHTML = `planned ${escapeHtml(formatMoney(row.planned))} · actual ${escapeHtml(formatMoney(row.actual))} · gap ${escapeHtml(formatMoney(row.gap))} · ${escapeHtml(row.meaning)}`;
  } else {
    legendEl.innerHTML = '';
  }

  const seqSet = new Set();
  for (const m of state.mv) if (m.account === acct) seqSet.add(m.seq);
  renderEntries([...seqSet].sort((a, b) => a - b));
}

/** Renders the twins view: grid of twin items and a grouped entries list. */
function renderTwins() {
  const itemSet = new Set();
  for (const g of state.twins) {
    for (const seq of g.seqs) {
      const m = state.mv.find((x) => x.seq === seq);
      if (m) itemSet.add(m.item);
    }
  }

  const di = dateItems(state.mv, state.from, state.to);
  const byDate = new Map(di.map((r) => [r.date, r.items]));
  const rows = [...itemSet].sort().map((label) => ({
    label,
    counts: state.days.map((d) => {
      const dayItems = byDate.get(d);
      return dayItems ? (dayItems[label] ?? 0) : 0;
    }),
  }));

  chartEl.innerHTML = gridChart({ days: state.days, rows });

  const openCount = state.twins.filter((g) => g.status === 'open').length;
  const resolvedCount = state.twins.length - openCount;
  legendEl.innerHTML = `<div>twins: ${openCount} open · ${resolvedCount} resolved</div>`;

  entriesEl.innerHTML = '';
  for (const g of state.twins) {
    const groupLi = document.createElement('li');
    groupLi.className = 'twin-group';
    const statusCls = g.status === 'open' ? 'badge-twin' : 'badge-rev';
    groupLi.innerHTML = `<div class="twin-head">${escapeHtml(g.kind)} · <span class="${statusCls}">${escapeHtml(g.status)}</span> · ${escapeHtml(g.rule)}</div>`;
    const ul = document.createElement('ul');
    for (const seq of g.seqs) ul.appendChild(renderEntryLi(seq));
    groupLi.appendChild(ul);
    entriesEl.appendChild(groupLi);
  }
}

/** Shows the Papers layout or the chart layout, and the controls each one uses. */
function applyModeLayout() {
  const papers = state.mode === 'papers';
  papersViewEl.hidden = !papers;
  mainEl.hidden = papers;
  detailEl.hidden = papers;
  paperSetSel.hidden = !papers;
  splitSel.hidden = !papers;
  accountSel.hidden = papers;
  itemSel.hidden = papers;
  amountInput.hidden = papers;
  const [m, s, l] = state.split.split('/').map(Number);
  papersViewEl.style.setProperty('--w-main', `${m}fr`);
  papersViewEl.style.setProperty('--w-sub', `${s}fr`);
  papersViewEl.style.setProperty('--w-ledger', `${l}fr`);
}

/** Returns the MindScript explanation of a seq as decorated HTML ('' if none). */
function mindscriptHtml(seq) {
  const rec = seq == null ? null : explainEntry(state.ledger, state.mv, seq);
  return rec ? decorateRuleIds(escapeHtml(toText(rec))) : '';
}

let sceneToken = 0;

/** Asks MindsEye for the scene (request → engine → shape) and draws the three panes. */
async function renderPapers() {
  const token = ++sceneToken;
  const seq = state.selectedSeq;
  const msBlock = `<pre class="mindscript">${mindscriptHtml(seq)}</pre>`;

  if (!state.view) {
    paneMainEl.innerHTML = '<div class="err">Papers come from the engine, and the engine is not loaded.</div>';
    paneSubEl.innerHTML = '';
    paneLedgerEl.innerHTML = msBlock;
    return;
  }

  const papers = state.paperSet.split(',');
  const req = makeRequest({ papers, focus: papers[0], period: { from: state.from, to: state.to }, select: seq });
  const res = req.ok ? await computeScene(state.view, req.request) : { ok: false, errors: req.errors };
  if (token !== sceneToken) return; // a newer selection is already being drawn

  if (!res.ok) {
    paneMainEl.innerHTML = res.errors.map((e) => `<div class="err">${escapeHtml(e)}</div>`).join('');
    paneSubEl.innerHTML = '';
    paneLedgerEl.innerHTML = msBlock;
    return;
  }

  const { scene } = res;
  paneMainEl.innerHTML = paperHtml(scene.main, { lit: scene.overlay[scene.main.type] || [] });
  paneSubEl.innerHTML = scene.sub.length === 0
    ? '<p class="hint">Pick a 3-paper set to compare.</p>'
    : scene.sub.map((p) => paperHtml(p, { lit: scene.overlay[p.type] || [] })).join('');

  let ledger = '';
  ledger += scene.ledger.receipt ? receiptHtml(scene.ledger.receipt) : '<p class="hint">Select an entry.</p>';
  if (scene.ledger.trace) ledger += `<div class="lanes-wrap">${lanesSvg(scene.ledger.trace)}</div>`;
  ledger += msBlock;
  paneLedgerEl.innerHTML = ledger;
}

/** Redraws chart, legend, entries list, and detail panel from state. */
function render() {
  if (!state.ledger) return;
  applyModeLayout();
  if (state.mode === 'papers') {
    renderPapers();
    return;
  }

  chartEl.innerHTML = '';
  legendEl.innerHTML = '';
  entriesEl.innerHTML = '';
  papersEl.innerHTML = '';
  msEl.textContent = '';

  if (state.mode === 'balance') renderBalance();
  else if (state.mode === 'money') renderMoney();
  else if (state.mode === 'items') renderItems();
  else if (state.mode === 'amount') renderAmount();
  else if (state.mode === 'item') renderItem();
  else if (state.mode === 'plan') renderPlan();
  else if (state.mode === 'twins') renderTwins();

  if (state.selectedSeq != null) renderDetail(state.selectedSeq);
}

/** Selects one seq: updates list highlight and refreshes the detail panel. */
function selectSeq(seq) {
  if (!Number.isInteger(seq) || seq <= 0) return;
  state.selectedSeq = seq;
  if (state.mode === 'papers') {
    renderPapers();
    return;
  }
  for (const li of entriesEl.querySelectorAll('li[data-seq]')) {
    li.classList.toggle('selected', Number(li.dataset.seq) === seq);
  }
  renderDetail(seq);
}

const ENGINE_URL = '../vendor/meaat-engine.browser.mjs';
let enginePromise = null;

/** Loads the vendored engine once; resolves to the module, or null if it cannot load. */
function loadEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      // Fetch the file and check it against its own header sha256 before running
      // it. It stands alone (no imports), so it can run from a blob URL: this also
      // works on servers that do not send .mjs as JavaScript (scripts/serve.js).
      try {
        const res = await fetch(ENGINE_URL);
        if (!res.ok) return null;
        const text = await res.text();
        const checked = await checkVendorText(text);
        if (!checked.ok) return null;
        const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
        try { return await import(url); } finally { URL.revokeObjectURL(url); }
      } catch {
        return null;
      }
    })();
  }
  return enginePromise;
}

/** Rebuilds verified books in the engine and shows them, or refuses them. */
async function showBooks(verified, codexObj, planObj) {
  if (!verified.ok) { failVerify(verified.errors); return; }

  const engine = await loadEngine();
  if (!engine) {
    state.view = null;
    applyBundle(verified, codexObj, planObj);
    state.selectedSeq = defaultSeq();
    verifyEl.textContent = `Verified · ${verified.head.seq} entries · ${verified.origin} · link check only`;
    fillControls();
    render();
    const note = document.createElement('div');
    note.textContent = 'Engine not loaded — full hash check skipped';
    legendEl.appendChild(note);
    return;
  }

  const rep = await replayBooks(engine, verified.ledger);
  if (!rep.ok) { failVerify(rep.errors); return; }

  const live = await openBooks({ kind: 'engine', sdk: rep.view });
  if (!live.ok) { failVerify(live.errors); return; }

  state.view = rep.view;
  applyBundle(live, codexObj, planObj);
  state.selectedSeq = defaultSeq();
  verifyEl.textContent = `Verified · ${live.head.seq} entries · engine · full hash check`;
  fillControls();
  render();
}

/** Fetches the three data files, verifies the bundle and draws the first view. */
async function boot() {
  try {
    const [verified, codexRes, planRes] = await Promise.all([
      openBooks({ kind: 'fixture', url: '../fixtures/tuck-shop-april-2026.bundle.json' }),
      fetch('../fixtures/codex.json').then((r) => r.json()),
      fetch('../plans/april-2026.plan.json').then((r) => r.json()),
    ]);
    await showBooks(verified, codexRes, planRes);
  } catch (err) {
    failVerify([String(err && err.message ? err.message : err)]);
  }
}

entriesEl.addEventListener('click', (e) => {
  const li = e.target.closest('li[data-seq]');
  if (!li) return;
  selectSeq(Number(li.dataset.seq));
});

chartEl.addEventListener('click', (e) => {
  const mark = e.target.closest('[data-seq]');
  if (mark) {
    selectSeq(Number(mark.dataset.seq));
    return;
  }
  const cell = e.target.closest('[data-date]');
  if (cell) {
    const date = cell.getAttribute('data-date');
    const list = sameDay(state.mv, date);
    if (list.length > 0) selectSeq(list[0].seq);
  }
});

modeSel.addEventListener('change', () => {
  state.mode = modeSel.value;
  if (state.mode === 'plan') {
    const planAccounts = new Set();
    if (state.plan && Array.isArray(state.plan.lines)) {
      for (const line of state.plan.lines) planAccounts.add(line.account);
    }
    fillAccountSelect(planAccounts);
  } else {
    fillAccountSelect(null);
  }
  render();
});

papersViewEl.addEventListener('click', (e) => {
  const node = e.target.closest('[data-seq]');
  if (node) {
    selectSeq(Number(node.getAttribute('data-seq')));
    return;
  }
  const row = e.target.closest('tr[data-entries]');
  if (row) {
    const first = row.getAttribute('data-entries').split(',').filter(Boolean)[0];
    if (first) selectSeq(Number(first));
  }
});

paperSetSel.addEventListener('change', () => {
  state.paperSet = paperSetSel.value;
  render();
});

splitSel.addEventListener('change', () => {
  state.split = splitSel.value;
  applyModeLayout();
});

accountSel.addEventListener('change', () => {
  state.account = accountSel.value;
  render();
});

itemSel.addEventListener('change', () => {
  state.item = itemSel.value;
  render();
});

amountInput.addEventListener('input', () => {
  state.amount = amountInput.value;
  render();
});

openBundleBtn.addEventListener('click', (e) => {
  if (e.target === bundleFile) return;
  bundleFile.click();
});

bundleFile.addEventListener('change', async () => {
  const file = bundleFile.files && bundleFile.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const verified = await openBooks({ kind: 'file', text });
    if (!verified.ok) { failVerify(verified.errors); return; }

    const codexRes = await fetch('../fixtures/codex.json').then((r) => r.json());
    const planRes = await fetch('../plans/april-2026.plan.json').then((r) => r.json());

    await showBooks(verified, codexRes, planRes);
  } catch (err) {
    failVerify([String(err && err.message ? err.message : err)]);
  }
});

boot();
