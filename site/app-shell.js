// The MEAAT-CA app: one top tab bar, one full window visible at a time.
// Import · Record · Papers · Trace · Chart · Trace lab · Plan · Explain · Export.
//
// ONE engine session for the whole app (src/engine/session.js). Import and
// Record post through the session's sdk; every other window reads only
// through readOnlyView. After any post the shell refreshes once (head,
// exported bundle → verifyBundle, ledger, movements) and every window draws
// the new books from that shared state; no window keeps its own copy.
// Rule C-MIRROR: money is written only inside the in-browser engine, through
// the SDK; reloading starts over; nothing leaves the browser unless the
// person downloads an export.
//
// The pure helpers (routing, refresh, contexts) are exported for Node tests;
// the page boots only when there is a document.

import { checkVendorText } from '../src/engine/vendor-check.js';
import { openSession } from '../src/engine/session.js';
import { replayBooks } from '../src/engine/replay.js';
import { openBooks } from '../src/source/index.js';
import { verifyBundle } from '../src/source/bundle.js';
import { toMovements } from '../src/model/movements.js';
import { activeDays } from '../src/trace/date.js';
import { loadCodex } from '../src/codex.js';
import { loadPlan } from '../src/trace/plan.js';
import { BUSINESS, SEED } from '../samples/demo-seed.js';
import { mountImport } from './workspace/import.js';
import { mountRecord } from './workspace/record.js';
import { mountTrace } from './workspace/trace.js';
import { mountExport } from './workspace/export.js';
import * as papersWindow from './windows/papers.js';
import * as chartWindow from './windows/chart.js';
import * as tracelabWindow from './windows/tracelab.js';
import * as planWindow from './windows/plan.js';
import * as explainWindow from './windows/explain.js';
import { esc } from './windows/common.js';

/** The tabs, in bar order. */
export const TABS = Object.freeze([
  { id: 'import', label: 'Import' },
  { id: 'record', label: 'Record' },
  { id: 'papers', label: 'Papers' },
  { id: 'trace', label: 'Trace' },
  { id: 'chart', label: 'Chart' },
  { id: 'tracelab', label: 'Trace lab' },
  { id: 'plan', label: 'Plan' },
  { id: 'explain', label: 'Explain' },
  { id: 'export', label: 'Export' },
]);
export const TAB_IDS = Object.freeze(TABS.map((t) => t.id));
export const DEFAULT_TAB = 'papers';
export const DEFAULT_SEQ = 6;
/** Windows that may post money (through their api, never the sdk itself). */
export const WRITE_TABS = Object.freeze(['import', 'record']);

