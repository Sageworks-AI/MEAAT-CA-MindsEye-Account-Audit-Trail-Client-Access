// The one-app shell and its windows: pure helpers on the tuck-shop fixture
// (17 entries) produce the numbers the windows show, the router resolves
// every tab, the shared refresh follows the engine head, and only Import and
// Record can post.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadBundleFile } from '../src/source/bundle.js';
import { toMovements } from '../src/model/movements.js';
import { loadCodex } from '../src/codex.js';
import { loadPlan } from '../src/trace/plan.js';
import { openSession } from '../src/engine/session.js';
import { formatMoney } from '../site/chart.js';
import { TAB_IDS, routeFromHash, refreshBooks, ctxFor, defaultSeq, badgeText, headText, periodOf } from '../site/app-shell.js';
import { balanceData, moneyData, itemsData, chartSize } from '../site/windows/chart.js';
import { amountData, itemData, dateData, twinsData } from '../site/windows/tracelab.js';
import { planData, gapText } from '../site/windows/plan.js';
import { explainData, checkLog } from '../site/windows/explain.js';
import { papersScene, paperFigures } from '../site/windows/papers.js';

const engine = await import('../vendor/meaat-engine.browser.mjs');
const fixturePath = fileURLToPath(new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url));
const { ledger, head } = await loadBundleFile(fixturePath);
const mv = toMovements(ledger);
const codex = loadCodex(JSON.parse(await readFile(new URL('../fixtures/codex.json', import.meta.url), 'utf8'))).codex;
const plan = loadPlan(JSON.parse(await readFile(new URL('../plans/april-2026.plan.json', import.meta.url), 'utf8'))).plan;
const csv = await readFile(new URL('../samples/maun-tuck-shop-april-2026.csv', import.meta.url), 'utf8');
const APRIL = { from: '2026-04-01', to: '2026-04-30' };

test('app-shell router: every tab in bar order resolves; unknown hash goes to papers', () => {
  assert.deepEqual([...TAB_IDS], ['import', 'record', 'papers', 'trace', 'chart', 'tracelab', 'plan', 'explain', 'export']);
  for (const id of TAB_IDS) assert.equal(routeFromHash(`#${id}`).tab, id);
  assert.deepEqual(routeFromHash('#trace/6'), { tab: 'trace', rest: '6' });
  for (const h of ['', '#', '#nope', '#workspace', 'papers/x', undefined]) assert.equal(routeFromHash(h).tab, 'papers');
});

test('header: badge, head line, default selection and period on the fixture', async () => {
  const s = await openSession(engine, { start: { kind: 'books', ledger } });
  assert.equal(s.ok, true, JSON.stringify(s.errors));
  const r = await refreshBooks(s.view, { check: 'full hash check' });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.badge, 'Verified · 17 entries · engine · full hash check');
  assert.equal(r.headLine, 'head #17 · 45080542b2ab');
  assert.equal(r.mv.length, mv.length);
  assert.equal(defaultSeq(r.ledger), 6);
  assert.equal(defaultSeq(r.ledger, 11), 11);
  assert.equal(defaultSeq({ entries: [{ seq: 1 }, { seq: 2 }] }), 2);
  assert.deepEqual(periodOf(r.ledger, r.mv), APRIL);
});

test('shared refresh: after a post the head advances, new movements, same badge format', async () => {
  const s = await openSession(engine, { start: { kind: 'demo' }, seed: (await import('../samples/demo-seed.js')).SEED });
  const before = await refreshBooks(s.view, { check: 'engine-built' });
  assert.equal(before.ok, true, JSON.stringify(before.errors));
  await s.sdk.import.csv({ csv, dateFormat: 'DD/MM/YYYY', counterAccount: '4000' });
  const after = await refreshBooks(s.view, { check: 'engine-built' });
  assert.equal(after.ok, true, JSON.stringify(after.errors));
  assert.ok(after.head.seq > before.head.seq);
  assert.ok(after.mv.length > before.mv.length);
  assert.equal(after.badge, badgeText(after.head.seq, 'engine-built'));
  assert.match(after.badge, /^Verified · \d+ entries · engine · engine-built$/);
  assert.equal(after.headLine, headText(after.head));
  assert.equal(defaultSeq(after.ledger, 3), 3);
});

