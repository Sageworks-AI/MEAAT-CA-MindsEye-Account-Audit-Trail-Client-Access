// Pure SVG chart builders. No DOM access, so they can be tested in Node.

/** Escapes text for safe insertion into XML/SVG markup. */
function escapeXml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;',
  }[c]));
}

/** Formats integer minor units as P1,245.50 using string slicing, never division. */
export function formatMoney(minor) {
  const n = Math.trunc(Number(minor));
  const neg = n < 0;
  const s = String(Math.abs(n)).padStart(3, '0');
  const majorRaw = s.slice(0, -2);
  const minorPart = s.slice(-2);

  let major = '';
  for (let i = 0; i < majorRaw.length; i += 1) {
    if (i > 0 && (majorRaw.length - i) % 3 === 0) major += ',';
    major += majorRaw[i];
  }

  return (neg ? '-' : '') + 'P' + major + '.' + minorPart;
}

/** Linear pixel scaling; if min === max, returns the middle pixel. */
export function scale(value, min, max, pxMin, pxMax) {
  if (max === min) return (pxMin + pxMax) / 2;
  return pxMin + ((value - min) / (max - min)) * (pxMax - pxMin);
}

/** Returns an SVG line chart with axes, series polylines and per-day markers. */
export function lineChart({ days, series, markers = [], width = 720, height = 320 }) {
  const margin = { top: 20, right: 16, bottom: 32, left: 72 };
  const cw = width - margin.left - margin.right;
  const ch = height - margin.top - margin.bottom;
  const n = days.length;

  const xAt = (i) => margin.left + (n <= 1 ? cw / 2 : (i / (n - 1)) * cw);

  let dataMin = 0;
  let dataMax = 0;
  for (const s of series) {
    for (const v of s.values) {
      if (v < dataMin) dataMin = v;
      if (v > dataMax) dataMax = v;
    }
  }
  if (dataMin === dataMax) {
    dataMax = dataMin + 1;
  }
  dataMin = Math.min(dataMin, 0);
  dataMax = Math.max(dataMax, 0);

  const yAt = (v) => scale(v, dataMin, dataMax, margin.top + ch, margin.top);

  const parts = [];

  // 5 gridlines, include 0 because dataMin/dataMax straddle 0.
  for (let k = 0; k <= 4; k += 1) {
    const val = dataMin + ((dataMax - dataMin) * k) / 4;
    const py = yAt(val);
    parts.push(`<line class="grid" x1="${margin.left}" y1="${py}" x2="${margin.left + cw}" y2="${py}"/>`);
    parts.push(`<text class="axis" x="${margin.left - 6}" y="${py + 4}" text-anchor="end">${escapeXml(formatMoney(Math.round(val)))}</text>`);
  }

  // x labels every 5 days, day-of-month number.
  for (let i = 0; i < n; i += 1) {
    if (i % 5 !== 0) continue;
    parts.push(`<text class="axis" x="${xAt(i)}" y="${margin.top + ch + 20}" text-anchor="middle">${escapeXml(days[i].slice(8, 10))}</text>`);
  }

  // Series polylines.
  for (const s of series) {
    const pts = s.values.map((v, i) => `${xAt(i)},${yAt(v)}`).join(' ');
    const cls = s.style === 'planned' ? 'line-planned' : 'line-actual';
    parts.push(`<polyline class="${cls}" points="${pts}"/>`);
  }

  // Markers on the first series at the marker's day.
  const first = series[0];
  if (first) {
    for (const m of markers) {
      const i = days.indexOf(m.date);
      if (i === -1) continue;
      const v = first.values[i];
      const cls = m.side === 'debit' ? 'mark-debit' : 'mark-credit';
      parts.push(`<circle class="${cls}" cx="${xAt(i)}" cy="${yAt(v)}" r="4" data-seq="${escapeXml(m.seq)}" data-date="${escapeXml(m.date)}"><title>${escapeXml(m.label || '')}</title></circle>`);
    }
  }

  return `<svg viewBox="0 0 ${width} ${height}" role="img" preserveAspectRatio="xMidYMid meet"><title>Line chart</title>${parts.join('')}</svg>`;
}