/** Reads '#tab/rest' into { tab, rest }; an unknown or empty hash goes to 'papers'. */
export function routeFromHash(hash) {
  const [head, ...rest] = String(hash || '').replace(/^#/, '').split('/');
  return TAB_IDS.includes(head) ? { tab: head, rest: rest.join('/') } : { tab: DEFAULT_TAB, rest: '' };
}

/** The verify badge: 'Verified · 17 entries · engine · full hash check'. */
export function badgeText(entries, check) {
  return `Verified · ${entries} entries · engine · ${check}`;
}

/** The head line: 'head #17 · 45080542b2ab'. */
export function headText(head) {
  return head ? `head #${head.seq} · ${String(head.hash || '').slice(0, 12)}` : '';
}

/** The default selection: seq 6 if the books have it, else the last entry. Keeps a selection that still exists. */
export function defaultSeq(ledger, keep = null) {
  const seqs = ledger && Array.isArray(ledger.entries) ? ledger.entries.map((e) => e.seq) : [];
  if (keep != null && seqs.includes(keep)) return keep;
  if (seqs.includes(DEFAULT_SEQ)) return DEFAULT_SEQ;
  return seqs.length ? Math.max(...seqs) : null;
}

/** The books' period: the ledger's own, else the fallback, else the first to last active day. */
export function periodOf(ledger, mv, fallback = null) {
  const p = ledger && ledger.period;
  if (p && p.from && p.to) return { from: p.from, to: p.to };
  if (fallback && fallback.from && fallback.to) return { from: fallback.from, to: fallback.to };
  const days = activeDays(mv);
  return { from: days[0] || '', to: days[days.length - 1] || '' };
}

/** Reads the books back from the engine through the read-only view: head, bundle → verifyBundle, ledger, movements. Never throws. */
export async function refreshBooks(view, { check = 'full hash check' } = {}) {
  try {
    const head = await view.head();
    const bundle = await view.export({ format: 'bundle' });
    const v = await verifyBundle(bundle);
    const errors = [...(v.errors || [])];
    const bh = bundle && bundle.manifest ? bundle.manifest.head : null;
    if (!bh || !head || bh.seq !== head.seq || bh.hash !== head.hash) errors.push('[R-CHAIN] engine head does not match bundle head');
    if (!v.ok || errors.length) return { ok: false, errors, head };
    const mv = toMovements(v.ledger);
    return {
      ok: true, errors: [], head, bundle, ledger: v.ledger, mv,
      badge: badgeText(v.ledger.entries.length, check),
      headLine: headText(head),
    };
  } catch (e) {
    return { ok: false, errors: [`[C-UNKNOWN] could not read the books back: ${e && e.message ? e.message : String(e)}`], head: null };
  }
}

/** An engine error as the Workspace shows it: the engine's own words. */
class ClientApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/** Runs an SDK call; rethrows its error with the engine's own wording. */
async function call(fn) {
  try {
    return await fn();
  } catch (e) {
    const msg = e && e.body && typeof e.body.error === 'string' ? e.body.error : (e && e.message ? e.message : String(e));
    throw new ClientApiError(e && e.status, (e && e.code) || 'HTTP_ERROR', msg);
  }
}

/** The Workspace api on the read-only view: reads only. */
export function readApi(view) {
  return Object.freeze({
    accounts: () => call(() => view.accounts.list()),
    cards: ({ types, ...query }) => call(() => view.cards.get(types, query)),
    trace: (params) => call(() => view.trails.trace(params)),
    exportBundle: (params = {}) => call(() => view.export({ format: 'bundle', ...params })),
  });
}

/** The Workspace api for Import and Record: reads on the view, posts on the sdk, then onPosted() refreshes the app. */
export function writeApi(session, onPosted = async () => {}) {
  const reads = readApi(session.view);
  return Object.freeze({
    ...reads,
    postEntry: async (draft) => { const r = await call(() => session.sdk.entries.post(draft)); await onPosted(); return r; },
    importCsv: async ({ mode, ...body }) => {
      if (mode === 'preview') return call(() => session.view.import.preview(body));
      const r = await call(() => session.sdk.import.csv(body));
      await onPosted();
      return r;
    },
  });
}

/** The context a window gets. Import and Record get a posting api; every other window reads only. */
export function ctxFor(tab, app) {
  const options = {
    sampleCsv: app.sampleCsv || '',
    sampleName: BUSINESS.csvName,
    defaultCounter: BUSINESS.counterAccount,
    from: app.period.from,
    to: app.period.to,
    verify: app.verify,
  };
  if (WRITE_TABS.includes(tab)) return Object.freeze({ api: writeApi(app.session, app.onPosted), options, hash: app.hash || '' });
  if (tab === 'trace' || tab === 'export') return Object.freeze({ api: readApi(app.session.view), options, hash: app.hash || '' });
  return Object.freeze({
    view: app.session.view,
    ledger: app.ledger,
    head: app.head,
    mv: app.mv,
    codex: app.codex,
    plan: app.plan,
    period: app.period,
    selectedSeq: app.selectedSeq,
    select: app.select,
  });
}

// ---------------------------------------------------------------- the page

const ENGINE_URL = new URL('../vendor/meaat-engine.browser.mjs', import.meta.url);
const SAMPLE_URL = new URL('../samples/maun-tuck-shop-april-2026.csv', import.meta.url);
const FIXTURE_URL = new URL('../fixtures/tuck-shop-april-2026.bundle.json', import.meta.url);
const CODEX_URL = new URL('../fixtures/codex.json', import.meta.url);
const PLAN_URL = new URL('../plans/april-2026.plan.json', import.meta.url);

/** The new windows (mount/update); the Workspace ones remount on every visit, as in the Workspace. */
const READ_WINDOWS = { papers: papersWindow, chart: chartWindow, tracelab: tracelabWindow, plan: planWindow, explain: explainWindow };
const WORKSPACE_WINDOWS = { import: mountImport, record: mountRecord, trace: mountTrace, export: mountExport };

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

/** Boots the app into the page. */
function boot() {
  const navEl = document.getElementById('app-tabs');
  const mainEl = document.getElementById('app-main');
  const badgeEl = document.getElementById('app-badge');
  const headEl = document.getElementById('app-head');
  const selEl = document.getElementById('app-selected');
  const startSel = document.getElementById('app-start');
  const fileInput = document.getElementById('app-file');

  const app = {
    engine: null, session: null, check: '', sampleCsv: '', codex: null, plan: null,
    ledger: null, head: null, mv: [], period: { from: '', to: '' }, selectedSeq: null,
    tab: null, hash: '', mounted: new Set(), startKind: 'books',
  };

  navEl.innerHTML = TABS.map((t) => `<a href="#${t.id}" data-tab="${t.id}" role="tab">${esc(t.label)}</a>`).join('');
  mainEl.innerHTML = TABS.map((t) => `<section class="win" id="win-${t.id}" data-win="${t.id}" role="tabpanel" aria-label="${esc(t.label)}" hidden></section>`).join('');
  const winEl = (id) => document.getElementById(`win-${id}`);
  // Trace (Workspace) nodes carry data-seq: clicking one selects that entry app-wide.
  winEl('trace').addEventListener('click', (e) => {
    const g = e.target.closest('[data-seq]');
    if (g) app.select(Number(g.getAttribute('data-seq')));
  });

  /** Checks an export two ways: the client's bundle check, then the full hash check in a fresh engine. */
  app.verify = async (doc) => {
    const facts = [];
    const problems = [];
    const v = await verifyBundle(doc);
    if (v.ok) facts.push(`Client check: every file matches its sha256 in the manifest and the ${v.ledger.entries.length} entries link up to the head.`);
    else for (const e of v.errors) problems.push(`Client check: ${e}`);
    let full = false;
    if (v.ledger) {
      const rep = await replayBooks(app.engine, v.ledger);
      full = rep.ok;
      if (rep.ok) facts.push(`Full hash check: a fresh engine rebuilt the same books, head #${rep.head.seq} ${String(rep.head.hash).slice(0, 16)}….`);
      else for (const e of rep.errors) problems.push(`Full hash check: ${e}`);
    } else {
      problems.push('Full hash check: not run, the ledger could not be read.');
    }
    return { ok: v.ok && full, facts, problems };
  };

  /** Selects one entry for the whole app and redraws the visible window. */
  app.select = (seq) => {
    if (!Number.isInteger(seq) || seq <= 0 || !app.ledger || !app.ledger.entries.some((e) => e.seq === seq)) return;
    app.selectedSeq = seq;
    selEl.textContent = `Entry #${seq}`;
    const w = READ_WINDOWS[app.tab];
    if (w && app.mounted.has(app.tab)) w.update(ctxFor(app.tab, app));
  };

  /** After Import or Record posts: read the books back once; the next window shown draws them. */
  app.onPosted = async () => { await refresh(); };

  /** Reads the books back from the engine into the shared state and the header. */
  async function refresh() {
    const r = await refreshBooks(app.session.view, { check: app.check });
    if (!r.ok) { fail(r.errors); return false; }
    app.head = r.head;
    app.ledger = r.ledger;
    app.mv = r.mv;
    app.period = periodOf(r.ledger, r.mv, app.period);
    app.selectedSeq = defaultSeq(r.ledger, app.selectedSeq);
    badgeEl.textContent = r.badge;
    badgeEl.className = 'badge good';
    headEl.textContent = r.headLine;
    selEl.textContent = app.selectedSeq != null ? `Entry #${app.selectedSeq}` : '';
    return true;
  }

  /** Shows a start failure in place of the windows. */
  function fail(errors) {
    app.session = null;
    badgeEl.textContent = 'Books NOT verified';
    badgeEl.className = 'badge bad';
    headEl.textContent = '';
    selEl.textContent = '';
    for (const t of TABS) winEl(t.id).hidden = true;
    let el = document.getElementById('app-fail');
    if (!el) { el = document.createElement('section'); el.id = 'app-fail'; el.className = 'win'; mainEl.prepend(el); }
    el.hidden = false;
    el.innerHTML = `<h2 class="cl-h">The books could not be opened</h2><ul class="cl-checks">${errors.map((e) => `<li class="cl-fail">${esc(e)}</li>`).join('')}</ul>`;
  }

  /** Shows the tab in the hash, mounting or updating its window. */
  function show() {
    const { tab } = routeFromHash(window.location.hash);
    app.tab = tab;
    app.hash = window.location.hash;
    for (const a of navEl.querySelectorAll('a[data-tab]')) {
      const on = a.dataset.tab === tab;
      a.classList.toggle('on', on);
      a.setAttribute('aria-selected', String(on));
      if (on) { a.setAttribute('aria-current', 'page'); a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else a.removeAttribute('aria-current');
    }
    if (!app.session) return;
    const failEl = document.getElementById('app-fail');
    if (failEl) failEl.hidden = true;
    for (const t of TABS) winEl(t.id).hidden = t.id !== tab;
    const el = winEl(tab);
    const ctx = ctxFor(tab, app);
    if (WORKSPACE_WINDOWS[tab]) {
      el.innerHTML = '';
      WORKSPACE_WINDOWS[tab](el, ctx);
    } else if (app.mounted.has(tab)) {
      READ_WINDOWS[tab].update(ctx);
    } else {
      app.mounted.add(tab);
      READ_WINDOWS[tab].mount(el, ctx);
    }
  }

  /** Opens a new engine session: my books (the tuck-shop fixture), the demo shop, or a bundle file. */
  async function start(kind, fileText = null) {
    app.session = null;
    app.mounted.clear();
    for (const t of TABS) { winEl(t.id).hidden = true; winEl(t.id).replaceChildren(); }
    badgeEl.textContent = 'Starting the engine…';
    badgeEl.className = 'badge';
    headEl.textContent = '';
    selEl.textContent = '';
    try {
      if (!app.engine) app.engine = await loadEngine();
      if (!app.sampleCsv) app.sampleCsv = await fetch(SAMPLE_URL).then((r) => (r.ok ? r.text() : ''));
      if (!app.codex) { const c = loadCodex(await fetch(CODEX_URL).then((r) => r.json())); app.codex = c.ok ? c.codex : null; }
      if (!app.plan) { const p = loadPlan(await fetch(PLAN_URL).then((r) => r.json())); app.plan = p.ok ? p.plan : null; }

      let opened;
      if (kind === 'demo') {
        opened = await openSession(app.engine, { start: { kind: 'demo' }, seed: SEED });
        app.check = 'engine-built';
        app.period = { from: BUSINESS.period.from, to: BUSINESS.period.to };
      } else {
        const books = fileText === null
          ? await openBooks({ kind: 'fixture', url: FIXTURE_URL.href })
          : await openBooks({ kind: 'file', text: fileText });
        if (!books.ok) { fail(books.errors); return; }
        opened = await openSession(app.engine, { start: { kind: 'books', ledger: books.ledger } });
        app.check = 'full hash check';
        app.period = periodOf(books.ledger, toMovements(books.ledger));
      }
      if (!opened.ok) { fail(opened.errors); return; }
      app.session = opened;
      app.selectedSeq = null;
      if (await refresh()) show();
    } catch (e) {
      fail([`[C-UNKNOWN] ${e && e.message ? e.message : String(e)}`]);
    }
  }

  window.addEventListener('hashchange', show);
  startSel.addEventListener('change', () => {
    if (startSel.value === 'open') { fileInput.click(); return; }
    app.startKind = startSel.value;
    start(startSel.value);
  });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files && fileInput.files[0];
    if (!f) { startSel.value = app.startKind; return; }
    const text = await f.text();
    fileInput.value = '';
    app.startKind = 'open';
    start('books', text);
  });
  // If the bundle picker is closed without a file, put the picker back.
  fileInput.addEventListener('cancel', () => { startSel.value = app.startKind; });

  show();
  start(startSel.value);
}

if (typeof document !== 'undefined') boot();
