import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInAnonymously, signInWithPopup, signInWithRedirect, GoogleAuthProvider, signOut,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, doc, collection, onSnapshot, setDoc, deleteDoc, getDocs, runTransaction, writeBatch, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { firebaseConfig, ADMIN_EMAIL } from './config.js?v=13';
import { ACTS, DISHES, PEOPLE, CRITERIA, AWARDS_TIME, dish, person, act, dishesOfAct, cooksOfAct } from './data.js?v=13';

const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = getFirestore(fb);
const app = document.getElementById('app');

// ---------- Estado ----------
let user = null;
let S = null;                 // state/main: { currentAct, open }
let stateLoaded = false;
const voted = new Set();      // "pid__dishId"
const claims = new Map();     // pid -> uid
let listening = false;
let view = 'vote';            // vote | mine
let expanded = null;
let voter = null;             // a quién se vota ahora (pid)
let asKid = null;             // admin votando por un niño
const draft = {};             // `${pid}|${dishId}` -> [scores]
let reveal = null;            // { kind, ranking, step }
let resetStep = 0;            // 0 sin ventana, 1 primera pregunta, 2 confirmación final
const openDetails = new Set(); // desplegables del panel que siguen abiertos al redibujar

// ---------- Instalar como app ----------
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const inAppBrowser = /WhatsApp|FBAN|FBAV|Instagram/i.test(navigator.userAgent);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; render(); });
window.addEventListener('appinstalled', () => { installEvt = null; render(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
function installHTML(withIosTip) {
  if (isStandalone()) return '';
  if (installEvt) return '<button class="btn small ghost" data-action="install">Instalar como app</button>';
  if (withIosTip && isIOS && !inAppBrowser) {
    return '<p class="muted" style="text-align:center">¿La quieres como app? En Safari pulsa Compartir y luego "Añadir a pantalla de inicio". Hazlo <b>antes</b> de elegir tu nombre.</p>';
  }
  return '';
}

const isAdminRoute = () => location.hash === '#admin';
const isAdmin = () => !!user && !user.isAnonymous && (user.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
const me = () => { try { return localStorage.getItem('ct_me'); } catch { return null; } };
const setMe = (v) => { try { v ? localStorage.setItem('ct_me', v) : localStorage.removeItem('ct_me'); } catch {} };

// ---------- Utilidades ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>';
const CHEV = (c) => `<svg class="chev" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
const CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
const LOCK = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const CLOCK = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#8A1F2B" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const TROPHY = (c, s = 64) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6M10 17h4"/></svg>`;
const SNOW = '<svg width="72" height="72" viewBox="0 0 140 140" aria-hidden="true"><g stroke="#2F6B3A" stroke-width="5" fill="none" stroke-linecap="round"><path d="M70 10v120M10 70h120M28 28l84 84M112 28l-84 84"/><path d="M58 22l12 12 12-12M58 118l12-12 12 12M22 58l12 12-12 12M118 58l-12 12 12 12"/></g></svg>';

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

function secretFor(pid) {
  const k = 'ct_secret_' + pid;
  let s = null;
  try { s = localStorage.getItem(k); } catch {}
  if (!s) {
    const a = new Uint8Array(24);
    crypto.getRandomValues(a);
    s = Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(k, s); } catch {}
  }
  return s;
}
async function ballotId(pid, dishId) {
  const data = new TextEncoder().encode(secretFor(pid) + '|' + pid + '|' + dishId);
  const h = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('');
}
function myScores(pid) {
  try { return JSON.parse(localStorage.getItem('ct_scores_' + pid) || '{}'); } catch { return {}; }
}
function saveMyScores(pid, obj) {
  try { localStorage.setItem('ct_scores_' + pid, JSON.stringify(obj)); } catch {}
}

// ---------- Firebase ----------
function listen() {
  if (listening) return;
  listening = true;
  onSnapshot(doc(db, 'state', 'main'), (s) => {
    const prev = S ? S.currentAct + ':' + S.open : '';
    S = s.exists() ? s.data() : null;
    if (S && prev !== S.currentAct + ':' + S.open) expanded = null;
    stateLoaded = true;
    render();
  },
    (e) => { console.error(e); stateLoaded = true; render(); });
  onSnapshot(collection(db, 'voted'), (qs) => { voted.clear(); qs.forEach((d) => voted.add(d.id)); render(); },
    (e) => console.error(e));
  onSnapshot(collection(db, 'participants'), (qs) => {
    claims.clear();
    qs.forEach((d) => claims.set(d.id, d.data().uid));
    const m = me();
    if (m && !isAdmin() && user && claims.get(m) !== user.uid && stateLoaded) setMe(null);
    render();
  }, (e) => console.error(e));
}

onAuthStateChanged(auth, async (u) => {
  user = u;
  if (!u) {
    if (!isAdminRoute()) {
      try { await signInAnonymously(auth); } catch (e) { console.error(e); app.innerHTML = '<div class="pad"><p class="loading">No se ha podido conectar. Revisa la conexión y recarga.</p></div>'; }
    } else render();
    return;
  }
  listen();
  render();
});
window.addEventListener('hashchange', () => {
  reveal = null; asKid = null; expanded = null;
  if (!user && !isAdminRoute()) signInAnonymously(auth).catch(console.error);
  render();
});

async function claim(pid) {
  const ref = doc(db, 'participants', pid);
  try {
    await runTransaction(db, async (tx) => {
      const s = await tx.get(ref);
      if (s.exists()) {
        if (s.data().uid === user.uid || isAdmin()) return;
        throw new Error('taken');
      }
      tx.set(ref, { uid: user.uid, name: person(pid).name, at: serverTimestamp() });
    });
    setMe(pid);
    view = 'vote';
    render();
  } catch (e) {
    console.error(e);
    toast(e.message === 'taken' ? 'Ese nombre ya está en otro móvil. Pídele a Alberto que lo libere.' : 'No se ha podido entrar. Prueba otra vez.');
  }
}

async function notMe() {
  const m = me();
  if (m && claims.get(m) === user.uid) {
    try { await deleteDoc(doc(db, 'participants', m)); } catch (e) { console.error(e); }
  }
  setMe(null);
  render();
}

async function saveVote(pid, dishId) {
  const d = dish(dishId);
  const scores = draft[pid + '|' + dishId] || [];
  if (scores.length !== CRITERIA[d.kind].length || scores.some((x) => !x)) { toast('Puntúa todos los apartados'); return; }
  const b = writeBatch(db);
  b.set(doc(db, 'votes', await ballotId(pid, dishId)), { dish: dishId, scores });
  b.set(doc(db, 'voted', pid + '__' + dishId), { ok: true });
  try {
    await b.commit();
    const mine = myScores(pid); mine[dishId] = scores; saveMyScores(pid, mine);
    delete draft[pid + '|' + dishId];
    expanded = null;
    toast('¡Voto guardado!');
    render();
  } catch (e) { console.error(e); toast('No se ha podido guardar. ¿Sigue abierto el acto?'); }
}

async function revote(pid, dishId) {
  const b = writeBatch(db);
  b.delete(doc(db, 'votes', await ballotId(pid, dishId)));
  b.delete(doc(db, 'voted', pid + '__' + dishId));
  try {
    await b.commit();
    const mine = myScores(pid); delete mine[dishId]; saveMyScores(pid, mine);
    draft[pid + '|' + dishId] = [];
    expanded = dishId;
    render();
  } catch (e) { console.error(e); toast('No se puede cambiar: el acto ya está cerrado.'); }
}

async function setState(next) {
  try { await setDoc(doc(db, 'state', 'main'), next, { merge: true }); } catch (e) { console.error(e); toast('No se ha podido cambiar el acto.'); }
}

async function computeRanking(kind) {
  const qs = await getDocs(collection(db, 'votes'));
  const by = {};
  qs.forEach((d) => {
    const v = d.data();
    const ds = dish(v.dish);
    if (!ds || ds.kind !== kind || !Array.isArray(v.scores) || !v.scores.length) return;
    const avg = v.scores.reduce((a, b) => a + b, 0) / v.scores.length;
    (by[v.dish] = by[v.dish] || []).push(avg);
  });
  return DISHES.filter((d) => d.kind === kind).map((d) => {
    const list = by[d.id] || [];
    return { ...d, n: list.length, avg: list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0 };
  }).sort((a, b) => b.avg - a.avg || b.n - a.n);
}


// ---------- Horarios y cocina ----------
const delay = () => (S && Number.isFinite(S.delay) ? S.delay : 0);
function at(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const t = (h * 60 + m + delay() + 24 * 60) % (24 * 60);
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}
const actLabel = (a) => (a.n === 5 ? 'Epílogo' : 'Acto ' + a.roman);
// El siguiente acto que hay que preparar (null si ya no queda ninguno)
function nextActN() {
  if (!S) return 1;
  const n = S.open ? S.currentAct + 1 : (S.currentAct === 0 ? 1 : S.currentAct + 1);
  return n <= 5 ? n : null;
}
const cooksLine = (n) => cooksOfAct(n).map((c) => `${esc(c.name)} (${at(c.time)})`).join(', ');
const BELL = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';

// Aviso pequeño, mientras se vota el acto anterior, para quien cocina en el siguiente
function cookBannerHTML(pid) {
  if (!S || !S.open) return '';
  const p = person(pid); const n = nextActN();
  if (!n || dish(p.dish).act !== n) return '';
  const a = act(n);
  return `<div class="notice" style="--accent:${a.color}">${BELL}<div><b>Te toca en el ${actLabel(a)}.</b> Cuando cierre este acto, a la cocina: <b>${at(p.time)}</b>.</div></div>`;
}

// Tarjeta grande en el descanso: "¡A la cocina!" para quien cocina, "Próximo" para el resto
function nextActCardHTML(pid) {
  const n = nextActN();
  if (!n) return '';
  const a = act(n); const p = person(pid);
  if (p && dish(p.dish).act === n) {
    const d = dish(p.dish);
    return `<div class="card" style="border-color:${a.color}"><div class="card-band" style="background:${a.color}">¡A la cocina! · ${actLabel(a)}</div>
      <div class="card-body"><div class="dish-title">${esc(d.name)}</div>
      <div class="time-box">${CLOCK}<div><span class="muted">${esc(p.note)}</span><strong>${at(p.time)}</strong></div></div>
      <div class="muted">El ${actLabel(a)} empieza a las <b>${at(a.start)}</b>.</div></div></div>`;
  }
  return `<div class="card"><div class="card-band" style="background:${a.color}">Próximo · ${actLabel(a)} · ${at(a.start)}</div>
    <div class="card-body"><div class="dish-title">${esc(a.name)}</div>
    <div class="muted">En cocina: <b>${cooksLine(n)}</b></div></div></div>`;
}

// Panel: quién cocina y cuándo, con el retraso
function kitchenAdminHTML() {
  const n = nextActN();
  const cur = S ? S.currentAct : 0;
  const rows = ACTS.map((a) => {
    let tag = '', cls = '';
    if (S && S.open && a.n === cur) { tag = 'En la mesa'; cls = 'on-table'; }
    else if (a.n === n) { tag = S && S.open ? 'Preparar' : 'En cocina ahora'; cls = 'in-kitchen'; }
    else if (a.n < (S && S.open ? cur : cur + 1)) { tag = 'Hecho'; cls = 'past'; }
    const cooks = cooksOfAct(a.n).map((c) => `<span class="cook"><b>${esc(c.name)}</b> ${at(c.time)}</span>`).join('');
    return `<div class="k-row ${cls}" style="--accent:${a.color}"><div class="k-head"><span class="dot" style="background:${a.color}"></span><span class="grow1">${actLabel(a)} · ${at(a.start)}</span><span class="st">${tag}</span></div><div class="k-cooks">${cooks}</div></div>`;
  }).join('');
  const d = delay();
  return `<div class="field" style="gap:6px"><div class="label">Cocina y tiempos</div>
    <div class="k-list">${rows}<div class="k-row past"><div class="k-head"><span class="grow1">Entrega de premios · ${at(AWARDS_TIME)}</span></div></div></div>
    <div class="delay"><span>Retraso: <b>${d > 0 ? '+' : ''}${d} min</b></span>
      <button class="btn small ghost" data-action="delay" data-d="-5" aria-label="Quitar 5 minutos">−5</button>
      <button class="btn small ghost" data-action="delay" data-d="5" aria-label="Añadir 5 minutos">+5</button>
      <button class="btn small ghost" data-action="delay" data-d="10" aria-label="Añadir 10 minutos">+10</button>
      ${d ? '<button class="linkbtn" data-action="delay" data-d="0">A cero</button>' : ''}</div>
    <p class="muted">El retraso mueve todas las horas que ven los invitados.</p></div>`;
}


async function computeAllVotes() {
  const qs = await getDocs(collection(db, 'votes'));
  const by = {};
  qs.forEach((d) => {
    const v = d.data();
    if (!dish(v.dish) || !Array.isArray(v.scores)) return;
    (by[v.dish] = by[v.dish] || []).push(v.scores);
  });
  return DISHES.map((d) => {
    const list = by[d.id] || [];
    const n = CRITERIA[d.kind].length;
    const crit = CRITERIA[d.kind].map((c, i) => ({ c, avg: list.length ? list.reduce((a, sc) => a + (sc[i] || 0), 0) / list.length : 0 }));
    const total = list.length ? list.reduce((a, sc) => a + sc.reduce((x, y) => x + y, 0) / n, 0) / list.length : 0;
    return { ...d, list, crit, total };
  });
}
const fmt = (x) => x.toFixed(2).replace('.', ',');

function renderAllVotes() {
  const rows = reveal.data;
  const block = (kind, title) => {
    const items = rows.filter((r) => r.kind === kind).sort((a, b) => b.total - a.total);
    return `<h2 style="color:#fff;margin-top:8px">${title}</h2>` + items.map((r, i) => {
      const a = act(r.act);
      const votes = r.list.length
        ? r.list.map((sc) => `<span class="cook">${sc.join(' · ')}</span>`).join('')
        : '<span class="muted">Sin votos</span>';
      return `<div class="card"><div class="card-band" style="background:${a.color}">${i + 1}º · ${esc(r.name)} · ${esc(r.cook)}</div>
        <div class="card-body" style="gap:10px">
          <div class="crit"><span>Media total</span><b style="font-size:18px">${r.list.length ? fmt(r.total) : '–'} <span class="muted">(${r.list.length} ${r.list.length === 1 ? 'voto' : 'votos'})</span></b></div>
          ${r.crit.map((c) => `<div class="crit" style="font-size:14px"><span style="font-size:14px;font-weight:600">${esc(c.c)}</span><span>${r.list.length ? fmt(c.avg) : '–'}</span></div>`).join('')}
          <div class="muted">Cada voto (${CRITERIA[r.kind].map((c) => esc(c)).join(' · ')}):</div>
          <div class="k-cooks">${votes}</div>
        </div></div>`;
    }).join('');
  };
  app.innerHTML = `<div class="reveal"><div class="pad">
    <div class="brand" style="padding-top:4px"><div class="eyebrow">Solo administrador</div><h1>Todos los votos</h1></div>
    <p style="color:#F4D9DD;text-align:center;margin:0">Sin nombres: cada fila es el voto de una persona.</p>
    ${block('tapa', 'Tapas')}${block('postre', 'Postres')}
    <button class="back" data-action="end-reveal">Volver al panel</button></div></div>`;
}

// ---------- Vistas ----------
function render() {
  if (reveal && reveal.kind === 'all') return renderAllVotes();
  if (reveal) return renderReveal();
  if (isAdminRoute()) return renderAdmin();
  if (!user || !stateLoaded) { app.innerHTML = '<p class="loading">Cargando…</p>'; return; }
  const m = me();
  if (!m || !person(m)) return renderRegister();
  voter = m;
  return view === 'mine' ? renderMine() : renderVote();
}

let regPick = '';
function renderRegister() {
  const opts = PEOPLE.filter((p) => !p.kid).map((p) => `<option value="${p.id}" ${regPick === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  const p = person(regPick);
  let card = '';
  if (p) {
    const d = dish(p.dish); const a = act(d.act);
    card = `<div class="card">
      <div class="card-band" style="background:${a.color}">${a.n === 5 ? 'Epílogo' : 'Acto ' + a.roman} · ${esc(a.name)}</div>
      <div class="card-body">
        <div><div class="muted" style="font-weight:700">${d.kind === 'postre' ? 'Tu postre' : 'Tu tapa'}</div><div class="dish-title">${esc(d.name)}</div></div>
        <div class="time-box">${CLOCK}<div><span class="muted">${esc(p.note)}</span><strong>${p.time}</strong></div></div>
        <div class="muted">${d.kind === 'postre' ? 'Tu postre' : 'Tu tapa'} no te saldrá para votar.</div>
      </div></div>`;
  }
  app.innerHTML = `<div class="pad">
    <div class="brand"><div class="eyebrow">II Concurso de Tapas</div><h1>Nochebuena 2026</h1><div class="subtitle">El camino de Papá Noel</div></div>
    <div class="field"><label for="quien">¿Quién eres?</label>
      <div class="select-wrap"><select id="quien" data-action="pick"><option value="">Elige tu nombre</option>${opts}</select>${CHEV('#1E4F8F').replace('class="chev"', '')}</div></div>
    ${card}
    <div class="grow" style="display:flex;flex-direction:column;gap:10px">${installHTML(true)}
    ${regPick === 'alberto' ? '<button class="btn gold" data-action="go-admin">Entrar como administrador</button>' : ''}
    <button class="btn" data-action="claim" ${p ? '' : 'disabled'}>Sí, soy yo · Entrar</button></div>
  </div>`;
}

function waitingHTML(pid) {
  const card = nextActCardHTML(pid);
  return `<div class="waiting-wrap">${baseWaitingHTML()}${card}</div>`;
}
function baseWaitingHTML() {
  if (!S) return `<div class="waiting">${SNOW}<h2>¡Bienvenidos!</h2><p class="muted">El concurso todavía no ha empezado.</p></div>`;
  if (S.currentAct === 0) {
    const a = act(1);
    return `<div class="waiting">${SNOW}<h2>¡Bienvenidos!</h2><p class="muted">Ve sirviéndote una copa: el <b>Acto I</b> empieza a las ${at(a.start)}.</p></div>`;
  }
  if (!S.open && S.currentAct >= 5) return `<div class="waiting">${TROPHY('#B8892B', 72)}<h2>¡Votaciones cerradas!</h2><p class="muted">Gracias por votar. Atentos a la entrega de premios.</p></div>`;
  const nxt = act(S.currentAct + 1);
  return `<div class="waiting">${SNOW}<h2>Descanso</h2><p class="muted">El ${nxt.n === 5 ? 'Epílogo' : 'Acto ' + nxt.roman} · <b>${esc(nxt.name)}</b> empieza a las ${at(nxt.start)}.</p></div>`;
}

function starsRow(pid, d, ci, val) {
  const label = CRITERIA[d.kind][ci];
  const btns = [1, 2, 3, 4, 5].map((v) => `<button class="star ${v <= val ? 'on' : ''}" data-action="star" data-dish="${d.id}" data-c="${ci}" data-v="${v}" aria-label="${esc(label)}: ${v} de 5" aria-pressed="${v === val}">${STAR}</button>`).join('');
  return `<div class="crit"><span>${esc(label)}</span><div class="stars">${btns}</div></div>`;
}

function dishCardHTML(pid, d) {
  const a = act(d.act);
  const p = person(pid);
  if (p.dish === d.id) {
    return `<div class="locked">${LOCK}<div><div class="dish-title">${esc(d.name)}</div><div class="muted">Es ${d.kind === 'postre' ? 'tu postre' : 'tu tapa'}, no lo votas</div></div></div>`;
  }
  const done = voted.has(pid + '__' + d.id);
  if (done) {
    return `<div class="dish done"><div class="dish-head"><span class="dish-title">${esc(d.name)}</span><span class="ok">${CHECK}Votada</span></div>
      <div class="dish-body"><button class="btn small ghost" data-action="revote" data-dish="${d.id}">Volver a votar</button></div></div>`;
  }
  const open = expanded === d.id;
  const sc = draft[pid + '|' + d.id] || [];
  const complete = CRITERIA[d.kind].every((_, i) => sc[i]);
  const body = open ? `<div class="dish-body">${CRITERIA[d.kind].map((_, i) => starsRow(pid, d, i, sc[i] || 0)).join('')}
      <button class="btn small" style="margin-top:8px" data-action="save" data-dish="${d.id}" ${complete ? '' : 'disabled'}>Guardar votación</button></div>` : '';
  return `<div class="dish ${open ? 'open' : ''}" style="--accent:${a.color}">
    <button class="dish-head" data-action="toggle" data-dish="${d.id}" aria-expanded="${open}"><span class="dish-title">${esc(d.name)}</span>${CHEV(a.color)}</button>${body}</div>`;
}

function renderVote() {
  const pid = asKid || voter;
  const p = person(pid);
  let main;
  if (S && S.open && S.currentAct >= 1) {
    const a = act(S.currentAct);
    const ds = dishesOfAct(a.n);
    if (expanded === null) {
      const first = ds.find((d) => d.id !== p.dish && !voted.has(pid + '__' + d.id));
      expanded = first ? first.id : '';
    }
    const allDone = ds.every((d) => d.id === p.dish || voted.has(pid + '__' + d.id));
    main = `${cookBannerHTML(pid)}<div class="ribbon" style="background:${a.color}">
        <div class="k">${a.n === 5 ? 'Epílogo' : 'Acto ' + a.roman} · Abierto</div><div class="t">${esc(a.name)}</div><div class="w">${esc(a.words)}</div></div>
      ${ds.map((d) => dishCardHTML(pid, d)).join('')}
      <p class="muted" style="text-align:center">${allDone ? '¡Listo! Ya has votado todo este acto.' : 'Tu voto es secreto. Puedes cambiarlo mientras el acto siga abierto.'}</p>`;
  } else {
    main = waitingHTML(pid);
  }
  const top = asKid
    ? `<div class="topline"><span>Votando ${pid === 'alberto' ? 'como' : 'por'} <b>${esc(p.name)}</b></span><button class="linkbtn" data-action="back-admin">Volver al panel</button></div>`
    : `${adminLinkHTML()}<div class="topline"><span>Hola, <b>${esc(p.name)}</b></span><span style="font-weight:700">${S && S.currentAct ? (S.currentAct === 5 ? 'Epílogo' : 'Acto ' + S.currentAct + ' de 4') : ''}</span></div>`;
  app.innerHTML = `<div class="pad">${top}${main}</div>${asKid ? '' : tabsHTML()}`;
}


function adminLinkHTML() {
  if (voter !== 'alberto' && !isAdmin()) return '';
  return '<button class="btn small gold" data-action="go-admin">Ir al panel de administrador</button>';
}

function tabsHTML() {
  return `<nav class="tabs">
    <button data-action="tab" data-tab="vote" ${view === 'vote' ? 'aria-current="page"' : ''}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>Votar</button>
    <button data-action="tab" data-tab="mine" ${view === 'mine' ? 'aria-current="page"' : ''}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>Mis votos</button>
  </nav>`;
}

function renderMine() {
  const pid = voter;
  const p = person(pid);
  const mine = myScores(pid);
  const rows = DISHES.filter((d) => voted.has(pid + '__' + d.id)).map((d) => {
    const sc = mine[d.id];
    const detail = sc ? CRITERIA[d.kind].map((c, i) => `<div class="crit" style="font-size:13px"><span style="font-size:13px;font-weight:600">${esc(c)}</span><span class="mini-stars" aria-label="${sc[i]} de 5">${'★'.repeat(sc[i])}${'☆'.repeat(5 - sc[i])}</span></div>`).join('') : '<div class="muted">Votada</div>';
    return `<div class="card"><div class="card-band" style="background:${act(d.act).color}">${esc(d.name)}</div><div class="card-body" style="gap:4px">${detail}</div></div>`;
  }).join('');
  app.innerHTML = `<div class="pad">${adminLinkHTML()}
    <div class="topline"><span>Hola, <b>${esc(p.name)}</b></span><button class="linkbtn" data-action="notme">No soy yo</button></div>
    <h2>Mis votos</h2>
    ${rows || '<p class="muted">Todavía no has votado nada.</p>'}
    <p class="muted">Solo tú ves estas notas, y solo en este móvil.</p>
    ${installHTML(false)}
  </div>${tabsHTML()}`;
}

// ---------- Administrador ----------
function renderAdmin() {
  if (!user || user.isAnonymous) {
    app.innerHTML = `<div class="pad"><div class="brand"><div class="eyebrow">Administrador</div><h1>Panel del concurso</h1></div>
      <button class="btn grow" data-action="login">Entrar con Google</button>
      <a class="linkbtn" href="./" style="text-align:center">Volver al inicio</a></div>`;
    return;
  }
  if (!isAdmin()) {
    app.innerHTML = `<div class="pad"><div class="brand"><div class="eyebrow">Administrador</div><h1>Sin acceso</h1></div>
      <p class="muted" style="text-align:center">Esta cuenta (${esc(user.email || '')}) no es la del administrador.</p>
      <button class="btn ghost grow" data-action="logout">Cerrar sesión</button>
      <a class="linkbtn" href="./" style="text-align:center">Volver al inicio</a></div>`;
    return;
  }
  if (asKid) return renderVote();
  if (!stateLoaded) { app.innerHTML = '<p class="loading">Cargando…</p>'; return; }
  if (!S) {
    app.innerHTML = `<div class="pad"><div class="brand"><div class="eyebrow">Administrador</div><h1>Panel del concurso</h1></div>
      <p class="muted" style="text-align:center">El concurso aún no está preparado.</p>
      <button class="btn grow" data-action="init">Preparar el concurso</button></div>`;
    return;
  }
  const cur = S.currentAct;
  const actsHTML = ACTS.map((a) => {
    let cls = '', st = '', bg = '#fff';
    if (a.n < cur || (a.n === cur && !S.open)) { cls = 'is-done'; st = 'Cerrado'; }
    if (a.n === cur && S.open) { cls = 'is-open'; st = 'Abierto'; bg = a.color; }
    if (a.n === cur + 1 && !S.open) st = 'Siguiente';
    return `<div class="act-row ${cls}" style="background:${bg}"><span class="dot" style="background:${a.color}"></span><span class="name">${a.n === 5 ? 'Epílogo' : 'Acto ' + a.roman} · ${esc(a.name)}</span><span class="st">${st}</span></div>`;
  }).join('');

  let mainBtn = '';
  let secondary = '';
  if (S.open) {
    mainBtn = `<button class="btn" style="background:${act(cur).color}" data-action="close-act">Cerrar ${cur === 5 ? 'el Epílogo' : 'el Acto ' + act(cur).roman}</button>`;
  } else if (cur < 5) {
    const n = act(cur + 1);
    mainBtn = `<button class="btn" style="background:${n.color}" data-action="open-act">Abrir ${n.n === 5 ? 'el Epílogo' : 'el Acto ' + n.roman}</button>`;
    if (cur >= 1) secondary = `<button class="linkbtn" data-action="reopen-act">Volver a abrir ${cur === 5 ? 'el Epílogo' : 'el Acto ' + act(cur).roman}</button>`;
  } else {
    mainBtn = '<p class="muted" style="text-align:center">Todas las votaciones están cerradas.</p>';
    secondary = '<button class="linkbtn" data-action="reopen-act">Volver a abrir el Epílogo</button>';
  }

  if (cur >= 2) secondary += `<button class="linkbtn" data-action="prev-act">Volver a abrir el ${act(cur - 1).n === 5 ? 'Epílogo' : 'Acto ' + act(cur - 1).roman} (anterior)</button>`;
  const shownAct = Math.max(cur, 1);
  const ds = dishesOfAct(shownAct);
  let total = 0;
  const chips = PEOPLE.map((p) => {
    const elig = ds.filter((d) => d.id !== p.dish);
    const n = elig.filter((d) => voted.has(p.id + '__' + d.id)).length;
    if (n === elig.length) total++;
    const cls = n === elig.length ? 'yes' : n > 0 ? 'part' : '';
    const icon = n === elig.length ? CHECK : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 7v5l3 2"/></svg>';
    return `<div class="chip ${cls}">${icon}${esc(p.name)}</div>`;
  }).join('');

  const claimed = PEOPLE.filter((p) => !p.kid && claims.has(p.id));
  const free = PEOPLE.filter((p) => !p.kid && !claims.has(p.id)).map((p) => p.name);

  app.innerHTML = `<div class="pad">
    <div class="topline"><div><div class="eyebrow">Administrador</div><h2>Panel de Alberto</h2></div><span class="pill">${claimed.length} de 9 dentro</span></div>
    <div class="acts"><div class="label">Los actos</div>${actsHTML}</div>
    ${mainBtn}${secondary}
    <div class="field" style="gap:6px"><div class="topline"><span class="label">Quién ha votado · ${shownAct === 5 ? 'Epílogo' : 'Acto ' + act(shownAct).roman}</span><b style="color:#1E4F8F">${total} de ${PEOPLE.length}</b></div>
      <div class="chips">${chips}</div><p class="muted">Solo ves quién ha votado, nunca qué ha puesto.</p></div>
    <div class="field" style="gap:6px"><div class="label">Votar</div>
      <button class="btn small" data-action="as-kid" data-pid="alberto">Votar como Alberto</button>
      <div class="row2"><button class="btn small pink" data-action="as-kid" data-pid="marcus">Votar por Marcus</button><button class="btn small pink" data-action="as-kid" data-pid="astrid">Votar por Astrid</button></div></div>
    ${kitchenAdminHTML()}
    <div class="field" style="gap:6px"><div class="label">Desvelar ganadores</div>
      <div class="row2"><button class="btn small gold" data-action="reveal" data-kind="tapa">Desvelar tapas</button><button class="btn small gold" data-action="reveal" data-kind="postre">Desvelar postre</button></div>
      <button class="btn small ghost" data-action="all-votes">Ver todos los votos</button></div>
    <details data-key="names" ${openDetails.has('names') ? 'open' : ''}><summary class="label" style="cursor:pointer">Nombres y móviles</summary>
      <div class="list" style="margin-top:8px">${claimed.map((p) => `<div class="list-row"><span class="grow1">${esc(p.name)}</span><button class="linkbtn" data-action="release" data-pid="${p.id}">Liberar</button></div>`).join('') || '<div class="list-row muted">Nadie ha entrado todavía.</div>'}</div>
      ${free.length ? `<p class="muted">Faltan por entrar: ${esc(free.join(', '))}.</p>` : ''}
      <p class="muted">"Liberar" deja el nombre libre por si alguien se equivocó al elegirlo.</p></details>
    <details data-key="reset" ${openDetails.has('reset') ? 'open' : ''}><summary class="label" style="cursor:pointer">Reiniciar el concurso</summary>
      <p class="muted">Borra todos los votos y los nombres y vuelve a la bienvenida. No se puede deshacer.</p>
      <button class="btn small danger" style="width:100%" data-action="reset">Borrar todo y empezar de cero</button></details>
    <a class="linkbtn" href="./" style="text-align:center">Ir a votar como invitado</a>
  </div>${resetModalHTML()}`;
}


function resetModalHTML() {
  if (!resetStep) return '';
  const first = resetStep === 1;
  return `<div class="modal-bg"><div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="mt" aria-describedby="md">
    <h2 id="mt">${first ? '¿Reiniciar el concurso?' : '¿Seguro del todo?'}</h2>
    <p id="md" class="muted" style="font-size:15px">${first
      ? 'Se borrarán todos los votos, los nombres y quién ha votado. La app volverá a la bienvenida.'
      : 'Esta es la última confirmación. Lo borrado no se puede recuperar.'}</p>
    <div class="row2"><button class="btn small ghost" data-action="reset-cancel">Cancelar</button>
    <button class="btn small" data-action="${first ? 'reset-next' : 'reset-do'}">${first ? 'Sí, reiniciar' : 'Confirmar y borrar'}</button></div>
  </div></div>`;
}

const PLACES = [
  { t: 'TERCER PUESTO', short: '3º', medal: '#B7794A' },
  { t: 'SEGUNDO PUESTO', short: '2º', medal: '#8C8C8C' },
  { t: '¡TAPA GANADORA!', short: '1º', medal: '#C99A2E' },
];
const score = (r) => (r.n ? r.avg.toFixed(2).replace('.', ',') + ' de 5 · ' + r.n + (r.n === 1 ? ' voto' : ' votos') : 'Sin votos');

function renderReveal() {
  const { kind, ranking, step } = reveal;
  const title = kind === 'tapa' ? 'Concurso de tapas' : 'Concurso de postres';
  let body;
  if (kind === 'postre') {
    const w = ranking[0];
    body = step === 0
      ? `<div class="big"><div class="q">?</div><div class="t">EL MEJOR POSTRE ES…</div></div><button class="btn" data-action="next">Desvelar</button>`
      : `<div class="big anim">${TROPHY('#C99A2E')}<div class="t">¡MEJOR POSTRE!</div><div class="d">${esc(w.name)}</div><div class="c">${esc(w.cook)}</div><div class="s">${score(w)}</div></div><button class="back" data-action="end-reveal">Volver al panel</button>`;
  } else {
    const top3 = [ranking[2], ranking[1], ranking[0]];
    const pills = PLACES.map((p, i) => `<div class="${i < step ? 'on' : ''}">${p.short}</div>`).join('');
    const prev = top3.slice(0, Math.max(step - 1, 0)).reverse().map((r, i, arr) => {
      const pl = PLACES[arr.length - 1 - i];
      return `<div class="prev"><span class="pos" style="color:${pl.medal}">${pl.short}</span><span class="grow1">${esc(r.name)}</span><span>${esc(r.cook)}</span></div>`;
    }).join('');
    let big;
    if (step === 0) big = `<div class="big"><div class="q">?</div><div class="t">¿PREPARADOS?</div></div>`;
    else if (step <= 3) {
      const r = top3[step - 1]; const pl = PLACES[step - 1];
      big = `<div class="big anim">${TROPHY(pl.medal)}<div class="t">${pl.t}</div><div class="d">${esc(r.name)}</div><div class="c">${esc(r.cook)}</div><div class="s">${score(r)}</div></div>`;
    } else {
      big = `<div class="list" style="color:var(--ink)">${ranking.map((r, i) => `<div class="list-row"><b style="width:26px">${i + 1}º</b><span class="grow1">${esc(r.name)}</span><span class="muted">${r.n ? r.avg.toFixed(2).replace('.', ',') : '–'}</span></div>`).join('')}</div>`;
    }
    const btn = step < 3 ? `<button class="btn" data-action="next">${step === 0 ? 'Desvelar el 3er puesto' : 'Seguir'}</button>`
      : step === 3 ? '<button class="btn" data-action="next">Ver clasificación completa</button>' : '';
    body = `<div class="pills3">${pills}</div>${step <= 3 ? prev : ''}${big}${btn}<button class="back" data-action="end-reveal">Volver al panel</button>`;
  }
  app.innerHTML = `<div class="reveal"><div class="pad"><div class="brand" style="padding-top:4px"><div class="eyebrow">Solo administrador</div><h1>${title}</h1></div>${body}</div></div>`;
}

// ---------- Eventos ----------
app.addEventListener('toggle', (e) => {
  const k = e.target.dataset && e.target.dataset.key;
  if (k) { if (e.target.open) openDetails.add(k); else openDetails.delete(k); }
}, true);

app.addEventListener('change', (e) => {
  if (e.target.dataset.action === 'pick') { regPick = e.target.value; renderRegister(); document.getElementById('quien').focus(); }
});

app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.tagName === 'SELECT') return;
  const a = el.dataset.action;
  const pid = asKid || voter;
  switch (a) {
    case 'claim': if (regPick) claim(regPick); break;
    case 'go-admin': location.hash = '#admin'; window.scrollTo(0, 0); break;
    case 'tab': view = el.dataset.tab; render(); break;
    case 'notme': notMe(); break;
    case 'toggle': expanded = expanded === el.dataset.dish ? '' : el.dataset.dish; render(); break;
    case 'star': {
      const k = pid + '|' + el.dataset.dish;
      const arr = draft[k] || [];
      arr[+el.dataset.c] = +el.dataset.v;
      draft[k] = arr;
      render();
      break;
    }
    case 'save': el.disabled = true; await saveVote(pid, el.dataset.dish); break;
    case 'revote': await revote(pid, el.dataset.dish); break;
    case 'login':
      try { await signInWithPopup(auth, new GoogleAuthProvider()); }
      catch (err) { if (String(err.code).includes('popup')) await signInWithRedirect(auth, new GoogleAuthProvider()); else toast('No se ha podido entrar.'); }
      break;
    case 'logout': await signOut(auth); break;
    case 'init': await setState({ currentAct: 0, open: false }); break;
    case 'open-act': await setState({ currentAct: S.currentAct + 1, open: true }); break;
    case 'close-act': await setState({ currentAct: S.currentAct, open: false }); break;
    case 'reopen-act': await setState({ currentAct: S.currentAct, open: true }); break;
    case 'prev-act': if (S.currentAct >= 2) await setState({ currentAct: S.currentAct - 1, open: true }); break;
    case 'as-kid': {
      const k = el.dataset.pid;
      try { await setDoc(doc(db, 'participants', k), { uid: user.uid, name: person(k).name, at: serverTimestamp() }); } catch (err) { console.error(err); }
      asKid = k; expanded = null; render(); break;
    }
    case 'back-admin': asKid = null; expanded = null; render(); break;
    case 'release': try { await deleteDoc(doc(db, 'participants', el.dataset.pid)); toast('Nombre liberado'); } catch (err) { console.error(err); toast('No se ha podido liberar.'); } break;
    case 'reveal':
      try { reveal = { kind: el.dataset.kind, ranking: await computeRanking(el.dataset.kind), step: 0 }; render(); window.scrollTo(0, 0); }
      catch (err) { console.error(err); toast('No se han podido leer los votos.'); }
      break;
    case 'install':
      if (installEvt) { installEvt.prompt(); try { await installEvt.userChoice; } catch {} installEvt = null; render(); }
      break;
    case 'reset': resetStep = 1; render(); document.querySelector('.modal [data-action="reset-cancel"]')?.focus(); break;
    case 'reset-cancel': resetStep = 0; render(); break;
    case 'reset-next': resetStep = 2; render(); document.querySelector('.modal [data-action="reset-cancel"]')?.focus(); break;
    case 'reset-do':
      resetStep = 0;
      try {
        for (const col of ['votes', 'voted', 'participants']) {
          const docs = (await getDocs(collection(db, col))).docs;
          for (let i = 0; i < docs.length; i += 400) {
            const b = writeBatch(db);
            docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
            await b.commit();
          }
        }
        await setDoc(doc(db, 'state', 'main'), { currentAct: 0, open: false, delay: 0 });
        try { Object.keys(localStorage).filter((k) => k.startsWith('ct_')).forEach((k) => localStorage.removeItem(k)); } catch {}
        Object.keys(draft).forEach((k) => delete draft[k]);
        toast('Concurso reiniciado');
      } catch (err) { console.error(err); toast('No se ha podido reiniciar.'); }
      render();
      break;
    case 'delay': {
      const v = +el.dataset.d;
      const nd = v === 0 ? 0 : Math.max(-30, Math.min(120, delay() + v));
      await setState({ delay: nd });
      break;
    }
    case 'all-votes':
      try { reveal = { kind: 'all', data: await computeAllVotes() }; render(); window.scrollTo(0, 0); }
      catch (err) { console.error(err); toast('No se han podido leer los votos.'); }
      break;
    case 'next': reveal.step++; render(); break;
    case 'end-reveal': reveal = null; render(); break;
  }
});
