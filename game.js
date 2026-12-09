// SUKUNAT — 3D sahna, o'yinchi fizikasi, monstrlar, effektlar, kamera
import * as THREE from 'three';
import { C, NOISE, WATER_NOISES, ICE_Y, generateWorld, groundAt, collideXZ, isDryFloor, rowZ, inCabin, platformAt, iceIndex, iceIntact } from './world.js';
import { tileTexture, waterNormalTexture, textTexture, boxUV, scaleUV } from './textures.js';
import { tr } from './i18n.js';
import { makePlayer, posePlayer, makeMonster, poseMonster, makeKey, makePile, makeStone, makeNameTag, makeSilverKey, makeBattery, makeAmulet, makeCabin, makeGate, makeCage } from './models.js';

const T = 2.4; // bitta tekstura = 2.4 m (8 kafel)
const FOG = 0x030403; // zal qop-qorong'i: faqat fonarik yoritgan joy ko'rinadi
const FLASH_I = 16; // fonarik kuchi (kandela, decay=1)
const TALK_MAX = 4; // ratsiya: bir yozuv uzunligi (soniya)
const INTERP = 110;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r2 = (v) => Math.round(v * 100) / 100;
const lerpAng = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
export const SIGNALS = [
  { e: '👉', t: 'Bu yoqqa!' },
  { e: '👹', t: 'Monstr bor!' },
  { e: '🤫', t: 'Jim turing!' },
  { e: '🔑', t: 'Kalit shu yerda!' },
];
const NOISE_LEVEL = { splash: 1, hop: 0.55, wade: 0.5, climb: 0.45, land: 0.3, run: 0.18, click: 0.08, ice: 0.25, iceRun: 0.45 };
const ACTIVE_MON = new Set([2, 3, 5, 7]); // ov, qidiruv, patrul, pistirma
const HUNT_GRACE = 8; // monstr-o'yinchi shuncha soniya qimirlay olmaydi (odamlar tarqaladi)

// Tik nur (yo'l ko'rsatkich, skaut belgisi, sirena) — qorong'ida uzoqdan ko'rinadi
function makePillar(color, opacity = 0.3, r = 0.18, h = 30) {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r * 1.6, h, 10, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
  );
  m.position.y = h / 2 - 1;
  const g = new THREE.Group();
  g.add(m);
  g.userData.mat = m.material;
  return g;
}

// ---------- O'rganish (birinchi marta o'ynaganlar uchun) ----------
const TUT_STEPS = [
  { text: "👣 Yurish: ekranning chap tomonida barmog'ingizni suring (kompyuterda W A S D)" },
  { text: "👀 Qarash: ekranning o'ng tomonini suring (kompyuterda sichqoncha)" },
  { text: "🔦 Fonarik: 🔦 tugmasini bosib o'chiring, keyin qayta yoqing (F)" },
  { text: "⬆️ Sakrash: nur ko'rsatgan platformaga sakrang (SAKRA / Space). Suvga tushmang!" },
  { text: "🔑 Kalit: oltin kalitni oling — nur ko'rsatib turibdi" },
  { text: "🫥 Yashirinish: kabinaga kiring — ichida monstr sizni sezmaydi" },
  { text: "🪨 Tosh: tosh oting (🪨 / E) — monstr tovush tomonga yuguradi" },
  { text: "🏁 Zo'r! Qolgan kalitlarni yig'ib, ochilgan eshikdan chiqing. Suvga tushsangiz — tezda CHIQ!" },
];

// Xarita mavzulari: devor, pol, suv rangi, chiroqlar
const THEMES = {
  hovuz: {
    wall: { base: '#e8dfc0', grout: '#c9bd97', dirt: 0.4, seed: 3 },
    floor: { base: '#d39a50', grout: '#6e4a22', vary: 0.1, seed: 5, dirt: 0.3 },
    pool: { base: '#a8c0a0', grout: '#7e9b7c', seed: 9 },
    plat: { base: '#efe7cc', grout: '#c4b791', seed: 11, dirt: 0.25 },
    crack: { base: '#d2c6a2', grout: '#9d8f68', seed: 13, cracks: 8, dirt: 0.9 },
    water: 0x6a9a80, waterOp: 0.76,
    lampX: [-18, -6, 6, 18], lampStep: 9, lampSize: [2.2, 0.06, 0.7], lampDrop: 0.04,
  },
  yertola: {
    wall: { base: '#7d6a55', grout: '#3f342a', n: 5, vary: 0.14, dirt: 0.9, seed: 31 },
    floor: { base: '#6f6b63', grout: '#4b4842', n: 2, vary: 0.05, dirt: 0.85, seed: 33 },
    pool: { base: '#45402f', grout: '#2e2a20', n: 3, dirt: 1, seed: 35 },
    plat: { base: '#8a6a44', grout: '#4e3a22', n: 5, vary: 0.16, dirt: 0.5, seed: 37 }, platRough: 0.85,
    crack: { base: '#6e5536', grout: '#3a2b18', n: 5, cracks: 10, dirt: 1, seed: 39 },
    ceilMat: { base: '#5a5650', grout: '#3d3a35', n: 2, dirt: 1, seed: 49 },
    water: 0x5a5236, waterOp: 0.88,
    lampX: [-10, 10], lampStep: 12, lampSize: [0.25, 0.32, 0.25], lampDrop: 0.6,
  },
  tunnel: {
    wall: { base: '#5d6a5a', grout: '#363f34', n: 6, vary: 0.12, dirt: 1, seed: 41 },
    floor: { base: '#64675e', grout: '#43463f', n: 3, dirt: 0.9, seed: 43 },
    pool: { base: '#36402f', grout: '#252c20', n: 4, dirt: 1, seed: 45 },
    plat: { base: '#908d83', grout: '#5d5a53', n: 3, dirt: 0.75, seed: 47 }, platRough: 0.8,
    crack: { base: '#7d7a70', grout: '#4b4943', n: 3, cracks: 10, dirt: 1, seed: 51 },
    ceilMat: { base: '#4c5649', grout: '#2f362d', n: 6, dirt: 1, seed: 53 },
    water: 0x4d5a3a, waterOp: 0.9,
    lampX: [0], lampStep: 10, lampSize: [1.4, 0.08, 0.3], lampDrop: 0.1,
  },
  muz: {
    wall: { base: '#aebfc8', grout: '#718793', n: 6, vary: 0.1, dirt: 0.55, seed: 61 },
    floor: { base: '#8a9ea8', grout: '#5a6e78', vary: 0.08, seed: 63, dirt: 0.45 },
    pool: { base: '#22343d', grout: '#16232a', n: 4, seed: 65, dirt: 0.9 },
    plat: { base: '#d3e0e5', grout: '#97adb6', seed: 67, dirt: 0.3 },
    crack: { base: '#bccdd4', grout: '#7a929c', seed: 69, cracks: 9, dirt: 0.8 },
    water: 0x10222b, waterOp: 0.94,
    lampX: [-14, 0, 14], lampStep: 11, lampSize: [1.6, 0.06, 0.45], lampDrop: 0.04,
  },
};

// Fonarik nuri uchun yumshoq gradient (uchi yorug', oxiri qorong'i)
let _beamTex;
function beamTexture() {
  if (_beamTex) return _beamTex;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.35, '#6a6a6a');
  gr.addColorStop(1, '#000000');
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 64);
  _beamTex = new THREE.CanvasTexture(c);
  return _beamTex;
}
function makeBeam(opacity) {
  const geo = new THREE.ConeGeometry(2.2, 9, 16, 1, true);
  geo.translate(0, -4.5, 0);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: 0xfff1d0, map: beamTexture(), transparent: true, opacity, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  m.visible = false;
  m.renderOrder = 4;
  return m;
}
function makeFlash(intensity, dist) {
  const f = new THREE.SpotLight(0xfff1d0, intensity, dist, Math.PI / 7, 0.45, 1);
  f.target = new THREE.Object3D();
  return f;
}

function sample(buf, t) {
  if (!buf.length) return null;
  while (buf.length > 2 && buf[1].t < t - 400) buf.shift();
  if (t <= buf[0].t) return buf[0];
  for (let i = 0; i < buf.length - 1; i++) {
    const a = buf[i], b = buf[i + 1];
    if (t >= a.t && t <= b.t) {
      const k = (t - a.t) / Math.max(1, b.t - a.t);
      return {
        x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, ry: lerpAng(a.ry, b.ry, k), a: a.a, s: a.s, spd: a.spd,
        l: a.l, ly: lerpAng(a.ly || 0, b.ly || 0, k), lp: (a.lp || 0) + ((b.lp || 0) - (a.lp || 0)) * k, h: a.h,
      };
    }
  }
  return buf[buf.length - 1];
}

export class Game {
  constructor({ renderer, conn, myId, start, input, sfx, hud, haptic, voice, gfx = 1, onAch = null }) {
    Object.assign(this, { renderer, conn, myId, input, sfx, hud, haptic, voice, gfx, onAch });
    this.level = start.level || 1;
    this.diff = start.diff ?? 1;
    this.mode = start.mode === 'hunt' ? 'hunt' : 'coop';
    this.monId = start.mon || null;
    this.isMon = this.mode === 'hunt' && this.monId === myId;
    this.tut = !!start.tut;
    this.hard = !!start.hard; // "Jimjitlik": bitta jon, HUD yo'q, fonarik kuchsiz
    this.world = generateWorld(start.seed, this.level);
    const self = start.players.find((p) => p.id === myId);
    this.cls = self?.cls || 'medic';
    const n = this.world.platforms.length;
    this.collapsed = new Uint8Array(n);
    this.crack = new Float32Array(n);
    this.platOff = new Float32Array(n);
    this.keyTaken = this.world.keys.map(() => false);
    this.pileTaken = this.world.piles.map(() => false);
    this.keysTaken = 0;
    this.batTaken = this.world.batteries.map(() => false);
    this.xTaken = this.world.secret.items.map(() => false);
    this.silverOwner = null;
    this.secretOpen = false;
    this.gateT = 0;
    this.flashFlick = 0;
    this.talkLock = false;
    this.talkFail = false;
    this.cages = new Map();
    this.rescueProg = 0;
    this.blackoutUntil = 0;
    this.floodUntil = 0;
    this.waterRise = 0;
    this.splashed = false;
    this.tutData = { light: 0, yaw: 0, thrown: false };
    this.doorOpen = false;
    this.doorT = 0;
    this.time = 0;
    this.danger = 0;
    this.hbT = 0;
    this.shake = 0;
    this.alertToastAt = -10;
    this.camMode = 'tp';
    this.spectate = null;
    this.stones = [];
    this.markers = [];
    this.sigTex = [];
    this.sigAt = -9;
    this.pending = new Map();
    this.keysDone = false;
    this.codeT = 0;
    this.rattleT = 2;
    this.whisperT = 30 + Math.random() * 30;
    this.ghost = null;
    this.watcher = null;
    this.watchT = 25 + Math.random() * 25;
    this.scared = false;
    this.buildScene();
    this.players = new Map();
    for (const p of start.players) this.addPlayer(p);
    const s = start.players.find((p) => p.id === myId) || start.players[0];
    this.me = {
      x: s.x, y: 0, z: s.z, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: -0.15, grounded: true, coyote: 0, jumpBuf: 0,
      climb: null, stones: this.cls === 'thrower' ? 6 : C.STONES, wadeT: 0, runT: 0, stepT: 0, sendT: 0, alive: !this.isMon, escaped: false, dead: null,
      bodyYaw: Math.PI, phase: 0, anim: 0, noise: 0, hs: 0, exitSent: false,
      bat: 100, light: !this.isMon, hidden: false, amulet: !!s.amulet, mon: this.isMon, lungeT: 0, lungeCd: 0, spd: 0,
    };
    let wm = this.world.monsters;
    if (this.tut) wm = wm.slice(0, 1);
    if (this.mode === 'hunt') wm = wm.slice(0, 1).map((m) => ({ ...m, kind: 'blind' }));
    if (this.isMon) {
      this.me.x = wm[0].x;
      this.me.z = wm[0].z;
      this.me.y = C.POOL_Y;
      this.me.yaw = Math.PI / 2;
      this.me.bodyYaw = -Math.PI / 2;
    }
    this.monsters = wm.map((m) => {
      const model = makeMonster(m.kind);
      model.position.set(m.x, C.POOL_Y, m.z);
      model.rotation.y = -Math.PI / 2;
      this.scene.add(model);
      return { model, kind: m.kind, buf: [], x: m.x, z: m.z, ry: -Math.PI / 2, s: 0, spd: 0, phase: Math.random() * 6, rippleT: 0, breathT: Math.random() * 3, blinkT: 2 + Math.random() * 4, eye: 0.15 };
    });
    if (this.cls === 'scout' && !this.isMon) this.buildScout();
    if (this.isMon) this.buildEcho();
    if (this.tut) this.tutStart();
    if (this.level >= 5 && this.mode === 'coop' && !this.tut) this.ach('lvl5');
    hud.setKeys(0, this.world.keys.length);
    hud.setStones(this.me.stones);
    hud.setBattery?.(100, true);
    hud.setSilver?.(false);
    hud.setAmulet?.(this.me.amulet);
    hud.setHidden?.(false);
    hud.setEdge?.(false);
    hud.setTalk?.(false);
    hud.setCode?.(this.codeLock ? [null, null, null, null] : null);
    hud.setKeypad?.(false);
    this.refreshPlayers();
    this.onResize = () => this.resize();
    addEventListener('resize', this.onResize);
    this.resize();
    this.running = true;
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ================= SAHNA =================
  buildScene() {
    const W = this.world;
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color(FOG);
    const L = this.level;
    s.fog = new THREE.Fog(FOG, 3, 30 - (L - 1) - (this.gfx === 0 ? 5 : 0));
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, this.gfx === 0 ? 60 : 95);
    // Juda kuchsiz umumiy yorug'lik: shakllar zo'rg'a seziladi, qolgani — fonarik
    this.hemiBase = 0.28 - (L - 1) * 0.018;
    this.hemi = new THREE.HemisphereLight(0x8b97a3, 0x0c100c, this.hemiBase);
    if (this.isMon) {
      // monstr ko'r: dunyoni faqat "aks-sado" bilan xira ko'k ko'radi, tovushlar qizil to'lqin bo'lib chiqadi
      this.hemiBase = 0.75;
      this.hemi.color.setHex(0x4f6e9e);
      this.hemi.groundColor.setHex(0x0b0f1a);
      this.hemi.intensity = this.hemiBase;
      s.background = new THREE.Color(0x02040a);
      s.fog = new THREE.Fog(0x02040a, 2, 24);
    }
    s.add(this.hemi);
    // O'z fonarigim (o'lganda ham kamerada yonib turadi)
    this.flash = makeFlash(0, 32);
    s.add(this.flash, this.flash.target);
    this.myBeam = makeBeam(0.035);
    s.add(this.myBeam);

    const mat = (o, extra = {}) => new THREE.MeshStandardMaterial({ map: tileTexture(o), roughness: 0.55, ...extra });
    const TH = THEMES[W.map] || THEMES.hovuz;
    const M = (this.mats = {
      wall: mat(TH.wall),
      floor: mat(TH.floor, { roughness: 0.6 }),
      pool: mat(TH.pool),
      plat: mat(TH.plat, { roughness: TH.platRough ?? 0.4 }),
      crack: mat(TH.crack, { roughness: 0.75 }),
      dark: mat({ base: '#5c584a', grout: '#3c392f', seed: 17, dirt: 1 }, { roughness: 0.95 }),
      lair: new THREE.MeshStandardMaterial({ color: 0x14150f, roughness: 1, fog: false }),
      cabin: mat({ base: '#d9d3bd', grout: '#9f967b', seed: 21, dirt: 0.55, n: 4 }, { roughness: 0.7 }),
    });
    const add = (geo, m, x, y, z) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      s.add(mesh);
      return mesh;
    };
    const HX = W.hx, CEIL = W.ceil;
    const X0 = -HX - 3, X1 = W.te;
    const poolW = X1 - X0, poolD = C.START_EDGE - C.EXIT_EDGE;
    const pcx = (X0 + X1) / 2, pcz = (C.START_EDGE + C.EXIT_EDGE) / 2;

