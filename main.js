// SUKUNAT — menyu, lobbi, Telegram integratsiyasi
import * as THREE from 'three';
import { Game } from './game.js';
import { OnlineConn, LocalConn } from './net.js';
import { Sfx } from './audio.js';
import { Input } from './input.js';
import { Voice } from './voice.js';
import { SERVER_URL } from './config.js';
import { mapForLevel } from './world.js';
import { HATS } from './models.js';
import { tr, LANG, setLang, translateDom } from './i18n.js';

const $ = (s) => document.querySelector(s);
translateDom(document.body);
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
let tutStart = false;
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
    $('#net-state').textContent = tr("Bu nusxada server yo'q — faqat yolg'iz rejim. Online uchun serverga joylang.");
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
// ---------- Rol, kiyim, sozlamalar, yutuqlar ----------
const CLASSES = {
  medic: { icon: '🩺', name: 'Medik', desc: "Do'stlarni 2 baravar tez qutqaradi (0.5 soniya)" },
  elec: { icon: '🔋', name: 'Elektrik', desc: "Batareya 2 baravar uzoq yetadi, fonarik kuchliroq" },
  scout: { icon: '🧭', name: 'Skaut', desc: "Kalitlar ustida oltin nur ko'radi — uzoqdan topadi" },
  thrower: { icon: '🪨', name: 'Otuvchi', desc: "6 ta tosh bilan boshlaydi va uzoqroq otadi" },
};
const ACH = {
  tut: "O'rganishni tugating",
  first: 'Birinchi marta eshikdan qochib chiqing',
  hide: 'Kabinada yashiring',
  dry: "Suvga bir marta ham tushmasdan bosqichni o'ting",
  savior: "Do'stingizni qafasdan qutqaring",
  lvl5: '5-bosqichga yeting',
  secret: 'Yashirin xonani oching',
  final: "10 bosqichning hammasini o'ting",
  hunter: "Monstr bo'lib g'alaba qiling",
  code: "Devordagi 4 ta raqamning hammasini toping",
  silent: "💀 Jimjitlik rejimida bosqichni o'ting",
};
const readJSON = (k, d) => { try { return JSON.parse(store.get(k) || '') ?? d; } catch { return d; } };
let myCls = CLASSES[store.get('sk_cls')] ? store.get('sk_cls') : 'medic';
let myHat = HATS[store.get('sk_hat')] ? store.get('sk_hat') : 'none';
const achs = new Set(readJSON('sk_ach', []));
const owned = new Set(readJSON('sk_own', []));
const settings = {
  gfx: (() => { const g = parseInt(store.get('sk_gfx') ?? '', 10); return g >= 0 && g <= 2 ? g : input.touch ? 1 : 2; })(),
  hard: store.get('sk_hard') === '1',
  mic: store.get('sk_mic') !== '0',
  hear: store.get('sk_hear') !== '0',
  vol: (() => { const v = parseInt(store.get('sk_vol') ?? '100', 10); return v >= 0 && v <= 100 ? v : 100; })(),
};
voice.setEnabled(settings.mic);
voice.hear = settings.hear;
sfx.setVolume(settings.vol / 100);

// Telegram bulutida saqlash (boshqa telefonda ham yutuqlar va xaridlar saqlanadi)
const cloud = inTelegram && tg.CloudStorage && tg.isVersionAtLeast?.('6.9') ? tg.CloudStorage : null;
function saveProgress() {
  store.set('sk_ach', JSON.stringify([...achs]));
  store.set('sk_own', JSON.stringify([...owned]));
  try {
    cloud?.setItem('sk_ach', JSON.stringify([...achs]), () => {});
    cloud?.setItem('sk_own', JSON.stringify([...owned]), () => {});
  } catch {}
}
if (cloud) {
  try {
    cloud.getItems(['sk_ach', 'sk_own'], (err, v) => {
      if (err || !v) return;
      let more = false;
      for (const [k, set] of [['sk_ach', achs], ['sk_own', owned]]) {
        try { for (const x of JSON.parse(v[k] || '[]')) if (!set.has(x)) { set.add(x); more = true; } } catch {}
      }
      if (more) { saveProgress(); renderWardrobe(); }
    });
  } catch {}
}
const hatUnlocked = (h) => h === 'none' || (HATS[h]?.ach && achs.has(HATS[h].ach)) || owned.has(h);

