'use strict';

/* ---------- Kategorien & Regeln ---------- */
const CATS = [
  { id: 'lebensmittel', name: 'Nahrung', icon: '🛒', color: '#2a9d8f' },
  { id: 'restaurant', name: 'Essen gehen', icon: '🍽️', color: '#e76f51' },
  { id: 'klamotten', name: 'Klamotten', icon: '👕', color: '#c2185b' },
  { id: 'freizeit', name: 'Freizeit', icon: '🎟️', color: '#e09f3e' },
  { id: 'transport', name: 'Transport', icon: '🚆', color: '#457b9d' },
  { id: 'shopping', name: 'Shopping', icon: '🛍️', color: '#9b5de5' },
  { id: 'drogerie', name: 'Drogerie & Gesundheit', icon: '💊', color: '#d6408f' },
  { id: 'wohnen', name: 'Wohnen', icon: '🏠', color: '#6c757d' },
  { id: 'abos', name: 'Abos & Handy', icon: '📱', color: '#4361ee' },
  { id: 'bildung', name: 'Bildung', icon: '📚', color: '#6a994e' },
  { id: 'bargeld', name: 'Bargeld', icon: '🏧', color: '#8d99ae' },
  { id: 'sonstiges', name: 'Sonstiges', icon: '📦', color: '#adb5bd' },
  { id: 'investieren', name: 'Sparen & Investieren', icon: '📈', color: '#0d9488' },
  { id: 'einnahmen', name: 'Einnahmen', icon: '💶', color: '#2b9348' },
];
const CAT = Object.fromEntries(CATS.map(c => [c.id, c]));
// Investieren ist Vermögensumschichtung, keine Ausgabe → zählt nicht in Ausgaben/Budgets
const NOT_SPENDING = new Set(['einnahmen', 'investieren']);
const EXPENSE_CATS = CATS.filter(c => !NOT_SPENDING.has(c.id));

// Schlüsselwörter → Kategorie (ganze Wörter; Reihenfolge = Priorität)
const KW = {
  investieren: 'bitvavo|trade republic|traderepublic|scalable capital|scalable|coinbase|binance|kraken|bison|justtrade|sparplan|wertpapierkauf|tagesgeld',
  abos: 'netflix|spotify|disney plus|disney\\+|dazn|sky|youtube|apple\\.com|apple com|icloud|amazon prime|prime video|audible|telekom|vodafone|o2|telefonica|congstar|aldi talk|chatgpt|openai|adobe|microsoft|google one|google play',
  bargeld: 'geldautomat|bargeld|atm|auszahlung|bargeldauszahlung',
  lebensmittel: 'rewe|edeka|e center|lidl|aldi|aldi nord|aldi süd|netto|penny|kaufland|norma|tegut|globus|denns|alnatura|bio company|nahkauf|marktkauf|eurospar|getränke|getraenke|bäckerei|baeckerei|backwerk|kamps|metzgerei|flink|gorillas|picnic|späti|spaeti',
  restaurant: 'mcdonalds|mcdonald s|mc donalds|burger king|kfc|subway|starbucks|coffee|café|cafe|restaurant|pizzeria|pizza|döner|doener|kebab|sushi|lieferando|wolt|uber eats|mensa|cafeteria|imbiss|kneipe|vapiano|five guys|dean david|bistro|gastro',
  transport: 'bvg|db|db vertrieb|deutsche bahn|bahn|mvg|hvv|vbb|rmv|vvs|kvb|flixbus|flixtrain|uber|bolt|freenow|free now|lime|voi|miles|share now|shell|aral|esso|jet|totalenergies|agip|tankstelle|parken|parkhaus|apcoa|lufthansa|ryanair|easyjet|eurowings|deutschlandticket',
  drogerie: 'dm|dm drogerie|rossmann|müller|mueller|budni|apotheke|docmorris|shop apotheke|arzt|tierarzt|zahnarzt|zahnarzt|optik|fielmann',
  klamotten: 'zalando|h&m|h & m|zara|primark|about you|tk maxx|snipes|deichmann|kik|nike|adidas|puma|shein|c&a|c & a|uniqlo|bershka|pull&bear|pull & bear|mango|new yorker|peek & cloppenburg|p&c|breuninger|jack & jones|only|vinted|footlocker|foot locker|asos|weekday|cos|massimo dutti|stradivarius|tommy hilfiger|levis|esprit|s.oliver|bonprix|humana',
  shopping: 'amazon|amzn|ikea|media markt|mediamarkt|saturn|otto|ebay|decathlon|thalia|douglas|apple store|action|tedi|temu|paypal|tchibo|depot|søstrene grene|sostrene grene|flying tiger',
  freizeit: 'kino|cinema|cinemaxx|uci|eventim|ticketmaster|fitness|mcfit|urban sports|clever fit|gym|museum|theater|steam|playstation|nintendo|xbox|bowling|schwimmbad|bäderbetriebe',
  bildung: 'universität|universitaet|tu berlin|hochschule|semesterbeitrag|studierendenwerk|buchhandlung|hugendubel|udemy|coursera|copyshop',
  wohnen: 'miete|vattenfall|e on|eon|stadtwerke|strom|gasag|rundfunk|rundfunkbeitrag|haftpflicht|hausrat|bauhaus|obi|hornbach|toom',
};
const KEYWORDS = Object.entries(KW).map(([cat, list]) =>
  [cat, new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, 'u')]);
