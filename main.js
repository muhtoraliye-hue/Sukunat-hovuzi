// SUKUNAT — menyu, lobbi, Telegram integratsiyasi
import * as THREE from 'three';
import { Game } from './game.js';
import { OnlineConn, LocalConn } from './net.js';
import { Sfx } from './audio.js';
import { Input } from './input.js';
import { Voice } from './voice.js';
import { SERVER_URL } from './config.js';
import { mapForLevel } from './world.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tg = window.Telegram?.WebApp?.initData !== undefined ? window.Telegram.WebApp : null;
const inTelegram = !!(tg && tg.initData);

const sfx = new Sfx();
const voice = new Voice(sfx);
const canvas = $('#c');
const input = new Input(canvas);
if (input.touch) document.body.classList.add('touch');

let renderer = null;
let conn = null;
let myId = null;
let room = null;
let game = null;
let screen = 'menu';
let soloStart = false;
const DIFF_NAMES = ['😌 Oson', '😐 Odatiy', '😈 Dahshat'];
let myDiff = 1;
let endPending = false;
let autoDeadline = 0;
let cfg = {};
const SERVER_WS = SERVER_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

// ---------- Telegram ----------
if (tg) {
  try {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();
    tg.setHeaderColor?.('#0d0f0c');
    tg.setBackgroundColor?.('#0d0f0c');
    tg.BackButton?.onClick(() => goBack());
  } catch {}
}
const tgUser = tg?.initDataUnsafe?.user;
const startRoom = (tg?.initDataUnsafe?.start_param || new URLSearchParams(location.search).get('room') || '').toUpperCase();

function haptic(kind) {
  const h = tg?.HapticFeedback;
  try {
    if (h && inTelegram) {
      if (kind === 'error' || kind === 'success' || kind === 'warning') h.notificationOccurred(kind);
      else h.impactOccurred(kind);
    } else if (navigator.vibrate && (kind === 'heavy' || kind === 'error')) navigator.vibrate(kind === 'error' ? [90, 50, 140] : 50);
  } catch {}
}

fetch('config.json')
  .then((r) => (r.ok ? r.json() : Promise.reject()))
  .then((c) => (cfg = c || {}))
  .catch(() => {
    // server yo'q (masalan, oddiy hosting yoki ko'rib chiqish nusxasi) — faqat yolg'iz rejim
    if (SERVER_URL) return;
    document.body.classList.add('offline');
    $('#net-state').textContent = "Bu nusxada server yo'q — faqat yolg'iz rejim. Online uchun serverga joylang.";
  });

// ---------- Ism ----------
const nameInput = $('#name');
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
nameInput.value = store.get('sk_name') || tgUser?.first_name || '';
// Shu qurilmaning doimiy belgisi (online sonini to'g'ri sanash uchun)
const VID = store.get('sk_vid') || (() => { const v = Math.random().toString(36).slice(2, 12); store.set('sk_vid', v); return v; })();
{
  const d = parseInt(store.get('sk_diff') ?? '1', 10);
  myDiff = d >= 0 && d <= 2 ? d : 1;
}
function playerName() {
  let n = nameInput.value.trim().slice(0, 16);
  if (!n) n = tgUser?.first_name || "O'yinchi" + Math.floor(Math.random() * 90 + 10);
  store.set('sk_name', n);
  return n;
}

