const API = 'api';

const state = {
  incomes: [],
  payments: [],
  summary: { totalCharityPKR: 0, totalSentPKR: 0, availablePKR: 0 },
  currentRate: null,
};

const $ = (sel) => document.querySelector(sel);
const fmtUSD = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPKR = (n) => 'Rs ' + Number(n).toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const fmtDate = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const todayISO = () => new Date().toISOString().slice(0, 10);

function showToast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => t.classList.remove('show'), 2400);
}

function setSyncStatus(online) {
  const dot = $('#syncDot');
  const label = $('#syncLabel');
  dot.classList.toggle('offline', !online);
  label.textContent = online ? 'Synced' : 'Offline';
}

/* ---------- Data loading ---------- */
async function loadAll() {
  try {
    const [incomes, payments, summary] = await Promise.all([
      fetch(`${API}/income.php`).then(r => r.json()),
      fetch(`${API}/payments.php`).then(r => r.json()),
      fetch(`${API}/summary.php`).then(r => r.json()),
    ]);
    state.incomes = incomes;
    state.payments = payments;
    state.summary = summary;
    setSyncStatus(true);
    render();
  } catch (e) {
    setSyncStatus(false);
    console.error(e);
  }
}

/* ---------- Render ---------- */
const TRASH_ICON = '<svg viewBox="0 0 24 24" fill="none"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function render() {
  const { availablePKR: available, totalCharityPKR: total, totalSentPKR: sent } = state.summary;
  $('#availableAmount').textContent = fmtPKR(available);
  $('#availableAmount').classList.toggle('negative', available < 0);
  $('#totalCharity').textContent = fmtPKR(total);
  $('#totalSent').textContent = fmtPKR(sent);

  const pct = total > 0 ? Math.min(100, (sent / total) * 100) : (sent > 0 ? 100 : 0);
  $('#givenProgress').style.width = pct + '%';
  $('#givenProgress').classList.toggle('over', available < 0);

  $('#incomeCount').textContent = state.incomes.length;
  $('#paymentCount').textContent = state.payments.length;

  const sumIncomeUSD = state.incomes.reduce((t, i) => t + Number(i.amountUSD), 0);
  $('#incomeList').innerHTML = state.incomes.length
    ? `<div class="table-wrap"><table class="entries">
        <thead><tr>
          <th>Date</th><th>Source</th><th class="num">Amount</th><th class="num">Share</th><th class="num">Rate</th><th class="num">Charity</th><th class="act"></th>
        </tr></thead>
        <tbody>${state.incomes.map(entry => `
          <tr>
            <td class="muted">${fmtDate(entry.date)}</td>
            <td class="name" title="${escapeHtml(entry.sourceName)}">${escapeHtml(entry.sourceName)}</td>
            <td class="num">${fmtUSD(entry.amountUSD)}</td>
            <td class="num"><span class="pct-tag">${Number(entry.charityPercent)}%</span></td>
            <td class="num muted">${Number(entry.exchangeRate).toFixed(2)}</td>
            <td class="num amt-plus">${fmtPKR(entry.charityPKR)}</td>
            <td class="act"><button class="row-delete" data-type="income" data-id="${entry.id}" title="Delete" aria-label="Delete">${TRASH_ICON}</button></td>
          </tr>`).join('')}
        </tbody>
        <tfoot><tr>
          <td colspan="2">Total</td><td class="num">${fmtUSD(sumIncomeUSD)}</td><td></td><td></td><td class="num amt-plus">${fmtPKR(total)}</td><td></td>
        </tr></tfoot>
      </table></div>`
    : '<div class="empty"><strong>No income yet</strong>Tap "Add income" to log your first payment.</div>';

  $('#paymentList').innerHTML = state.payments.length
    ? `<div class="table-wrap"><table class="entries">
        <thead><tr>
          <th>Date</th><th>Destination</th><th class="num">Amount</th><th class="act"></th>
        </tr></thead>
        <tbody>${state.payments.map(p => `
          <tr>
            <td class="muted">${fmtDate(p.date)}</td>
            <td class="name" title="${escapeHtml(p.destinationName)}">${escapeHtml(p.destinationName)}</td>
            <td class="num amt-minus">${fmtPKR(p.amountPKR)}</td>
            <td class="act"><button class="row-delete" data-type="payment" data-id="${p.id}" title="Delete" aria-label="Delete">${TRASH_ICON}</button></td>
          </tr>`).join('')}
        </tbody>
        <tfoot><tr>
          <td colspan="2">Total</td><td class="num amt-minus">${fmtPKR(sent)}</td><td></td>
        </tr></tfoot>
      </table></div>`
    : '<div class="empty"><strong>Nothing given yet</strong>Use "Send charity" when you donate.</div>';

  renderAnalytics();
}

