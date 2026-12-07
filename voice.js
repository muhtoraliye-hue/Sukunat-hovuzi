// Ratsiya: tugmani bosib turib gapirasan (4 soniyagacha), do'stlaring eshitadi.
// Ovoz 16 kHz mu-law formatida yuboriladi (telefon "HD" sifati) — hamma telefonda ishlaydi, kodek kerak emas.
const RATE = 16000;
const MAX_SEC = 4;
const IDLE_RELEASE = 20000; // shuncha vaqt gapirilmasa mikrofon yopiladi (o'yin ovozlari buzilmasin)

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

// Sifatli chastota pasaytirish: avval past chastota filtri (Blackman oynali sinc), keyin oraliq qiymat
function resample(input, inRate, outRate, maxOut) {
  const ratio = inRate / outRate;
  if (ratio <= 1.001) return input.slice(0, maxOut);
  const fc = (0.45 * outRate) / inRate;
  const N = 24;
  const taps = new Float32Array(2 * N + 1);
  let sum = 0;
  for (let i = -N; i <= N; i++) {
    const sinc = i === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * i) / (Math.PI * i);
    const w = 0.42 + 0.5 * Math.cos((Math.PI * i) / N) + 0.08 * Math.cos((2 * Math.PI * i) / N);
    taps[i + N] = sinc * w;
    sum += taps[i + N];
  }
  for (let i = 0; i < taps.length; i++) taps[i] /= sum;
  const L = input.length;
  const filt = (c) => {
    let acc = 0;
    const k0 = Math.max(-N, -c), k1 = Math.min(N, L - 1 - c);
    for (let k = k0; k <= k1; k++) acc += input[c + k] * taps[k + N];
    return acc;
  };
  const n = Math.min(Math.floor((L - 1) / ratio), maxOut);
  const out = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const pos = j * ratio, c = Math.floor(pos), f = pos - c;
    const a = filt(c);
    out[j] = f > 0.001 ? a + (filt(c + 1) - a) * f : a;
  }
  return out;
}

export class Voice {
  constructor(sfx) {
    this.sfx = sfx;
    this.recording = false;
    this.busy = false;
    this.stream = null;
    this.idleT = 0;
  }

  get supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  async start() {
    if (this.recording || this.busy) return;
    if (!this.supported) throw new Error('no mic');
    this.busy = true;
    clearTimeout(this.idleT);
    try {
      this.sfx.unlock();
      const ctx = this.sfx.ctx;
      if (!this.stream) {
        // iPhone: mikrofon uchun audio sessiya "yozish + ijro" rejimida bo'lishi kerak
        try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch {}
        try {
          this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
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
      this.sfx.radio(0.15);
    } finally {
      this.busy = false;
    }
  }

  // Mikrofonni butunlay bo'shatish (menyuga qaytganda yoki uzoq jim turilganda)
  release() {
    clearTimeout(this.idleT);
    if (this.recording) {
      this.recording = false;
      try { this.src.disconnect(); this.proc.disconnect(); } catch {}
    }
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
    clearTimeout(this.idleT);
    this.idleT = setTimeout(() => this.release(), IDLE_RELEASE);
    const sr = this.sfx.ctx.sampleRate;
    const total = this.chunks.reduce((n, c) => n + c.length, 0);
    if (total < sr * 0.25) return null; // juda qisqa
    const all = new Float32Array(total);
    let o = 0;
    for (const c of this.chunks) { all.set(c, o); o += c.length; }
    this.chunks = [];
    // doimiy siljishni (DC) olib tashlash
    let px = 0, py = 0;
    for (let i = 0; i < total; i++) {
      const x = all[i];
      py = x - px + 0.995 * py;
      px = x;
      all[i] = py;
    }
    const out16 = resample(all, sr, RATE, RATE * MAX_SEC);
    let peak = 0.0001;
    for (let i = 0; i < out16.length; i++) peak = Math.max(peak, Math.abs(out16[i]));
    const gain = Math.min(4, 0.9 / peak); // jim gapirsa biroz balandlatamiz, shovqinni haddan oshirmay
    const out = new Uint8Array(out16.length);
    for (let i = 0; i < out16.length; i++) out[i] = muEncode(Math.tanh(out16[i] * gain * 1.1) / 1.1);
    this.sfx.radio(0.12);
    return toB64(out);
  }

  // Kelgan ovozni chalish (rate — yuboruvchining chastotasi; eski versiyalar 8000 yuboradi)
  play(data, vol = 1, pan = 0, rate = RATE) {
    const sfx = this.sfx;
    if (!sfx.ok) return;
    let bytes;
    try { bytes = fromB64(data); } catch { return; }
    if (!bytes.length || bytes.length > rate * MAX_SEC + 10) return;
    let buf;
    try {
      buf = sfx.ctx.createBuffer(1, bytes.length, rate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bytes.length; i++) d[i] = muDecode(bytes[i]);
    } catch {
      // ba'zi eski brauzerlar 16 kHz bufer yarata olmaydi — qo'lda kattalashtiramiz
      const k = Math.ceil(sfx.ctx.sampleRate / rate);
      buf = sfx.ctx.createBuffer(1, bytes.length * k, rate * k);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bytes.length; i++) {
        const a = muDecode(bytes[i]), b = i + 1 < bytes.length ? muDecode(bytes[i + 1]) : a;
        for (let j = 0; j < k; j++) d[i * k + j] = a + ((b - a) * j) / k;
      }
    }
    sfx.radio(0.12 * vol);
    sfx.playVoice(buf, vol, pan);
    setTimeout(() => sfx.radio(0.1 * vol), buf.duration * 1000);
  }
}