// ---------- Kichik xabar ----------
let gtTimer;
function toast(msg) {
  const el = $('#gtoast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(gtTimer);
  gtTimer = setTimeout(() => el.classList.remove('on'), 3200);
}

// ---------- HUD (o'yin ichida) ----------
const hud = {
  _climb: null, _noise: -1, _danger: -1, _spec: undefined,
  setKeys(n, t) { $('#h-keys').textContent = `${n}/${t}`; },
  setStones(n) {
    $('#h-stones').textContent = n;
    $('#b-throw .cnt').textContent = n;
  },
  toast(msg, kind = '') {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = msg;
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3100);
  },
  banner(title, sub, kind = '') {
    const b = $('#banner');
    if (!title) { b.classList.remove('on'); return; }
    b.className = 'on ' + kind;
    b.querySelector('h2').textContent = title;
    b.querySelector('p').textContent = sub || '';
  },
  setPlayers(list) {
    $('#h-players').innerHTML = list
      .map((p) => `<span class="pp s${p.status}" style="--c:${p.color}">${p.status === 1 ? '💀 ' : p.status === 2 ? '🚪 ' : ''}${esc(p.name)}${p.me ? ' (siz)' : ''}</span>`)
      .join('');
  },
  setNoise(v) {
    if (Math.abs(v - this._noise) < 0.02) return;
    this._noise = v;
    $('#noise-fill').style.transform = `scaleX(${v.toFixed(3)})`;
    $('#noise').classList.toggle('hot', v > 0.45);
  },
  setDanger(v) {
    if (Math.abs(v - this._danger) < 0.01) return;
    this._danger = v;
    $('#vignette').style.opacity = v.toFixed(3);
  },
  pulse() {
    const v = $('#vignette');
    v.classList.remove('beat');
    void v.offsetWidth;
    v.classList.add('beat');
  },
  setBattery(pct, on) {
    const v = Math.ceil(pct);
    const key = v + '|' + on;
    if (key === this._bat) return;
    this._bat = key;
    $('#h-bat').textContent = v + '%';
    $('#bat-fill').style.transform = `scaleX(${(pct / 100).toFixed(3)})`;
    $('#bat').classList.toggle('low', pct < 20);
    $('#b-light').classList.toggle('off', !on);
  },
  setSilver(v) { $('#c-silver').classList.toggle('hidden', !v); },
  setAmulet(v) { $('#c-amulet').classList.toggle('hidden', !v); },
  setHidden(v) { $('#hidden').classList.toggle('on', !!v); },
  setEdge(v) { $('#edgewarn').classList.toggle('on', !!v); },
  setTalk(on, left = 0) {
    $('#talkind').classList.toggle('on', !!on);
    $('#b-talk').classList.toggle('rec', !!on);
    if (on) $('#talk-left').textContent = left.toFixed(1);
  },
  setRescue(p, name = '') {
    const el = $('#rescue');
    if (p < 0) {
      if (this._resc) { el.classList.remove('on'); this._resc = false; }
      return;
    }
    this._resc = true;
    el.classList.add('on');
    $('#rescue-name').textContent = name;
    $('#rescue-fill').style.transform = `scaleX(${p.toFixed(3)})`;
  },
  chat(m) {
    const box = $('#chatlog');
    const el = document.createElement('div');
    el.className = 'cl';
    const b = document.createElement('b');
    b.style.color = m.color || '#fff';
    b.textContent = (m.dead ? '💀 ' : '') + m.name + ': ';
    el.append(b, document.createTextNode(m.text));
    box.append(el);
    while (box.children.length > 6) box.firstChild.remove();
    setTimeout(() => el.classList.add('out'), 12000);
    setTimeout(() => el.remove(), 12600);
  },
  setClimb(b) {
    if (b === this._climb) return;
    this._climb = b;
    $('#b-jump').classList.toggle('climb', b);
    $('#b-jump .lbl').textContent = b ? 'CHIQ' : 'SAKRA';
  },
  setSpectate(name, multi) {
    const key = name + '|' + multi;
    if (key === this._spec) return;
    this._spec = key;
    $('#spec').classList.toggle('hidden', !name);
    $('#spec-name').textContent = name || '';
    $('#spec-hint').textContent = multi ? (input.touch ? '' : '· sichqoncha: keyingisi') : '';
    $('#b-next').classList.toggle('hidden', !(name && multi));
    $('#b-throw').classList.toggle('hidden', !!name);
    $('#b-jump').classList.toggle('hidden', !!name);
    $('#b-light').classList.toggle('hidden', !!name);
  },
  flash(kind) {
    const f = $('#flash');
    f.className = '';
    void f.offsetWidth;
    f.className = 'on ' + kind;
  },
  reset() {
    this._climb = null; this._noise = -1; this._danger = -1; this._spec = undefined; this._bat = '';
    $('#toasts').innerHTML = '';
    this.banner(null);
    this.setSpectate(null, false);
    this.setClimb(false);
    this.setNoise(0);
    this.setDanger(0);
    this.setBattery(100, true);
    this.setSilver(false);
    this.setAmulet(false);
    this.setHidden(false);
    this.setEdge(false);
    this.setTalk(false);
    this.setRescue(-1);
    $('#chatlog').innerHTML = '';
  },
};

