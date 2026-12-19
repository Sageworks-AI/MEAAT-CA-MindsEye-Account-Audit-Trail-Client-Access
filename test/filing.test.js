// Close the loop: the engine computes, the filing layer (MEAAT-FL, vendored
// as vendor/meaat-filing.browser.mjs) arranges, the client draws. The vendored
// file passes its seal (F-SEAL), the client's codex and the filing layer's
// RULES agree word for word (F-LAW), and filing a real engine scene never
// changes an amount (F-PASS).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadBundleFile } from '../src/source/bundle.js';
import { replayBooks } from '../src/engine/replay.js';
import { checkFilingText } from '../src/filing/check.js';
import { compareLaw, lawText } from '../src/filing/law.js';
import { fileScene } from '../src/filing/file-scene.js';
import { loadFiling } from '../src/filing/load.js';
import { papersScene, filedByHtml } from '../site/windows/papers.js';
import { paperHtml, receiptHtml } from '../site/papers.js';

const FINGERPRINTS = {
  manifestDigest: '888d48b9e2311eb6bf368818d51e511113c2f2bc3fc00f3885409abce2624c2b',
  brainDigest: '1a4ab6ec4ae8013cfadc6e564de55e2ee576c92a402d703deebd5c3fa1b06395',
  bodySha: '22f93dd5c5bb74e786769b92aa4c3df81fbcc540f4c1e413e012485458693760',
};
const filingUrl = new URL('../vendor/meaat-filing.browser.mjs', import.meta.url);
const filingText = await readFile(filingUrl, 'utf8');
const mod = await import(filingUrl.href);
const codex = JSON.parse(await readFile(new URL('../fixtures/codex.json', import.meta.url), 'utf8'));
const engine = await import('../vendor/meaat-engine.browser.mjs');
const { ledger } = await loadBundleFile(fileURLToPath(new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url)));
const APRIL = { from: '2026-04-01', to: '2026-04-30' };
const THREE = 'balance_sheet,income_statement,cash_flow';

const books = await replayBooks(engine, ledger);
const cited = new Set();
/** Files a scene and remembers every cited law. */
async function file(scene, scale) {
  const r = await fileScene(scene, mod.openFiling(), scale);
  for (const p of r.filed.plans) for (const id of p.cites) cited.add(id);
  return r;
}
const sceneOf = async (seq = 6) => {
  const res = await papersScene(books.view, THREE, APRIL, seq);
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  return res.scene;
};
const totals = (pane) => pane.sections.map((s) => [s.id, s.total]);

test('F-SEAL: the vendored filing file matches its fingerprints', async () => {
  const r = await checkFilingText(filingText);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual({ manifestDigest: r.manifestDigest, brainDigest: r.brainDigest, bodySha: r.bodySha }, FINGERPRINTS);
  const lines = filingText.split('\n');
  assert.equal(lines[0], '// MEAAT filing layer — browser build (format meaat-filing-browser v1)');
  assert.equal(lines[1], '// brain: a (+ shared)');

  const i = filingText.indexOf('export function openFiling');
  const edited = filingText.slice(0, i) + 'X' + filingText.slice(i + 1);
  const bad = await checkFilingText(edited);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors[0].startsWith('[F-SEAL]'), bad.errors[0]);
});

test('F-LAW: the client codex and the filing RULES agree word for word', () => {
  assert.deepEqual(compareLaw(codex, mod.RULES), { ok: true, errors: [] });
  const ids = mod.RULES.rules.map((r) => r.id);
  assert.equal(ids.length, 23);
  assert.deepEqual(['R-', 'C-', 'F-'].map((p) => ids.filter((x) => x.startsWith(p)).length), [11, 5, 7]);

  const reworded = structuredClone(codex);
  reworded.entryRules.find((r) => r.id === 'R-BAL').rule = 'debits must equal credits';
  const bad = compareLaw(reworded, mod.RULES);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors[0].startsWith('[F-LAW]'), bad.errors[0]);

  assert.equal(lawText(codex, mod.RULES, 'F-PASS'), 'amounts, totals and refs pass from the engine card untouched; the filing layer never computes money');
  assert.equal(lawText(codex, mod.RULES, 'R-BAL'), 'debits equal credits');
  assert.equal(lawText(codex, mod.RULES, 'X-NOPE'), null);
});

