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
export function makePlayer(color, hat) {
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
  if (hat) addHat(g, hat);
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

// ---------- Monstr: ko'r, gorilladek bukchaygan, uzun qo'lli, ho'l qora teri ----------
// kind: 'blind' — ko'r (qizil ko'zlar), 'seer' — Ko'ruvchi (oqish teri, bitta katta ko'z, uzunroq)
export function makeMonster(kind = 'blind') {
  const seer = kind === 'seer';
  const g = new THREE.Group();
  const skin = seer ? M({ color: 0x9c978a, roughness: 0.5, metalness: 0.05 }) : M({ color: 0x272622, roughness: 0.32, metalness: 0.12 });   // ho'l, yaltiroq teri
  const bone = M({ color: 0x45423a, roughness: 0.6 });
  const mouthM = M({ color: 0x3a0606, roughness: 0.9 });
  const toothM = M({ color: 0xe6dfc6, roughness: 0.3 });
  const body = new THREE.Group();
  body.position.y = 1.32;
  g.add(body);
  // ko'krak va yelkalar (katta), bel va son (kichik)
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 16), skin);
  torso.scale.set(1.05, 0.8, 0.85);
  torso.position.set(0, 0.15, 0.22);
  torso.rotation.x = -0.35;
  body.add(torso);
  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), skin);
  hips.scale.set(0.85, 0.72, 1.0);
  hips.position.set(0, -0.12, -0.45);
  body.add(hips);
  for (const sx of [-1, 1]) {
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 10), skin);
    sh.position.set(sx * 0.42, 0.28, 0.36);
    body.add(sh);
  }
  // umurtqa: teri ostidan bo'rtib chiqqan suyaklar
  const vGeo = new THREE.SphereGeometry(0.06, 8, 6);
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const v = new THREE.Mesh(vGeo, bone);
    v.scale.set(1.3, 0.6, 1.0);
    v.position.set(0, 0.2 + Math.sin(t * Math.PI) * 0.33, -0.75 + t * 1.25);
    body.add(v);
  }
  // qovurg'alar
  for (let i = 0; i < 5; i++) {
    for (const sx of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.016, 4, 12, Math.PI * 0.5), bone);
      rib.position.set(sx * 0.03, 0.12, 0.0 + i * 0.12);
      rib.rotation.set(0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, sx > 0 ? -0.25 : 0.25);
      body.add(rib);
    }
  }
  // bo'yin va bosh — yelkadan pastga osilib turadi
  const neck = new THREE.Group();
  neck.position.set(0, 0.22, 0.68);
  body.add(neck);
  const neckM = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.42, 10), skin);
  neckM.rotation.x = Math.PI / 2 + 0.5;
  neckM.position.set(0, -0.06, 0.15);
  neck.add(neckM);
  const head = new THREE.Group();
  head.position.set(0, -0.12, 0.38);
  neck.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), skin);
  skull.scale.set(0.8, 0.82, 1.35);
  head.add(skull);
  // ko'zlar: qorong'ida qizil yonib turadi (lekin ko'rmaydi — faqat eshitadi)
  _redGlow ||= glowTexture('255,40,20');
  _seerGlow ||= glowTexture('255,240,190');
  const eyeMat = new THREE.MeshBasicMaterial({ color: seer ? 0xfff3b8 : 0xff2a14, transparent: true, opacity: 1, fog: false });
  const eyeGlowMat = new THREE.SpriteMaterial({ map: seer ? _seerGlow : _redGlow, color: seer ? 0xfff0c0 : 0xff3018, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 1, fog: false });
  const eyeGlows = [];
  if (seer) {
    // Ko'ruvchi: peshonasida bitta katta ko'z
    const pit = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), M({ color: 0x0c0c0a, roughness: 1 }));
    pit.scale.set(1.2, 0.9, 0.5);
    pit.position.set(0, 0.12, 0.27);
    head.add(pit);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), eyeMat);
    eye.position.set(0, 0.12, 0.3);
    head.add(eye);
    const gl = new THREE.Sprite(eyeGlowMat);
    gl.position.set(0, 0.12, 0.36);
    gl.scale.set(0.7, 0.7, 1);
    head.add(gl);
    eyeGlows.push(gl);
  }
  for (const sx of seer ? [] : [-1, 1]) {
    const pit = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), M({ color: 0x0c0c0a, roughness: 1 }));
    pit.scale.set(1.5, 0.6, 0.5);
    pit.position.set(sx * 0.1, 0.08, 0.27);
    head.add(pit);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), eyeMat);
    eye.position.set(sx * 0.1, 0.085, 0.295);
    head.add(eye);
    const gl = new THREE.Sprite(eyeGlowMat);
    gl.position.set(sx * 0.1, 0.085, 0.33);
    gl.scale.set(0.42, 0.42, 1);
    head.add(gl);
    eyeGlows.push(gl);
  }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 8), mouthM);
  mouth.scale.set(0.95, 0.5, 0.85);
  mouth.position.set(0, -0.1, 0.16);
  head.add(mouth);
  const toothGeo = new THREE.ConeGeometry(0.02, 0.11, 5);
  for (let i = 0; i < 11; i++) {
    const tt = new THREE.Mesh(toothGeo, toothM);
    const a = (i / 10 - 0.5) * 2.4;
    tt.position.set(Math.sin(a) * 0.16, -0.08, 0.17 + Math.cos(a) * 0.15);
    tt.rotation.x = Math.PI;
    head.add(tt);
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.13, -0.02);
  head.add(jaw);
  const jawM = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin);
  jawM.scale.set(0.85, 0.65, 1.4);
  jawM.position.set(0, 0.0, 0.13);
  jaw.add(jawM);
  for (let i = 0; i < 9; i++) {
    const tt = new THREE.Mesh(toothGeo, toothM);
    const a = (i / 8 - 0.5) * 2.2;
    tt.position.set(Math.sin(a) * 0.15, 0.03, 0.14 + Math.cos(a) * 0.17);
    jaw.add(tt);
  }
  // oyoq-qo'llar: oldingilari uzun va yo'g'on (qo'llarda yuradi)
  const clawGeo = new THREE.ConeGeometry(0.022, 0.16, 5);
  const limb = (len1, len2, r, claws) => {
    const upper = new THREE.Group();
    const um = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.75, len1, 9), skin);
    um.position.y = -len1 / 2;
    upper.add(um);
    const lower = new THREE.Group();
    lower.position.y = -len1;
    upper.add(lower);
    lower.add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.85, 8, 6), skin));
    const lm = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r * 0.5, len2, 9), skin);
    lm.position.y = -len2 / 2;
    lower.add(lm);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(r * 2.6, 0.06, r * 2.4), skin);
    hand.position.set(0, -len2, 0.05);
    lower.add(hand);
    for (let c = 0; c < claws; c++) {
      const claw = new THREE.Mesh(clawGeo, toothM);
      claw.rotation.x = Math.PI / 2;
      claw.position.set((c - (claws - 1) / 2) * r * 0.7, -len2, 0.1 + r * 1.6);
      lower.add(claw);
    }
    return { upper, lower };
  };
  const FL = limb(0.8, 0.85, 0.12, 4), FR = limb(0.8, 0.85, 0.12, 4);
  const HL = limb(0.6, 0.7, 0.13, 3), HR = limb(0.6, 0.7, 0.13, 3);
  FL.upper.position.set(-0.52, 0.15, 0.42);
  FR.upper.position.set(0.52, 0.15, 0.42);
  HL.upper.position.set(-0.32, -0.2, -0.55);
  HR.upper.position.set(0.32, -0.2, -0.55);
  FL.b = [-0.55, 0.5, 0]; FR.b = [-0.55, 0.5, Math.PI];
  HL.b = [-0.6, 1.1, Math.PI]; HR.b = [-0.6, 1.1, 0];
  body.add(FL.upper, FR.upper, HL.upper, HR.upper);
  g.userData = { body, neck, head, jaw, torso, limbs: [FL, FR, HL, HR], bodyY: 1.32, torsoY: 0.8, eyeMat, eyeGlowMat, eyeGlows, seer };
  if (seer) g.scale.set(1.12, 1.5, 1.2);
  else g.scale.setScalar(1.3);
  return g;
}