// ---------- Ekranlar ----------
function show(name) {
  screen = name;
  if (name === 'menu') voice.release();
  for (const id of ['menu', 'lobby', 'end']) $('#' + id).classList.toggle('hidden', id !== name);
  const ing = name === 'game';
  document.body.classList.toggle('ingame', ing);
  $('#hud').classList.toggle('hidden', !ing);
  $('#touch').classList.toggle('hidden', !ing);
  $('#loading').classList.add('hidden');
  if (tg?.BackButton) {
    try { name === 'menu' ? tg.BackButton.hide() : tg.BackButton.show(); } catch {}
  }
}

function loading(on, text = 'Ulanmoqda...') {
  $('#loading').classList.toggle('hidden', !on);
  $('#loading p').textContent = text;
}

function renderLobby() {
  if (!room) return;
  $('#l-code').textContent = conn?.online ? room.code : 'SOLO';
  const slots = [];
  for (let i = 0; i < 4; i++) {
    const p = room.players[i];
    if (p) {
      const badge = [p.away ? '📡 uzildi' : '', p.id === room.host ? '👑 host' : '', p.id === myId ? 'siz' : ''].filter(Boolean).join(' · ');
      slots.push(`<div class="slot" style="--c:${p.color}"><span class="dot"></span>${esc(p.name)}<span class="badge">${badge}</span></div>`);
    } else slots.push(`<div class="slot empty">bo'sh joy...</div>`);
  }
  $('#l-players').innerHTML = slots.join('');
  const host = room.host === myId;
  $('#b-start').disabled = !host || room.state !== 'lobby';
  $('#b-start').textContent = host ? `▶ BOSHLASH (${room.players.length}/4)` : 'Host boshlashini kuting...';
  $('#l-hint').textContent = room.pub ? "Tezkor o'yin: boshqa o'yinchilar ham qo'shilishi mumkin" : "Kodni do'stlaringizga yuboring · 1–4 kishi";
  for (const b of document.querySelectorAll('#l-diff [data-d]')) {
    b.classList.toggle('on', Number(b.dataset.d) === (room.diff ?? 1));
    b.disabled = !host;
  }
  $('#l-diffnote').textContent = host ? "Qiyinlikni siz tanlaysiz · 10 bosqich" : `Qiyinlik: ${DIFF_NAMES[room.diff ?? 1]} · 10 bosqich`;
  autoDeadline = room.autoIn != null && room.state === 'lobby' ? Date.now() + room.autoIn * 1000 : 0;
  updateAuto();
}

function updateAuto() {
  const el = $('#l-auto');
  if (!autoDeadline) { el.textContent = ''; return; }
  const s = Math.max(0, Math.ceil((autoDeadline - Date.now()) / 1000));
  el.textContent = `⏱ O'yin ${s} soniyada o'zi boshlanadi`;
}
setInterval(updateAuto, 250);

// ---------- Aloqa holati (yuqoridagi chiziq) ----------
function netStatus(s) {
  $('#netbar').classList.toggle('hidden', s !== 'reconnecting');
}

function saveSession() {
  if (conn?.online && conn.sid && room) store.set('sk_sess', JSON.stringify({ sid: conn.sid, t: Date.now() }));
}
setInterval(saveSession, 5000);

