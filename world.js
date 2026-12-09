// SUKUNAT — umumiy dunyo (server va brauzer ikkalasi ishlatadi)
// Koordinatalar metrda. Platforma usti y=0, hovuz tubi y=POOL_Y, suv yuzasi y=WATER_Y.

export const C = {
  HALL_X: 27,          // zalning yarim kengligi
  Z_START: 58,         // boshlanish devori
  START_EDGE: 45,      // boshlanish quruq poli shu yerdan boshlanadi
  COLS: 9,
  ROWS: 22,
  SPACING: 5.2,        // platformalar orasidagi markaz masofa
  FIRST_ROW_Z: 41,
  WATER_Y: -0.38,
  POOL_Y: -1.0,
  CEIL_Y: 9,
  PLAYER_R: 0.32,
  GRAVITY: 22,
  JUMP_V: 7.6,
  RUN: 5.6,
  WALK: 2.4,
  WADE: 2.0,
  MON_R: 0.45,
  MON_RUN: 13,         // "shamol tezligida"
  MON_SEARCH: 3.4,
  MON_WALK: 2.3,
  MON_PATROL: 2.8,
  CATCH_R: 1.45,
  STONES: 3,
  LEVELS: 10,
  MAX_PLAYERS: 4,
  LAIR_X: 33,
  TUNNEL_END: 39,
  TUNNEL_HALF: 3.6,
  DOOR_HALF: 2.2,
  STONE_G: 18,
  CRACK_TIME: 1.5,     // yoriq platforma necha soniyada cho'kadi
  RESTORE_TIME: 9,
};
C.LAST_ROW_Z = C.FIRST_ROW_Z - (C.ROWS - 1) * C.SPACING;
C.EXIT_EDGE = C.LAST_ROW_Z - 1.6 - 2.4;
C.Z_END = C.EXIT_EDGE - 12;
C.LAIR_Z = (C.FIRST_ROW_Z + C.LAST_ROW_Z) / 2;
export const ICE_Y = -0.3; // muz xaritasida muz yuzasi (suvdan biroz baland)
export const CODE_LEVELS = [3, 5, 7, 9]; // eshik kodli qulf bilan

// Shovqin radiuslari (monstr shu masofadan eshitadi)
export const NOISE = {
  splash: 90,   // suvga tushish (katta zalning deyarli hamma joyidan eshitiladi)
  hop: 28,      // suvda sakrash
  wade: 24,     // suvda yurish
  climb: 22,    // suvdan chiqish
  land: 7,      // platformaga qattiq tushish
  run: 4.5,     // platformada yugurish
  stone: 45,    // tosh suvga tushdi
  stoneDry: 14, // tosh platformaga tushdi
  collapse: 60, // platforma cho'kdi
  door: 120,    // eshik ochildi
  click: 5,     // fonarikni yoqish/o'chirish
  voice: 16,    // ratsiyada gapirish
  gate: 40,     // yashirin xona panjarasi ochildi
  rescue: 30,   // do'st qafasdan qutqarildi
  siren: 999,   // tasodifiy hodisa: sirena (hamma monstr eshitadi)
  ice: 13,      // muz ustida yurish (chirsillaydi)
  iceRun: 26,   // muz ustida yugurish
  icebreak: 60, // muz sindi
  stoneIce: 35, // tosh muzga tushdi
  codebad: 70,  // noto'g'ri kod — qulf chinqiradi
};
export const CLIENT_NOISES = ['splash', 'hop', 'wade', 'climb', 'land', 'run', 'click', 'ice', 'iceRun'];
export const WATER_NOISES = ['splash', 'hop', 'wade', 'climb', 'stone', 'collapse'];

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const colX = (c, cols = C.COLS) => (c - (cols - 1) / 2) * C.SPACING;
export const rowZ = (r) => C.FIRST_ROW_Z - r * C.SPACING;

// Xaritalar: har bosqichda boshqa joy
export const MAPS = [
  { id: 'hovuz', name: 'Hovuz zali', hx: 27, cols: 9, ceil: 9, fill: 0 },
  { id: 'yertola', name: "Yerto'la", hx: 19, cols: 7, ceil: 5.2, fill: 0.04 },
  { id: 'tunnel', name: 'Kanalizatsiya tunneli', hx: 9.5, cols: 3, ceil: 6, fill: 0.2 },
  { id: 'muz', name: 'Muz hovuz', hx: 22, cols: 7, ceil: 8, fill: -0.06, ice: true },
];
const LEVEL_MAPS = ['hovuz', 'yertola', 'tunnel', 'muz', 'hovuz', 'yertola', 'muz', 'tunnel', 'muz', 'hovuz'];
export const mapForLevel = (L) => MAPS.find((m) => m.id === LEVEL_MAPS[(Math.max(1, Math.min(C.LEVELS, L | 0 || 1)) - 1)]) || MAPS[0];