test('the real engine scene is filed: three papers and the receipt, nothing missing or extra', async () => {
  const { scene, filed } = await file(await sceneOf(), 'month');
  assert.equal(filed.ok, true);
  assert.equal(filed.manifestDigest, FINGERPRINTS.manifestDigest);
  assert.equal(filed.brainDigest, FINGERPRINTS.brainDigest);
  assert.deepEqual(filed.plans.map((p) => p.paper), ['balance_sheet', 'income_statement', 'cash_flow', 'receipt']);
  for (const pane of [scene.main, ...scene.sub, scene.ledger.receipt]) {
    assert.ok(pane.cites.includes('F-ORDER') && pane.cites.includes('F-PASS'), pane.type);
    assert.deepEqual([pane.missing, pane.extra], [[], []], pane.type);
    assert.match(pane.digest, /^[0-9a-f]{64}$/);
    assert.ok(pane.layoutId.startsWith('client-a.'), pane.layoutId);
  }
  const receipt = scene.ledger.receipt;
  assert.ok(receipt.cites.includes('F-CARD'));
  assert.equal(receipt.sections[0].label, 'Entry 6 — 2026-04-06');
  assert.deepEqual(receipt.sections[0].rows.map((r) => r.id), ['line_0', 'line_1']);
  assert.equal(receipt.sections[0].rows.some((r) => r.unlisted), false);
  assert.ok(receiptHtml(receipt).includes('data-row="line_0"'));
  assert.deepEqual(scene.overlay, (await sceneOf()).overlay);
  assert.deepEqual(scene.main.lit, (await sceneOf()).main.lit);
});

test('F-PASS: balance sheet totals and the Cash row are identical before and after filing', async () => {
  const before = await sceneOf();
  const { scene } = await file(before, 'month');
  assert.deepEqual(totals(before.main), [['assets', 939800], ['liabilities', 32000], ['equity', 907800]]);
  assert.deepEqual(totals(scene.main), [['assets', 939800], ['liabilities', 32000], ['equity', 907800]]);
  const cash = (pane) => pane.sections[0].rows.find((r) => r.id === 'acct_1000').amount;
  assert.equal(cash(before.main), 647350);
  assert.equal(cash(scene.main), 647350);
  for (const [i, p] of before.sub.entries()) assert.deepEqual(totals(scene.sub[i]), totals(p), p.type);
});

test('year scale: balance sheet and income statement re-laid; cash flow kept in engine order with the note', async () => {
  const before = await sceneOf();
  const { scene, filed } = await file(before, 'year');
  assert.equal(scene.main.scale, 'year');
  assert.equal(scene.sub[0].scale, 'year');
  const cf = scene.sub[1];
  assert.equal(cf.type, 'cash_flow');
  assert.deepEqual(cf.cites, ['C-UNKNOWN']);
  assert.equal(cf.note, 'no filing layout for cash_flow at year; shown in engine order');
  assert.deepEqual(cf.sections, before.sub[1].sections);
  assert.equal(filed.ok, false);
  assert.ok(paperHtml(cf).includes('data-paper="cash_flow"'));
  assert.ok(filedByHtml(cf, codex, mod.RULES).includes('shown in engine order'));
  assert.equal(scene.ledger.receipt.scale, 'month');
});

test('unlisted: a new engine row is drawn, marked unlisted, and cited', async () => {
  const before = structuredClone(await sceneOf());
  before.main.sections.find((s) => s.id === 'assets').rows.push({ id: 'acct_9999', label: 'New account', amount: 100 });
  const { scene } = await file(before, 'month');
  const html = paperHtml(scene.main, { lit: scene.overlay.balance_sheet });
  assert.ok(html.includes('acct_9999'));
  assert.ok(html.includes('class="unlisted"'));
  assert.ok(html.includes('tag-unlisted'));
  assert.ok(scene.main.cites.includes('F-UNLISTED') && scene.main.cites.includes('C-UNKNOWN'));
  const line = filedByHtml(scene.main, codex, mod.RULES);
  assert.ok(line.startsWith('<p class="filed-by">Filed by MEAAT-FL · laws: '));
  assert.ok(line.includes('title="a row or section the layout does not list is shown marked unlisted, never dropped"'));
});

test('the loader falls back on a missing file, a broken seal or a broken law', async () => {
  const ok = await loadFiling({ readText: async () => filingText, importModule: async () => mod, codex });
  assert.equal(ok.ok, true);
  assert.equal(ok.brainDigest, FINGERPRINTS.brainDigest);
  const gone = await loadFiling({ readText: async () => { throw new Error('HTTP 404'); }, importModule: async () => mod, codex });
  assert.ok(gone.errors[0].startsWith('[F-SEAL]'));
  const sealed = await loadFiling({ readText: async () => filingText + ' ', importModule: async () => mod, codex });
  assert.ok(sealed.errors[0].startsWith('[F-SEAL]'));
  const law = await loadFiling({ readText: async () => filingText, importModule: async () => mod, codex: null });
  assert.ok(law.errors[0].startsWith('[F-LAW]'));
});

test('every cited law resolves with lawText', () => {
  assert.ok(cited.size >= 5);
  for (const id of cited) assert.ok(lawText(codex, mod.RULES, id), id);
});
