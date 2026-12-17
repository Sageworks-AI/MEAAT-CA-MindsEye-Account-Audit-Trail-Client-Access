// The MindScript log: its own record, chained by SHA-256 and anchored to the
// engine bundle's head hash, so if the books change the log no longer matches.

import { sha256Hex } from '../source/bundle.js';
import { explainEntry } from './explain.js';

/** Explains every entry in seq order and chains the records into a log. */
export async function buildLog(ledger, movements, head) {
  const entries = [...(ledger.entries ?? [])].sort((a, b) => a.seq - b.seq);
  const records = [];
  let prev = head.hash;

  for (const entry of entries) {
    const record = explainEntry(ledger, movements, entry.seq);
    if (record === null) continue;
    const hash = await sha256Hex(prev + JSON.stringify(record));
    records.push({ record, prev, hash });
    prev = hash;
  }

  return {
    format: 'mindscript-log',
    version: 1,
    anchor: { seq: head.seq, hash: head.hash },
    records,
  };
}

/** Verifies that the log is anchored to the given head and every record chain holds. */
export async function verifyLog(log, head) {
  const errors = [];

  if (!log || log.format !== 'mindscript-log') {
    errors.push('[C-UNKNOWN] log.format is not "mindscript-log"');
  }
  if (!log || log.version !== 1) {
    errors.push('[C-UNKNOWN] log.version is not 1');
  }

  const anchor = log && log.anchor;
  if (!anchor || anchor.hash !== head.hash || anchor.seq !== head.seq) {
    errors.push('[R-CHAIN] log is anchored to different books');
  }

  const records = log && Array.isArray(log.records) ? log.records : [];
  let prev = anchor ? anchor.hash : null;

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    let bad = false;

    if (rec.prev !== prev) bad = true;

    const hash = await sha256Hex((prev ?? '') + JSON.stringify(rec.record));
    if (rec.hash !== hash) bad = true;

    if (bad) {
      errors.push(`[R-CHAIN] MindScript record ${i + 1} was changed`);
    }

    prev = rec.hash;
  }

  return { ok: errors.length === 0, errors };
}
