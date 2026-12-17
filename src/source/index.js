// One door for every way books arrive. The screen only ever calls openBooks;
// the answer has the same shape whatever the origin. Never writes money.

import { readBundle, verifyBundle } from './bundle.js';
import { checkReadPort } from '../engine/port.js';

/** Builds a failed result for an origin with the given errors. */
function failed(origin, errors) {
  return { ok: false, errors, ledger: null, head: null, origin };
}

/** Reads and verifies a bundle object or JSON text; returns the door result. */
async function readAndVerify(objOrText, origin) {
  const read = readBundle(objOrText);
  if (!read.ok) return failed(origin, read.errors);
  const verified = await verifyBundle(read.bundle);
  return { ok: verified.ok, errors: verified.errors, ledger: verified.ledger, head: verified.head, origin };
}

/** Exports a bundle from an engine SDK, verifies it and checks it against the engine head. */
async function openFromEngine(spec) {
  const sdk = spec.sdk;
  // Reading books needs only the read operations: the screen passes readOnlyView(sdk).
  const port = checkReadPort(sdk);
  if (!port.ok) {
    return failed('engine', ['[C-UNKNOWN] engine is missing: ' + port.missing.join(', ')]);
  }
  try {
    const bundle = await sdk.export({ format: 'bundle', from: spec.from, to: spec.to });
    const result = await readAndVerify(bundle, 'engine');
    const engineHead = await sdk.head();
    const bundleHead = bundle && bundle.manifest ? bundle.manifest.head : null;
    if (
      !engineHead || !bundleHead
      || engineHead.seq !== bundleHead.seq
      || engineHead.hash !== bundleHead.hash
    ) {
      result.errors = [...result.errors, '[R-CHAIN] engine head does not match bundle head'];
      result.ok = false;
    }
    return result;
  } catch (e) {
    const code = e && e.code ? e.code : '';
    const message = e && e.message ? e.message : String(e);
    return failed('engine', ['[C-UNKNOWN] engine error ' + code + ': ' + message]);
  }
}

/** Opens books from a fixture URL, file text or engine SDK; returns { ok, errors, ledger, head, origin }. */
export async function openBooks(spec) {
  const kind = spec && spec.kind;
  if (kind === 'fixture') {
    try {
      const res = await globalThis.fetch(spec.url);
      const text = await res.text();
      return await readAndVerify(text, 'fixture');
    } catch (e) {
      return failed('fixture', ['[C-UNKNOWN] could not fetch fixture: ' + (e && e.message ? e.message : String(e))]);
    }
  }
  if (kind === 'file') {
    try {
      return await readAndVerify(spec.text, 'file');
    } catch (e) {
      return failed('file', ['[C-UNKNOWN] could not read file: ' + (e && e.message ? e.message : String(e))]);
    }
  }
  if (kind === 'engine') return openFromEngine(spec);
  return failed(null, ['[C-UNKNOWN] unknown source kind']);
}
