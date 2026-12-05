// Kanvasda yasalgan teksturalar (tashqi rasm fayllari kerak emas)
import * as THREE from 'three';

function noiseRand(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) * f));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) * f));
  const b = Math.max(0, Math.min(255, (n & 255) * f));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

// Kafel tekstura: 8x8 kafel, 1 tekstura = 8 * tileSize metr
export function tileTexture({ base = '#e8dfc0', grout = '#c7bb95', n = 8, size = 512, vary = 0.07, cracks = 0, dirt = 0, seed = 7 } = {}) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const R = noiseRand(seed);
  const t = size / n;
  g.fillStyle = grout;
  g.fillRect(0, 0, size, size);
  const gw = Math.max(2, size / 170);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      g.fillStyle = shade(base, 1 - vary / 2 + R() * vary);
      g.fillRect(x * t + gw / 2, y * t + gw / 2, t - gw, t - gw);
      // yaltiroq chiziq
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.fillRect(x * t + gw, y * t + gw, t - gw * 2, (t - gw) * 0.18);
    }
  }
  for (let i = 0; i < dirt * 400; i++) {
    g.fillStyle = `rgba(60,50,20,${R() * 0.08})`;
    const rr = R() * size * 0.05;
    g.beginPath();
    g.arc(R() * size, R() * size, rr, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = 'rgba(25,18,10,0.85)';
  g.lineCap = 'round';
  for (let c = 0; c < cracks; c++) {
    let x = R() * size, y = R() * size;
    g.lineWidth = 2 + R() * 2.5;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 9; s++) {
      x += (R() - 0.5) * size * 0.22;
      y += (R() - 0.5) * size * 0.22;
      g.lineTo(x, y);
      if (R() < 0.3) {
        g.moveTo(x, y);
      }
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Suv uchun normal xarita (sinuslar yig'indisi)
export function waterNormalTexture(size = 256) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const img = g.createImageData(size, size);
  const H = new Float32Array(size * size);
  const waves = [];
  const R = noiseRand(99);
  for (let i = 0; i < 14; i++) {
    const kx = Math.round((R() - 0.5) * 12), ky = Math.round((R() - 0.5) * 12);
    waves.push([kx || 1, ky, R() * 6.28, 0.3 + R() * 0.7]);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let h = 0;
      for (const [kx, ky, ph, a] of waves) h += a * Math.sin(((kx * x + ky * y) / size) * Math.PI * 2 + ph);
      H[y * size + x] = h;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = H[y * size + ((x - 1 + size) % size)], r = H[y * size + ((x + 1) % size)];
      const u = H[((y - 1 + size) % size) * size + x], d = H[((y + 1) % size) * size + x];
      let nx = (l - r) * 0.6, ny = (u - d) * 0.6, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      img.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function glowTexture(color = '255,200,80') {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${color},1)`);
  gr.addColorStop(0.25, `rgba(${color},0.55)`);
  gr.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Matnli tekstura (yozuvlar, ism tegi)
export function textTexture(text, { font = 'bold 64px system-ui, sans-serif', color = '#fff', stroke = 'rgba(0,0,0,0.7)', strokeW = 8, w = 512, h = 128, bg = null, drip = false } = {}) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
  }
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (stroke && strokeW) {
    g.lineWidth = strokeW;
    g.strokeStyle = stroke;
    g.lineJoin = 'round';
    g.strokeText(text, w / 2, h / 2);
  }
  g.fillStyle = color;
  g.fillText(text, w / 2, h / 2);
  if (drip) {
    const R = noiseRand(text.length * 31 + 5);
    const m = g.measureText(text);
    const x0 = w / 2 - m.width / 2;
    for (let i = 0; i < 14; i++) {
      const x = x0 + R() * m.width;
      const len = 10 + R() * h * 0.35;
      g.fillRect(x, h / 2 + 10, 3 + R() * 4, len);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// UV ni dunyo o'lchamiga moslash (kafel o'lchami bir xil bo'lsin)
export function boxUV(geo, w, h, d, T) {
  const uv = geo.attributes.uv;
  // BoxGeometry yuzlari: +x, -x, +y, -y, +z, -z (har biri 4 ta nuqta)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / T, (uv.getY(i) * dims[f][1]) / T);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function scaleUV(geo, su, sv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
  return geo;
}