const INCOME_WORDS = /(?<!\p{L})(gehalt|lohn|bafög|bafoeg|kindergeld|stipendium)(?!\p{L})/u;
const simplify = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}&.+\s]/gu, ' ').replace(/\s+/g, ' ');

function normalizeMerchant(s) {
  return String(s || '').toLowerCase()
    .replace(/[^\p{L}\p{N}&.\s]/gu, ' ')
    .replace(/\b(gmbh|ag|kg|ohg|ug|e\.?k|co|sagt danke|filiale|fil|markt|se|inc|ltd)\b/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
// Schlüssel zum Lernen: die ersten zwei Wörter des Händlernamens
function merchantKey(s) { return normalizeMerchant(s).split(' ').slice(0, 2).join(' '); }

function categorize(merchant, amount, extra = '') {
  const key = merchantKey(merchant);
  if (key && state.rules[key]) return state.rules[key];
  const text = ' ' + simplify(merchant + ' ' + extra) + ' ';
  if (KEYWORDS[0][1].test(text)) return 'investieren'; // auch Auszahlungen von Bitvavo & Co.
  if (amount > 0 || INCOME_WORDS.test(text) && amount >= 0) return 'einnahmen';
  for (const [cat, re] of KEYWORDS) if (re.test(text)) return cat;
  return 'sonstiges';
}

/* ---------- Speicher ---------- */
const KEY = 'finanzapp.v1';
const emptyState = () => ({ tx: [], budgets: {}, goals: [], rules: {}, crypto: { holdings: [], prices: {}, pricesAt: 0 } });
function fromData(s) {
  const e = emptyState();
  return { tx: s.tx, budgets: s.budgets || {}, goals: s.goals || [], rules: s.rules || {},
           crypto: { ...e.crypto, ...(s.crypto || {}) } };
}
let state = load();
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.tx)) return fromData(s);
  } catch (e) { /* ignore */ }
  return emptyState();
}
function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

/* ---------- Hilfsfunktionen ---------- */
const $ = s => document.querySelector(s);
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const fmt = n => eur.format(n);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const round2 = n => Math.round(n * 100) / 100;

