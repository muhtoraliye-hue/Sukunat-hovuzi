// O'yinchi, monstr, kalit va boshqa modellar (oddiy shakllardan)
import * as THREE from 'three';
import { glowTexture, textTexture } from './textures.js';

const M = (opts) => new THREE.MeshStandardMaterial(opts);

function limbPivot(w, h, d, mat) {
  const piv = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.y = -h / 2;
  piv.add(mesh);
  return { piv, mesh };
}

// ---------- O'yinchi (+z tomonga qaraydi) ----------
export function makePlayer(color) {
  const g = new THREE.Group();
  const cloth = M({ color, roughness: 0.75 });
  const skin = M({ color: 0xdcae86, roughness: 0.8 });
  const pants = M({ color: 0x2b2d36, roughness: 0.9 });
  const dark = M({ color: 0x15110e, roughness: 1 });
  const body = new THREE.Group();
  g.add(body);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.27), cloth);
  torso.position.y = 1.13;
  body.add(torso);
  const head = new THREE.Group();
  head.position.y = 1.6;
  body.add(head);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), skin));
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.178, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), dark);
  hair.rotation.x = -0.35;
  hair.position.y = 0.02;
  head.add(hair);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.02), dark);
    eye.position.set(s * 0.06, 0.01, 0.16);
    head.add(eye);
  }
  const legL = limbPivot(0.17, 0.84, 0.2, pants);
  const legR = limbPivot(0.17, 0.84, 0.2, pants);
  legL.piv.position.set(-0.11, 0.84, 0);
  legR.piv.position.set(0.11, 0.84, 0);
  const armL = limbPivot(0.13, 0.6, 0.14, cloth);
  const armR = limbPivot(0.13, 0.6, 0.14, cloth);
  armL.piv.position.set(-0.31, 1.38, 0);
  armR.piv.position.set(0.31, 1.38, 0);
  for (const a of [armL, armR]) {
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.12), skin);
    hand.position.y = -0.66;
    a.piv.add(hand);
  }
  body.add(legL.piv, legR.piv, armL.piv, armR.piv);
  g.userData = { body, head, legL: legL.piv, legR: legR.piv, armL: armL.piv, armR: armR.piv, mats: [cloth, skin, pants, dark] };
  return g;
}

// mode: 0 turish, 1 yurish, 2 yugurish, 3 havoda, 4 suvda, 5 tirmashish
export function posePlayer(m, phase, spd, mode, t) {
  const u = m.userData;
  const k = Math.min(1, spd / 5.5);
  let sw = Math.sin(phase) * (0.25 + k * 0.75) * (spd > 0.2 ? 1 : 0);
  u.legL.rotation.x = sw;
  u.legR.rotation.x = -sw;
  u.armL.rotation.x = -sw * 0.8;
  u.armR.rotation.x = sw * 0.8;
  u.armL.rotation.z = u.armR.rotation.z = 0;
  u.body.position.y = Math.abs(Math.sin(phase)) * 0.05 * k;
  u.body.rotation.x = k * 0.12;
  u.head.rotation.x = 0;
  if (mode === 3) {
    u.legL.rotation.x = -0.7;
    u.legR.rotation.x = 0.35;
    u.armL.rotation.x = u.armR.rotation.x = -2.4;
    u.armL.rotation.z = -0.25;
    u.armR.rotation.z = 0.25;
  } else if (mode === 5) {
    const c = Math.sin(t * 14) * 0.3;
    u.armL.rotation.x = -2.8 + c;
    u.armR.rotation.x = -2.8 - c;
    u.legL.rotation.x = -0.9;
    u.legR.rotation.x = 0.2;
    u.body.rotation.x = 0.35;
  } else if (mode === 4) {
    // suvda: qo'llar biroz ko'tarilgan, sekin
    u.armL.rotation.z = -0.5;
    u.armR.rotation.z = 0.5;
  } else if (mode === 0) {
    u.body.position.y = Math.sin(t * 2) * 0.008;
  }
}

