// Papers tab (port of the engine screen's CardsView.jsx): trial balance,
// balance sheet, income statement and cash flow for a period, each with its
// own self-checks, straight from the engine. Laid out from each card's own
// columns. Rows link to their entries (Trace tab).

import { formatMoney } from '../chart.js';
import { esc } from './html.js';

const TYPES = ['trial_balance', 'balance_sheet', 'income_statement', 'cash_flow'];

/** Renders one engine card: text columns joined into the first cell, one right-aligned cell per money column. */
export function cardHtml(card) {
  const amt = (v) => (typeof v === 'number' ? formatMoney(v) : '');
  const cols = card.columns || [];
  const money = cols.filter((c) => c.format === 'money');
  const moneyCols = money.length ? money : [{ key: 'amount', label: '' }];
  const showHead = moneyCols.length > 1;
  const totalOf = (t, key) => (t && typeof t === 'object' ? t[key] : (moneyCols.length === 1 ? t : undefined));
  const checks = card.checks || [];
  const allPass = checks.every((c) => c.pass);

  let body = '';
  for (const s of card.sections || []) {
    body += `<tr><th scope="rowgroup" colspan="${moneyCols.length + 1}">${esc(s.label)}</th></tr>`;
    for (const r of s.rows || []) {
      const entries = r.refs && Array.isArray(r.refs.entries) ? r.refs.entries : [];
      const label = `${r.code ? `${esc(r.code)} ` : ''}${esc(r.label)}`;
      const cell = entries.length
        ? `<a class="cl-row-link" href="#trace/${esc(entries[0])}" title="Entries ${esc(entries.map((n) => `#${n}`).join(', '))}">${label}</a>`
        : label;
      body += `<tr data-entries="${esc(entries.join(','))}"><td>${cell}</td>${moneyCols.map((c) => `<td class="cl-num-col">${esc(amt(r[c.key]))}</td>`).join('')}</tr>`;
    }
    if (s.total !== undefined && s.total !== null) {
      body += `<tr class="cl-total"><td>Total${showHead ? '' : ` ${esc(String(s.label).toLowerCase())}`}</td>${moneyCols.map((c) => `<td class="cl-num-col">${esc(amt(totalOf(s.total, c.key)))}</td>`).join('')}</tr>`;
    }
  }

  const head = showHead
    ? `<thead><tr><th scope="col">Account</th>${moneyCols.map((c) => `<th scope="col" class="cl-num-col">${esc(c.label)}</th>`).join('')}</tr></thead>`
    : '';
  return `<article class="cl-paper" aria-label="${esc(card.title)}" data-type="${esc(card.type)}">
    <h3 class="cl-h3">${esc(card.title)}</h3>
    <table class="cl-lines">${head}<tbody>${body}</tbody></table>
    <details><summary class="${allPass ? 'cl-pass' : 'cl-fail'}">${checks.filter((c) => c.pass).length} of ${checks.length} checks pass</summary>
      <ul class="cl-checks">${checks.map((c) => `<li class="${c.pass ? 'cl-pass' : 'cl-fail'}">${esc(c.name)}</li>`).join('')}</ul></details>
  </article>`;
}

/** Mounts the Papers tab into a container. */
export function mountPapers(root, { api, options = {} }) {
  const s = { from: options.from || '', to: options.to || '', cards: null, error: '' };

  async function load() {
    s.error = '';
    try { s.cards = (await api.cards({ types: TYPES.join(','), from: s.from, to: s.to })).cards; }
    catch (err) { s.cards = null; s.error = err.message; }
    draw();
  }

  function draw() {
    root.innerHTML = `<section class="cl-card cl-wide">
      <h2 class="cl-h">Your papers</h2>
      <form class="cl-trace-form" id="cd-form">
        <div><label for="cd-from">From</label><input id="cd-from" type="date" value="${esc(s.from)}"></div>
        <div><label for="cd-to">To</label><input id="cd-to" type="date" value="${esc(s.to)}"></div>
        <div class="cl-actions"><button type="submit" id="cd-show"${!s.from || !s.to ? ' disabled' : ''}>Show</button></div>
      </form>
      ${s.error ? `<p class="cl-error" role="alert">${esc(s.error)}</p>` : ''}
      ${s.cards ? `<div class="cl-cards">${s.cards.map((c) => cardHtml(c.card)).join('')}</div>` : ''}
    </section>`;
    const upd = () => { root.querySelector('#cd-show').disabled = !s.from || !s.to; };
    root.querySelector('#cd-from').addEventListener('input', (e) => { s.from = e.target.value; upd(); });
    root.querySelector('#cd-to').addEventListener('input', (e) => { s.to = e.target.value; upd(); });
    root.querySelector('#cd-form').addEventListener('submit', (e) => { e.preventDefault(); load(); });
  }

  draw();
  if (s.from && s.to) load();
}
