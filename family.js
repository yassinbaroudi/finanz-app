'use strict';
/* ---------- Familienkonto: gemeinsame Ausgaben, Aufteilung nach Einkommen (Supabase) ---------- */
const FAM_KEY = 'finanzapp.family', NAME_KEY = 'finanzapp.myname';
const STATUS_KEY = 'finanzapp.famstatus';
const fam = { sb: null, me: null, hh: null, members: [], incomes: [], all: [], settlements: [],
              loading: false, error: '', loaded: false, pendingCode: '' };

const famConfigured = () => !!(window.FINANZ_CONFIG && FINANZ_CONFIG.supabaseUrl && FINANZ_CONFIG.supabaseKey);
const famSaved = () => { try { return JSON.parse(localStorage.getItem(FAM_KEY)); } catch { return null; } };
const inviteUrl = code => `${location.origin}${location.pathname}?einladung=${encodeURIComponent(code)}`;

async function famInit() {
  if (!famConfigured()) throw new Error('Familienkonto ist noch nicht eingerichtet');
  if (!window.supabase) throw new Error('Keine Verbindung (Supabase nicht geladen) – bist du online?');
  if (!fam.sb) fam.sb = supabase.createClient(FINANZ_CONFIG.supabaseUrl, FINANZ_CONFIG.supabaseKey);
  if (!fam.me) {
    let { data: { session } } = await fam.sb.auth.getSession();
    if (!session) {
      const { data, error } = await fam.sb.auth.signInAnonymously();
      if (error) throw error;
      session = data.session;
    }
    fam.me = session.user.id;
  }
}
const check = r => { if (r.error) throw r.error; return r.data; };

async function famLoad() {
  if (fam.loading) return;
  fam.loading = true; fam.error = ''; if (view === 'family') renderFamily();
  try {
    await famInit();
    const mem = check(await fam.sb.from('members').select('household_id').eq('user_id', fam.me));
    if (!mem.length) { fam.hh = null; localStorage.removeItem(FAM_KEY); localStorage.removeItem(STATUS_KEY); }
    else {
      const saved = famSaved();
      const id = saved && mem.some(m => m.household_id === saved.id) ? saved.id : mem[0].household_id;
      const [h, m, i, e, s] = await Promise.all([
        fam.sb.from('households').select('*').eq('id', id).single(),
        fam.sb.from('members').select('*').eq('household_id', id).order('joined_at'),
        fam.sb.from('incomes').select('*').eq('household_id', id),
        fam.sb.from('shared_expenses').select('*').eq('household_id', id)
          .order('date', { ascending: false }).order('created_at', { ascending: false }),
        fam.sb.from('settlements').select('*').eq('household_id', id).order('date', { ascending: false }),
      ]);
      fam.hh = check(h); fam.members = check(m); fam.incomes = check(i); fam.all = check(e); fam.settlements = check(s);
      localStorage.setItem(FAM_KEY, JSON.stringify({ id: fam.hh.id, name: fam.hh.name }));
      saveStatus();
    }
    fam.loaded = true;
  } catch (err) { fam.error = err.message || String(err); }
  fam.loading = false;
  if (view === 'family') renderFamily();
  if (view === 'overview') render();
}

/* ---------- Rechnen ---------- */
// Einkommen gilt ab dem eingetragenen Monat, bis ein neuer Eintrag kommt
function incomeFor(userId, month) {
  const rows = fam.incomes.filter(r => r.user_id === userId && r.month <= month).sort((a, b) => b.month.localeCompare(a.month));
  return rows.length ? +rows[0].amount : null;
}
// Anteile (0..1) aller Mitglieder für einen Monat – nach Einkommen, ohne Einkommen gleichmäßig
function sharesFor(month) {
  const inc = fam.members.map(m => [m.user_id, incomeFor(m.user_id, month) || 0]);
  const tot = inc.reduce((s, [, v]) => s + v, 0);
  return Object.fromEntries(inc.map(([id, v]) => [id, tot ? v / tot : 1 / (inc.length || 1)]));
}

