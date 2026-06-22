'use strict';

/* =========================================================
   Telegram WebApp setup
   ========================================================= */
const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

function initTelegram(){
  if (!tg){
    // Plain-browser preview: follow OS color scheme instead.
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
    return;
  }
  tg.ready();
  tg.expand();
  applyTelegramTheme();
  tg.onEvent('themeChanged', applyTelegramTheme);
  tg.onEvent('viewportChanged', () => {
    document.documentElement.style.setProperty('--tg-viewport-stable-height', (tg.viewportStableHeight || window.innerHeight) + 'px');
  });
  if (tg.BackButton){
    tg.BackButton.onClick(closeTopSheet);
  }
}

function applyTelegramTheme(){
  if (!tg) return;
  const p = tg.themeParams || {};
  const root = document.documentElement;
  document.documentElement.setAttribute('data-theme', tg.colorScheme === 'dark' ? 'dark' : 'light');
  if (p.bg_color) root.style.setProperty('--bg', p.bg_color);
  if (p.secondary_bg_color) root.style.setProperty('--surface-soft', p.secondary_bg_color);
  if (p.bg_color) root.style.setProperty('--surface', p.bg_color);
  if (p.section_bg_color) root.style.setProperty('--surface', p.section_bg_color);
  if (p.text_color) root.style.setProperty('--text', p.text_color);
  if (p.hint_color) root.style.setProperty('--text-muted', p.hint_color);
  try{
    tg.setHeaderColor(tg.colorScheme === 'dark' ? '#0F1016' : '#F2F4F8');
    tg.setBackgroundColor(tg.colorScheme === 'dark' ? '#0F1016' : '#F2F4F8');
  }catch(e){ /* older client versions */ }
}

function haptic(type){
  if (!tg || !tg.HapticFeedback) return;
  try{
    if (type === 'success' || type === 'error' || type === 'warning'){
      tg.HapticFeedback.notificationOccurred(type);
    } else {
      tg.HapticFeedback.impactOccurred(type || 'light');
    }
  }catch(e){}
}

function confirmDialog(message, onYes){
  if (tg && tg.showConfirm){
    tg.showConfirm(message, (ok) => { if (ok) onYes(); });
  } else if (window.confirm(message)){
    onYes();
  }
}

/* =========================================================
   Categories
   ========================================================= */
const CATEGORIES = {
  expense: [
    { id:'food', name:'Еда', icon:'🍔', color:'#FF7A5C' },
    { id:'transport', name:'Транспорт', icon:'🚕', color:'#4DA8FF' },
    { id:'shopping', name:'Покупки', icon:'🛍️', color:'#8B7CF6' },
    { id:'home', name:'Жильё', icon:'🏠', color:'#FFB648' },
    { id:'fun', name:'Развлечения', icon:'🎮', color:'#FF8FC0' },
    { id:'health', name:'Здоровье', icon:'💊', color:'#36C9C6' },
    { id:'edu', name:'Образование', icon:'📚', color:'#A6D94A' },
    { id:'other_exp', name:'Другое', icon:'📦', color:'#9AA1B5' },
  ],
  income: [
    { id:'salary', name:'Зарплата', icon:'💰', color:'#18B98C' },
    { id:'freelance', name:'Подработка', icon:'💵', color:'#4DA8FF' },
    { id:'gift', name:'Подарок', icon:'🎁', color:'#FF8FC0' },
    { id:'other_inc', name:'Другое', icon:'📥', color:'#9AA1B5' },
  ]
};

function findCategory(type, id){
  const list = CATEGORIES[type] || [];
  return list.find(c => c.id === id) || list[list.length - 1];
}

const CURRENCIES = ['₽','$','€','₸','₴','£'];

/* =========================================================
   State & storage
   ========================================================= */
const STORAGE_KEY = 'finance_tracker_v1';

let state = {
  transactions: [],     // {id, type, amount, categoryId, note, date('YYYY-MM-DD')}
  currency: '₽',
  period: 'week',
  donutMode: 'expense',
};

function loadState(){
  return new Promise((resolve) => {
    let local = null;
    try{ local = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); }catch(e){}

    if (tg && tg.CloudStorage){
      tg.CloudStorage.getItem(STORAGE_KEY, (err, value) => {
        if (!err && value){
          try{
            const cloud = JSON.parse(value);
            resolve(cloud);
            return;
          }catch(e){}
        }
        resolve(local);
      });
    } else {
      resolve(local);
    }
  });
}

