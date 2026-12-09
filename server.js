// SUKUNAT server: statik fayllar + WebSocket xonalar + Telegram bot
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acceptUpgrade } from './ws.js';
import { Room } from './room.js';
import { bot, startBot, handleUpdate, publicConfig, setStatsSource, loadTotal, saveTotal, setTopSource } from './bot.js';
import { submitScore, topScores, scoreOf, dbOn } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = __dirname;
// serverning o'z fayllari brauzerga berilmaydi
const PRIVATE = new Set(['server.js', 'ws.js', 'bot.js', 'db.js', 'package.json', 'README.md']);
const PORT = Number(process.env.PORT) || 3000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

// ---------- HTTP ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let p = decodeURIComponent(url.pathname);

  if (p === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end(`ok rooms=${rooms.size} players=${clients.size}`);
  }
  if (p === '/stats') {
    // menyudagi "hozir online / jami kirganlar" uchun (har 8 soniyada so'raladi)
    const v = String(url.searchParams.get('v') || '').slice(0, 40);
    if (v) visitors.set(v, Date.now());
    if (url.searchParams.get('hi') === '1') countVisitor(v, url.searchParams.get('u'));
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
    return res.end(JSON.stringify(liveStats()));
  }
  if (p === '/top') {
    // reyting: ?b=week|all&u=<o'yinchi belgisi>
    const b = url.searchParams.get('b') === 'week' ? 'week' : 'all';
    const u = String(url.searchParams.get('u') || '').slice(0, 40);
    topScores(b, u)
      .then((r) => json(res, 200, r))
      .catch(() => json(res, 500, { rows: [], err: 'db' }));
    return;
  }
  if (p === '/score' && req.method === 'POST') {
    readBody(req, (m) => {
      const r = acceptScore(m || {});
      if (!r) return json(res, 400, { ok: false });
      submitScore(r.uid, r.info, r.score)
        .then(() => json(res, 200, { ok: true, uid: r.uid }))
        .catch(() => json(res, 500, { ok: false }));
    });
    return;
  }
  if (p === '/invoice' && req.method === 'POST') {
    // Telegram Stars: kiyim sotib olish uchun to'lov havolasi
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 2000) req.destroy(); });
    req.on('end', async () => {
      let link = null;
      try {
        const m = JSON.parse(body || '{}');
        link = await bot.invoiceLink(String(m.item || ''), String(m.u || ''));
      } catch {}
      res.writeHead(link ? 200 : 400, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify(link ? { link } : { err: "To'lov hozir ishlamayapti" }));
    });
    return;
  }
  if (p === '/config.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify(publicConfig()));
  }
  if (bot.hookPath && p === bot.hookPath && req.method === 'POST') {
    if (req.headers['x-telegram-bot-api-secret-token'] !== bot.secret) {
      res.writeHead(403);
      return res.end();
    }
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      res.writeHead(200);
      res.end('ok');
      try { handleUpdate(JSON.parse(body)).catch(() => {}); } catch {}
    });
    return;
  }

  if (p === '/' || p === '') p = '/index.html';
  const file = path.resolve(PUBLIC, '.' + p);
  if (!file.startsWith(PUBLIC + path.sep) || PRIVATE.has(path.basename(file)) || path.basename(file).startsWith('.')) {
    res.writeHead(403);
    return res.end();
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('404');
    }
    // Har safar yangi versiyani tekshiradi (o'zgarmagan bo'lsa 304 — tez), shuning uchun
    // GitHub'ga yangi fayl yuklanganda Telegram eski nusxani ko'rsatib qolmaydi.
    const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const headers = { 'cache-control': 'no-cache', etag };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      return res.end();
    }
    res.writeHead(200, {
      ...headers,
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'content-length': st.size,
    });
    fs.createReadStream(file).pipe(res);
  });
});

// ---------- O'yinchilar va xonalar ----------
const rooms = new Map();
const clients = new Map();  // id  -> o'yinchi
const sessions = new Map(); // sid -> o'yinchi (qayta ulanish uchun maxfiy kalit)
const GRACE_MS = 45000;     // aloqa uzilsa, o'yinchini shuncha kutamiz
let nextId = 1;

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += LETTERS[Math.floor(Math.random() * LETTERS.length)];
    if (!rooms.has(c)) return c;
  }
}

// ---------- Reyting ----------
function json(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
  res.end(JSON.stringify(obj));
}
function readBody(req, cb) {
  let body = '';
  req.on('data', (d) => { body += d; if (body.length > 8000) req.destroy(); });
  req.on('end', () => { try { cb(JSON.parse(body || '{}')); } catch { cb(null); } });
}

