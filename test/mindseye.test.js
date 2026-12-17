// The MindsEye middle layer on the real engine: request → engine computes →
// MindsEye shapes the scene. Uses only the read-only view from replayBooks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadBundleFile } from '../src/source/bundle.js';
import { replayBooks } from '../src/engine/replay.js';
import { makeRequest, PAPER_TYPES } from '../src/mindseye/request.js';
import { computeScene } from '../src/mindseye/compute.js';

const engine = await import('../vendor/meaat-engine.browser.mjs');
const fixture = await loadBundleFile(new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url));
const rep = await replayBooks(engine, fixture.ledger);
const view = rep.view;
const codex = JSON.parse(await readFile(new URL('../fixtures/codex.json', import.meta.url), 'utf8'));
const period = { from: '2026-04-01', to: '2026-04-30' };

/** Builds a request that must be ok. */
function req(papers, select, focus) {
  const r = makeRequest({ papers, focus, period, select });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  return r.request;
}

/** Finds a section by id in a pane. */
const section = (p, id) => p.sections.find((s) => s.id === id);

test('the engine replay gives a read-only view', () => {
  assert.equal(rep.ok, true, JSON.stringify(rep.errors));
});

test('PAPER_TYPES are the codex papers except receipt', () => {
  assert.deepEqual([...PAPER_TYPES].sort(), Object.keys(codex.papers).filter((p) => p !== 'receipt').sort());
});

test('makeRequest: C-STATE holds 1 or 3 papers', () => {
  const two = makeRequest({ papers: ['balance_sheet', 'income_statement'], period });
  assert.equal(two.ok, false);
  assert.ok(two.errors[0].startsWith('[C-STATE]'));
  const four = makeRequest({ papers: [...PAPER_TYPES], period });
  assert.equal(four.ok, false);
  assert.ok(four.errors[0].startsWith('[C-STATE]'));

  const one = makeRequest({ papers: ['balance_sheet'], period });
  assert.equal(one.ok, true);
  assert.equal(one.request.focus, 'balance_sheet');
  assert.deepEqual(one.request.sub, []);
  assert.equal(one.request.period.asOf, '2026-04-30');
  assert.equal(one.request.select, null);
  assert.ok(Object.isFrozen(one.request));

  const three = makeRequest({ papers: ['balance_sheet', 'income_statement', 'cash_flow'], period, select: 6 });
  assert.equal(three.ok, true);
  assert.equal(three.request.focus, 'balance_sheet');
  assert.deepEqual(three.request.sub, ['income_statement', 'cash_flow']);

  assert.equal(makeRequest({ papers: ['balance_sheet', 'balance_sheet', 'cash_flow'], period }).ok, false);
  assert.equal(makeRequest({ papers: ['receipt'], period }).ok, false);
  assert.equal(makeRequest({ papers: ['nope'], period }).ok, false);
  assert.equal(makeRequest({ papers: ['balance_sheet'], focus: 'cash_flow', period }).ok, false);
  assert.equal(makeRequest({ papers: ['balance_sheet'], period: { from: '2026-04-30', to: '2026-04-01' } }).ok, false);
  assert.equal(makeRequest({ papers: ['balance_sheet'], period, select: 0 }).ok, false);
});

test('computeScene: balance sheet from the engine, Cash lit for entry 6', async () => {
  const r = await computeScene(view, req(['balance_sheet'], 6));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const { scene } = r;
  assert.equal(scene.main.type, 'balance_sheet');
  assert.equal(section(scene.main, 'assets').total, 939800);
  assert.equal(section(scene.main, 'liabilities').total, 32000);
  assert.equal(section(scene.main, 'equity').total, 907800);
  assert.equal(section(scene.main, 'assets').total, section(scene.main, 'liabilities').total + section(scene.main, 'equity').total);
  const cash = section(scene.main, 'assets').rows.find((row) => row.id === 'acct_1000');
  assert.equal(cash.amount, 647350);
  assert.ok(scene.overlay.balance_sheet.includes('acct_1000'));
  assert.ok(scene.main.lit.includes('acct_1000'));
  assert.deepEqual(scene.sub, []);
  assert.equal(scene.head.seq, 17);
  assert.ok(Object.isFrozen(scene) && Object.isFrozen(scene.main.sections));
});

test('computeScene: 3 papers, income statement in Main, overlay on all three', async () => {
  const r = await computeScene(view, req(['balance_sheet', 'income_statement', 'cash_flow'], 6, 'income_statement'));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const { scene } = r;
  assert.equal(scene.main.type, 'income_statement');
  assert.equal(scene.sub.length, 2);
  assert.deepEqual(scene.sub.map((p) => p.type), ['balance_sheet', 'cash_flow']);
  assert.deepEqual(Object.keys(scene.overlay).sort(), ['balance_sheet', 'cash_flow', 'income_statement']);
  const sales = scene.main.sections.flatMap((s) => s.rows).find((row) => row.label === 'Sales');
  assert.ok(scene.overlay.income_statement.includes(sales.id));
  for (const type of Object.keys(scene.overlay)) assert.ok(scene.overlay[type].length > 0, type);
});

test('computeScene: Ledger holds the receipt and the engine trace', async () => {
  const { scene } = await computeScene(view, req(['balance_sheet'], 6));
  assert.equal(scene.ledger.select, 6);
  assert.equal(scene.ledger.receipt.type, 'receipt');
  assert.deepEqual(scene.ledger.trace.lanes, ['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses']);
  assert.equal(scene.ledger.trace.nodes.length, 24);
  assert.equal(scene.ledger.trace.links.length, 24);
  assert.deepEqual(scene.ledger.trace.entries, [1, 3, 6, 7, 9, 10, 11, 13, 14, 15, 16, 17]);
  const order = scene.ledger.trace.nodes.map((n) => [n.seq, n.lineIndex]);
  const sorted = [...order].sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  assert.deepEqual(order, sorted);
});

test('computeScene: no selection means no receipt, no trace, nothing lit', async () => {
  const { scene } = await computeScene(view, req(['trial_balance'], null));
  assert.equal(scene.ledger.receipt, null);
  assert.equal(scene.ledger.trace, null);
  assert.deepEqual(scene.overlay.trial_balance, []);
});

test('read-only: the view has no writes and computeScene does not need them', async () => {
  assert.equal('entries' in view, false);
  assert.equal(Object.isFrozen(view), true);
  const r = await computeScene(view, req(['balance_sheet'], 6));
  assert.equal(r.ok, true);
});

test('an engine error is caught, never thrown', async () => {
  const fake = { cards: { get: async () => { throw Object.assign(new Error('engine down'), { code: 'DOWN' }); } } };
  const r = await computeScene(fake, req(['balance_sheet'], 6));
  assert.equal(r.ok, false);
  assert.ok(r.errors[0].includes('DOWN'));
  assert.equal((await computeScene(null, req(['balance_sheet'], 6))).ok, false);
  assert.equal((await computeScene(view, null)).ok, false);
});

test('src/mindseye never imports vendor/ and never writes', async () => {
  for (const f of ['request.js', 'compute.js']) {
    const text = await readFile(new URL('../src/mindseye/' + f, import.meta.url), 'utf8');
    assert.ok(!/^\s*import\s/m.test(text), f);
    assert.ok(!/import\(/.test(text), f);
    assert.ok(!/\.(post|reverse|csv)\(/.test(text), f);
  }
});
