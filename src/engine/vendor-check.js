// Checks the vendored engine file (vendor/meaat-engine.browser.mjs) before it
// is trusted: its header names the format and the sha256 of the body below the
// header, and that sha256 must match the body. Runs in Node 20+ and the browser.

import { sha256Hex } from '../source/bundle.js';

const FIRST_LINE = '// MEAAT engine — browser build (format meaat-browser-engine v1)';
const HEADER_LINES = 6;

/** Checks the vendor file text; returns { ok, errors, format, bodySha }. */
export async function checkVendorText(text) {
  const errors = [];
  if (typeof text !== 'string') {
    return { ok: false, errors: ['[C-UNKNOWN] vendor file is not text'], format: null, bodySha: null };
  }
  const lines = text.split('\n');
  const format = lines[0] && lines[0].startsWith(FIRST_LINE) ? 'meaat-browser-engine' : null;
  if (!format) errors.push('[C-UNKNOWN] vendor file does not start with the MEAAT browser-build header');

  const match = /\b([0-9a-f]{64})\b/.exec(lines[3] || '');
  const named = match ? match[1] : null;
  if (!named) errors.push('[C-UNKNOWN] vendor header line 4 holds no sha256');

  let cut = 0;
  for (let i = 0; i < HEADER_LINES; i += 1) {
    const nl = text.indexOf('\n', cut);
    if (nl < 0) { cut = -1; break; }
    cut = nl + 1;
  }
  let bodySha = null;
  if (cut < 0) {
    errors.push('[C-UNKNOWN] vendor file is shorter than its header');
  } else {
    bodySha = await sha256Hex(text.slice(cut));
    if (named && bodySha !== named) {
      errors.push('[C-UNKNOWN] vendor body sha256 ' + bodySha.slice(0, 12) + ' does not match header ' + named.slice(0, 12));
    }
  }
  return { ok: errors.length === 0, errors, format, bodySha };
}