function unlockAch(id) {
  if (!ACH[id] || achs.has(id)) return;
  achs.add(id);
  saveProgress();
  const hat = Object.entries(HATS).find(([, v]) => v.ach === id);
  const msg = tr('🏅 Yutuq: ') + tr(ACH[id]) + (hat ? ` — ${hat[1].icon} ${tr(hat[1].name)} ` + tr('ochildi!') : '');
  if (game) hud.toast(msg, 'good');
  else toast(msg);
  sfx.chime();
  haptic('success');
  renderWardrobe();
}

function sendProfile() {
  conn?.send({ t: 'prof', cls: myCls, hat: myHat });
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
  el.textContent = tr(msg);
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
    el.textContent = tr(msg);
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3100);
  },
  banner(title, sub, kind = '') {
    const b = $('#banner');
    if (!title) { b.classList.remove('on'); return; }
    b.className = 'on ' + kind;
    b.querySelector('h2').textContent = tr(title);
    b.querySelector('p').textContent = tr(sub || '');
  },
  setPlayers(list) {
    $('#h-players').innerHTML = list
      .map((p) => `<span class="pp s${p.status}" style="--c:${p.color}">${p.status === 1 ? '💀 ' : p.status === 2 ? '🚪 ' : p.status === 3 ? '😈 ' : ''}${esc(p.name)}${p.me ? tr(' (siz)') : ''}</span>`)
      .join('');
  },
  setTut(text, i, n) {
    const el = $('#tut');
    el.classList.toggle('hidden', !text);
    if (text) {
      $('#tut-step').textContent = `${i}/${n}`;
      $('#tut-text').textContent = tr(text);
    }
  },
  setMonGrace(n) {
    if (n === this._grace) return;
    this._grace = n;
    $('#mongrace').classList.toggle('on', n > 0);
    if (n > 0) $('#mongrace b').textContent = n;
  },
  setLunge(cd) {
    const v = cd > 0 ? Math.ceil(cd) : 0;
    if (v === this._lunge) return;
    this._lunge = v;
    $('#b-jump .lbl').textContent = v ? `⏳${v}` : tr('HUJUM');
    $('#b-jump').classList.toggle('cool', v > 0);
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
    // plyonka donasi: xavf oshgan sari kuchayadi
    $('#grain').style.opacity = (0.05 + v * 0.32).toFixed(3);
  },
  scare() {
    const el = $('#scare');
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  },
  setCode(digits) {
    const c = $('#c-code');
    c.classList.toggle('hidden', !digits);
    if (!digits) return;
    this._code = digits;
    $('#h-code').textContent = digits.map((d) => (d == null ? '_' : d)).join(' ');
    if (!$('#keypad').classList.contains('hidden')) renderKeypad();
  },
  setKeypad(on, digits) {
    if (digits) this._code = digits;
    kpVal = '';
    $('#keypad').classList.toggle('hidden', !on);
    if (on) renderKeypad();
  },
  keypadBad() {
    const k = $('#keypad');
    k.classList.remove('bad');
    void k.offsetWidth;
    k.classList.add('bad');
    kpVal = '';
    renderKeypad();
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
    if (document.body.classList.contains('monmode')) return;
    if (b === this._climb) return;
    this._climb = b;
    $('#b-jump').classList.toggle('climb', b);
    $('#b-jump .lbl').textContent = tr(b ? 'CHIQ' : 'SAKRA');
  },
  setSpectate(name, multi) {
    const key = name + '|' + multi;
    if (key === this._spec) return;
    this._spec = key;
    $('#spec').classList.toggle('hidden', !name);
    $('#spec-name').textContent = name || '';
    $('#spec-hint').textContent = multi ? (input.touch ? '' : tr('· sichqoncha: keyingisi')) : '';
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
    this._climb = null; this._noise = -1; this._danger = -1; this._spec = undefined; this._bat = ''; this._grace = -1; this._lunge = -1;
    this.setTut(null);
    this.setMonGrace(0);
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
    this.setCode(null);
    this.setKeypad(false);
    $('#chatlog').innerHTML = '';
  },
};