// ---------- Aloqa ----------
function closeConn() {
  store.set('sk_sess', '');
  if (conn) {
    const c = conn;
    conn = null;
    c.close();
  }
  room = null;
  myId = null;
}

function wire(c) {
  c.onmsg = (m) => { if (c === conn) onMsg(m); };
  c.onstatus = (st) => { if (c === conn) netStatus(st); };
  c.onclose = (wasOpen) => {
    if (c !== conn) return;
    netStatus('online');
    store.set('sk_sess', '');
    conn = null;
    room = null;
    stopGame();
    show('menu');
    toast(wasOpen ? 'Server bilan aloqa uzildi' : "Serverga ulanib bo'lmadi. Yolg'iz rejimda o'ynab ko'ring.");
  };
}

function online() {
  if (conn && conn.online) return conn;
  closeConn();
  const c = new OnlineConn(SERVER_WS);
  conn = c;
  wire(c);
  c.send({ t: 'hello', name: playerName(), vid: VID });
  loading(true);
  return c;
}

// Sahifa qayta ochilganda (Telegram yopilib-ochilsa) o'yinga qaytishga urinish
function resumeOnline(sid) {
  closeConn();
  const c = new OnlineConn(SERVER_WS, sid);
  conn = c;
  wire(c);
  loading(true, "O'yinga qaytilmoqda...");
}

function onMsg(m) {
  switch (m.t) {
    case 'welcome':
      myId = m.id;
      if (m.resumed === true) {
        netStatus('online');
        if (game) hud.toast('✅ Qayta ulandingiz', 'good');
        if (!game && !room) loading(false);
      } else if (m.resumed === false) {
        // server bizni unutib qo'ygan (45 soniyadan ko'p o'tdi yoki server qayta yongan)
        netStatus('online');
        loading(false);
        conn?.send({ t: 'hello', name: playerName(), vid: VID });
        if (game || room) {
          stopGame();
          room = null;
          show('menu');
          toast("O'yinga qaytib bo'lmadi — kutish vaqti tugagan");
        }
      }
      saveSession();
      break;
    case 'room':
      room = m;
      saveSession();
      if (game && m.state === 'lobby' && !endPending) {
        // o'yin biz yo'qligimizda tugagan
        stopGame();
        show('lobby');
        renderLobby();
        toast("Siz yo'qligingizda o'yin tugadi");
        return;
      }
      if (game || screen === 'end') return renderLobby();
      if (!conn?.online) {
        if (soloStart && m.state === 'lobby') { soloStart = false; conn.send({ t: 'start' }); }
        return;
      }
      if (m.state === 'lobby') { show('lobby'); renderLobby(); }
      break;
    case 'start':
      beginGame(m);
      break;
    case 'sync':
      // qayta ulangandan keyin o'yin holati
      loading(false);
      if (game && game.world.seed === m.seed) game.applySync(m, false);
      else {
        beginGame({ seed: m.seed, players: m.players, level: m.level, diff: m.diff }, true);
        game.applySync(m, true);
      }
      break;
    case 'end':
      onEnd(m);
      break;
    case 'stage':
      // bosqich o'tildi — 4 soniyadan keyin keyingisi boshlanadi
      if (game) {
        hud.banner(`✅ ${m.done}-BOSQICH O'TILDI`, m.next >= 10 ? `Keyingisi — oxirgi, eng dahshatli bosqich: ${mapForLevel(m.next).name}...` : `Tayyorlaning: ${m.next}-bosqich — ${mapForLevel(m.next).name}`, 'win');
        sfx.chime();
        haptic('success');
      }
      break;
    case 'err':
      loading(false);
      toast(m.msg);
      if (!room) show('menu');
      break;
    case 'left':
      room = null;
      show('menu');
      break;
    case 'voice':
      game?.onVoice(m);
      break;
    case 'chat':
      if (game) {
        hud.chat(m);
        if (m.id !== myId) sfx.click?.();
      }
      break;
    default:
      game?.onMessage(m);
  }
}

