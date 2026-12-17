import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { verifyBundle, loadBundleFile, sha256Hex } from '../src/source/bundle.js';
import { loadCodex, ruleById, allRuleIds, papersForAccountType } from '../src/codex.js';

const bundleUrl = new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url);
const codexUrl = new URL('../fixtures/codex.json', import.meta.url);
const encoder = new TextEncoder();

test('loads the fixture bundle', async () => {
  const result = await loadBundleFile(bundleUrl);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.ledger.entries.length, 17);
  assert.equal(result.head.seq, 17);
});

test('tampered amount breaks the file sha256', async () => {
  const bundle = JSON.parse(await readFile(bundleUrl, 'utf8'));
  const ledger = JSON.parse(bundle.files['ledger.json']);
  ledger.entries[0].lines[0].debit += 1;
  bundle.files['ledger.json'] = JSON.stringify(ledger);

  const result = await verifyBundle(bundle);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('sha256')));
});

test('broken chain is reported with R-CHAIN', async () => {
  const bundle = JSON.parse(await readFile(bundleUrl, 'utf8'));
  const ledger = JSON.parse(bundle.files['ledger.json']);
  ledger.entries[4].prevHash = 'f'.repeat(64);

  const text = JSON.stringify(ledger);
  bundle.files['ledger.json'] = text;
  bundle.manifest.files['ledger.json'].sha256 = await sha256Hex(text);
  bundle.manifest.files['ledger.json'].bytes = encoder.encode(text).length;

  const result = await verifyBundle(bundle);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.startsWith('[R-CHAIN]')));
  assert.ok(result.errors.some((e) => e.includes('entry 5 prevHash')));
});

test('codex loads and rules resolve', async () => {
  const codex = JSON.parse(await readFile(codexUrl, 'utf8'));
  const loaded = loadCodex(codex);

  assert.equal(loaded.ok, true);
  assert.equal(ruleById(loaded.codex, 'R-BAL').kind, 'engine');
  assert.equal(ruleById(loaded.codex, 'C-TWIN').kind, 'client');
  assert.ok(allRuleIds(loaded.codex).includes('C-MIRROR'));
  assert.equal(ruleById(loaded.codex, 'NO-SUCH'), null);
});

test('papers per account type', () => {
  assert.ok(papersForAccountType('asset', true).includes('cash_flow'));
  assert.ok(papersForAccountType('revenue').includes('income_statement'));
  assert.deepEqual(papersForAccountType('weird'), ['unknown']);
});
