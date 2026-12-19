// Shared pieces for the app's windows. Pure: no DOM, so they can be tested
// in Node. Every amount shown is the books' own, formatted by formatMoney.

import { formatMoney } from '../chart.js';
import { amountPath } from '../../src/trace/amount.js';
import { ruleById } from '../../src/codex.js';
import { lawText } from '../../src/filing/law.js';

/** Escapes text for safe insertion as HTML (element text or attribute value). */
export function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** Returns every 'YYYY-MM-DD' day from from to to inclusive, stepping in UTC. */
export function stepDays(from, to) {
  const out = [];
  if (!from || !to) return out;
  const start = Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, Number(from.slice(8, 10)));
  const end = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)));
  for (let ms = start; ms <= end; ms += 86400000) out.push(new Date(ms).toISOString().slice(0, 10));
  return out;
}

/** Lists the accounts that moved, in first-seen order, as { code, name }. */
export function movedAccounts(mv) {
  const seen = new Map();
  for (const m of mv) if (!seen.has(m.account)) seen.set(m.account, m.accountName);
  return [...seen].map(([code, name]) => ({ code, name }));
}

/** Returns the sorted unique seqs of movements that pass a test. */
export function seqsWhere(mv, test) {
  const set = new Set();
  for (const m of mv) if (test(m)) set.add(m.seq);
  return [...set].sort((a, b) => a - b);
}

/** Returns <option>s for a list of { value, label }, marking the current one. */
export function optionsHtml(list, current) {
  return list.map((o) => `<option value="${esc(o.value)}"${String(o.value) === String(current) ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
}

/** Renders a sub-tab strip; each button carries data-sub. */
export function subTabsHtml(list, current) {
  return `<div class="subtabs" role="tablist">${list.map(([id, label]) => `<button type="button" role="tab" class="subtab${id === current ? ' on' : ''}" data-sub="${esc(id)}" aria-selected="${id === current}">${esc(label)}</button>`).join('')}</div>`;
}

/** Renders the entries list (one row per seq, clickable by data-seq). */
export function entriesHtml(mv, seqs, { selected = null, tags = {} } = {}) {
  if (seqs.length === 0) return '<p class="hint">No entries.</p>';
  const rows = seqs.map((seq) => {
    const list = mv.filter((m) => m.seq === seq);
    if (list.length === 0) return '';
    const first = list[0];
    const path = amountPath(mv, seq);
    const chips = list.map((m) => `<span class="chip ${m.side === 'debit' ? 'chip-debit' : 'chip-credit'}">${esc(m.account)} ${esc(m.accountName)}</span>`).join('');
    const badges = (tags[seq] ? '<span class="badge-twin">twin</span>' : '')
      + (first.reversedBy != null ? '<span class="badge-rev">reversed</span>' : '')
      + (first.reverses != null ? '<span class="badge-rev">reversal</span>' : '');
    return `<li data-seq="${esc(seq)}"${seq === selected ? ' class="selected" aria-current="true"' : ''}>
      <div class="row"><span class="seq">#${esc(seq)}</span><span class="date">${esc(first.date)}</span><span class="memo">${esc(first.memo)}</span><span class="amount">${esc(formatMoney(path ? path.total : 0))}</span></div>
      <div class="chips">${chips}${badges}</div></li>`;
  });
  return `<ol class="entries">${rows.join('')}</ol>`;
}

/** Wraps rule ids inside already-escaped text with a span carrying the codex rule as tooltip. */
export function decorateRuleIds(escapedText, codex) {
  return escapedText.replace(/\b([RC]-[A-Z]+)\b/g, (id) => {
    const info = codex ? ruleById(codex, id) : null;
    return info ? `<span class="rule" title="${esc(info.rule)}">${id}</span>` : id;
  });
}

/** Returns the seq clicked inside a window: a [data-seq] element, or null. */
export function seqFromTarget(target) {
  const el = target && target.closest ? target.closest('[data-seq]') : null;
  if (!el) return null;
  const n = Number(el.getAttribute('data-seq'));
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** One line naming the selected entry: '#11 2026-04-13 Takings … P1,412.75'. */
export function selectedLineHtml(mv, seq) {
  const path = seq == null ? null : amountPath(mv, seq);
  if (!path) return '<p class="selected-line hint">No entry selected.</p>';
  return `<p class="selected-line">Selected: <b>Entry #${esc(seq)}</b> · ${esc(path.date)} · ${esc(path.memo)} · ${esc(formatMoney(path.total))}</p>`;
}

/** Wraps R-, C- and F- rule ids inside already-escaped text with a span carrying the rule's sentence (lawText) as tooltip. */
export function decorateLawIds(escapedText, codex, rules) {
  return escapedText.replace(/\b([RCF]-[A-Z]+)\b/g, (id) => {
    const text = lawText(codex, rules, id);
    return text ? `<span class="rule" title="${esc(text)}">${id}</span>` : id;
  });
}
