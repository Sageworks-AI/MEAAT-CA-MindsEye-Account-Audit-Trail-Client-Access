// The Workspace's pure modules, without a browser: the trace layout (same
// expectations as the engine screen's own test), the transaction types and
// typed money.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openSession } from '../src/engine/session.js';
import { loadBundleFile } from '../src/source/bundle.js';
import { SEED } from '../samples/demo-seed.js';
import { layoutTrace, bothSidesShown, LANES, TRACE_COLOURS, LINK_STYLES, GEOM, traceLetter } from '../site/workspace/traceLayout.js';
import { TRANSACTION_TYPES, availableTypes, draftFor } from '../site/workspace/transactionTypes.js';
import { toMinor } from '../site/workspace/money.js';

const engine = await import('../vendor/meaat-engine.browser.mjs');
const session = await openSession(engine, { start: { kind: 'demo' }, seed: SEED });
const traced = await session.view.trails.trace({ seq: 4 });
const trace = traced.traces.find((t) => t.entries.includes(4) && t.entries.includes(5));

test('traceLayout: both sides of one entry on the same row, in different lanes', () => {
  assert.ok(bothSidesShown(trace));
  const L = layoutTrace(trace);
  // The invoice (#4): Receivables and Sales, different lanes, same row.
  const [a, b] = trace.nodes.filter((n) => n.seq === 4).map((n) => L.pos.get(n.id));
  assert.equal(a.y, b.y, 'debit and credit of one entry sit on the same row');
  assert.notEqual(a.lane, b.lane);
  // The payment (#5): Cash and Receivables, both Assets: stacked, and the row grows.
  const [c, d] = trace.nodes.filter((n) => n.seq === 5).map((n) => L.pos.get(n.id));
  assert.equal(c.lane, d.lane);
  assert.equal(Math.abs(c.y - d.y), GEOM.nodeH + 4);
  assert.ok(L.links.some((l) => l.basis === 'same_entry' && l.dash === ''));
  assert.ok(L.links.some((l) => l.basis === 'same_ref' && l.dash === LINK_STYLES.same_ref.dash));
  assert.equal(L.rows.length, 2);
  assert.deepEqual(L.rows.map((r) => r.seq), [4, 5]);
  assert.deepEqual(L.rows.map((r) => r.extra), [0, 1]);
  assert.equal(L.width, GEOM.left * 2 + LANES.length * GEOM.laneW);
  assert.equal(L.height, GEOM.top + 2 * GEOM.rowH + (GEOM.nodeH + 4) + GEOM.gapY);
  // Receivables (Assets lane 0) and Sales (Income lane 3) for the invoice.
  const inv = trace.nodes.filter((n) => n.seq === 4).map((n) => L.pos.get(n.id).lane).sort();
  assert.deepEqual(inv, [0, 3]);
});

test('traceLayout: lanes, colours and labels', () => {
  assert.deepEqual(LANES, ['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses']);
  assert.equal(new Set(TRACE_COLOURS).size, 7);
  assert.ok(Object.values(LINK_STYLES).every((s) => s.label));
  assert.equal(bothSidesShown({ nodes: [{ seq: 1, side: 'debit' }] }), false);
  assert.equal(traceLetter(0), 'A');
  assert.equal(traceLetter(2), 'C');
});

test('availableTypes: the demo chart hides none; the tuck-shop chart hides those needing 1100 or 2100', async () => {
  assert.equal(availableTypes(engine.DEMO_CHART).length, TRANSACTION_TYPES.length);
  const fixture = await loadBundleFile(new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url));
  const shown = availableTypes(fixture.ledger.accounts).map((t) => t.id);
  const hidden = TRANSACTION_TYPES.filter((t) => !shown.includes(t.id));
  assert.ok(hidden.length > 0);
  for (const t of hidden) assert.ok(['1100', '2100'].includes(t.debit) || ['1100', '2100'].includes(t.credit), t.id);
  for (const id of ['credit-sale', 'customer-paid', 'loan-in', 'repaid-loan']) assert.ok(!shown.includes(id), id);
  assert.ok(shown.includes('cash-sale'));
});

test('draftFor: two balanced lines; rejects 0, negatives and non-integers', () => {
  const sale = TRANSACTION_TYPES.find((t) => t.id === 'cash-sale');
  const d = draftFor(sale, { date: '2026-04-30', amountMinor: 25000, memo: '  ' });
  assert.deepEqual(d, { date: '2026-04-30', memo: 'Sold something for cash', lines: [{ account: '1000', debit: 25000 }, { account: '4000', credit: 25000 }] });
  assert.throws(() => draftFor(sale, { date: '2026-04-30', amountMinor: 0 }));
  assert.throws(() => draftFor(sale, { date: '2026-04-30', amountMinor: -5 }));
  assert.throws(() => draftFor(sale, { date: '2026-04-30', amountMinor: 12.5 }));
  assert.throws(() => draftFor(null, { date: '2026-04-30', amountMinor: 100 }));
});

test('toMinor: typed pula to integer thebe without floats', () => {
  assert.equal(toMinor('250'), 25000);
  assert.equal(toMinor('250.5'), 25050);
  assert.equal(toMinor('1,250.50'), 125050);
  assert.equal(toMinor('P640.00'), 64000);
  assert.equal(toMinor('0.07'), 7);
  assert.equal(toMinor('1.234'), null);
  assert.equal(toMinor('12,34'), null);
  assert.equal(toMinor('abc'), null);
  assert.equal(toMinor(''), null);
});

test('pure Workspace modules do not touch the DOM', async () => {
  for (const f of ['traceLayout.js', 'transactionTypes.js', 'money.js', 'html.js']) {
    const text = await readFile(new URL('../site/workspace/' + f, import.meta.url), 'utf8');
    assert.ok(!text.includes('document.'), f);
    assert.ok(!text.includes('window.'), f);
  }
});
