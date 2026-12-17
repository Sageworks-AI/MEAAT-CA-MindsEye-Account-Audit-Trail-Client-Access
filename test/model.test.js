import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadBundleFile } from '../src/source/bundle.js';
import { toMovements, naturalSide, NATURAL_SIDE, accountIndex } from '../src/model/movements.js';
import { balanceSeries, balancesAt, dailySeries, trialBalance } from '../src/model/balances.js';
import { overlayEntry, overlayAll, sharedPapers, papersFor } from '../src/trace/overlay.js';

const fixturePath = fileURLToPath(new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url));
const loaded = await loadBundleFile(fixturePath);
const ledger = loaded.ledger;
const mv = ledger ? toMovements(ledger) : [];

const EXPECTED_BALANCES = {
  1000: 647350,
  1010: 68450,
  1200: 44000,
  1500: 180000,
  2000: 32000,
  3000: 500000,
  4000: 600800,
  5000: 58000,
  5100: 60000,
  5200: 75000,
};

test('fixture loads and movement basics hold', () => {
  assert.equal(loaded.ok, true, JSON.stringify(loaded.errors));
  assert.equal(ledger.format, 'meaat-ledger');
  assert.equal(mv.length, 34);

  for (const m of mv) {
    assert.ok(Number.isInteger(m.amount), `amount not integer on seq ${m.seq}`);
    assert.ok(m.amount > 0, `amount not positive on seq ${m.seq}`);
    assert.ok(m.side === 'debit' || m.side === 'credit', `bad side on seq ${m.seq}`);
    assert.ok(Number.isInteger(m.signed), `signed not integer on seq ${m.seq}`);
  }
});

test('naturalSide and accountIndex behave', () => {
  assert.equal(NATURAL_SIDE.asset, 'debit');
  assert.equal(naturalSide('revenue'), 'credit');
  assert.equal(naturalSide('weird'), null);
  assert.equal(accountIndex(ledger).get('1000').name, 'Cash');
});

test('trial balance totals match the fixture', () => {
  assert.deepEqual(trialBalance(mv), { debits: 1897350, credits: 1897350, balanced: true });
});

test('balances at 2026-04-30 match the fixture', () => {
  const b = balancesAt(mv, '2026-04-30');
  assert.deepEqual(b, EXPECTED_BALANCES);

  const assets = b['1000'] + b['1010'] + b['1200'] + b['1500'];
  const other = b['2000'] + b['3000'] + (b['4000'] - b['5000'] - b['5100'] - b['5200']);
  assert.equal(assets, 939800);
  assert.equal(other, 939800);
  assert.equal(assets, other);
});

test('balances at 2026-04-13 cash is 582100', () => {
  assert.equal(balancesAt(mv, '2026-04-13')['1000'], 582100);
});

test('balanceSeries for cash 1000', () => {
  const series = balanceSeries(mv, '1000');
  assert.equal(series.length, 13);
  assert.equal(series[series.length - 1].balance, 647350);
  for (const point of series) {
    assert.ok(Number.isInteger(point.balance));
    assert.ok(Number.isInteger(point.change));
  }
});

test('dailySeries for cash 1000 across April 2026', () => {
  const series = dailySeries(mv, '1000', '2026-04-01', '2026-04-30');
  assert.equal(series.length, 30);
  assert.equal(series[0].date, '2026-04-01');
  assert.equal(series[29].date, '2026-04-30');

  const day = series.find((p) => p.date === '2026-04-13');
  assert.ok(day);
  assert.equal(day.balance, 582100);
  assert.equal(day.changes, 2);

  const quiet = series.find((p) => p.date === '2026-04-03');
  assert.equal(quiet.changes, 0);
  assert.equal(quiet.balance, day.balance > 0 ? series.find((p) => p.date === '2026-04-02').balance : 0);

  for (const point of series) {
    assert.ok(Number.isInteger(point.balance));
  }
});

test('reversal links seq 17 back to seq 11', () => {
  const seq17 = mv.filter((m) => m.seq === 17);
  assert.equal(seq17.length, 2);
  for (const m of seq17) {
    assert.equal(m.reverses, 11);
    assert.equal(m.item, 'bread');
    assert.equal(m.itemFrom, 'reversal');
    assert.equal(m.source, 'unknown');
  }

  const seq11 = mv.filter((m) => m.seq === 11);
  assert.equal(seq11.length, 2);
  for (const m of seq11) {
    assert.equal(m.reversedBy, 17);
    assert.equal(m.item, 'bread');
    assert.equal(m.itemFrom, 'refs');
  }

  const seq1 = mv.filter((m) => m.seq === 1);
  for (const m of seq1) assert.equal(m.reversedBy, null);
});

test('overlay papers for takings and credit purchase', () => {
  const takings = overlayEntry(mv, 6);
  assert.deepEqual(takings.papers, ['balance_sheet', 'income_statement', 'cash_flow', 'trial_balance']);
  assert.equal(takings.date, '2026-04-06');
  assert.equal(takings.item, 'bread');
  assert.equal(takings.byPaper.balance_sheet.length, 1);
  assert.equal(takings.byPaper.income_statement.length, 1);

  const credit = overlayEntry(mv, 3);
  assert.deepEqual(credit.papers, ['balance_sheet', 'trial_balance']);
});

test('sharedPapers, overlayAll and a missing seq', () => {
  assert.deepEqual(sharedPapers(mv, 6, 3), ['balance_sheet', 'trial_balance']);
  assert.equal(overlayAll(mv).length, 17);
  assert.equal(overlayEntry(mv, 999), null);
});

test('papersFor falls back to unknown for an unknown account type', () => {
  assert.deepEqual(papersFor({ accountType: 'unknown', cash: false }), ['unknown']);
});
