// Pure layout for the trace view (port of the engine screen's
// traceLayout.js): lanes across, one row per entry down, both sides of every
// entry on the same row. No DOM; tested in Node.

/** The five account lanes, left to right. */
export const LANES = Object.freeze(['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses']);

/** Seven trace colours that read on light and dark backgrounds; every trace also has a letter. */
export const TRACE_COLOURS = Object.freeze(['#1f77d0', '#d1561b', '#2a9d50', '#b03aa8', '#c49a00', '#0f9aa8', '#d23a5a']);

/** Returns the letter of trace i (A, B, C…). */
export const traceLetter = (i) => String.fromCharCode(65 + i);

/** How each link basis is drawn and named. */
export const LINK_STYLES = Object.freeze({
  same_entry: { dash: '', label: 'Same entry (debit and credit)' },
  reversal: { dash: '8 5', label: 'Reversal (same colour, dashed)' },
  same_ref: { dash: '2 4', label: 'Shared reference (e.g. invoice)' },
  same_account: { dash: '2 4', label: 'Same account, later entry' },
  manual: { dash: '1 3', label: 'Drawn by hand' },
});

/** Geometry of the trace drawing, in SVG units. */
export const GEOM = Object.freeze({ laneW: 180, nodeW: 156, nodeH: 46, rowH: 78, top: 44, left: 10, gapY: 16 });

/** Lays out one engine trace: node positions, link coordinates, rows and the drawing size. */
export function layoutTrace(trace) {
  const seqs = [];
  for (const n of trace.nodes) if (!seqs.includes(n.seq)) seqs.push(n.seq);
  const pos = new Map();
  const rows = seqs.map((seq, r) => {
    const nodes = trace.nodes.filter((n) => n.seq === seq);
    const perLane = new Map();
    for (const n of nodes) {
      const lane = Math.max(0, LANES.indexOf(n.lane));
      const k = perLane.get(lane) || 0;
      perLane.set(lane, k + 1);
      pos.set(n.id, {
        x: GEOM.left + lane * GEOM.laneW + (GEOM.laneW - GEOM.nodeW) / 2,
        y: GEOM.top + r * GEOM.rowH + k * (GEOM.nodeH + 4),
        lane,
      });
    }
    const extra = Math.max(...[...perLane.values()]) - 1;
    return { seq, date: nodes[0].date, memo: nodes[0].memo, reverses: nodes[0].reverses, extra, nodes };
  });
  // Rows grow when one entry has two lines in the same lane.
  let shift = 0;
  rows.forEach((row) => {
    for (const n of row.nodes) pos.get(n.id).y += shift;
    row.y = GEOM.top + rows.indexOf(row) * GEOM.rowH + shift;
    shift += row.extra * (GEOM.nodeH + 4);
  });
  const links = trace.links.map((l) => {
    const a = pos.get(l.from); const b = pos.get(l.to);
    return { ...l, x1: a.x + GEOM.nodeW / 2, y1: a.y + GEOM.nodeH / 2, x2: b.x + GEOM.nodeW / 2, y2: b.y + GEOM.nodeH / 2, dash: (LINK_STYLES[l.basis] || LINK_STYLES.manual).dash };
  });
  const width = GEOM.left * 2 + LANES.length * GEOM.laneW;
  const height = GEOM.top + rows.length * GEOM.rowH + shift + GEOM.gapY;
  return { rows, pos, links, width, height };
}

/** Returns true when every entry in the trace shows both a debit and a credit. */
export function bothSidesShown(trace) {
  const bySeq = new Map();
  for (const n of trace.nodes) (bySeq.get(n.seq) || bySeq.set(n.seq, new Set()).get(n.seq)).add(n.side);
  return [...bySeq.values()].every((s) => s.has('debit') && s.has('credit'));
}