function parseAmount(v) {
  if (typeof v === 'number') return v;
  let s = String(v || '').replace(/\s|€|eur/gi, '').replace(/[^\d,.\-+]/g, '');
  const neg = s.includes('-');
  s = s.replace(/[+\-]/g, '');
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (lc > -1) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s);
  return isFinite(n) ? round2(neg ? -n : n) : NaN;
}
function parseDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---------- Monat ---------- */
let cur = new Date(); cur.setDate(1);
const monthKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const monthTx = () => state.tx.filter(t => t.date.startsWith(monthKey(cur)));
function spentByCat(txs) {
  const m = {};
  for (const t of txs) if (t.amount < 0 && !NOT_SPENDING.has(t.category)) m[t.category] = round2((m[t.category] || 0) - t.amount);
  return m;
}
const investedNet = txs => round2(-txs.filter(t => t.category === 'investieren').reduce((s, t) => s + t.amount, 0));

/* ---------- Rendering ---------- */
function txItem(t) {
  const c = CAT[t.category] || CAT.sonstiges;
  const src = t.source === 'apple-pay' ? '<span class="tag"> Pay</span>' : t.source === 'csv' ? '<span class="tag">CSV</span>' : '';
  return `<div class="item" data-id="${t.id}">
    <div class="ico" style="background:${c.color}22">${c.icon}</div>
    <div class="main"><b>${esc(t.merchant)}</b><small>${esc(c.name)}${src}</small></div>
    <div class="amt ${t.amount < 0 ? '' : 'pos'}">${fmt(t.amount)}</div></div>`;
}
const byDateDesc = (a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0);

function renderOverview() {
  const txs = monthTx();
  const inc = round2(txs.filter(t => t.amount > 0 && t.category !== 'investieren').reduce((s, t) => s + t.amount, 0));
  const out = round2(txs.filter(t => t.amount < 0 && t.category !== 'investieren').reduce((s, t) => s - t.amount, 0));
  const inv = investedNet(txs);
  $('#sumIn').textContent = fmt(inc);
  $('#sumOut').textContent = fmt(out);
  $('#sumBal').textContent = fmt(inc - out);
  $('#sumBal').className = inc - out < 0 ? 'neg' : 'pos';

  const spent = spentByCat(txs);
  const rows = Object.entries(spent).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map(r => r[1]));
  $('#catBars').innerHTML = rows.length ? rows.map(([id, v]) => {
    const c = CAT[id] || CAT.sonstiges;
    return `<div class="bar-row"><span class="lbl">${c.icon} ${esc(c.name)}</span><span class="val">${fmt(v)}</span>
      <div class="bar"><i style="width:${(v / max * 100).toFixed(1)}%;background:${c.color}"></i></div></div>`;
  }).join('') : '<div class="empty">Noch keine Ausgaben in diesem Monat</div>';

  $('#warnings').innerHTML = (typeof famOverviewHtml === 'function' ? famOverviewHtml() : '') + budgetAlerts(spent).map(a =>
    `<div class="alert ${a.over ? 'over' : 'warn'}">${a.over ? '⛔' : '⚠️'} ${esc(a.c.name)}: ${fmt(a.spent)} von ${fmt(a.budget)} (${Math.round(a.pct)} %)</div>`).join('')
    + (inv ? `<div class="alert info">📈 ${inv > 0 ? 'Investiert' : 'Aus Investments zurück'}: ${fmt(Math.abs(inv))} (zählt nicht als Ausgabe)</div>` : '');

  $('#recent').innerHTML = txs.length ? groupedTx(txs) : '<div class="empty">Tippe auf +, um eine Buchung anzulegen</div>';
}

// Buchungen nach Tag gruppiert
function groupedTx(txs) {
  let html = '', last = '';
  for (const t of [...txs].sort(byDateDesc)) {
    if (t.date !== last) {
      last = t.date;
      html += `<div class="day">${new Date(t.date + 'T12:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</div>`;
    }
    html += txItem(t);
  }
  return html;
}

function budgetAlerts(spent) {
  return EXPENSE_CATS.filter(c => state.budgets[c.id] > 0).map(c => {
    const s = spent[c.id] || 0, b = state.budgets[c.id];
    return { c, spent: s, budget: b, pct: s / b * 100, over: s > b };
  }).filter(a => a.pct >= 80);
}