// ---------- Kiyimlar (bosh kiyim / niqob) ----------
export const HATS = {
  none: { icon: '🙂', name: "Hech narsa" },
  cap: { icon: '🧢', name: 'Kepka', ach: 'tut' },
  helmet: { icon: '⛑', name: 'Kaska', ach: 'first' },
  phones: { icon: '🎧', name: 'Quloqchin', ach: 'hide' },
  gas: { icon: '😷', name: 'Gaz niqobi', ach: 'dry' },
  tophat: { icon: '🎩', name: 'Shlyapa', ach: 'savior' },
  bunny: { icon: '🐰', name: 'Quyon quloqlari', ach: 'lvl5' },
  mask: { icon: '🎭', name: 'Niqob', ach: 'secret' },
  crown: { icon: '👑', name: 'Toj', ach: 'final' },
  skull: { icon: '💀', name: 'Bosh suyagi', ach: 'hunter' },
  horns: { icon: '😈', name: 'Shayton shoxlari', stars: 25 },
  halo: { icon: '😇', name: 'Nur halqasi', stars: 25 },
};

export function addHat(model, hat) {
  const head = model.userData.head;
  if (!head || !hat || hat === 'none' || !HATS[hat]) return null;
  const g = new THREE.Group();
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  const dark = M({ color: 0x151515, roughness: 0.8 });
  switch (hat) {
    case 'cap': {
      const c = M({ color: 0x2a4f9a, roughness: 0.8 });
      mesh(new THREE.SphereGeometry(0.185, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), c, 0, 0.04, 0);
      mesh(new THREE.BoxGeometry(0.26, 0.02, 0.16), c, 0, 0.05, 0.2);
      break;
    }
    case 'helmet': {
      const c = M({ color: 0xf2c230, roughness: 0.4 });
      mesh(new THREE.SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), c, 0, 0.04, 0);
      mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 18), c, 0, 0.05, 0.01);
      mesh(new THREE.BoxGeometry(0.03, 0.05, 0.34), c, 0, 0.23, 0);
      break;
    }
    case 'phones': {
      const red = M({ color: 0xd23b2e, roughness: 0.5 });
      const band = mesh(new THREE.TorusGeometry(0.19, 0.022, 6, 16, Math.PI), dark, 0, 0.02, 0);
      band.rotation.y = Math.PI / 2;
      for (const sx of [-1, 1]) {
        const cup = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12), red, sx * 0.19, 0, 0);
        cup.rotation.z = Math.PI / 2;
      }
      break;
    }
    case 'gas': {
      const c = M({ color: 0x3b4a35, roughness: 0.7 });
      const sn = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.12, 12), c, 0, -0.06, 0.18);
      sn.rotation.x = Math.PI / 2;
      for (const sx of [-1, 1]) {
        const f = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 10), dark, sx * 0.1, -0.09, 0.15);
        f.rotation.set(Math.PI / 2, 0, sx * 0.6);
      }
      const glass = M({ color: 0x1d2a2a, roughness: 0.1, metalness: 0.6 });
      for (const sx of [-1, 1]) mesh(new THREE.SphereGeometry(0.045, 10, 8), glass, sx * 0.065, 0.02, 0.15);
      break;
    }
    case 'tophat': {
      mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.26, 16), dark, 0, 0.27, 0);
      mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 18), dark, 0, 0.14, 0);
      mesh(new THREE.CylinderGeometry(0.133, 0.133, 0.05, 16), M({ color: 0x9a1b1b }), 0, 0.17, 0);
      break;
    }
    case 'bunny': {
      const w = M({ color: 0xf2efe8, roughness: 0.8 });
      const pink = M({ color: 0xf0a3b5, roughness: 0.8 });
      for (const sx of [-1, 1]) {
        const e = mesh(new THREE.SphereGeometry(0.05, 10, 8), w, sx * 0.08, 0.32, -0.02);
        e.scale.set(1, 3.4, 0.6);
        e.rotation.z = -sx * 0.18;
        const inner = mesh(new THREE.SphereGeometry(0.03, 8, 6), pink, sx * 0.08, 0.32, 0.01);
        inner.scale.set(1, 3.6, 0.4);
        inner.rotation.z = -sx * 0.18;
      }
      break;
    }
    case 'mask':
    case 'skull': {
      const c = M({ color: hat === 'skull' ? 0xe8e0c8 : 0xf4f1ea, roughness: 0.5 });
      const face = mesh(new THREE.SphereGeometry(0.18, 14, 10, -Math.PI / 2, Math.PI, 0, Math.PI * 0.75), c, 0, 0.0, 0.015);
      face.scale.set(1, 1.05, 1);
      for (const sx of [-1, 1]) mesh(new THREE.SphereGeometry(hat === 'skull' ? 0.045 : 0.03, 8, 6), dark, sx * 0.065, 0.02, 0.16);
      if (hat === 'skull') mesh(new THREE.BoxGeometry(0.1, 0.02, 0.02), dark, 0, -0.08, 0.17);
      else {
        const red = M({ color: 0xb01c1c });
        mesh(new THREE.BoxGeometry(0.07, 0.015, 0.02), red, 0, -0.07, 0.17);
      }
      break;
    }
    case 'crown': {
      const gold = M({ color: 0xffc83a, metalness: 0.8, roughness: 0.25, emissive: 0x5a3c00, emissiveIntensity: 0.6 });
      mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 16, 1, true), gold, 0, 0.17, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        mesh(new THREE.ConeGeometry(0.035, 0.09, 6), gold, Math.sin(a) * 0.16, 0.25, Math.cos(a) * 0.16);
      }
      break;
    }
    case 'horns': {
      const red = M({ color: 0xa3161a, roughness: 0.35, emissive: 0x3a0000, emissiveIntensity: 0.5 });
      for (const sx of [-1, 1]) {
        const h = mesh(new THREE.ConeGeometry(0.045, 0.2, 10), red, sx * 0.11, 0.2, 0.03);
        h.rotation.z = -sx * 0.45;
      }
      break;
    }
    case 'halo': {
      const hm = new THREE.MeshBasicMaterial({ color: 0xffe9a0, fog: false });
      const ring = mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 28), hm, 0, 0.3, 0);
      ring.rotation.x = Math.PI / 2;
      break;
    }
  }
  head.add(g);
  model.userData.hat = g;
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
  const breath = Math.sin(t * (s === 0 ? 1.3 : 2.6)) * 0.03;
  u.torso.scale.y = u.torsoY + breath;
  u.body.position.y = u.bodyY - run * 0.2 + Math.abs(Math.sin(phase)) * 0.06 * walk + (s === 0 ? -0.15 : 0);
  u.body.rotation.x = run * 0.22;
  u.body.rotation.z = Math.sin(phase) * 0.05 * walk;
  let nx = 0.15, hy = 0, hz = 0, jaw = 0.08;
  switch (s) {
    case 0: nx = 0.55; jaw = 0.02; hy = Math.sin(t * 0.4) * 0.15; break;
    case 1: nx = -0.5; hz = Math.sin(t * 40) * 0.12; jaw = 0.95; break;
    case 2: nx = 0.0; jaw = 0.5 + Math.sin(t * 18) * 0.15; hy = Math.sin(t * 9) * 0.05; break;
    case 3: nx = 0.2 + Math.sin(t * 1.7) * 0.15; hy = Math.sin(t * 1.1) * 0.7; hz = Math.sin(t * 0.8) * 0.35; jaw = 0.15; break;
    case 4: nx = 0.3; hy = Math.sin(t * 0.7) * 0.3; jaw = 0.05; break;
    case 5: nx = 0.18 + Math.sin(t * 1.3) * 0.1; hy = Math.sin(t * 0.9) * 0.55; hz = Math.sin(t * 0.6) * 0.25; jaw = 0.18; break;
    case 6: nx = 0.75; jaw = 0.3 + Math.abs(Math.sin(t * 10)) * 0.65; hz = Math.sin(t * 13) * 0.1; break;
    case 7: nx = 0.45; hy = Math.sin(t * 0.35) * 0.25; hz = 0.3; jaw = 0.0; break; // pistirma: qimirlamay kutadi
  }
  if (s === 7) u.body.position.y -= 0.28;
  u.neck.rotation.x += (nx - u.neck.rotation.x) * 0.15;
  u.head.rotation.y += (hy - u.head.rotation.y) * 0.15;
  u.head.rotation.z += (hz - u.head.rotation.z) * 0.25;
  u.jaw.rotation.x += (jaw - u.jaw.rotation.x) * 0.3;
}

