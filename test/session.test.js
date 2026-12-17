// A Workspace session inside the real in-browser engine (vendor/): the demo
// shop and verified books, import, papers, trace and an export round-trip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openSession } from '../src/engine/session.js';
import { replayBooks } from '../src/engine/replay.js';
import { loadBundleFile, verifyBundle, sha256Hex } from '../src/source/bundle.js';
import { BUSINESS, SEED } from '../samples/demo-seed.js';

const engine = await import('../vendor/meaat-engine.browser.mjs');
const csv = await readFile(new URL('../samples/maun-tuck-shop-april-2026.csv', import.meta.url), 'utf8');
const bundleUrl = new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url);
const HEAD_HASH = '45080542b2ab6f376aba3a3e1c81006df2ba8ad0556db03397ac41fdd5a1ea53';

// The exact body ImportView.jsx sends (the SDK adds mode).
const importBody = { csv, dateFormat: 'DD/MM/YYYY', counterAccount: BUSINESS.counterAccount };

/** Opens a fresh demo session that must be ok. */
async function demo() {
  const s = await openSession(engine, { start: { kind: 'demo' }, seed: SEED });
  assert.equal(s.ok, true, JSON.stringify(s.errors));
  return s;
}

test('demo start: the engine demo chart and the seed entries', async () => {
  const s = await demo();
  assert.equal(s.origin, 'demo');
  const { accounts } = await s.view.accounts.list();
  assert.deepEqual(accounts.map((a) => a.code), engine.DEMO_CHART.map((a) => a.code));
  assert.deepEqual(accounts.map((a) => a.name), engine.DEMO_CHART.map((a) => a.name));
  assert.equal(s.head.seq, SEED.length);
  assert.equal((await s.view.head()).seq, SEED.length);
});

test('import: preview posts nothing, commit posts every accepted row', async () => {
  const s = await demo();
  const pv = await s.sdk.import.preview(importBody);
  assert.equal(pv.drafts.length, 7);
  assert.deepEqual(pv.problems, []);
  assert.equal(pv.alreadyImported, false);
  assert.equal((await s.view.head()).seq, SEED.length);

  const cm = await s.sdk.import.csv(importBody);
  assert.equal(cm.rejected.length, 0);
  assert.equal(cm.posted.length, pv.drafts.length);
  assert.equal(cm.head.seq, SEED.length + cm.posted.length);
  assert.equal((await s.view.head()).seq, SEED.length + cm.posted.length);
  assert.equal((await s.sdk.import.preview(importBody)).alreadyImported, true);
});

test('papers after import: trial balance and balance sheet check out', async () => {
  const s = await demo();
  await s.sdk.import.csv(importBody);
  const r = await s.view.cards.get(['trial_balance', 'balance_sheet'], { asOf: '2026-04-30' });
  assert.deepEqual(r.cards.map((c) => c.type), ['trial_balance', 'balance_sheet']);
  for (const c of r.cards) assert.equal(c.card.ok, true, c.type);
  const tb = r.cards[0].card;
  const total = tb.sections[tb.sections.length - 1].total;
  assert.equal(total.debit, total.credit);
});

test('trace: the TS-014 invoice joined to its payment', async () => {
  const s = await demo();
  const t = await s.view.trails.trace({ seq: 4 });
  const hit = t.traces.find((x) => x.entries.includes(4) && x.entries.includes(5));
  assert.ok(hit, JSON.stringify(t.traces.map((x) => x.entries)));
  assert.equal(hit.status, 'balanced');
  assert.ok(hit.links.some((l) => l.basis === 'same_ref'));
});

test('export round-trip: verifyBundle and the full hash check in a fresh engine', async () => {
  const s = await demo();
  await s.sdk.import.csv(importBody);
  const bundle = await s.view.export({ format: 'bundle' });
  const v = await verifyBundle(bundle);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  const rep = await replayBooks(engine, v.ledger);
  assert.equal(rep.ok, true, JSON.stringify(rep.errors));
  assert.deepEqual(rep.head, (await s.view.head()));
  assert.equal(rep.head.hash, bundle.manifest.head.hash);
});

test('books start: the fixture opens with the full hash check; a re-sealed forgery does not', async () => {
  const fixture = await loadBundleFile(bundleUrl);
  const s = await openSession(engine, { start: { kind: 'books', ledger: fixture.ledger } });
  assert.equal(s.ok, true, JSON.stringify(s.errors));
  assert.equal(s.origin, 'books');
  assert.equal(s.head.hash, HEAD_HASH);
  assert.equal((await s.view.head()).hash, HEAD_HASH);

  // The forged bundle from test/engine.test.js.
  const bundle = JSON.parse(await readFile(bundleUrl, 'utf8'));
  const text = bundle.files['ledger.json'].replaceAll('124550', '124560');
  bundle.files['ledger.json'] = text;
  bundle.manifest.files['ledger.json'].sha256 = await sha256Hex(text);
  bundle.manifest.files['ledger.json'].bytes = new TextEncoder().encode(text).length;
  const linkCheck = await verifyBundle(bundle);
  assert.equal(linkCheck.ok, true);
  const forged = await openSession(engine, { start: { kind: 'books', ledger: linkCheck.ledger } });
  assert.equal(forged.ok, false);
  assert.ok(forged.errors[0].startsWith('[R-CHAIN] full hash check failed'), forged.errors[0]);
  assert.equal(forged.sdk, null);
  assert.equal(forged.view, null);
});

test('the read-only view has no writes; openSession never throws', async () => {
  const s = await demo();
  assert.equal('entries' in s.view, false);
  assert.equal('csv' in s.view.import, false);
  assert.ok(Object.isFrozen(s.view));
  assert.equal((await openSession(null, { start: { kind: 'demo' } })).ok, false);
  assert.equal((await openSession(engine, { start: { kind: 'nope' } })).ok, false);
  assert.equal((await openSession(engine, { start: { kind: 'books', ledger: null } })).ok, false);
  assert.equal((await openSession(engine, {})).ok, false);
});

test('src/engine/session.js imports neither vendor/ nor samples/', async () => {
  const text = await readFile(new URL('../src/engine/session.js', import.meta.url), 'utf8');
  const imports = text.split('\n').filter((l) => /^\s*import\s/.test(l) || /import\(/.test(l));
  assert.ok(imports.every((l) => !l.includes('vendor') && !l.includes('samples')), imports.join('\n'));
});