// Bosqichga qarab xarita qiyinlashadi
export function levelInfo(level) {
  const L = Math.max(1, Math.min(C.LEVELS, level | 0 || 1));
  return {
    L,
    fill: 0.42 - (L - 1) * 0.015,           // bo'sh joylar ko'payadi
    crack: 0.22 + (L - 1) * 0.025,          // yoriq platformalar ko'payadi
    shrink: (L - 1) * 0.04,                 // platformalar kichrayadi
    keys: L <= 3 ? 3 : L <= 7 ? 4 : 5,
    monsters: L <= 3 ? 2 : L <= 7 ? 3 : 4,
    piles: 3 + (L >= 5 ? 1 : 0) + (L >= 8 ? 1 : 0),
  };
}

export function generateWorld(seed, level = 1) {
  const R = rng(seed);
  const LV = levelInfo(level);
  const MP = mapForLevel(LV.L);
  const COLS = MP.cols, HX = MP.hx;
  const fill = LV.fill + MP.fill;
  // 1) Kafolatlangan yo'l: boshlanishdan chiqishgacha (faqat oldinga yoki yonga)
  const onPath = new Set();
  let c = Math.floor(R() * COLS);
  for (let r = 0; r < C.ROWS; r++) {
    onPath.add(r * COLS + c);
    const side = R() < 0.5 ? 1 + Math.floor(R() * 2) : 0;
    const dir = R() < 0.5 ? -1 : 1;
    for (let s = 0; s < side; s++) {
      const nc = c + dir;
      if (nc < 0 || nc >= COLS) break;
      c = nc;
      onPath.add(r * COLS + c);
    }
  }
  // 2) Platformalar
  const platforms = [];
  const empty = [];
  for (let r = 0; r < C.ROWS; r++) {
    for (let cc = 0; cc < COLS; cc++) {
      const path = onPath.has(r * COLS + cc);
      const roll = R();
      if (!path && roll > fill) { empty.push([cc, r]); continue; }
      const size = path ? 3.0 - LV.shrink + R() * 0.4 : 2.5 - LV.shrink * 0.7 + R() * 0.9;
      const w = size + (R() - 0.5) * 0.3;
      const d = size + (R() - 0.5) * 0.3;
      const jit = path ? 0.5 : 0.7;
      const x = colX(cc, COLS) + (R() - 0.5) * jit;
      const z = rowZ(r) + (R() - 0.5) * jit;
      const cracked = !path && r >= 1 && R() < LV.crack;
      platforms.push({ i: platforms.length, r, c: cc, x, z, w, d, path, cracked });
    }
  }
  // 3) Kalitlar — har biri xaritaning turli qismida
  const used = new Set();
  const keys = [];
  const bands = [];
  const b0 = 2, b1 = C.ROWS - 2, bw = (b1 - b0) / LV.keys;
  for (let k = 0; k < LV.keys; k++) bands.push([Math.round(b0 + k * bw), Math.round(b0 + (k + 1) * bw)]);
  for (const [a, b] of bands) {
    const inBand = (p) => p.r >= a && p.r < b && !used.has(p.i);
    let cand = platforms.filter((p) => inBand(p) && !p.path && !p.cracked);
    if (!cand.length) cand = platforms.filter((p) => inBand(p) && !p.cracked);
    if (!cand.length) cand = platforms.filter((p) => !used.has(p.i) && !p.cracked && p.r > 0);
    const p = cand[Math.floor(R() * cand.length)];
    used.add(p.i);
    keys.push({ x: p.x, z: p.z, pi: p.i });
  }
  // 4) Tosh uyumlari (+2 tosh)
  const piles = [];
  for (let k = 0; k < LV.piles; k++) {
    const cand = platforms.filter((p) => !used.has(p.i) && !p.cracked && p.r >= 1 && p.r <= C.ROWS - 2);
    if (!cand.length) break;
    const p = cand[Math.floor(R() * cand.length)];
    used.add(p.i);
    piles.push({ x: p.x + (R() - 0.5) * 0.8, z: p.z + (R() - 0.5) * 0.8, pi: p.i });
  }
  // 5) Ustunlar: xaritaga qarab
  const pillars = [];
  if (MP.id === 'hovuz') {
    // suvda devor yonida + quruq pollarda
    const px = HX - 2;
    for (let z = rowZ(0) - C.SPACING / 2; z > C.LAST_ROW_Z; z -= C.SPACING * 2) {
      pillars.push({ x: -px, z, r: 0.85 });
      if (Math.abs(z - C.LAIR_Z) > 6) pillars.push({ x: px, z, r: 0.85 });
    }
    for (const x of [-12, 12]) {
      pillars.push({ x, z: 51.5, r: 0.85 });
      pillars.push({ x, z: C.EXIT_EDGE - 6, r: 0.85 });
    }
  } else if (MP.id === 'yertola') {
    // yerto'la: bo'sh joylarda beton ustunlar (monstrlar aylanib o'tadi)
    for (const [cc, r] of empty) {
      if (r < 1 || r > C.ROWS - 2 || R() > 0.45) continue;
      const z = rowZ(r);
      if (cc === COLS - 1 && Math.abs(z - C.LAIR_Z) < 7) continue;
      pillars.push({ x: colX(cc, COLS), z, r: 0.7, sq: 1 });
    }
    for (const x of [-8, 8]) {
      pillars.push({ x, z: 51.5, r: 0.7, sq: 1 });
      pillars.push({ x, z: C.EXIT_EDGE - 6, r: 0.7, sq: 1 });
    }
  }
  const LX = HX + 6;
  const monsters = [
    { x: LX, z: C.LAIR_Z - 1.5 },
    { x: LX + 2.6, z: C.LAIR_Z + 1.5 },
    { x: LX + 4.6, z: C.LAIR_Z - 1.4 },
    { x: LX + 1.4, z: C.LAIR_Z + 2.3 },
  ].slice(0, LV.monsters).map((m, i) => ({
    ...m,
    // 4-5: Ko'ruvchi; 6-7: Taqlidchi; 8-10: ikkalasi
    kind: i === 2 && LV.L >= 4 ? (LV.L === 6 || LV.L === 7 ? 'mimic' : 'seer') : i === 3 ? 'mimic' : 'blind',
  }));
  const spawns = [-3, -1, 1, 3].map((x) => ({ x, z: 52 }));

  // 6) Fonarik batareyalari
  const batteries = [];
  const nb = 2 + Math.floor(LV.L / 3);
  for (let k = 0; k < nb; k++) {
    const cand = platforms.filter((p) => !used.has(p.i) && !p.cracked && p.r >= 1 && p.r <= C.ROWS - 2);
    if (!cand.length) break;
    const p = cand[Math.floor(R() * cand.length)];
    used.add(p.i);
    batteries.push({ x: p.x + (R() - 0.5) * 0.8, z: p.z + (R() - 0.5) * 0.8, pi: p.i });
  }

  // 7) Yashirinish kabinalari (ichida jim turgan odamni monstr sezmaydi)
  const cabins = [];
  const nc = 3 + Math.floor(LV.L / 3);
  for (let k = 0; k < nc; k++) {
    const ok = (p, m) => !used.has(p.i) && !p.cracked && Math.min(p.w, p.d) >= m && p.r >= 1 && p.r <= C.ROWS - 2;
    let cand = platforms.filter((p) => ok(p, 2.7) && !p.path);
    if (!cand.length) cand = platforms.filter((p) => ok(p, 2.5)); // kichik xaritalarda yo'l platformasiga ham
    if (!cand.length) break;
    const p = cand[Math.floor(R() * cand.length)];
    used.add(p.i);
    cabins.push({ x: p.x, z: p.z, rot: Math.floor(R() * 4), pi: p.i });
  }
  const solids = [];
  for (const c of cabins) {
    const a = (c.rot * Math.PI) / 2, cs = Math.round(Math.cos(a)), sn = Math.round(Math.sin(a));
    for (const [lx, lz, hw, hd] of [[0, -0.62, 0.68, 0.06], [-0.62, 0, 0.06, 0.68], [0.62, 0, 0.06, 0.68]]) {
      const swap = c.rot % 2 === 1;
      solids.push({ x: c.x + lx * cs + lz * sn, z: c.z - lx * sn + lz * cs, hw: swap ? hd : hw, hd: swap ? hw : hd });
    }
  }

  // 8) Yashirin xona: chap devordagi arkalardan biri, kumush kalit bilan ochiladi
  const alcoves = [rowZ(3), rowZ(8), rowZ(13), rowZ(18)];
  const sz = alcoves[Math.floor(R() * alcoves.length)];
  let kc = platforms.filter((p) => !used.has(p.i) && !p.cracked && p.r >= 2 && p.r <= C.ROWS - 3 && Math.abs(p.z - sz) > 15);
  if (!kc.length) kc = platforms.filter((p) => !used.has(p.i) && !p.cracked);
  if (!kc.length) kc = platforms.filter((p) => !p.cracked && p.r > 0);
  const kp = kc[Math.floor(R() * kc.length)];
  used.add(kp.i);
  const SX = -HX - 1.5;
  const secret = {
    z: sz,
    key: { x: kp.x, z: kp.z, pi: kp.i },
    items: [
      { t: 'bat', x: SX - 0.7, z: sz - 1.5 },
      { t: 'bat', x: SX - 0.7, z: sz + 1.5 },
      { t: 'stone', x: SX + 0.6, z: sz - 1.6 },
      { t: 'stone', x: SX + 0.6, z: sz + 1.6 },
      { t: 'amulet', x: SX - 0.9, z: sz },
    ],
  };

  // 9) Muz xarita: muz plitalari (ba'zilari yupqa — ustida tursang sinadi)
  let ice = null;
  if (MP.ice) {
    const IR = rng(seed ^ 0x2c1b3c6d);
    const cs = 2.6, x0 = -HX, z0 = C.EXIT_EDGE;
    const nx = Math.ceil((2 * HX) / cs), nz = Math.ceil((C.START_EDGE - C.EXIT_EDGE) / cs);
    const weak = new Uint8Array(nx * nz);
    for (let i = 0; i < weak.length; i++) weak[i] = IR() < 0.13 + LV.L * 0.004 ? 1 : 0;
    ice = { cs, x0, z0, nx, nz, weak };
  }

  // 10) Kodli qulf: 4 raqam devorlarga yozilgan (faqat fonarik bilan ko'rinadi)
  let code = null;
  if (CODE_LEVELS.includes(LV.L)) {
    const CR = rng(seed ^ 0x5bd1e995);
    const digits = [0, 1, 2, 3].map(() => Math.floor(CR() * 10));
    const span = C.START_EDGE - C.EXIT_EDGE - 16;
    const spots = [];
    for (let i = 0; i < 4; i++) {
      let spot = null;
      for (let t = 0; t < 20 && !spot; t++) {
        const z = C.START_EDGE - 8 - (i + 0.15 + CR() * 0.7) * (span / 4);
        const side = CR() < 0.5 ? -1 : 1;
        if (side < 0 && alcoves.some((a) => Math.abs(a - z) < 3.6)) continue;
        if (side > 0 && Math.abs(z - C.LAIR_Z) < 6) continue;
        spot = { i, x: side * (HX - 0.04), z, side };
      }
      spots.push(spot || { i, x: -(HX - 0.04), z: C.START_EDGE - 10 - i * 20, side: -1 });
    }
    code = { digits, spots };
  }

  return {
    seed, level: LV.L, platforms, keys, piles, pillars, monsters, spawns, batteries, cabins, solids, secret, alcoves,
    secretOpen: false, lair: { x: LX, z: C.LAIR_Z },
    map: MP.id, mapName: MP.name, hx: HX, te: HX + 12, ceil: MP.ceil, cols: COLS,
    ice, iceBroken: new Set(), code,
  };
}