function renderBudgets() {
  const spent = spentByCat(monthTx());
  $('#budgetList').innerHTML = EXPENSE_CATS.map(c => {
    const b = state.budgets[c.id] || 0, s = spent[c.id] || 0, pct = b ? s / b * 100 : 0;
    const cls = b && s > b ? 'over' : b && pct >= 80 ? 'near' : '';
    return `<div class="budget-row"><span>${c.icon} ${esc(c.name)}</span>
      <input data-budget="${c.id}" inputmode="decimal" placeholder="kein" value="${b ? String(b).replace('.', ',') : ''}">
      ${b ? `<div class="bar ${cls}"><i style="width:${Math.min(100, pct).toFixed(1)}%;background:${c.color}"></i></div>
      <small>${fmt(s)} von ${fmt(b)} · ${s > b ? `${fmt(s - b)} drüber` : `noch ${fmt(b - s)}`}</small>` : ''}</div>`;
  }).join('');
}

/* ---------- Krypto-Depot (öffentliche Bitvavo-Kurse, kein API-Schlüssel) ---------- */
async function fetchPrices() {
  const r = await fetch('https://api.bitvavo.com/v2/ticker/price');
  if (!r.ok) throw new Error('Bitvavo antwortet nicht (' + r.status + ')');
  const prices = {};
  for (const p of await r.json()) if (p.market && p.market.endsWith('-EUR') && p.price) prices[p.market.slice(0, -4)] = +p.price;
  state.crypto.prices = prices; state.crypto.pricesAt = Date.now(); save();
}
async function refreshPrices(quiet) {
  const btn = $('#cryptoRefresh');
  btn.disabled = true; btn.textContent = 'Lade Kurse …';
  try { await fetchPrices(); if (!quiet) toast('Kurse aktualisiert'); }
  catch (e) { toast('Kurse nicht geladen: ' + e.message); }
  btn.disabled = false; btn.textContent = '↻ Kurse aktualisieren';
  if (view === 'goals') renderCrypto();
}
function renderCrypto() {
  const { holdings, prices, pricesAt } = state.crypto;
  if (!holdings.length) { $('#cryptoList').innerHTML = '<p class="hint">Trag deine Coins ein – der Wert in € kommt live von Bitvavo.</p>'; return; }
  let total = 0, cost = 0, costKnown = true;
  const rows = holdings.map(h => {
    const p = prices[h.symbol], val = p != null ? h.amount * p : null;
    if (val != null) total += val;
    if (h.cost) cost += h.cost; else costKnown = false;
    const diff = val != null && h.cost ? val - h.cost : null;
    return `<div class="item" data-coin="${h.id}"><div class="ico">🪙</div>
      <div class="main"><b>${esc(h.symbol)}</b><small>${h.amount.toLocaleString('de-DE', { maximumFractionDigits: 8 })} × ${p != null ? fmt(p) : 'kein Kurs'}${diff != null ? ` · <span class="${diff < 0 ? 'neg' : 'pos'}">${diff >= 0 ? '+' : ''}${fmt(diff)}</span>` : ''}</small></div>
      <div class="amt">${val != null ? fmt(val) : '–'}</div></div>`;
  }).join('');
  const gain = costKnown && cost ? total - cost : null;
  $('#cryptoList').innerHTML = rows + `<div class="crypto-total"><span>Depotwert</span><span>${fmt(total)}</span></div>
    ${gain != null ? `<small class="${gain < 0 ? 'neg' : 'pos'}">${gain >= 0 ? '+' : ''}${fmt(gain)} (${(gain / cost * 100).toFixed(1).replace('.', ',')} %) seit Einzahlung</small><br>` : ''}
    <small class="hint">${pricesAt ? 'Kurse von ' + new Date(pricesAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'Noch keine Kurse geladen'}</small>`;
}