test('refreshBooks never throws and refuses a view whose head is not the bundle head', async () => {
  const s = await openSession(engine, { start: { kind: 'books', ledger } });
  const liar = { head: async () => ({ seq: 99, hash: 'x' }), export: (q) => s.view.export(q) };
  const r = await refreshBooks(liar);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('[R-CHAIN]')));
  const broken = await refreshBooks({ head: async () => { throw new Error('boom'); } });
  assert.equal(broken.ok, false);
});

test('only Import and Record can post: no other window gets entries, the sdk or a posting api', async () => {
  const s = await openSession(engine, { start: { kind: 'books', ledger } });
  const app = { session: s, ledger, head, mv, codex, plan, period: APRIL, selectedSeq: 6, select: () => {}, onPosted: async () => {} };
  for (const tab of TAB_IDS) {
    const ctx = ctxFor(tab, app);
    assert.ok(Object.isFrozen(ctx), tab);
    assert.ok(!('entries' in ctx), `${tab} ctx has entries`);
    assert.ok(!('sdk' in ctx), `${tab} ctx has the sdk`);
    if (ctx.view) assert.ok(!('entries' in ctx.view), `${tab} view has entries`);
    const canPost = Boolean(ctx.api && (ctx.api.postEntry || ctx.api.importCsv));
    assert.equal(canPost, tab === 'import' || tab === 'record', tab);
  }
});

test('papers window: balance sheet and income statement from the engine', async () => {
  const s = await openSession(engine, { start: { kind: 'books', ledger } });
  const bs = await papersScene(s.view, 'balance_sheet', APRIL, 6);
  assert.equal(bs.ok, true, JSON.stringify(bs.errors));
  const f = paperFigures(bs.scene.main);
  assert.equal(formatMoney(f.totals.Assets), 'P9,398.00');
  assert.equal(formatMoney(f.totals.Liabilities), 'P320.00');
  assert.equal(formatMoney(f.totals.Equity), 'P9,078.00');
  assert.equal(f.totals.Assets, f.totals.Liabilities + f.totals.Equity);
  assert.equal(formatMoney(f.rows.Cash), 'P6,473.50');
  const three = await papersScene(s.view, 'income_statement,balance_sheet,cash_flow', APRIL, 6);
  assert.equal(three.ok, true);
  assert.equal(three.scene.sub.length, 2);
  const is = paperFigures(three.scene.main);
  assert.equal(formatMoney(is.totals.Revenue), 'P6,008.00');
  assert.equal(formatMoney(is.totals.Expenses), 'P1,930.00');
  assert.equal(formatMoney(is.totals['Net profit']), 'P4,078.00');
  assert.equal(three.scene.ledger.trace.nodes.length, 24);
  assert.equal(three.scene.ledger.trace.links.length, 24);
  assert.equal(three.scene.ledger.trace.lanes.length, 5);
  const bad = await papersScene(s.view, 'balance_sheet,income_statement', APRIL, 6);
  assert.equal(bad.ok, false);
});

test('chart window: balance over time, date × money and date × items for cash', () => {
  const b = balanceData(mv, '1000', APRIL.from, APRIL.to);
  assert.equal(b.points.length, 13);
  assert.equal(b.daily.length, 30);
  assert.equal(formatMoney(b.closing), 'P6,473.50');
  assert.equal(formatMoney(b.daily.find((p) => p.date === '2026-04-13').balance), 'P5,821.00');
  assert.equal(b.markers.length, 13);
  assert.equal(b.seqs.length, 13);
  const m = moneyData(mv, APRIL.from, APRIL.to, '1000');
  const d13 = m.rows.find((r) => r.date === '2026-04-13');
  assert.equal(formatMoney(d13.debit), 'P2,825.50');
  assert.equal(formatMoney(d13.credit), 'P0.00');
  assert.equal(d13.count, 2);
  const i = itemsData(mv, APRIL.from, APRIL.to);
  assert.equal(i.days.length, 30);
  assert.ok(i.rows.some((r) => r.label === 'bread' && r.counts[12] === 2));
  assert.deepEqual(itemsData(mv, APRIL.from, APRIL.to, 'bread').rows.map((r) => r.label), ['bread']);
  assert.deepEqual(chartSize(400), { width: 960, height: 420 });
  assert.equal(chartSize(1350).width, 1350);
});

