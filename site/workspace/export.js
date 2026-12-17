// Export tab (port of the engine screen's ExportView.jsx). Leave with your
// own data: a bundle (ledger.json + ledger.csv + a manifest of sha256 hashes
// and the ledger head). `verify` checks the bundle right here, in two ways:
// the client's own bundle check and the full hash check (a fresh engine
// rebuilds the books and must reach the same head hash).

import { esc } from './html.js';

/** Offers text as a file download (Blob → link click). */
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Mounts the Export tab into a container. */
export function mountExport(root, { api, options = {} }) {
  const verify = options.verify;
  const s = { bundle: null, report: null, error: '', busy: false };

  async function make() {
    s.error = ''; s.report = null;
    try { s.bundle = await api.exportBundle(); } catch (e) { s.error = e.message; }
    draw();
  }

  async function check(doc, label) {
    s.busy = true; draw();
    try { s.report = { ...(await verify(doc)), label }; } catch (e) { s.error = e.message; }
    s.busy = false; draw();
  }

  function tamperAndCheck() {
    const forged = JSON.parse(JSON.stringify(s.bundle));
    const ledger = JSON.parse(forged.files['ledger.json']);
    const e = ledger.entries[ledger.entries.length - 1];
    e.lines[0].debit = (e.lines[0].debit || 0) + 100;
    forged.files['ledger.json'] = `${JSON.stringify(ledger, null, 2)}\n`;
    check(forged, `the same export with entry #${e.seq} changed by P1.00`);
  }

  function draw() {
    const b = s.bundle;
    const r = s.report;
    root.innerHTML = `<section class="cl-card cl-wide">
      <h2 class="cl-h">Export and verify</h2>
      <p class="cl-muted">Your books as a bundle: every entry with its hash, a spreadsheet, and a manifest with the sha256 of each file and the ledger head.</p>
      <div class="cl-actions" style="justify-content: flex-start">
        <button type="button" id="ex-make">Make the export</button>
        ${b ? '<button type="button" class="cl-quiet" id="ex-dl">Download bundle</button><button type="button" class="cl-quiet" id="ex-csv">Download CSV</button>' : ''}
      </div>
      ${s.error ? `<p class="cl-error" role="alert">${esc(s.error)}</p>` : ''}
      ${b ? `<div><p>Head <b>#${esc(b.manifest.head.seq)}</b>, hash <code>${esc(String(b.manifest.head.hash).slice(0, 16))}…</code>, ${esc(b.manifest.entries)} entries.</p>
        ${verify ? `<div class="cl-actions" style="justify-content: flex-start">
          <button type="button" id="ex-verify"${s.busy ? ' disabled' : ''}>Verify it</button>
          <button type="button" class="cl-quiet" id="ex-tamper"${s.busy ? ' disabled' : ''}>Change one amount, then verify</button></div>` : ''}
        </div>` : ''}
      ${r ? `<div aria-live="polite"><p class="${r.ok ? 'cl-pass' : 'cl-fail'}" id="ex-verdict">${r.ok ? 'VERIFIED' : 'NOT VERIFIED'}: ${esc(r.label)}</p>
        <ul class="cl-checks">${r.facts.map((f) => `<li class="cl-pass">${esc(f)}</li>`).join('')}${r.problems.map((p) => `<li class="cl-fail">${esc(p)}</li>`).join('')}</ul></div>` : ''}
    </section>`;
    const on = (sel, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener('click', fn); };
    on('#ex-make', make);
    on('#ex-dl', () => download(`meaat-export-${b.manifest.head.seq}.json`, JSON.stringify(b), 'application/json'));
    on('#ex-csv', () => download('ledger.csv', b.files['ledger.csv'], 'text/csv'));
    on('#ex-verify', () => check(b, 'this export'));
    on('#ex-tamper', tamperAndCheck);
  }

  draw();
}