function renderGoals() {
  renderCrypto();
  if (state.crypto.holdings.length && Date.now() - state.crypto.pricesAt > 5 * 60e3) refreshPrices(true);
  $('#goalList').innerHTML = state.goals.map(g => {
    const pct = Math.min(100, g.saved / g.target * 100);
    let extra = '';
    if (g.deadline && g.saved < g.target) {
      const end = new Date(g.deadline + 'T12:00'), now = new Date();
      const months = Math.max(1, (end.getFullYear() - now.getFullYear()) * 12 + end.getMonth() - now.getMonth());
      extra = ` · ${fmt((g.target - g.saved) / months)} pro Monat bis ${end.toLocaleDateString('de-DE')}`;
    }
    return `<div class="card goal" data-goal="${g.id}">
      <h3>🐷 ${esc(g.name)}</h3>
      <div class="bar-row"><span class="lbl">${fmt(g.saved)} von ${fmt(g.target)}</span><span class="val">${Math.round(pct)} %</span>
      <div class="bar"><i style="width:${pct.toFixed(1)}%;background:var(--accent)"></i></div></div>
      <small class="hint">${g.saved >= g.target ? '🎉 Ziel erreicht!' : `Es fehlen ${fmt(g.target - g.saved)}`}${extra}</small>
      <div class="actions"><button data-act="add">+ Einzahlen</button><button data-act="sub">− Entnehmen</button><button data-act="del">Löschen</button></div>
    </div>`;
  }).join('') || '<p class="hint">Noch keine Sparziele.</p>';
}

function renderMore() {
  const base = location.origin + location.pathname;
  $('#shortcutUrl').textContent = `${base}?betrag=BETRAG&haendler=HAENDLER`;
  const rules = Object.entries(state.rules);
  $('#ruleList').innerHTML = rules.length ? rules.map(([k, c]) =>
    `<div class="item" data-rule="${esc(k)}"><div class="ico">${CAT[c]?.icon || '📦'}</div>
      <div class="main"><b>${esc(k)}</b><small>→ ${esc(CAT[c]?.name || c)}</small></div><div class="amt neg">✕</div></div>`).join('')
    : '<div class="empty">Noch nichts gelernt</div>';
}

const TITLES = { overview: 'Übersicht', budgets: 'Budgets', goals: 'Sparen', family: 'Familie', more: 'Mehr' };
let view = 'overview';
function render() {
  $('#monthLabel').textContent = cur.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  $('#title').textContent = TITLES[view];
  document.body.className = 'view-' + view;
  $('#monthNav').style.visibility = ['overview', 'budgets'].includes(view) ? 'visible' : 'hidden';
  ({ overview: renderOverview, budgets: renderBudgets, goals: renderGoals, more: renderMore,
     family: () => renderFamily() })[view]();
}

/* ---------- Buchung anlegen / bearbeiten ---------- */
const dlg = $('#txDialog'), form = $('#txForm');
form.category.innerHTML = CATS.map(c => `<option value="${c.id}">${c.icon} ${c.name}</option>`).join('');
let editing = null, catTouched = false;

