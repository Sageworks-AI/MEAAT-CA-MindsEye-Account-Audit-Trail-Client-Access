// Paper → HTML string. Pure: no DOM. Columns come from the engine card
// (never hard-coded per paper); money is shown with formatMoney.

import { formatMoney } from './chart.js';

/** Escapes text for safe insertion as HTML. */
function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** Describes an engine card period as short text. */
export function periodText(period) {
  if (!period || typeof period !== 'object') return '';
  if (period.asOf != null) {
    const d = typeof period.asOf === 'object' ? period.asOf.date : period.asOf;
    return 'as of ' + d;
  }
  if (period.entryId != null) return 'entry ' + period.entryId;
  const f = period.from && typeof period.from === 'object' ? period.from.date : period.from;
  const t = period.to && typeof period.to === 'object' ? period.to.date : period.to;
  if (f || t) return `${f || '…'} to ${t || '…'}`;
  return '';
}

/** Formats one cell value for a column. */
function cell(col, value) {
  if (value === undefined || value === null) return '';
  if (col.format === 'money') return Number.isInteger(value) ? formatMoney(value) : '';
  return String(value);
}

const UNLISTED_TAG = ' <span class="tag-unlisted">unlisted</span>';

/** Builds the section header row: its label spans the leading text columns, then its total (a number, or an object keyed by column). */
function sectionRow(section, columns) {
  const firstMoney = columns.findIndex((c) => c.format === 'money');
  const span = Math.max(1, firstMoney === -1 ? columns.length : firstMoney);
  const cells = [`<th${span > 1 ? ` colspan="${span}"` : ''}>${esc(section.label ?? section.id ?? '')}${section.unlisted ? UNLISTED_TAG : ''}</th>`];
  for (let i = span; i < columns.length; i += 1) {
    const col = columns[i];
    let text = '';
    if (section.total !== undefined && section.total !== null) {
      if (typeof section.total === 'object') text = cell(col, section.total[col.key]);
      else if (i === firstMoney) text = cell(col, section.total);
    }
    cells.push(`<th${col.align === 'right' ? ' class="num"' : ''}>${esc(text)}</th>`);
  }
  return `<tr class="section${section.unlisted ? ' unlisted' : ''}">${cells.join('')}</tr>`;
}

/** Renders a pane as a <table class="paper">; rows whose id is in lit get class "lit". */
export function paperHtml(pane, { lit = [] } = {}) {
  if (!pane) return '';
  const columns = Array.isArray(pane.columns) ? pane.columns : [];
  const litSet = new Set(lit);
  const period = periodText(pane.period);
  const parts = [];
  parts.push(`<table class="paper" data-paper="${esc(pane.type ?? 'unknown')}">`);
  parts.push(`<caption>${esc(pane.title ?? pane.type ?? 'unknown')}${period ? ` <span class="period">${esc(period)}</span>` : ''}</caption>`);
  parts.push('<thead><tr>');
  for (const col of columns) {
    parts.push(`<th${col.align === 'right' ? ' class="num"' : ''}>${esc(col.label ?? col.key)}</th>`);
  }
  parts.push('</tr></thead>');
  for (const section of pane.sections || []) {
    parts.push(`<tbody data-section="${esc(section.id ?? '')}">`);
    parts.push(sectionRow(section, columns));
    for (const row of section.rows || []) {
      const entries = row.refs && Array.isArray(row.refs.entries) ? row.refs.entries : [];
      const classes = [];
      if (litSet.has(row.id)) classes.push('lit');
      if (row.unlisted) classes.push('unlisted');
      const cls = classes.length ? ` class="${classes.join(' ')}"` : '';
      parts.push(`<tr${cls} data-row="${esc(row.id)}" data-entries="${esc(entries.join(','))}">`);
      const tagAt = row.unlisted ? Math.max(0, columns.findIndex((c) => c.key === 'label')) : -1;
      columns.forEach((col, i) => {
        parts.push(`<td${col.align === 'right' ? ' class="num"' : ''}>${esc(cell(col, row[col.key]))}${i === tagAt ? UNLISTED_TAG : ''}</td>`);
      });
      parts.push('</tr>');
    }
    parts.push('</tbody>');
  }
  parts.push('</table>');
  return parts.join('');
}

/** Renders the receipt pane of the selected entry in the same table style. */
export function receiptHtml(pane) {
  return paperHtml(pane, { lit: [] }).replace('<table class="paper"', '<table class="paper receipt"');
}
