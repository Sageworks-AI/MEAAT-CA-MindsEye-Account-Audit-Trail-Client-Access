// Explain window: the MindScript record of the selected entry (rule ids
// carry their codex wording as a tooltip), the papers it lands on, and a
// check of the whole MindScript log against the books' head.

import { explainEntry, toText } from '../../src/mindscript/explain.js';
import { buildLog, verifyLog } from '../../src/mindscript/log.js';
import { overlayEntry, PAPER_ORDER } from '../../src/trace/overlay.js';
import { ruleById } from '../../src/codex.js';
import { formatMoney } from '../chart.js';
import { esc, optionsHtml, decorateRuleIds } from './common.js';

const PAPER_NAMES = { balance_sheet: 'Balance sheet', income_statement: 'Income statement', cash_flow: 'Cash flow', trial_balance: 'Trial balance', unknown: 'Unknown' };

/** Explains one entry: MindScript text, its first line, the rules it cites (with codex wording) and its overlay papers. */
export function explainData(ledger, mv, seq, codex) {
  const record = seq == null ? null : explainEntry(ledger, mv, seq);
  if (!record) return null;
  const text = toText(record);
  const ids = [...new Set(text.match(/\b[RC]-[A-Z]+\b/g) || [])];
  const rules = ids.map((id) => ({ id, rule: codex ? (ruleById(codex, id) || {}).rule || '' : '' }));
  return { record, text, firstLine: text.split('\n')[0], rules, overlay: overlayEntry(mv, seq) };
}

/** Builds the MindScript log for the books and verifies it against the head: { count, ok, errors }. */
export async function checkLog(ledger, mv, head) {
  const log = await buildLog(ledger, mv, head);
  const v = await verifyLog(log, head);
  return { count: log.records.length, ok: v.ok, errors: v.errors || [] };
}

let root = null;
let current = null;
let logResult = null;

/** Draws the Explain window. */
function draw() {
  const ctx = current;
  const entries = [...ctx.ledger.entries].sort((a, b) => a.seq - b.seq);
  const d = explainData(ctx.ledger, ctx.mv, ctx.selectedSeq, ctx.codex);
  const tiles = PAPER_ORDER.map((paper) => {
    const list = d && d.overlay && d.overlay.byPaper[paper] ? d.overlay.byPaper[paper] : [];
    const rows = list.map((m) => `<div class="tile-row"><span class="chip ${m.side === 'debit' ? 'chip-debit' : 'chip-credit'}">${esc(m.account)} ${esc(m.accountName)}</span> ${esc(formatMoney(m.amount))}</div>`).join('');
    return `<div class="tile${list.length ? ' lit' : ''}"><div class="tile-title">${esc(PAPER_NAMES[paper] || paper)}</div>${rows}</div>`;
  }).join('');
  const rules = d ? d.rules.map((r) => `<li><span class="rule" title="${esc(r.rule)}">${esc(r.id)}</span> ${esc(r.rule)}</li>`).join('') : '';
  const log = logResult
    ? `<p class="${logResult.ok ? 'cl-pass' : 'cl-fail'}" id="ex-log-verdict">${logResult.count} records · verifyLog ${logResult.ok ? 'ok' : 'failed'}</p>${logResult.errors.length ? `<ul class="cl-checks">${logResult.errors.map((e) => `<li class="cl-fail">${esc(e)}</li>`).join('')}</ul>` : ''}`
    : '';
  root.innerHTML = `<div class="toolbar">
      <label>Entry <select id="xp-entry">${optionsHtml(entries.map((e) => ({ value: e.seq, label: `#${e.seq} ${e.date} ${e.memo}` })), ctx.selectedSeq)}</select></label>
      <button type="button" class="cl-quiet" id="xp-log">Check the MindScript log</button>
    </div>
    <div class="log-result">${log}</div>
    <h3 class="cl-h3">MindScript</h3>
    <pre class="mindscript">${d ? decorateRuleIds(esc(d.text), ctx.codex) : 'Select an entry.'}</pre>
    ${rules ? `<h3 class="cl-h3">Rules cited</h3><ul class="rules">${rules}</ul>` : ''}
    <h3 class="cl-h3">Papers this entry lands on</h3>
    <div class="tiles">${tiles}</div>`;
  root.querySelector('#xp-entry').addEventListener('change', (e) => current.select(Number(e.target.value)));
  root.querySelector('#xp-log').addEventListener('click', async () => {
    logResult = await checkLog(current.ledger, current.mv, current.head);
    draw();
  });
}

/** Mounts the Explain window into a container. */
export function mount(container, ctx) {
  root = container;
  current = ctx;
  draw();
}

/** Redraws the Explain window for new books or a new selection. */
export function update(ctx) {
  if (current && ctx.head !== current.head) logResult = null; // new books: the old log check no longer applies
  current = ctx;
  draw();
}
