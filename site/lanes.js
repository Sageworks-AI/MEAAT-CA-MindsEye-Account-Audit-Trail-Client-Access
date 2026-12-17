// Engine trace → SVG string. Pure: no DOM. One band per lane, one column per
// entry seq, nodes coloured by side (same classes as the chart), links drawn
// between nodes. Every number shown is the engine's own.

import { formatMoney } from './chart.js';

/** Escapes text for safe insertion into SVG. */
function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** Draws the engine trace lanes as an SVG string. */
export function lanesSvg({ lanes = [], nodes = [], links = [], entries = [] } = {}, { width = 720 } = {}) {
  const margin = { left: 90, right: 12, top: 24, bottom: 8 };
  const laneH = 44;
  const height = margin.top + lanes.length * laneH + margin.bottom;
  const seqs = entries.length > 0 ? [...entries] : [...new Set(nodes.map((n) => n.seq))].sort((a, b) => a - b);
  const colW = (width - margin.left - margin.right) / Math.max(1, seqs.length);
  const colOf = new Map(seqs.map((s, i) => [s, i]));
  const laneOf = new Map(lanes.map((l, i) => [l, i]));

  // Position every node: lane band, entry column; stack nodes sharing a cell.
  const groups = new Map();
  for (const n of nodes) {
    const key = `${n.lane}|${n.seq}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(n);
  }
  const pos = new Map();
  for (const group of groups.values()) {
    group.forEach((n, k) => {
      const li = laneOf.has(n.lane) ? laneOf.get(n.lane) : 0;
      const ci = colOf.has(n.seq) ? colOf.get(n.seq) : 0;
      const x = margin.left + (ci + 0.5) * colW;
      const y = margin.top + li * laneH + laneH / 2 + (k - (group.length - 1) / 2) * 10;
      pos.set(n.id, { x, y });
    });
  }

  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" class="lanes">`);
  parts.push(`<title>Engine trace: ${esc(nodes.length)} movements across ${esc(seqs.length)} entries</title>`);

  lanes.forEach((lane, i) => {
    const y = margin.top + i * laneH;
    parts.push(`<rect class="lane-band${i % 2 ? ' odd' : ''}" x="0" y="${y}" width="${width}" height="${laneH}"/>`);
    parts.push(`<text class="axis lane-label" x="${margin.left - 8}" y="${y + laneH / 2 + 4}" text-anchor="end">${esc(lane)}</text>`);
  });
  seqs.forEach((s, i) => {
    parts.push(`<text class="axis" x="${margin.left + (i + 0.5) * colW}" y="${margin.top - 8}" text-anchor="middle">${esc(s)}</text>`);
  });

  for (const link of links) {
    const a = pos.get(link.from);
    const b = pos.get(link.to);
    if (!a || !b) continue;
    const rev = /revers/i.test(String(link.basis || '')) ? ' link-reversal' : '';
    parts.push(`<line class="link${rev}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"><title>${esc(link.basis || link.kind || '')}</title></line>`);
  }

  for (const n of nodes) {
    const p = pos.get(n.id);
    if (!p) continue;
    const cls = (n.side === 'credit' ? 'mark-credit' : 'mark-debit') + (n.seed ? ' seed' : '');
    const r = n.seed ? 7 : 5;
    const label = `#${n.seq} ${n.accountName ?? n.account} ${n.side} ${Number.isInteger(n.amount) ? formatMoney(n.amount) : ''} — ${n.memo ?? ''}`;
    parts.push(`<circle class="${cls}" cx="${p.x}" cy="${p.y}" r="${r}" data-seq="${esc(n.seq)}"><title>${esc(label)}</title></circle>`);
  }

  parts.push('</svg>');
  return parts.join('');
}