function openTx(t) {
  editing = t || null; catTouched = !!t;
  $('#txDialogTitle').textContent = t ? 'Buchung bearbeiten' : 'Neue Buchung';
  form.kind.value = t && t.amount > 0 ? 'in' : 'out';
  form.amount.value = t ? String(Math.abs(t.amount)).replace('.', ',') : '';
  form.merchant.value = t ? t.merchant : '';
  form.category.value = t ? t.category : 'sonstiges';
  form.date.value = t ? t.date : today();
  form.note.value = t ? t.note || '' : '';
  $('#txDelete').style.display = t ? '' : 'none';
  const fs = typeof famSaved === 'function' && famSaved();
  $('#txShare').style.display = t && t.amount < 0 && fs ? '' : 'none';
  if (fs) $('#txShare').textContent = `👨‍👩‍👧 Mit ${fs.name} teilen${t && t.sharedFamily ? ' ✓' : ''}`;
  dlg.showModal();
}
form.merchant.addEventListener('input', () => {
  if (!catTouched) form.category.value = categorize(form.merchant.value, form.kind.value === 'in' ? 1 : -1);
});
form.addEventListener('change', e => {
  if (e.target.name === 'category') catTouched = true;
  if (e.target.name === 'kind' && !catTouched) form.category.value = categorize(form.merchant.value, form.kind.value === 'in' ? 1 : -1);
});
$('#txCancel').onclick = () => dlg.close();
$('#txShare').onclick = () => { if (editing) { const t = editing; dlg.close(); famShareTx(t).then(render); } };
$('#txDelete').onclick = () => {
  if (editing && confirm('Buchung löschen?')) {
    state.tx = state.tx.filter(t => t.id !== editing.id); save(); dlg.close(); render(); toast('Gelöscht');
  }
};
form.addEventListener('submit', e => {
  e.preventDefault();
  const a = Math.abs(parseAmount(form.amount.value));
  if (!a) { toast('Bitte einen gültigen Betrag eingeben'); return; }
  const amount = form.kind.value === 'in' ? a : -a;
  const data = { amount, merchant: form.merchant.value.trim(), category: form.category.value, date: form.date.value, note: form.note.value.trim() };
  if (editing) {
    const changedCat = editing.category !== data.category;
    Object.assign(editing, data);
    if (changedCat) learn(editing.merchant, data.category);
  } else {
    const t = { id: uid(), created: Date.now(), source: 'manuell', ...data };
    if (catTouched && categorize(t.merchant, t.amount) !== t.category) learn(t.merchant, t.category);
    state.tx.push(t);
    checkBudget(t);
  }
  save(); dlg.close(); render();
});

// Merkt sich Händler → Kategorie und sortiert vorhandene Buchungen dieses Händlers mit um
function learn(merchant, category) {
  const key = merchantKey(merchant);
  if (!key) return;
  state.rules[key] = category;
  let n = 0;
  for (const t of state.tx) if (merchantKey(t.merchant) === key && t.category !== category) { t.category = category; n++; }
  save();
  toast(`Gemerkt: „${key}“ → ${CAT[category].name}${n ? ` (${n} weitere umsortiert)` : ''}`);
}

function checkBudget(t) {
  if (t.amount >= 0) return;
  const b = state.budgets[t.category];
  if (!b) return;
  const s = spentByCat(state.tx.filter(x => x.date.slice(0, 7) === t.date.slice(0, 7)))[t.category] || 0;
  if (s > b) setTimeout(() => toast(`⛔ Budget ${CAT[t.category].name} überschritten: ${fmt(s)} / ${fmt(b)}`), 600);
  else if (s / b >= 0.8) setTimeout(() => toast(`⚠️ ${CAT[t.category].name}: ${Math.round(s / b * 100)} % vom Budget`), 600);
}

/* ---------- Apple Pay (Kurzbefehl) ---------- */
function handleIncoming() {
  const p = new URLSearchParams(location.search);
  if (!p.has('betrag')) return;
  history.replaceState(null, '', location.pathname);
  const raw = parseAmount(p.get('betrag'));
  const merchant = (p.get('haendler') || 'Unbekannt').trim().slice(0, 80) || 'Unbekannt';
  if (!raw) { toast('Betrag aus dem Kurzbefehl nicht erkannt'); return; }
  const amount = p.get('typ') === 'einnahme' ? Math.abs(raw) : -Math.abs(raw);
  const now = Date.now();
  if (state.tx.some(t => t.source === 'apple-pay' && t.merchant === merchant && t.amount === amount && now - (t.created || 0) < 120000)) {
    toast('Diese Zahlung ist schon erfasst'); return;
  }
  const t = { id: uid(), created: now, source: 'apple-pay', date: today(), amount, merchant,
              category: categorize(merchant, amount), note: p.get('karte') ? 'Karte: ' + p.get('karte').slice(0, 40) : '' };
  state.tx.push(t); save();
  cur = new Date(); cur.setDate(1);
  const box = $('#incoming');
  box.innerHTML = `<div class="incoming"><b>✅ ${fmt(-amount)} bei ${esc(merchant)}</b><br>einsortiert in <b>${esc(CAT[t.category].name)}</b>
    <select id="incCat">${CATS.map(c => `<option value="${c.id}" ${c.id === t.category ? 'selected' : ''}>${c.icon} ${c.name}</option>`).join('')}</select>
    <button id="incOk">OK</button> <button id="incShare" hidden>👨‍👩‍👧 Mit Familie teilen</button></div>`;
  $('#incCat').onchange = e => { t.category = e.target.value; learn(t.merchant, t.category); render(); };
  const fs = localStorage.getItem('finanzapp.family');
  if (fs) {
    $('#incShare').hidden = false;
    $('#incShare').onclick = () => famShareTx(t).then(() => { box.innerHTML = ''; render(); });
  }
  $('#incOk').onclick = () => { box.innerHTML = ''; };
  checkBudget(t);
}