/* ---------- Analytics (dates bucketed in Pakistan time) ---------- */
let anPeriod = 'thisWeek';
const DAY = 86400000;
const isoOf = (d) => d.toISOString().slice(0, 10);
const utcDate = (iso) => new Date(iso + 'T00:00:00Z');

function pktTodayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function periodRange(period) {
  const today = utcDate(pktTodayISO());
  const dow = (today.getUTCDay() + 6) % 7; // Monday = 0
  const weekStart = new Date(today - dow * DAY);
  const y = today.getUTCFullYear(), m = today.getUTCMonth();
  switch (period) {
    case 'lastWeek':  return { start: new Date(weekStart - 7 * DAY), end: new Date(weekStart - DAY), today };
    case 'thisMonth': return { start: new Date(Date.UTC(y, m, 1)), end: new Date(Date.UTC(y, m + 1, 0)), today };
    case 'lastMonth': return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 0)), today };
    case 'allTime': {
      const dates = [...state.incomes.map(i => i.date), ...state.payments.map(p => p.date)].sort();
      const first = dates.length && dates[0] < isoOf(today) ? utcDate(dates[0]) : today;
      const last = dates.length && dates[dates.length - 1] > isoOf(today) ? utcDate(dates[dates.length - 1]) : today;
      return { start: first, end: last, today };
    }
    default:          return { start: weekStart, end: new Date(+weekStart + 6 * DAY), today };
  }
}

const fmtShort = (n) => {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return String(Math.round(n));
};
const fmtDay = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function renderAnalytics() {
  const { start, end, today } = periodRange(anPeriod);
  const s = isoOf(start), e = isoOf(end);
  const inRange = (iso) => iso >= s && iso <= e;
  const incomes = state.incomes.filter(i => inRange(i.date));
  const payments = state.payments.filter(p => inRange(p.date));

  const recv = incomes.reduce((t, i) => t + Number(i.charityPKR), 0);
  const income = incomes.reduce((t, i) => t + Number(i.amountUSD) * Number(i.exchangeRate), 0);
  const send = payments.reduce((t, p) => t + Number(p.amountPKR), 0);

  $('#anRange').textContent = `${fmtDay(start)} – ${fmtDay(end)}`;
  $('#anRecv').textContent = fmtPKR(recv);
  $('#anRecvSub').textContent = incomes.length
    ? `from ${fmtPKR(income)} income · ${incomes.length} ${incomes.length === 1 ? 'entry' : 'entries'}`
    : 'No income in this period';
  $('#anSend').textContent = fmtPKR(send);
  $('#anSendSub').textContent = payments.length
    ? `${payments.length} ${payments.length === 1 ? 'payment' : 'payments'}`
    : 'Nothing sent in this period';

  if (!$('#anChart').hidden) drawChart(start, end, today, incomes, payments);
}

