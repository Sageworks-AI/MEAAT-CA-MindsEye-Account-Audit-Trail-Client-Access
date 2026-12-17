import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadBundleFile } from '../src/source/bundle.js';
import { toMovements } from '../src/model/movements.js';
import { loadPlan, planTrail, planSummary } from '../src/trace/plan.js';
import { explainEntry, explainDraft, toText, msId } from '../src/mindscript/explain.js';
import { buildLog, verifyLog } from '../src/mindscript/log.js';

const fixturePath = fileURLToPath(new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url));
const { ledger, head } = await loadBundleFile(fixturePath);
const mv = toMovements(ledger);
const planObj = JSON.parse(await readFile(new URL('../plans/april-2026.plan.json', import.meta.url), 'utf8'));
const planLoaded = loadPlan(planObj);
const plan = planLoaded.plan;

test('loadPlan accepts the sample plan and rejects a float amount', () => {
  assert.equal(planLoaded.ok, true, JSON.stringify(planLoaded.errors));

  const bad = structuredClone(planObj);
  bad.lines[0].amount = 12.5;
  const r = loadPlan(bad);
  assert.equal(r.ok, false);
  assert.ok(r.errors[0].startsWith('[C-PLAN]'));
});

test('planSummary lays plan and actuals side by side', () => {
  const expected = [
    { account: '4000', accountType: 'revenue', planned: 520000, actual: 600800, gap: 80800, status: 'over', meaning: 'ahead' },
    { account: '5200', accountType: 'expense', planned: 75000, actual: 75000, gap: 0, status: 'on', meaning: 'on plan' },
    { account: '5100', accountType: 'expense', planned: 50000, actual: 60000, gap: 10000, status: 'over', meaning: 'overspent' },
    { account: '1200', accountType: 'asset', planned: 100000, actual: 44000, gap: -56000, status: 'under', meaning: 'below' },
  ];
  assert.deepEqual(planSummary(mv, plan), expected);
});

test('planTrail runs day by day and matches 2026-04-13 for Sales', () => {
  const rows = planTrail(mv, plan, '4000');
  assert.equal(rows.length, 30);

  const row = rows.find((r) => r.date === '2026-04-13');
  assert.deepEqual(row, { date: '2026-04-13', planned: 260000, actual: 445700, gap: 185700 });
});

test('C-PLAN: plans never become movements', () => {
  const before = mv.length;
  planSummary(mv, plan);
  planTrail(mv, plan, '4000');
  assert.equal(mv.length, 34);
  assert.equal(before, 34);
});

test('explainEntry explains takings week 1 (seq 6)', () => {
  const e6 = explainEntry(ledger, mv, 6);
  assert.equal(e6.id, 'MS-0006');
  assert.equal(e6.id, msId(6));
  assert.equal(e6.move.total, 124550);
  assert.deepEqual(e6.papers, ['balance_sheet', 'income_statement', 'cash_flow', 'trial_balance']);
  assert.deepEqual(e6.because[0], { rule: 'R-BAL', text: 'debits 124550 = credits 124550' });

  const rules = e6.because.map((b) => b.rule);
  for (const r of ['R-BAL', 'R-MIN', 'R-ACC', 'R-SIDE', 'R-CHAIN', 'C-TWIN']) {
    assert.ok(rules.includes(r), `missing because rule ${r}`);
  }

  assert.deepEqual(e6.effect, [
    { account: '1000', accountName: 'Cash', before: 205000, after: 329550 },
    { account: '4000', accountName: 'Sales', before: 0, after: 124550 },
  ]);

  assert.equal(toText(e6).split('\n')[0], 'MS-0006  explains entry 6  2026-04-06');
});

test('explainEntry shows reversals both ways', () => {
  const e17 = explainEntry(ledger, mv, 17);
  assert.ok(e17.because.some((b) => b.text === 'reverses entry 11; nothing was edited'));
  assert.deepEqual(e17.effect, [
    { account: '1000', accountName: 'Cash', before: 788625, after: 647350 },
    { account: '4000', accountName: 'Sales', before: 742075, after: 600800 },
  ]);

  const e11 = explainEntry(ledger, mv, 11);
  assert.ok(e11.because.some((b) => b.text === 'reversed later by entry 17'));

  assert.equal(explainEntry(ledger, mv, 999), null);
});

test('explainDraft accepts a balanced draft and explains failures', () => {
  const ok = explainDraft(ledger, {
    date: '2026-05-01',
    memo: 'Takings',
    lines: [{ account: '1000', debit: 5000 }, { account: '4000', credit: 5000 }],
  });
  assert.equal(ok.ok, true);

  const badBal = explainDraft(ledger, {
    date: '2026-05-01',
    memo: 'Takings',
    lines: [{ account: '1000', debit: 5000 }, { account: '4000', credit: 4000 }],
  });
  assert.equal(badBal.ok, false);
  const bal = badBal.checks.find((c) => c.rule === 'R-BAL');
  assert.equal(bal.pass, false);
  assert.equal(bal.text, 'debits 5000 ≠ credits 4000');

  const badAcc = explainDraft(ledger, {
    date: '2026-05-01',
    memo: 'Takings',
    lines: [{ account: '9999', debit: 5000 }, { account: '4000', credit: 5000 }],
  });
  assert.equal(badAcc.ok, false);
  const acc = badAcc.checks.find((c) => c.rule === 'R-ACC');
  assert.equal(acc.pass, false);
  assert.equal(acc.text, 'account 9999 does not exist');
});

test('buildLog chains all 17 entries and verifyLog accepts it', async () => {
  const log = await buildLog(ledger, mv, head);
  assert.equal(log.records.length, 17);

  const v = await verifyLog(log, head);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
});

test('verifyLog catches a tampered record and a wrong anchor', async () => {
  const log = await buildLog(ledger, mv, head);

  const tampered = structuredClone(log);
  tampered.records[4].record.memo = 'changed';
  const v2 = await verifyLog(tampered, head);
  assert.equal(v2.ok, false);
  assert.ok(v2.errors.some((e) => e.includes('record 5')));

  const v3 = await verifyLog(log, { seq: 17, hash: 'f'.repeat(64) });
  assert.equal(v3.ok, false);
  assert.ok(v3.errors.some((e) => e.startsWith('[R-CHAIN] log is anchored')));
});