// Telegram foydalanuvchisini tekshirish (initData imzosi bot tokeni bilan)
function verifyInitData(initData) {
  const token = process.env.BOT_TOKEN;
  if (!token || typeof initData !== 'string' || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dcs = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const h = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
  if (h.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash))) return null;
  if (Date.now() / 1000 - (Number(params.get('auth_date')) || 0) > 7 * 86400) return null;
  try { return JSON.parse(params.get('user') || 'null'); } catch { return null; }
}

const scoreAt = new Map();
function acceptScore(m) {
  const l = m.l | 0, s = m.s | 0, d = m.d | 0, h = !!m.h;
  if (l < 1 || l > 10 || d < 0 || d > 2 || s < l * 15 || s > 99999) return null;
  const user = verifyInitData(m.initData);
  const uid = user?.id ? 'tg:' + user.id : 'v:' + String(m.vid || '').replace(/[^\w-]/g, '').slice(0, 20);
  if (uid === 'v:') return null;
  const now = Date.now();
  if (now - (scoreAt.get(uid) || 0) < 3000) return null;
  scoreAt.set(uid, now);
  const name = cleanName(m.name || user?.first_name || 'Mehmon');
  return { uid, score: scoreOf(l, s, d, h), info: { n: name, l, s, d, h: h ? 1 : 0, v: user ? 1 : 0, t: Math.floor(now / 1000) } };
}
setTopSource((b) => topScores(b, '', 10));

