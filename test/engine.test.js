// The real MEAAT engine (vendor/meaat-engine.browser.mjs) in the socket:
// the vendor file checks out, the SDK fits the port, the fixture books are
// rebuilt in the engine with the same head hash, the screen reads them back
// through a read-only view, and a re-sealed forgery that fools the link check
// is caught by the full hash check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkPort } from '../src/engine/port.js';
import { replayBooks } from '../src/engine/replay.js';
import { checkVendorText } from '../src/engine/vendor-check.js';
import { openBooks } from '../src/source/index.js';
import { loadBundleFile, verifyBundle, sha256Hex } from '../src/source/bundle.js';
import { toMovements } from '../src/model/movements.js';

const engine = await import('../vendor/meaat-engine.browser.mjs');
const vendorUrl = new URL('../vendor/meaat-engine.browser.mjs', import.meta.url);
const bundleUrl = new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url);
const fixture = await loadBundleFile(bundleUrl);
const { ledger } = fixture;
const accounts = ledger.accounts;
const HEAD_HASH = '45080542b2ab6f376aba3a3e1c81006df2ba8ad0556db03397ac41fdd5a1ea53';

test('the vendor file checks out against its own header', async () => {
  const r = await checkVendorText(await readFile(vendorUrl, 'utf8'));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.format, 'meaat-browser-engine');
  assert.ok(r.bodySha.startsWith('d19331a0'));
});

test('checkVendorText refuses an edited vendor file', async () => {
  const text = await readFile(vendorUrl, 'utf8');
  const r = await checkVendorText(text.replace('const DEFAULT_CURRENCY', 'let DEFAULT_CURRENCY'));
  assert.equal(r.ok, false);
  assert.ok(r.errors.every((e) => e.startsWith('[C-UNKNOWN]')));
});

test('the real SDK fits the socket', () => {
  const r = checkPort(engine.openEngine({ accounts }).sdk);
  assert.equal(r.ok, true, JSON.stringify(r.missing));
});

test('replayBooks rebuilds the fixture with the same head hash', async () => {
  assert.equal(fixture.ok, true);
  const r = await replayBooks(engine, ledger);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.head.seq, 17);
  assert.equal(r.head.hash, HEAD_HASH);
});

test('the screen reads the books back from the engine through the view', async () => {
  const r = await replayBooks(engine, ledger);
  const live = await openBooks({ kind: 'engine', sdk: r.view });
  assert.equal(live.ok, true, JSON.stringify(live.errors));
  assert.equal(live.origin, 'engine');
  assert.equal(live.ledger.entries.length, 17);
  assert.equal(toMovements(live.ledger).length, 34);
});

test('C-MIRROR: the view handed out cannot write', async () => {
  const r = await replayBooks(engine, ledger);
  assert.equal('entries' in r.view, false);
  assert.equal('csv' in r.view.import, false);
  assert.ok(Object.isFrozen(r.view));
});

test('a re-sealed forgery fools the link check but not the engine', async () => {
  const bundle = JSON.parse(await readFile(bundleUrl, 'utf8'));
  const text = bundle.files['ledger.json'].replaceAll('124550', '124560');
  assert.notEqual(text, bundle.files['ledger.json']);
  bundle.files['ledger.json'] = text;
  bundle.manifest.files['ledger.json'].sha256 = await sha256Hex(text);
  bundle.manifest.files['ledger.json'].bytes = new TextEncoder().encode(text).length;

  const linkCheck = await verifyBundle(bundle);
  assert.equal(linkCheck.ok, true, JSON.stringify(linkCheck.errors));

  const r = await replayBooks(engine, linkCheck.ledger);
  assert.equal(r.ok, false);
  assert.ok(r.errors[0].startsWith('[R-CHAIN] full hash check failed'), r.errors[0]);
  assert.equal(r.view, null);
});

test('engine rules hold in the browser build: unbalanced entry is a 400', async () => {
  const { sdk } = engine.openEngine({ accounts });
  await assert.rejects(
    sdk.entries.post({ date: '2026-04-01', memo: 'bad', lines: [{ account: '1000', debit: 5 }, { account: '3000', credit: 4 }] }),
    (e) => e instanceof engine.MeaatError && e.status === 400,
  );
});

test('replayBooks never throws and reports a refused entry', async () => {
  const bad = { ...ledger, entries: [{ ...ledger.entries[0], lines: [{ account: '9999', debit: 1, credit: 0 }, { account: '1000', debit: 0, credit: 1 }] }] };
  const r = await replayBooks(engine, bad);
  assert.equal(r.ok, false);
  assert.ok(r.errors[0].startsWith('[R-CHAIN] engine refused entry 1:'), r.errors[0]);
  const none = await replayBooks(null, ledger);
  assert.equal(none.ok, false);
});
