// Loads the filing layer once it has passed both checks: the seal of the
// vendored file (F-SEAL) and the shared rule book (F-LAW). The caller passes
// how to read the file's text and how to load it as a module, so this stays
// pure and testable in Node; in the browser that is fetch and import().

import { checkFilingText } from './check.js';
import { compareLaw } from './law.js';

/**
 * Returns { ok, errors, filing, rules, manifestDigest, brainDigest }.
 * readText() → Promise<string>; importModule(checkedText) → Promise<module> (load exactly the text that was checked).
 */
export async function loadFiling({ readText, importModule, codex }) {
  const fail = (errors) => ({ ok: false, errors, filing: null, rules: null, manifestDigest: null, brainDigest: null });
  let text;
  try {
    text = await readText();
  } catch (e) {
    return fail(['[F-SEAL] filing file could not be read: ' + (e && e.message ? e.message : String(e))]);
  }
  const seal = await checkFilingText(text);
  if (!seal.ok) return fail(seal.errors);
  let mod;
  try {
    mod = await importModule(text);
  } catch (e) {
    return fail(['[F-SEAL] filing file could not be loaded: ' + (e && e.message ? e.message : String(e))]);
  }
  if (!mod || typeof mod.openFiling !== 'function' || !mod.MANIFEST) return fail(['[F-SEAL] filing file has no openFiling or MANIFEST']);
  if (mod.MANIFEST.digest !== seal.manifestDigest) return fail(['[F-SEAL] the loaded filing module is not the checked file (manifest digest differs)']);
  const law = compareLaw(codex, mod.RULES);
  if (!law.ok) return fail(law.errors);
  return {
    ok: true,
    errors: [],
    filing: mod.openFiling(),
    rules: mod.RULES,
    manifestDigest: seal.manifestDigest,
    brainDigest: seal.brainDigest,
  };
}
