import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadBundleFile } from '../src/source/bundle.js';
import { toMovements } from '../src/model/movements.js';
import { traceAmount, amountPath } from '../src/trace/amount.js';
import { listItems, traceItem } from '../src/trace/item.js';
import { activeDays, dateItems, dateMoney, sameDay } from '../src/trace/date.js';
import { findTwins, twinTags, TWIN_KINDS } from '../src/trace/twins.js';

const fixturePath = fileURLToPath(new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url));
const { ledger } = await loadBundleFile(fixturePath);
const mv = toMovements(ledger);

test('traceAmount finds every appearance of 141275', () => {
  const r = traceAmount(mv, 141275);
  assert.deepEqual(r.seqs, [10, 11, 17]);
  assert.equal(r.hits.length, 6);
  assert.deepEqual(r.sides, { debit: 3, credit: 3 });
  assert.deepEqual(r.accounts, ['1000', '4000']);

  for (const hit of r.hits) {
    assert.ok(hit.papers.length > 0);
    assert.ok(hit.side === 'debit' || hit.side === 'credit');
  }
});

test('traceAmount rejects a non-positive integer', () => {
  const r = traceAmount(mv, -5);
  assert.equal(r.hits.length, 0);
  assert.equal(r.errors.length, 1);
  assert.ok(r.errors[0].startsWith('[C-UNKNOWN]'));

  const r2 = traceAmount(mv, 12.5);
  assert.equal(r2.hits.length, 0);
  assert.ok(r2.errors[0].startsWith('[C-UNKNOWN]'));
});

test('amountPath shows where the money came from and went', () => {
  const p = amountPath(mv, 6);
  assert.deepEqual(p.from, [{ account: '4000', accountName: 'Sales', amount: 124550 }]);
  assert.deepEqual(p.to, [{ account: '1000', accountName: 'Cash', amount: 124550 }]);
  assert.equal(p.total, 124550);
  assert.equal(p.date, '2026-04-06');
  assert.equal(p.item, 'bread');
  assert.equal(p.reversal.reverses, null);
  assert.equal(p.reversal.reversedBy, null);

  const rev = amountPath(mv, 17);
  assert.deepEqual(rev.reversal, { reverses: 11, reversedBy: null });
  assert.equal(rev.total, 141275);

  assert.equal(amountPath(mv, 999), null);
});

test('listItems lists every item, alphabetical, unknown last', () => {
  const items = listItems(mv);
  assert.equal(items.length, 7);
  assert.deepEqual(
    items.map((i) => i.item),
    ['airtime', 'bread', 'capital', 'cold drinks', 'fridge', 'rent', 'wages'],
  );

  const bread = items.find((i) => i.item === 'bread');
  assert.deepEqual(bread, { item: 'bread', entries: 10, debit: 973900, credit: 973900 });
});

test('traceItem follows bread through every account', () => {
  const t = traceItem(mv, 'bread');
  assert.equal(t.item, 'bread');
  assert.equal(t.firstDate, '2026-04-02');
  assert.equal(t.lastDate, '2026-04-30');
  assert.deepEqual(t.byAccount, {
    1000: 502350,
    1200: 4000,
    2000: 32000,
    4000: 532350,
    5000: 58000,
  });
  assert.deepEqual(t.seqs, [3, 6, 7, 9, 10, 11, 13, 15, 16, 17]);

  const nothing = traceItem(mv, 'nothing');
  assert.equal(nothing.movements.length, 0);
  assert.equal(nothing.firstDate, null);
  assert.equal(nothing.lastDate, null);
});

test('activeDays counts the days that moved', () => {
  const days = activeDays(mv);
  assert.equal(days.length, 13);
  assert.equal(days[0], '2026-04-01');
  assert.equal(days[days.length - 1], '2026-04-30');
});

test('dateItems shows what moved each day', () => {
  const rows = dateItems(mv, '2026-04-01', '2026-04-30');
  assert.equal(rows.length, 30);

  const day13 = rows.find((r) => r.date === '2026-04-13');
  assert.deepEqual(day13.items, { bread: 2 });

  const day14 = rows.find((r) => r.date === '2026-04-14');
  assert.deepEqual(day14.items, {});

  const day06 = rows.find((r) => r.date === '2026-04-06');
  assert.deepEqual(day06.items, { bread: 2 });
});

test('dateMoney filtered to cash on 2026-04-13', () => {
  const rows = dateMoney(mv, '2026-04-01', '2026-04-30', { account: '1000' });
  assert.equal(rows.length, 30);

  const day13 = rows.find((r) => r.date === '2026-04-13');
  assert.deepEqual(day13, { date: '2026-04-13', debit: 282550, credit: 0, count: 2 });
});

test('dateMoney with no filter balances on every day', () => {
  const rows = dateMoney(mv, '2026-04-01', '2026-04-30');
  assert.equal(rows.length, 30);
  for (const row of rows) {
    assert.equal(row.debit, row.credit, `day ${row.date} does not balance`);
  }
});

test('dateMoney filter combines account and item with AND', () => {
  const rows = dateMoney(mv, '2026-04-01', '2026-04-30', { account: '4000', item: 'bread' });
  const day13 = rows.find((r) => r.date === '2026-04-13');
  assert.deepEqual(day13, { date: '2026-04-13', debit: 0, credit: 282550, count: 2 });
});

test('sameDay returns movements in tick order', () => {
  const list = sameDay(mv, '2026-04-13');
  assert.equal(list.length, 4);
  assert.deepEqual(list.map((m) => m.seq), [10, 10, 11, 11]);
});

test('findTwins tags the duplicate pair and the shared-day pair', () => {
  const twins = findTwins(mv);
  assert.deepEqual(twins, [
    { kind: 'date+item+amount', key: '2026-04-13|bread|141275', seqs: [10, 11], status: 'resolved', rule: 'C-TWIN' },
    { kind: 'date+item', key: '2026-04-06|bread', seqs: [6, 7], status: 'open', rule: 'C-TWIN' },
  ]);
  assert.deepEqual(TWIN_KINDS, ['date+item+amount', 'date+amount', 'date+item', 'item+amount']);
});

test('twinTags maps every tagged seq to its kinds', () => {
  const tags = twinTags(mv);
  assert.deepEqual(tags, {
    6: ['date+item'],
    7: ['date+item'],
    10: ['date+item+amount'],
    11: ['date+item+amount'],
  });
});

test('C-TWIN never merges: the movement list is unchanged after tracing twins', () => {
  const before = mv.length;
  findTwins(mv);
  twinTags(mv);
  assert.equal(mv.length, before);
  assert.equal(before, 34);
});