// Laufender Gesamtstand über alle Monate inkl. erledigter Ausgleichszahlungen
function famBalances() {
  const bal = Object.fromEntries(fam.members.map(m => [m.user_id, 0]));
  const cache = {};
  for (const e of fam.all) {
    const pct = cache[e.date.slice(0, 7)] ||= sharesFor(e.date.slice(0, 7));
    if (e.paid_by in bal) bal[e.paid_by] += +e.amount;
    for (const id in pct) bal[id] -= +e.amount * pct[id];
  }
  for (const s of fam.settlements) {
    if (s.from_user in bal) bal[s.from_user] += +s.amount;
    if (s.to_user in bal) bal[s.to_user] -= +s.amount;
  }
  const people = fam.members.map(m => ({ id: m.user_id, name: m.display_name, bal: round2(bal[m.user_id]) }));
  return { people, transfers: minTransfers(people) };
}

// möglichst wenige Überweisungen: größte Schuld an größtes Guthaben
function minTransfers(people) {
  const debt = people.filter(p => p.bal < -0.004).map(p => ({ p, v: -p.bal })).sort((a, b) => b.v - a.v);
  const cred = people.filter(p => p.bal > 0.004).map(p => ({ p, v: p.bal })).sort((a, b) => b.v - a.v);
  const transfers = [];
  for (let i = 0, j = 0; i < debt.length && j < cred.length;) {
    const v = round2(Math.min(debt[i].v, cred[j].v));
    if (v >= 0.01) transfers.push({ from: debt[i].p, to: cred[j].p, v });
    debt[i].v = round2(debt[i].v - v); cred[j].v = round2(cred[j].v - v);
    if (debt[i].v < 0.01) i++;
    if (cred[j].v < 0.01) j++;
  }
  return transfers;
}

// Kurzstatus für die Startseite (auch offline aus dem Speicher)
function saveStatus() {
  const { transfers } = famBalances();
  const lines = [];
  for (const t of transfers) {
    if (t.from.id === fam.me) lines.push({ cls: 'neg', text: `💸 Du zahlst ${fmt(t.v)} an ${t.to.name}` });
    else if (t.to.id === fam.me) lines.push({ cls: 'pos', text: `💰 ${t.from.name} zahlt dir ${fmt(t.v)}` });
  }
  localStorage.setItem(STATUS_KEY, JSON.stringify({ name: fam.hh.name, lines, othersOpen: transfers.length > 0, at: Date.now() }));
}
function famOverviewHtml() {
  if (!famConfigured() || !famSaved()) return '';
  let st; try { st = JSON.parse(localStorage.getItem(STATUS_KEY)); } catch { st = null; }
  if (!st) return '';
  const body = st.lines.length ? st.lines.map(l => `<b class="${l.cls}">${esc(l.text)}</b>`).join('<br>')
    : st.othersOpen ? 'Du bist ausgeglichen ✅' : 'Alles ausgeglichen ✅';
  return `<div class="alert fam-status" data-goto="family">👨‍👩‍👧 <span>${esc(st.name)}</span><br>${body}</div>`;
}