// ---------- Kodli qulf klaviaturasi ----------
let kpVal = '';
function renderKeypad() {
  $('#kp-disp').textContent = (kpVal + '____').slice(0, 4);
  const d = hud._code;
  const known = d ? d.map((x, i) => (x == null ? null : `#${i + 1}=${x}`)).filter(Boolean) : [];
  $('#kp-known').textContent = known.length ? tr('Topilgan: ') + known.join('  ') : tr('Raqamlar devorlarda — fonarik bilan qarang');
}
function kpPress(k) {
  if (!game || $('#keypad').classList.contains('hidden')) return;
  sfx.click();
  haptic('light');
  if (k === 'del') kpVal = kpVal.slice(0, -1);
  else if (k === 'ok') {
    if (kpVal.length === 4) conn?.send({ t: 'code', c: kpVal });
    else hud.toast('🔢 4 ta raqam tering', '');
  } else if (/^\d$/.test(k) && kpVal.length < 4) kpVal += k;
  renderKeypad();
}
$('#keypad').addEventListener('click', (e) => {
  const b = e.target.closest('[data-k]');
  if (b) kpPress(b.dataset.k);
});
// kompyuterda: klaviatura raqamlari (signal tugmalari o'rniga)
addEventListener('keydown', (e) => {
  if (!game || $('#keypad').classList.contains('hidden') || e.target.tagName === 'INPUT') return;
  let k = null;
  if (/^\d$/.test(e.key)) k = e.key;
  else if (e.key === 'Backspace') k = 'del';
  else if (e.key === 'Enter') k = 'ok';
  if (!k) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  kpPress(k);
}, true);

// ---------- Plyonka donasi (shovqinli tekstura) ----------
(() => {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const g = c.getContext('2d');
    const img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.random() < 0.5 ? 0 : 30 + Math.random() * 60;
    }
    g.putImageData(img, 0, 0);
    $('#grain').style.backgroundImage = `url(${c.toDataURL()})`;
  } catch {}
})();

// ---------- Ekranlar ----------
let langPending = false;
function show(name) {
  if (name === 'menu' && langPending) {
    langPending = false;
    location.reload();
    return;
  }
  screen = name;
  if (name === 'menu') voice.release();
  for (const id of ['menu', 'lobby', 'end', 'wardrobe', 'top']) $('#' + id).classList.toggle('hidden', id !== name);
  if (name !== 'game') $('#settings').classList.add('hidden');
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
  $('#loading p').textContent = tr(text);
}

function renderLobby() {
  if (!room) return;
  $('#l-code').textContent = conn?.online ? room.code : 'SOLO';
  const slots = [];
  for (let i = 0; i < 4; i++) {
    const p = room.players[i];
    if (p) {
      const badge = [p.away ? tr('📡 uzildi') : '', p.id === room.host ? tr('👑 host') : '', p.id === myId ? tr('siz') : ''].filter(Boolean).join(' · ');
      const icons = `${CLASSES[p.cls]?.icon || ''}${p.hat && p.hat !== 'none' ? HATS[p.hat]?.icon || '' : ''}`;
      slots.push(`<div class="slot" style="--c:${p.color}"><span class="dot"></span>${esc(p.name)} <span class="ico">${icons}</span><span class="badge">${esc(badge)}</span></div>`);
    } else slots.push(`<div class="slot empty">${tr("bo'sh joy...")}</div>`);
  }
  $('#l-players').innerHTML = slots.join('');
  const host = room.host === myId;
  $('#b-start').disabled = !host || room.state !== 'lobby';
  $('#b-start').textContent = host ? tr('▶ BOSHLASH') + ` (${room.players.length}/4)` : tr('Host boshlashini kuting...');
  $('#l-hint').textContent = tr(room.pub ? "Tezkor o'yin: boshqa o'yinchilar ham qo'shilishi mumkin" : "Kodni do'stlaringizga yuboring · 1–4 kishi");
  for (const b of document.querySelectorAll('#l-diff [data-d]')) {
    b.classList.toggle('on', Number(b.dataset.d) === (room.diff ?? 1));
    b.disabled = !host;
  }
  const hunt = room.mode === 'hunt';
  $('#l-diffnote').textContent = hunt
    ? tr("😈 Bittangiz monstr bo'lasiz (tasodifiy). U ko'r — faqat tovushni ko'radi. Odamlar kalitlarni yig'ib qochadi.")
    : host ? tr("Qiyinlikni siz tanlaysiz · 10 bosqich") : tr('Qiyinlik: ') + tr(DIFF_NAMES[room.diff ?? 1]) + tr(' · 10 bosqich');
  renderHard($('#l-hard'), !!room.hard);
  $('#l-hard').disabled = !host;
  $('#l-hard').classList.toggle('hidden', hunt);
  for (const b of document.querySelectorAll('#l-mode [data-mode]')) {
    b.classList.toggle('on', b.dataset.mode === (room.mode || 'coop'));
    b.disabled = !host;
  }
  if (host && hunt && room.players.length < 2) {
    $('#b-start').disabled = true;
    $('#b-start').textContent = tr('Kamida 2 kishi kerak');
  }
  renderCls();
  autoDeadline = room.autoIn != null && room.state === 'lobby' ? Date.now() + room.autoIn * 1000 : 0;
  updateAuto();
}