// Muz plitasi raqami (yo'q bo'lsa -1)
export function iceIndex(world, x, z) {
  const I = world.ice;
  if (!I || x > world.hx) return -1;
  const ix = Math.floor((x - I.x0) / I.cs), iz = Math.floor((z - I.z0) / I.cs);
  if (ix < 0 || iz < 0 || ix >= I.nx || iz >= I.nz) return -1;
  return iz * I.nx + ix;
}

export function iceIntact(world, x, z) {
  const i = iceIndex(world, x, z);
  return i >= 0 && !world.iceBroken.has(i);
}

export function isDryFloor(x, z) {
  return z >= C.START_EDGE || z <= C.EXIT_EDGE;
}

export function platformAt(world, x, z, collapsed, margin = 0.15) {
  const ps = world.platforms;
  for (let i = 0; i < ps.length; i++) {
    if (collapsed && collapsed[i]) continue;
    const p = ps[i];
    if (Math.abs(x - p.x) <= p.w / 2 + margin && Math.abs(z - p.z) <= p.d / 2 + margin) return i;
  }
  return -1;
}

export function inCabin(world, x, z) {
  for (const c of world.cabins || []) if (Math.abs(x - c.x) < 0.5 && Math.abs(z - c.z) < 0.5) return true;
  return false;
}