/* ---------- CSV-Import (Sparkasse CSV-CAMT u. ä.) ---------- */
function parseCSV(text) {
  const first = text.split('\n')[0];
  const delim = first.split(';').length >= first.split(',').length ? ';' : ',';
  const rows = []; let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('windows-1252').decode(buf); }
}
function importCSV(text) {
  const rows = parseCSV(text.replace(/^﻿/, ''));
  const hi = rows.findIndex(r => r.some(h => /buchungstag|buchungsdatum|^datum/i.test(h)) && r.some(h => /betrag/i.test(h)));
  if (hi < 0) throw new Error('Keine Spalten „Buchungstag“ und „Betrag“ gefunden');
  const H = rows[hi].map(h => h.trim().toLowerCase());
  const col = (...res) => { for (const re of res) { const i = H.findIndex(h => re.test(h)); if (i > -1) return i; } return -1; };
  const iDate = col(/^buchungstag$/, /buchungstag|buchungsdatum/, /datum/);
  const iAmt = col(/^betrag$/, /betrag/);
  const iName = col(/beguenstigter|begünstigter|zahlungspflichtiger|empfänger|empfaenger|auftraggeber/, /^name/);
  const iPurp = col(/verwendungszweck/);
  const iText = col(/buchungstext/);
  let added = 0, dup = 0, bad = 0;
  for (const r of rows.slice(hi + 1)) {
    const date = parseDate(r[iDate]), amount = parseAmount(r[iAmt]);
    if (!date || !amount) { bad++; continue; }
    const purpose = iPurp > -1 ? r[iPurp] : '';
    let merchant = (iName > -1 && r[iName].trim()) || purpose || (iText > -1 ? r[iText] : '') || 'Unbekannt';
    merchant = merchant.replace(/\s+/g, ' ').trim().slice(0, 80);
    const isDup = state.tx.some(t => t.amount === amount && (
      (t.date === date && normalizeMerchant(t.merchant) === normalizeMerchant(merchant)) ||
      (t.source === 'apple-pay' && Math.abs(new Date(t.date) - new Date(date)) <= 4 * 864e5)));
    if (isDup) { dup++; continue; }
    state.tx.push({ id: uid(), created: Date.now(), source: 'csv', date, amount, merchant,
      category: categorize(merchant, amount, purpose + ' ' + (iText > -1 ? r[iText] : '')), note: purpose.slice(0, 140) });
    added++;
  }
  save();
  return { added, dup, bad };
}