function drawChart(start, end, today, incomes, payments) {
  const days = Math.round((end - start) / DAY) + 1;
  const recvDaily = new Array(days).fill(0);
  const sendDaily = new Array(days).fill(0);
  const idx = (iso) => Math.round((utcDate(iso) - start) / DAY);
  incomes.forEach(i => { recvDaily[idx(i.date)] += Number(i.charityPKR); });
  payments.forEach(p => { sendDaily[idx(p.date)] += Number(p.amountPKR); });

  // Lines stop at today for the current period; past periods run the full length.
  const lastIdx = Math.min(days - 1, Math.round((today - start) / DAY));
  const cum = (arr) => { let t = 0; return arr.slice(0, lastIdx + 1).map(v => (t += v)); };
  const recvCum = cum(recvDaily), sendCum = cum(sendDaily);

  const W = 640, H = 240, padL = 44, padR = 12, padT = 12, padB = 28;
  const max = Math.max(1, ...recvCum, ...sendCum);
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const yMax = Math.ceil(max / step) * step;
  const x = (i) => padL + (days === 1 ? 0 : (i / (days - 1)) * (W - padL - padR));
  const y = (v) => padT + (1 - v / yMax) * (H - padT - padB);

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Receiving vs sending running totals">`;
  for (let g = 0; g <= 4; g++) {
    const v = (yMax / 4) * g, yy = y(v).toFixed(1);
    svg += `<line class="grid" x1="${padL}" x2="${W - padR}" y1="${yy}" y2="${yy}"/>`;
    svg += `<text class="axis-text" x="${padL - 8}" y="${+yy + 4}" text-anchor="end">${fmtShort(v)}</text>`;
  }
  const labelEvery = days <= 7 ? 1 : days <= 16 ? 3 : days <= 31 ? 5 : Math.ceil(days / 6);
  for (let i = 0; i < days; i++) {
    if (i % labelEvery !== 0 && i !== days - 1) continue;
    if (i !== days - 1 && labelEvery > 1 && days - 1 - i < labelEvery * 0.6) continue;
    const d = new Date(+start + i * DAY);
    const label = days <= 7 ? d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
      : days <= 31 ? d.getUTCDate()
      : fmtDay(d);
    svg += `<text class="axis-text" x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${label}</text>`;
  }
  if (lastIdx < days - 1 && lastIdx >= 0) {
    svg += `<line class="today" x1="${x(lastIdx)}" x2="${x(lastIdx)}" y1="${padT}" y2="${H - padB}"/>`;
  }
  if (lastIdx >= 0) {
    const path = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    svg += `<path class="area recv" d="${path(recvCum)}L${x(lastIdx)},${y(0)}L${x(0)},${y(0)}Z"/>`;
    svg += `<path class="line send" d="${path(sendCum)}"/>`;
    svg += `<path class="line recv" d="${path(recvCum)}"/>`;
    const dot = (arr, cls, daily, name) => arr.map((v, i) => daily[i]
      ? `<circle class="pt ${cls}" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4"><title>${name} ${fmtDay(new Date(+start + i * DAY))}: +${fmtPKR(daily[i])} (total ${fmtPKR(v)})</title></circle>`
      : '').join('');
    svg += dot(sendCum, 'send', sendDaily, 'Sending');
    svg += dot(recvCum, 'recv', recvDaily, 'Receiving');
  }
  svg += '</svg>';
  $('#anSvg').innerHTML = svg;
}

$('#periodTabs').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-period]');
  if (!btn) return;
  anPeriod = btn.dataset.period;
  document.querySelectorAll('#periodTabs button').forEach(b => b.classList.toggle('active', b === btn));
  renderAnalytics();
});

$('#anToggle').addEventListener('click', () => {
  const open = $('#anChart').hidden;
  $('#anChart').hidden = !open;
  $('#anToggle').setAttribute('aria-expanded', open);
  $('#anToggleLabel').textContent = open ? 'Hide graph' : 'Show graph';
  renderAnalytics();
});

/* ---------- Tabs ---------- */
document.querySelector('.tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (!tab) return;
  document.querySelectorAll('.tab').forEach(t => {
    const on = t === tab;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on);
  });
  document.querySelectorAll('.tab-panel').forEach(p => { p.hidden = p.dataset.panel !== tab.dataset.tab; });
});