function saveState(){
  const payload = JSON.stringify({
    transactions: state.transactions,
    currency: state.currency,
  });
  try{ localStorage.setItem(STORAGE_KEY, payload); }catch(e){}
  if (tg && tg.CloudStorage && payload.length < 4000){
    try{ tg.CloudStorage.setItem(STORAGE_KEY, payload, () => {}); }catch(e){}
  }
}

/* =========================================================
   Utilities
   ========================================================= */
function uid(){
  return (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
}

function formatMoney(value){
  const rounded = Math.round(value);
  const str = Math.abs(rounded).toLocaleString('ru-RU');
  return str + ' ' + state.currency;
}

function todayISO(){
  const d = new Date();
  return toISO(d);
}
function toISO(d){
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function parseISO(s){
  const [y,m,d] = s.split('-').map(Number);
  return new Date(y, m-1, d);
}

const MONTHS_GEN = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const MONTHS_SHORT = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];
const DOW_SHORT = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];

function formatDateHeader(iso){
  const d = parseISO(iso);
  const t = parseISO(todayISO());
  const diffDays = Math.round((t - d) / 86400000);
  if (diffDays === 0) return 'Сегодня';
  if (diffDays === 1) return 'Вчера';
  return d.getDate() + ' ' + MONTHS_GEN[d.getMonth()];
}

/* Returns [startDate, endDate] (inclusive, Date objects at midnight) for the active period */
function getPeriodRange(period){
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'week'){
    const start = new Date(todayMidnight);
    start.setDate(start.getDate() - 6);
    return [start, todayMidnight];
  }
  if (period === 'month'){
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return [start, todayMidnight];
  }
  if (period === 'year'){
    const start = new Date(now.getFullYear(), 0, 1);
    return [start, todayMidnight];
  }
  return [null, null]; // 'all'
}

function getFilteredTransactions(period){
  const [start, end] = getPeriodRange(period);
  if (!start) return state.transactions.slice();
  return state.transactions.filter(tx => {
    const d = parseISO(tx.date);
    return d >= start && d <= end;
  });
}

/* =========================================================
   DOM refs
   ========================================================= */
const $ = (id) => document.getElementById(id);
const heroAmount = $('heroAmount'), heroIncome = $('heroIncome'), heroExpense = $('heroExpense');
const donutSvg = $('donutSvg'), donutAmount = $('donutAmount'), donutLabel = $('donutLabel');
const legendEl = $('legend'), donutEmpty = $('donutEmpty'), donutSection = $('donutSection');
const trendChart = $('trendChart'), trendCaption = $('trendCaption');
const txList = $('txList'), listEmpty = $('listEmpty');
const toastEl = $('toast');

/* =========================================================
   Render: Hero
   ========================================================= */
let lastBalanceShown = 0;
function renderHero(filtered){
  let income = 0, expense = 0;
  filtered.forEach(tx => { if (tx.type === 'income') income += tx.amount; else expense += tx.amount; });
  const balance = state.transactions.reduce((s,tx) => s + (tx.type === 'income' ? tx.amount : -tx.amount), 0);

  heroIncome.textContent = '+' + formatMoney(income);
  heroExpense.textContent = '−' + formatMoney(expense);
  animateCount(heroAmount, lastBalanceShown, balance, (v) => (v < 0 ? '−' : '') + formatMoney(Math.abs(v)));
  lastBalanceShown = balance;
}