/* ---------- Events ---------- */
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  view = b.dataset.view;
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  window.scrollTo(0, 0); render();
});
$('#prevMonth').onclick = () => { cur.setMonth(cur.getMonth() - 1); render(); };
$('#nextMonth').onclick = () => { cur.setMonth(cur.getMonth() + 1); render(); };
$('#addBtn').onclick = () => openTx();
document.addEventListener('click', e => {
  const it = e.target.closest('.item[data-id]');
  if (it) { const t = state.tx.find(x => x.id === it.dataset.id); if (t) openTx(t); }
  const rule = e.target.closest('.item[data-rule]');
  if (rule && confirm(`Zuordnung „${rule.dataset.rule}“ vergessen?`)) { delete state.rules[rule.dataset.rule]; save(); render(); }
  const coin = e.target.closest('.item[data-coin]');
  if (coin) {
    const h = state.crypto.holdings.find(x => x.id === coin.dataset.coin);
    if (h && confirm(`${h.symbol} aus dem Depot entfernen?`)) { state.crypto.holdings = state.crypto.holdings.filter(x => x !== h); save(); render(); }
  }
  const g = e.target.closest('.goal [data-act]');
  if (g) {
    const goal = state.goals.find(x => x.id === g.closest('.goal').dataset.goal);
    const act = g.dataset.act;
    if (act === 'del') { if (confirm(`Sparziel „${goal.name}“ löschen?`)) state.goals = state.goals.filter(x => x !== goal); }
    else {
      const v = Math.abs(parseAmount(prompt(act === 'add' ? 'Wie viel einzahlen (€)?' : 'Wie viel entnehmen (€)?') || ''));
      if (!v) return;
      goal.saved = round2(Math.max(0, goal.saved + (act === 'add' ? v : -v)));
      if (act === 'add' && goal.saved >= goal.target) toast('🎉 Sparziel erreicht!');
    }
    save(); render();
  }
});
$('#budgetList').addEventListener('change', e => {
  const id = e.target.dataset.budget; if (!id) return;
  const v = Math.abs(parseAmount(e.target.value));
  if (v) state.budgets[id] = v; else delete state.budgets[id];
  save(); render();
});
$('#goalForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target.elements, target = Math.abs(parseAmount(f['target'].value));
  if (!target) { toast('Bitte einen gültigen Zielbetrag eingeben'); return; }
  state.goals.push({ id: uid(), name: f['name'].value.trim(), target, saved: 0, deadline: f['deadline'].value || null });
  e.target.reset(); save(); render();
});
$('#cryptoRefresh').onclick = () => refreshPrices(false);
$('#cryptoForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target.elements;
  const symbol = f['symbol'].value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const amount = Math.abs(parseAmount(f['amount'].value));
  const cost = Math.abs(parseAmount(f['cost'].value)) || 0;
  if (!symbol || !amount) { toast('Bitte Coin und Menge angeben'); return; }
  if (!state.crypto.pricesAt) await refreshPrices(true);
  if (state.crypto.pricesAt && !(symbol in state.crypto.prices)) { toast(`${symbol} gibt es bei Bitvavo nicht in EUR`); return; }
  const ex = state.crypto.holdings.find(h => h.symbol === symbol);
  if (ex) { ex.amount += amount; ex.cost = round2((ex.cost || 0) + cost); }
  else state.crypto.holdings.push({ id: uid(), symbol, amount, cost });
  e.target.reset(); save(); render();
});
$('#copyUrl').onclick = async () => {
  try { await navigator.clipboard.writeText($('#shortcutUrl').textContent); toast('Kopiert'); }
  catch { toast('Kopieren nicht möglich – bitte markieren und kopieren'); }
};
$('#csvFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const r = importCSV(await readText(f));
    toast(`${r.added} importiert, ${r.dup} doppelt übersprungen${r.bad ? `, ${r.bad} unlesbar` : ''}`);
    render();
  } catch (err) { toast('Import fehlgeschlagen: ' + err.message); }
  e.target.value = '';
};
$('#exportBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `finanzen-backup-${today()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('#importFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const s = JSON.parse(await f.text());
    if (!Array.isArray(s.tx)) throw new Error('kein gültiges Backup');
    if (confirm('Backup laden? Die aktuellen Daten werden ersetzt.')) {
      state = fromData(s);
      save(); render(); toast('Backup geladen');
    }
  } catch (err) { toast('Fehler: ' + err.message); }
  e.target.value = '';
};
$('#wipeBtn').onclick = () => {
  if (confirm('Wirklich ALLE Daten löschen? Das kann nicht rückgängig gemacht werden.')) {
    state = emptyState(); save(); render(); toast('Alle Daten gelöscht');
  }
};

/* ---------- Start ---------- */
handleIncoming();
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