// ---------- O'yin ----------
function ensureRenderer() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, input.touch ? 1.5 : 2));
}

function beginGame(m, resumed = false) {
  stopGame();
  ensureRenderer();
  show('game');
  hud.reset();
  input.reset();
  input.enabled = true;
  sfx.unlock();
  sfx.ambience(true);
  document.body.classList.toggle('solo', !conn?.online);
  game = new Game({ renderer, conn, myId, start: m, input, sfx, hud, haptic, voice });
  if (!resumed) {
    const L = m.level || 1, nk = game.world.keys.length, dn = DIFF_NAMES[m.diff ?? 1], mn = game.world.mapName;
    if (L === 1) hud.banner('SUKUNAT', `1-bosqich · ${mn} · ${dn} · ${nk} ta kalitni toping`, 'intro');
    else if (L >= 10) hud.banner('10-BOSQICH', `${mn}. Oxirgi va eng dahshatlisi. ${game.world.monsters.length} ta monstr...`, 'dead');
    else hud.banner(`${L}-BOSQICH · ${mn.toUpperCase()}`, `${dn} · ${nk} ta kalit · ${game.world.monsters.length} ta monstr`, 'intro');
    setTimeout(() => game && hud.banner(null), 3000);
  }
  endPending = false;
  if (inTelegram && input.touch && tg.isVersionAtLeast?.('8.0')) {
    try { tg.requestFullscreen(); } catch {}
  }
}

function stopGame() {
  if (game) {
    game.stop();
    game = null;
  }
  input.enabled = false;
  input.reset();
  sfx.ambience(false);
  if (document.pointerLockElement) document.exitPointerLock?.();
  if (inTelegram && tg.isFullscreen) {
    try { tg.exitFullscreen(); } catch {}
  }
}

function onEnd(m) {
  endPending = true;
  setTimeout(() => {
    endPending = false;
    stopGame();
    const mm = Math.floor(m.secs / 60), ss = String(m.secs % 60).padStart(2, '0');
    const dn = DIFF_NAMES[m.diff ?? 1];
    if (m.final) {
      $('#end').className = 'screen final';
      $('#e-title').textContent = "NURLI YO'L ✨";
      $('#e-sub').textContent = `10 bosqichning hammasidan o'tdingiz! · ${dn} · Vaqt: ${mm}:${ss}`;
      sfx.chime();
      setTimeout(() => sfx.chime(), 450);
    } else {
      $('#end').className = 'screen ' + (m.win ? 'win' : 'lose');
      $('#e-title').textContent = m.win ? 'QOCHIB QUTULDINGIZ' : 'HAMMA USHLANDI';
      $('#e-sub').textContent = `${m.level || 1}-bosqichgacha yetdingiz · ${dn} · Vaqt: ${mm}:${ss}`;
    }
    $('#e-list').innerHTML = m.res
      .map((r) => `<div class="slot" style="--c:${r.color}"><span class="dot"></span>${esc(r.name)}<span class="badge">${r.escaped ? '🚪 qutuldi' : '💀 ushlandi'}</span></div>`)
      .join('');
    $('#b-again').textContent = conn?.online ? 'Lobbiga qaytish' : "Qayta o'ynash";
    show('end');
  }, 600);
}

function goBack() {
  sfx.click();
  if (screen === 'game') return confirmLeave();
  if (screen === 'lobby' || screen === 'end') return leave();
}

let leaveAsk = 0;
function confirmLeave() {
  if (inTelegram && tg.showConfirm) {
    try { tg.showConfirm("O'yindan chiqasizmi?", (ok) => ok && leave()); return; } catch {}
  }
  // brauzerda (va iframe ichida) confirm() ishlamasligi mumkin — ikki marta bosish
  if (Date.now() - leaveAsk < 2500) return leave();
  leaveAsk = Date.now();
  hud.toast('Chiqish uchun ✕ ni yana bosing', '');
}

