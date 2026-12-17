// Trace tab (port of the engine screen's TraceView.jsx). Follow an amount in
// colour: pick an entry or an amount and a period; the engine's trace
// returns each trace with both sides of every entry, its reversals and
// shared references, and the trail checks. Each trace is drawn across the
// Assets / Liabilities / Equity / Income / Expenses lanes in its own colour
// (reversals in the same colour, dashed), with a side panel of steps and the
// reconciliation result.

import { formatMoney } from '../chart.js';
import { esc, entrySuffix } from './html.js';
import { toMinor } from './money.js';
import { LANES, TRACE_COLOURS, LINK_STYLES, GEOM, layoutTrace, traceLetter } from './traceLayout.js';

/** Reads the entry seq from a #trace/<seq> hash, or ''. */
export function seqFromHash(hash) {
  const m = /^#trace\/(\d+)/.exec(hash || '');
  return m ? m[1] : '';
}

/** Renders the legend: one swatch per trace, one line style per link basis. */
function legendHtml(traces) {
  return `<div class="cl-legend" aria-label="Legend">${traces.map((t) => `<span class="cl-legend-item">
      <svg width="28" height="12" aria-hidden="true"><rect width="28" height="12" rx="3" fill="${esc(TRACE_COLOURS[t.index % TRACE_COLOURS.length])}"/></svg>
      Trace ${esc(traceLetter(t.index))} (entry #${esc(t.seed.seq)})</span>`).join('')}
    ${['same_entry', 'reversal', 'same_ref'].map((b) => `<span class="cl-legend-item">
      <svg width="34" height="12" aria-hidden="true"><line x1="1" y1="6" x2="33" y2="6" stroke="currentColor" stroke-width="2.5" stroke-dasharray="${esc(LINK_STYLES[b].dash)}"/></svg>
      ${esc(LINK_STYLES[b].label)}</span>`).join('')}</div>`;
}

/** Renders one trace: its lanes drawing and its steps panel. */
export function oneTraceHtml(trace) {
  const colour = TRACE_COLOURS[trace.index % TRACE_COLOURS.length];
  const letter = traceLetter(trace.index);
  const L = layoutTrace(trace);
  const id = esc(trace.id);

  const lanes = LANES.map((lane, i) => `<g><rect x="${GEOM.left + i * GEOM.laneW + 2}" y="4" width="${GEOM.laneW - 4}" height="${L.height - 8}" rx="8" class="cl-lane"/>
    <text x="${GEOM.left + i * GEOM.laneW + GEOM.laneW / 2}" y="26" text-anchor="middle" class="cl-lane-title">${esc(lane)}</text></g>`).join('');
  const links = L.links.map((l) => `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="${esc(colour)}" stroke-width="${l.basis === 'same_entry' ? 3 : 2.5}"`
    + `${l.dash ? ` stroke-dasharray="${esc(l.dash)}"` : ''} marker-end="url(#arrow-${id})" data-basis="${esc(l.basis)}"><title>${esc(LINK_STYLES[l.basis] ? LINK_STYLES[l.basis].label : l.basis)}</title></line>`).join('');
  const nodes = trace.nodes.map((n) => {
    const p = L.pos.get(n.id);
    return `<g data-seq="${esc(n.seq)}"><rect x="${p.x}" y="${p.y}" width="${GEOM.nodeW}" height="${GEOM.nodeH}" rx="6" class="cl-node" stroke="${esc(colour)}" stroke-width="${n.seed ? 3 : 2}"${n.reverses ? ' stroke-dasharray="6 4"' : ''}/>
      <text x="${p.x + 8}" y="${p.y + 18}" class="cl-node-t ${n.side === 'debit' ? 'cl-dr' : 'cl-cr'}">${n.side === 'debit' ? 'Dr' : 'Cr'} ${esc(formatMoney(n.amount))}</text>
      <text x="${p.x + 8}" y="${p.y + 36}" class="cl-node-s">#${esc(n.seq)} ${esc(n.account)} ${esc(n.accountName)}</text></g>`;
  }).join('');

  const steps = trace.steps.map((s) => `<tr><td>${esc(s.date)}</td><td>#${esc(s.seq)} ${esc(s.memo)}</td><td>${esc(s.account)} ${esc(s.accountName)}</td>`
    + `<td class="${s.side === 'debit' ? 'cl-dr' : 'cl-cr'}">${s.side === 'debit' ? 'Debit' : 'Credit'}</td><td class="cl-num-col">${esc(formatMoney(s.amountMinor))}</td></tr>`).join('');
  const checks = trace.checks || [];

  return `<article class="cl-trace" style="border-left-color: ${esc(colour)}" aria-labelledby="${id}-h">
    <h3 id="${id}-h"><span class="cl-badge" style="background: ${esc(colour)}">${esc(letter)}</span>
      Trace ${esc(letter)}: entry #${esc(trace.seed.seq)} · ${trace.entries.length} entr${entrySuffix(trace.entries.length)}</h3>
    <div class="cl-trace-body">
      <div class="cl-graph"><svg viewBox="0 0 ${L.width} ${L.height}" role="img" aria-label="Flow of trace ${esc(letter)} across the account lanes">
        ${lanes}${links}
        <defs><marker id="arrow-${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${esc(colour)}"/></marker></defs>
        ${nodes}</svg></div>
      <aside class="cl-steps" aria-label="Steps of trace ${esc(letter)}">
        <p class="${trace.status === 'balanced' ? 'cl-pass' : 'cl-fail'}" role="status">Reconciliation: ${esc(trace.status)}</p>
        <table class="cl-lines"><thead><tr><th scope="col">Date</th><th scope="col">Entry</th><th scope="col">Account</th><th scope="col">Side</th><th scope="col" class="cl-num-col">Amount</th></tr></thead><tbody>${steps}</tbody></table>
        <details><summary>${checks.filter((c) => c.pass).length} of ${checks.length} checks pass</summary>
          <ul class="cl-checks">${checks.map((c) => `<li class="${c.pass ? 'cl-pass' : 'cl-fail'}">${esc(c.name)}${c.detail ? ` (${esc(c.detail)})` : ''}</li>`).join('')}</ul></details>
      </aside>
    </div>
  </article>`;
}

