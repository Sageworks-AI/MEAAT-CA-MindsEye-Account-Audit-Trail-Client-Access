// Load the MEAAT codex and look up its rule IDs.

/** Checks a parsed codex object; returns { ok, codex, errors }. */
export function loadCodex(obj) {
  const errors = [];

  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, codex: null, errors: ['[C-UNKNOWN] codex is not an object'] };
  }
  if (obj.format !== 'meaat-codex') {
    errors.push('[C-UNKNOWN] codex.format is not "meaat-codex"');
  }
  if (obj.version !== 1) {
    errors.push('[C-UNKNOWN] codex.version is not 1');
  }

  return { ok: errors.length === 0, codex: obj, errors };
}

/** Returns { id, rule, kind } for a rule id, or null if it is not in the codex. */
export function ruleById(codex, id) {
  if (codex === null || typeof codex !== 'object' || typeof id !== 'string') {
    return null;
  }

  if (Array.isArray(codex.entryRules)) {
    for (const item of codex.entryRules) {
      if (item && item.id === id) {
        return { id: item.id, rule: item.rule, kind: 'engine' };
      }
    }
  }

  if (Array.isArray(codex.clientRules)) {
    for (const item of codex.clientRules) {
      if (item && item.id === id) {
        return { id: item.id, rule: item.rule, kind: 'client' };
      }
    }
  }

  return null;
}

/** Returns every rule id in the codex, engine rules first then client rules. */
export function allRuleIds(codex) {
  const ids = [];
  const seen = new Set();

  if (codex === null || typeof codex !== 'object') return ids;

  for (const list of [codex.entryRules, codex.clientRules]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (item && typeof item.id === 'string' && !seen.has(item.id)) {
        seen.add(item.id);
        ids.push(item.id);
      }
    }
  }

  return ids;
}

/** Returns the papers an account type appears on; unknown types give ['unknown']. */
export function papersForAccountType(type, cash) {
  let papers;

  if (type === 'asset' || type === 'liability' || type === 'equity') {
    papers = ['balance_sheet', 'trial_balance'];
  } else if (type === 'revenue' || type === 'expense') {
    papers = ['income_statement', 'trial_balance'];
  } else {
    return ['unknown'];
  }

  if (cash === true) papers.push('cash_flow');

  return papers;
}
