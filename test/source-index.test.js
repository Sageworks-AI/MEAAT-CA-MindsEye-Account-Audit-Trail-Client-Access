import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PORT_OPERATIONS, READ_ONLY_OPERATIONS, checkPort, readOnlyView } from '../src/engine/port.js';
import { openBooks } from '../src/source/index.js';

const bundleUrl = new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url);
const bundleText = await readFile(bundleUrl, 'utf8');

const writeCalls = { count: 0 };

/** Builds a fake SDK; overrides replace export/head. Writes count and throw. */
function fakeSdk({ exportFn, headFn } = {}) {
  const write = () => {
    writeCalls.count += 1;
    throw new Error('write called');
  };
  return {
    health: async () => ({ ok: true }),
    head: headFn || (async () => ({ ...JSON.parse(bundleText).manifest.head })),
    accounts: { list: async () => ({ accounts: JSON.parse(JSON.parse(bundleText).files['ledger.json']).accounts }) },
    entries: { post: write, reverse: write },
    cards: { get: async () => ({ cards: [] }) },
    trails: { trace: async () => ({ trail: [] }) },
    import: { preview: async () => ({ rows: [] }), csv: write },
    export: exportFn || (async () => JSON.parse(bundleText)),
  };
}

test('PORT_OPERATIONS and READ_ONLY_OPERATIONS are frozen and consistent', () => {
  assert.ok(Object.isFrozen(PORT_OPERATIONS));
  assert.ok(Object.isFrozen(READ_ONLY_OPERATIONS));
  for (const name of READ_ONLY_OPERATIONS) assert.ok(PORT_OPERATIONS.includes(name), name);
  assert.equal(PORT_OPERATIONS.length, 10);
});

test('checkPort accepts a full SDK and names a missing export', () => {
  assert.equal(checkPort(fakeSdk()).ok, true);
  const copy = fakeSdk();
  delete copy.export;
  const r = checkPort(copy);
  assert.equal(r.ok, false);
  assert.ok(r.missing.includes('export'));
});

test('readOnlyView exposes reads only, frozen', async () => {
  const view = readOnlyView(fakeSdk());
  assert.equal(typeof view.export, 'function');
  assert.equal(typeof view.head, 'function');
  assert.equal(typeof view.cards.get, 'function');
  assert.equal(typeof view.accounts.list, 'function');
  assert.equal(typeof view.trails.trace, 'function');
  assert.equal(typeof view.import.preview, 'function');
  assert.equal('entries' in view, false);
  assert.equal('csv' in view.import, false);
  assert.ok(Object.isFrozen(view));
  assert.equal((await view.head()).seq, 17);
});

test('openBooks from engine verifies the exported bundle', async () => {
  const r = await openBooks({ kind: 'engine', sdk: fakeSdk() });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.origin, 'engine');
  assert.equal(r.head.seq, 17);
  assert.equal(r.ledger.entries.length, 17);
});

test('openBooks refuses an engine whose head differs from the bundle', async () => {
  const head = JSON.parse(bundleText).manifest.head;
  const sdk = fakeSdk({ headFn: async () => ({ ...head, seq: 16 }) });
  const r = await openBooks({ kind: 'engine', sdk });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.startsWith('[R-CHAIN]')));
});

test('openBooks catches an engine sending tampered books', async () => {
  const sdk = fakeSdk({
    exportFn: async () => {
      const bundle = JSON.parse(bundleText);
      const ledger = JSON.parse(bundle.files['ledger.json']);
      ledger.entries[0].lines[0].debit += 1;
      bundle.files['ledger.json'] = JSON.stringify(ledger);
      return bundle;
    },
  });
  const r = await openBooks({ kind: 'engine', sdk });
  assert.equal(r.ok, false);
});

test('openBooks turns an engine error into a result, never a throw', async () => {
  const sdk = fakeSdk({
    exportFn: async () => { throw Object.assign(new Error('down'), { code: 'NETWORK' }); },
  });
  const r = await openBooks({ kind: 'engine', sdk });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('NETWORK')));
});

test('openBooks from engine accepts a read-only view of the SDK', async () => {
  const r = await openBooks({ kind: 'engine', sdk: readOnlyView(fakeSdk()) });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.origin, 'engine');
});

test('openBooks refuses an engine missing operations', async () => {
  const sdk = fakeSdk();
  delete sdk.export;
  const r = await openBooks({ kind: 'engine', sdk });
  assert.equal(r.ok, false);
  assert.ok(r.errors[0].startsWith('[C-UNKNOWN] engine is missing: export'));
});

test('openBooks from file text', async () => {
  const r = await openBooks({ kind: 'file', text: bundleText });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.origin, 'file');
  assert.equal(r.head.seq, 17);
});

test('openBooks from a fixture URL', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => ({ text: async () => bundleText });
  try {
    const r = await openBooks({ kind: 'fixture', url: 'fixture.json' });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.equal(r.origin, 'fixture');
  } finally {
    globalThis.fetch = original;
  }
});

test('openBooks refuses an unknown kind', async () => {
  const r = await openBooks({ kind: 'nope' });
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors, ['[C-UNKNOWN] unknown source kind']);
});

test('C-MIRROR: no write operation was ever called', () => {
  assert.equal(writeCalls.count, 0);
});
