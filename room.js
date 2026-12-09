// SUKUNAT — o'yin xonasi: monstrlar AI, shovqin, ushlash, kalitlar, eshik.
// Node serverda ham, brauzerda (yolg'iz rejim) ham bir xil ishlaydi.
import { C, NOISE, CLIENT_NOISES, WATER_NOISES, ICE_Y, generateWorld, collideXZ, staticBlocked, groundAt, rng, platformAt, inCabin, iceIndex } from './world.js';

// Qiyinlik: 0 Oson, 1 Odatiy, 2 Dahshat (monstr tezligi va eshitishi)
export const DIFFS = [
  { name: 'Oson', speed: 0.8, hear: 0.85, catch: 0 },
  { name: 'Odatiy', speed: 1, hear: 1, catch: 0 },
  { name: 'Dahshat', speed: 1.3, hear: 1.25, catch: 0.15 },
];

export const COLORS = ['#e04848', '#3d8bff', '#3fcf6a', '#f2c230'];
export const MS = { sleep: 0, alert: 1, hunt: 2, search: 3, ret: 4, patrol: 5, eat: 6, lurk: 7 };
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const RESCUE_TIME = 1.2; // qafas yonida shuncha turilsa — do'st qutqariladi
export const CLASSES = ['medic', 'elec', 'scout', 'thrower'];
const HUNT_GRACE = 8;   // "Monstr o'yinchi" rejimida odamlar yashirinishi uchun vaqt
const MON_MAX_SPD = 18; // monstr-o'yinchi tezligi chegarasi
const cleanHat = (h) => (typeof h === 'string' && /^[a-z]{1,10}$/.test(h) ? h : 'none');
const cleanCls = (c) => (CLASSES.includes(c) ? c : 'medic');
const r2 = (v) => Math.round(v * 100) / 100;

