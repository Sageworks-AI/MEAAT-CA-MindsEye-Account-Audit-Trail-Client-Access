// MindsEye step 2: the engine computes, MindsEye shapes the scene. Receives
// only the engine's read-only view (rule C-MIRROR): never imports vendor/,
// never calls a write. Never invents numbers: every amount in the scene is
// the engine's own, copied untouched. Zero imports.

/** Deep-freezes a plain object or array and returns it. */
function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/** Returns a deep copy of engine data, so the scene never shares its objects. */
function copy(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

/** Lists the ids of rows whose refs.entries include seq (none when seq is null). */
function litRows(card, seq) {
  const out = [];
  if (seq == null || !card || !Array.isArray(card.sections)) return out;
  for (const section of card.sections) {
    for (const row of section.rows || []) {
      const entries = row.refs && Array.isArray(row.refs.entries) ? row.refs.entries : [];
      if (entries.includes(seq)) out.push(row.id);
    }
  }
  return out;
}

/** Shapes one card entry from cards.get into a pane with its lit row ids. */
export function pane(cardEntry, seq = null) {
  const card = cardEntry && cardEntry.card ? cardEntry.card : cardEntry;
  return {
    type: card.type,
    title: card.title,
    period: copy(card.period),
    columns: copy(card.columns || []),
    sections: copy(card.sections || []),
    ok: card.ok,
    lit: litRows(card, seq),
  };
}

/** Shapes an engine trace response into { lanes, nodes, links, entries } from its first trace. */
export function lanesShape(traceRes) {
  const t = traceRes && Array.isArray(traceRes.traces) ? traceRes.traces[0] : null;
  if (!t) return null;
  const nodes = copy(t.nodes || []).sort((a, b) => (a.seq - b.seq) || (a.lineIndex - b.lineIndex));
  return {
    lanes: copy(traceRes.lanes || []),
    nodes,
    links: copy(t.links || []),
    entries: copy(t.entries || []),
  };
}

/** Builds an engine-error result. */
function engineError(e) {
  const code = e && e.code ? e.code : '';
  const message = e && e.message ? e.message : String(e);
  return { ok: false, errors: ['[C-UNKNOWN] engine error ' + code + ': ' + message], scene: null };
}

/** Asks the engine for the request's papers (and the selection's receipt and trace); returns { ok, errors, scene }. */
export async function computeScene(view, request) {
  if (!request || !Array.isArray(request.papers) || !request.period) {
    return { ok: false, errors: ['[C-UNKNOWN] no valid request'], scene: null };
  }
  if (!view || !view.cards || typeof view.cards.get !== 'function') {
    return { ok: false, errors: ['[C-UNKNOWN] engine view has no cards.get'], scene: null };
  }
  const { asOf, from, to } = request.period;
  const select = request.select ?? null;

  try {
    const res = await view.cards.get([...request.papers], { asOf, from, to });
    const byType = new Map();
    for (const c of (res && res.cards) || []) {
      if (c && c.card) byType.set(c.type || c.card.type, c);
    }
    const missing = request.papers.filter((p) => !byType.has(p));
    if (missing.length > 0) {
      return { ok: false, errors: ['[C-UNKNOWN] engine returned no card for ' + missing.join(', ')], scene: null };
    }

    const overlay = {};
    for (const p of request.papers) overlay[p] = litRows(byType.get(p).card, select);

    let receipt = null;
    let trace = null;
    if (select != null) {
      const r = await view.cards.get('receipt', { entryId: select });
      const rc = r && Array.isArray(r.cards) ? r.cards.find((c) => c && c.card) : null;
      receipt = rc ? pane(rc, select) : null;
      if (view.trails && typeof view.trails.trace === 'function') {
        trace = lanesShape(await view.trails.trace({ seq: select }));
      }
    }

    const scene = {
      head: copy(res.head ?? null),
      main: pane(byType.get(request.focus), select),
      sub: request.sub.map((p) => pane(byType.get(p), select)),
      ledger: { select, receipt, trace },
      overlay,
    };
    return { ok: true, errors: [], scene: deepFreeze(scene) };
  } catch (e) {
    return engineError(e);
  }
}
