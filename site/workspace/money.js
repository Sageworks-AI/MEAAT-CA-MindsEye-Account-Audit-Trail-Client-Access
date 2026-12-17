// Typed money → integer thebe, by string handling only (port of the engine
// screen's money.js toMinor). Showing money uses formatMoney from ../chart.js.
// Accepts 250, 250.5, 250.50, 1,250.50 and an optional leading P.

/** Parses typed pula text into integer minor units, or null if it is not an amount. */
export function toMinor(text, exponent = 2) {
  const t = String(text ?? '').trim().replace(/^P\s*/i, '');
  const frac = exponent > 0 ? `(?:\\.(\\d{1,${exponent}}))?` : '';
  const m = new RegExp(`^(\\d{1,3}(?:,\\d{3})+|\\d+)${frac}$`).exec(t);
  if (!m) return null;
  const digits = (m[1].replace(/,/g, '') + (m[2] || '').padEnd(exponent, '0')).replace(/^0+(?=\d)/, '');
  const v = Number(digits);
  return Number.isSafeInteger(v) ? v : null;
}