// ---------- Kalit ----------
let _glow, _redGlow, _seerGlow;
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
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: _glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }));
  glow.scale.set(1.5, 1.5, 1);
  g.add(glow);
  return g;
}

// Kumush kalit (yashirin xona uchun)
let _silverGlow;
export function makeSilverKey() {
  _silverGlow ||= glowTexture('150,220,255');
  const g = makeKey();
  const silver = M({ color: 0xdfe8f0, emissive: 0x6fa8d0, emissiveIntensity: 0.6, metalness: 0.9, roughness: 0.2 });
  g.traverse((o) => { if (o.isMesh) o.material = silver; if (o.isSprite) { o.material = o.material.clone(); o.material.map = _silverGlow; } });
  g.scale.setScalar(1.15);
  return g;
}

// Fonarik batareyasi
let _greenGlow;
export function makeBattery() {
  _greenGlow ||= glowTexture('120,255,140');
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.32, 12), M({ color: 0x1b1d1a, roughness: 0.5 }));
  body.position.y = 0.2;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.093, 0.093, 0.12, 12), M({ color: 0x4fd18a, emissive: 0x2a8a50, emissiveIntensity: 0.6 }));
  band.position.y = 0.26;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 8), M({ color: 0xc9c9c9, metalness: 0.8, roughness: 0.3 }));
  cap.position.y = 0.38;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: _greenGlow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
  glow.scale.set(0.9, 0.9, 1);
  glow.position.y = 0.25;
  g.add(body, band, cap, glow);
  return g;
}