function animateCount(el, from, to, formatter){
  const duration = 500;
  const startTime = performance.now();
  function step(now){
    const t = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const value = from + (to - from) * eased;
    el.textContent = formatter(value);
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

/* =========================================================
   Render: Donut tracker
   ========================================================= */
function polarToCartesian(cx, cy, r, angleDeg){
  const a = (angleDeg) * Math.PI / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}
function describeArc(cx, cy, r, startAngle, endAngle){
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = (endAngle - startAngle) <= 180 ? 0 : 1;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

let donutAnimFrame = null;
function renderDonut(filtered){
  const mode = state.donutMode;
  const cats = CATEGORIES[mode];
  const txs = filtered.filter(tx => tx.type === mode);
  const total = txs.reduce((s,tx) => s + tx.amount, 0);

  donutLabel.textContent = mode === 'expense' ? 'расходов' : 'доходов';
  donutAmount.textContent = formatMoney(total);

  if (total <= 0){
    donutSection.hidden = true;
    donutEmpty.hidden = false;
    return;
  }
  donutSection.hidden = false;
  donutEmpty.hidden = true;

  const sums = {};
  txs.forEach(tx => { sums[tx.categoryId] = (sums[tx.categoryId] || 0) + tx.amount; });
  const segments = cats
    .map(c => ({ cat: c, amount: sums[c.id] || 0 }))
    .filter(s => s.amount > 0)
    .sort((a,b) => b.amount - a.amount);

  const cx = 100, cy = 100, r = 80, stroke = 22;
  const gapDeg = segments.length > 1 ? 5 : 0;
  let cumulative = 0;
  const targets = segments.map(s => {
    const sweep = (s.amount / total) * (360 - gapDeg * segments.length);
    const seg = { cat: s.cat, amount: s.amount, start: cumulative, end: cumulative + sweep };
    cumulative += sweep + gapDeg;
    return seg;
  });

  if (donutAnimFrame) cancelAnimationFrame(donutAnimFrame);
  donutSvg.innerHTML = `<circle class="donut-track" cx="${cx}" cy="${cy}" r="${r}" stroke-width="${stroke}"></circle>`;
  const paths = targets.map(seg => {
    const el = document.createElementNS('http://www.w3.org/2000/svg','path');
    el.setAttribute('class','donut-seg');
    el.setAttribute('stroke', seg.cat.color);
    el.setAttribute('stroke-width', stroke);
    el.dataset.catId = seg.cat.id;
    donutSvg.appendChild(el);
    return { el, seg };
  });

  const start = performance.now();
  const duration = 650;
  function frame(now){
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    paths.forEach(({el, seg}) => {
      const end = seg.start + (seg.end - seg.start) * eased;
      el.setAttribute('d', describeArc(cx, cy, r, seg.start + 0.001, Math.max(seg.start + 0.5, end)));
    });
    if (t < 1) donutAnimFrame = requestAnimationFrame(frame);
  }
  donutAnimFrame = requestAnimationFrame(frame);

  renderLegend(targets, total);
}

function renderLegend(targets, total){
  legendEl.innerHTML = '';
  targets.forEach(({cat, amount}) => {
    const pct = Math.round((amount / total) * 100);
    const row = document.createElement('div');
    row.className = 'legend-row';
    row.dataset.catId = cat.id;
    row.innerHTML = `
      <div class="legend-icon" style="background:${cat.color}22;color:${cat.color}">${cat.icon}</div>
      <div class="legend-body">
        <div class="legend-top">
          <span class="legend-name">${cat.name}</span>
          <span class="legend-amount">${formatMoney(amount)}</span>
        </div>
        <div class="legend-bar-track"><div class="legend-bar-fill" style="width:0%;background:${cat.color}"></div></div>
        <span class="legend-pct">${pct}%</span>
      </div>`;
    legendEl.appendChild(row);
    requestAnimationFrame(() => {
      const fill = row.querySelector('.legend-bar-fill');
      fill.style.width = pct + '%';
    });
    row.addEventListener('click', () => highlightCategory(cat.id));
  });
}

function highlightCategory(catId){
  const segs = donutSvg.querySelectorAll('.donut-seg');
  const rows = legendEl.querySelectorAll('.legend-row');
  const alreadyDim = [...segs].some(s => s.classList.contains('dim'));
  segs.forEach(s => s.classList.toggle('dim', !alreadyDim && s.dataset.catId !== catId));
  rows.forEach(r => r.classList.toggle('dim', !alreadyDim && r.dataset.catId !== catId));
  if (alreadyDim){
    segs.forEach(s => s.classList.remove('dim'));
    rows.forEach(r => r.classList.remove('dim'));
  }
}

/* =========================================================
   Render: Trend chart
   ========================================================= */
function getBuckets(period){
  const buckets = [];
  const today = new Date();
  if (period === 'week'){
    for (let i = 6; i >= 0; i--){
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      buckets.push({ label: DOW_SHORT[d.getDay()], match: (tx) => tx.date === toISO(d), key: toISO(d), full: d.getDate()+' '+MONTHS_GEN[d.getMonth()] });
    }
  } else if (period === 'month'){
    for (let day = 1; day <= today.getDate(); day++){
      const d = new Date(today.getFullYear(), today.getMonth(), day);
      buckets.push({ label: String(day), match: (tx) => tx.date === toISO(d), key: toISO(d), full: day+' '+MONTHS_GEN[d.getMonth()] });
    }
  } else if (period === 'year'){
    for (let m = 0; m <= today.getMonth(); m++){
      buckets.push({
        label: MONTHS_SHORT[m],
        match: (tx) => { const d = parseISO(tx.date); return d.getFullYear() === today.getFullYear() && d.getMonth() === m; },
        key: 'y'+m, full: MONTHS_SHORT[m]
      });
    }
  } else { // all
    if (state.transactions.length === 0) return [];
    const sorted = state.transactions.slice().sort((a,b) => a.date.localeCompare(b.date));
    const first = parseISO(sorted[0].date);
    let cursor = new Date(first.getFullYear(), first.getMonth(), 1);
    const end = new Date(today.getFullYear(), today.getMonth(), 1);
    while (cursor <= end){
      const y = cursor.getFullYear(), m = cursor.getMonth();
      buckets.push({
        label: MONTHS_SHORT[m] + (y !== today.getFullYear() ? " '" + String(y).slice(2) : ''),
        match: (tx) => { const d = parseISO(tx.date); return d.getFullYear() === y && d.getMonth() === m; },
        key: y+'-'+m, full: MONTHS_SHORT[m]+' '+y
      });
      cursor.setMonth(cursor.getMonth()+1);
    }
  }
  return buckets;
}

function renderTrend(period){
  const buckets = getBuckets(period);
  trendChart.innerHTML = '';
  trendCaption.textContent = 'Доходы и расходы';

  if (buckets.length === 0){
    trendChart.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:0 4px;">Нет данных</div>';
    return;
  }

  const sums = buckets.map(b => {
    let income = 0, expense = 0;
    state.transactions.forEach(tx => {
      if (b.match(tx)){ if (tx.type === 'income') income += tx.amount; else expense += tx.amount; }
    });
    return { ...b, income, expense };
  });

  const maxVal = Math.max(1, ...sums.map(s => Math.max(s.income, s.expense)));
  const maxBarH = 50;

  sums.forEach(s => {
    const col = document.createElement('div');
    col.className = 'trend-col';
    const incH = Math.round((s.income / maxVal) * maxBarH);
    const expH = Math.round((s.expense / maxVal) * maxBarH);
    col.innerHTML = `
      <div class="trend-bars">
        <div class="trend-bar-income" style="height:0px;" data-h="${incH}"></div>
        <div class="trend-baseline"></div>
        <div class="trend-bar-expense" style="height:0px;" data-h="${expH}"></div>
      </div>
      <span class="trend-label">${s.label}</span>`;
    col.addEventListener('click', () => {
      trendCaption.textContent = `${s.full}: +${formatMoney(s.income)} / −${formatMoney(s.expense)}`;
      trendChart.querySelectorAll('.trend-col').forEach(c => c.classList.remove('active'));
      col.classList.add('active');
    });
    trendChart.appendChild(col);
  });

  requestAnimationFrame(() => {
    trendChart.querySelectorAll('.trend-bar-income').forEach(el => { el.style.height = el.dataset.h + 'px'; });
    trendChart.querySelectorAll('.trend-bar-expense').forEach(el => { el.style.height = el.dataset.h + 'px'; });
  });

  trendChart.parentElement.scrollLeft = trendChart.scrollWidth;
}

/* =========================================================
   Render: Transaction list
   ========================================================= */
function renderList(filtered){
  txList.innerHTML = '';
  if (filtered.length === 0){
    listEmpty.hidden = false;
    return;
  }
  listEmpty.hidden = true;

  const sorted = filtered.slice().sort((a,b) => (b.date + b.id).localeCompare(a.date + a.id));
  let currentHeader = null;
  sorted.forEach(tx => {
    const header = formatDateHeader(tx.date);
    if (header !== currentHeader){
      currentHeader = header;
      const h = document.createElement('div');
      h.className = 'tx-date-header';
      h.textContent = header;
      txList.appendChild(h);
    }
    const cat = findCategory(tx.type, tx.categoryId);
    const row = document.createElement('div');
    row.className = 'tx-row';
    row.innerHTML = `
      <div class="tx-icon" style="background:${cat.color}22;color:${cat.color}">${cat.icon}</div>
      <div class="tx-info">
        <div class="tx-name">${cat.name}</div>
        ${tx.note ? `<div class="tx-note">${escapeHtml(tx.note)}</div>` : ''}
      </div>
      <div class="tx-right">
        <div class="tx-amount ${tx.type}">${tx.type === 'income' ? '+' : '−'}${formatMoney(tx.amount)}</div>
      </div>`;
    row.addEventListener('click', () => openTxSheet(tx));
    txList.appendChild(row);
  });
}

function escapeHtml(s){
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

/* =========================================================
   Render: all
   ========================================================= */
function renderAll(){
  const filtered = getFilteredTransactions(state.period);
  renderHero(filtered);
  renderDonut(filtered);
  renderTrend(state.period);
  renderList(filtered);
}

/* =========================================================
   Period switch
   ========================================================= */
$('periodSwitch').addEventListener('click', (e) => {
  const btn = e.target.closest('.period-pill');
  if (!btn) return;
  haptic('light');
  document.querySelectorAll('.period-pill').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.period = btn.dataset.period;
  renderAll();
});

$('donutSwitch').addEventListener('click', (e) => {
  const btn = e.target.closest('.mini-pill');
  if (!btn) return;
  haptic('light');
  document.querySelectorAll('#donutSwitch .mini-pill').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.donutMode = btn.dataset.mode;
  renderDonut(getFilteredTransactions(state.period));
});

/* =========================================================
   Add / edit transaction sheet
   ========================================================= */
const txBackdrop = $('txBackdrop'), txSheet = $('txSheet');
const typeSwitch = $('typeSwitch'), amountInput = $('amountInput'), amountCurrency = $('amountCurrency');
const categoryGrid = $('categoryGrid'), noteInput = $('noteInput'), dateInput = $('dateInput');
const saveTxBtn = $('saveTxBtn'), deleteTxBtn = $('deleteTxBtn');

let editingTx = null;
let sheetType = 'expense';
let selectedCatId = null;

function renderCategoryGrid(){
  categoryGrid.innerHTML = '';
  CATEGORIES[sheetType].forEach(cat => {
    const btn = document.createElement('button');
    btn.className = 'cat-btn' + (cat.id === selectedCatId ? ' selected' : '');
    btn.type = 'button';
    btn.innerHTML = `<span class="cat-emoji" style="background:${cat.color}22">${cat.icon}</span><span class="cat-name">${cat.name}</span>`;
    btn.addEventListener('click', () => {
      selectedCatId = cat.id;
      haptic('light');
      renderCategoryGrid();
      updateSaveEnabled();
    });
    categoryGrid.appendChild(btn);
  });
}

function setSheetType(type){
  sheetType = type;
  document.querySelectorAll('#typeSwitch .type-pill').forEach(b => b.classList.toggle('active', b.dataset.type === type));
  if (!CATEGORIES[type].some(c => c.id === selectedCatId)) selectedCatId = null;
  renderCategoryGrid();
  updateSaveEnabled();
}

typeSwitch.addEventListener('click', (e) => {
  const btn = e.target.closest('.type-pill');
  if (!btn) return;
  haptic('light');
  setSheetType(btn.dataset.type);
});

function updateSaveEnabled(){
  const amt = parseFloat(amountInput.value);
  saveTxBtn.disabled = !(amt > 0 && selectedCatId);
}
amountInput.addEventListener('input', updateSaveEnabled);

function openTxSheet(tx){
  editingTx = tx || null;
  if (tx){
    sheetType = tx.type;
    selectedCatId = tx.categoryId;
    amountInput.value = tx.amount;
    noteInput.value = tx.note || '';
    dateInput.value = tx.date;
    deleteTxBtn.hidden = false;
  } else {
    sheetType = 'expense';
    selectedCatId = null;
    amountInput.value = '';
    noteInput.value = '';
    dateInput.value = todayISO();
    deleteTxBtn.hidden = true;
  }
  amountCurrency.textContent = state.currency;
  document.querySelectorAll('#typeSwitch .type-pill').forEach(b => b.classList.toggle('active', b.dataset.type === sheetType));
  renderCategoryGrid();
  updateSaveEnabled();
  openSheet(txSheet, txBackdrop);
  if (!tx) setTimeout(() => amountInput.focus(), 250);
}

saveTxBtn.addEventListener('click', () => {
  const amount = parseFloat(amountInput.value);
  if (!(amount > 0) || !selectedCatId) return;
  if (editingTx){
    editingTx.type = sheetType;
    editingTx.amount = amount;
    editingTx.categoryId = selectedCatId;
    editingTx.note = noteInput.value.trim();
    editingTx.date = dateInput.value || todayISO();
  } else {
    state.transactions.push({
      id: uid(),
      type: sheetType,
      amount,
      categoryId: selectedCatId,
      note: noteInput.value.trim(),
      date: dateInput.value || todayISO(),
    });
  }
  saveState();
  haptic('success');
  showToast(editingTx ? 'Изменения сохранены' : 'Операция добавлена');
  closeSheet(txSheet, txBackdrop);
  renderAll();
});

deleteTxBtn.addEventListener('click', () => {
  confirmDialog('Удалить эту операцию?', () => {
    state.transactions = state.transactions.filter(t => t.id !== editingTx.id);
    saveState();
    haptic('warning');
    showToast('Операция удалена');
    closeSheet(txSheet, txBackdrop);
    renderAll();
  });
});

$('fabBtn').addEventListener('click', () => { haptic('medium'); openTxSheet(null); });
$('emptyAddBtn').addEventListener('click', () => openTxSheet(null));

/* =========================================================
   Settings sheet
   ========================================================= */
const settingsBackdrop = $('settingsBackdrop'), settingsSheet = $('settingsSheet');
const currencyGrid = $('currencyGrid');

function renderCurrencyGrid(){
  currencyGrid.innerHTML = '';
  CURRENCIES.forEach(c => {
    const chip = document.createElement('button');
    chip.className = 'currency-chip' + (c === state.currency ? ' selected' : '');
    chip.textContent = c;
    chip.addEventListener('click', () => {
      state.currency = c;
      saveState();
      haptic('light');
      renderCurrencyGrid();
      renderAll();
    });
    currencyGrid.appendChild(chip);
  });
}

$('settingsBtn').addEventListener('click', () => {
  renderCurrencyGrid();
  openSheet(settingsSheet, settingsBackdrop);
});

$('resetBtn').addEventListener('click', () => {
  confirmDialog('Удалить все операции без возможности восстановления?', () => {
    state.transactions = [];
    saveState();
    haptic('warning');
    showToast('Данные очищены');
    closeSheet(settingsSheet, settingsBackdrop);
    renderAll();
  });
});

/* =========================================================
   Generic sheet open/close (+ Telegram BackButton wiring)
   ========================================================= */
let openSheets = [];

function openSheet(sheetEl, backdropEl){
  backdropEl.classList.add('open');
  sheetEl.classList.add('open');
  openSheets.push({ sheetEl, backdropEl });
  if (tg && tg.BackButton){
    tg.BackButton.show();
  }
}
function closeSheet(sheetEl, backdropEl){
  backdropEl.classList.remove('open');
  sheetEl.classList.remove('open');
  openSheets = openSheets.filter(s => s.sheetEl !== sheetEl);
  if (openSheets.length === 0 && tg && tg.BackButton){
    tg.BackButton.hide();
  }
}
function closeTopSheet(){
  const top = openSheets[openSheets.length - 1];
  if (top) closeSheet(top.sheetEl, top.backdropEl);
}

txBackdrop.addEventListener('click', () => closeSheet(txSheet, txBackdrop));
settingsBackdrop.addEventListener('click', () => closeSheet(settingsSheet, settingsBackdrop));

/* =========================================================
   Toast
   ========================================================= */
let toastTimer = null;
function showToast(msg){
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

/* =========================================================
   Boot
   ========================================================= */
async function boot(){
  initTelegram();
  const loaded = await loadState();
  if (loaded){
    state.transactions = Array.isArray(loaded.transactions) ? loaded.transactions : [];
    state.currency = loaded.currency || '₽';
  }
  lastBalanceShown = state.transactions.reduce((s,tx) => s + (tx.type === 'income' ? tx.amount : -tx.amount), 0);
  renderAll();
}

boot();
