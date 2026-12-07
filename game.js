// SUKUNAT — 3D sahna, o'yinchi fizikasi, monstrlar, effektlar, kamera
import * as THREE from 'three';
import { C, NOISE, WATER_NOISES, generateWorld, groundAt, collideXZ, isDryFloor, rowZ } from './world.js';
import { tileTexture, waterNormalTexture, textTexture, boxUV, scaleUV } from './textures.js';
import { makePlayer, posePlayer, makeMonster, poseMonster, makeKey, makePile, makeStone, makeNameTag } from './models.js';

const T = 2.4; // bitta tekstura = 2.4 m (8 kafel)
const FOG = 0xd3d0ae;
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
const NOISE_LEVEL = { splash: 1, hop: 0.55, wade: 0.5, climb: 0.45, land: 0.3, run: 0.18 };

function sample(buf, t) {
  if (!buf.length) return null;
  while (buf.length > 2 && buf[1].t < t - 400) buf.shift();
  if (t <= buf[0].t) return buf[0];
  for (let i = 0; i < buf.length - 1; i++) {
    const a = buf[i], b = buf[i + 1];
    if (t >= a.t && t <= b.t) {
      const k = (t - a.t) / Math.max(1, b.t - a.t);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, ry: lerpAng(a.ry, b.ry, k), a: a.a, s: a.s, spd: a.spd };
    }
  }
  return buf[buf.length - 1];
}

export class Game {
  constructor({ renderer, conn, myId, start, input, sfx, hud, haptic }) {
    Object.assign(this, { renderer, conn, myId, input, sfx, hud, haptic });
    this.level = start.level || 1;
    this.diff = start.diff ?? 1;
    this.world = generateWorld(start.seed, this.level);
    const n = this.world.platforms.length;
    this.collapsed = new Uint8Array(n);
    this.crack = new Float32Array(n);
    this.platOff = new Float32Array(n);
    this.keyTaken = this.world.keys.map(() => false);
    this.pileTaken = this.world.piles.map(() => false);
    this.keysTaken = 0;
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
    this.buildScene();
    this.players = new Map();
    for (const p of start.players) this.addPlayer(p);
    const s = start.players.find((p) => p.id === myId) || start.players[0];
    this.me = {
      x: s.x, y: 0, z: s.z, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: -0.15, grounded: true, coyote: 0, jumpBuf: 0,
      climb: null, stones: C.STONES, wadeT: 0, runT: 0, stepT: 0, sendT: 0, alive: true, escaped: false, dead: null,
      bodyYaw: Math.PI, phase: 0, anim: 0, noise: 0, hs: 0, exitSent: false,
    };
    this.monsters = this.world.monsters.map((m) => {
      const model = makeMonster();
      model.position.set(m.x, C.POOL_Y, m.z);
      model.rotation.y = -Math.PI / 2;
      this.scene.add(model);
      return { model, buf: [], x: m.x, z: m.z, ry: -Math.PI / 2, s: 0, spd: 0, phase: Math.random() * 6, rippleT: 0, breathT: Math.random() * 3 };
    });
    hud.setKeys(0, this.world.keys.length);
    hud.setStones(this.me.stones);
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
    s.fog = new THREE.Fog(FOG, 3.5, 50 - (L - 1) * 2);
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 95);
    s.add(new THREE.HemisphereLight(0xfff3d6, 0x5b7656, 2.3 - (L - 1) * 0.09));
    const dl = new THREE.DirectionalLight(0xfff1d6, 1.1 - (L - 1) * 0.05);
    dl.position.set(8, 20, 6);
    s.add(dl);

