// Record tab (port of the engine screen's EntryFlow.jsx). Three-phase entry:
// 1 when, 2 how much, 3 what it is. Shows the debit and credit lines before
// posting, posts through the engine (which validates), then checks the
// receipt and the trial balance.

import { formatMoney } from '../chart.js';
import { esc } from './html.js';
import { toMinor } from './money.js';
import { availableTypes, draftFor } from './transactionTypes.js';

const today = () => new Date().toISOString().slice(0, 10);

/** Returns the first and last day of the month a date is in. */
const monthOf = (date) => {
  const [y, m] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${date.slice(0, 7)}-01`, to: `${date.slice(0, 7)}-${String(last).padStart(2, '0')}` };
};

/** Renders debit/credit lines as a table. */
function linesHtml(lines, name) {
  return '<table class="cl-lines"><thead><tr><th scope="col">Account</th><th scope="col" class="cl-num-col">Debit</th><th scope="col" class="cl-num-col">Credit</th></tr></thead><tbody>'
    + lines.map((l) => `<tr><td>${esc(l.account)} ${esc(name(l.account))}</td>`
      + `<td class="cl-num-col cl-dr">${l.debit ? esc(formatMoney(l.debit)) : ''}</td>`
      + `<td class="cl-num-col cl-cr">${l.credit ? esc(formatMoney(l.credit)) : ''}</td></tr>`).join('')
    + '</tbody></table>';
}

/** Mounts the Record tab into a container. */
export function mountRecord(root, { api }) {
  const s = { chart: [], phase: 1, date: today(), amountText: '', typeId: null, memo: '', busy: false, error: '', result: null };

  const types = () => availableTypes(s.chart);
  const type = () => types().find((t) => t.id === s.typeId) || null;
  const amountMinor = () => toMinor(s.amountText);
  const name = (code) => (s.chart.find((a) => a.code === code) || {}).name || code;
  const draft = () => (type() && amountMinor() > 0 ? draftFor(type(), { date: s.date, amountMinor: amountMinor(), memo: s.memo }) : null);

  async function post() {
    s.busy = true; s.error = ''; draw();
    try {
      const { entry } = await api.postEntry(draft());
      const [receipt, tb] = await Promise.all([
        api.cards({ types: 'receipt', entryId: entry.seq }),
        api.cards({ types: 'trial_balance', ...monthOf(entry.date) }),
      ]);
      const ok = (r) => r.cards[0].card.checks.every((c) => c.pass);
      s.result = { entry, receiptOk: ok(receipt), trialOk: ok(tb) };
    } catch (e) {
      s.error = e.message;
    } finally {
      s.busy = false; draw();
    }
  }

  function again() {
    Object.assign(s, { phase: 1, amountText: '', typeId: null, memo: '', result: null, error: '' });
    draw();
  }

  /** Updates only the parts of phase 2 that depend on the amount, keeping focus in the input. */
  function drawAmountHints() {
    const m = amountMinor();
    const bad = s.amountText !== '' && !(m > 0);
    const input = root.querySelector('#cl-amount');
    input.setAttribute('aria-invalid', String(bad));
    root.querySelector('#cl-amount-hint').innerHTML = (bad ? '<p class="cl-error" role="alert">Type an amount like 250 or 1,250.50.</p>' : '')
      + (m > 0 ? `<p class="cl-muted">${esc(formatMoney(m))}</p>` : '');
    root.querySelector('#cl-next2').disabled = !(m > 0);
  }

  /** Updates the preview and the Record button in phase 3, keeping focus in the note. */
  function drawPreview() {
    const d = draft();
    root.querySelector('#cl-preview-wrap').innerHTML = d
      ? `<div class="cl-preview"><h3>This will be recorded as</h3><p class="cl-muted">${esc(s.date)} · ${esc(d.memo)}</p>${linesHtml(d.lines, name)}</div>`
      : '';
    root.querySelector('#cl-post').disabled = !d || s.busy;
    const t = type();
    root.querySelector('#cl-memo').placeholder = t ? t.label : 'What was it for?';
  }

  function draw() {
    if (s.result) {
      const r = s.result;
      root.innerHTML = `<section class="cl-card" aria-live="polite">
        <h2>Recorded</h2>
        <p>Entry <b>#${esc(r.entry.seq)}</b> on ${esc(r.entry.date)}: ${esc(r.entry.memo)}</p>
        ${linesHtml(r.entry.lines, name)}
        <ul class="cl-checks">
          <li class="${r.receiptOk ? 'cl-pass' : 'cl-fail'}">Receipt checks: ${r.receiptOk ? 'pass' : 'FAIL'}</li>
          <li class="${r.trialOk ? 'cl-pass' : 'cl-fail'}">Trial balance for the month: ${r.trialOk ? 'balanced' : 'NOT balanced'}</li>
        </ul>
        <div class="cl-actions"><button type="button" id="cl-again">Record another</button><a class="cl-link" href="#trace/${esc(r.entry.seq)}">Trace this amount</a></div>
      </section>`;
      root.querySelector('#cl-again').addEventListener('click', again);
      return;
    }

    const steps = ['When', 'How much', 'What is it'].map((label, i) => {
      const cls = s.phase === i + 1 ? 'cl-on' : s.phase > i + 1 ? 'cl-done' : '';
      return `<li class="${cls}"${s.phase === i + 1 ? ' aria-current="step"' : ''}><span class="cl-num">${i + 1}</span> ${esc(label)}</li>`;
    }).join('');

    let body = '';
    if (s.phase === 1) {
      body = `<form id="cl-f1"><label for="cl-date">When did it happen?</label><input id="cl-date" type="date" value="${esc(s.date)}" required>
        <div class="cl-actions"><button type="submit" id="cl-next1"${s.date ? '' : ' disabled'}>Next</button></div></form>`;
    } else if (s.phase === 2) {
      body = `<form id="cl-f2"><label for="cl-amount">How much? (pula)</label>
        <input id="cl-amount" inputmode="decimal" autocomplete="off" placeholder="e.g. 250.00" value="${esc(s.amountText)}" aria-invalid="false">
        <div id="cl-amount-hint"></div>
        <div class="cl-actions"><button type="button" class="cl-quiet" id="cl-back2">Back</button><button type="submit" id="cl-next2" disabled>Next</button></div></form>`;
    } else {
      const radios = types().map((t) => `<label class="cl-type ${t.id === s.typeId ? 'cl-picked' : ''}">
          <input type="radio" name="cl-type" value="${esc(t.id)}"${t.id === s.typeId ? ' checked' : ''}>
          <span class="cl-type-label">${esc(t.label)}</span><span class="cl-muted">${esc(t.hint)}</span></label>`).join('');
      body = `<div><fieldset><legend>What is it?</legend><div class="cl-types">${radios}</div></fieldset>
        <label for="cl-memo">Note (optional)</label><input id="cl-memo" value="${esc(s.memo)}">
        <div id="cl-preview-wrap"></div>
        ${s.error ? `<p class="cl-error" role="alert">${esc(s.error)}</p>` : ''}
        <div class="cl-actions"><button type="button" class="cl-quiet" id="cl-back3">Back</button><button type="button" id="cl-post">${s.busy ? 'Recording…' : 'Record it'}</button></div></div>`;
    }

    root.innerHTML = `<section class="cl-card"><ol class="cl-phases" aria-label="Steps">${steps}</ol>${body}
      ${s.phase !== 3 && s.error ? `<p class="cl-error" role="alert">${esc(s.error)}</p>` : ''}</section>`;

    if (s.phase === 1) {
      const input = root.querySelector('#cl-date');
      input.addEventListener('input', () => { s.date = input.value; root.querySelector('#cl-next1').disabled = !s.date; });
      root.querySelector('#cl-f1').addEventListener('submit', (e) => { e.preventDefault(); if (s.date) { s.phase = 2; draw(); } });
    } else if (s.phase === 2) {
      const input = root.querySelector('#cl-amount');
      input.addEventListener('input', () => { s.amountText = input.value; drawAmountHints(); });
      root.querySelector('#cl-back2').addEventListener('click', () => { s.phase = 1; draw(); });
      root.querySelector('#cl-f2').addEventListener('submit', (e) => { e.preventDefault(); if (amountMinor() > 0) { s.phase = 3; draw(); } });
      drawAmountHints();
    } else {
      for (const radio of root.querySelectorAll('input[name="cl-type"]')) {
        radio.addEventListener('change', () => { s.typeId = radio.value; draw(); });
      }
      const memo = root.querySelector('#cl-memo');
      memo.addEventListener('input', () => { s.memo = memo.value; drawPreview(); });
      root.querySelector('#cl-back3').addEventListener('click', () => { s.phase = 2; draw(); });
      root.querySelector('#cl-post').addEventListener('click', post);
      drawPreview();
    }
  }

  draw();
  api.accounts().then((r) => { s.chart = r.accounts; draw(); }).catch((e) => { s.error = `Could not load the accounts: ${e.message}`; draw(); });
}
