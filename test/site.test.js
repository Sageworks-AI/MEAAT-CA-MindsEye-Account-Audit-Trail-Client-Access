import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formatMoney, lineChart, barChart, gridChart } from '../site/chart.js';

const appText = await readFile(new URL('../site/classic.js', import.meta.url), 'utf8');
const chartText = await readFile(new URL('../site/chart.js', import.meta.url), 'utf8');
const appFiles = ['app-shell.js', 'windows/common.js', 'windows/papers.js', 'windows/chart.js', 'windows/tracelab.js', 'windows/plan.js', 'windows/explain.js'];
const appTexts = await Promise.all(appFiles.map((f) => readFile(new URL(`../site/${f}`, import.meta.url), 'utf8')));

const days = ['2026-04-01', '2026-04-02', '2026-04-03'];

test('formatMoney formats thebe as pula', () => {
  assert.equal(formatMoney(124550), 'P1,245.50');
  assert.equal(formatMoney(5), 'P0.05');
  assert.equal(formatMoney(0), 'P0.00');
  assert.equal(formatMoney(100000000), 'P1,000,000.00');
  assert.match(formatMoney(-4500), /^(-P45\.00|P-45\.00)$/);
});

test('lineChart draws actual, planned and debit/credit markers', () => {
  const svg = lineChart({
    days,
    series: [
      { name: 'actual', values: [100, 200, 150], style: 'actual' },
      { name: 'planned', values: [120, 180, 160], style: 'planned' },
    ],
    markers: [
      { date: '2026-04-02', side: 'debit', label: 'in', seq: 1 },
      { date: '2026-04-03', side: 'credit', label: 'out', seq: 2 },
    ],
  });
  assert.ok(svg.startsWith('<svg'));
  for (const cls of ['line-actual', 'line-planned', 'mark-debit', 'mark-credit']) {
    assert.ok(svg.includes(cls), cls);
  }
});

test('barChart draws debit and credit bars', () => {
  const svg = barChart({ days, debit: [100, 0, 50], credit: [0, 70, 20] });
  assert.ok(svg.includes('bar-debit'));
  assert.ok(svg.includes('bar-credit'));
});

test('gridChart escapes row labels', () => {
  const svg = gridChart({ days, rows: [{ label: '<b>bread</b>', counts: [1, 0, 2] }] });
  assert.ok(svg.includes('&lt;b&gt;bread'));
  assert.ok(!svg.includes('<b>bread'));
});

test('C-MIRROR: the site never stores, posts or imports node modules', () => {
  const banned = ['localStorage', 'sessionStorage', 'XMLHttpRequest', "method: 'POST'", 'method: "POST"', "from 'node:"];
  for (const text of [appText, chartText, ...appTexts]) {
    for (const word of banned) assert.ok(!text.includes(word), word);
  }
});

test('site/chart.js does not touch the DOM', () => {
  assert.ok(!chartText.includes('document.'));
  assert.ok(!chartText.includes('window.'));
});