// ---------- Monstr: ko'r, egilib to'rt oyoqda yuradi ----------
export function makeMonster() {
  const g = new THREE.Group();
  const skin = M({ color: 0x5c6357, roughness: 0.45, metalness: 0.05 });
  const skinDark = M({ color: 0x353a32, roughness: 0.7 });
  const mouthM = M({ color: 0x1a0505, roughness: 1 });
  const toothM = M({ color: 0xd8cfb2, roughness: 0.35 });
  const body = new THREE.Group();
  body.position.y = 1.05;
  g.add(body);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 14), skin);
  torso.scale.set(0.78, 0.62, 1.3);
  torso.rotation.x = -0.18;
  body.add(torso);
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 10), skin);
  hump.position.set(0, 0.18, 0.25);
  hump.scale.set(1, 0.8, 1.1);
  body.add(hump);
  for (let i = 0; i < 8; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), skinDark);
    b.position.set(0, 0.3 + Math.sin((i / 7) * Math.PI) * 0.16, -0.62 + i * 0.16);
    body.add(b);
  }
  // qovurg'alar
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.018, 4, 10, Math.PI * 0.55), skinDark);
      rib.position.set(s * 0.06, 0.02, -0.15 + i * 0.13);
      rib.rotation.set(0, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? -0.3 : 0.3);
      body.add(rib);
    }
  }
  const neck = new THREE.Group();
  neck.position.set(0, 0.2, 0.6);
  body.add(neck);
  const neckM = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.5, 10), skin);
  neckM.rotation.x = Math.PI / 2 - 0.45;
  neckM.position.set(0, 0.08, 0.2);
  neck.add(neckM);
  const head = new THREE.Group();
  head.position.set(0, 0.17, 0.46);
  neck.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), skin);
  skull.scale.set(0.85, 0.92, 1.18);
  head.add(skull);
  // ko'z o'rnida faqat bitib ketgan teri
  for (const s of [-1, 1]) {
    const scar = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), skinDark);
    scar.scale.set(1.4, 0.3, 0.5);
    scar.position.set(s * 0.1, 0.07, 0.26);
    head.add(scar);
  }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 8), mouthM);
  mouth.scale.set(1.0, 0.5, 0.6);
  mouth.position.set(0, -0.1, 0.19);
  head.add(mouth);
  const toothGeo = new THREE.ConeGeometry(0.018, 0.08, 5);
  for (let i = 0; i < 8; i++) {
    const tt = new THREE.Mesh(toothGeo, toothM);
    const a = (i / 7 - 0.5) * 2.2;
    tt.position.set(Math.sin(a) * 0.14, -0.08, 0.2 + Math.cos(a) * 0.08);
    tt.rotation.x = Math.PI;
    head.add(tt);
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.11, 0.02);
  head.add(jaw);
  const jawM = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin);
  jawM.scale.set(0.85, 0.5, 1.15);
  jawM.position.set(0, 0.0, 0.1);
  jaw.add(jawM);
  for (let i = 0; i < 7; i++) {
    const tt = new THREE.Mesh(toothGeo, toothM);
    const a = (i / 6 - 0.5) * 2.0;
    tt.position.set(Math.sin(a) * 0.13, 0.02, 0.12 + Math.cos(a) * 0.1);
    jaw.add(tt);
  }
  const limb = (len1, len2, r) => {
    const upper = new THREE.Group();
    const um = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.7, len1, 8), skin);
    um.position.y = -len1 / 2;
    upper.add(um);
    const lower = new THREE.Group();
    lower.position.y = -len1;
    upper.add(lower);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(r * 0.85, 8, 6), skin);
    lower.add(knob);
    const lm = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r * 0.45, len2, 8), skin);
    lm.position.y = -len2 / 2;
    lower.add(lm);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(r * 2.4, 0.05, r * 3), skinDark);
    hand.position.set(0, -len2, 0.06);
    lower.add(hand);
    for (let c = -1; c <= 1; c++) {
      const claw = new THREE.Mesh(toothGeo, toothM);
      claw.rotation.x = Math.PI / 2;
      claw.position.set(c * r * 0.8, -len2, 0.06 + r * 1.8);
      lower.add(claw);
    }
    return { upper, lower };
  };
  const FL = limb(0.72, 0.78, 0.09), FR = limb(0.72, 0.78, 0.09);
  const HL = limb(0.55, 0.66, 0.11), HR = limb(0.55, 0.66, 0.11);
  FL.upper.position.set(-0.33, 0.12, 0.48);
  FR.upper.position.set(0.33, 0.12, 0.48);
  HL.upper.position.set(-0.3, -0.04, -0.55);
  HR.upper.position.set(0.3, -0.04, -0.55);
  FL.b = [-0.35, 0.3, 0]; FR.b = [-0.35, 0.3, Math.PI];
  HL.b = [-0.45, 0.75, Math.PI]; HR.b = [-0.45, 0.75, 0];
  body.add(FL.upper, FR.upper, HL.upper, HR.upper);
  g.userData = { body, neck, head, jaw, torso, limbs: [FL, FR, HL, HR] };
  g.scale.setScalar(1.15);
  return g;
}

