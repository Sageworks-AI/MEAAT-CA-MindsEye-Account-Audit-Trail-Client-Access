// Import tab (port of the engine screen's ImportView.jsx). Bring your own
// data: a bank-statement CSV. Preview shows every draft (two balanced lines)
// and every row the parser could not read; Import posts through the engine
// and lists any row the engine rejected.

import { formatMoney } from '../chart.js';
import { esc, entrySuffix } from './html.js';

const DATE_FORMATS = ['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'DD-MM-YYYY'];

/** Renders a list of problem rows, or '' when there are none. */
function problemsHtml(list, title = 'Rows that could not be read') {
  if (!list || !list.length) return '';
  return `<div><h3 class="cl-h3">${esc(title)}</h3><ul class="cl-checks">${list.map((p) => `<li class="cl-fail">Row ${esc(p.row)} (${esc(p.field)}): ${esc(p.message)}</li>`).join('')}</ul></div>`;
}

/** Mounts the Import tab into a container. */
export function mountImport(root, { api, options = {} }) {
  const s = {
    chart: [],
    csv: options.sampleCsv || '',
    fileName: options.sampleName || '',
    dateFormat: 'DD/MM/YYYY',
    counter: options.defaultCounter || '',
    preview: null,
    result: null,
    error: '',
    busy: false,
  };

  const name = (code) => (s.chart.find((a) => a.code === code) || {}).name || code;
  const body = () => ({ csv: s.csv, dateFormat: s.dateFormat, counterAccount: s.counter });

  async function act(mode) {
    s.busy = true; s.error = ''; draw();
    try {
      const r = await api.importCsv({ ...body(), mode });
      if (mode === 'preview') { s.preview = r; s.result = null; } else { s.result = r; }
    } catch (e) { s.error = e.message; } finally { s.busy = false; draw(); }
  }

  function previewHtml() {
    const p = s.preview;
    const rows = p.drafts.map((d) => `<tr><td>${esc(d.refs.csvRow)}</td><td>${esc(d.date)}</td><td>${esc(d.memo)}</td>`
      + `<td>${esc(d.lines[0].account)} ${esc(name(d.lines[0].account))}</td><td>${esc(d.lines[1].account)} ${esc(name(d.lines[1].account))}</td>`
      + `<td class="cl-num-col">${esc(formatMoney(d.lines[0].debit))}</td></tr>`).join('');
    return `<div><p>${p.drafts.length} entr${entrySuffix(p.drafts.length)} ready, ${p.problems.length} row${p.problems.length === 1 ? '' : 's'} with a problem.${p.alreadyImported ? ' This file was already imported.' : ''}</p>`
      + '<table class="cl-lines"><thead><tr><th scope="col">Row</th><th scope="col">Date</th><th scope="col">Memo</th><th scope="col">Debit</th><th scope="col">Credit</th><th scope="col" class="cl-num-col">Amount</th></tr></thead>'
      + `<tbody>${rows}</tbody></table>${problemsHtml(p.problems)}</div>`;
  }

  function resultHtml() {
    const r = s.result;
    return `<div aria-live="polite"><p class="cl-pass">Imported ${r.posted.length} entr${entrySuffix(r.posted.length)} (head is now #${esc(r.head.seq)}).</p>`
      + (r.rejected.length > 0 ? problemsHtml(r.rejected.map((x) => ({ row: x.row, field: 'entry', message: x.message })), 'Rejected by the engine') : '')
      + `${problemsHtml(r.problems)}</div>`;
  }

  function draw() {
    const counterOpts = s.chart.filter((a) => !a.cash)
      .map((a) => `<option value="${esc(a.code)}"${a.code === s.counter ? ' selected' : ''}>${esc(a.code)} ${esc(a.name)}</option>`).join('');
    root.innerHTML = `<section class="cl-card cl-wide">
      <h2 class="cl-h">Import a bank statement</h2>
      <p class="cl-muted">A CSV with a date, a description and an amount (or debit and credit columns). Money in is debited to Cash; pick the account the other side goes to.</p>
      <div class="cl-trace-form">
        <div><label for="im-file">CSV file</label><input id="im-file" type="file" accept=".csv,text/csv"></div>
        <div><label for="im-date">Date format</label><select id="im-date">${DATE_FORMATS.map((f) => `<option${f === s.dateFormat ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></div>
        <div><label for="im-counter">Other side goes to</label><select id="im-counter"><option value="">Choose an account…</option>${counterOpts}</select></div>
        <div class="cl-actions">
          <button type="button" class="cl-quiet" id="im-preview"${!s.csv || !s.counter || s.busy ? ' disabled' : ''}>Preview</button>
          <button type="button" id="im-commit"${!s.preview || !s.counter || s.busy || s.preview.alreadyImported ? ' disabled' : ''}>Import</button>
        </div>
      </div>
      ${s.fileName ? `<p class="cl-muted">File: ${esc(s.fileName)}</p>` : ''}
      ${s.error ? `<p class="cl-error" role="alert">${esc(s.error)}</p>` : ''}
      ${s.preview && !s.result ? previewHtml() : ''}
      ${s.result ? resultHtml() : ''}
    </section>`;

    root.querySelector('#im-file').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      s.fileName = f.name;
      f.text().then((t) => { s.csv = t; s.preview = null; s.result = null; draw(); });
    });
    root.querySelector('#im-date').addEventListener('change', (e) => { s.dateFormat = e.target.value; });
    root.querySelector('#im-counter').addEventListener('change', (e) => { s.counter = e.target.value; draw(); });
    root.querySelector('#im-preview').addEventListener('click', () => act('preview'));
    root.querySelector('#im-commit').addEventListener('click', () => act('commit'));
  }

  draw();
  api.accounts().then((r) => { s.chart = r.accounts; draw(); }).catch((e) => { s.error = e.message; draw(); });
}