/** Returns an SVG bar chart: debit bars go up, credit bars go down. */
export function barChart({ days, debit, credit, width = 720, height = 320 }) {
  const margin = { top: 20, right: 16, bottom: 32, left: 72 };
  const cw = width - margin.left - margin.right;
  const ch = height - margin.top - margin.bottom;
  const n = days.length;

  let maxD = 0;
  let maxC = 0;
  for (const v of debit) if (v > maxD) maxD = v;
  for (const v of credit) if (v > maxC) maxC = v;

  const top = Math.max(maxD, 0);
  const bottom = Math.min(-maxC, 0);
  const span = top - bottom === 0 ? 1 : top - bottom;

  const yAt = (v) => scale(v, bottom, top + (top - bottom === 0 ? 1 : 0), margin.top + ch, margin.top);
  const zeroY = yAt(0);
  const slot = n > 0 ? cw / n : cw;
  const barW = Math.max(2, slot * 0.35);

  const parts = [];

  for (let k = 0; k <= 4; k += 1) {
    const val = bottom + (span * k) / 4;
    const py = yAt(val);
    parts.push(`<line class="grid" x1="${margin.left}" y1="${py}" x2="${margin.left + cw}" y2="${py}"/>`);
    parts.push(`<text class="axis" x="${margin.left - 6}" y="${py + 4}" text-anchor="end">${escapeXml(formatMoney(Math.round(val)))}</text>`);
  }

  for (let i = 0; i < n; i += 1) {
    const cx = margin.left + slot * (i + 0.5);
    const d = debit[i] ?? 0;
    const c = credit[i] ?? 0;

    if (d > 0) {
      const y1 = yAt(d);
      parts.push(`<rect class="bar-debit" x="${cx - slot * 0.2 - barW / 2}" y="${y1}" width="${barW}" height="${Math.max(0, zeroY - y1)}" data-date="${escapeXml(days[i])}"><title>debit ${escapeXml(formatMoney(d))}</title></rect>`);
    }
    if (c > 0) {
      const y1 = yAt(-c);
      parts.push(`<rect class="bar-credit" x="${cx + slot * 0.2 - barW / 2}" y="${zeroY}" width="${barW}" height="${Math.max(0, y1 - zeroY)}" data-date="${escapeXml(days[i])}"><title>credit ${escapeXml(formatMoney(c))}</title></rect>`);
    }
  }

  for (let i = 0; i < n; i += 1) {
    if (i % 5 !== 0) continue;
    const cx = margin.left + slot * (i + 0.5);
    parts.push(`<text class="axis" x="${cx}" y="${margin.top + ch + 20}" text-anchor="middle">${escapeXml(days[i].slice(8, 10))}</text>`);
  }

  return `<svg viewBox="0 0 ${width} ${height}" role="img" preserveAspectRatio="xMidYMid meet"><title>Bar chart</title>${parts.join('')}</svg>`;
}

/** Returns an SVG grid: one row per item, one cell per day; active cells carry their count. */
export function gridChart({ days, rows, width = 720 }) {
  const margin = { top: 20, right: 16, bottom: 32, left: 100 };
  const cw = width - margin.left - margin.right;
  const n = days.length;
  const cellW = n > 0 ? cw / n : cw;
  const cellH = 26;
  const height = margin.top + rows.length * cellH + margin.bottom;

  const parts = [];

  for (let i = 0; i < n; i += 1) {
    if (i % 5 !== 0) continue;
    const x = margin.left + cellW * i + cellW / 2;
    parts.push(`<text class="axis" x="${x}" y="${margin.top + rows.length * cellH + 18}" text-anchor="middle">${escapeXml(days[i].slice(8, 10))}</text>`);
  }

  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    const y = margin.top + r * cellH;
    parts.push(`<text class="axis" x="${margin.left - 8}" y="${y + cellH - 8}" text-anchor="end">${escapeXml(row.label)}</text>`);

    for (let i = 0; i < n; i += 1) {
      const count = row.counts[i] ?? 0;
      const x = margin.left + cellW * i;
      const on = count > 0;
      const cls = on ? 'cell-on' : 'cell-off';
      parts.push(`<rect class="${cls}" x="${x + 1}" y="${y + 1}" width="${Math.max(0, cellW - 2)}" height="${cellH - 2}" data-date="${escapeXml(days[i])}" data-item="${escapeXml(row.label)}"/>`);
      if (on) {
        parts.push(`<text class="axis" x="${x + cellW / 2}" y="${y + cellH - 8}" text-anchor="middle">${escapeXml(String(count))}</text>`);
      }
    }
  }

  return `<svg viewBox="0 0 ${width} ${height}" role="img" preserveAspectRatio="xMidYMid meet"><title>Grid chart</title>${parts.join('')}</svg>`;
}