function cleanName(n) {
  const s = String(n || '').replace(/[<>&"'`\n\r\t]/g, '').trim().slice(0, 16);
  return s || "O'yinchi";
}

function leaveRoom(c) {
  const r = c.room;
  if (!r) return;
  c.room = null;
  r.removePlayer(c.id);
  if (r.size === 0) rooms.delete(r.code);
}

function joinRoom(c, r) {
  const err = r.addPlayer({ id: c.id, name: c.name, send: c.send, cls: c.cls, hat: c.hat });
  if (err) return c.send({ t: 'err', msg: err });
  c.room = r;
}

function makeRoom(pub) {
  const r = new Room(newCode(), pub);
  rooms.set(r.code, r);
  return r;
}

// ---------- Statistika: hozir online, o'ynayotganlar, jami kirganlar ----------
// Jami son fayldan va bot profilidagi qisqa tavsifdan tiklanadi (Render qayta yuklanganda fayl o'chib ketadi).
const STATS_FILE = path.join(__dirname, '.stats.json');
const visitors = new Map(); // menyudagi tashrifchilar: vid -> oxirgi ko'rinish vaqti
const counted = new Set();  // shu ish davomida sanalganlar (takrorlanmasin)
let totalBase = 0, totalInc = 0, statsDirty = false, savedAt = 0;
try { totalBase = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8')).total | 0; } catch {}
const total = () => totalBase + totalInc;

function countVisitor(vid, uid) {
  const keys = [vid && 'v' + vid, uid && /^\d{1,15}$/.test(uid) && 'u' + uid].filter(Boolean);
  if (!keys.length || keys.some((k) => counted.has(k))) return;
  for (const k of keys) counted.add(k);
  totalInc++;
  statsDirty = true;
}

function liveStats() {
  const now = Date.now();
  const on = new Set();
  for (const [v, t] of visitors) {
    if (now - t > 20000) visitors.delete(v);
    else on.add(v);
  }
  for (const c of clients.values()) if (c.ws) on.add(c.vid || c.id);
  let pl = 0, wait = 0;
  for (const r of rooms.values()) {
    const n = [...r.players.values()].filter((p) => !p.away).length;
    if (r.state === 'lobby') { if (r.pub) wait += n; } else pl += n;
  }
  return { on: on.size, pl, wait, tot: total() };
}
setStatsSource(liveStats);

async function saveStats(force = false) {
  if (!statsDirty && !force) return;
  statsDirty = false;
  try { fs.writeFileSync(STATS_FILE, JSON.stringify({ total: total() })); } catch {}
  // bot profiliga ham yozamiz (kamida 5 daqiqada bir marta)
  if (force || Date.now() - savedAt > 5 * 60000) {
    savedAt = Date.now();
    try { await saveTotal(total()); } catch {}
  }
}
setInterval(() => saveStats(), 60000);
const reloadTotal = () => loadTotal().then((n) => { if (n > totalBase) totalBase = n; }).catch(() => {});
reloadTotal();
setTimeout(reloadTotal, 90000); // eski nusxa o'chayotganda yozgan sonni ham olamiz
// Render yangi versiyani yuklashdan oldin SIGTERM yuboradi — sonni saqlab qolamiz
process.on('SIGTERM', () => {
  statsDirty = true;
  saveStats(true).finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 4000);
});

function handle(c, m) {
  switch (m.t) {
    case 'hello':
      c.name = cleanName(m.name);
      if (m.vid) c.vid = String(m.vid).slice(0, 40);
      c.cls = m.cls;
      c.hat = m.hat;
      break;
    case 'prof':
      c.cls = m.cls;
      c.hat = m.hat;
      if (c.room) c.room.handle(c.id, m);
      break;
    case 'create':
      leaveRoom(c);
      joinRoom(c, makeRoom(false));
      break;
    case 'quick': {
      leaveRoom(c);
      const open = [...rooms.values()].filter((r) => r.pub && !r.joinError()).sort((a, b) => b.size - a.size)[0];
      joinRoom(c, open || makeRoom(true));
      break;
    }
    case 'join': {
      const code = String(m.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      if (!r) return c.send({ t: 'err', msg: 'Xona topilmadi: ' + code });
      if (c.room === r) return r.sendRoom();
      const err = r.joinError();
      if (err) return c.send({ t: 'err', msg: err });
      leaveRoom(c);
      joinRoom(c, r);
      break;
    }
    case 'leave':
      leaveRoom(c);
      c.send({ t: 'left' });
      break;
    case 'ping':
      c.send({ t: 'pong', at: m.at });
      break;
    default:
      if (c.room) c.room.handle(c.id, m);
  }
}

function newClient(ws) {
  const c = { id: 'p' + nextId++, sid: crypto.randomBytes(12).toString('hex'), ws, name: "O'yinchi", room: null, dropTimer: null };
  c.send = (o) => { if (c.ws && c.ws.open) c.ws.send(JSON.stringify(o)); };
  clients.set(c.id, c);
  sessions.set(c.sid, c);
  return c;
}

function forget(c) {
  clearTimeout(c.dropTimer);
  clients.delete(c.id);
  sessions.delete(c.sid);
}

// Aloqa uzildi: xonada bo'lsa 45 soniya kutamiz
function dropped(c) {
  c.ws = null;
  if (!c.room) return forget(c);
  c.room.setAway(c.id, true);
  clearTimeout(c.dropTimer);
  c.dropTimer = setTimeout(() => { leaveRoom(c); forget(c); }, GRACE_MS);
}

// Qayta ulandi: eski o'yinchiga yangi ulanishni beramiz
function attach(c, ws) {
  const prev = c.ws;
  c.ws = ws;
  if (prev && prev !== ws && prev.open) prev.close(1000);
  clearTimeout(c.dropTimer);
  c.dropTimer = null;
  c.send({ t: 'welcome', id: c.id, sid: c.sid, resumed: true });
  if (c.room) {
    c.room.setAway(c.id, false);
    c.room.sendRoom();
    c.room.sendSync(c.id);
  }
}

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/ws') return socket.destroy();
  acceptUpgrade(req, socket, head, (ws) => {
    let c = null;
    let budget = 0, budgetAt = Date.now();
    ws.on('message', (txt) => {
      // oddiy spam himoyasi: soniyasiga 80 tadan ko'p xabar tashlanadi
      const now = Date.now();
      if (now - budgetAt > 1000) { budgetAt = now; budget = 0; }
      if (++budget > 80) return;
      let m;
      try { m = JSON.parse(txt); } catch { return; }
      if (!m || typeof m.t !== 'string') return;
      if (!c) {
        // birinchi xabar: yangi o'yinchi yoki qayta ulanish
        if (m.t === 'resume') {
          const old = sessions.get(String(m.sid || ''));
          if (old) { c = old; attach(old, ws); return; }
        }
        c = newClient(ws);
        c.send({ t: 'welcome', id: c.id, sid: c.sid, resumed: m.t === 'resume' ? false : undefined });
        if (m.t === 'resume') return;
      }
      if (c.ws !== ws) return;
      try { handle(c, m); } catch (e) { console.error('handle error', e); }
    });
    ws.on('close', () => {
      if (c && c.ws === ws) dropped(c);
    });
  });
});

// ---------- O'yin sikli (20 Hz) ----------
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const r of rooms.values()) {
    try { r.tick(dt); } catch (e) { console.error('tick error', e); }
  }
}, 50);

// Ping: o'lik ulanishlarni tozalash
setInterval(() => {
  const now = Date.now();
  for (const c of clients.values()) {
    if (!c.ws) continue;
    if (now - c.ws.lastSeen > 70000) c.ws.close(1001);
    else c.ws.ping();
  }
}, 20000);

server.listen(PORT, () => {
  console.log(`SUKUNAT server: http://localhost:${PORT}`);
  startBot();
});