/* ---------- Anzeige ---------- */
const pctStr = x => (x * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' %';
const nameOf = id => (fam.members.find(m => m.user_id === id) || {}).display_name || 'Ehemaliges Mitglied';

function renderFamily() {
  const box = $('#familyBox');
  // Getippte, noch nicht gesendete Eingaben über das Neuzeichnen retten
  const keep = [...box.querySelectorAll('form[id] input:not([type=hidden])')].filter(i => i.value)
    .map(i => [i.form.id, i.name, i.value]);
  renderFamilyInner(box);
  for (const [fid, name, val] of keep) { const el = document.getElementById(fid)?.elements[name]; if (el) el.value = val; }
}
function renderFamilyInner(box) {
  if (!famConfigured()) {
    box.innerHTML = `<div class="card"><h3>👨‍👩‍👧 Familienkonto</h3><p class="hint">Hier könnt ihr als Familie gemeinsame Ausgaben erfassen.
      Jeder zahlt denselben Prozentsatz seines Einkommens. Die Verbindung zum Server ist noch nicht eingerichtet.</p></div>`;
    return;
  }
  if (!fam.loading && !fam.error && !fam.loaded) { famLoad(); }
  if (fam.loading && !fam.hh) { box.innerHTML = '<div class="empty">Lade Familie …</div>'; return; }
  let html = '';
  if (fam.error) html += `<div class="alert over">⚠️ ${esc(fam.error)} <button class="linkbtn" data-fam="reload">Erneut versuchen</button></div>`;

  const myName = localStorage.getItem(NAME_KEY) || '';
  if (fam.pendingCode && !(fam.hh && fam.hh.invite_code === fam.pendingCode)) {
    html += `<form class="card form" id="famJoin"><h3>✉️ Du wurdest in eine Familie eingeladen</h3>
      <input name="code" value="${esc(fam.pendingCode)}" type="hidden">
      <input name="name" placeholder="Dein Name (z. B. Yassin)" value="${esc(myName)}" required maxlength="40">
      <button class="primary">Beitreten</button>
      ${fam.hh ? '<p class="hint">Hinweis: Danach wird diese Familie statt der aktuellen angezeigt.</p>' : ''}</form>`;
  }

  if (!fam.hh) {
    if (!fam.pendingCode) html += `
      <form class="card form" id="famCreate"><h3>👨‍👩‍👧 Familie gründen</h3>
        <p class="hint">Danach bekommst du einen Einladungslink für deine Familie.</p>
        <input name="hh" placeholder="Name, z. B. Familie Baroudi" required maxlength="60">
        <input name="name" placeholder="Dein Name" value="${esc(myName)}" required maxlength="40">
        <button class="primary">Familie anlegen</button></form>
      <div class="card form"><h3>Oder beitreten</h3>
        <p class="hint">Öffne einfach den Einladungslink, den du bekommen hast.</p></div>`;
    box.innerHTML = html; return;
  }

  const b = famBalances(), month = monthKey(new Date()), mine = incomeFor(fam.me, month), pct = sharesFor(month);

  // 1) Der Stand: wer zahlt wem wie viel
  html += `<div class="card"><h3>👨‍👩‍👧 ${esc(fam.hh.name)}</h3>`;
  html += b.transfers.length
    ? b.transfers.map((t, i) => `<div class="transfer big"><span><b>${esc(t.from.name)}</b> zahlt <b>${esc(t.to.name)}</b></span>
        <span class="tv">${fmt(t.v)}</span><button class="paid" data-pay="${i}">✓ Bezahlt</button></div>`).join('')
    : '<div class="settled">✅ Alles ausgeglichen</div>';
  html += `<p class="hint small">Jeder trägt denselben Anteil seines Gehalts.</p></div>`;

  // 2) Neue Ausgabe (bezahlt von mir, heute)
  html += `<form class="card form quick" id="famExpense">
    <input name="amount" inputmode="decimal" placeholder="€" required>
    <input name="desc" placeholder="Wofür? z. B. Einkauf" required maxlength="80">
    <button class="primary">+ Ich habe bezahlt</button></form>`;

  // 3) Einkommen
  if (mine == null) html += `<div class="alert warn">Trag dein Netto-Gehalt ein, damit richtig aufgeteilt wird.</div>`;
  html += `<form class="card form quick" id="famIncome"><label class="full">Mein Netto-Gehalt pro Monat</label>
    <input name="amount" inputmode="decimal" placeholder="Mein Netto-Gehalt €" value="${mine != null ? String(mine).replace('.', ',') : ''}" required>
    <button class="primary">Gehalt speichern</button></form>`;

  // 4) Letzte Ausgaben
  const recent = fam.all.slice(0, 15);
  html += `<h2>Letzte Ausgaben</h2><div class="card list">${recent.length ? recent.map(e => `
    <div class="item" data-fexp="${e.id}"><div class="main"><b>${esc(e.description)}</b>
      <small>${esc(nameOf(e.paid_by))} · ${new Date(e.date + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}</small></div>
      <div class="amt">${fmt(+e.amount)}</div></div>`).join('') : '<div class="empty">Noch keine</div>'}</div>`;

  // 5) Zugeklappt: Berechnung + Einstellungen
  html += `<details class="card"><summary>Wie wird gerechnet?</summary>
    ${fam.members.map(m => { const inc = incomeFor(m.user_id, month);
      return `<div class="fam-name"><b>${esc(m.display_name)}${m.user_id === fam.me ? ' (du)' : ''}</b>
        <span>${inc == null ? 'kein Gehalt' : fmt(inc)} → ${pctStr(pct[m.user_id] || 0)}</span></div>`; }).join('')}
    <p class="hint small">Jede gemeinsame Ausgabe wird nach diesen Anteilen aufgeteilt. Ohne Gehaltsangaben wird gleichmäßig geteilt.</p></details>
    <details class="card"><summary>Einstellungen</summary>
    <div class="form"><button data-fam="invite">➕ Jemanden einladen</button>
    <button data-fam="reload">↻ Aktualisieren</button>
    <button data-fam="rotate">Neuer Einladungslink</button>
    <button data-fam="leave" class="danger">Familie verlassen</button></div></details>`;

  // Einladen gut sichtbar, solange man allein ist
  if (fam.members.length < 2) html = `<div class="card"><p>Noch niemand dabei – lade deine Familie ein:</p>
    <button class="primary wide" data-fam="invite">➕ Familie einladen</button></div>` + html;
  box.innerHTML = html;
}

/* ---------- Aktionen ---------- */
async function famRun(fn, okMsg) {
  try { await famInit(); await fn(); if (okMsg) toast(okMsg); }
  catch (err) { toast('Fehler: ' + (err.message || err)); }
  await famLoad();
}

async function famShareInvite() {
  const url = inviteUrl(fam.hh.invite_code);
  const text = `Tritt unserer Familie „${fam.hh.name}“ in der Finanz-App bei:`;
  if (navigator.share) { try { await navigator.share({ title: 'Finanzen – Familie', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast('Einladungslink kopiert – jetzt z. B. in WhatsApp einfügen'); }
  catch { prompt('Diesen Link an deine Familie schicken:', url); }
}

// Private Buchung als gemeinsame Familienausgabe teilen (bezahlt von mir)
async function famShareTx(t) {
  const saved = famSaved();
  if (!famConfigured() || !saved) { toast('Du bist noch in keiner Familie'); return; }
  if (t.amount >= 0) { toast('Nur Ausgaben können geteilt werden'); return; }
  if (t.sharedFamily && !confirm('Diese Buchung wurde schon geteilt. Nochmal teilen?')) return;
  await famRun(async () => {
    check(await fam.sb.from('shared_expenses').insert({ household_id: saved.id, paid_by: fam.me, amount: -t.amount,
      description: t.merchant.slice(0, 80), category: NOT_SPENDING.has(t.category) ? 'sonstiges' : t.category, date: t.date }));
    t.sharedFamily = true; save();
  }, `Mit ${saved.name} geteilt`);
}

document.addEventListener('submit', async e => {
  const id = e.target.id;
  if (!['famCreate', 'famJoin', 'famIncome', 'famExpense'].includes(id)) return;
  e.preventDefault();
  const f = e.target.elements;
  if (f['name']) localStorage.setItem(NAME_KEY, f['name'].value.trim());
  if (id === 'famCreate') await famRun(async () => {
    const h = check(await fam.sb.rpc('create_household', { p_name: f['hh'].value.trim(), p_display_name: f['name'].value.trim() }));
    localStorage.setItem(FAM_KEY, JSON.stringify({ id: h.id, name: h.name }));
  }, 'Familie angelegt – jetzt einladen!');
  if (id === 'famJoin') await famRun(async () => {
    const h = check(await fam.sb.rpc('join_household', { p_code: f['code'].value, p_display_name: f['name'].value.trim() }));
    localStorage.setItem(FAM_KEY, JSON.stringify({ id: h.id, name: h.name }));
    fam.pendingCode = '';
  }, 'Willkommen in der Familie!');
  if (id === 'famIncome') {
    const v = Math.abs(parseAmount(f['amount'].value));
    if (!isFinite(v)) { toast('Bitte gültigen Betrag eingeben'); return; }
    await famRun(async () => check(await fam.sb.from('incomes').upsert(
      { household_id: fam.hh.id, user_id: fam.me, month: monthKey(new Date()), amount: v })), 'Gehalt gespeichert');
  }
  if (id === 'famExpense') {
    const v = Math.abs(parseAmount(f['amount'].value)), desc = f['desc'].value.trim();
    if (!v) { toast('Bitte gültigen Betrag eingeben'); return; }
    e.target.reset();
    const cat = categorize(desc, -v);
    await famRun(async () => check(await fam.sb.from('shared_expenses').insert({ household_id: fam.hh.id, paid_by: fam.me,
      amount: v, description: desc, category: NOT_SPENDING.has(cat) ? 'sonstiges' : cat, date: today() })), 'Eingetragen');
  }
});

$('#familyBox').addEventListener('click', async e => {
  const pay = e.target.closest('[data-pay]');
  if (pay) {
    const t = famBalances().transfers[+pay.dataset.pay];
    if (t && confirm(`Hat ${t.from.name} die ${fmt(t.v)} an ${t.to.name} überwiesen?`))
      await famRun(async () => check(await fam.sb.from('settlements').insert(
        { household_id: fam.hh.id, from_user: t.from.id, to_user: t.to.id, amount: t.v, date: today() })), 'Als bezahlt markiert ✓');
    return;
  }
  const exp = e.target.closest('[data-fexp]');
  if (exp) {
    const x = fam.all.find(z => z.id === exp.dataset.fexp);
    if (x && confirm(`„${x.description}“ (${fmt(+x.amount)}) löschen?`))
      await famRun(async () => check(await fam.sb.from('shared_expenses').delete().eq('id', x.id)), 'Gelöscht');
    return;
  }
  const act = e.target.closest('[data-fam]')?.dataset.fam;
  if (act === 'reload') famLoad();
  if (act === 'invite') famShareInvite();
  if (act === 'rotate' && confirm('Neuen Link erzeugen? Der alte Einladungslink funktioniert dann nicht mehr.'))
    await famRun(async () => check(await fam.sb.rpc('rotate_invite', { p_household: fam.hh.id })), 'Neuer Link erzeugt');
  if (act === 'leave' && confirm(`„${fam.hh.name}“ wirklich verlassen? Du kannst nur per neuer Einladung zurück.`))
    await famRun(async () => {
      check(await fam.sb.from('members').delete().eq('household_id', fam.hh.id).eq('user_id', fam.me));
      localStorage.removeItem(FAM_KEY); fam.hh = null;
    }, 'Familie verlassen');
});

// Stand aktuell halten: beim Öffnen der App und beim Zurückkehren
document.addEventListener('visibilitychange', () => { if (!document.hidden && famConfigured() && famSaved()) famLoad(); });
if (famConfigured() && famSaved()) { render(); famLoad(); }

// Klick auf den Familien-Hinweis in der Übersicht → Familie-Tab
document.addEventListener('click', e => {
  if (e.target.closest('[data-goto=family]')) document.querySelector('.tabs [data-view=family]').click();
});

// Einladungslink geöffnet?
(() => {
  const code = new URLSearchParams(location.search).get('einladung');
  if (!code) return;
  fam.pendingCode = code.slice(0, 40);
  history.replaceState(null, '', location.pathname);
  document.querySelector('.tabs [data-view=family]').click();
})();