function leave() {
  store.set('sk_sess', '');
  stopGame();
  if (conn?.online) conn.send({ t: 'leave' });
  else closeConn();
  room = null;
  show('menu');
}

function inviteLink(code) {
  if (cfg.bot && cfg.app) return `https://t.me/${cfg.bot}/${cfg.app}?startapp=${code}`;
  if (cfg.bot) return `https://t.me/${cfg.bot}?start=${code}`;
  return `${location.origin}${location.pathname}?room=${code}`;
}

// ---------- Tugmalar ----------
const tap = (sel, fn) => $(sel).addEventListener('click', (e) => { sfx.unlock(); sfx.click(); fn(e); });
function renderDiff() {
  for (const b of document.querySelectorAll('#diff-menu [data-d]')) b.classList.toggle('on', Number(b.dataset.d) === myDiff);
}
renderDiff();
for (const b of document.querySelectorAll('[data-d]')) {
  b.addEventListener('click', () => {
    sfx.unlock();
    sfx.click();
    myDiff = Number(b.dataset.d);
    store.set('sk_diff', String(myDiff));
    renderDiff();
    if (b.closest('#l-diff') && room && room.host === myId) conn?.send({ t: 'diff', d: myDiff });
  });
}
tap('#b-quick', () => { const c = online(); c.send({ t: 'quick' }); c.send({ t: 'diff', d: myDiff }); });
tap('#b-create', () => { const c = online(); c.send({ t: 'create' }); c.send({ t: 'diff', d: myDiff }); });
tap('#b-join', () => {
  const code = $('#code').value.trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) return toast('Kod 4 ta harfdan iborat');
  online().send({ t: 'join', code });
});
tap('#b-solo', () => {
  closeConn();
  conn = new LocalConn();
  wire(conn);
  soloStart = true;
  conn.send({ t: 'hello', name: playerName() });
  conn.send({ t: 'create' });
  conn.send({ t: 'diff', d: myDiff });
});
tap('#b-start', () => conn?.send({ t: 'start' }));
tap('#b-leave', () => leave());
tap('#b-invite', () => {
  if (!room) return;
  const link = inviteLink(room.code);
  const text = `🕯 SUKUNAT: men bilan o'yna! Xona kodi: ${room.code}`;
  if (inTelegram) {
    try { tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`); return; } catch {}
  }
  if (navigator.share) navigator.share({ title: 'SUKUNAT', text, url: link }).catch(() => {});
  else navigator.clipboard?.writeText(link).then(() => toast('Havola nusxalandi'), () => toast(link));
});
tap('#b-again', () => {
  if (conn?.online) { show('lobby'); renderLobby(); }
  else if (conn) conn.send({ t: 'start' });
  else show('menu');
});
tap('#b-menu', () => leave());
$('#b-exit').addEventListener('click', () => confirmLeave());
$('#code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
$('#code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#b-join').click(); });
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'Enter' && screen === 'game' && conn?.online) { e.preventDefault(); openChat(); return; }
  if (e.key === 'Escape' && screen === 'game' && !document.pointerLockElement) confirmLeave();
});

// ---------- Chat (o'yin ichida; ushlanganlar ham yoza oladi) ----------
const chatBox = $('#chatbox'), chatIn = $('#chat-in');
function openChat() {
  if (!game || !conn?.online) return;
  input.release();
  if (document.pointerLockElement) document.exitPointerLock?.();
  chatBox.classList.remove('hidden');
  setTimeout(() => chatIn.focus(), 30);
}
function closeChat() {
  chatBox.classList.add('hidden');
  chatIn.value = '';
  chatIn.blur();
}
function sendChat(text) {
  text = String(text || '').trim();
  if (text && conn?.online) conn.send({ t: 'chat', text });
  closeChat();
}
chatBox.addEventListener('submit', (e) => { e.preventDefault(); sendChat(chatIn.value); });
chatIn.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeChat(); });
$('#chat-x').addEventListener('click', closeChat);
document.querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', () => sendChat(b.dataset.say)));
$('#b-chat').addEventListener('click', openChat);

// ---------- "Hozir online / jami kirganlar" (menyuda) ----------
const HTTP_BASE = SERVER_URL ? SERVER_URL.replace(/^ws/, 'http').replace(/\/ws\/?$/, '') : '';
let hiPending = !store.get('sk_seen');
if (hiPending && tg?.CloudStorage && tg.isVersionAtLeast?.('6.9')) {
  // boshqa telefonda kirgan bo'lsa ham qayta sanalmasin
  try { tg.CloudStorage.getItem('sk_seen', (err, v) => { if (!err && v) { hiPending = false; store.set('sk_seen', '1'); } }); } catch {}
}
let live = null, liveI = 0;
async function pollStats() {
  if (document.visibilityState === 'hidden' || screen === 'game') return;
  let q = `?v=${encodeURIComponent(VID)}`;
  const hi = hiPending;
  if (hi) q += `&hi=1&u=${encodeURIComponent(tgUser?.id || '')}`;
  try {
    const r = await fetch(HTTP_BASE + '/stats' + q, { cache: 'no-store' });
    if (!r.ok) throw 0;
    const st = await r.json();
    if (hi) {
      hiPending = false;
      store.set('sk_seen', '1');
      try { tg?.CloudStorage?.setItem('sk_seen', '1', () => {}); } catch {}
    }
    renderLive(st);
  } catch {
    $('#live').classList.add('hidden');
    $('#lv-msg').textContent = '';
  }
}
function liveMsgs() {
  const st = live, m = [];
  const others = Math.max(0, st.on - 1);
  if (st.wait > 0) m.push(`⚡ ${st.wait} kishi tezkor o'yinda sherik kutyapti — sen ham kir!`);
  if (st.pl > 0) m.push(`🎮 Hozir ${st.pl} kishi monstrlardan qochyapti. Sen ham qo'shil!`);
  if (others > 0) m.push(`🟢 Sen bilan birga yana ${others} kishi online. Tezkor o'yinni bos!`);
  if (st.tot > 0) m.push(`👥 ${st.tot} kishi allaqachon hovuzga tushgan. Sen-chi? 😈`);
  if (!st.wait && !st.pl && !others) m.push("🕯 Hovuz hozircha jim... Birinchi bo'lib kir va do'stlaringni chaqir!");
  return m;
}
function showLiveMsg() {
  if (!live) return;
  const m = liveMsgs();
  const el = $('#lv-msg');
  el.classList.remove('in');
  void el.offsetWidth;
  el.textContent = m[liveI % m.length];
  el.classList.add('in');
}
function renderLive(st) {
  const first = !live;
  live = st;
  $('#live').classList.remove('hidden');
  $('#lv-on').textContent = st.on;
  $('#lv-pl').textContent = st.pl;
  $('#lv-tot').textContent = st.tot;
  $('#b-quick').classList.toggle('hot', st.wait > 0);
  if (first) showLiveMsg();
}
setTimeout(pollStats, 700);
setInterval(pollStats, 8000);
setInterval(() => { liveI++; showLiveMsg(); }, 4500);

// Har qanday birinchi teginish — ovozni yoqadi (brauzer talabi)
addEventListener('pointerdown', () => sfx.unlock());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    conn?.kick?.();
    sfx.resume();
  } else sfx.pause();
});

// ---------- Ishga tushirish ----------
show('menu');
$('#net-state').textContent = inTelegram ? `Salom, ${tgUser?.first_name || "o'yinchi"}!` : '';
const lastSess = (() => { try { return JSON.parse(store.get('sk_sess') || 'null'); } catch { return null; } })();
if (/^[A-Z]{4}$/.test(startRoom)) {
  online().send({ t: 'join', code: startRoom });
} else if (lastSess?.sid && Date.now() - lastSess.t < 60000) {
  resumeOnline(lastSess.sid);
}
window.__sukunat = { get game() { return game; }, get room() { return room; }, get conn() { return conn; }, sfx, input };