function syncIncomeChips() {
  const v = parseFloat($('#incomePercent').value);
  document.querySelectorAll('#incomeQuickPercent button').forEach(b => {
    b.classList.toggle('active', parseFloat(b.dataset.pct) === v);
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/* ---------- Delete handling ---------- */
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('.row-delete');
  if (!btn) return;
  const { type, id } = btn.dataset;
  if (!confirm('Delete this entry?')) return;
  const endpoint = type === 'income' ? 'income.php' : 'payments.php';
  await fetch(`${API}/${endpoint}?id=${id}`, { method: 'DELETE' });
  showToast('Deleted');
  loadAll();
});

/* ---------- Modals ---------- */
function openModal(id) {
  $(id).classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeModal(id) {
  $(id).classList.remove('open');
  document.body.style.overflow = '';
}

let incomeCurrency = 'USD';

$('#currencyToggle').addEventListener('click', (e) => {
  const btn = e.target.closest('.ct-btn');
  if (!btn) return;
  incomeCurrency = btn.dataset.currency;
  document.querySelectorAll('.ct-btn').forEach(b => b.classList.toggle('active', b === btn));
  $('#incomeAmountPrefix').textContent = incomeCurrency;
  updateIncomePreview();
});

$('#fabIncome').addEventListener('click', () => {
  $('#incomeForm').reset();
  $('#incomeDate').value = todayISO();
  $('#incomePercent').value = 7;
  $('#incomeResult').hidden = true;
  incomeCurrency = 'USD';
  document.querySelectorAll('.ct-btn').forEach(b => b.classList.toggle('active', b.dataset.currency === 'USD'));
  $('#incomeAmountPrefix').textContent = 'USD';
  state.currentRate = null;
  updateIncomePreview();
  fetchRate();
  openModal('#incomeModal');
});
$('#incomeCancel').addEventListener('click', () => closeModal('#incomeModal'));
$('#incomeModal').addEventListener('click', (e) => { if (e.target.id === 'incomeModal') closeModal('#incomeModal'); });

$('#fabSend').addEventListener('click', () => {
  $('#paymentForm').reset();
  $('#paymentDate').value = todayISO();
  $('#paymentAvailable').textContent = fmtPKR(state.summary.availablePKR);
  $('#paymentWarn').classList.remove('show');
  document.querySelectorAll('#quickPercent button').forEach(b => b.classList.remove('active'));
  updatePaymentValidity();
  openModal('#paymentModal');
});
$('#paymentCancel').addEventListener('click', () => closeModal('#paymentModal'));
$('#paymentModal').addEventListener('click', (e) => { if (e.target.id === 'paymentModal') closeModal('#paymentModal'); });

/* ---------- Exchange rate ---------- */
async function fetchRate() {
  const pill = $('#ratePill');
  pill.classList.remove('error');
  pill.innerHTML = '<span class="dot loading"></span> Fetching live exchange rate...';
  try {
    const res = await fetch(`${API}/rate.php`);
    if (!res.ok) throw new Error('rate fetch failed');
    const data = await res.json();
    state.currentRate = data.rate;
    pill.innerHTML = `<span class="dot"></span> 1 USD = ${data.rate.toFixed(2)} PKR (live)`;
    updateIncomePreview();
  } catch (e) {
    pill.classList.add('error');
    pill.innerHTML = '<span class="dot"></span> Could not fetch live rate <button id="retryRate">Retry</button>';
    $('#retryRate').addEventListener('click', fetchRate);
    updateIncomePreview();
  }
}

/* ---------- Add Income form ---------- */
function updateIncomePreview() {
  const amountInput = parseFloat($('#incomeAmount').value) || 0;
  const percent = parseFloat($('#incomePercent').value) || 0;
  const name = $('#incomeSource').value.trim();
  const canSave = amountInput > 0 && name !== '' && percent > 0 && state.currentRate;
  $('#incomeSave').disabled = !canSave;

  $('#previewPercentLabel').textContent = percent || 0;
  syncIncomeChips();

  if (amountInput > 0 && state.currentRate && percent > 0) {
    const amountUSD = incomeCurrency === 'USD' ? amountInput : amountInput / state.currentRate;
    const amountPKR = incomeCurrency === 'USD' ? amountInput * state.currentRate : amountInput;
    const charityUSD = amountUSD * (percent / 100);
    const charityPKR = amountPKR * (percent / 100);

    $('#incomeResult').hidden = false;
    $('#previewBalanceUSD').textContent = fmtUSD(amountUSD);
    $('#previewBalancePKR').textContent = fmtPKR(amountPKR);
    $('#previewCharityUSD').textContent = fmtUSD(charityUSD);
    $('#previewCharityPKR').textContent = fmtPKR(charityPKR);
  } else {
    $('#incomeResult').hidden = true;
  }
}
$('#incomeAmount').addEventListener('input', updateIncomePreview);
$('#incomePercent').addEventListener('input', updateIncomePreview);
$('#incomeSource').addEventListener('input', updateIncomePreview);

$('#incomeQuickPercent').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-pct]');
  if (!btn) return;
  $('#incomePercent').value = btn.dataset.pct;
  updateIncomePreview();
});