function updateAuto() {
  const el = $('#l-auto');
  if (!autoDeadline) { el.textContent = ''; return; }
  const s = Math.max(0, Math.ceil((autoDeadline - Date.now()) / 1000));
  el.textContent = tr(`⏱ O'yin ${s} soniyada o'zi boshlanadi`);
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
  c.send({ t: 'hello', name: playerName(), vid: VID, cls: myCls, hat: myHat });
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
        conn?.send({ t: 'hello', name: playerName(), vid: VID, cls: myCls, hat: myHat });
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
        if (soloStart && m.state === 'lobby') { soloStart = false; conn.send({ t: 'start', tut: tutStart }); tutStart = false; }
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
        beginGame({ seed: m.seed, players: m.players, level: m.level, diff: m.diff, mode: m.mode, mon: m.mon, tut: m.tut, hard: !!m.hard && m.mode !== 'hunt' && !m.tut }, true);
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
        if (m.hard) unlockAch('silent');
      }
      submitScore(m.done, m.secs, m.diff, m.hard);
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
  renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.gfx >= 1, powerPreference: 'high-performance' });
  applyGfx();
}

function applyGfx() {
  document.body.classList.toggle('gfx0', settings.gfx === 0);
  if (!renderer) return;
  const dpr = devicePixelRatio || 1;
  renderer.setPixelRatio(settings.gfx === 0 ? Math.min(dpr, 0.85) : settings.gfx === 1 ? Math.min(dpr, input.touch ? 1.25 : 1.5) : Math.min(dpr, 2));
  game?.resize();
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
  const isMon = m.mode === 'hunt' && m.mon === myId;
  document.body.classList.toggle('monmode', isMon);
  document.body.classList.toggle('tutmode', !!m.tut);
  document.body.classList.toggle('nomic', !settings.mic);
  document.body.classList.toggle('hardmode', !!m.hard);
  game = new Game({ renderer, conn, myId, start: m, input, sfx, hud, haptic, voice, gfx: settings.gfx, onAch: unlockAch });
  if (isMon) hud.setLunge(0);
  if (!resumed) {
    const L = m.level || 1, nk = game.world.keys.length, dn = tr(DIFF_NAMES[m.diff ?? 1]), mn = tr(game.world.mapName);
    const monName = m.players.find((p) => p.id === m.mon)?.name || '?';
    if (m.tut) hud.banner("📚 O'RGANISH", "Yuqoridagi ko'rsatmalarga amal qiling. Monstr ushlasa — qaytadan boshlaysiz", 'intro');
    else if (isMon) hud.banner('😈 SIZ — MONSTR', `${mn}. Ko'rmaysiz — faqat tovush to'lqinlarini sezasiz. Odamlarni suvda yoki platforma chetida ushlang!`, 'dead');
    else if (m.mode === 'hunt') hud.banner(`😈 MONSTR — ${monName}`, `${mn}. U ko'r, lekin har bir shovqinni ko'radi. ${nk} ta kalitni yig'ib qoching!`, 'dead');
    else if (m.hard && L === 1) hud.banner('💀 JIMJITLIK', `${mn} · ${dn} · Bitta jon. Ekranda hech narsa yo'q. Faqat siz va qorong'ilik...`, 'dead');
    else if (L === 1) hud.banner('SUKUNAT', `1-bosqich · ${mn} · ${dn} · ${nk} ta kalitni toping`, 'intro');
    else if (L >= 10) hud.banner('10-BOSQICH', `${mn}. Oxirgi va eng dahshatlisi. ${game.world.monsters.length} ta monstr...`, 'dead');
    else hud.banner(`${L}-BOSQICH · ${mn.toUpperCase()}`, `${dn} · ${nk} ta kalit · ${game.world.monsters.length} ta monstr`, 'intro');
    setTimeout(() => game && hud.banner(null), m.mode === 'hunt' || m.tut ? 4500 : 3000);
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
  sfx.duck(1);
  document.body.classList.remove('monmode', 'tutmode', 'hardmode');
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
    const dn = tr(DIFF_NAMES[m.diff ?? 1]) + (m.hard ? ' · 💀' : '');
    if (m.tut) {
      $('#end').className = 'screen ' + (m.win ? 'win' : 'lose');
      $('#e-title').textContent = m.win ? "O'RGANISH TUGADI 🎓" : "O'RGANISH TO'XTADI";
      $('#e-sub').textContent = m.win ? "Endi haqiqiy o'yinga tayyorsiz! Tezkor o'yin yoki do'stlar bilan xona oching." : "Keyinroq yana urinib ko'ring";
      if (m.win) {
        store.set('sk_tutdone', '1');
        $('#b-tut').classList.remove('hot');
        unlockAch('tut');
      }
    } else if (m.mode === 'hunt') {
      const iAmMon = m.monId === myId;
      const won = iAmMon ? m.monWin : !m.monWin;
      $('#end').className = 'screen ' + (won ? 'win' : 'lose');
      $('#e-title').textContent = m.monLeft ? 'MONSTR CHIQIB KETDI' : m.monWin ? "MONSTR G'OLIB 😈" : 'ODAMLAR QOCHIB QUTULDI';
      $('#e-sub').textContent = (iAmMon ? (m.monWin ? "Siz hammasini tutdingiz!" : 'Ular sizdan qochib ketdi...') : won ? "Siz g'olib jamoadasiz!" : 'Monstr sizlarni tutdi...') + ` · Vaqt: ${mm}:${ss}`;
      if (iAmMon && m.monWin) unlockAch('hunter');
    } else if (m.final) {
      unlockAch('final');
      if (m.hard) unlockAch('silent');
      submitScore(m.level || 10, m.secs, m.diff, m.hard);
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
      .map((r) => `<div class="slot" style="--c:${r.color}"><span class="dot"></span>${esc(r.name)}<span class="badge">${tr(r.mon ? '😈 monstr' : r.escaped ? '🚪 qutuldi' : '💀 ushlandi')}</span></div>`)
      .join('');
    $('#e-title').textContent = tr($('#e-title').textContent);
    $('#e-sub').textContent = tr($('#e-sub').textContent);
    $('#b-again').textContent = tr(conn?.online ? 'Lobbiga qaytish' : "Qayta o'ynash");
    show('end');
  }, 600);
}

