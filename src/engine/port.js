// The engine socket: which SDK operations this client may use, and a
// read-only view that keeps writes out of the screen's reach (rule C-MIRROR).
// Zero imports. Runs in Node 20+ and in the browser.

/** Every dotted SDK operation name this client is allowed to use. */
export const PORT_OPERATIONS = Object.freeze([
  'health',
  'head',
  'accounts.list',
  'entries.post',
  'entries.reverse',
  'cards.get',
  'trails.trace',
  'import.preview',
  'import.csv',
  'export',
]);

/** The subset of PORT_OPERATIONS that never changes money. */
export const READ_ONLY_OPERATIONS = Object.freeze([
  'health',
  'head',
  'accounts.list',
  'cards.get',
  'trails.trace',
  'import.preview',
  'export',
]);

/** Returns the owner object and the function at a dotted path, or nulls. */
function lookup(sdk, dotted) {
  const parts = dotted.split('.');
  let owner = null;
  let value = sdk;
  for (const part of parts) {
    if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
      return { owner: null, fn: null };
    }
    owner = value;
    value = value[part];
  }
  return typeof value === 'function' ? { owner, fn: value } : { owner: null, fn: null };
}

/** Checks an SDK object; returns { ok, missing } listing absent PORT_OPERATIONS. */
export function checkPort(sdk) {
  const missing = PORT_OPERATIONS.filter((name) => lookup(sdk, name).fn === null);
  return { ok: missing.length === 0, missing };
}

/** Checks an SDK object for reading books; returns { ok, missing } listing absent READ_ONLY_OPERATIONS. */
export function checkReadPort(sdk) {
  const missing = READ_ONLY_OPERATIONS.filter((name) => lookup(sdk, name).fn === null);
  return { ok: missing.length === 0, missing };
}

/** Returns a frozen object exposing only READ_ONLY_OPERATIONS of the SDK. */
export function readOnlyView(sdk) {
  const view = {};
  for (const name of READ_ONLY_OPERATIONS) {
    const { owner, fn } = lookup(sdk, name);
    if (fn === null) continue;
    const parts = name.split('.');
    let target = view;
    for (let i = 0; i < parts.length - 1; i += 1) {
      if (!target[parts[i]]) target[parts[i]] = {};
      target = target[parts[i]];
    }
    target[parts[parts.length - 1]] = (...args) => fn.apply(owner, args);
  }
  for (const value of Object.values(view)) {
    if (value && typeof value === 'object') Object.freeze(value);
  }
  return Object.freeze(view);
}
