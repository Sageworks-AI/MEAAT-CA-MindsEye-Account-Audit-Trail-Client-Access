// One rule book for the client and the filing layer (rule F-LAW): every R-
// (engine) and C- (client) rule in the client's codex must exist in the
// filing layer's RULES with the same id, source and byte-identical sentence;
// the filing layer adds its own F- rules. Pure: no DOM, zero side effects.

/** The codex's R- and C- rules as [{ id, source, rule }]. */
function codexRules(codex) {
  const out = [];
  if (!codex || typeof codex !== 'object') return out;
  for (const r of Array.isArray(codex.entryRules) ? codex.entryRules : []) if (r) out.push({ id: r.id, source: 'engine', rule: r.rule });
  for (const r of Array.isArray(codex.clientRules) ? codex.clientRules : []) if (r) out.push({ id: r.id, source: 'client', rule: r.rule });
  return out;
}

/** The rule list of a RULES object ({ rules: [...] }) or a plain array. */
function ruleList(rules) {
  if (Array.isArray(rules)) return rules;
  return rules && Array.isArray(rules.rules) ? rules.rules : [];
}

/** Compares the client codex with the filing layer's RULES; returns { ok, errors }. */
export function compareLaw(codex, RULES) {
  const errors = [];
  const mine = codexRules(codex);
  if (mine.length === 0) errors.push('[F-LAW] the client codex has no R- or C- rules');
  const theirs = new Map(ruleList(RULES).filter((r) => r && typeof r.id === 'string').map((r) => [r.id, r]));
  if (theirs.size === 0) errors.push('[F-LAW] the filing layer has no RULES');
  for (const r of mine) {
    const t = theirs.get(r.id);
    if (!t) { errors.push(`[F-LAW] ${r.id} is in the client codex but not in the filing layer's RULES`); continue; }
    if (t.source !== r.source) errors.push(`[F-LAW] ${r.id} has source '${t.source}' in the filing layer, '${r.source}' in the client`);
    if (t.rule !== r.rule) errors.push(`[F-LAW] ${r.id} reads differently in the filing layer: '${t.rule}' vs '${r.rule}'`);
  }
  const known = new Set(mine.map((r) => r.id));
  for (const id of theirs.keys()) {
    if ((id.startsWith('R-') || id.startsWith('C-')) && !known.has(id)) {
      errors.push(`[F-LAW] ${id} is in the filing layer's RULES but not in the client codex`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/** The sentence of an R-, C- or F- rule (the codex first for R-/C-, RULES for F-), or null. */
export function lawText(codex, RULES, id) {
  if (typeof id !== 'string') return null;
  if (id.startsWith('R-') || id.startsWith('C-')) {
    const r = codexRules(codex).find((x) => x.id === id);
    if (r) return r.rule;
  }
  const t = ruleList(RULES).find((x) => x && x.id === id);
  return t ? t.rule : null;
}