// s: 0 uxlash, 1 sergak, 2 ov, 3 qidiruv, 4 qaytish, 5 patrul, 6 yeyish
export function poseMonster(m, t, phase, spd, s) {
  const u = m.userData;
  const walk = Math.min(1, spd / 2.5);
  const run = Math.min(1, spd / 12);
  const amp = 0.22 + run * 0.6;
  for (const L of u.limbs) {
    const p = phase + L.b[2];
    L.upper.rotation.x = L.b[0] + Math.sin(p) * amp * walk;
    L.lower.rotation.x = L.b[1] + Math.max(0, Math.cos(p)) * 0.55 * walk;
  }
  const breath = Math.sin(t * (s === 0 ? 1.3 : 2.6)) * 0.025;
  u.torso.scale.y = 0.62 + breath;
  u.body.position.y = 1.05 - run * 0.2 + Math.abs(Math.sin(phase)) * 0.06 * walk + (s === 0 ? -0.12 : 0);
  u.body.rotation.x = run * 0.22;
  u.body.rotation.z = Math.sin(phase) * 0.05 * walk;
  let nx = 0.15, hy = 0, hz = 0, jaw = 0.08;
  switch (s) {
    case 0: nx = 0.55; jaw = 0.02; hy = Math.sin(t * 0.4) * 0.15; break;
    case 1: nx = -0.55; hz = Math.sin(t * 40) * 0.12; jaw = 0.75; break;
    case 2: nx = 0.05; jaw = 0.4 + Math.sin(t * 18) * 0.12; hy = Math.sin(t * 9) * 0.05; break;
    case 3: nx = 0.2 + Math.sin(t * 1.7) * 0.15; hy = Math.sin(t * 1.1) * 0.7; hz = Math.sin(t * 0.8) * 0.35; jaw = 0.12; break;
    case 4: nx = 0.3; hy = Math.sin(t * 0.7) * 0.3; jaw = 0.05; break;
    case 5: nx = 0.18 + Math.sin(t * 1.3) * 0.1; hy = Math.sin(t * 0.9) * 0.55; hz = Math.sin(t * 0.6) * 0.25; jaw = 0.15; break;
    case 6: nx = 0.75; jaw = 0.25 + Math.abs(Math.sin(t * 10)) * 0.55; hz = Math.sin(t * 13) * 0.1; break;
  }
  u.neck.rotation.x += (nx - u.neck.rotation.x) * 0.15;
  u.head.rotation.y += (hy - u.head.rotation.y) * 0.15;
  u.head.rotation.z += (hz - u.head.rotation.z) * 0.25;
  u.jaw.rotation.x += (jaw - u.jaw.rotation.x) * 0.3;
}

// ---------- Kalit ----------
let _glow;
export function makeKey() {
  _glow ||= glowTexture('255,190,70');
  const g = new THREE.Group();
  const gold = M({ color: 0xffc23a, emissive: 0xff8a00, emissiveIntensity: 0.7, metalness: 0.7, roughness: 0.3 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 8, 20), gold);
  ring.position.y = 0.2;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.05), gold);
  shaft.position.y = -0.07;
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.05), gold);
  t1.position.set(0.06, -0.22, 0);
  const t2 = t1.clone();
  t2.position.y = -0.14;
  g.add(ring, shaft, t1, t2);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: _glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.85 }));
  glow.scale.set(1.5, 1.5, 1);
  g.add(glow);
  return g;
}

export function makePile() {
  const g = new THREE.Group();
  const mat = M({ color: 0x77736a, roughness: 0.95 });
  const geo = new THREE.DodecahedronGeometry(0.11, 0);
  const pos = [[0, 0.08, 0], [0.16, 0.07, 0.05], [-0.13, 0.07, 0.08], [0.03, 0.07, -0.15], [0.05, 0.2, 0.02]];
  for (const [x, y, z] of pos) {
    const s = new THREE.Mesh(geo, mat);
    s.position.set(x, y, z);
    s.rotation.set(x * 9, z * 7, y * 5);
    g.add(s);
  }
  return g;
}

export function makeStone() {
  return new THREE.Mesh(new THREE.DodecahedronGeometry(0.1, 0), M({ color: 0x77736a, roughness: 0.95 }));
}

export function makeNameTag(name, color) {
  const tex = textTexture(name, { font: 'bold 52px system-ui, sans-serif', color, w: 384, h: 96, strokeW: 10 });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  sp.scale.set(1.5, 0.375, 1);
  sp.position.y = 2.05;
  sp.renderOrder = 10;
  return sp;
}
