// Ratsiya: tugmani bosib turib gapirasan (4 soniyagacha), do'stlaring eshitadi.
// Ovoz 8 kHz mu-law formatida yuboriladi — hamma telefonda bir xil ishlaydi, kodek kerak emas.
const RATE = 8000;
const MAX_SEC = 4;

function muEncode(s) {
  const BIAS = 0x84, CLIP = 32635;
  let x = Math.max(-1, Math.min(1, s)) * 32767;
  const sign = x < 0 ? 0x80 : 0;
  if (sign) x = -x;
  x = Math.min(CLIP, x) + BIAS;
  let exp = 7;
  for (let mask = 0x4000; (x & mask) === 0 && exp > 0; mask >>= 1) exp--;
  const mant = (x >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | mant) & 0xff;
}

function muDecode(u) {
  u = ~u & 0xff;
  const sign = u & 0x80, exp = (u >> 4) & 7, mant = u & 0x0f;
  let x = ((mant << 3) + 0x84) << exp;
  x -= 0x84;
  return (sign ? -x : x) / 32768;
}

function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export class Voice {
  constructor(sfx) {
    this.sfx = sfx;
    this.recording = false;
    this.busy = false;
    this.stream = null;
  }

  get supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  async start() {
    if (this.recording || this.busy) return;
    if (!this.supported) throw new Error('no mic');
    this.busy = true;
    try {
      this.sfx.unlock();
      const ctx = this.sfx.ctx;
      if (!this.stream) {
        // iPhone: mikrofon uchun audio sessiya "yozish + ijro" rejimida bo'lishi kerak
        try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch {}
        try {
          this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        } catch (e) {
          try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
          throw e;
        }
      }
      this.src = ctx.createMediaStreamSource(this.stream);
      this.proc = ctx.createScriptProcessor(4096, 1, 1);
      this.mute = ctx.createGain();
      this.mute.gain.value = 0;
      this.chunks = [];
      this.proc.onaudioprocess = (e) => {
        if (this.recording) this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      };
      this.src.connect(this.proc);
      this.proc.connect(this.mute).connect(ctx.destination);
      this.t0 = performance.now();
      this.recording = true;
      this.sfx.radio(0.25);
    } finally {
      this.busy = false;
    }
  }

  // Mikrofonni butunlay bo'shatish (menyuga qaytganda)
  release() {
    if (this.recording) this.stop();
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
      this.stream = null;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    }
  }

  elapsed() {
    return this.recording ? (performance.now() - this.t0) / 1000 : 0;
  }

  // Yozishni to'xtatib, yuborishga tayyor matn (base64) qaytaradi
  stop() {
    if (!this.recording) return null;
    this.recording = false;
    try { this.src.disconnect(); this.proc.disconnect(); } catch {}
    const sr = this.sfx.ctx.sampleRate;
    const total = this.chunks.reduce((n, c) => n + c.length, 0);
    if (total < sr * 0.25) return null; // juda qisqa
    const all = new Float32Array(total);
    let o = 0;
    for (const c of this.chunks) { all.set(c, o); o += c.length; }
    const step = sr / RATE;
    const n = Math.min(Math.floor(total / step), RATE * MAX_SEC);
    const out = new Uint8Array(n);
    let peak = 0.0001;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * step), b = Math.min(total, Math.floor((i + 1) * step));
      let sum = 0;
      for (let j = a; j < b; j++) sum += all[j];
      all[i] = sum / Math.max(1, b - a);
      peak = Math.max(peak, Math.abs(all[i]));
    }
    const gain = Math.min(6, 0.9 / peak); // ovozni balandlashtirish
    for (let i = 0; i < n; i++) out[i] = muEncode(all[i] * gain);
    this.sfx.radio(0.2);
    return toB64(out);
  }

  // Kelgan ovozni ratsiya effekti bilan chalish
  play(data, vol = 1, pan = 0) {
    const sfx = this.sfx;
    if (!sfx.ok) return;
    let bytes;
    try { bytes = fromB64(data); } catch { return; }
    if (!bytes.length || bytes.length > RATE * MAX_SEC + 10) return;
    const OUT = 16000;
    const n = bytes.length * 2;
    const buf = sfx.ctx.createBuffer(1, n, OUT);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bytes.length; i++) {
      const a = muDecode(bytes[i]), b = i + 1 < bytes.length ? muDecode(bytes[i + 1]) : a;
      d[i * 2] = a;
      d[i * 2 + 1] = (a + b) / 2;
    }
    sfx.radio(0.3 * vol);
    sfx.playVoice(buf, vol, pan);
    setTimeout(() => sfx.radio(0.22 * vol), buf.duration * 1000);
  }
}