function goBack() {
  sfx.click();
  if (screen === 'game') return confirmLeave();
  if (screen === 'wardrobe' || screen === 'top') return show('menu');
  if (screen === 'lobby' || screen === 'end') return leave();
}

let leaveAsk = 0;
function confirmLeave() {
  if (inTelegram && tg.showConfirm) {
    try { tg.showConfirm(tr("O'yindan chiqasizmi?"), (ok) => ok && leave()); return; } catch {}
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
tap('#b-quick', () => { const c = online(); c.send({ t: 'quick' }); c.send({ t: 'diff', d: myDiff }); c.send({ t: 'hard', on: settings.hard }); });
tap('#b-create', () => { const c = online(); c.send({ t: 'create' }); c.send({ t: 'diff', d: myDiff }); c.send({ t: 'hard', on: settings.hard }); });
tap('#b-join', () => {
  const code = $('#code').value.trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) return toast('Kod 4 ta harfdan iborat');
  online().send({ t: 'join', code });
});
function startSolo(tut) {
  closeConn();
  conn = new LocalConn();
  wire(conn);
  soloStart = true;
  tutStart = !!tut;
  conn.send({ t: 'hello', name: playerName(), cls: myCls, hat: myHat });
  conn.send({ t: 'create' });
  conn.send({ t: 'diff', d: tut ? 0 : myDiff });
  conn.send({ t: 'hard', on: !tut && settings.hard });
}

// ---------- 💀 Jimjitlik (bitta jon, HUD yo'q) ----------
function renderHard(el, on) {
  el.classList.toggle('on', on);
  el.textContent = tr(on ? "💀 Jimjitlik: YOQILGAN (bitta jon, HUD yo'q)" : "💀 Jimjitlik rejimi: o'chiq");
}
renderHard($('#hard-menu'), settings.hard);
tap('#hard-menu', () => {
  settings.hard = !settings.hard;
  store.set('sk_hard', settings.hard ? '1' : '0');
  renderHard($('#hard-menu'), settings.hard);
  if (settings.hard) toast("💀 Jimjitlik: bitta jon, ekranda hech narsa yo'q, fonarik kuchsiz. Reytingda katta bonus!");
});
tap('#l-hard', () => {
  if (room && room.host === myId) conn?.send({ t: 'hard', on: !room.hard });
});
tap('#b-solo', () => startSolo(false));
tap('#b-tut', () => startSolo(true));
if (!store.get('sk_tutdone')) $('#b-tut').classList.add('hot');
tap('#b-start', () => conn?.send({ t: 'start' }));

// ---------- Rol tanlash (menyu va lobbi) ----------
function renderCls() {
  for (const b of document.querySelectorAll('[data-cls]')) b.classList.toggle('on', b.dataset.cls === myCls);
  for (const el of document.querySelectorAll('.cls-desc')) el.textContent = `${CLASSES[myCls].icon} ${tr(CLASSES[myCls].name)}: ${tr(CLASSES[myCls].desc)}`;
}
renderCls();
for (const b of document.querySelectorAll('[data-cls]')) {
  b.addEventListener('click', () => {
    sfx.unlock();
    sfx.click();
    myCls = b.dataset.cls;
    store.set('sk_cls', myCls);
    renderCls();
    sendProfile();
  });
}

// ---------- O'yin turi (lobbi, host tanlaydi) ----------
for (const b of document.querySelectorAll('#l-mode [data-mode]')) {
  b.addEventListener('click', () => {
    sfx.unlock();
    sfx.click();
    if (room && room.host === myId) conn?.send({ t: 'mode', m: b.dataset.mode });
  });
}

// ---------- Kiyimlar va yutuqlar ----------
function renderWardrobe() {
  const box = $('#w-grid');
  if (!box) return;
  const canBuy = inTelegram && !!tg.openInvoice && tg.isVersionAtLeast?.('6.1');
  box.innerHTML = Object.entries(HATS)
    .map(([id, h]) => {
      const un = hatUnlocked(id);
      const need = h.stars ? (canBuy ? `⭐ ${h.stars} Stars` : tr("⭐ Faqat Telegram ichida")) : h.ach ? `🔒 ${tr(ACH[h.ach])}` : '';
      return `<button class="witem${un ? '' : ' locked'}${id === myHat ? ' on' : ''}" data-hat="${id}">
        <span class="wi">${h.icon}</span><b>${esc(tr(h.name))}</b><small>${un ? tr(id === myHat ? '✅ Kiyilgan' : 'Kiyish') : esc(need)}</small></button>`;
    })
    .join('');
  $('#w-count').textContent = tr('🏅 Yutuqlar: ') + `${[...achs].filter((a) => ACH[a]).length}/${Object.keys(ACH).length}`;
  $('#b-ward-n').textContent = myHat !== 'none' ? HATS[myHat].icon : '🎩';
}
renderWardrobe();
$('#w-grid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-hat]');
  if (!b) return;
  sfx.unlock();
  sfx.click();
  const id = b.dataset.hat;
  if (hatUnlocked(id)) {
    myHat = id;
    store.set('sk_hat', id);
    sendProfile();
    renderWardrobe();
    return;
  }
  const h = HATS[id];
  if (h.stars) buy(id);
  else toast(tr('🔒 Ochish uchun: ') + tr(ACH[h.ach]));
});
async function buy(id) {
  if (!inTelegram || !tg.openInvoice) return toast("Stars bilan sotib olish faqat Telegram ichida ishlaydi");
  loading(true, "To'lov tayyorlanmoqda...");
  try {
    const r = await fetch(HTTP_BASE + '/invoice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ item: id, u: tgUser?.id || '' }) });
    const j = await r.json();
    loading(false);
    if (!j.link) return toast(j.err || "To'lov hozir ishlamayapti");
    tg.openInvoice(j.link, (status) => {
      if (status === 'paid') {
        owned.add(id);
        saveProgress();
        myHat = id;
        store.set('sk_hat', id);
        sendProfile();
        renderWardrobe();
        toast(`✨ ${HATS[id].icon} ${tr(HATS[id].name)} ` + tr('sizniki!'));
        sfx.chime();
        haptic('success');
      } else if (status === 'failed') toast("To'lov amalga oshmadi");
    });
  } catch {
    loading(false);
    toast("Server bilan aloqa yo'q");
  }
}
tap('#b-ward', () => { renderWardrobe(); show('wardrobe'); });
tap('#w-back', () => show('menu'));

// ---------- Sozlamalar (menyuda va o'yin ichida) ----------
function renderSettings() {
  for (const b of document.querySelectorAll('#gfx-seg [data-gfx]')) b.classList.toggle('on', Number(b.dataset.gfx) === settings.gfx);
  $('#set-mic').classList.toggle('on', settings.mic);
  $('#set-mic').textContent = tr(settings.mic ? '🎙 Yoqilgan' : "🔇 O'chirilgan");
  $('#set-hear').classList.toggle('on', settings.hear);
  $('#set-hear').textContent = tr(settings.hear ? '🔊 Eshitaman' : "🔇 O'chirilgan");
  $('#set-vol').value = settings.vol;
  $('#set-vol-v').textContent = settings.vol + '%';
}
function openSettings() {
  renderSettings();
  $('#settings').classList.remove('hidden');
  if (document.pointerLockElement) document.exitPointerLock?.();
}
renderSettings();
applyGfx();
for (const b of document.querySelectorAll('#gfx-seg [data-gfx]')) {
  b.addEventListener('click', () => {
    sfx.click();
    settings.gfx = Number(b.dataset.gfx);
    store.set('sk_gfx', String(settings.gfx));
    applyGfx();
    renderSettings();
    toast(settings.gfx === 0 ? "🔋 Past grafika: keyingi bosqichdan yengilroq bo'ladi" : 'Grafika saqlandi');
  });
}
$('#set-mic').addEventListener('click', () => {
  sfx.click();
  settings.mic = !settings.mic;
  store.set('sk_mic', settings.mic ? '1' : '0');
  voice.setEnabled(settings.mic);
  document.body.classList.toggle('nomic', !settings.mic);
  renderSettings();
});
$('#set-hear').addEventListener('click', () => {
  sfx.click();
  settings.hear = !settings.hear;
  store.set('sk_hear', settings.hear ? '1' : '0');
  voice.hear = settings.hear;
  renderSettings();
});
$('#set-vol').addEventListener('input', (e) => {
  settings.vol = Number(e.target.value) | 0;
  store.set('sk_vol', String(settings.vol));
  sfx.setVolume(settings.vol / 100);
  $('#set-vol-v').textContent = settings.vol + '%';
});
$('#set-close').addEventListener('click', () => { sfx.click(); $('#settings').classList.add('hidden'); });
tap('#b-set', openSettings);
$('#b-set2').addEventListener('click', () => { sfx.unlock(); openSettings(); });
$('#tut-skip').addEventListener('click', () => { sfx.click(); game?.tutNext(); });
tap('#b-leave', () => leave());
tap('#b-invite', () => {
  if (!room) return;
  const link = inviteLink(room.code);
  const text = tr("🕯 SUKUNAT: men bilan o'yna! Xona kodi: ") + room.code;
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

// ---------- 🏆 Reyting ----------
const myUid = () => store.get('sk_uid') || (tgUser?.id ? 'tg:' + tgUser.id : 'v:' + VID);
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
async function submitScore(l, s, d, h) {
  if (!l || !(s >= l * 15)) return;
  try {
    const r = await fetch(HTTP_BASE + '/score', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ initData: tg?.initData || '', vid: VID, name: playerName(), l, s, d: d | 0, h: !!h }),
    });
    const j = await r.json();
    if (j.uid) store.set('sk_uid', j.uid);
  } catch {}
}
let topBoard = 'week';
async function renderTop() {
  for (const b of document.querySelectorAll('#top-tabs [data-b]')) b.classList.toggle('on', b.dataset.b === topBoard);
  const list = $('#top-list');
  list.innerHTML = `<div class="trow empty">${tr('Yuklanmoqda...')}</div>`;
  $('#top-me').textContent = '';
  const board = topBoard;
  try {
    const r = await fetch(HTTP_BASE + `/top?b=${board}&u=${encodeURIComponent(myUid())}`, { cache: 'no-store' });
    const j = await r.json();
    if (board !== topBoard) return;
    const medal = ['🥇', '🥈', '🥉'];
    const row = (x, i) => `<div class="trow${x.me ? ' me' : ''}"><span class="rk">${medal[i] || i + 1}</span><span class="nm">${esc(x.n || '?')}${x.h ? ' 💀' : ''}</span><span class="lv">${x.l || 1}/10</span><span>${['😌', '😐', '😈'][x.d] || ''}</span><span class="tm">${mmss(x.s || 0)}</span></div>`;
    list.innerHTML = (j.rows || []).length ? j.rows.map(row).join('') : `<div class="trow empty">${tr("Hali hech kim yo'q — birinchi bo'ling! 🕯")}</div>`;
    const me = j.mine;
    $('#top-me').textContent = me ? tr(`Sizning o'rningiz: ${me.rank}`) + (me.l ? ` · ${me.l}/10 · ${mmss(me.s || 0)}` : '') : tr("Bosqichdan o'ting — reytingga tushasiz");
  } catch {
    list.innerHTML = `<div class="trow empty">${tr("Server bilan aloqa yo'q")}</div>`;
  }
}
tap('#b-top', () => { show('top'); renderTop(); });
tap('#top-back', () => show('menu'));
for (const b of document.querySelectorAll('#top-tabs [data-b]')) {
  b.addEventListener('click', () => {
    sfx.click();
    topBoard = b.dataset.b;
    renderTop();
  });
}