    // Hovuz tubi
    const pf = scaleUV(new THREE.PlaneGeometry(poolW, poolD), poolW / T, poolD / T);
    pf.rotateX(-Math.PI / 2);
    add(pf, M.pool, pcx, C.POOL_Y, pcz);

    // Quruq pollar
    const sd = C.Z_START - C.START_EDGE, ed = C.EXIT_EDGE - C.Z_END;
    add(boxUV(new THREE.BoxGeometry(2 * HX, 1.2, sd), 2 * HX, 1.2, sd, T), M.floor, 0, -0.6, C.START_EDGE + sd / 2);
    add(boxUV(new THREE.BoxGeometry(2 * HX, 1.2, ed), 2 * HX, 1.2, ed, T), M.floor, 0, -0.6, C.Z_END + ed / 2);

    // Devorlar (arkali)
    const arch = (uc, half, spring) => {
      const h = new THREE.Path();
      h.moveTo(uc - half, C.POOL_Y + 0.05);
      h.lineTo(uc + half, C.POOL_Y + 0.05);
      h.lineTo(uc + half, spring);
      h.absarc(uc, spring, half, 0, Math.PI, false);
      h.lineTo(uc - half, C.POOL_Y + 0.05);
      return h;
    };
    const wallGeo = (u0, u1, y0, holes) => {
      const sh = new THREE.Shape();
      sh.moveTo(u0, y0);
      sh.lineTo(u1, y0);
      sh.lineTo(u1, CEIL);
      sh.lineTo(u0, CEIL);
      sh.lineTo(u0, y0);
      sh.holes.push(...holes);
      return scaleUV(new THREE.ShapeGeometry(sh, 20), 1 / T, 1 / T);
    };
    // chap devor: dekorativ arkalar
    const alcoves = [rowZ(3), rowZ(8), rowZ(13), rowZ(18)];
    const lw = add(wallGeo(-C.Z_START, -C.Z_END, C.POOL_Y, alcoves.map((z) => arch(-z, 2.4, Math.min(2.2, CEIL - 2.7)))), M.wall, -HX, 0, 0);
    lw.rotation.y = Math.PI / 2;
    for (const z of alcoves) {
      const b = add(boxUV(new THREE.BoxGeometry(3, 6, 4.8), 3, 6, 4.8, T), M.dark, -HX - 1.5, C.POOL_Y + 3, z);
      b.material = M.dark.clone();
      b.material.side = THREE.BackSide;
    }
    // o'ng devor: monstrlar uyasi (tunnel)
    const rw = add(wallGeo(C.Z_END, C.Z_START, C.POOL_Y, [arch(W.lair.z, C.TUNNEL_HALF, Math.min(2.0, CEIL - C.TUNNEL_HALF - 0.3))]), M.wall, HX, 0, 0);
    rw.rotation.y = -Math.PI / 2;
    const tun = add(new THREE.BoxGeometry(W.te - HX, 6.8, C.TUNNEL_HALF * 2), M.lair, (HX + W.te) / 2, C.POOL_Y + 3.4, W.lair.z);
    tun.material = M.lair.clone();
    tun.material.side = THREE.BackSide;
    // boshlanish devori
    const bw = add(scaleUV(new THREE.PlaneGeometry(2 * HX, CEIL), (2 * HX) / T, CEIL / T), M.wall, 0, CEIL / 2, C.Z_START);
    bw.rotation.y = Math.PI;
    // chiqish devori (eshik o'rni bilan)
    const dh = new THREE.Path();
    dh.moveTo(-C.DOOR_HALF, 0.02);
    dh.lineTo(C.DOOR_HALF, 0.02);
    dh.lineTo(C.DOOR_HALF, 3.6);
    dh.lineTo(-C.DOOR_HALF, 3.6);
    dh.lineTo(-C.DOOR_HALF, 0.02);
    add(wallGeo(-HX, HX, 0, [dh]), M.wall, 0, 0, C.Z_END);
    // shift
    const cg = scaleUV(new THREE.PlaneGeometry(2 * HX, C.Z_START - C.Z_END), (2 * HX) / T, (C.Z_START - C.Z_END) / T);
    cg.rotateX(Math.PI / 2);
    add(cg, TH.ceilMat ? mat(TH.ceilMat) : M.wall, 0, CEIL, (C.Z_START + C.Z_END) / 2);
    // chiroqlar (o'chiq, ba'zan miltillaydi)
    const lamps = [];
    for (let z = C.Z_START - 6; z > C.Z_END + 2; z -= TH.lampStep) for (const x of TH.lampX) lamps.push([x, z]);
    const lampMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(...TH.lampSize), new THREE.MeshBasicMaterial({ color: 0x1a1a16 }), lamps.length);
    const mtx = new THREE.Matrix4();
    lamps.forEach(([x, z], i) => lampMesh.setMatrixAt(i, mtx.makeTranslation(x, CEIL - TH.lampDrop, z)));
    s.add(lampMesh);
    this.lampMesh = lampMesh;
    // ustunlar (hovuzda dumaloq, yerto'lada to'rtburchak beton)
    const ph = CEIL - C.POOL_Y;
    const round = W.pillars.filter((p) => !p.sq), square = W.pillars.filter((p) => p.sq);
    if (round.length) {
      const pg = scaleUV(new THREE.CylinderGeometry(0.85, 0.85, ph, 20, 1, true), (2 * Math.PI * 0.85) / T, ph / T);
      const pil = new THREE.InstancedMesh(pg, M.wall, round.length);
      round.forEach((p, i) => pil.setMatrixAt(i, mtx.makeTranslation(p.x, C.POOL_Y + ph / 2, p.z)));
      s.add(pil);
    }
    if (square.length) {
      const sq = boxUV(new THREE.BoxGeometry(1.3, ph, 1.3), 1.3, ph, 1.3, T);
      const pil = new THREE.InstancedMesh(sq, mat(TH.floor, { roughness: 0.9 }), square.length);
      square.forEach((p, i) => pil.setMatrixAt(i, mtx.makeTranslation(p.x, C.POOL_Y + ph / 2, p.z)));
      s.add(pil);
    }
    this.buildProps(TH, add, mtx);

    // Platformalar
    const PH = 1.2;
    this.platMeshes = W.platforms.map((p) => {
      const geo = boxUV(new THREE.BoxGeometry(p.w, PH, p.d), p.w, PH, p.d, T);
      const side = p.cracked ? M.crack : M.plat;
      const mesh = add(geo, side, p.x, -PH / 2, p.z);
      mesh.userData.baseY = -PH / 2;
      return mesh;
    });

    // Suv
    const wn = waterNormalTexture();
    wn.repeat.set(poolW / 7, poolD / 7);
    this.waterTex = wn;
    const wg = new THREE.PlaneGeometry(poolW, poolD);
    wg.rotateX(-Math.PI / 2);
    this.water = add(
      wg,
      new THREE.MeshPhongMaterial({ color: TH.water, specular: 0xfff4d8, shininess: 80, normalMap: wn, normalScale: new THREE.Vector2(0.45, 0.45), transparent: true, opacity: TH.waterOp, depthWrite: false }),
      pcx, C.WATER_Y, pcz
    );
    this.water.renderOrder = 2;
    this.waterMesh = this.water;
    this.waterBaseY = C.WATER_Y;
    if (W.ice) this.buildIce();
    this.codeLock = !!W.code && this.mode === 'coop' && !this.tut;
    if (this.codeLock) this.buildCode();

    // Kalitlar va toshlar
    this.keyObjs = W.keys.map((k) => {
      const g = makeKey();
      g.position.set(k.x, 1.0, k.z);
      s.add(g);
      return g;
    });
    this.pileObjs = W.piles.map((p) => {
      const g = makePile();
      g.position.set(p.x, 0, p.z);
      s.add(g);
      return g;
    });
    // Fonarik batareyalari
    this.batObjs = W.batteries.map((b) => {
      const g = makeBattery();
      g.position.set(b.x, 0, b.z);
      s.add(g);
      return g;
    });
    // Kumush kalit — yashirin xonani ochadi
    this.silverObj = makeSilverKey();
    this.silverObj.position.set(W.secret.key.x, 1.0, W.secret.key.z);
    s.add(this.silverObj);
    // Yashirinish kabinalari
    this.cabinObjs = W.cabins.map((c) => {
      const g = makeCabin(M.cabin);
      g.position.set(c.x, 0, c.z);
      g.rotation.y = (c.rot * Math.PI) / 2;
      s.add(g);
      return g;
    });

    // Yashirin xona (chap devordagi arkalardan biri)
    const sz = W.secret.z;
    add(boxUV(new THREE.BoxGeometry(3, 1, 4.8), 3, 1, 4.8, T), M.floor, -HX - 1.5, -0.5, sz);
    this.gate = makeGate(4.6, 4.4);
    this.gate.position.set(-HX + 0.1, C.POOL_Y, sz);
    s.add(this.gate);
    this.secretLight = new THREE.PointLight(0xffb36a, 1.2, 9, 1.4);
    this.secretLight.position.set(-HX - 1.6, 2.6, sz);
    s.add(this.secretLight);
    this.xObjs = W.secret.items.map((it) => {
      const g = it.t === 'bat' ? makeBattery() : it.t === 'amulet' ? makeAmulet() : makePile();
      g.position.set(it.x, 0, it.z);
      s.add(g);
      return g;
    });

    // Eshik
    const door = new THREE.Group();
    door.position.set(0, 0, C.Z_END);
    s.add(door);
    const metal = new THREE.MeshStandardMaterial({ color: 0x4b5853, roughness: 0.45, metalness: 0.6 });
    const frameM = new THREE.MeshStandardMaterial({ color: 0x2a2e2c, roughness: 0.6, metalness: 0.4 });
    const DH = C.DOOR_HALF;
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.9, 0.4), frameM);
      post.position.set(sx * (DH + 0.15), 1.95, 0.1);
      door.add(post);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(2 * DH + 0.6, 0.3, 0.4), frameM);
    top.position.set(0, 3.75, 0.1);
    door.add(top);
    this.doorPanels = [-1, 1].map((sx) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(DH, 3.6, 0.12), metal);
      p.position.set((sx * DH) / 2, 1.8, -0.15);
      p.userData.sx = sx;
      door.add(p);
      return p;
    });
    this.doorLamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false }));
    this.doorLamp.position.set(0, Math.min(4.25, W.ceil - 0.95), 0.25);
    door.add(this.doorLamp);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.65),
      new THREE.MeshBasicMaterial({ map: textTexture(tr('CHIQISH'), { font: 'bold 92px system-ui, sans-serif', color: '#ff4a3a', bg: '#141210', stroke: null }), fog: false })
    );
    sign.position.set(0, Math.min(4.95, W.ceil - 0.4), 0.05);
    door.add(sign);
    const light = new THREE.Mesh(new THREE.PlaneGeometry(2 * DH, 3.6), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
    light.position.set(0, 1.8, -4);
    door.add(light);
    const cf = new THREE.Mesh(new THREE.PlaneGeometry(2 * DH, 4), new THREE.MeshBasicMaterial({ color: 0xcfcabb, fog: false }));
    cf.rotation.x = -Math.PI / 2;
    cf.position.set(0, 0.005, -2);
    const cc = cf.clone();
    cc.rotation.x = Math.PI / 2;
    cc.position.y = 3.6;
    door.add(cf, cc);
    for (const sx of [-1, 1]) {
      const cw = new THREE.Mesh(new THREE.PlaneGeometry(4, 3.6), new THREE.MeshBasicMaterial({ color: 0xdedbd0, fog: false }));
      cw.position.set(sx * DH, 1.8, -2);
      cw.rotation.y = -sx * Math.PI / 2;
      door.add(cw);
    }

    // Yozuvlar
    // devordagi yozuvlar faqat fonarik tushganda ko'rinadi
    const decal = (text, w, h, opts) => new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ map: textTexture(text, opts), transparent: true, depthWrite: false, roughness: 0.9 })
    );
    const warn = decal(tr('SUVGA TEGMA'), 4.8, 1.2, { font: 'bold 96px Impact, Haettenschweiler, system-ui', color: 'rgba(120,10,8,0.85)', stroke: null, drip: true });
    warn.rotation.x = -Math.PI / 2;
    warn.position.set(0, 0.012, C.START_EDGE + 1.8);
    s.add(warn);
    const decalY = Math.min(7, CEIL - 1.3);
    const hear = decal(tr('ULAR ESHITADI'), 7, 1.75, { font: 'bold 92px Impact, Haettenschweiler, system-ui', color: 'rgba(110,8,6,0.9)', stroke: null, drip: true });
    hear.rotation.y = -Math.PI / 2;
    hear.position.set(HX - 0.03, decalY, W.lair.z);
    s.add(hear);
    const words = ['QAYTIB KETING', 'U SIZNI ESHITYAPTI', 'YUGURMANG', 'SUV ULARNIKI', 'HECH KIM CHIQMAGAN', 'NAFAS OLMANG', 'ORQANGGA QARAMA', 'BU YERDAN YO\'L YO\'Q'];
    for (let i = 0; i < Math.min(words.length, Math.max(0, L - 2)); i++) {
      const d = decal(tr(words[i]), 6, 1.5, { font: 'bold 88px Impact, Haettenschweiler, system-ui', color: 'rgba(105,8,6,0.88)', stroke: null, drip: true });
      const left = i % 2 === 0;
      d.rotation.y = left ? Math.PI / 2 : -Math.PI / 2;
      d.position.set(left ? -HX + 0.03 : HX - 0.03, decalY, 30 - i * 13);
      s.add(d);
    }

    // Effektlar: to'lqin halqalari va suv tomchilari
    this.ripples = [];
    const rg = new THREE.RingGeometry(0.8, 1, 40);
    rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0x9fb0a6, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      m.renderOrder = 3;
      s.add(m);
      this.ripples.push({ m, t: 1, life: 1, size: 1 });
    }
    this.ripI = 0;
    const PN = 360;
    this.pPos = new Float32Array(PN * 3);
    this.pVel = new Float32Array(PN * 3);
    this.pLife = new Float32Array(PN);
    const pgeo = new THREE.BufferGeometry();
    pgeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.points = new THREE.Points(pgeo, new THREE.PointsMaterial({ color: 0xf0f6ee, size: 0.09, transparent: true, opacity: 0.9, depthWrite: false }));
    this.points.frustumCulled = false;
    s.add(this.points);
    for (let i = 0; i < PN; i++) this.pPos[i * 3 + 1] = -50;
    this.pI = 0;
  }

  // Xaritaga xos bezaklar: yerto'lada quvurlar va to'sinlar, tunnelda arkali qovurg'alar
  buildProps(TH, add, mtx) {
    const W = this.world, HX = W.hx, CEIL = W.ceil, s = this.scene;
    const len = C.Z_START - C.Z_END, zc = (C.Z_START + C.Z_END) / 2;
    const rust = new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.6, metalness: 0.5 });
    const pipe = (r, x, y) => {
      const g = new THREE.CylinderGeometry(r, r, len, 10, 1, true);
      g.rotateX(Math.PI / 2);
      return add(g, rust, x, y, zc);
    };
    if (W.map === 'yertola') {
      pipe(0.18, -HX + 0.9, CEIL - 0.35);
      pipe(0.12, -HX + 1.4, CEIL - 0.3);
      pipe(0.22, 5.5, CEIL - 0.4);
      const n = Math.floor(len / 6);
      const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(2 * HX, 0.36, 0.3), new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.9 }), n);
      for (let i = 0; i < n; i++) beams.setMatrixAt(i, mtx.makeTranslation(0, CEIL - 0.18, C.Z_START - 3 - i * 6));
      s.add(beams);
      // chiroq simlari
      const cords = [];
      for (let z = C.Z_START - 6; z > C.Z_END + 2; z -= TH.lampStep) for (const x of TH.lampX) cords.push([x, z]);
      const cm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.012, TH.lampDrop, 4), new THREE.MeshStandardMaterial({ color: 0x111111 }), cords.length);
      cords.forEach(([x, z], i) => cm.setMatrixAt(i, mtx.makeTranslation(x, CEIL - TH.lampDrop / 2, z)));
      s.add(cm);
    } else if (W.map === 'tunnel') {
      pipe(0.35, -HX + 0.6, CEIL - 1.2);
      pipe(0.35, HX - 0.6, CEIL - 1.2);
      pipe(0.16, -HX + 0.35, 0.9);
      // arkali qovurg'alar: devordan (y=3) shiftgacha egilgan beton halqalar
      const yc = (HX * HX + 9 - CEIL * CEIL) / (6 - 2 * CEIL), R = CEIL - yc;
      const a0 = Math.asin((3 - yc) / R), arc = Math.PI - 2 * a0;
      const ribGeo = new THREE.TorusGeometry(R, 0.22, 6, 28, arc);
      const ribMat = new THREE.MeshStandardMaterial({ color: 0x3f473c, roughness: 0.95 });
      const postGeo = new THREE.BoxGeometry(0.4, 4, 0.44);
      for (let z = C.Z_START - 4; z > C.Z_END + 2; z -= 8) {
        if (Math.abs(z - W.lair.z) < 5) continue;
        const rib = add(ribGeo, ribMat, 0, yc, z);
        rib.rotation.z = a0;
        for (const sx of [-1, 1]) {
          if (sx < 0 && W.alcoves.some((az) => Math.abs(az - z) < 3)) continue;
          add(postGeo, ribMat, sx * (HX - 0.2), 1, z);
        }
      }
    } else if (W.map === 'muz') {
      // shiftdan osilgan muz sumalaklari (ikki o'lcham)
      const R = (i) => { const x = Math.sin(i * 127.1 + W.seed * 0.013) * 43758.5453; return x - Math.floor(x); };
      const iceM = new THREE.MeshStandardMaterial({ color: 0xbfe2ee, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 });
      for (const [r, h, n] of [[0.16, 1.1, 70], [0.1, 0.6, 110]]) {
        const g = new THREE.ConeGeometry(r, h, 6);
        g.rotateX(Math.PI);
        const im = new THREE.InstancedMesh(g, iceM, n);
        for (let i = 0; i < n; i++) {
          const x = -HX + 0.6 + R(i * 3 + h) * (2 * HX - 1.2), z = C.Z_END + 2 + R(i * 7 + r) * (len - 4);
          im.setMatrixAt(i, mtx.makeTranslation(x, CEIL - h / 2, z));
        }
        s.add(im);
      }
    }
  }

  // Muz plitalari: butunlari va yupqa (yoriq) lari alohida; singanlari yashiriladi
  buildIce() {
    const I = this.world.ice, s = this.scene;
    const N = I.nx * I.nz;
    const geo = new THREE.BoxGeometry(I.cs - 0.03, 0.12, I.cs - 0.03);
    const solid = new THREE.MeshStandardMaterial({ map: tileTexture({ base: '#9fcadb', grout: '#e2f5fb', n: 1, vary: 0.08, seed: 71, dirt: 0.12 }), roughness: 0.1, metalness: 0.08, transparent: true, opacity: 0.8 });
    const thin = new THREE.MeshStandardMaterial({ map: tileTexture({ base: '#6f9dae', grout: '#d2eef6', n: 1, cracks: 9, seed: 73, dirt: 0.05 }), roughness: 0.2, transparent: true, opacity: 0.62 });
    let nWeak = 0;
    for (let i = 0; i < N; i++) nWeak += I.weak[i];
    this.iceMesh = [new THREE.InstancedMesh(geo, solid, Math.max(1, N - nWeak)), new THREE.InstancedMesh(geo, thin, Math.max(1, nWeak))];
    this.iceSlot = new Int32Array(N);
    this.iceMtx = new THREE.Matrix4();
    const cnt = [0, 0];
    for (let i = 0; i < N; i++) {
      const w = I.weak[i];
      this.iceSlot[i] = cnt[w]++;
      const x = I.x0 + ((i % I.nx) + 0.5) * I.cs, z = I.z0 + (Math.floor(i / I.nx) + 0.5) * I.cs;
      this.iceMesh[w].setMatrixAt(this.iceSlot[i], this.iceMtx.makeTranslation(x, ICE_Y - 0.06, z));
    }
    for (const m of this.iceMesh) {
      m.renderOrder = 3;
      s.add(m);
    }
    for (const i of this.world.iceBroken) this.hideIce(i);
  }

  hideIce(i) {
    if (!this.iceMesh) return;
    const m = this.iceMesh[this.world.ice.weak[i]];
    m.setMatrixAt(this.iceSlot[i], this.iceMtx.makeTranslation(0, -80, 0));
    m.instanceMatrix.needsUpdate = true;
  }

  // Devordagi kod raqamlari: faqat fonarik tushganda ko'rinadi
  buildCode() {
    const code = this.world.code;
    this.codeFound = [false, false, false, false];
    this.codeDecals = code.spots.map((sp) => {
      const d = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4, 1.2),
        new THREE.MeshStandardMaterial({ map: textTexture(`#${sp.i + 1} = ${code.digits[sp.i]}`, { font: 'bold 92px Impact, Haettenschweiler, system-ui', color: 'rgba(150,12,8,0.92)', stroke: null, drip: true, w: 512, h: 256 }), transparent: true, depthWrite: false, roughness: 0.9 })
      );
      d.rotation.y = sp.side < 0 ? Math.PI / 2 : -Math.PI / 2;
      d.position.set(sp.x, 1.9, sp.z);
      this.scene.add(d);
      return d;
    });
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.baseFov = w < h ? 80 : 70;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  addPlayer(p) {
    const model = makePlayer(p.color, p.hat);
    if (p.id !== this.myId && !this.hard) model.add(makeNameTag(p.name, p.color));
    model.position.set(p.x, 0, p.z);
    this.scene.add(model);
    const pl = {
      id: p.id, name: p.name, color: p.color, cls: p.cls, model, buf: [], st: p.id === this.monId && this.mode === 'hunt' ? 3 : 0, a: 0, phase: 0, spd: 0,
      x: p.x, y: 0, z: p.z, ry: Math.PI, sink: 0, rippleT: 0, l: 1, ly: 0, lp: 0, h: 0, revealT: 0,
    };
    if (p.id !== this.myId) {
      // do'stning fonarigi: ko'rinadigan nur (+ o'rta/yuqori grafikada haqiqiy yorug'lik)
      pl.beam = makeBeam(0.075);
      this.scene.add(pl.beam);
      if (this.gfx >= 1 && !this.isMon) {
        pl.flash = makeFlash(0, 26);
        this.scene.add(pl.flash, pl.flash.target);
      }
    }
    this.players.set(p.id, pl);
  }

  removePlayer(pl) {
    this.scene.remove(pl.model);
    if (pl.beam) this.scene.remove(pl.beam);
    if (pl.flash) this.scene.remove(pl.flash, pl.flash.target);
    this.players.delete(pl.id);
  }

  ach(id) {
    if (this.onAch) try { this.onAch(id); } catch {}
  }

  // Skaut: kalitlar ustida nur (faqat o'zi ko'radi)
  buildScout() {
    this.scoutBeams = this.world.keys.map((k) => {
      const b = makePillar(0xffc845, 0.16, 0.12);
      b.position.set(k.x, 0, k.z);
      this.scene.add(b);
      return b;
    });
    const sk = this.world.secret.key;
    this.scoutSilver = makePillar(0x9adfff, 0.14, 0.1);
    this.scoutSilver.position.set(sk.x, 0, sk.z);
    this.scene.add(this.scoutSilver);
  }

  // Monstr-o'yinchi: eshitilgan tovushlar qizil to'lqin bo'lib ko'rinadi
  buildEcho() {
    const geo = new THREE.RingGeometry(0.88, 1, 48);
    geo.rotateX(-Math.PI / 2);
    this.echoes = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
      m.visible = false;
      m.renderOrder = 5;
      this.scene.add(m);
      this.echoes.push({ m, t: 1, r: 1 });
    }
    this.echoI = 0;
  }

  echo(x, z, r) {
    const e = this.echoes[this.echoI++ % this.echoes.length];
    e.t = 0;
    e.r = r;
    e.m.position.set(x, C.WATER_Y + 0.05, z);
    e.m.visible = true;
  }

  // ---------- O'rganish ----------
  tutStart() {
    this.tutI = 0;
    this.tutBeam = makePillar(0x7dffb0, 0.35, 0.22);
    this.tutBeam.visible = false;
    this.scene.add(this.tutBeam);
    this.tutFrom = { x: this.me.x, z: this.me.z };
    this.tutShow();
  }

  tutShow() {
    const st = TUT_STEPS[this.tutI];
    this.hud.setTut?.(st ? st.text : null, this.tutI + 1, TUT_STEPS.length);
  }

  tutNext() {
    if (!this.tut || this.tutI >= TUT_STEPS.length - 1) return;
    this.tutI++;
    this.sfx.chime();
    this.haptic('success');
    this.tutShow();
  }

  updateTut() {
    if (!this.tut || !this.tutBeam) return;
    const me = this.me, W = this.world, d = this.tutData;
    let target = null, done = false;
    const nearest = (list, ok) => {
      let best = null, bd = 1e9;
      list.forEach((o, i) => {
        if (!ok(o, i)) return;
        const dd = Math.hypot(o.x - me.x, o.z - me.z);
        if (dd < bd) { bd = dd; best = o; }
      });
      return best;
    };
    switch (this.tutI) {
      case 0: done = Math.hypot(me.x - this.tutFrom.x, me.z - this.tutFrom.z) > 4; break;
      case 1: done = d.yaw > 1.6; break;
      case 2: done = d.light >= 2 && me.light; break;
      case 3:
        target = nearest(W.platforms, (p, i) => !this.collapsed[i] && !p.cracked && p.r <= 1);
        done = me.y > -0.05 && platformAt(W, me.x, me.z, this.collapsed, 0) >= 0;
        break;
      case 4:
        target = nearest(W.keys, (k, i) => !this.keyTaken[i]);
        done = this.keysTaken >= 1;
        break;
      case 5:
        target = nearest(W.cabins, () => true);
        done = me.hidden;
        break;
      case 6: done = d.thrown; break;
      default:
        target = this.doorOpen ? { x: 0, z: C.Z_END + 1 } : nearest(W.keys, (k, i) => !this.keyTaken[i]);
    }
    this.tutBeam.visible = !!target;
    if (target) {
      this.tutBeam.position.set(target.x, 0, target.z);
      this.tutBeam.userData.mat.opacity = 0.28 + Math.sin(this.time * 4) * 0.1;
    }
    if (done) this.tutNext();
  }

  refreshPlayers() {
    this.hud.setPlayers(
      [...this.players.values()].map((p) => ({
        name: p.name, color: p.color, me: p.id === this.myId,
        status: p.id === this.myId ? (this.isMon ? 3 : this.me.alive ? 0 : this.me.escaped ? 2 : 1) : p.st,
      }))
    );
  }

  // ================= TARMOQ =================
  onMessage(m) {
    if (m.t === 's') {
      const now = performance.now();
      for (const [id, x, y, z, ry, st, a, l, ly, lp, h] of m.p) {
        const pl = this.players.get(id);
        if (!pl || id === this.myId) continue;
        pl.buf.push({ t: now, x, y, z, ry, a, l: l ?? 1, ly: ly || 0, lp: lp || 0, h: h || 0 });
        if (pl.buf.length > 30) pl.buf.shift();
        if (pl.st !== st) {
          pl.st = st;
          this.refreshPlayers();
        }
      }
      m.m.forEach(([x, z, ry, s, spd], i) => {
        const mo = this.monsters[i];
        if (!mo) return;
        mo.buf.push({ t: now, x, y: 0, z, ry, s, spd });
        if (mo.buf.length > 30) mo.buf.shift();
      });
      this.crack.fill(0);
      for (const [i, v] of m.c) this.crack[i] = v;
    } else if (m.t === 'ev') this.onEvent(m);
  }

  dist(x, z) {
    const f = this.focus();
    return Math.hypot(x - f.x, z - f.z);
  }

  pan(x, z) {
    const f = this.focus();
    const ang = Math.atan2(x - f.x, z - f.z);
    const camYaw = Math.atan2(-Math.sin(this.me.yaw), -Math.cos(this.me.yaw));
    return clamp(Math.sin(ang - camYaw), -0.9, 0.9);
  }

  onEvent(e) {
    const me = this.me;
    switch (e.e) {
      case 'noise': {
        const d = this.dist(e.x, e.z);
        const vol = clamp(1.1 - d / 45, 0.05, 1);
        if (WATER_NOISES.includes(e.k)) {
          const big = e.k === 'splash' || e.k === 'collapse' || e.k === 'stone';
          this.ripple(e.x, e.z, big ? 2.2 : 1.2, big ? 1.6 : 1.0);
          if (big) this.splashParticles(e.x, e.z, e.k === 'collapse' ? 60 : 30, e.k === 'collapse' ? 5 : 3.5);
          if (e.id !== this.myId) {
            if (e.k === 'collapse') this.sfx.thud(vol, this.pan(e.x, e.z));
            if (big || e.k === 'hop') this.sfx.splash(vol, this.pan(e.x, e.z), big);
            else this.sfx.wade(vol * 0.6, this.pan(e.x, e.z));
          }
        } else if (e.k === 'stoneDry') {
          this.sfx.step(vol * 0.5);
        }
        break;
      }
      case 'alert': {
        const d = this.dist(e.x, e.z);
        this.sfx.screech(clamp(1.25 - d / 45, 0.15, 1.2), this.pan(e.x, e.z));
        if (d < 26) this.shake = Math.max(this.shake, 0.35);
        if (this.time - this.alertToastAt > 3) {
          this.alertToastAt = this.time;
          this.hud.toast("👂 Ular eshitdi...", 'danger');
        }
        this.haptic('medium');
        break;
      }
      case 'caught': {
        const pl = this.players.get(e.id);
        if (e.id === this.myId) {
          me.alive = false;
          me.dead = { t: 0, m: e.m };
          me.climb = null;
          // QO'RQITISH: kamera monstr yuziga otiladi, ekran qizil-qora chaqnaydi
          this.sfx.scareHit ? this.sfx.scareHit(1) : this.sfx.caught();
          this.haptic('error');
          setTimeout(() => this.running && this.haptic('heavy'), 120);
          setTimeout(() => this.running && this.haptic('heavy'), 260);
          this.hud.scare ? this.hud.scare() : this.hud.flash('red');
          this.hideCodeUi();
          const friends = [...this.players.values()].some((p) => p.id !== this.myId && p.st === 0);
          const monName = this.mode === 'hunt' ? this.players.get(this.monId)?.name : null;
          const sub = this.hard ? "Jimjitlikda ikkinchi imkoniyat yo'q..." : friends ? "Siz qafasdasiz. Do'stlaringiz qafasga yetib kelsa — qutqaradi!" : monName ? `${monName} sizni topdi...` : "Ular ko'r edi... lekin siz shovqin qildingiz";
          setTimeout(() => this.running && me.dead && this.hud.banner('USHLANDINGIZ', sub, 'dead'), 850);
          this.hud.setClimb(false);
          this.shake = 1.3;
        } else if (pl) {
          pl.st = 1;
          this.sfx.screech(clamp(1 - this.dist(pl.x, pl.z) / 50, 0.15, 0.8), this.pan(pl.x, pl.z));
          if (this.isMon) {
            this.hud.toast(`😈 ${pl.name}ni ushladingiz!`, 'good');
            this.sfx.caught();
            this.haptic('success');
            this.shake = 0.6;
          } else {
            this.hud.toast(me.alive ? `💀 ${pl.name} ushlandi! Rangli nurga borib qutqaring 🔓` : `💀 ${pl.name} ushlandi!`, 'danger');
            this.haptic('warning');
          }
          if (this.spectate === e.id) this.spectate = null;
        }
        if (e.cx !== undefined) this.addCage(e.id, e.cx, e.cz);
        this.refreshPlayers();
        break;
      }
      case 'escaped': {
        const pl = this.players.get(e.id);
        if (e.id === this.myId) {
          me.alive = false;
          me.escaped = true;
          this.sfx.chime();
          this.haptic('success');
          this.hud.flash('white');
          this.hud.banner('QOCHIB QUTULDINGIZ!', "Endi do'stlaringizni kuzating", 'win');
          setTimeout(() => this.hud.banner(null), 3000);
          if (!this.tut) {
            this.ach('first');
            if (!this.splashed) this.ach('dry');
          }
        } else if (pl) {
          pl.st = 2;
          this.hud.toast(`🚪 ${pl.name} qochib qutuldi!`, 'good');
          if (this.spectate === e.id) this.spectate = null;
        }
        this.refreshPlayers();
        break;
      }
      case 'key': {
        this.keyTaken[e.k] = true;
        this.keysTaken = e.n;
        const obj = this.keyObjs[e.k];
        if (obj) {
          this.sparkle(obj.position.x, obj.position.y, obj.position.z);
          obj.visible = false;
        }
        this.sfx.chime();
        this.haptic('success');
        this.hud.setKeys(e.n, this.world.keys.length);
        const who = this.players.get(e.id)?.name || '?';
        const nk = this.world.keys.length;
        this.hud.toast(e.id === this.myId ? `🔑 Kalit topdingiz (${e.n}/${nk})` : `🔑 ${who} kalit topdi (${e.n}/${nk})`, 'good');
        break;
      }
      case 'door':
        this.doorOpen = true;
        this.doorLamp.material.color.set(0x2aff6a);
        this.sfx.door();
        this.shake = Math.max(this.shake, 0.6);
        this.haptic('heavy');
        if (this.level >= C.LEVELS) {
          this.lightPath();
          this.hud.banner('NUR OCHILDI', "Yo'l yorishdi... Oxirgi marta yuguring!", 'win');
        } else this.hud.banner('ESHIK OCHILDI', "Chiqishga yuguring! Ular ham eshitdi...", 'win');
        setTimeout(() => this.hud.banner(null), 2800);
        break;
      case 'pile': {
        this.pileTaken[e.i] = true;
        if (this.pileObjs[e.i]) this.pileObjs[e.i].visible = false;
        if (e.id === this.myId) {
          me.stones += 2;
          this.hud.setStones(me.stones);
          this.hud.toast('🪨 +2 tosh', 'good');
          this.sfx.click();
        }
        break;
      }
      case 'throw':
        if (e.id !== this.myId) this.spawnStone(e.o, e.v);
        break;
      case 'collapse':
        this.collapsed[e.i] = 1;
        this.sfx.thud(clamp(1 - this.dist(this.world.platforms[e.i].x, this.world.platforms[e.i].z) / 40, 0.1, 1));
        break;
      case 'restore':
        this.collapsed[e.i] = 0;
        break;
      case 'sig': {
        const S = SIGNALS[e.k];
        if (!S) break;
        this.addMarker(e.x, e.z, e.k, e.color || '#ffffff');
        const who = e.id === this.myId ? 'Siz' : e.name;
        this.hud.toast(`${S.e} ${who}: ${S.t}`, e.k === 1 ? 'danger' : '');
        this.sfx.ping(e.k === 1);
        if (e.id !== this.myId) this.haptic('light');
        break;
      }
      case 'away':
        if (e.id !== this.myId) this.hud.toast(`📡 ${e.name}: aloqa uzildi...`, '');
        break;
      case 'back':
        if (e.id !== this.myId) this.hud.toast(`✅ ${e.name} qaytdi`, 'good');
        break;
      case 'bat': {
        this.batTaken[e.i] = true;
        const obj = this.batObjs[e.i];
        if (obj) {
          this.sparkle(obj.position.x, 0.5, obj.position.z);
          obj.visible = false;
        }
        if (e.id === this.myId) this.addBattery(45);
        break;
      }
      case 'silver': {
        this.silverOwner = e.id;
        this.silverObj.visible = false;
        this.sparkle(this.silverObj.position.x, 1, this.silverObj.position.z);
        this.sfx.chime();
        if (e.id === this.myId) {
          this.haptic('success');
          this.hud.setSilver?.(true);
          this.hud.banner('🗝 KUMUSH KALIT', "Chap devordagi panjarali yashirin xonani toping", 'win');
          setTimeout(() => this.hud.banner(null), 2600);
        } else this.hud.toast(`🗝 ${e.name} kumush kalit topdi!`, 'good');
        break;
      }
      case 'silverdrop':
        this.silverOwner = null;
        this.hud.setSilver?.(false);
        if (!this.secretOpen) {
          this.silverObj.visible = true;
          this.hud.toast("🗝 Kumush kalit joyiga qaytdi", '');
        }
        break;
      case 'secret': {
        this.openSecret(false);
        this.sfx.door();
        this.shake = Math.max(this.shake, 0.4);
        this.haptic('heavy');
        const who = e.id === this.myId ? 'Siz' : e.name;
        this.hud.toast(`🔓 ${who} yashirin xonani ochdi!`, 'good');
        if (e.id === this.myId) this.ach('secret');
        if (e.id === this.myId) {
          this.hud.banner('YASHIRIN XONA', "Ichkariga chiqing: batareya, tosh va tumor 🧿", 'win');
          setTimeout(() => this.hud.banner(null), 2600);
        }
        break;
      }
      case 'xpick': {
        this.xTaken[e.i] = true;
        const it = this.world.secret.items[e.i];
        const obj = this.xObjs[e.i];
        if (obj) {
          this.sparkle(obj.position.x, 0.6, obj.position.z);
          obj.visible = false;
        }
        if (e.id === this.myId && it) {
          if (it.t === 'bat') this.addBattery(60);
          else if (it.t === 'stone') {
            me.stones += 3;
            this.hud.setStones(me.stones);
            this.hud.toast('🪨 +3 tosh', 'good');
            this.sfx.click();
          } else if (it.t === 'amulet') {
            me.amulet = true;
            this.hud.setAmulet?.(true);
            this.sfx.chime();
            this.haptic('success');
            this.hud.toast('🧿 Tumor! Monstr ushlasa — bir marta qutqaradi', 'good');
          }
        } else if (it?.t === 'amulet') this.hud.toast(`🧿 ${e.name} tumorni oldi`, '');
        break;
      }
      case 'saved': {
        if (e.id === this.myId) {
          me.x = e.x; me.z = e.z; me.y = 0;
          me.vx = me.vy = me.vz = 0;
          me.climb = null;
          me.grounded = true;
          if (!e.tut) {
            me.amulet = false;
            this.hud.setAmulet?.(false);
          }
          this.hud.setClimb(false);
          this.hud.flash('white');
          this.sfx.screech(1, 0);
          this.sfx.chime();
          this.haptic('heavy');
          this.shake = 1;
          if (e.tut) this.hud.banner('MONSTR USHLADI!', "O'rganishda qaytadan boshlaysiz. Haqiqiy o'yinda bu oxiri bo'lardi!", 'dead');
          else this.hud.banner('🧿 TUMOR QUTQARDI', "Siz boshlanish joyiga qaytdingiz. Endi tumor yo'q!", 'win');
          setTimeout(() => this.hud.banner(null), 2600);
        } else this.hud.toast(`🧿 ${e.name}ni tumor qutqardi!`, 'good');
        break;
      }
      case 'rescued': {
        this.removeCage(e.id);
        this.sparkle(e.x, 1, e.z);
        this.sfx.chime();
        if (e.id === this.myId) {
          Object.assign(me, { alive: true, escaped: false, dead: null, climb: null, x: e.x, y: 0, z: e.z, vx: 0, vy: 0, vz: 0, grounded: true });
          this.spectate = null;
          this.hud.setSpectate(null, false);
          this.hud.flash('white');
          this.haptic('success');
          this.hud.banner('QUTQARILDINGIZ!', `${e.byName} sizni qafasdan chiqardi. Ehtiyot bo'ling!`, 'win');
          setTimeout(() => this.hud.banner(null), 2400);
        } else {
          const pl = this.players.get(e.id);
          if (pl) {
            pl.st = 0;
            pl.sink = 0;
            pl.buf = [];
            pl.x = e.x; pl.y = 0; pl.z = e.z;
          }
          const by = e.by === this.myId ? 'Siz' : e.byName;
          this.hud.toast(`🎉 ${by} ${e.name}ni qutqardi!`, 'good');
          if (e.by === this.myId) this.haptic('success');
        }
        if (e.by === this.myId) {
          this.rescueProg = 0;
          this.ach('savior');
        }
        this.refreshPlayers();
        break;
      }
      case 'seen': {
        // Ko'ruvchi fonarik nurini ko'rdi
        const mo = this.monsters[e.m];
        if (e.id === this.myId) {
          this.hud.toast("👁 KO'RUVCHI sizni ko'rdi! Fonarikni o'chiring!", 'danger');
          this.sfx.screech(0.8, mo ? this.pan(mo.x, mo.z) : 0);
          this.haptic('error');
          this.shake = Math.max(this.shake, 0.3);
        } else if (me.alive && mo && this.dist(mo.x, mo.z) < 30) this.hud.toast(`👁 Ko'ruvchi ${e.name}ni ko'rdi!`, 'danger');
        break;
      }
      case 'event':
        this.onWorldEvent(e);
        break;
      case 'heard': {
        // faqat monstr-o'yinchiga: tovush to'lqini va shovqin qilgan odam bir lahzaga ko'rinadi
        if (!this.isMon) break;
        const big = e.k === 'splash' || e.k === 'door' || e.k === 'siren' || e.k === 'collapse' || e.k === 'gate';
        this.echo(e.x, e.z, big ? 9 : e.k === 'stone' || e.k === 'stoneDry' ? 5 : 3.5);
        if (big) setTimeout(() => this.running && this.echo(e.x, e.z, 14), 220);
        let pl = e.id && this.players.get(e.id);
        if (!pl) {
          let bd = 3;
          for (const q of this.players.values()) {
            const d = Math.hypot(q.x - e.x, q.z - e.z);
            if (q.st === 0 && d < bd) { bd = d; pl = q; }
          }
        }
        if (pl && pl.st === 0) pl.revealT = big ? 2.2 : 1.4;
        this.sfx.thud(clamp(0.9 - this.dist(e.x, e.z) / 60, 0.15, 0.8), this.pan(e.x, e.z));
        break;
      }
      case 'icebreak': {
        const I = this.world.ice;
        if (!I || this.world.iceBroken.has(e.i)) break;
        this.world.iceBroken.add(e.i);
        this.hideIce(e.i);
        const cx = I.x0 + ((e.i % I.nx) + 0.5) * I.cs, cz = I.z0 + (Math.floor(e.i / I.nx) + 0.5) * I.cs;
        const d = this.dist(cx, cz);
        this.sfx.iceCrack?.(clamp(1.1 - d / 40, 0.1, 1), this.pan(cx, cz));
        this.splashParticles(cx, cz, 34, 3.8);
        this.ripple(cx, cz, 2.2, 1.5);
        if (d < 9) { this.shake = Math.max(this.shake, 0.4); this.haptic('heavy'); }
        if (d < 3 && me.alive) this.hud.toast('🧊 MUZ SINDI!', 'danger');
        break;
      }
      case 'digit': {
        if (!this.codeFound) break;
        this.codeFound[e.i] = true;
        this.hud.setCode?.(this.codeDigits());
        this.sfx.beep?.(true);
        this.hud.toast(e.id === this.myId ? `🔢 Raqam topdingiz: #${e.i + 1} = ${e.d}` : `🔢 ${e.name} raqam topdi: #${e.i + 1} = ${e.d}`, 'good');
        if (e.id === this.myId) { this.haptic('success'); this.pending.delete('dg' + e.i); }
        if (this.codeFound.every(Boolean) && !this.tut) this.ach('code');
        break;
      }
      case 'locked':
        this.keysDone = true;
        this.sfx.buzz?.(0.3);
        this.haptic('warning');
        this.hud.banner('🔒 KODLI QULF', "Eshik kod bilan qulflangan! Devorlardagi 4 ta raqamni fonarik bilan toping", 'dead');
        setTimeout(() => this.running && this.hud.banner(null), 3400);
        break;
      case 'codeok': {
        this.sfx.beep?.(true);
        this.hideCodeUi();
        this.hud.toast(e.id === this.myId ? "✅ Kod to'g'ri!" : `✅ ${e.name} kodni to'g'ri terdi!`, 'good');
        break;
      }
      case 'codebad': {
        this.sfx.beep?.(false);
        this.shake = Math.max(this.shake, 0.25);
        if (e.id === this.myId) { this.hud.keypadBad?.(); this.haptic('error'); }
        this.hud.toast(e.id === this.myId ? "❌ Kod noto'g'ri! Qulf chinqirdi — ular eshitdi..." : `❌ ${e.name}: kod noto'g'ri! Qulf chinqirdi — ular eshitdi...`, 'danger');
        break;
      }
      case 'mimic':
        this.onMimic(e);
        break;
      case 'left': {
        this.removeCage(e.id);
        const pl = this.players.get(e.id);
        if (pl) {
          this.removePlayer(pl);
          this.hud.toast(`${e.name} o'yindan chiqdi`, '');
          if (this.spectate === e.id) this.spectate = null;
          this.refreshPlayers();
        }
        break;
      }
    }
  }

  // Qayta ulangandan keyin serverdagi holatni qo'llash
  applySync(m, placeMe) {
    m.keys.forEach((taken, i) => {
      if (taken && !this.keyTaken[i]) {
        this.keyTaken[i] = true;
        if (this.keyObjs[i]) this.keyObjs[i].visible = false;
      }
    });
    this.keysTaken = m.n;
    this.hud.setKeys(m.n, this.world.keys.length);
    if (m.door && !this.doorOpen) {
      this.doorOpen = true;
      this.doorLamp.material.color.set(0x2aff6a);
    }
    m.piles.forEach((taken, i) => {
      if (taken) {
        this.pileTaken[i] = true;
        if (this.pileObjs[i]) this.pileObjs[i].visible = false;
      }
    });
    this.collapsed.fill(0);
    for (const i of m.collapsed) this.collapsed[i] = 1;
    const ids = new Set(m.players.map((p) => p.id));
    for (const [id, pl] of this.players) {
      if (!ids.has(id)) this.removePlayer(pl);
    }
    (m.bats || []).forEach((taken, i) => {
      if (taken) { this.batTaken[i] = true; if (this.batObjs[i]) this.batObjs[i].visible = false; }
    });
    (m.xs || []).forEach((taken, i) => {
      if (taken) { this.xTaken[i] = true; if (this.xObjs[i]) this.xObjs[i].visible = false; }
    });
    if (m.secret) this.openSecret(true);
    if (Array.isArray(m.ice) && this.world.ice) {
      for (const i of m.ice) if (!this.world.iceBroken.has(i)) { this.world.iceBroken.add(i); this.hideIce(i); }
    }
    if (Array.isArray(m.code) && this.codeFound) {
      m.code.forEach((f, i) => { if (f) this.codeFound[i] = true; });
      this.hud.setCode?.(this.codeDigits());
    }
    if (m.keysDone) this.keysDone = true;
    if ('silver' in m) {
      this.silverOwner = m.silver || null;
      this.silverObj.visible = !this.silverOwner && !this.secretOpen;
      this.hud.setSilver?.(this.silverOwner === this.myId);
    }
    if (typeof m.amulet === 'boolean') {
      this.me.amulet = m.amulet;
      this.hud.setAmulet?.(m.amulet);
    }
    for (const p of m.players) {
      const pl = this.players.get(p.id);
      if (pl && p.id !== this.myId) pl.st = p.st;
      if (p.st === 1 && p.cx !== undefined) this.addCage(p.id, p.cx, p.cz);
      else this.removeCage(p.id);
    }
    const mine = m.players.find((p) => p.id === this.myId);
    if (mine) {
      const me = this.me;
      if (placeMe) {
        me.x = mine.x; me.y = mine.y; me.z = mine.z;
        me.vx = me.vy = me.vz = 0;
      }
      if (mine.st !== 0 && me.alive) {
        me.alive = false;
        me.climb = null;
        me.escaped = mine.st === 2;
        this.hud.setClimb(false);
        this.hud.banner(mine.st === 1 ? 'USHLANDINGIZ' : 'QOCHIB QUTULDINGIZ', mine.st === 1 ? "Siz yo'qligingizda monstr topib oldi" : '', mine.st === 1 ? 'dead' : 'win');
        setTimeout(() => this.hud.banner(null), 2600);
      }
    }
    this.refreshPlayers();
  }

  // Jamoa signali: kamera qaragan nuqtani belgilaydi
  sendSignal(k) {
    if (this.time - this.sigAt < 0.9) return;
    this.sigAt = this.time;
    const cam = this.camera, d = new THREE.Vector3();
    cam.getWorldDirection(d);
    let x, z;
    if (d.y < -0.03) {
      const t = (0 - cam.position.y) / d.y;
      if (t > 0 && t < 45) { x = cam.position.x + d.x * t; z = cam.position.z + d.z * t; }
    }
    if (x === undefined) { x = cam.position.x + d.x * 12; z = cam.position.z + d.z * 12; }
    x = clamp(x, -this.world.hx, this.world.hx);
    z = clamp(z, C.Z_END, C.Z_START);
    this.conn.send({ t: 'sig', k, x: r2(x), z: r2(z) });
  }

  addMarker(x, z, k, color) {
    if (!this.sigTex[k]) {
      this.sigTex[k] = textTexture(SIGNALS[k].e, { font: '92px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", system-ui, sans-serif', w: 128, h: 128, stroke: null });
    }
    this.beamGeo ||= new THREE.CylinderGeometry(0.06, 0.06, 7, 6, 1, true);
    if (!this.ringGeo) {
      this.ringGeo = new THREE.RingGeometry(0.55, 0.75, 32);
      this.ringGeo.rotateX(-Math.PI / 2);
    }
    const g = new THREE.Group();
    const beam = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.position.y = 2.5;
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
    ring.position.y = (groundAt(this.world, x, z, this.collapsed) === 0 ? 0 : C.WATER_Y) + 0.04;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sigTex[k], transparent: true, depthTest: false, depthWrite: false, fog: false }));
    sp.scale.set(1.3, 1.3, 1);
    sp.position.y = 4.4;
    sp.renderOrder = 11;
    g.add(beam, ring, sp);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.markers.push({ g, t: 0, beam, ring, sp });
    while (this.markers.length > 8) this.removeMarker(this.markers.shift());
  }

  removeMarker(mk) {
    this.scene.remove(mk.g);
    for (const o of [mk.beam, mk.ring, mk.sp]) o.material.dispose();
  }

  // 10-bosqich: eshik ochilganda yo'l nurga to'ladi
  lightPath() {
    if (this.lightG) return;
    const g = (this.lightG = new THREE.Group());
    const glow = new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.55, fog: false, depthWrite: false, blending: THREE.AdditiveBlending });
    // kafolatlangan yo'l platformalari oltin nur bilan yonadi
    for (const p of this.world.platforms) {
      if (!p.path) continue;
      const gg = new THREE.PlaneGeometry(p.w * 0.86, p.d * 0.86);
      gg.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(gg, glow);
      m.position.set(p.x, 0.02, p.z);
      g.add(m);
    }
    // chiqish polida eshikkacha nurli iz
    const tile = new THREE.PlaneGeometry(0.9, 0.7);
    tile.rotateX(-Math.PI / 2);
    for (let z = C.EXIT_EDGE - 0.8; z > C.Z_END + 0.6; z -= 1.1) {
      const m = new THREE.Mesh(tile, glow);
      m.position.set(0, 0.015, z);
      g.add(m);
    }
    // eshikdan chiqayotgan nur
    const rays = new THREE.MeshBasicMaterial({ color: 0xfff1c0, transparent: true, opacity: 0.14, fog: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(4.5, 16, 24, 1, true), rays);
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(0, 1.8, C.Z_END + 8);
    g.add(cone);
    this.scene.add(g);
    this.lightMats = [glow, rays];
  }

  addCage(id, x, z) {
    this.removeCage(id);
    const pl = this.players.get(id);
    const g = makeCage(pl?.color || '#ffffff', id === this.myId ? null : pl?.name);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.cages.set(id, { g, x, z });
  }

  removeCage(id) {
    const c = this.cages.get(id);
    if (!c) return;
    this.scene.remove(c.g);
    c.g.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    this.cages.delete(id);
  }

  // Qafaslar animatsiyasi va mening qutqarish jarayonim
  updateCages(dt) {
    const me = this.me, t = this.time;
    let near = null;
    for (const [id, c] of this.cages) {
      const u = c.g.userData;
      u.ghost.position.y = Math.sin(t * 2 + c.x) * 0.06;
      u.ghost.rotation.y = t * 0.6;
      u.beamMat.opacity = 0.22 + Math.sin(t * 3 + c.z) * 0.08;
      u.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.04);
      if (me.alive && id !== this.myId && me.y > -0.2 && Math.hypot(me.x - c.x, me.z - c.z) < 1.7) near = id;
    }
    if (near) {
      this.rescueProg = Math.min(1, this.rescueProg + dt / (this.cls === 'medic' ? 0.5 : 1.2));
      this.hud.setRescue?.(this.rescueProg, this.players.get(near)?.name || '');
    } else {
      this.rescueProg = 0;
      this.hud.setRescue?.(-1);
    }
  }

  // Tasodifiy hodisalar
  onWorldEvent(e) {
    const T = this.time;
    switch (e.k) {
      case 'blackout':
        this.blackoutUntil = T + e.d;
        this.sfx.buzz();
        this.hud.toast("⚡ TOK O'CHDI! Fonariklar zo'rg'a yonadi...", 'danger');
        this.haptic('warning');
        break;
      case 'flood':
        this.floodUntil = T + e.d;
        this.sfx.rush();
        this.hud.toast("🌊 SUV KO'TARILDI! Har bir chayqalish uzoqqa eshitiladi", 'danger');
        break;
      case 'siren': {
        const b = makePillar(0xff2a1a, 0.45, 0.3);
        b.position.set(e.x, 0, e.z);
        this.scene.add(b);
        this.sirenBeam && this.scene.remove(this.sirenBeam);
        this.sirenBeam = b;
        this.sirenUntil = T + (e.d || 6);
        this.sfx.siren(clamp(1 - this.dist(e.x, e.z) / 90, 0.3, 0.9), this.pan(e.x, e.z));
        this.hud.toast(this.isMon ? '📢 Sirena! Qizil nurga yuguring' : "📢 SIRENA! Monstrlar ovozga yugurdi — fursatdan foydalaning!", 'danger');
        break;
      }
      case 'quake':
        this.shake = Math.max(this.shake, e.d || 3);
        this.sfx.rumble(e.d || 3);
        this.haptic('heavy');
        this.hud.toast("🌋 ZILZILA! Yoriq platformalardan tushing!", 'danger');
        break;
    }
  }

  addBattery(n) {
    const me = this.me;
    me.bat = Math.min(100, me.bat + n);
    this.hud.toast(`🔋 +${n}% quvvat`, 'good');
    this.sfx.click();
    this.haptic('light');
  }

  // Yashirin xona panjarasi ochiladi (instant — qayta ulanganda)
  openSecret(instant) {
    if (this.secretOpen) return;
    this.secretOpen = true;
    this.world.secretOpen = true;
    this.silverOwner = null;
    this.silverObj.visible = false;
    this.hud.setSilver?.(false);
    this.gateT = instant ? 1 : 0.0001;
    if (instant) this.gate.position.y = C.POOL_Y - 4.7;
  }

  // Platforma chetigacha masofa (server bilan bir xil hisob)
  edgeDist(x, z) {
    const W = this.world;
    const i = platformAt(W, x, z, this.collapsed, 0.15);
    if (i >= 0) {
      const p = W.platforms[i];
      return Math.min(p.w / 2 - Math.abs(x - p.x), p.d / 2 - Math.abs(z - p.z));
    }
    if (z >= C.START_EDGE) return z - C.START_EDGE;
    if (z <= C.EXIT_EDGE) return C.EXIT_EDGE - z;
    if (W.secretOpen && x < -W.hx + 0.2) return -W.hx - x;
    return 9;
  }

  // Ratsiya orqali kelgan ovoz
  onVoice(m) {
    if (m.id === this.myId) return;
    this.voice?.play(m.data, 1, 0, m.r || 8000);
    this.hud.toast(`🎙 ${m.name} gapiryapti...`, '');
  }

  // TAQLIDCHI: do'stingiz ovozini qorong'idan qo'yadi (ratsiya chirsillashisiz, bir tomondan keladi!)
  onMimic(e) {
    const mo = this.monsters[e.m];
    if (!mo || this.isMon) return;
    const d = this.dist(mo.x, mo.z), pan = this.pan(mo.x, mo.z);
    const vol = clamp(1.2 - d / 40, 0.15, 1);
    if (e.data) {
      if (this.voice?.hear === false) return;
      this.voice?.play(e.data, vol, pan, e.r || 22050, { pitch: 0.93, noRadio: true });
      this.hud.toast(`🎙 ${e.name} gapiryapti...`, '');
      return;
    }
    switch (e.k) {
      case 'chime':
        this.sfx.chime();
        break;
      case 'splash':
        this.sfx.splash(vol, pan, true);
        this.ripple(mo.x, mo.z, 2, 1.4);
        break;
      case 'steps':
        for (let i = 0; i < 5; i++) setTimeout(() => this.running && this.sfx.step(0.06 + vol * 0.16), i * 330);
        break;
      default:
        // soxta ratsiya: chirsillash, keyin shivirlash
        this.sfx.radio(0.18);
        setTimeout(() => this.running && this.sfx.whisper?.(0.2 + vol * 0.25, pan), 180);
        setTimeout(() => this.running && this.sfx.radio(0.14), 1300);
        this.hud.toast(`🎙 ${e.name} gapiryapti...`, '');
    }
  }

  codeDigits() {
    return this.codeFound ? this.codeFound.map((f, i) => (f ? this.world.code.digits[i] : null)) : null;
  }

  hideCodeUi() {
    if (this.keypadOn) {
      this.keypadOn = false;
      this.hud.setKeypad?.(false);
    }
  }

  // Kod: fonarik nuri devordagi raqamga tushsa topiladi; eshik oldida klaviatura chiqadi
  updateCode(dt) {
    if (!this.codeLock) return;
    const me = this.me;
    if (me.alive && me.light && me.bat > 0) {
      const cam = this.camera;
      const dir = new THREE.Vector3();
      cam.getWorldDirection(dir);
      this.world.code.spots.forEach((sp, i) => {
        if (this.codeFound[i]) return;
        const dx = sp.x - cam.position.x, dy = 1.9 - cam.position.y, dz = sp.z - cam.position.z;
        const l = Math.hypot(dx, dy, dz);
        if (l > 11 || l < 0.5) return;
        // nur ichida (~22°) bo'lsa
        if ((dx * dir.x + dy * dir.y + dz * dir.z) / l < 0.92) return;
        if ((this.pending.get('dg' + i) || -9) > this.time - 1.2) return;
        this.pending.set('dg' + i, this.time);
        this.conn.send({ t: 'digit', i });
      });
    }
    const near = me.alive && this.keysDone && !this.doorOpen && me.z <= C.EXIT_EDGE + 1 && me.x <= this.world.hx;
    if (near !== !!this.keypadOn) {
      this.keypadOn = near;
      this.hud.setKeypad?.(near, this.codeDigits());
      if (near) this.haptic('light');
    }
  }

  // ================= QO'RQUV =================
  // Shivirlashlar, chiroq miltillaganda ko'rinadigan sharpa, uzoqdan qarab turgan "kuzatuvchi"
  updateFear(dt) {
    const me = this.me;
    if (this.isMon || this.tut || !me.alive) {
      if (this.phantom) this.phantom.visible = false;
      return;
    }
    if (this.level >= 2) {
      this.whisperT -= dt;
      if (this.whisperT <= 0) {
        this.whisperT = 40 + Math.random() * 40;
        this.sfx.whisper?.(0.16 + Math.random() * 0.14, (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.35));
      }
    }
    const ph = this.phantomState;
    if (ph) {
      ph.t += dt;
      const u = this.phantom.userData;
      poseMonster(this.phantom, this.time, 0, 0, ph.pose);
      if (u.eyeMat) {
        u.eyeMat.opacity = 1;
        u.eyeGlowMat.opacity = 1;
      }
      let end = ph.t > ph.life;
      if (ph.kind === 'ghost') {
        // faqat chiroq yonganda ko'rinadi
        this.phantom.visible = this.flickerT > 0 && this.hemi.intensity > this.hemiBase * 1.5;
        if (!(this.flickerT > 0)) end = true;
      } else {
        const d = Math.hypot(ph.x - me.x, ph.z - me.z);
        this.phantom.visible = true;
        if (d < 10) end = true;
      }
      if (end) {
        this.phantom.visible = false;
        if (ph.kind === 'watcher') {
          this.sfx.whisper?.(0.35, this.pan(ph.x, ph.z));
          this.sfx.boneCrack?.(0.25, this.pan(ph.x, ph.z));
        }
        this.phantomState = null;
      }
      return;
    }
    if (this.level < 3 || !me.light || me.bat <= 0) return;
    this.watchT -= dt;
    if (this.watchT <= 0) {
      this.watchT = 35 + Math.random() * 35;
      const far = Math.min(22, (this.scene.fog?.far || 26) - 3);
      if (this.spawnPhantom('watcher', far, 1, 3.5 + Math.random() * 1.5)) this.sfx.boneCrack?.(0.12, 0);
    }
  }

  spawnPhantom(kind, dist, pose, life) {
    const me = this.me, W = this.world;
    const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
    const x = clamp(me.x + fx * dist, -W.hx + 1.5, W.hx - 1.5), z = clamp(me.z + fz * dist, C.EXIT_EDGE + 1, C.START_EDGE - 1);
    if (Math.hypot(x - me.x, z - me.z) < dist * 0.6) return false;
    if (!this.phantom) {
      this.phantom = makeMonster('blind');
      this.scene.add(this.phantom);
    }
    this.phantom.position.set(x, groundAt(W, x, z, this.collapsed), z);
    this.phantom.rotation.y = Math.atan2(me.x - x, me.z - z);
    this.phantom.visible = kind !== 'ghost';
    this.phantomState = { kind, t: 0, life, pose, x, z };
    return true;
  }

  // ================= FONARIK =================
  updateFlash(dt) {
    const me = this.me, f = this.flash, cam = this.camera, inp = this.input;
    if (this.isMon) {
      // monstr ko'r — fonarik yo'q
      inp.consume('light');
      f.intensity = 0;
      this.myBeam.visible = false;
      return;
    }
    if (inp.consume('light') && me.alive) {
      if (me.bat <= 0) this.hud.toast("🔋 Batareya tugagan — platformalarda batareya qidiring", '');
      else {
        me.light = !me.light;
        this.tutData.light++;
        this.sfx.flashClick?.();
        this.makeNoise('click');
      }
    }
    const d = new THREE.Vector3();
    cam.getWorldDirection(d);
    const elec = this.cls === 'elec';
    const black = this.blackoutFactor();
    if (!me.alive) {
      // tomoshabin: kamera bilan birga doim yonadi (qo'rqitishda — miltillab, yuzni xira yoritadi)
      f.intensity = me.dead && me.dead.t < 0.95 ? (Math.random() < 0.3 ? 0.3 : 2.4) : FLASH_I * 0.9 * Math.max(0.35, black);
      f.position.copy(cam.position);
      f.target.position.copy(cam.position).addScaledVector(d, 10);
      this.myBeam.visible = false;
      this.hud.setBattery?.(me.bat, true);
      return;
    }
    let on = me.light && me.bat > 0;
    if (on) {
      me.bat = Math.max(0, me.bat - dt * (0.55 + this.level * 0.03) * (elec ? 0.5 : 1) * (this.hard ? 1.4 : 1));
      if (me.bat <= 0) {
        me.light = on = false;
        this.sfx.flashClick?.();
        this.hud.toast("🔦 Fonarik o'chdi! Batareya kerak", 'danger');
        this.haptic('warning');
      }
    }
    // batareya kam bo'lsa nur xira va miltillaydi
    let k = 0.5 + 0.5 * Math.min(1, me.bat / 30);
    if (on && me.bat < 20) {
      if (this.flashFlick <= 0 && Math.random() < dt * (me.bat < 8 ? 3 : 1.2)) this.flashFlick = 0.05 + Math.random() * 0.18;
      if (this.flashFlick > 0) {
        this.flashFlick -= dt;
        k *= 0.12;
      }
    }
    f.intensity = on ? FLASH_I * k * (elec ? 1.25 : 1) * black * (this.hard ? 0.62 : 1) : 0;
    f.distance = elec ? 40 : 32;
    const right = new THREE.Vector3(Math.cos(me.yaw), 0, -Math.sin(me.yaw));
    const fp = this.camMode === 'fp' || me.hidden;
    f.position.set(me.x, me.y + 1.45, me.z).addScaledVector(right, fp ? 0.22 : 0.3);
    f.target.position.copy(f.position).addScaledVector(d, 10);
    const b = this.myBeam;
    b.visible = on && !fp;
    if (b.visible) {
      b.position.copy(f.position);
      b.rotation.set(-me.pitch, me.yaw + Math.PI, 0, 'YXZ');
      b.material.opacity = 0.035 * k * black;
    }
    this.hud.setBattery?.(me.bat, on);
  }

  // Tok o'chganda fonariklar zo'rg'a yonadi va chirsillaydi
  blackoutFactor() {
    if (this.time >= this.blackoutUntil) return 1;
    const left = this.blackoutUntil - this.time;
    if (left < 1.2) return 0.12 + (1 - left / 1.2) * 0.88;
    return Math.random() < 0.06 ? 0.5 : 0.1;
  }

  // ================= RATSIYA =================
  updateTalk() {
    const v = this.voice, inp = this.input;
    if (!v || !this.conn.online || this.isMon) return;
    if (!inp.talk) {
      this.talkLock = false;
      this.talkFail = false;
    }
    if (!v.enabled) {
      if (inp.talk && !this.talkLock) {
        this.talkLock = true;
        this.hud.toast("🎙 Mikrofon sozlamalarda o'chirilgan", '');
      }
      return;
    }
    if (inp.talk && !this.talkLock && !this.talkFail && !v.recording && !v.busy && !this.talkSending) {
      v.start().catch(() => {
        this.talkFail = true;
        this.hud.toast("🎙 Mikrofonga ruxsat berilmadi", 'danger');
      });
    }
    if (!v.recording) return;
    const el = v.elapsed();
    this.hud.setTalk?.(true, Math.max(0, TALK_MAX - el));
    if (!inp.talk || el >= TALK_MAX) {
      if (el >= TALK_MAX) this.talkLock = true;
      this.hud.setTalk?.(false);
      this.talkSending = true;
      v.stop()
        .then((data) => {
          this.talkSending = false;
          if (!this.running) return;
          if (data) {
            this.conn.send({ t: 'voice', data, r: 22050 });
            if (this.me.alive && !this.me.hidden) this.me.noise = Math.max(this.me.noise, 0.4);
          } else this.hud.toast('🎙 Juda qisqa — tugmani bosib turib gapiring', '');
        })
        .catch(() => { this.talkSending = false; });
    }
  }

  makeNoise(k) {
    const me = this.me;
    this.conn.send({ t: 'n', k, x: r2(me.x), z: r2(me.z) });
    me.noise = Math.max(me.noise, NOISE_LEVEL[k] || 0.2);
  }

  onSplash() {
    const me = this.me;
    this.splashed = true;
    this.makeNoise('splash');
    this.sfx.splash(1, 0, true);
    this.ripple(me.x, me.z, 2.4, 1.6);
    this.splashParticles(me.x, me.z, 40, 4);
    this.haptic('heavy');
    this.shake = Math.max(this.shake, 0.25);
    this.hud.toast('💦 SHOVQIN! Tezda chiqib ol!', 'danger');
  }

  findClimb() {
    const me = this.me;
    let best = null, bd = C.PLAYER_R + 0.6;
    const consider = (cx, cz, nx, nz, ty = 0) => {
      const d = Math.hypot(me.x - cx, me.z - cz);
      if (d < bd) { bd = d; best = { x: cx + nx * 0.5, z: cz + nz * 0.5, ty }; }
    };
    // muz teshigi: yonidagi butun muz plitasiga chiqish
    const I = this.world.ice;
    const hi = I ? iceIndex(this.world, me.x, me.z) : -1;
    if (hi >= 0 && this.world.iceBroken.has(hi)) {
      const ix = hi % I.nx, iz = Math.floor(hi / I.nx);
      const x0 = I.x0 + ix * I.cs, z0 = I.z0 + iz * I.cs;
      for (const [ddx, ddz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const jx = ix + ddx, jz = iz + ddz;
        if (jx < 0 || jz < 0 || jx >= I.nx || jz >= I.nz || this.world.iceBroken.has(jz * I.nx + jx)) continue;
        const ex = ddx ? x0 + (ddx > 0 ? I.cs : 0) : clamp(me.x, x0 + 0.3, x0 + I.cs - 0.3);
        const ez = ddz ? z0 + (ddz > 0 ? I.cs : 0) : clamp(me.z, z0 + 0.3, z0 + I.cs - 0.3);
        if (ex > this.world.hx - 0.3) continue;
        consider(ex, ez, ddx, ddz, ICE_Y);
      }
    }
    this.world.platforms.forEach((p, i) => {
      if (this.collapsed[i]) return;
      const cx = clamp(me.x, p.x - p.w / 2, p.x + p.w / 2), cz = clamp(me.z, p.z - p.d / 2, p.z + p.d / 2);
      let nx = cx - me.x, nz = cz - me.z;
      const l = Math.hypot(nx, nz) || 1;
      consider(cx, cz, nx / l, nz / l);
    });
    if (me.x <= this.world.hx) {
      consider(me.x, C.START_EDGE, 0, 1);
      consider(me.x, C.EXIT_EDGE, 0, -1);
    }
    // ochiq yashirin xonaning poli
    const sz = this.world.secret.z;
    if (this.secretOpen) consider(-this.world.hx, clamp(me.z, sz - 2.0, sz + 2.0), -1, 0);
    return best;
  }

  stepMe(dt) {
    const me = this.me, W = this.world, inp = this.input;
    const look = inp.consumeLook();
    me.yaw -= look.dx;
    me.pitch = clamp(me.pitch - look.dy, -1.25, 0.95);
    this.tutData.yaw += Math.abs(look.dx);
    if (inp.consume('throw')) this.throwStone();
    inp.consume('next');
    if (me.climb) {
      inp.consume('jump');
      return this.stepClimb(dt);
    }

    const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw);
    let mx = inp.move.x, my = inp.move.y;
    let mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; mag = 1; }
    let dx = fx * my + rx * mx, dz = fz * my + rz * mx;
    const dl = Math.hypot(dx, dz);
    if (dl > 0.001) { dx /= dl; dz /= dl; }
    const inWater = me.y < C.WATER_Y + 0.05;
    const g0 = groundAt(W, me.x, me.z, this.collapsed);
    const onGround = me.y <= g0 + 0.02 && me.vy <= 0.01;
    let speed = 0;
    if (mag > 0.05) {
      if (inWater) speed = C.WADE * Math.min(1, mag / 0.62);
      else if (inp.walk || mag < 0.62) speed = C.WALK * Math.min(1, mag / 0.62);
      else speed = C.RUN;
    }
    const onIce = !!W.ice && onGround && g0 === ICE_Y;
    // muz sirpanchiq: tezlik sekin o'zgaradi
    const k = Math.min(1, (onGround ? (inWater ? 10 : onIce ? 2.4 : 26) : 3.5) * dt);
    me.vx += (dx * speed - me.vx) * k;
    me.vz += (dz * speed - me.vz) * k;

    if (inp.consume('jump')) me.jumpBuf = 0.15;
    else me.jumpBuf -= dt;
    me.coyote = onGround ? 0.1 : me.coyote - dt;
    const ct = inWater && onGround ? this.findClimb() : null;
    this.hud.setClimb(!!ct);
    if (me.jumpBuf > 0) {
      if (inWater && onGround) {
        me.jumpBuf = 0;
        if (ct) return this.startClimb(ct);
        me.vy = 3.4;
        this.makeNoise('hop');
        this.sfx.wade(0.6);
        this.ripple(me.x, me.z, 1.3, 1);
      } else if (!inWater && me.coyote > 0) {
        me.jumpBuf = 0;
        me.coyote = 0;
        me.vy = C.JUMP_V;
        this.sfx.jump();
      }
    }
    me.vy -= C.GRAVITY * dt;

    const ex = me.x + me.vx * dt, ez = me.z + me.vz * dt;
    // muz ustida platforma/pol chetiga o'zi chiqib oladi (0.3 m)
    let [nx, nz] = collideXZ(W, ex, ez, C.PLAYER_R, this.collapsed, me.y < (W.ice ? ICE_Y - 0.1 : -0.05), me.y >= -0.05);
    if (W.ice && me.y < ICE_Y - 0.1) {
      // teshikdagi odam muz ostiga suzib kira olmaydi
      const hi = iceIndex(W, me.x, me.z);
      if (hi >= 0 && W.iceBroken.has(hi)) {
        if (iceIntact(W, nx, me.z)) { nx = me.x; me.vx = 0; }
        if (iceIntact(W, nx, nz)) { nz = me.z; me.vz = 0; }
      }
    }
    if (Math.abs(nx - ex) > 1e-4) me.vx *= 0.2;
    if (Math.abs(nz - ez) > 1e-4) me.vz *= 0.2;
    me.x = nx;
    me.z = nz;

    const prevY = me.y;
    const wasGrounded = me.grounded;
    me.y += me.vy * dt;
    const g = groundAt(W, me.x, me.z, this.collapsed);
    if (me.y <= g) {
      if (!wasGrounded && g === 0) {
        if (me.vy < -7 && !isDryFloor(me.x, me.z)) { this.makeNoise('land'); this.sfx.land(0.45); }
        else this.sfx.step(0.15);
      } else if (!wasGrounded && g === ICE_Y && W.ice) {
        // muzga sakrab tushish — chirsillaydi
        this.sfx.iceStep?.(me.vy < -5 ? 0.5 : 0.25);
        if (me.vy < -4) { this.makeNoise('iceRun'); this.shake = Math.max(this.shake, 0.12); }
      }
      me.y = g;
      me.vy = 0;
      me.grounded = true;
    } else me.grounded = false;
    if (prevY > C.WATER_Y && me.y <= C.WATER_Y) this.onSplash();

    const hs = Math.hypot(me.vx, me.vz);
    me.hs = hs;
    const nowWater = me.y < C.WATER_Y + 0.05;
    if (nowWater && me.grounded && hs > 0.5) {
      me.wadeT -= dt;
      if (me.wadeT <= 0) {
        me.wadeT = 0.45;
        this.makeNoise('wade');
        this.sfx.wade(0.45);
        this.ripple(me.x, me.z, 1.2, 1.0);
      }
    } else me.wadeT = Math.min(me.wadeT, 0.15);
    me.runT -= dt;
    if (!nowWater && me.grounded && hs > 0.4) {
      me.stepT -= dt * hs;
      if (me.stepT <= 0) {
        me.stepT = 1.45;
        const loud = hs > 4.2;
        if (W.ice && Math.abs(me.y - ICE_Y) < 0.03) {
          // muz chirsillaydi: sekin (yarim tezlikda) yursangiz — jim
          this.sfx.iceStep?.(loud ? 0.32 : hs > 1.6 ? 0.16 : 0.05);
          if (hs > 1.6 && me.runT <= 0) { me.runT = loud ? 0.45 : 0.8; this.makeNoise(loud ? 'iceRun' : 'ice'); }
        } else {
          this.sfx.step(loud ? 0.2 : 0.06);
          if (loud && !isDryFloor(me.x, me.z) && me.runT <= 0) { me.runT = 0.5; this.makeNoise('run'); }
        }
      }
    }
    if (hs > 0.3) me.bodyYaw = lerpAng(me.bodyYaw, Math.atan2(me.vx, me.vz), Math.min(1, dt * 12));
    me.phase += dt * hs * 1.9;
    me.anim = !me.grounded ? (nowWater ? 4 : 3) : nowWater ? 4 : hs < 0.2 ? 0 : hs < 3.5 ? 1 : 2;
    this.checkPickups();
  }

  // Kabinada yashirinish va "chetdan uzoqlash" ogohlantirishi
  updateHide() {
    const me = this.me;
    const hidden = me.alive && !me.climb && me.y > -0.1 && inCabin(this.world, me.x, me.z);
    if (hidden !== me.hidden) {
      me.hidden = hidden;
      this.hud.setHidden?.(hidden);
      if (hidden) {
        this.haptic('light');
        this.hud.toast('🫥 Yashirindingiz — monstrlar sizni sezmaydi', 'good');
        if (!this.tut) this.ach('hide');
      }
    }
    let edge = false;
    if (me.alive && !hidden && !me.climb && me.y > -0.1 && this.edgeDist(me.x, me.z) < 0.6) {
      const always = this.level >= 3 || this.diff === 2 || this.mode === 'hunt';
      for (const mo of this.monsters) {
        if ((always || mo.kind === 'seer') && ACTIVE_MON.has(mo.s) && Math.hypot(mo.x - me.x, mo.z - me.z) < 4.5) { edge = true; break; }
      }
    }
    if (edge !== this.edgeOn) {
      this.edgeOn = edge;
      this.hud.setEdge?.(edge);
      if (edge) this.haptic('warning');
    }
  }

  startClimb(t) {
    const me = this.me;
    me.climb = { t: 0, sx: me.x, sy: me.y, sz: me.z, tx: t.x, tz: t.z, ty: t.ty || 0 };
    me.vx = me.vy = me.vz = 0;
    me.bodyYaw = Math.atan2(t.x - me.x, t.z - me.z);
    this.makeNoise('climb');
    this.sfx.wade(0.8);
    this.haptic('light');
    this.hud.setClimb(false);
  }

  stepClimb(dt) {
    const me = this.me, c = me.climb;
    c.t += dt / 0.6;
    const t = Math.min(1, c.t);
    const up = Math.min(1, t / 0.6);
    const e = 1 - (1 - up) * (1 - up);
    me.y = c.sy + (c.ty + 0.02 - c.sy) * e + Math.sin(t * Math.PI) * 0.2;
    const h = Math.max(0, (t - 0.35) / 0.65);
    const s = h * h * (3 - 2 * h);
    me.x = c.sx + (c.tx - c.sx) * s;
    me.z = c.sz + (c.tz - c.sz) * s;
    me.anim = 5;
    me.hs = 1;
    if (c.t >= 1) {
      me.y = c.ty;
      me.climb = null;
      me.grounded = true;
      me.vy = 0;
    }
  }

  checkPickups() {
    const me = this.me, W = this.world, now = this.time;
    const tryPick = (key, msg) => {
      if ((this.pending.get(key) || -9) > now - 1) return;
      this.pending.set(key, now);
      this.conn.send(msg);
    };
    if (me.y > -0.2) {
      W.keys.forEach((k, i) => {
        if (!this.keyTaken[i] && Math.hypot(me.x - k.x, me.z - k.z) < 1.3) tryPick('k' + i, { t: 'pick', k: i });
      });
      W.piles.forEach((p, i) => {
        if (!this.pileTaken[i] && Math.hypot(me.x - p.x, me.z - p.z) < 1.2) tryPick('s' + i, { t: 'pickst', i });
      });
      W.batteries.forEach((b, i) => {
        if (!this.batTaken[i] && Math.hypot(me.x - b.x, me.z - b.z) < 1.2) tryPick('b' + i, { t: 'pickbat', i });
      });
      const sk = W.secret.key;
      if (!this.silverOwner && !this.secretOpen && Math.hypot(me.x - sk.x, me.z - sk.z) < 1.3) tryPick('silver', { t: 'pick', k: 'silver' });
      if (this.secretOpen) {
        W.secret.items.forEach((it, i) => {
          if (!this.xTaken[i] && Math.hypot(me.x - it.x, me.z - it.z) < 1.1) tryPick('x' + i, { t: 'xpick', i });
        });
      }
    }
    if (this.doorOpen && me.z < C.Z_END + 1.4 && Math.abs(me.x) < C.DOOR_HALF) tryPick('exit', { t: 'exit' });
  }

  throwStone() {
    const me = this.me;
    if (!me.alive) return;
    if (me.stones <= 0) {
      this.hud.toast("Tosh qolmadi. Platformalarda tosh uyumlarini qidiring", '');
      return;
    }
    me.stones--;
    this.hud.setStones(me.stones);
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    const o = [r2(me.x + d.x * 0.5), r2(me.y + 1.5), r2(me.z + d.z * 0.5)];
    const sp = this.cls === 'thrower' ? 16 : 13;
    const v = [r2(d.x * sp), r2(d.y * sp + 4), r2(d.z * sp)];
    this.tutData.thrown = true;
    this.spawnStone(o, v);
    this.conn.send({ t: 'throw', o, v });
    this.sfx.jump();
  }

  spawnStone(o, v) {
    const mesh = makeStone();
    mesh.position.set(o[0], o[1], o[2]);
    this.scene.add(mesh);
    this.stones.push({ mesh, v: new THREE.Vector3(v[0], v[1], v[2]), t: 0 });
  }

  // ================= MONSTR-O'YINCHI =================
  stepMon(dt) {
    const me = this.me, W = this.world, inp = this.input;
    const look = inp.consumeLook();
    me.yaw -= look.dx;
    me.pitch = clamp(me.pitch - look.dy, -1.0, 0.7);
    inp.consume('throw');
    inp.consume('next');
    const lunge = inp.consume('jump');
    me.lungeT -= dt;
    me.lungeCd -= dt;
    const grace = HUNT_GRACE - this.time;
    if (grace > 0) {
      this.hud.setMonGrace?.(Math.ceil(grace));
      me.vx = me.vz = me.spd = 0;
      return;
    }
    this.hud.setMonGrace?.(0);
    if (lunge && me.lungeCd <= 0) {
      me.lungeT = 0.5;
      me.lungeCd = 3;
      this.sfx.screech(0.5, 0);
      this.haptic('medium');
    }
    this.hud.setLunge?.(Math.max(0, me.lungeCd));
    const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw);
    let mx = inp.move.x, my = inp.move.y;
    let mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; mag = 1; }
    let dx = fx * my + rx * mx, dz = fz * my + rz * mx;
    const dl = Math.hypot(dx, dz);
    if (dl > 0.001) { dx /= dl; dz /= dl; }
    let speed = mag < 0.05 ? 0 : inp.walk || mag < 0.62 ? 5 : 10.5;
    if (me.lungeT > 0) {
      speed = 16;
      if (dl < 0.001) { dx = fx; dz = fz; }
    }
    const k = Math.min(1, 8 * dt);
    me.vx += (dx * speed - me.vx) * k;
    me.vz += (dz * speed - me.vz) * k;
    const [nx, nz] = collideXZ(W, me.x + me.vx * dt, me.z + me.vz * dt, C.MON_R, this.collapsed, true);
    me.x = nx;
    me.z = nz;
    me.y = C.POOL_Y;
    me.spd = Math.hypot(me.vx, me.vz);
    if (me.spd > 0.3) me.bodyYaw = lerpAng(me.bodyYaw, Math.atan2(me.vx, me.vz), Math.min(1, dt * 10));
    me.wadeT -= dt * Math.min(1, me.spd / 4);
    if (me.spd > 1 && me.wadeT <= 0) {
      me.wadeT = 0.5;
      this.sfx.wade(0.3);
    }
  }

  // ================= TOMOSHABIN =================
  stepSpectator(dt) {
    const me = this.me, inp = this.input;
    const look = inp.consumeLook();
    me.yaw -= look.dx;
    me.pitch = clamp(me.pitch - look.dy, -1.2, 0.6);
    inp.consume('jump');
    inp.consume('throw');
    inp.consume('light');
    if (me.dead) {
      me.dead.t += dt;
      if (me.dead.t > 2.6) {
        me.dead = null;
        this.hud.banner(null);
      }
      return;
    }
    const alive = [...this.players.values()].filter((p) => p.id !== this.myId && p.st === 0);
    if (inp.consume('next') && alive.length) {
      const i = alive.findIndex((p) => p.id === this.spectate);
      this.spectate = alive[(i + 1) % alive.length].id;
    }
    if (!alive.find((p) => p.id === this.spectate)) this.spectate = alive[0]?.id || null;
    const name = this.spectate ? this.players.get(this.spectate).name : null;
    this.hud.setSpectate(name, alive.length > 1);
  }

  focus() {
    const me = this.me;
    if (me.alive || me.dead || this.isMon) return me;
    const p = this.spectate && this.players.get(this.spectate);
    return p || me;
  }

  // ================= YANGILASH =================
  loop(now) {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    try {
      this.update(dt, performance.now());
      this.renderer.render(this.scene, this.camera);
    } catch (e) {
      console.error(e);
    }
  }

  update(dt, now) {
    const me = this.me;
    if (this.input.consume('cam')) this.camMode = this.camMode === 'tp' ? 'fp' : 'tp';
    const sk = this.input.consumeSig();
    if (sk >= 0) this.sendSignal(sk);
    if (this.isMon) this.stepMon(dt);
    else if (me.alive) this.stepMe(dt);
    else this.stepSpectator(dt);
    if (this.isMon) {
      me.sendT -= dt;
      if (me.sendT <= 0) {
        me.sendT = 1 / 15;
        this.conn.send({ t: 'st', x: r2(me.x), z: r2(me.z), r: r2(me.bodyYaw), sp: r2(me.spd) });
      }
    } else if (me.alive) {
      me.sendT -= dt;
      if (me.sendT <= 0) {
        me.sendT = 1 / 15;
        this.conn.send({
          t: 'st', x: r2(me.x), y: r2(me.y), z: r2(me.z), r: r2(me.bodyYaw), a: me.anim,
          l: me.light && me.bat > 0 ? 1 : 0, ly: r2(me.yaw), lp: r2(me.pitch),
        });
      }
    }
    if (!this.isMon) this.updateHide();
    this.updateTalk();
    this.updateCages(dt);
    this.updateTut();
    me.noise = Math.max(0, me.noise - dt * 0.7);
    this.hud.setNoise(me.alive ? me.noise : 0);
    this.updatePlayers(now, dt);
    this.updateMonsters(now, dt);
    this.updateWorld(dt);
    this.updateFear(dt);
    this.updateCode(dt);
    this.updateEffects(dt);
    this.updateDanger(dt);
    this.updateCamera(dt);
    this.updateFlash(dt);
  }

  updatePlayers(now, dt) {
    const me = this.me, rt = now - INTERP;
    for (const pl of this.players.values()) {
      const m = pl.model;
      if (pl.id === this.myId) {
        m.visible = me.alive && this.camMode === 'tp' && !me.hidden;
        m.position.set(me.x, me.y, me.z);
        m.rotation.y = me.bodyYaw;
        posePlayer(m, me.phase, me.hs, me.anim, this.time);
        continue;
      }
      const s = sample(pl.buf, rt);
      if (s) {
        const inst = Math.hypot(s.x - pl.x, s.z - pl.z) / Math.max(dt, 1e-3);
        pl.spd += (Math.min(8, inst) - pl.spd) * Math.min(1, dt * 8);
        pl.x = s.x; pl.y = s.y; pl.z = s.z; pl.ry = s.ry; pl.a = s.a;
        pl.l = s.l; pl.ly = s.ly; pl.lp = s.lp; pl.h = s.h;
      }
      pl.phase += dt * pl.spd * 1.9;
      let y = pl.y;
      if (pl.st === 1) {
        pl.sink += dt;
        y -= pl.sink * 0.9;
        m.visible = pl.sink < 2.2;
      } else m.visible = pl.st === 0;
      // monstr-o'yinchi odamlarni ko'rmaydi: faqat shovqin qilganda bir lahzaga
      if (this.isMon) {
        pl.revealT -= dt;
        m.visible = pl.st === 0 && pl.revealT > 0;
      }
      m.position.set(pl.x, y, pl.z);
      m.rotation.y = pl.ry;
      posePlayer(m, pl.phase, pl.spd, pl.st === 1 ? 5 : pl.a, this.time);
      // do'stning fonarigi
      const lit = pl.st === 0 && !!pl.l && !this.isMon;
      if (pl.flash) pl.flash.intensity = lit ? FLASH_I * 0.75 * (pl.cls === 'elec' ? 1.25 : 1) * this.blackoutFactor() : 0;
      pl.beam.visible = lit;
      if (lit && pl.flash) {
        const cp = Math.cos(pl.lp);
        const fx = -Math.sin(pl.ly) * cp, fy = Math.sin(pl.lp), fz = -Math.cos(pl.ly) * cp;
        pl.flash.position.set(pl.x + Math.cos(pl.ly) * 0.25, y + 1.45, pl.z - Math.sin(pl.ly) * 0.25);
        pl.flash.target.position.set(pl.flash.position.x + fx * 10, pl.flash.position.y + fy * 10, pl.flash.position.z + fz * 10);
      }
      if (lit) {
        pl.beam.position.set(pl.x + Math.cos(pl.ly) * 0.25, y + 1.45, pl.z - Math.sin(pl.ly) * 0.25);
        pl.beam.rotation.set(-pl.lp, pl.ly + Math.PI, 0, 'YXZ');
      }
      if (pl.st === 0 && pl.y < C.WATER_Y && pl.spd > 0.5) {
        pl.rippleT -= dt;
        if (pl.rippleT <= 0) { pl.rippleT = 0.4; this.ripple(pl.x, pl.z, 1, 0.9); }
      }
    }
  }

  updateMonsters(now, dt) {
    const rt = now - INTERP;
    for (const mo of this.monsters) {
      const s = sample(mo.buf, rt);
      if (this.isMon && mo === this.monsters[0]) {
        // o'zim boshqarayotgan monstr — darhol, kutmasdan
        mo.x = this.me.x; mo.z = this.me.z; mo.ry = this.me.bodyYaw; mo.spd = this.me.spd;
        mo.s = s && s.s === 6 ? 6 : this.me.spd > 7 ? 2 : 5;
      } else if (s) {
        mo.x = s.x; mo.z = s.z; mo.ry = s.ry; mo.s = s.s; mo.spd = s.spd;
      }
      mo.phase += dt * (mo.spd * 1.35 + 0.15);
      const onIce = this.world.ice && iceIntact(this.world, mo.x, mo.z);
      mo.y = onIce ? ICE_Y : C.POOL_Y;
      mo.model.position.set(mo.x, mo.y, mo.z);
      mo.model.rotation.y = mo.ry;
      poseMonster(mo.model, this.time, mo.phase, mo.spd, mo.s);
      this.monsterSounds(mo, dt, onIce);
      // qizil ko'zlar: uxlasa yumuq, ovda yorqin, pistirmada zo'rg'a ko'rinadi
      const u = mo.model.userData;
      const want = mo.s === 0 ? 0.12 : mo.s === 1 || mo.s === 2 || mo.s === 6 ? 1 : mo.s === 7 ? 0.3 : 0.65;
      mo.eye += (want - mo.eye) * Math.min(1, dt * 4);
      mo.blinkT -= dt;
      if (mo.blinkT < -0.13) mo.blinkT = 2.5 + Math.random() * 4;
      const ev = mo.blinkT < 0 ? 0 : mo.eye;
      if (u.eyeMat) {
        if (u.seer) {
          // Ko'ruvchi: ko'rganda ko'zi qizg'ish yonadi
          const hot = mo.s === 1 || mo.s === 2;
          u.eyeMat.color.setHex(hot ? 0xff6a2a : 0xfff3b8);
          u.eyeGlowMat.color.setHex(hot ? 0xff7a40 : 0xfff0c0);
        }
        u.eyeMat.opacity = ev;
        u.eyeGlowMat.opacity = ev;
        const gs = 0.3 + ev * 0.25 + (mo.s === 2 ? Math.sin(this.time * 20) * 0.04 : 0);
        for (const gl of u.eyeGlows) gl.scale.set(gs, gs, 1);
      }
      // nafas olishi: yaqinlashgan sari baland eshitiladi (pistirmada nafasini ichiga yutadi)
      mo.breathT -= dt;
      if (mo.breathT <= 0) {
        const fast = mo.s === 1 || mo.s === 2;
        const sleep = mo.s === 0;
        mo.breathT = (fast ? 1.15 : sleep ? 3.4 : 2.4) * (0.85 + Math.random() * 0.3);
        const d = this.dist(mo.x, mo.z);
        if (d < 26 && mo.s !== 6 && mo.s !== 7 && !(this.isMon && mo === this.monsters[0])) this.sfx.breath(Math.pow(1 - d / 26, 1.6), this.pan(mo.x, mo.z), fast ? 2 : sleep ? 0 : 1);
      }
      if (mo.spd > 0.6) {
        mo.rippleT -= dt * mo.spd;
        if (mo.rippleT <= 0) {
          mo.rippleT = 1.6;
          if (onIce) {
            // muzda tirnoqlari g'ichirlaydi
            const d = this.dist(mo.x, mo.z);
            if (d < 30 && !(this.isMon && mo === this.monsters[0])) this.sfx.iceStep?.(clamp(0.5 - d / 60, 0.05, 0.45), this.pan(mo.x, mo.z));
          } else {
            this.ripple(mo.x + Math.sin(mo.ry) * 0.6, mo.z + Math.cos(mo.ry) * 0.6, 1.4, 1.1);
            if (mo.spd > 8) this.splashParticles(mo.x, mo.z, 6, 2.5);
          }
        }
      }
    }
  }

  // Qo'rqinchli tovushlar: ovda suyak shaqirlashi, qidiruvda hidlash, keskin burilganda suyak qarsillashi
  monsterSounds(mo, dt, onIce) {
    if (this.isMon && mo === this.monsters[0]) return;
    const u = mo.model.userData;
    const d = this.dist(mo.x, mo.z);
    const pan = this.pan(mo.x, mo.z);
    // keskin qaltirash (poseMonster tw.slot almashganda)
    if (u.tw && u.tw.t > 0 && mo.twSlot !== u.tw.slot) {
      mo.twSlot = u.tw.slot;
      if (d < 22 && mo.s !== 0) this.sfx.boneCrack?.(clamp(0.55 - d / 40, 0.05, 0.5), pan);
    }
    mo.sndT = (mo.sndT ?? Math.random() * 2) - dt;
    if (mo.sndT > 0) return;
    if (mo.s === 2 && d < 38) {
      mo.sndT = 0.9 + Math.random() * 0.6;
      this.sfx.rattle?.(clamp(0.95 - d / 40, 0.1, 0.9), pan);
    } else if (mo.s === 3 && d < 26) {
      mo.sndT = 1.6 + Math.random() * 1.2;
      this.sfx.sniff?.(clamp(0.7 - d / 36, 0.06, 0.6), pan);
    } else if ((mo.s === 5 || mo.s === 4) && d < 20 && Math.random() < 0.35) {
      mo.sndT = 3 + Math.random() * 3;
      this.sfx.rattle?.(clamp(0.35 - d / 60, 0.04, 0.3), pan);
    } else mo.sndT = 0.8;
  }

  updateWorld(dt) {
    const t = this.time;
    this.waterTex.offset.set(t * 0.012, t * 0.02);
    this.platMeshes.forEach((m, i) => {
      const target = this.collapsed[i] ? -1.1 : 0;
      this.platOff[i] += (target - this.platOff[i]) * Math.min(1, dt * (this.collapsed[i] ? 4 : 2));
      const c = this.crack[i];
      const p = this.world.platforms[i];
      m.position.set(p.x + (c ? Math.sin(t * 70) * c * 0.05 : 0), m.userData.baseY + this.platOff[i], p.z + (c ? Math.cos(t * 63) * c * 0.05 : 0));
      if (c && Math.random() < dt * 8 * c) this.splashParticles(p.x + (Math.random() - 0.5) * p.w, p.z + (Math.random() - 0.5) * p.d, 1, 0.6, 0);
    });
    this.keyObjs.forEach((k, i) => {
      if (this.keyTaken[i]) return;
      k.rotation.y = t * 1.6 + i;
      k.position.y = 1.0 + Math.sin(t * 2 + i) * 0.12;
    });
    if (this.doorOpen && this.doorT < 1) {
      this.doorT = Math.min(1, this.doorT + dt * 0.45);
      for (const p of this.doorPanels) p.position.x = p.userData.sx * (C.DOOR_HALF / 2 + C.DOOR_HALF * 1.05 * this.doorT);
    }
    if (this.lightMats) {
      this.lightMats[0].opacity = 0.45 + Math.sin(t * 3) * 0.15;
      this.lightMats[1].opacity = 0.12 + Math.sin(t * 1.7) * 0.04;
    }
    // o'lik chiroqlar: ba'zan bir lahzaga yonib, zalni ko'rsatib o'chadi (tok o'chganda — yo'q)
    const dark = t < this.blackoutUntil;
    if (!dark && !(this.flickerT > 0) && Math.random() < dt * 0.07) {
      this.flickerT = 0.1 + Math.random() * 0.3;
      // ba'zan yorug' chaqnaganda oldinda MAXLUQ turgan bo'ladi... keyingi chaqnashda — yo'q
      if (this.level >= 2 && !this.tut && !this.isMon && this.me.alive && !this.phantomState && Math.random() < 0.35) {
        this.flickerT += 0.3;
        if (this.spawnPhantom('ghost', 13 + Math.random() * 9, Math.random() < 0.5 ? 7 : 1, 3)) {
          setTimeout(() => this.running && this.sfx.whisper?.(0.3, 0), 250);
        }
      }
    }
    if (this.flickerT > 0) {
      this.flickerT -= dt;
      const on = Math.random() < 0.5;
      this.lampMesh.material.color.setHex(on ? 0xfff6da : 0x1a1a16);
      this.hemi.intensity = this.hemiBase * (on ? (this.isMon ? 1.3 : 4.5) : 1);
      if (this.flickerT <= 0) {
        this.lampMesh.material.color.setHex(0x1a1a16);
        this.hemi.intensity = this.hemiBase;
      }
    }
    // batareyalar, kumush kalit, tumor
    this.batObjs.forEach((b, i) => {
      if (!this.batTaken[i]) b.rotation.y = t * 1.2 + i;
    });
    if (this.silverObj.visible) {
      this.silverObj.rotation.y = t * 1.8;
      this.silverObj.position.y = 1.0 + Math.sin(t * 2.2) * 0.12;
    }
    this.xObjs.forEach((o, i) => {
      if (o.userData.spin && !this.xTaken[i]) {
        o.userData.spin.rotation.y = t * 1.5;
        o.userData.spin.position.y = 0.9 + Math.sin(t * 2) * 0.08;
      }
    });
    // panjara pastga sirpanib ochiladi; ichkaridagi iliq chiroq
    if (this.gateT > 0 && this.gateT < 1) {
      this.gateT = Math.min(1, this.gateT + dt * 0.7);
      const e = this.gateT * this.gateT * (3 - 2 * this.gateT);
      this.gate.position.y = C.POOL_Y - e * 4.7;
    }
    this.secretLight.intensity = this.gfx === 0 || this.isMon ? 0 : (this.secretOpen ? 5 : 1.2) * (0.85 + Math.sin(t * 7) * 0.05 + (Math.random() < 0.03 ? -0.4 : 0));
    if (!(this.flickerT > 0)) this.hemi.intensity = this.hemiBase * (dark && !this.isMon ? 0.4 : 1);
    // suv toshqini: suv sathi ko'tarilib, keyin tushadi
    const rise = t < this.floodUntil ? 0.24 : 0;
    this.waterRise += (rise - this.waterRise) * Math.min(1, dt * 0.8);
    if (this.waterMesh) this.waterMesh.position.y = this.waterBaseY + this.waterRise;
    // sirena nuri
    if (this.sirenBeam) {
      const left = this.sirenUntil - t;
      this.sirenBeam.userData.mat.opacity = Math.max(0, Math.min(1, left)) * (0.35 + Math.sin(t * 9) * 0.15);
      if (left <= 0) { this.scene.remove(this.sirenBeam); this.sirenBeam = null; }
    }
    // skaut nurlari
    if (this.scoutBeams) {
      this.scoutBeams.forEach((b, i) => { b.visible = !this.keyTaken[i]; });
      this.scoutSilver.visible = !this.silverOwner && !this.secretOpen;
    }
    // monstr-o'yinchi: tovush to'lqinlari
    if (this.echoes) {
      for (const e of this.echoes) {
        if (e.t >= 1) continue;
        e.t += dt / 1.3;
        const k = Math.min(1, e.t);
        e.m.scale.setScalar(0.3 + k * e.r);
        e.m.material.opacity = (1 - k) * 0.9;
        if (e.t >= 1) e.m.visible = false;
      }
    }
  }

  updateEffects(dt) {
    for (let i = this.markers.length - 1; i >= 0; i--) {
      const mk = this.markers[i];
      mk.t += dt;
      const fade = Math.min(1, Math.max(0, 5 - mk.t));
      mk.sp.position.y = 4.4 + Math.sin(mk.t * 4) * 0.15;
      mk.ring.scale.setScalar(1 + (mk.t % 1) * 0.6);
      mk.ring.material.opacity = 0.85 * (1 - (mk.t % 1)) * fade;
      mk.beam.material.opacity = 0.55 * fade;
      mk.sp.material.opacity = fade;
      if (mk.t >= 5) {
        this.removeMarker(mk);
        this.markers.splice(i, 1);
      }
    }
    for (const r of this.ripples) {
      if (r.t >= 1) continue;
      r.t += dt / r.life;
      const k = Math.min(1, r.t);
      r.m.scale.setScalar(r.size * (0.15 + k * 1.6));
      r.m.material.opacity = (1 - k) * 0.55;
      if (r.t >= 1) r.m.visible = false;
    }
    const P = this.pPos, V = this.pVel, L = this.pLife;
    for (let i = 0; i < L.length; i++) {
      if (L[i] <= 0) continue;
      L[i] -= dt;
      V[i * 3 + 1] -= 14 * dt;
      P[i * 3] += V[i * 3] * dt;
      P[i * 3 + 1] += V[i * 3 + 1] * dt;
      P[i * 3 + 2] += V[i * 3 + 2] * dt;
      if (L[i] <= 0 || P[i * 3 + 1] < C.WATER_Y - 0.05) { L[i] = 0; P[i * 3 + 1] = -50; }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    for (let i = this.stones.length - 1; i >= 0; i--) {
      const s = this.stones[i];
      s.t += dt;
      s.v.y -= C.STONE_G * dt;
      const p = s.mesh.position;
      p.addScaledVector(s.v, dt);
      const [cx, cz] = collideXZ(this.world, p.x, p.z, 0.1, this.collapsed, p.y < -0.05);
      if (cx !== p.x) s.v.x = 0;
      if (cz !== p.z) s.v.z = 0;
      p.x = cx;
      p.z = cz;
      s.mesh.rotation.x += dt * 8;
      const g = groundAt(this.world, p.x, p.z, this.collapsed);
      if (p.y <= (g === 0 ? 0 : C.WATER_Y) || s.t > 5) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        this.stones.splice(i, 1);
      }
    }
  }

  ripple(x, z, size = 1, life = 1) {
    if (this.world.ice && iceIntact(this.world, x, z)) return;
    const r = this.ripples[this.ripI++ % this.ripples.length];
    r.t = 0;
    r.life = life;
    r.size = size;
    r.m.position.set(x, C.WATER_Y + 0.015, z);
    r.m.visible = true;
  }

  splashParticles(x, z, count, power, y = C.WATER_Y) {
    const P = this.pPos, V = this.pVel, L = this.pLife;
    for (let n = 0; n < count; n++) {
      const i = this.pI++ % L.length;
      const a = Math.random() * Math.PI * 2, s = Math.random() * power * 0.5;
      P[i * 3] = x + Math.cos(a) * 0.3;
      P[i * 3 + 1] = y + 0.05;
      P[i * 3 + 2] = z + Math.sin(a) * 0.3;
      V[i * 3] = Math.cos(a) * s;
      V[i * 3 + 1] = power * (0.5 + Math.random() * 0.6);
      V[i * 3 + 2] = Math.sin(a) * s;
      L[i] = 1.2;
    }
  }

  sparkle(x, y, z) {
    this.splashParticles(x, z, 24, 3, y - 0.3);
  }

  updateDanger(dt) {
    const f = this.focus();
    let danger = 0;
    for (const mo of this.isMon ? [] : this.monsters) {
      const d = Math.hypot(mo.x - f.x, mo.z - f.z);
      const active = mo.s === 0 || mo.s === 4 ? 0.4 : 1;
      danger = Math.max(danger, clamp(1 - (d - 2.5) / 16, 0, 1) * active);
    }
    if (this.me.dead) danger = 1;
    this.danger += (danger - this.danger) * Math.min(1, dt * 3);
    this.hud.setDanger(this.danger);
    this.sfx.setDanger(this.danger);
    if (this.danger > 0.18 && (this.me.alive || this.me.dead)) {
      this.hbT -= dt;
      if (this.hbT <= 0) {
        this.sfx.heartbeat(0.25 + this.danger * 0.6);
        this.hbT = 1.15 - this.danger * 0.65;
        this.hud.pulse();
        if (this.danger > 0.6) this.haptic('light');
      }
    }
  }

  updateCamera(dt) {
    const me = this.me, cam = this.camera;
    const cp = Math.cos(me.pitch);
    let dx = -Math.sin(me.yaw) * cp, dy = Math.sin(me.pitch), dz = -Math.cos(me.yaw) * cp;
    if (this.isMon) {
      const ey = C.POOL_Y + 2.1;
      if (this.camMode === 'fp') {
        cam.position.set(me.x - dx * 0.2, ey, me.z - dz * 0.2);
        cam.lookAt(me.x + dx, ey + dy, me.z + dz);
      } else {
        let cx = me.x - dx * 4.8, cy = ey - dy * 4.8 + 1.0, cz = me.z - dz * 4.8;
        cz = clamp(cz, C.Z_END + 0.3, C.Z_START - 0.3);
        const inTunnel = Math.abs(cz - this.world.lair.z) < C.TUNNEL_HALF - 0.4;
        cx = clamp(cx, -this.world.hx + 0.3, (inTunnel ? this.world.te : this.world.hx) - 0.3);
        cy = clamp(cy, C.WATER_Y + 0.3, this.world.ceil - 0.3);
        cam.position.set(cx, cy, cz);
        cam.lookAt(me.x + dx * 6, ey + dy * 6 - 0.3, me.z + dz * 6);
      }
    } else if (me.dead) {
      const mo = this.monsters[me.dead.m] || this.monsters[0];
      const t = me.dead.t;
      const my = mo.y ?? C.POOL_Y;
      const fx = Math.sin(mo.ry), fz = Math.cos(mo.ry);
      if (t < 0.95) {
        // JUMPSCARE: kamera bir zumda monstr yuziga otiladi va qaltiraydi
        const e = 1 - Math.pow(1 - Math.min(1, t / 0.13), 3);
        const hx = mo.x + fx * 1.0, hy = my + 1.3, hz = mo.z + fz * 1.0;
        const sx = me.x, sy = me.y + 1.5, sz = me.z;
        const tx = hx + fx * 0.72, ty = hy + 0.08, tz = hz + fz * 0.72;
        const j = 0.09 * (1 - t / 0.95) + 0.02;
        cam.position.set(sx + (tx - sx) * e + (Math.random() - 0.5) * j, sy + (ty - sy) * e + (Math.random() - 0.5) * j, sz + (tz - sz) * e + (Math.random() - 0.5) * j);
        cam.lookAt(hx + (Math.random() - 0.5) * 0.05, hy - 0.02, hz);
        this.setFov((this.baseFov || 72) - 24 * e + Math.sin(t * 60) * 2);
        return;
      }
      this.setFov(this.baseFov || 72);
      const k = Math.min(1, (t - 0.95) * 3);
      cam.position.set(me.x, me.y + 1.1 - (t - 0.95) * 0.25, me.z);
      const tgt = new THREE.Vector3(mo.x + fx * 0.8, my + 1.6, mo.z + fz * 0.8);
      const ahead = cam.position.clone().add(new THREE.Vector3(dx, dy, dz));
      cam.lookAt(ahead.lerp(tgt, 0.6 + k * 0.4));
    } else if (me.alive && (this.camMode === 'fp' || me.hidden)) {
      const bob = me.grounded ? Math.sin(me.phase * 2) * 0.03 * Math.min(1, me.hs / 4) : 0;
      cam.position.set(me.x, me.y + 1.6 + bob, me.z);
      cam.lookAt(me.x + dx, me.y + 1.6 + bob + dy, me.z + dz);
    } else {
      const f = this.focus();
      const tx = f.x, ty = (f.y || 0) + 1.45, tz = f.z;
      // kamera biroz balandroqda: qahramon ekranning pastki qismida, markaz ochiq
      const dist = me.alive ? 3.4 : 4.6;
      let cx = tx - dx * dist, cy = ty - dy * dist + 0.85, cz = tz - dz * dist;
      cz = clamp(cz, C.Z_END + 0.3, C.Z_START - 0.3);
      const inTunnel = Math.abs(cz - this.world.lair.z) < C.TUNNEL_HALF - 0.4;
      cx = clamp(cx, -this.world.hx + 0.3, (inTunnel ? this.world.te : this.world.hx) - 0.3);
      cy = clamp(cy, C.WATER_Y + 0.25, this.world.ceil - 0.3);
      if (cy < 0.15) [cx, cz] = collideXZ(this.world, cx, cz, 0.2, this.collapsed, true);
      cam.position.set(cx, cy, cz);
      cam.lookAt(tx + dx * 6, ty + dy * 6 - 0.2, tz + dz * 6);
    }
    if (!me.dead && this.camera.fov !== this.baseFov && this.baseFov) this.setFov(this.baseFov);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const a = Math.min(this.shake, 1.2) * 0.12;
      cam.position.x += (Math.random() - 0.5) * a;
      cam.position.y += (Math.random() - 0.5) * a;
    }
  }

  setFov(f) {
    if (Math.abs(this.camera.fov - f) < 0.01) return;
    this.camera.fov = f;
    this.camera.updateProjectionMatrix();
  }

  stop() {
    this.running = false;
    this.hud.setKeypad?.(false);
    this.hud.setCode?.(null);
    removeEventListener('resize', this.onResize);
    if (this.voice?.recording) this.voice.stop();
    this.hud.setTalk?.(false);
    this.hud.setHidden?.(false);
    this.hud.setEdge?.(false);
    this.sfx.setDanger(0);
    this.hud.setDanger(0);
    const textures = new Set();
    this.scene.traverse((o) => {
      o.geometry?.dispose?.();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        for (const k of ['map', 'normalMap']) if (m[k]) textures.add(m[k]);
        m.dispose();
      }
    });
    for (const t of textures) t.dispose();
    for (const t of this.sigTex) t?.dispose();
    this.beamGeo?.dispose();
    this.ringGeo?.dispose();
    this.renderer.renderLists?.dispose?.();
  }
}