test('trace lab window: amount, item, date and twins', () => {
  const a = amountData(mv, 141275);
  assert.deepEqual(a.seqs, [10, 11, 17]);
  assert.deepEqual(a.sides, { debit: 3, credit: 3 });
  assert.equal(a.paths.length, 3);
  assert.deepEqual(a.paths[0].from.map((x) => x.account), ['4000']);
  assert.deepEqual(a.paths[0].to.map((x) => x.account), ['1000']);
  assert.ok(a.hits.every((h) => h.papers.length > 0));
  const it = itemData(mv, 'bread', APRIL.from, APRIL.to);
  assert.equal(it.seqs.length, 10);
  const by = Object.fromEntries(Object.entries(it.byAccount).map(([k, v]) => [k, formatMoney(v)]));
  assert.deepEqual(by, { 1000: 'P5,023.50', 1200: 'P40.00', 2000: 'P320.00', 4000: 'P5,323.50', 5000: 'P580.00' });
  assert.equal(it.rows.length, 30);
  const d = dateData(mv, '2026-04-13');
  assert.deepEqual(d.seqs, [10, 11]);
  assert.equal(d.movements.length, 4);
  assert.deepEqual(d.items, { bread: 2 });
  const tw = twinsData(mv).map((g) => `${g.kind} ${g.seqs.join(',')} ${g.status} ${g.rule}`);
  assert.deepEqual(tw, ['date+item+amount 10,11 resolved C-TWIN', 'date+item 6,7 open C-TWIN']);
});

test('plan window: summary for every plan account, shown only for the plan period', () => {
  const p = planData(mv, plan, APRIL, '4000');
  assert.equal(p.matches, true);
  assert.deepEqual(p.accounts, ['4000', '5200', '5100', '1200']);
  assert.equal(p.trail.length, 30);
  const rows = p.summary.map((r) => `${r.account} ${r.meaning} ${gapText(r.gap)}`);
  assert.deepEqual(rows, ['4000 ahead +P808.00', '5200 on plan P0.00', '5100 overspent +P100.00', '1200 below −P560.00']);
  assert.equal(planData(mv, plan, APRIL, '9999').account, '4000');
  assert.equal(planData(mv, plan, { from: '2026-05-01', to: '2026-05-31' }).matches, false);
});

test('explain window: MindScript for entry 6 and the MindScript log', async () => {
  const x = explainData(ledger, mv, 6, codex);
  assert.equal(x.firstLine, 'MS-0006  explains entry 6  2026-04-06');
  assert.ok(x.rules.length > 0);
  assert.ok(x.rules.every((r) => r.rule.length > 0), 'every cited rule has codex wording');
  assert.ok(x.overlay.papers.includes('balance_sheet'));
  assert.equal(explainData(ledger, mv, 999, codex), null);
  const log = await checkLog(ledger, mv, head);
  assert.deepEqual(log, { count: 17, ok: true, errors: [] });
});

test('window modules export mount and update and never touch document or window at import', async () => {
  for (const name of ['papers', 'chart', 'tracelab', 'plan', 'explain']) {
    const mod = await import(`../site/windows/${name}.js`);
    assert.equal(typeof mod.mount, 'function', name);
    assert.equal(typeof mod.update, 'function', name);
    const text = await readFile(new URL(`../site/windows/${name}.js`, import.meta.url), 'utf8');
    assert.ok(!/\bdocument\.\w/.test(text), `${name} uses document`);
    assert.ok(!/\bwindow\.\w/.test(text), `${name} uses window`);
    assert.ok(!text.includes('sdk'), `${name} mentions the sdk`);
  }
});