// Tumor (bir marta qutqaradi)
let _blueGlow;
export function makeAmulet() {
  _blueGlow ||= glowTexture('80,150,255');
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 10, 24), M({ color: 0x1f4fd0, emissive: 0x1a3aa0, emissiveIntensity: 0.8, roughness: 0.3 }));
  const white = new THREE.Mesh(new THREE.CircleGeometry(0.12, 20), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const iris = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), new THREE.MeshBasicMaterial({ color: 0x3a7bff }));
  const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.028, 12), new THREE.MeshBasicMaterial({ color: 0x05070f }));
  white.position.z = 0.01; iris.position.z = 0.012; pupil.position.z = 0.014;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: _blueGlow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }));
  glow.scale.set(1.1, 1.1, 1);
  g.add(ring, white, iris, pupil, glow);
  g.position.y = 0.9;
  const wrap = new THREE.Group();
  wrap.add(g);
  wrap.userData.spin = g;
  return wrap;
}

// Yashirinish kabinasi (ochiq tomoni +z, chap yarmida parda)
export function makeCabin(wallMat) {
  const g = new THREE.Group();
  const H = 2.15;
  const parts = [[0, -0.62, 1.36, 0.12], [-0.62, 0, 0.12, 1.36], [0.62, 0, 0.12, 1.36]];
  for (const [x, z, w, d] of parts) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), wallMat);
    m.position.set(x, H / 2, z);
    g.add(m);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.4), wallMat);
  roof.position.y = H;
  g.add(roof);
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.9), M({ color: 0x41505a, roughness: 0.95, side: THREE.DoubleSide }));
  curtain.position.set(-0.3, 1.0, 0.6);
  g.add(curtain);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.3, 6), M({ color: 0x777777, metalness: 0.7 }));
  rod.rotation.z = Math.PI / 2;
  rod.position.set(0, 1.98, 0.6);
  g.add(rod);
  g.userData.curtain = curtain;
  return g;
}