    const mat = (o, extra = {}) => new THREE.MeshStandardMaterial({ map: tileTexture(o), roughness: 0.55, ...extra });
    const M = (this.mats = {
      wall: mat({ base: '#e8dfc0', grout: '#c9bd97', dirt: 0.4, seed: 3 }),
      floor: mat({ base: '#d39a50', grout: '#6e4a22', vary: 0.1, seed: 5, dirt: 0.3 }, { roughness: 0.6 }),
      pool: mat({ base: '#a8c0a0', grout: '#7e9b7c', seed: 9 }),
      plat: mat({ base: '#efe7cc', grout: '#c4b791', seed: 11, dirt: 0.25 }, { roughness: 0.4 }),
      crack: mat({ base: '#d2c6a2', grout: '#9d8f68', seed: 13, cracks: 8, dirt: 0.9 }, { roughness: 0.75 }),
      dark: mat({ base: '#5c584a', grout: '#3c392f', seed: 17, dirt: 1 }, { roughness: 0.95 }),
      lair: new THREE.MeshStandardMaterial({ color: 0x14150f, roughness: 1, fog: false }),
    });
    const add = (geo, m, x, y, z) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      s.add(mesh);
      return mesh;
    };
    const HX = C.HALL_X;
    const X0 = -HX - 3, X1 = C.TUNNEL_END;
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
      sh.lineTo(u1, C.CEIL_Y);
      sh.lineTo(u0, C.CEIL_Y);
      sh.lineTo(u0, y0);
      sh.holes.push(...holes);
      return scaleUV(new THREE.ShapeGeometry(sh, 20), 1 / T, 1 / T);
    };
    // chap devor: dekorativ arkalar
    const alcoves = [rowZ(3), rowZ(8), rowZ(13), rowZ(18)];
    const lw = add(wallGeo(-C.Z_START, -C.Z_END, C.POOL_Y, alcoves.map((z) => arch(-z, 2.4, 2.2))), M.wall, -HX, 0, 0);
    lw.rotation.y = Math.PI / 2;
    for (const z of alcoves) {
      const b = add(boxUV(new THREE.BoxGeometry(3, 6, 4.8), 3, 6, 4.8, T), M.dark, -HX - 1.5, C.POOL_Y + 3, z);
      b.material = M.dark.clone();
      b.material.side = THREE.BackSide;
    }
    // o'ng devor: monstrlar uyasi (tunnel)
    const rw = add(wallGeo(C.Z_END, C.Z_START, C.POOL_Y, [arch(W.lair.z, C.TUNNEL_HALF, 2.0)]), M.wall, HX, 0, 0);
    rw.rotation.y = -Math.PI / 2;
    const tun = add(new THREE.BoxGeometry(C.TUNNEL_END - HX, 6.8, C.TUNNEL_HALF * 2), M.lair, (HX + C.TUNNEL_END) / 2, C.POOL_Y + 3.4, W.lair.z);
    tun.material = M.lair.clone();
    tun.material.side = THREE.BackSide;
    // boshlanish devori
    const bw = add(scaleUV(new THREE.PlaneGeometry(2 * HX, C.CEIL_Y), (2 * HX) / T, C.CEIL_Y / T), M.wall, 0, C.CEIL_Y / 2, C.Z_START);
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
    add(cg, M.wall, 0, C.CEIL_Y, (C.Z_START + C.Z_END) / 2);
    // chiroq panellari
    const lamps = [];
    for (let z = C.Z_START - 6; z > C.Z_END + 2; z -= 9) for (const x of [-18, -6, 6, 18]) lamps.push([x, z]);
    const lampMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.06, 0.7), new THREE.MeshBasicMaterial({ color: 0xfffbea }), lamps.length);
    const mtx = new THREE.Matrix4();
    lamps.forEach(([x, z], i) => lampMesh.setMatrixAt(i, mtx.makeTranslation(x, C.CEIL_Y - 0.04, z)));
    s.add(lampMesh);
    this.lampMesh = lampMesh;
    // ustunlar
    const ph = C.CEIL_Y - C.POOL_Y;
    const pg = scaleUV(new THREE.CylinderGeometry(0.85, 0.85, ph, 20, 1, true), (2 * Math.PI * 0.85) / T, ph / T);
    const pil = new THREE.InstancedMesh(pg, M.wall, W.pillars.length);
    W.pillars.forEach((p, i) => pil.setMatrixAt(i, mtx.makeTranslation(p.x, C.POOL_Y + ph / 2, p.z)));
    s.add(pil);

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
      new THREE.MeshPhongMaterial({ color: 0x6a9a80, specular: 0xfff4d8, shininess: 80, normalMap: wn, normalScale: new THREE.Vector2(0.45, 0.45), transparent: true, opacity: 0.76, depthWrite: false }),
      pcx, C.WATER_Y, pcz
    );
    this.water.renderOrder = 2;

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
    this.doorLamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
    this.doorLamp.position.set(0, 4.25, 0.25);
    door.add(this.doorLamp);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.65),
      new THREE.MeshBasicMaterial({ map: textTexture('CHIQISH', { font: 'bold 92px system-ui, sans-serif', color: '#ff4a3a', bg: '#141210', stroke: null }), fog: false })
    );
    sign.position.set(0, 4.95, 0.05);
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
    const decal = (text, w, h, opts) => new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: textTexture(text, opts), transparent: true, depthWrite: false })
    );
    const warn = decal('SUVGA TEGMA', 4.8, 1.2, { font: 'bold 96px Impact, Haettenschweiler, system-ui', color: 'rgba(120,10,8,0.85)', stroke: null, drip: true });
    warn.rotation.x = -Math.PI / 2;
    warn.position.set(0, 0.012, C.START_EDGE + 1.8);
    s.add(warn);
    const hear = decal('ULAR ESHITADI', 7, 1.75, { font: 'bold 92px Impact, Haettenschweiler, system-ui', color: 'rgba(110,8,6,0.9)', stroke: null, drip: true });
    hear.rotation.y = -Math.PI / 2;
    hear.position.set(HX - 0.03, 7.0, W.lair.z);
    s.add(hear);
    const words = ['QAYTIB KETING', 'U SIZNI ESHITYAPTI', 'YUGURMANG', 'SUV ULARNIKI', 'HECH KIM CHIQMAGAN', 'NAFAS OLMANG', 'ORQANGGA QARAMA', 'BU YERDAN YO\'L YO\'Q'];
    for (let i = 0; i < Math.min(words.length, Math.max(0, L - 2)); i++) {
      const d = decal(words[i], 6, 1.5, { font: 'bold 88px Impact, Haettenschweiler, system-ui', color: 'rgba(105,8,6,0.88)', stroke: null, drip: true });
      const left = i % 2 === 0;
      d.rotation.y = left ? Math.PI / 2 : -Math.PI / 2;
      d.position.set(left ? -HX + 0.03 : HX - 0.03, 7.0, 30 - i * 13);
      s.add(d);
    }

    // Effektlar: to'lqin halqalari va suv tomchilari
    this.ripples = [];
    const rg = new THREE.RingGeometry(0.8, 1, 40);
    rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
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

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 80 : 70;
    this.camera.updateProjectionMatrix();
  }

  addPlayer(p) {
    const model = makePlayer(p.color);
    if (p.id !== this.myId) model.add(makeNameTag(p.name, p.color));
    model.position.set(p.x, 0, p.z);
    this.scene.add(model);
    this.players.set(p.id, { id: p.id, name: p.name, color: p.color, model, buf: [], st: 0, a: 0, phase: 0, spd: 0, x: p.x, y: 0, z: p.z, ry: Math.PI, sink: 0, rippleT: 0 });
  }

  refreshPlayers() {
    this.hud.setPlayers(
      [...this.players.values()].map((p) => ({
        name: p.name, color: p.color, me: p.id === this.myId,
        status: p.id === this.myId ? (this.me.alive ? 0 : this.me.escaped ? 2 : 1) : p.st,
      }))
    );
  }

  // ================= TARMOQ =================
  onMessage(m) {
    if (m.t === 's') {
      const now = performance.now();
      for (const [id, x, y, z, ry, st, a] of m.p) {
        const pl = this.players.get(id);
        if (!pl || id === this.myId) continue;
        pl.buf.push({ t: now, x, y, z, ry, a });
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
          this.sfx.caught();
          this.haptic('error');
          this.hud.flash('red');
          this.hud.banner('USHLANDINGIZ', "Ular ko'r edi... lekin siz shovqin qildingiz", 'dead');
          this.hud.setClimb(false);
          this.shake = 1.3;
        } else if (pl) {
          pl.st = 1;
          this.sfx.screech(clamp(1 - this.dist(pl.x, pl.z) / 50, 0.15, 0.8), this.pan(pl.x, pl.z));
          this.hud.toast(`💀 ${pl.name} ushlandi!`, 'danger');
          this.haptic('warning');
          if (this.spectate === e.id) this.spectate = null;
        }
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
      case 'left': {
        const pl = this.players.get(e.id);
        if (pl) {
          this.scene.remove(pl.model);
          this.players.delete(e.id);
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
      if (!ids.has(id)) { this.scene.remove(pl.model); this.players.delete(id); }
    }
    for (const p of m.players) {
      const pl = this.players.get(p.id);
      if (pl && p.id !== this.myId) pl.st = p.st;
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
    x = clamp(x, -C.HALL_X, C.HALL_X);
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

  // ================= O'YINCHI =================
  makeNoise(k) {
    const me = this.me;
    this.conn.send({ t: 'n', k, x: r2(me.x), z: r2(me.z) });
    me.noise = Math.max(me.noise, NOISE_LEVEL[k] || 0.2);
  }

  onSplash() {
    const me = this.me;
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
    const consider = (cx, cz, nx, nz) => {
      const d = Math.hypot(me.x - cx, me.z - cz);
      if (d < bd) { bd = d; best = { x: cx + nx * 0.5, z: cz + nz * 0.5 }; }
    };
    this.world.platforms.forEach((p, i) => {
      if (this.collapsed[i]) return;
      const cx = clamp(me.x, p.x - p.w / 2, p.x + p.w / 2), cz = clamp(me.z, p.z - p.d / 2, p.z + p.d / 2);
      let nx = cx - me.x, nz = cz - me.z;
      const l = Math.hypot(nx, nz) || 1;
      consider(cx, cz, nx / l, nz / l);
    });
    if (me.x <= C.HALL_X) {
      consider(me.x, C.START_EDGE, 0, 1);
      consider(me.x, C.EXIT_EDGE, 0, -1);
    }
    return best;
  }

  stepMe(dt) {
    const me = this.me, W = this.world, inp = this.input;
    const look = inp.consumeLook();
    me.yaw -= look.dx;
    me.pitch = clamp(me.pitch - look.dy, -1.25, 0.95);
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
    const k = Math.min(1, (onGround ? (inWater ? 10 : 26) : 3.5) * dt);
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
    const [nx, nz] = collideXZ(W, ex, ez, C.PLAYER_R, this.collapsed, me.y < -0.05);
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
        this.sfx.step(loud ? 0.2 : 0.06);
        if (loud && !isDryFloor(me.x, me.z) && me.runT <= 0) { me.runT = 0.5; this.makeNoise('run'); }
      }
    }
    if (hs > 0.3) me.bodyYaw = lerpAng(me.bodyYaw, Math.atan2(me.vx, me.vz), Math.min(1, dt * 12));
    me.phase += dt * hs * 1.9;
    me.anim = !me.grounded ? (nowWater ? 4 : 3) : nowWater ? 4 : hs < 0.2 ? 0 : hs < 3.5 ? 1 : 2;
    this.checkPickups();
  }

  startClimb(t) {
    const me = this.me;
    me.climb = { t: 0, sx: me.x, sy: me.y, sz: me.z, tx: t.x, tz: t.z };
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
    me.y = c.sy + (0.02 - c.sy) * e + Math.sin(t * Math.PI) * 0.2;
    const h = Math.max(0, (t - 0.35) / 0.65);
    const s = h * h * (3 - 2 * h);
    me.x = c.sx + (c.tx - c.sx) * s;
    me.z = c.sz + (c.tz - c.sz) * s;
    me.anim = 5;
    me.hs = 1;
    if (c.t >= 1) {
      me.y = 0;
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
    const v = [r2(d.x * 13), r2(d.y * 13 + 4), r2(d.z * 13)];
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

  // ================= TOMOSHABIN =================
  stepSpectator(dt) {
    const me = this.me, inp = this.input;
    const look = inp.consumeLook();
    me.yaw -= look.dx;
    me.pitch = clamp(me.pitch - look.dy, -1.2, 0.6);
    inp.consume('jump');
    inp.consume('throw');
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
    if (me.alive || me.dead) return me;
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
    if (me.alive) this.stepMe(dt);
    else this.stepSpectator(dt);
    if (me.alive) {
      me.sendT -= dt;
      if (me.sendT <= 0) {
        me.sendT = 1 / 15;
        this.conn.send({ t: 'st', x: r2(me.x), y: r2(me.y), z: r2(me.z), r: r2(me.bodyYaw), a: me.anim });
      }
    }
    me.noise = Math.max(0, me.noise - dt * 0.7);
    this.hud.setNoise(me.alive ? me.noise : 0);
    this.updatePlayers(now, dt);
    this.updateMonsters(now, dt);
    this.updateWorld(dt);
    this.updateEffects(dt);
    this.updateDanger(dt);
    this.updateCamera(dt);
  }

  updatePlayers(now, dt) {
    const me = this.me, rt = now - INTERP;
    for (const pl of this.players.values()) {
      const m = pl.model;
      if (pl.id === this.myId) {
        m.visible = me.alive && this.camMode === 'tp';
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
      }
      pl.phase += dt * pl.spd * 1.9;
      let y = pl.y;
      if (pl.st === 1) {
        pl.sink += dt;
        y -= pl.sink * 0.9;
        m.visible = pl.sink < 2.2;
      } else m.visible = pl.st === 0;
      m.position.set(pl.x, y, pl.z);
      m.rotation.y = pl.ry;
      posePlayer(m, pl.phase, pl.spd, pl.st === 1 ? 5 : pl.a, this.time);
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
      if (s) {
        mo.x = s.x; mo.z = s.z; mo.ry = s.ry; mo.s = s.s; mo.spd = s.spd;
      }
      mo.phase += dt * (mo.spd * 1.35 + 0.15);
      mo.model.position.set(mo.x, C.POOL_Y, mo.z);
      mo.model.rotation.y = mo.ry;
      poseMonster(mo.model, this.time, mo.phase, mo.spd, mo.s);
      // nafas olishi: yaqinlashgan sari baland eshitiladi
      mo.breathT -= dt;
      if (mo.breathT <= 0) {
        const fast = mo.s === 1 || mo.s === 2;
        const sleep = mo.s === 0;
        mo.breathT = (fast ? 1.15 : sleep ? 3.4 : 2.4) * (0.85 + Math.random() * 0.3);
        const d = this.dist(mo.x, mo.z);
        if (d < 26 && mo.s !== 6) this.sfx.breath(Math.pow(1 - d / 26, 1.6), this.pan(mo.x, mo.z), fast ? 2 : sleep ? 0 : 1);
      }
      if (mo.spd > 0.6) {
        mo.rippleT -= dt * mo.spd;
        if (mo.rippleT <= 0) {
          mo.rippleT = 1.6;
          this.ripple(mo.x + Math.sin(mo.ry) * 0.6, mo.z + Math.cos(mo.ry) * 0.6, 1.4, 1.1);
          if (mo.spd > 8) this.splashParticles(mo.x, mo.z, 6, 2.5);
        }
      }
    }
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
    // chiroqlar miltillashi (yuqori bosqichlarda tez-tez)
    if (Math.random() < dt * (0.3 + this.level * 0.12)) this.flickerT = 0.15 + Math.random() * (0.2 + this.level * 0.04);
    if (this.flickerT > 0) {
      this.flickerT -= dt;
      this.lampMesh.material.color.setScalar(Math.random() < 0.5 ? 0.35 : 1);
      if (this.flickerT <= 0) this.lampMesh.material.color.set(0xfffbea);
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
    for (const mo of this.monsters) {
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
    if (me.dead) {
      const mo = this.monsters[me.dead.m] || this.monsters[0];
      const k = Math.min(1, me.dead.t * 3);
      cam.position.set(me.x, me.y + 1.1 - me.dead.t * 0.25, me.z);
      const tgt = new THREE.Vector3(mo.x, C.POOL_Y + 1.9, mo.z);
      const ahead = cam.position.clone().add(new THREE.Vector3(dx, dy, dz));
      cam.lookAt(ahead.lerp(tgt, k));
    } else if (me.alive && this.camMode === 'fp') {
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
      cx = clamp(cx, -C.HALL_X + 0.3, (inTunnel ? C.TUNNEL_END : C.HALL_X) - 0.3);
      cy = clamp(cy, C.WATER_Y + 0.25, C.CEIL_Y - 0.3);
      if (cy < 0.15) [cx, cz] = collideXZ(this.world, cx, cz, 0.2, this.collapsed, true);
      cam.position.set(cx, cy, cz);
      cam.lookAt(tx + dx * 6, ty + dy * 6 - 0.2, tz + dz * 6);
    }
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const a = this.shake * 0.12;
      cam.position.x += (Math.random() - 0.5) * a;
      cam.position.y += (Math.random() - 0.5) * a;
    }
  }

  stop() {
    this.running = false;
    removeEventListener('resize', this.onResize);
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
