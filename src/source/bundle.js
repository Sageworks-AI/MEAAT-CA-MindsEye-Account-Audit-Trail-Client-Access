// Load and check a MEAAT export bundle.
//
// NOTE: This module verifies bundle structure, the per-file sha256 / byte
// lengths and the hash-chain links (prevHash -> previous entry id). It does
// NOT recompute each entry id from its body — that needs the engine's hashing
// and comes with the SDK connection later.

export const GENESIS_HASH = '0'.repeat(64);

const encoder = new TextEncoder();

/** Returns the SHA-256 of the UTF-8 text as lowercase hex. */
export async function sha256Hex(text) {
  const bytes = encoder.encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const view = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < view.length; i += 1) {
    hex += view[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/** Reads a bundle from an object or JSON text; returns { ok, bundle, errors }. */
export function readBundle(objOrText) {
  let bundle = objOrText;
  if (typeof objOrText === 'string') {
    try {
      bundle = JSON.parse(objOrText);
    } catch {
      return { ok: false, bundle: null, errors: ['[C-UNKNOWN] bundle text is not valid JSON'] };
    }
  }
  if (bundle === null || typeof bundle !== 'object' || Array.isArray(bundle)) {
    return { ok: false, bundle: null, errors: ['[C-UNKNOWN] bundle is not an object'] };
  }
  return { ok: true, bundle, errors: [] };
}

/** Verifies a parsed bundle; returns { ok, errors, ledger, head }. */
export async function verifyBundle(bundle) {
  const errors = [];

  if (bundle === null || typeof bundle !== 'object') {
    return { ok: false, errors: ['[C-UNKNOWN] bundle is not an object'], ledger: null, head: null };
  }

  const manifest = bundle.manifest;
  if (manifest === null || typeof manifest !== 'object') {
    return { ok: false, errors: ['[C-UNKNOWN] bundle has no manifest'], ledger: null, head: null };
  }

  const head = manifest.head ?? null;

  if (manifest.format !== 'meaat-export-bundle') {
    errors.push('[C-UNKNOWN] manifest.format is not "meaat-export-bundle"');
  }
  if (manifest.version !== 1) {
    errors.push('[C-UNKNOWN] manifest.version is not 1');
  }

  const files = bundle.files;
  if (files === null || typeof files !== 'object') {
    errors.push('[C-UNKNOWN] bundle has no files object');
    return { ok: false, errors, ledger: null, head };
  }

  // File sha256 and UTF-8 byte length.
  const listed = manifest.files;
  if (listed === null || typeof listed !== 'object') {
    errors.push('[C-UNKNOWN] manifest has no files list');
  } else {
    for (const name of Object.keys(listed)) {
      const expected = listed[name] ?? {};
      const text = files[name];
      if (typeof text !== 'string') {
        errors.push(`[C-UNKNOWN] file ${name} is missing from the bundle`);
        continue;
      }
      const hex = await sha256Hex(text);
      if (hex !== expected.sha256) {
        errors.push(`[R-CHAIN] file ${name} sha256 does not match the manifest`);
      }
      const bytes = encoder.encode(text).length;
      if (bytes !== expected.bytes) {
        errors.push(`[C-UNKNOWN] file ${name} byte length does not match the manifest`);
      }
    }
  }

  // Parse ledger.json.
  let ledger = null;
  const ledgerText = files['ledger.json'];
  if (typeof ledgerText !== 'string') {
    errors.push('[C-UNKNOWN] files["ledger.json"] is missing');
  } else {
    try {
      ledger = JSON.parse(ledgerText);
    } catch {
      errors.push('[C-UNKNOWN] files["ledger.json"] is not valid JSON');
    }
  }

  if (ledger === null || typeof ledger !== 'object') {
    return { ok: false, errors, ledger: null, head };
  }

  if (ledger.format !== 'meaat-ledger') {
    errors.push('[C-UNKNOWN] ledger.format is not "meaat-ledger"');
  }

  const entries = Array.isArray(ledger.entries) ? ledger.entries : [];
  if (!Array.isArray(ledger.entries)) {
    errors.push('[C-UNKNOWN] ledger.entries is not an array');
  }
  if (typeof manifest.entries === 'number' && entries.length !== manifest.entries) {
    errors.push(`[R-CHAIN] ledger has ${entries.length} entries but the manifest says ${manifest.entries}`);
  }

  const accountCodes = new Set();
  if (Array.isArray(ledger.accounts)) {
    for (const account of ledger.accounts) {
      if (account && typeof account.code === 'string') accountCodes.add(account.code);
    }
  }

  const seqSet = new Set();
  for (const entry of entries) {
    if (entry && Number.isInteger(entry.seq)) seqSet.add(entry.seq);
  }

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (entry === null || typeof entry !== 'object') {
      errors.push(`[R-CHAIN] entry at index ${i} is not an object`);
      continue;
    }

    const seq = entry.seq;
    if (seq !== i + 1) {
      errors.push(`[R-CHAIN] entry at index ${i} has seq ${seq} instead of ${i + 1}`);
    }

    // [R-CHAIN] prevHash links.
    if (i === 0) {
      if (entry.prevHash !== GENESIS_HASH) {
        errors.push('[R-CHAIN] entry 1 prevHash is not the genesis hash');
      }
    } else {
      const prev = entries[i - 1];
      if (entry.prevHash !== prev.id) {
        errors.push(`[R-CHAIN] entry ${seq} prevHash does not match entry ${prev.seq} id`);
      }
    }

    // [R-BAL] and [R-ACC] lines.
    const lines = Array.isArray(entry.lines) ? entry.lines : [];
    if (!Array.isArray(entry.lines)) {
      errors.push(`[R-BAL] entry ${seq} has no lines array`);
    }

    let debits = 0;
    let credits = 0;
    for (const line of lines) {
      if (line === null || typeof line !== 'object') {
        errors.push(`[R-BAL] entry ${seq} has a line that is not an object`);
        continue;
      }
      if (!Number.isInteger(line.debit) || !Number.isInteger(line.credit)) {
        errors.push(`[R-BAL] entry ${seq} has a non-integer amount`);
        continue;
      }
      debits += line.debit;
      credits += line.credit;
      if (accountCodes.size > 0 && !accountCodes.has(line.account)) {
        errors.push(`[R-ACC] entry ${seq} uses unknown account ${line.account}`);
      }
    }
    if (debits !== credits) {
      errors.push(`[R-BAL] entry ${seq} debits ${debits} do not equal credits ${credits}`);
    }

    // [R-REV] reversals point backwards.
    if (Object.prototype.hasOwnProperty.call(entry, 'reverses')) {
      const target = entry.reverses;
      if (!Number.isInteger(target) || !seqSet.has(target) || target >= seq) {
        errors.push(`[R-REV] entry ${seq} reverses invalid seq ${target}`);
      }
    }
  }

  // Head check.
  if (head === null || typeof head !== 'object') {
    errors.push('[R-CHAIN] manifest.head is missing');
  } else {
    const last = entries[entries.length - 1];
    if (last) {
      if (last.id !== head.hash) {
        errors.push('[R-CHAIN] last entry id does not match manifest.head.hash');
      }
      if (last.seq !== head.seq) {
        errors.push('[R-CHAIN] last entry seq does not match manifest.head.seq');
      }
    }
  }

  return { ok: errors.length === 0, errors, ledger, head };
}

/** Node only: reads a bundle file and verifies it; returns verifyBundle's result. */
export async function loadBundleFile(path) {
  const { readFile } = await import('node:fs/promises');
  const text = await readFile(path, 'utf8');
  const read = readBundle(text);
  if (!read.ok) {
    return { ok: false, errors: read.errors, ledger: null, head: null };
  }
  return verifyBundle(read.bundle);
}