/** Renders the results of a trace call. */
function resultsHtml(data) {
  if (!data.traces.length) return '<p class="cl-muted">Nothing in that period matches. Try a wider period or another amount.</p>';
  return `<div><p class="cl-muted">${esc(data.found)} match${data.found === 1 ? '' : 'es'}${data.found > data.shown ? `, showing the first ${esc(data.shown)}` : ''}.</p>
    ${legendHtml(data.traces)}${data.traces.map(oneTraceHtml).join('')}</div>`;
}

/** Mounts the Trace tab into a container; a #trace/<seq> hash traces that entry at once. */
export function mountTrace(root, { api, hash = '' }) {
  const fromHash = seqFromHash(hash);
  const s = { by: fromHash ? 'entry' : 'amount', seq: fromHash, amount: '', from: '', to: '', follow: 'links', data: null, error: '', busy: false };

  async function run() {
    s.error = ''; s.busy = true; draw();
    try {
      const params = { from: s.from, to: s.to, follow: s.follow };
      if (s.by === 'entry') params.seq = s.seq;
      else {
        const minor = toMinor(s.amount);
        if (!(minor > 0)) throw new Error('Type an amount like 820 or 1,250.50.');
        params.amountMinor = minor;
      }
      s.data = await api.trace(params);
    } catch (err) {
      s.data = null; s.error = err.message;
    } finally {
      s.busy = false; draw();
    }
  }

  function draw() {
    const opt = (v, label, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
    const startField = s.by === 'amount'
      ? `<div><label for="tr-amount">Amount (pula)</label><input id="tr-amount" inputmode="decimal" value="${esc(s.amount)}" placeholder="e.g. 820.00"></div>`
      : `<div><label for="tr-seq">Entry #</label><input id="tr-seq" inputmode="numeric" value="${esc(s.seq)}"></div>`;
    root.innerHTML = `<section class="cl-card cl-wide">
      <h2 class="cl-h">Follow an amount</h2>
      <form class="cl-trace-form" id="tr-form">
        <div><label for="tr-by">Start from</label><select id="tr-by">${opt('amount', 'an amount', s.by)}${opt('entry', 'an entry number', s.by)}</select></div>
        ${startField}
        <div><label for="tr-from">From</label><input id="tr-from" type="date" value="${esc(s.from)}"></div>
        <div><label for="tr-to">To</label><input id="tr-to" type="date" value="${esc(s.to)}"></div>
        <div><label for="tr-follow">Follow</label><select id="tr-follow">${opt('links', 'reversals and references', s.follow)}${opt('account', 'also later entries on the same accounts', s.follow)}</select></div>
        <div class="cl-actions"><button type="submit"${s.busy ? ' disabled' : ''}>${s.busy ? 'Tracing…' : 'Trace'}</button></div>
      </form>
      ${s.error ? `<p class="cl-error" role="alert">${esc(s.error)}</p>` : ''}
      ${s.data ? resultsHtml(s.data) : ''}
    </section>`;
    const on = (sel, ev, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener(ev, fn); };
    on('#tr-by', 'change', (e) => { s.by = e.target.value; draw(); });
    on('#tr-amount', 'input', (e) => { s.amount = e.target.value; });
    on('#tr-seq', 'input', (e) => { s.seq = e.target.value; });
    on('#tr-from', 'input', (e) => { s.from = e.target.value; });
    on('#tr-to', 'input', (e) => { s.to = e.target.value; });
    on('#tr-follow', 'change', (e) => { s.follow = e.target.value; });
    on('#tr-form', 'submit', (e) => { e.preventDefault(); run(); });
  }

  draw();
  if (fromHash) run();
}