// ---------- Til (O'zbek / Русский) ----------
for (const b of document.querySelectorAll('#lang-seg [data-lang]')) {
  b.classList.toggle('on', b.dataset.lang === LANG);
  b.addEventListener('click', () => {
    if (b.dataset.lang === LANG) return;
    sfx.click();
    setLang(b.dataset.lang);
    if (game) {
      langPending = true;
      for (const x of document.querySelectorAll('#lang-seg [data-lang]')) x.classList.toggle('on', x === b);
      toast(b.dataset.lang === 'ru' ? 'Язык сменится после выхода в меню' : "Til menyuga chiqqanda almashadi");
    } else location.reload();
  });
}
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
  el.textContent = tr(m[liveI % m.length]);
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
$('#net-state').textContent = inTelegram ? tr('Salom, ') + `${tgUser?.first_name || tr("o'yinchi")}!` : '';
const lastSess = (() => { try { return JSON.parse(store.get('sk_sess') || 'null'); } catch { return null; } })();
if (/^[A-Z]{4}$/.test(startRoom)) {
  online().send({ t: 'join', code: startRoom });
} else if (lastSess?.sid && Date.now() - lastSess.t < 60000) {
  resumeOnline(lastSess.sid);
}
window.__sukunat = { get game() { return game; }, get room() { return room; }, get conn() { return conn; }, sfx, input };
