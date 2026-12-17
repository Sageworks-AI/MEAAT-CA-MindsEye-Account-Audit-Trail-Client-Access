// The Workspace (port of the engine screen's ClientApp.jsx and clientApi.js,
// with the demo's guided tour). Five tabs — Import, Record, Papers, Trace,
// Export — routed by hash, driven by the in-browser MEAAT engine through the
// SDK. Rule C-MIRROR in this form: the client never alters a verified bundle
// and never writes money anywhere except inside the in-browser engine,
// through the SDK; reloading starts over; nothing leaves the browser unless
// the person downloads an export.

import { checkVendorText } from '../../src/engine/vendor-check.js';
import { openSession } from '../../src/engine/session.js';
import { replayBooks } from '../../src/engine/replay.js';
import { openBooks } from '../../src/source/index.js';
import { verifyBundle } from '../../src/source/bundle.js';
import { BUSINESS, SEED } from '../../samples/demo-seed.js';
import { esc } from './html.js';
import { mountImport } from './import.js';
import { mountRecord } from './record.js';
import { mountPapers } from './papers.js';
import { mountTrace } from './trace.js';
import { mountExport } from './export.js';

const ENGINE_URL = new URL('../../vendor/meaat-engine.browser.mjs', import.meta.url);
const SAMPLE_URL = new URL('../../samples/maun-tuck-shop-april-2026.csv', import.meta.url);
const FIXTURE_URL = new URL('../../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url);

const TABS = [
  { id: 'import', mount: mountImport },
  { id: 'record', mount: mountRecord },
  { id: 'papers', mount: mountPapers },
  { id: 'trace', mount: mountTrace },
  { id: 'export', mount: mountExport },
];
const START_TAB = 'import';

const TOUR = [
  ['#import', 'Import the bank statement'],
  ['#papers', 'See the papers'],
  ['#trace/4', `Trace P${BUSINESS.traceAmount}`],
  ['#export', 'Export and verify'],
];

const mainEl = document.getElementById('ws-main');
const navEl = document.getElementById('ws-nav');
const tourEl = document.getElementById('ws-tour');
const startSel = document.getElementById('ws-start');
const openBtn = document.getElementById('ws-open');
const fileInput = document.getElementById('ws-file');
const statusEl = document.getElementById('ws-status');
const headEl = document.getElementById('ws-head');

const state = { engine: null, session: null, sampleCsv: '', period: { from: '', to: '' }, label: '' };

/** An engine error as the original screen shows it: the engine's own words. */
class ClientApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/** Runs an SDK call; rethrows its error with the engine's own wording. */
async function call(fn) {
  if (!state.session) throw new ClientApiError(0, 'NO_SESSION', 'The engine is not open yet.');
  try {
    return await fn(state.session);
  } catch (e) {
    const msg = e && e.body && typeof e.body.error === 'string' ? e.body.error : (e && e.message ? e.message : String(e));
    throw new ClientApiError(e && e.status, (e && e.code) || 'HTTP_ERROR', msg);
  }
}

/** The screen's API (clientApi.js), mapped onto the SDK: reads on the read-only view, writes on the sdk. */
const api = {
  accounts: () => call((s) => s.view.accounts.list()),
  postEntry: async (draft) => { const r = await call((s) => s.sdk.entries.post(draft)); showHead(); return r; },
  cards: ({ types, ...query }) => call((s) => s.view.cards.get(types, query)),
  trace: (params) => call((s) => s.view.trails.trace(params)),
  exportBundle: (params = {}) => call((s) => s.view.export({ format: 'bundle', ...params })),
  importCsv: async ({ mode, ...body }) => {
    if (mode === 'preview') return call((s) => s.view.import.preview(body));
    const r = await call((s) => s.sdk.import.csv(body));
    showHead();
    return r;
  },
};

/** Checks an export two ways: the client's own bundle check, then the full hash check in a fresh engine. */
async function verify(doc) {
  const facts = [];
  const problems = [];
  const v = await verifyBundle(doc);
  if (v.ok) facts.push(`Client check: every file matches its sha256 in the manifest and the ${v.ledger.entries.length} entries link up to the head.`);
  else for (const e of v.errors) problems.push(`Client check: ${e}`);
  let full = false;
  if (v.ledger) {
    const rep = await replayBooks(state.engine, v.ledger);
    full = rep.ok;
    if (rep.ok) facts.push(`Full hash check: a fresh engine rebuilt the same books, head #${rep.head.seq} ${String(rep.head.hash).slice(0, 16)}….`);
    else for (const e of rep.errors) problems.push(`Full hash check: ${e}`);
  } else {
    problems.push('Full hash check: not run, the ledger could not be read.');
  }
  return { ok: v.ok && full, facts, problems };
}

/** Loads the vendored engine after checking it against its own header sha256. */
async function loadEngine() {
  const res = await fetch(ENGINE_URL);
  if (!res.ok) throw new Error(`could not load the engine (HTTP ${res.status})`);
  const text = await res.text();
  const checked = await checkVendorText(text);
  if (!checked.ok) throw new Error(checked.errors.join('; '));
  const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  try { return await import(url); } finally { URL.revokeObjectURL(url); }
}

/** Shows the engine head (seq and short hash) in the header. */
async function showHead() {
  if (!state.session) { headEl.textContent = ''; return; }
  try {
    const h = await state.session.view.head();
    headEl.textContent = `head #${h.seq} · ${String(h.hash || '').slice(0, 12)}`;
  } catch {
    headEl.textContent = '';
  }
}

/** Returns the tab id in the hash, or null. */
function tabFromHash() {
  const h = (window.location.hash || '').replace(/^#/, '').split('/')[0];
  return TABS.some((t) => t.id === h) ? h : null;
}

/** Draws the current tab from scratch (as the original remounts on navigation). */
function render() {
  const id = tabFromHash() || START_TAB;
  const current = TABS.find((t) => t.id === id) || TABS[0];
  for (const a of navEl.querySelectorAll('a[data-tab]')) {
    const on = a.dataset.tab === current.id;
    a.classList.toggle('cl-on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (!state.session) return;
  mainEl.innerHTML = '';
  const options = {
    sampleCsv: state.sampleCsv,
    sampleName: BUSINESS.csvName,
    defaultCounter: BUSINESS.counterAccount,
    from: state.period.from,
    to: state.period.to,
    verify,
  };
  current.mount(mainEl, { api, options, hash: window.location.hash });
}

/** Draws the guided tour (demo shop only). */
function drawTour(show) {
  tourEl.hidden = !show;
  tourEl.innerHTML = show
    ? `<p class="dm-who"><b>${esc(BUSINESS.name)}</b>, ${esc(BUSINESS.place)}. April 2026. Runs entirely in your browser; reload to start over. <a href="../">About MEAAT</a></p>
       <ol>${TOUR.map(([href, label]) => `<li><a href="${esc(href)}">${esc(label)}</a></li>`).join('')}</ol>`
    : '';
}

/** Shows a start failure in place of the tabs. */
function failStart(errors) {
  state.session = null;
  headEl.textContent = '';
  statusEl.textContent = 'Not started';
  mainEl.innerHTML = `<section class="cl-card cl-wide"><h2 class="cl-h">The books could not be opened</h2>
    <ul class="cl-checks">${errors.map((e) => `<li class="cl-fail">${esc(e)}</li>`).join('')}</ul></section>`;
}

/** Opens a new engine session (demo shop or verified books) and draws the current tab. */
async function start(kind, fileText = null) {
  state.session = null;
  mainEl.innerHTML = '<p class="cl-muted">Starting the engine…</p>';
  statusEl.textContent = '';
  openBtn.hidden = kind !== 'books';
  drawTour(kind === 'demo');
  try {
    if (!state.engine) state.engine = await loadEngine();
    if (!state.sampleCsv) state.sampleCsv = await fetch(SAMPLE_URL).then((r) => (r.ok ? r.text() : ''));

    let opened;
    if (kind === 'demo') {
      opened = await openSession(state.engine, { start: { kind: 'demo' }, seed: SEED });
      state.period = { from: BUSINESS.period.from, to: BUSINESS.period.to };
      state.label = '';
    } else {
      const books = fileText === null
        ? await openBooks({ kind: 'fixture', url: FIXTURE_URL.href })
        : await openBooks({ kind: 'file', text: fileText });
      if (!books.ok) { failStart(books.errors); return; }
      opened = await openSession(state.engine, { start: { kind: 'books', ledger: books.ledger } });
      const p = books.ledger.period || {};
      state.period = { from: p.from || '', to: p.to || '' };
      state.label = 'My books · full hash check';
    }
    if (!opened.ok) { failStart(opened.errors); return; }
    state.session = opened;
    statusEl.textContent = state.label;
    await showHead();
    render();
  } catch (e) {
    failStart([`[C-UNKNOWN] ${e && e.message ? e.message : String(e)}`]);
  }
}

window.addEventListener('hashchange', render);
startSel.addEventListener('change', () => start(startSel.value));
openBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const f = fileInput.files && fileInput.files[0];
  if (!f) return;
  const text = await f.text();
  fileInput.value = '';
  start('books', text);
});

render();
start(startSel.value);