export function inSecretRoom(world, x, z) {
  return !!world.secretOpen && x < -world.hx + 0.15 && Math.abs(z - world.secret.z) <= 2.4;
}

// Oyoq ostidagi qattiq yuza balandligi
export function groundAt(world, x, z, collapsed) {
  if (x <= world.hx && isDryFloor(x, z)) return 0;
  if (inSecretRoom(world, x, z)) return 0;
  if (platformAt(world, x, z, collapsed) >= 0) return 0;
  return world.ice && iceIntact(world, x, z) ? ICE_Y : C.POOL_Y;
}

// Doirani (x,z,r) devorlar, ustunlar va (walls=true bo'lsa) platforma yon tomonlaridan itarib chiqaradi
export function collideXZ(world, x, z, r, collapsed, walls, top = false) {
  const lz = world.lair.z, HX = world.hx, TE = world.te;
  const band = C.TUNNEL_HALF - r;
  // Zal chegaralari + monstr tunneli
  if (x > HX - r) {
    const inBand = Math.abs(z - lz) <= band && z < C.START_EDGE && z > C.EXIT_EDGE;
    if (x > HX && !inBand) {
      z = Math.max(lz - band, Math.min(lz + band, z));
    } else if (!inBand) {
      x = HX - r;
    }
    if (x > TE - r) x = TE - r;
  }
  if (x < -HX + r) {
    const sec = world.secretOpen && !walls ? world.secret : null;
    if (sec && Math.abs(z - sec.z) <= 2.35 - r) {
      if (x < -HX - 2.9 + r) x = -HX - 2.9 + r; // yashirin xona ichida
    } else if (sec && x < -HX) {
      z = Math.max(sec.z - 2.35 + r, Math.min(sec.z + 2.35 - r, z));
      if (x < -HX - 2.9 + r) x = -HX - 2.9 + r;
    } else x = -HX + r;
  }
  if (z > C.Z_START - r) z = C.Z_START - r;
  if (z < C.Z_END + r) z = C.Z_END + r;
  // Ustunlar
  for (const p of world.pillars) {
    const dx = x - p.x, dz = z - p.z;
    const rr = p.r + r;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr) {
      const d = Math.sqrt(d2) || 0.0001;
      x = p.x + (dx / d) * rr;
      z = p.z + (dz / d) * rr;
    }
  }
  if (top && world.solids) {
    for (const b of world.solids) {
      const hx = b.hw + r, hz = b.hd + r;
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
        const px = hx - Math.abs(dx), pz = hz - Math.abs(dz);
        if (px < pz) x = b.x + (dx >= 0 ? hx : -hx);
        else z = b.z + (dz >= 0 ? hz : -hz);
      }
    }
  }
  if (walls) {
    if (x <= HX) {
      if (z > C.START_EDGE - r) z = C.START_EDGE - r;
      if (z < C.EXIT_EDGE + r) z = C.EXIT_EDGE + r;
    }
    const ps = world.platforms;
    for (let i = 0; i < ps.length; i++) {
      if (collapsed && collapsed[i]) continue;
      const p = ps[i];
      const hx = p.w / 2 + r, hz = p.d / 2 + r;
      const dx = x - p.x, dz = z - p.z;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
        const px = hx - Math.abs(dx), pz = hz - Math.abs(dz);
        if (px < pz) x = p.x + (dx >= 0 ? hx : -hx);
        else z = p.z + (dz >= 0 ? hz : -hz);
      }
    }
  }
  return [x, z];
}

// Monstr uchun: bu nuqta to'siqmi? (platformalarsiz — ular alohida belgilanadi)
export function staticBlocked(world, x, z, r) {
  if (x < -world.hx + r) return true;
  if (z < C.EXIT_EDGE + r || z > C.START_EDGE - r) return true;
  if (x > world.hx - r) {
    if (Math.abs(z - world.lair.z) > C.TUNNEL_HALF - r) return true;
    if (x > world.te - r) return true;
  }
  for (const p of world.pillars) {
    const dx = x - p.x, dz = z - p.z, rr = p.r + r;
    if (dx * dx + dz * dz < rr * rr) return true;
  }
  return false;
}
