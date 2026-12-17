// Papers and lanes render the engine's scene as HTML / SVG strings, no DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadBundleFile } from '../src/source/bundle.js';
import { replayBooks } from '../src/engine/replay.js';
import { makeRequest } from '../src/mindseye/request.js';
import { computeScene } from '../src/mindseye/compute.js';
import { paperHtml, receiptHtml } from '../site/papers.js';
import { lanesSvg } from '../site/lanes.js';

const engine = await import('../vendor/meaat-engine.browser.mjs');
const fixture = await loadBundleFile(new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url));
const rep = await replayBooks(engine, fixture.ledger);
const { request } = makeRequest({ papers: ['balance_sheet'], period: { from: '2026-04-01', to: '2026-04-30' }, select: 6 });
const { scene } = await computeScene(rep.view, request);

test('paperHtml draws the engine balance sheet with Cash lit', () => {
  const html = paperHtml(scene.main, { lit: scene.overlay.balance_sheet });
  assert.ok(html.includes('<table'));
  assert.ok(html.includes('Balance Sheet'));
  assert.ok(html.includes('P6,473.50'));
  assert.ok(html.includes('P9,398.00'));
  assert.ok(html.includes('class="lit" data-row="acct_1000"'));
  assert.ok(html.includes('data-entries="1,2,4,5,6,9,10,11,13,14,15,16,17"'));
  assert.equal(paperHtml(scene.main).includes('class="lit"'), false);
});

test('paperHtml escapes every label', () => {
  const pane = {
    type: 'x',
    title: '<i>t</i>',
    columns: [{ key: 'label', label: 'Account', format: 'text' }, { key: 'amount', label: 'Amount', align: 'right', format: 'money' }],
    sections: [{ id: 's', label: 'S', total: 5, rows: [{ id: 'r', label: '<b>x</b>', amount: 5, refs: { entries: [1] } }] }],
  };
  const html = paperHtml(pane);
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
  assert.ok(!html.includes('<b>x</b>'));
  assert.ok(!html.includes('<i>t</i>'));
});

test('receiptHtml draws the receipt card with debit and credit', () => {
  const html = receiptHtml(scene.ledger.receipt);
  assert.ok(html.includes('Receipt #6'));
  assert.ok(html.includes('P1,245.50'));
  assert.ok(html.includes('class="paper receipt"'));
});

test('lanesSvg draws 5 lanes, 24 nodes, both sides', () => {
  const svg = lanesSvg(scene.ledger.trace);
  assert.ok(svg.startsWith('<svg'));
  for (const lane of ['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses']) assert.ok(svg.includes(lane), lane);
  assert.equal(svg.match(/<circle/g).length, 24);
  assert.ok(svg.includes('mark-debit'));
  assert.ok(svg.includes('mark-credit'));
  assert.ok(svg.includes('seed'));
  assert.equal(svg.match(/<line class="link/g).length, 24);
  assert.ok(svg.includes('role="img"'));
});

test('site/papers.js and site/lanes.js do not touch the DOM', async () => {
  for (const f of ['papers.js', 'lanes.js']) {
    const text = await readFile(new URL('../site/' + f, import.meta.url), 'utf8');
    assert.ok(!text.includes('document.'), f);
    assert.ok(!text.includes('window.'), f);
  }
});
