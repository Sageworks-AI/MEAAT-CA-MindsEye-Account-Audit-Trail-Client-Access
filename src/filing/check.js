// Checks the vendored filing-layer file (vendor/meaat-filing.browser.mjs)
// before it is trusted (rule F-SEAL): its 8-line header names the format, the
// brain, the manifest digest, the brain digest and the sha256 of the body
// below the header, and that sha256 must match the body. Runs in Node 20+ and
// the browser.

import { sha256Hex } from '../source/bundle.js';

const FIRST_LINE = '// MEAAT filing layer — browser build (format meaat-filing-browser v1)';
const BRAIN_LINE = '// brain: a (+ shared)';
const HEADER_LINES = 8;

/** Returns the 64-hex value of the header line starting with '// <name>: ', or null. */
function headerHex(header, name) {
  const line = header.find((l) => l.startsWith(`// ${name}: `));
  if (!line) return null;
  const value = line.slice(`// ${name}: `.length);
  return /^[0-9a-f]{64}$/.test(value) ? value : null;
}

/** Checks the filing file text; returns { ok, errors, manifestDigest, brainDigest, bodySha }. */
export async function checkFilingText(text) {
  if (typeof text !== 'string') {
    return { ok: false, errors: ['[F-SEAL] filing file is not text'], manifestDigest: null, brainDigest: null, bodySha: null };
  }
  const errors = [];
  const lines = text.split('\n');
  if (lines.length <= HEADER_LINES) {
    return { ok: false, errors: ['[F-SEAL] filing file is shorter than its header'], manifestDigest: null, brainDigest: null, bodySha: null };
  }
  const header = lines.slice(0, HEADER_LINES);
  if (header[0] !== FIRST_LINE) errors.push('[F-SEAL] filing file does not start with the MEAAT filing browser-build header');
  if (header[1] !== BRAIN_LINE) errors.push("[F-SEAL] filing file is not brain A's build (line 2 is not '" + BRAIN_LINE + "')");
  if (!header.every((l) => l.startsWith('//'))) errors.push('[F-SEAL] filing header is not 8 comment lines');
  const manifestDigest = headerHex(header, 'manifest digest');
  const brainDigest = headerHex(header, 'brain digest');
  const named = headerHex(header, 'body sha256');
  if (!manifestDigest) errors.push("[F-SEAL] filing header has no 'manifest digest:' line");
  if (!brainDigest) errors.push("[F-SEAL] filing header has no 'brain digest:' line");
  if (!named) errors.push("[F-SEAL] filing header has no 'body sha256:' line");
  const bodySha = await sha256Hex(lines.slice(HEADER_LINES).join('\n'));
  if (named && bodySha !== named) {
    errors.push('[F-SEAL] filing body sha256 ' + bodySha.slice(0, 12) + ' does not match header ' + named.slice(0, 12));
  }
  return { ok: errors.length === 0, errors, manifestDigest, brainDigest, bodySha };
}