// Yashirin xona panjarasi
export function makeGate(width, height) {
  const g = new THREE.Group();
  const mat = M({ color: 0x2b2a27, metalness: 0.75, roughness: 0.45 });
  const n = 11;
  for (let i = 0; i < n; i++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, height, 8), mat);
    bar.position.set(0, height / 2, -width / 2 + (i + 0.5) * (width / n));
    g.add(bar);
  }
  for (const y of [0.4, height - 0.3]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, width), mat);
    rail.position.y = y;
    g.add(rail);
  }
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.3), M({ color: 0xb8c4cc, metalness: 0.9, roughness: 0.25, emissive: 0x3a6a8a, emissiveIntensity: 0.5 }));
  lock.position.set(0.08, 1.6, 0);
  g.add(lock);
  return g;
}

// Ushlangan do'st qafasi: ichida arvoh, tepaga uzun rangli nur (qorong'ida uzoqdan ko'rinadi)
export function makeCage(color, name) {
  const g = new THREE.Group();
  const bar = M({ color: 0x2b2a27, metalness: 0.7, roughness: 0.4 });
  const R = 0.62, H = 2.1, n = 10;
  const bg = new THREE.CylinderGeometry(0.035, 0.035, H, 6);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = new THREE.Mesh(bg, bar);
    b.position.set(Math.cos(a) * R, H / 2, Math.sin(a) * R);
    g.add(b);
  }
  for (const y of [0.05, H]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.05, 6, 20), bar);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    g.add(ring);
  }
  const ghostMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false, fog: false });
  const ghost = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.1, 10), ghostMat);
  body.position.y = 0.75;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), ghostMat);
  head.position.y = 1.5;
  ghost.add(body, head);
  g.add(ghost);
  const beamMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.55, 16, 12, 1, true), beamMat);
  beam.position.y = 8;
  g.add(beam);
  const zone = new THREE.RingGeometry(1.45, 1.7, 40);
  zone.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, fog: false });
  const ring = new THREE.Mesh(zone, ringMat);
  ring.position.y = 0.03;
  g.add(ring);
  if (name) {
    const tag = makeNameTag('🔓 ' + name, color);
    tag.position.y += 0.6;
    g.add(tag);
  }
  g.userData = { ghost, ghostMat, beamMat, ringMat, ring };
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