// ---------- Navigatsiya to'ri (A*) ----------
class Nav {
  constructor(world) {
    this.w = world;
    this.cs = 0.8;
    this.x0 = -world.hx;
    this.z0 = C.EXIT_EDGE;
    this.nx = Math.ceil((world.te - this.x0) / this.cs);
    this.nz = Math.ceil((C.START_EDGE - this.z0) / this.cs);
    const n = this.nx * this.nz;
    this.stat = new Uint8Array(n);
    this.dyn = new Uint8Array(n);
    this.g = new Float32Array(n);
    this.f = new Float32Array(n);
    this.par = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.done = new Uint32Array(n);
    this.gen = 0;
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const [x, z] = this.center(j * this.nx + i);
        this.stat[j * this.nx + i] = staticBlocked(world, x, z, C.MON_R) ? 1 : 0;
      }
    }
    world.platforms.forEach((_, k) => this.mark(k, 1));
  }
  center(idx) {
    return [this.x0 + ((idx % this.nx) + 0.5) * this.cs, this.z0 + (Math.floor(idx / this.nx) + 0.5) * this.cs];
  }
  cellOf(x, z) {
    const i = Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.x0) / this.cs)));
    const j = Math.max(0, Math.min(this.nz - 1, Math.floor((z - this.z0) / this.cs)));
    return j * this.nx + i;
  }
  mark(k, delta) {
    const p = this.w.platforms[k];
    const r = C.MON_R;
    const i0 = Math.max(0, Math.floor((p.x - p.w / 2 - r - this.x0) / this.cs));
    const i1 = Math.min(this.nx - 1, Math.floor((p.x + p.w / 2 + r - this.x0) / this.cs));
    const j0 = Math.max(0, Math.floor((p.z - p.d / 2 - r - this.z0) / this.cs));
    const j1 = Math.min(this.nz - 1, Math.floor((p.z + p.d / 2 + r - this.z0) / this.cs));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const idx = j * this.nx + i;
        const [x, z] = this.center(idx);
        if (Math.abs(x - p.x) < p.w / 2 + r && Math.abs(z - p.z) < p.d / 2 + r) this.dyn[idx] += delta;
      }
    }
  }
  blocked(idx) {
    return this.stat[idx] === 1 || this.dyn[idx] > 0;
  }
  blockedAt(x, z) {
    return this.blocked(this.cellOf(x, z));
  }
  nearestFree(idx) {
    if (!this.blocked(idx)) return idx;
    const ci = idx % this.nx, cj = Math.floor(idx / this.nx);
    for (let rad = 1; rad < 12; rad++) {
      let best = -1, bd = 1e9;
      for (let dj = -rad; dj <= rad; dj++) {
        for (let di = -rad; di <= rad; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== rad) continue;
          const i = ci + di, j = cj + dj;
          if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
          const k = j * this.nx + i;
          if (this.blocked(k)) continue;
          const d = di * di + dj * dj;
          if (d < bd) { bd = d; best = k; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  los(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(d / 0.35);
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      if (this.blockedAt(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }
  path(sx, sz, tx, tz) {
    let s = this.nearestFree(this.cellOf(sx, sz));
    const tc = this.cellOf(tx, tz);
    const exact = !this.blocked(tc);
    const t = this.nearestFree(tc);
    if (s < 0 || t < 0) return [];
    if (s === t) return exact ? [[tx, tz]] : [this.center(t)];
    const gen = ++this.gen;
    const nx = this.nx;
    const [txc, tzc] = [t % nx, Math.floor(t / nx)];
    const h = (k) => {
      const dx = Math.abs((k % nx) - txc), dz = Math.abs(Math.floor(k / nx) - tzc);
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
    };
    const heap = [s];
    this.g[s] = 0;
    this.f[s] = h(s);
    this.seen[s] = gen;
    this.par[s] = -1;
    const push = (k) => {
      heap.push(k);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (this.f[heap[p]] <= this.f[heap[i]]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < heap.length && this.f[heap[l]] < this.f[heap[m]]) m = l;
          if (r < heap.length && this.f[heap[r]] < this.f[heap[m]]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    let found = false, expanded = 0;
    while (heap.length) {
      const cur = pop();
      if (this.done[cur] === gen) continue;
      this.done[cur] = gen;
      if (cur === t) { found = true; break; }
      if (++expanded > 20000) break;
      const ci = cur % nx, cj = Math.floor(cur / nx);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const i = ci + di, j = cj + dj;
          if (i < 0 || j < 0 || i >= nx || j >= this.nz) continue;
          const k = j * nx + i;
          if (this.blocked(k) || this.done[k] === gen) continue;
          if (di && dj && (this.blocked(cj * nx + i) || this.blocked(j * nx + ci))) continue;
          const ng = this.g[cur] + (di && dj ? 1.414 : 1);
          if (this.seen[k] !== gen || ng < this.g[k]) {
            this.seen[k] = gen;
            this.g[k] = ng;
            this.f[k] = ng + h(k);
            this.par[k] = cur;
            push(k);
          }
        }
      }
    }
    if (!found) return [];
    const out = [];
    for (let k = t; k !== -1 && k !== s; k = this.par[k]) out.push(this.center(k));
    out.reverse();
    if (exact) out[out.length - 1] = [tx, tz];
    return out;
  }
  randomFree(R, cx, cz, rad) {
    for (let i = 0; i < 40; i++) {
      const x = cx + (R() * 2 - 1) * rad, z = cz + (R() * 2 - 1) * rad;
      if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
      if (x < -this.w.hx || x > this.w.hx || z < C.EXIT_EDGE || z > C.START_EDGE) continue;
      if (!this.blockedAt(x, z)) return [x, z];
    }
    return null;
  }
}

// ---------- Xona ----------
export class Room {
  constructor(code, isPublic = false) {
    this.code = code;
    this.pub = isPublic;
    this.players = new Map();
    this.hostId = null;
    this.state = 'lobby';
    this.time = 0;
    this.R = rng((Math.random() * 1e9) | 0);
    this.diff = 1;
    this.level = 1;
    this.mode = 'coop'; // 'coop' — hamkorlik, 'hunt' — bitta o'yinchi monstr
    this.tut = false;   // o'rganish rejimi (faqat yolg'iz)
    this.hard = false;  // "Jimjitlik": bitta jon, ekranda hech narsa yo'q
    this.voiceMem = []; // Taqlidchi uchun: oxirgi ratsiya ovozlari
  }
  get size() { return this.players.size; }
  joinError() {
    if (this.state !== 'lobby') return "O'yin allaqachon boshlangan";
    if (this.players.size >= C.MAX_PLAYERS) return "Xona to'la (4/4)";
    return null;
  }
  addPlayer({ id, name, send, cls, hat }) {
    const err = this.joinError();
    if (err) return err;
    const usedColors = new Set([...this.players.values()].map((p) => p.color));
    const color = COLORS.find((c) => !usedColors.has(c)) || COLORS[0];
    this.players.set(id, { id, name, send, color, cls: cleanCls(cls), hat: cleanHat(hat), x: 0, y: 0, z: 50, ry: 0, a: 0, alive: false, caught: false, escaped: false, mon: false });
    if (!this.hostId) this.hostId = id;
    this.sendRoom();
    return null;
  }
  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (this.hostId === id) this.hostId = this.players.size ? this.players.keys().next().value : null;
    if (this.state === 'play') {
      this.broadcast({ t: 'ev', e: 'left', id, name: p.name });
      if (p.mon) this.finishHunt(false, true);
      else this.checkEnd();
    }
    if (this.players.size) this.sendRoom();
  }
  broadcast(m) {
    for (const p of this.players.values()) p.send(m);
  }
  sendRoom() {
    this.broadcast({
      t: 'room', code: this.code, host: this.hostId, state: this.state, pub: this.pub, diff: this.diff, level: this.level, mode: this.mode, hard: this.hard,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, away: !!p.away, cls: p.cls, hat: p.hat })),
      autoIn: this.autoAt ? Math.max(0, Math.ceil((this.autoAt - Date.now()) / 1000)) : null,
    });
  }

  // ----- Aloqa uzilib qolgan o'yinchi (server uni 45 soniya kutadi) -----
  setAway(id, away) {
    const p = this.players.get(id);
    if (!p || !!p.away === away) return;
    p.away = away;
    if (this.state !== 'lobby') this.broadcast({ t: 'ev', e: away ? 'away' : 'back', id, name: p.name });
    if (away && this.state === 'lobby' && this.hostId === id) {
      const other = [...this.players.values()].find((q) => !q.away);
      if (other) this.hostId = other.id;
    }
    this.sendRoom();
  }

  // Qayta ulangan o'yinchiga o'yinning hozirgi holatini yuborish
  sendSync(id) {
    const p = this.players.get(id);
    if (!p || !this.world || (this.state !== 'play' && this.state !== 'ending' && this.state !== 'between')) return;
    p.send({
      t: 'sync', seed: this.seed, level: this.level, diff: this.diff, mode: this.mode, mon: this.monId || null, tut: this.tut, hard: this.hard,
      ice: [...this.world.iceBroken], code: this.codeFound, keysDone: this.keysDone,
      players: [...this.players.values()].map((q) => ({ id: q.id, name: q.name, color: q.color, cls: q.cls, hat: q.hat, x: r2(q.x), y: r2(q.y), z: r2(q.z), st: this.pst(q), cx: q.cage?.x, cz: q.cage?.z })),
      keys: this.keyOwner.map(Boolean), n: this.keysTaken, door: this.doorOpen, piles: this.pileTaken,
      collapsed: [...this.collapsed].map((v, i) => (v ? i : -1)).filter((i) => i >= 0),
      bats: this.batTaken, xs: this.xTaken, secret: this.secretOpen, silver: this.silverOwner, amulet: !!p.amulet,
    });
  }

  // ----- Tezkor o'yin: 2+ kishi bo'lsa o'zi boshlanadi -----
  tickLobby() {
    if (this.state !== 'lobby' || !this.pub) {
      this.autoAt = 0;
      return;
    }
    const n = [...this.players.values()].filter((p) => !p.away).length;
    const now = Date.now();
    if (n < 2) {
      if (this.autoAt) { this.autoAt = 0; this.sendRoom(); }
      return;
    }
    if (!this.autoAt) {
      this.autoAt = now + (this.justEnded ? 25000 : 15000);
      this.justEnded = false;
      this.sendRoom();
    } else if (n >= C.MAX_PLAYERS && this.autoAt - now > 5000) {
      this.autoAt = now + 5000;
      this.sendRoom();
    }
    if (now >= this.autoAt) this.startGame(1);
  }

  signal(p, m) {
    const k = num(m.k) | 0;
    if (k < 0 || k > 3) return;
    if (this.time - (p.sigAt ?? -9) < 0.8) return;
    p.sigAt = this.time;
    this.broadcast({ t: 'ev', e: 'sig', id: p.id, name: p.name, color: p.color, k, x: r2(num(m.x)), z: r2(num(m.z)) });
  }

  // ----- O'yinni boshlash -----
  // o'yinchi holati: 0 tirik, 1 ushlangan, 2 qochgan, 3 monstr-o'yinchi
  pst(q) {
    return q.mon ? 3 : q.caught ? 1 : q.escaped ? 2 : 0;
  }

  startGame(level = 1) {
    this.autoAt = 0;
    this.justEnded = false;
    const seed = (Math.random() * 1e9) | 0;
    this.seed = seed;
    const hunt = this.mode === 'hunt' && this.players.size >= 2 && !this.tut;
    // "Monstr o'yinchi": bitta raund, xarita tasodifiy (Hovuz / Yerto'la / Tunnel)
    if (hunt) level = 1 + Math.floor(this.R() * 4);
    this.hunt = hunt;
    this.level = level;
    if (level === 1 || hunt) this.runStart = Date.now();
    // bosqich + qiyinlik -> monstrlar tezligi va eshitishi
    const D = this.tut ? DIFFS[0] : DIFFS[this.diff] || DIFFS[1];
    const L = level;
    this.monRun = C.MON_RUN * (0.85 + 0.035 * (L - 1)) * D.speed;
    this.monSearch = C.MON_SEARCH * (1 + 0.03 * (L - 1)) * Math.min(D.speed, 1.15);
    this.monPatrol = C.MON_PATROL * (1 + 0.05 * (L - 1)) * Math.min(D.speed, 1.2);
    this.monWalk = C.MON_WALK * Math.min(D.speed, 1.15);
    const H = this.hard && !hunt && !this.tut;
    if (H) {
      this.monRun *= 1.08;
      this.monSearch *= 1.08;
    }
    this.hearMul = D.hear * (1 + 0.04 * (L - 1)) * (H ? 1.15 : 1);
    this.catchR = C.CATCH_R + D.catch;
    this.patrolAll = L >= 6;
    this.world = generateWorld(seed, level);
    this.nav = new Nav(this.world);
    const n = this.world.platforms.length;
    this.collapsed = new Uint8Array(n);
    this.crack = new Float32Array(n);
    this.restoreAt = new Float32Array(n);
    this.keysTaken = 0;
    this.keyOwner = this.world.keys.map(() => null);
    this.pileTaken = this.world.piles.map(() => false);
    this.doorOpen = false;
    this.batTaken = this.world.batteries.map(() => false);
    this.xTaken = this.world.secret.items.map(() => false);
    this.silverOwner = null;
    this.secretOpen = false;
    // kodli qulf (faqat hamkorlikda)
    this.codeLock = !!this.world.code && !hunt && !this.tut;
    this.codeFound = this.codeLock ? [false, false, false, false] : null;
    this.keysDone = false;
    this.codeAt = -9;
    this.pending = [];
    this.time = 0;
    this.startedAt = Date.now();
    // monstr-o'yinchini tanlash (iloji bo'lsa avvalgisidan boshqasi)
    this.monId = null;
    if (hunt) {
      const ids = [...this.players.keys()].filter((id) => !this.players.get(id).away);
      const pool = ids.length > 1 ? ids.filter((id) => id !== this.lastMon) : ids;
      this.monId = pool[Math.floor(this.R() * pool.length)] || ids[0];
      this.lastMon = this.monId;
    }
    let wm = this.world.monsters;
    if (this.tut) wm = wm.slice(0, 1);
    if (hunt) wm = wm.slice(0, 1).map((m) => ({ ...m, kind: 'blind' }));
    this.monsters = wm.map((m, i) => ({
      i, kind: m.kind || 'blind', x: m.x, z: m.z, ry: -Math.PI / 2, home: { x: m.x, z: m.z },
      state: hunt ? 'patrol' : 'sleep', t: 0, spd: 0, path: [], pi: 0, target: null, searchC: null, stuckT: 0, lx: m.x, lz: m.z, mem: [],
      ctrl: hunt ? this.monId : null, eatUntil: 0, lookT: 0, seeId: null, mimicT: 20 + this.R() * 12,
    }));
    // tasodifiy hodisalar: 2-bosqichdan (o'rganishda yo'q)
    this.nextEvent = this.tut || (level < 2 && !hunt) ? Infinity : 50 + this.R() * 25;
    this.blackoutUntil = 0;
    this.floodUntil = 0;
    let k = 0;
    for (const p of this.players.values()) {
      const mon = p.id === this.monId;
      const s = this.world.spawns[k % 4];
      if (!mon) k++;
      Object.assign(p, {
        x: mon ? this.monsters[0].x : s.x, y: 0, z: mon ? this.monsters[0].z : s.z, ry: Math.PI, a: 0, alive: !mon, mon, caught: false, escaped: false, inGame: true,
        vx: 0, vz: 0, stT: 0, hidden: false, l: 1, ly: 0, lp: 0, cage: null, rescueT: 0, safeUntil: 0,
      });
      if (level === 1 || hunt) p.amulet = false;
    }
    this.state = 'play';
    this.broadcast({
      t: 'start', seed, level, diff: this.diff, mode: hunt ? 'hunt' : 'coop', mon: this.monId, tut: this.tut, hard: H,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, cls: p.cls, hat: p.hat, x: p.x, z: p.z, amulet: !!p.amulet })),
    });
    this.sendRoom();
  }

  handle(id, m) {
    const p = this.players.get(id);
    if (!p) return;
    if (m.t === 'start') {
      if (id !== this.hostId || this.state !== 'lobby') return;
      this.tut = !!m.tut && !this.pub && this.players.size === 1;
      if (this.mode === 'hunt' && this.players.size < 2 && !this.tut) {
        p.send({ t: 'err', msg: "Monstr rejimi uchun kamida 2 kishi kerak" });
        return;
      }
      this.startGame(1);
      return;
    }
    if (m.t === 'mode') {
      if (id === this.hostId && this.state === 'lobby' && (m.m === 'coop' || m.m === 'hunt') && m.m !== this.mode) {
        this.mode = m.m;
        this.sendRoom();
      }
      return;
    }
    if (m.t === 'prof') {
      // rol va kiyim (lobbida o'zgartiriladi)
      p.cls = cleanCls(m.cls);
      p.hat = cleanHat(m.hat);
      if (this.state === 'lobby') this.sendRoom();
      return;
    }
    if (m.t === 'hard') {
      if (id === this.hostId && this.state === 'lobby') {
        this.hard = !!m.on;
        this.sendRoom();
      }
      return;
    }
    if (m.t === 'diff') {
      const d = num(m.d) | 0;
      if (id === this.hostId && this.state === 'lobby' && d >= 0 && d < DIFFS.length && d !== this.diff) {
        this.diff = d;
        this.sendRoom();
      }
      return;
    }
    if (m.t === 'sig') {
      if (this.state === 'play') this.signal(p, m);
      return;
    }
    if (m.t === 'chat') {
      // o'yin ichidagi yozma chat (ushlanganlar ham yoza oladi)
      if (this.state === 'lobby') return;
      const text = String(m.text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100);
      const now = Date.now();
      if (!text || now - (p.chatAt || 0) < 700) return;
      p.chatAt = now;
      this.team(p, { t: 'chat', id, name: p.name, color: p.color, text, dead: !p.alive && !p.mon });
      return;
    }
    if (m.t === 'voice') {
      // ratsiya: 4 soniyagacha ovoz (8 kHz, mu-law). Ushlanganlar ham gapira oladi.
      if (this.state === 'lobby' || typeof m.data !== 'string' || m.data.length > 160000) return;
      const now = Date.now();
      if (now - (p.voiceAt || 0) < 1500) return;
      p.voiceAt = now;
      const rate = [8000, 16000, 22050].includes(m.r) ? m.r : 8000;
      this.team(p, { t: 'voice', id, name: p.name, color: p.color, data: m.data, r: rate }, true);
      // Taqlidchi eslab qoladi
      if (!p.mon) {
        this.voiceMem.push({ id, name: p.name, data: m.data, rate });
        if (this.voiceMem.length > 6) this.voiceMem.shift();
      }
      if (this.state === 'play' && p.alive && !p.hidden) this.noise('voice', p.x, p.z, id);
      return;
    }
    if (this.state === 'play' && p.mon && m.t === 'st') return this.monsterSt(p, m);
    if (this.state !== 'play' || !p.alive) return;
    switch (m.t) {
      case 'st': {
        const nx = num(m.x), nz = num(m.z);
        const dt = this.time - p.stT;
        if (dt > 0.02) {
          const vx = (nx - p.x) / dt, vz = (nz - p.z) / dt;
          if (Math.hypot(vx, vz) < 15) { p.vx = p.vx * 0.5 + vx * 0.5; p.vz = p.vz * 0.5 + vz * 0.5; }
          p.stT = this.time;
        }
        p.x = nx; p.y = num(m.y); p.z = nz; p.ry = num(m.r); p.a = num(m.a) | 0;
        p.l = m.l ? 1 : 0; p.ly = num(m.ly); p.lp = num(m.lp);
        p.hidden = p.y > -0.1 && inCabin(this.world, p.x, p.z);
        break;
      }
      case 'n':
        // kabinada yashiringan o'yinchining tovushi tashqariga chiqmaydi
        if (CLIENT_NOISES.includes(m.k) && !p.hidden) this.noise(m.k, num(m.x), num(m.z), id);
        break;
      case 'pick': {
        if (m.k === 'silver') {
          const sk = this.world.secret.key;
          if (this.silverOwner || this.secretOpen || Math.hypot(p.x - sk.x, p.z - sk.z) > 2.8) break;
          this.silverOwner = id;
          this.broadcast({ t: 'ev', e: 'silver', id, name: p.name });
          break;
        }
        const k = num(m.k) | 0;
        const key = this.world.keys[k];
        if (!key || this.keyOwner[k]) break;
        if (Math.hypot(p.x - key.x, p.z - key.z) > 2.8) break;
        this.keyOwner[k] = id;
        this.keysTaken++;
        this.broadcast({ t: 'ev', e: 'key', k, id, n: this.keysTaken });
        if (this.keysTaken >= this.world.keys.length && !this.doorOpen) {
          if (this.codeLock) {
            // kalitlar yig'ildi, lekin eshik kodli qulf bilan
            this.keysDone = true;
            this.broadcast({ t: 'ev', e: 'locked' });
          } else this.openDoor();
        }
        break;
      }
      case 'digit': {
        // o'yinchi devordagi raqamni fonarik bilan topdi
        const i = num(m.i) | 0;
        const sp = this.codeLock && this.world.code.spots[i];
        if (!sp || this.codeFound[i] || Math.hypot(p.x - sp.x, p.z - sp.z) > 15) break;
        this.codeFound[i] = true;
        this.broadcast({ t: 'ev', e: 'digit', i, d: this.world.code.digits[i], id, name: p.name });
        break;
      }
      case 'code': {
        if (!this.codeLock || !this.keysDone || this.doorOpen || p.z > C.EXIT_EDGE + 1) break;
        if (this.time - this.codeAt < 1.2) break;
        this.codeAt = this.time;
        const c = String(m.c || '').replace(/\D/g, '').slice(0, 4);
        if (c === this.world.code.digits.join('')) {
          this.broadcast({ t: 'ev', e: 'codeok', id, name: p.name });
          this.openDoor();
        } else {
          this.broadcast({ t: 'ev', e: 'codebad', id, name: p.name });
          this.noise('codebad', 0, C.Z_END + 2, null);
        }
        break;
      }
      case 'pickst': {
        const i = num(m.i) | 0;
        const pile = this.world.piles[i];
        if (!pile || this.pileTaken[i]) break;
        if (Math.hypot(p.x - pile.x, p.z - pile.z) > 2.8) break;
        this.pileTaken[i] = true;
        this.broadcast({ t: 'ev', e: 'pile', i, id });
        break;
      }
      case 'pickbat': {
        const i = num(m.i) | 0;
        const b = this.world.batteries[i];
        if (!b || this.batTaken[i] || Math.hypot(p.x - b.x, p.z - b.z) > 2.8) break;
        this.batTaken[i] = true;
        this.broadcast({ t: 'ev', e: 'bat', i, id });
        break;
      }
      case 'xpick': {
        const i = num(m.i) | 0;
        const it = this.world.secret.items[i];
        if (!it || !this.secretOpen || this.xTaken[i] || Math.hypot(p.x - it.x, p.z - it.z) > 2.4) break;
        this.xTaken[i] = true;
        if (it.t === 'amulet') p.amulet = true;
        this.broadcast({ t: 'ev', e: 'xpick', i, id, name: p.name });
        break;
      }
      case 'throw':
        this.throwStone(p, m);
        break;
      case 'exit':
        if (this.doorOpen && p.z < C.Z_END + 3.5 && Math.abs(p.x) < C.DOOR_HALF + 1.2) {
          p.alive = false;
          p.escaped = true;
          this.broadcast({ t: 'ev', e: 'escaped', id, name: p.name });
          this.checkEnd();
        }
        break;
    }
  }

  // "Monstr o'yinchi" rejimida chat va ratsiya faqat o'z jamoasiga boradi
  team(p, msg, skipSelf = false) {
    for (const q of this.players.values()) {
      if (skipSelf && q.id === p.id) continue;
      if (this.hunt && this.state !== 'lobby' && !!q.mon !== !!p.mon) continue;
      q.send(msg);
    }
  }

  // Monstr-o'yinchining harakati (faqat suvda va tunnelda yura oladi)
  monsterSt(p, m) {
    const mo = this.monsters[0];
    if (!mo || mo.ctrl !== p.id) return;
    if (this.time < HUNT_GRACE) return;
    let nx = num(m.x), nz = num(m.z);
    const dt = Math.max(0.03, this.time - (mo.stT || 0));
    const d = Math.hypot(nx - mo.x, nz - mo.z), max = MON_MAX_SPD * dt + 0.6;
    if (d > max) { nx = mo.x + ((nx - mo.x) / d) * max; nz = mo.z + ((nz - mo.z) / d) * max; }
    [nx, nz] = collideXZ(this.world, nx, nz, C.MON_R, this.collapsed, true);
    mo.stT = this.time;
    mo.x = nx; mo.z = nz; mo.ry = num(m.r);
    mo.spd = Math.max(0, Math.min(MON_MAX_SPD, num(m.sp)));
    if (this.time >= mo.eatUntil) mo.state = mo.spd > 7 ? 'hunt' : 'patrol';
    p.x = nx; p.z = nz;
  }

  // Monstr-o'yinchi kimnidir ushladimi?
  tickCtrl(m) {
    if (this.time < m.eatUntil) return;
    if (m.state === 'eat') m.state = 'patrol';
    for (const p of this.players.values()) {
      if (!p.alive || p.hidden || this.time < p.safeUntil) continue;
      const d = Math.hypot(p.x - m.x, p.z - m.z);
      let got = false;
      if (p.y <= C.WATER_Y + 0.12) got = d < this.catchR;
      else if (d < 1.75 && p.y < 0.6) got = this.edgeDist(p) < 0.5;
      if (got) {
        this.catchPlayer(m, p);
        m.eatUntil = this.time + 1.2;
        break;
      }
    }
  }

  // ----- Tasodifiy hodisalar: tok o'chishi, sirena, zilzila, suv toshqini -----
  tickEvents() {
    if (this.time < this.nextEvent) return;
    this.nextEvent = this.time + 60 + this.R() * 35;
    const kinds = ['blackout', 'siren', 'quake', 'flood'];
    const k = kinds[Math.floor(this.R() * kinds.length)];
    if (k === 'blackout') {
      this.blackoutUntil = this.time + 16;
      this.broadcast({ t: 'ev', e: 'event', k, d: 16 });
    } else if (k === 'flood') {
      this.floodUntil = this.time + 20;
      this.broadcast({ t: 'ev', e: 'event', k, d: 20 });
    } else if (k === 'siren') {
      // o'yinchilardan uzoqroq tasodifiy joyda
      const alive = [...this.players.values()].filter((p) => p.alive);
      let pt = null;
      for (let i = 0; i < 20; i++) {
        const q = this.nav.randomFree(this.R, (this.R() - 0.5) * 2 * (this.world.hx - 3), C.EXIT_EDGE + 6 + this.R() * (C.START_EDGE - C.EXIT_EDGE - 12), 3);
        if (!q) continue;
        pt = q;
        if (alive.every((p) => Math.hypot(p.x - q[0], p.z - q[1]) > 15)) break;
      }
      if (!pt) return;
      this.broadcast({ t: 'ev', e: 'event', k, x: r2(pt[0]), z: r2(pt[1]), d: 6 });
      this.pending.push({ at: this.time + 0.6, k: 'siren', x: pt[0], z: pt[1] });
    } else if (k === 'quake') {
      this.broadcast({ t: 'ev', e: 'event', k, d: 3 });
      this.pending.push({ at: this.time + 2.5, quake: true });
    }
  }

  collapsePlatform(i) {
    const pl = this.world.platforms[i];
    this.crack[i] = 0;
    this.collapsed[i] = 1;
    this.restoreAt[i] = this.time + C.RESTORE_TIME;
    this.nav.mark(i, -1);
    this.broadcast({ t: 'ev', e: 'collapse', i });
    this.noise('collapse', pl.x, pl.z, null);
  }

  // Ko'ruvchi: eshitmaydi, lekin fonarik nurini ko'radi
  seerLook(m, dt) {
    m.lookT -= dt;
    if (m.lookT > 0) return;
    m.lookT = 0.25;
    if (this.time < this.blackoutUntil || m.state === 'eat') return;
    let best = null, bd = 1e9;
    for (const p of this.players.values()) {
      if (!p.alive || p.hidden || !p.l) continue;
      const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
      if (d > 30) continue;
      let sees = d < 7;
      if (!sees) {
        const fx = -Math.sin(p.ly || 0), fz = -Math.cos(p.ly || 0);
        sees = (fx * dx + fz * dz) / d > 0.9; // nur unga qaratilgan
      }
      if (sees && d < bd) { bd = d; best = p; }
    }
    if (!best) { m.seeId = null; return; }
    const fresh = m.seeId !== best.id;
    m.seeId = best.id;
    m.target = { x: best.x, z: best.z };
    if (fresh) this.broadcast({ t: 'ev', e: 'seen', m: m.i, id: best.id, name: best.name });
    if (m.state === 'hunt') this.repath(m, best.x, best.z);
    else if (m.state !== 'alert') {
      m.state = 'alert';
      m.t = 0.35;
    }
  }

  openDoor() {
    this.doorOpen = true;
    this.broadcast({ t: 'ev', e: 'door' });
    this.noise('door', 0, C.EXIT_EDGE + 1.5, null);
  }

  // Muz xarita: yupqa muz ustida turgan o'yinchi ostidan muz sinadi
  tickIce(dt) {
    const I = this.world.ice;
    if (!I) return;
    for (const p of this.players.values()) {
      if (!p.alive || Math.abs(p.y - ICE_Y) > 0.06) { p.iceT = 0; continue; }
      const i = iceIndex(this.world, p.x, p.z);
      if (i < 0 || !I.weak[i] || this.world.iceBroken.has(i)) { p.iceT = 0; continue; }
      p.iceT = (p.iceT || 0) + dt;
      if (p.iceT < 0.45) continue;
      p.iceT = 0;
      this.world.iceBroken.add(i);
      const cx = I.x0 + ((i % I.nx) + 0.5) * I.cs, cz = I.z0 + (Math.floor(i / I.nx) + 0.5) * I.cs;
      this.broadcast({ t: 'ev', e: 'icebreak', i });
      this.noise('icebreak', cx, cz, null);
    }
  }

  // Taqlidchi: do'stlaringiz ovozini (yoki soxta tovushlarni) qorong'idan qayta qo'yadi, keyin pistirmada kutadi
  tickMimic(m, dt) {
    m.mimicT -= dt;
    if (m.mimicT > 0 || m.state === 'sleep' || m.state === 'eat' || m.state === 'hunt' || m.state === 'alert') return;
    const near = [...this.players.values()].filter((p) => p.alive && Math.hypot(p.x - m.x, p.z - m.z) < 40);
    if (!near.length) { m.mimicT = 4; return; }
    m.mimicT = 22 + this.R() * 18;
    const clip = this.voiceMem.length && this.R() < 0.8 ? this.voiceMem[Math.floor(this.R() * this.voiceMem.length)] : null;
    if (clip) this.broadcast({ t: 'ev', e: 'mimic', m: m.i, id: clip.id, name: clip.name, data: clip.data, r: clip.rate });
    else {
      const fakes = ['chime', 'splash', 'steps', 'radio'];
      const names = [...this.players.values()].map((p) => p.name);
      this.broadcast({ t: 'ev', e: 'mimic', m: m.i, k: fakes[Math.floor(this.R() * fakes.length)], name: names[Math.floor(this.R() * names.length)] });
    }
    // ovoz kelgan joy yonidagi platforma chetida pistirmada kutadi
    m.searchC = { x: m.x, z: m.z };
    this.startLurk(m);
  }

  throwStone(p, m) {
    if (!Array.isArray(m.o) || !Array.isArray(m.v)) return;
    let [x, y, z] = m.o.map(num);
    let [vx, vy, vz] = m.v.map(num);
    if (Math.hypot(vx, vy, vz) > 30 || Math.hypot(x - p.x, z - p.z) > 3) return;
    this.broadcast({ t: 'ev', e: 'throw', id: p.id, o: [x, y, z].map(r2), v: [vx, vy, vz].map(r2) });
    const dt = 1 / 60;
    for (let t = 0; t < 5; t += dt) {
      vy -= C.STONE_G * dt;
      x += vx * dt; y += vy * dt; z += vz * dt;
      const [cx, cz] = collideXZ(this.world, x, z, 0.1, this.collapsed, y < -0.05);
      if (cx !== x) vx = 0;
      if (cz !== z) vz = 0;
      x = cx; z = cz;
      const g = groundAt(this.world, x, z, this.collapsed);
      const surf = g === 0 ? 0 : g === ICE_Y ? ICE_Y : C.WATER_Y;
      if (y <= surf) {
        this.pending.push({ at: this.time + t, k: g === 0 ? 'stoneDry' : g === ICE_Y ? 'stoneIce' : 'stone', x, z });
        return;
      }
      if (y > this.world.ceil - 0.2) { y = this.world.ceil - 0.2; vy = -Math.abs(vy) * 0.3; }
    }
  }

  noise(k, x, z, by) {
    if (!NOISE[k]) return;
    const flood = this.time < this.floodUntil && WATER_NOISES.includes(k) ? 1.4 : 1;
    const r = NOISE[k] * (this.hearMul || 1) * flood;
    // monstr-o'yinchi: eshitgan tovushlari to'lqin bo'lib ko'rinadi
    if (this.hunt) {
      const mo = this.monsters[0], mp = mo && this.players.get(mo.ctrl);
      if (mp && Math.hypot(mo.x - x, mo.z - z) <= (k === 'siren' ? 1e9 : Math.min(r, 60))) mp.send({ t: 'ev', e: 'heard', k, x: r2(x), z: r2(z), id: by || null });
    }
    if (WATER_NOISES.includes(k) || k === 'stoneDry' || k === 'stoneIce' || k === 'door') {
      this.broadcast({ t: 'ev', e: 'noise', k, x: r2(x), z: r2(z), id: by });
    }
    // Aqlli monstrlar: o'yinchi qayoqqa ketayotganini taxmin qiladi va qurshab oladi
    let px = x, pz = z;
    const src = by && this.players.get(by);
    if (src) {
      px += Math.max(-4, Math.min(4, (src.vx || 0) * 0.7));
      pz += Math.max(-4, Math.min(4, (src.vz || 0) * 0.7));
    }
    const hearers = this.monsters
      .filter((m) => !m.ctrl && m.kind !== 'seer' && m.state !== 'eat' && Math.hypot(m.x - x, m.z - z) <= r)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    hearers.forEach((m, idx) => {
      m.mem.push({ x, z });
      if (m.mem.length > 6) m.mem.shift();
      let tx = px, tz = pz;
      if (idx > 0 && this.level >= 2) {
        const side = idx % 2 === 1 ? 1 : -1;
        let ax = px - m.x, az = pz - m.z;
        const l = Math.hypot(ax, az) || 1;
        ax /= l; az /= l;
        tx = px - az * side * 5;
        tz = pz + ax * side * 5;
      }
      m.target = { x: tx, z: tz };
      if (m.state === 'hunt') {
        this.repath(m, tx, tz);
      } else if (m.state === 'search' || m.state === 'lurk') {
        m.state = 'hunt';
        this.repath(m, tx, tz);
      } else if (m.state !== 'alert') {
        m.t = m.state === 'sleep' ? 0.65 : 0.45;
        m.state = 'alert';
        this.broadcast({ t: 'ev', e: 'alert', m: m.i, x: r2(m.x), z: r2(m.z) });
      }
    });
  }

  // Pistirma: oxirgi shovqinga eng yaqin platforma chetida jim kutadi
  startLurk(m) {
    const c = m.searchC;
    let best = null, bd = 1e9;
    this.world.platforms.forEach((p, i) => {
      if (this.collapsed[i]) return;
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (d < bd) { bd = d; best = p; }
    });
    if (!best || bd > 9) return false;
    const ex = Math.max(best.x - best.w / 2, Math.min(best.x + best.w / 2, c.x));
    const ez = Math.max(best.z - best.d / 2, Math.min(best.z + best.d / 2, c.z));
    let nx = ex - best.x, nz = ez - best.z;
    if (Math.abs(nx) / best.w > Math.abs(nz) / best.d) { nx = Math.sign(nx) || 1; nz = 0; } else { nz = Math.sign(nz) || 1; nx = 0; }
    this.repath(m, ex + nx * 0.7, ez + nz * 0.7);
    m.state = 'lurk';
    m.t = 6 + this.level * 0.4;
    m.lookAt = { x: best.x, z: best.z };
    return true;
  }

  // O'yinchi platforma chetidan qanchalik uzoq (manfiy = chetdan tashqarida)
  edgeDist(p) {
    const i = platformAt(this.world, p.x, p.z, this.collapsed, 0.15);
    if (i >= 0) {
      const pl = this.world.platforms[i];
      return Math.min(pl.w / 2 - Math.abs(p.x - pl.x), pl.d / 2 - Math.abs(p.z - pl.z));
    }
    if (p.z >= C.START_EDGE) return p.z - C.START_EDGE;
    if (p.z <= C.EXIT_EDGE) return C.EXIT_EDGE - p.z;
    if (this.secretOpen && p.x < -this.world.hx + 0.2) return -this.world.hx - p.x;
    return 9;
  }

  catchPlayer(m, p) {
    m.state = 'eat';
    m.t = 2.4;
    m.ry = Math.atan2(p.x - m.x, p.z - m.z);
    if (this.silverOwner === p.id) {
      this.silverOwner = null;
      this.broadcast({ t: 'ev', e: 'silverdrop' });
    }
    if ((p.amulet && !this.hard) || this.tut) {
      // tumor qutqaradi (o'rganishda esa doim): o'yinchi boshlanish joyiga qaytadi
      if (!this.tut) p.amulet = false;
      const s = this.world.spawns[Math.floor(this.R() * 4)];
      p.x = s.x; p.y = 0; p.z = s.z; p.vx = p.vz = 0;
      p.safeUntil = this.time + 2;
      m.t = 1.6;
      this.broadcast({ t: 'ev', e: 'saved', id: p.id, name: p.name, x: s.x, z: s.z, m: m.i, tut: this.tut });
      return;
    }
    p.alive = false;
    p.caught = true;
    // "Jimjitlik"da qafas yo'q — bitta jon
    p.cage = this.hard && !this.hunt ? null : this.pickCage(p);
    p.rescueT = 0;
    this.broadcast({ t: 'ev', e: 'caught', id: p.id, name: p.name, m: m.i, cx: p.cage?.x, cz: p.cage?.z });
    this.checkEnd();
  }

  // Ushlangan o'yinchi qafasi: tirik do'stlardan ~12 m nariroqdagi, monstrlardan uzoq xavfsiz platforma
  pickCage(p) {
    const alive = [...this.players.values()].filter((q) => q.alive && q.id !== p.id);
    const cages = [...this.players.values()].filter((q) => q.cage).map((q) => q.cage);
    const cabinP = new Set(this.world.cabins.map((c) => c.pi));
    let best = null, bs = 1e9;
    this.world.platforms.forEach((pl, i) => {
      if (pl.cracked || this.collapsed[i] || cabinP.has(i) || pl.r < 1 || pl.r > C.ROWS - 2) return;
      if (cages.some((c) => Math.hypot(c.x - pl.x, c.z - pl.z) < 3)) return;
      const dm = Math.min(99, ...this.monsters.map((mm) => Math.hypot(mm.x - pl.x, mm.z - pl.z)));
      const da = alive.length ? Math.min(...alive.map((q) => Math.hypot(q.x - pl.x, q.z - pl.z))) : 12;
      const score = Math.abs(da - 12) + (dm < 10 ? 25 : 0) + this.R() * 4;
      if (score < bs) { bs = score; best = pl; }
    });
    return best ? { x: r2(best.x), z: r2(best.z) } : { x: 0, z: C.START_EDGE + 2 };
  }

  // Tirik o'yinchi qafas yonida turdi -> do'sti qaytadi
  rescue(p, by) {
    const { x, z } = p.cage;
    Object.assign(p, { alive: true, caught: false, cage: null, rescueT: 0, x, z, y: 0, vx: 0, vz: 0, hidden: false, safeUntil: this.time + 2.5 });
    this.broadcast({ t: 'ev', e: 'rescued', id: p.id, name: p.name, by: by.id, byName: by.name, x, z });
    this.noise('rescue', x, z, null);
  }

  tickRescue(dt) {
    for (const p of this.players.values()) {
      if (!p.caught || !p.cage) continue;
      const by = [...this.players.values()].find((q) => q.alive && !q.away && q.y > -0.2 && Math.hypot(q.x - p.cage.x, q.z - p.cage.z) < 1.7);
      if (by) {
        p.rescueT += dt;
        if (p.rescueT >= (by.cls === 'medic' ? 0.5 : RESCUE_TIME)) this.rescue(p, by);
      } else p.rescueT = Math.max(0, p.rescueT - dt * 2);
    }
  }

  repath(m, x, z) {
    m.path = this.nav.path(m.x, m.z, x, z);
    m.pi = 0;
  }

  // Yo'l bo'ylab yurish. Yetib kelsa true qaytaradi.
  follow(m, dt) {
    if (m.pi >= m.path.length) return true;
    let n = 0;
    while (n++ < 8 && m.pi + 1 < m.path.length && this.nav.los(m.x, m.z, m.path[m.pi + 1][0], m.path[m.pi + 1][1])) m.pi++;
    const [tx, tz] = m.path[m.pi];
    const dx = tx - m.x, dz = tz - m.z;
    const d = Math.hypot(dx, dz);
    const step = Math.min(d, m.spd * dt);
    if (d > 0.001) {
      m.x += (dx / d) * step;
      m.z += (dz / d) * step;
      const want = Math.atan2(dx, dz);
      let diff = want - m.ry;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      m.ry += diff * Math.min(1, dt * 10);
    }
    if (d < 0.35) m.pi++;
    return m.pi >= m.path.length;
  }

  pickPatrol(m) {
    const R = this.R;
    let pt;
    if (this.doorOpen && R() < 0.6) pt = this.nav.randomFree(R, (R() - 0.5) * 30, C.EXIT_EDGE + 9, 9);
    else if (m.mem.length && R() < 0.45) {
      // eslab qolgan shovqinli joylarni qayta tekshiradi
      const q = m.mem[Math.floor(R() * m.mem.length)];
      pt = this.nav.randomFree(R, q.x, q.z, 5);
    } else {
      // tirik o'yinchilar atrofida aylanadi (ko'r, lekin his qiladi). Kabinadagilarni sezmaydi.
      const alive = [...this.players.values()].filter((p) => p.alive && !p.hidden);
      const p = alive.length && R() < 0.55 ? alive[Math.floor(R() * alive.length)] : null;
      pt = p
        ? this.nav.randomFree(R, p.x, p.z, 10)
        : this.nav.randomFree(R, (R() - 0.5) * 2 * (this.world.hx - 3), C.EXIT_EDGE + R() * (C.START_EDGE - C.EXIT_EDGE), 4);
    }
    if (pt) this.repath(m, pt[0], pt[1]);
  }

  tickMonster(m, dt) {
    if (m.ctrl) return this.tickCtrl(m);
    const R = this.R;
    const seer = m.kind === 'seer';
    if (seer) this.seerLook(m, dt);
    const aggr = this.keysTaken + (this.doorOpen ? 1 : 0);
    if (m.kind === 'mimic') this.tickMimic(m, dt);
    const canPatrol = this.patrolAll || aggr > m.i || ((seer || m.kind === 'mimic') && this.time > 12);
    let target = 0;
    switch (m.state) {
      case 'sleep':
        target = 0;
        if (canPatrol) { m.state = 'patrol'; this.pickPatrol(m); }
        break;
      case 'alert':
        target = 0;
        if (m.target) {
          const want = Math.atan2(m.target.x - m.x, m.target.z - m.z);
          let diff = Math.atan2(Math.sin(want - m.ry), Math.cos(want - m.ry));
          m.ry += diff * Math.min(1, dt * 12);
        }
        m.t -= dt;
        if (m.t <= 0 && m.target) { m.state = 'hunt'; this.repath(m, m.target.x, m.target.z); }
        break;
      case 'hunt':
        target = this.monRun * (seer ? 0.82 : 1);
        if (this.follow(m, dt)) {
          m.state = 'search'; m.t = 4.5; m.searchC = { ...m.target };
          const pt = this.nav.randomFree(R, m.searchC.x, m.searchC.z, 3);
          if (pt) this.repath(m, pt[0], pt[1]);
        }
        break;
      case 'search':
        target = this.monSearch;
        if (this.follow(m, dt)) {
          const pt = this.nav.randomFree(R, m.searchC.x, m.searchC.z, 3.5);
          if (pt) this.repath(m, pt[0], pt[1]);
        }
        m.t -= dt;
        if (m.t <= 0) {
          if (this.R() < Math.min(0.7, 0.15 + 0.06 * this.level) && this.startLurk(m)) break;
          if (canPatrol) { m.state = 'patrol'; this.pickPatrol(m); }
          else { m.state = 'ret'; this.repath(m, m.home.x, m.home.z); }
        }
        break;
      case 'lurk': {
        const arrived = this.follow(m, dt);
        target = arrived ? 0 : this.monWalk * 1.2;
        if (arrived) {
          const want = Math.atan2(m.lookAt.x - m.x, m.lookAt.z - m.z);
          m.ry += Math.atan2(Math.sin(want - m.ry), Math.cos(want - m.ry)) * Math.min(1, dt * 3);
          m.t -= dt;
        }
        if (m.t <= 0) {
          if (canPatrol) { m.state = 'patrol'; this.pickPatrol(m); }
          else { m.state = 'ret'; this.repath(m, m.home.x, m.home.z); }
        }
        break;
      }
      case 'ret':
        target = this.monWalk;
        if (this.follow(m, dt)) { m.state = 'sleep'; m.ry = -Math.PI / 2; }
        if (canPatrol) { m.state = 'patrol'; this.pickPatrol(m); }
        break;
      case 'patrol':
        target = this.monPatrol + aggr * 0.3;
        if (this.follow(m, dt)) this.pickPatrol(m);
        break;
      case 'eat':
        target = 0;
        m.t -= dt;
        if (m.t <= 0) {
          if (canPatrol) { m.state = 'patrol'; this.pickPatrol(m); }
          else { m.state = 'ret'; this.repath(m, m.home.x, m.home.z); }
        }
        break;
    }
    m.spd += (target - m.spd) * Math.min(1, dt * (target > m.spd ? 6 : 10));
    // Zahira to'qnashuv (cho'kkan platforma qaytib chiqsa va h.k.)
    const [cx, cz] = collideXZ(this.world, m.x, m.z, C.MON_R, this.collapsed, true);
    m.x = cx; m.z = cz;
    // Tiqilib qolishni aniqlash
    if (m.spd > 1) {
      m.stuckT += dt;
      if (m.stuckT > 1.2) {
        if (Math.hypot(m.x - m.lx, m.z - m.lz) < 0.4 && m.path.length) {
          const pt = this.nav.randomFree(R, m.x, m.z, 3);
          if (pt) { const last = m.path[m.path.length - 1]; m.path = [pt, ...this.nav.path(pt[0], pt[1], last[0], last[1])]; m.pi = 0; }
        }
        m.stuckT = 0; m.lx = m.x; m.lz = m.z;
      }
    }
    // Ushlash: suvdagilar + (3-bosqichdan) platforma chetida turganlar. Kabinadagilarni topa olmaydi.
    if (m.state !== 'eat' && m.state !== 'sleep' && m.state !== 'alert') {
      const grab = (this.level >= 3 || this.diff === 2 || seer) && (m.state === 'hunt' || m.state === 'search' || m.state === 'lurk' || m.state === 'patrol');
      for (const p of this.players.values()) {
        if (!p.alive || p.hidden || this.time < p.safeUntil) continue;
        const d = Math.hypot(p.x - m.x, p.z - m.z);
        let got = false;
        if (p.y <= C.WATER_Y + 0.12) got = d < this.catchR;
        else if (grab && d < 1.75 && p.y < 0.6) got = this.edgeDist(p) < 0.5;
        if (got) { this.catchPlayer(m, p); break; }
      }
    } else if (m.state === 'sleep' || m.state === 'alert') {
      // uyasiga suzib kelgan odamni baribir ushlaydi
      for (const p of this.players.values()) {
        if (p.alive && !p.hidden && this.time >= p.safeUntil && p.y <= C.WATER_Y + 0.12 && Math.hypot(p.x - m.x, p.z - m.z) < this.catchR) { this.catchPlayer(m, p); break; }
      }
    }
  }

  tickCracks(dt) {
    const ps = this.world.platforms;
    for (let i = 0; i < ps.length; i++) {
      const pl = ps[i];
      if (this.collapsed[i]) {
        if (this.time >= this.restoreAt[i]) {
          this.collapsed[i] = 0;
          this.nav.mark(i, 1);
          this.broadcast({ t: 'ev', e: 'restore', i });
        }
        continue;
      }
      if (!pl.cracked) continue;
      let on = false;
      for (const p of this.players.values()) {
        if (p.alive && p.y > -0.2 && Math.abs(p.x - pl.x) <= pl.w / 2 + 0.1 && Math.abs(p.z - pl.z) <= pl.d / 2 + 0.1) { on = true; break; }
      }
      if (on) this.crack[i] += dt;
      else this.crack[i] = Math.max(0, this.crack[i] - dt * 0.35);
      if (this.crack[i] >= C.CRACK_TIME) this.collapsePlatform(i);
    }
  }

  // "Monstr o'yinchi" raundi tugadi
  finishHunt(monWin, monLeft = false) {
    if (this.state !== 'play') return;
    const secs = Math.round((Date.now() - (this.runStart || this.startedAt)) / 1000);
    const res = [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, escaped: p.escaped, mon: !!p.mon }));
    this.state = 'ending';
    this.pending.push({
      at: this.time + 2.6,
      end: { t: 'end', mode: 'hunt', res, secs, level: this.level, diff: this.diff, win: !monWin, monWin, monId: this.monId, monLeft },
    });
  }

  checkEnd() {
    if (this.state !== 'play') return;
    const ps = [...this.players.values()];
    if (ps.some((p) => p.alive)) return;
    const secs = Math.round((Date.now() - (this.runStart || this.startedAt)) / 1000);
    const res = ps.map((p) => ({ id: p.id, name: p.name, color: p.color, escaped: p.escaped }));
    const anyEscaped = res.some((r) => r.escaped);
    if (this.hunt) return this.finishHunt(!anyEscaped);
    if (this.tut) {
      this.state = 'ending';
      this.pending.push({ at: this.time + 2, end: { t: 'end', tut: true, res, secs, level: 1, diff: 0, win: anyEscaped } });
      return;
    }
    if (anyEscaped && this.level < C.LEVELS) {
      // kimdir eshikdan chiqdi -> keyingi bosqich (ushlanganlar ham qaytadi)
      this.state = 'between';
      this.broadcast({ t: 'stage', done: this.level, next: this.level + 1, res, secs, diff: this.diff, hard: this.hard });
      this.pending.push({ at: this.time + 4, next: this.level + 1 });
      return;
    }
    this.state = 'ending';
    // natijani biroz kechiktirib yuboramiz (ushlanish animatsiyasi ko'rinsin)
    this.pending.push({
      at: this.time + (anyEscaped ? 3.2 : 2.6),
      end: { t: 'end', res, secs, level: this.level, diff: this.diff, win: anyEscaped, final: anyEscaped && this.level >= C.LEVELS, hard: this.hard },
    });
  }

  tick(dt) {
    this.tickLobby();
    if (!this.world) return;
    this.time += dt;
    // kechiktirilgan shovqinlar / natija
    if (this.pending.length) {
      const due = this.pending.filter((e) => e.at <= this.time);
      this.pending = this.pending.filter((e) => e.at > this.time);
      for (const e of due) {
        if (e.next) { this.startGame(e.next); return; }
        if (e.end) {
          this.state = 'lobby'; this.level = 1; this.justEnded = true; this.autoAt = 0; this.tut = false; this.hunt = false;
          for (const p of this.players.values()) p.mon = false;
          this.broadcast(e.end);
          this.sendRoom();
        } else if (e.quake) {
          // zilzila: yoriq platformalardan 2 tasi cho'kadi
          if (this.state !== 'play') continue;
          const cr = this.world.platforms.map((pl, i) => i).filter((i) => this.world.platforms[i].cracked && !this.collapsed[i]);
          for (let n = 0; n < 2 && cr.length; n++) this.collapsePlatform(cr.splice(Math.floor(this.R() * cr.length), 1)[0]);
        } else if (this.state === 'play') this.noise(e.k, e.x, e.z, null);
      }
    }
    if (this.state !== 'play' && this.state !== 'ending' && this.state !== 'between') return;
    this.tickCracks(dt);
    if (!this.secretOpen && this.silverOwner) {
      const p = this.players.get(this.silverOwner);
      const sz = this.world.secret.z;
      if (p && p.alive && p.x < -this.world.hx + 2.6 && Math.abs(p.z - sz) < 3) {
        this.secretOpen = true;
        this.world.secretOpen = true;
        this.silverOwner = null;
        this.broadcast({ t: 'ev', e: 'secret', id: p.id, name: p.name });
        this.noise('gate', -this.world.hx + 1, sz, null);
      }
    }
    for (const m of this.monsters) this.tickMonster(m, dt);
    if (this.state === 'play') {
      this.tickRescue(dt);
      this.tickEvents();
      this.tickIce(dt);
    }
    const cr = [];
    for (let i = 0; i < this.crack.length; i++) if (this.crack[i] > 0.01) cr.push([i, r2(this.crack[i] / C.CRACK_TIME)]);
    this.broadcast({
      t: 's',
      p: [...this.players.values()].map((p) => [p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.ry), this.pst(p), p.a, p.l ? 1 : 0, r2(p.ly || 0), r2(p.lp || 0), p.hidden ? 1 : 0]),
      m: this.monsters.map((m) => [r2(m.x), r2(m.z), r2(m.ry), MS[m.state], r2(m.spd)]),
      c: cr,
    });
  }
}