$('#incomeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const sourceName = $('#incomeSource').value.trim();
  const date = $('#incomeDate').value;
  const amountInput = parseFloat($('#incomeAmount').value);
  const percent = parseFloat($('#incomePercent').value);

  if (!sourceName || !date || !amountInput || !percent || !state.currentRate) return;

  const amountUSD = incomeCurrency === 'USD' ? amountInput : amountInput / state.currentRate;

  $('#incomeSave').disabled = true;
  try {
    const res = await fetch(`${API}/income.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceName, date, amountUSD, exchangeRate: state.currentRate, charityPercent: percent }),
    });
    if (!res.ok) throw new Error((await res.json()).error || 'Failed to save');
    closeModal('#incomeModal');
    showToast('Income added');
    loadAll();
  } catch (err) {
    alert(err.message);
    $('#incomeSave').disabled = false;
  }
});

/* ---------- Send Charity form ---------- */
function updatePaymentValidity() {
  const amount = parseFloat($('#paymentAmount').value) || 0;
  const name = $('#paymentDestination').value.trim();
  // Going negative is allowed on purpose (paying out of pocket ahead of the
  // balance), so this is just a heads-up — it never blocks Save.
  const exceeds = amount > state.summary.availablePKR + 0.01;
  $('#paymentWarn').classList.toggle('show', exceeds && amount > 0);
  $('#paymentSave').disabled = !(amount > 0 && name !== '');
}
$('#paymentAmount').addEventListener('input', () => {
  document.querySelectorAll('#quickPercent button').forEach(b => b.classList.remove('active'));
  updatePaymentValidity();
});
$('#paymentDestination').addEventListener('input', updatePaymentValidity);

$('#quickPercent').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-pct]');
  if (!btn) return;
  const pct = parseFloat(btn.dataset.pct);
  const amount = Math.max(0, (state.summary.availablePKR * pct) / 100);
  $('#paymentAmount').value = amount.toFixed(2);
  document.querySelectorAll('#quickPercent button').forEach(b => b.classList.toggle('active', b === btn));
  updatePaymentValidity();
});

$('#paymentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const destinationName = $('#paymentDestination').value.trim();
  const date = $('#paymentDate').value;
  const amountPKR = parseFloat($('#paymentAmount').value);

  if (!destinationName || !date || !amountPKR) return;

  $('#paymentSave').disabled = true;
  try {
    const res = await fetch(`${API}/payments.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destinationName, date, amountPKR }),
    });
    if (!res.ok) throw new Error((await res.json()).error || 'Failed to save');
    closeModal('#paymentModal');
    showToast('Charity sent');
    loadAll();
  } catch (err) {
    alert(err.message);
    $('#paymentSave').disabled = false;
  }
});

/* ---------- Init ---------- */
loadAll();
setInterval(loadAll, 30000); // keep mobile/desktop in sync
