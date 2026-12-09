// Ratsiya: tugmani bosib turib gapirasan (4 soniyagacha), do'stlaring eshitadi.
// Ovoz 22 kHz mu-law formatida yuboriladi. Mikrofon ovozi alohida audio oqimida qayta ishlanadi,
// shuning uchun gapirganda o'yin qotib qolmaydi. Mikrofon bir marta ochiladi va o'yin davomida ochiq turadi
// (har bosganda qayta ochilsa telefon ovoz rejimini almashtirib, o'yin "qotadi").
const RATE = 22050;
const MAX_SEC = 4;

// Oqimli chastota pasaytirgich (worklet bo'lmasa shu ishlatiladi)
class Resampler {
  constructor(inRate, outRate) {
    this.ratio = inRate / outRate;
    const N = (this.N = 16);
    const fc = Math.min(0.5, (0.45 * outRate) / inRate);
    const taps = (this.taps = new Float32Array(2 * N + 1));
    let sum = 0;
    for (let i = -N; i <= N; i++) {
      const sinc = i === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * i) / (Math.PI * i);
      const w = 0.42 + 0.5 * Math.cos((Math.PI * i) / N) + 0.08 * Math.cos((2 * Math.PI * i) / N);
      taps[i + N] = sinc * w;
      sum += taps[i + N];
    }
    for (let i = 0; i < taps.length; i++) taps[i] /= sum;
    this.reset();
  }
  reset() {
    this.buf = new Float32Array(this.N);
    this.pos = this.N;
  }
  push(input) {
    const N = this.N, T = this.taps;
    const b = new Float32Array(this.buf.length + input.length);
    b.set(this.buf);
    b.set(input, this.buf.length);
    const out = [];
    let p = this.pos;
    for (;;) {
      const c = Math.floor(p);
      if (c + N + 1 >= b.length) break;
      const f = p - c;
      let a = 0, a2 = 0;
      for (let k = -N; k <= N; k++) {
        const t = T[k + N];
        a += b[c + k] * t;
        a2 += b[c + 1 + k] * t;
      }
      out.push(a + (a2 - a) * f);
      p += this.ratio;
    }
    const drop = Math.max(0, Math.floor(p) - N);
    this.buf = b.slice(drop);
    this.pos = p - drop;
    return Float32Array.from(out);
  }
}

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

// Ovozni tozalash: doimiy siljish, jim joylardagi shovqin, balandlik
function clean(x) {
  const n = x.length;
  let px = 0, py = 0;
  for (let i = 0; i < n; i++) {
    const v = x[i];
    py = v - px + 0.995 * py;
    px = v;
    x[i] = py;
  }
  let peak = 1e-4;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i]));
  const gain = Math.min(3.5, 0.92 / peak);
  // shovqin darvozasi: 20 ms bo'laklarda jimlik bo'lsa pasaytiramiz (so'zlar orasidagi shitirlash yo'qoladi)
  const F = 441;
  let g = 1;
  for (let s = 0; s < n; s += F) {
    const e = Math.min(n, s + F);
    let rms = 0;
    for (let i = s; i < e; i++) rms += x[i] * x[i];
    rms = Math.sqrt(rms / (e - s)) * gain;
    const want = rms < 0.012 ? 0.2 : rms < 0.03 ? 0.6 : 1;
    for (let i = s; i < e; i++) {
      g += (want - g) * 0.004;
      let v = x[i] * gain * g;
      if (v > 0.8) v = 0.8 + (v - 0.8) / (1 + (v - 0.8) * 5);
      else if (v < -0.8) v = -0.8 + (v + 0.8) / (1 - (v + 0.8) * 5);
      x[i] = v;
    }
  }
  return x;
}

export class Voice {
  constructor(sfx) {
    this.sfx = sfx;
    this.recording = false;
    this.busy = false;
    this.stream = null;
    this.enabled = true; // sozlamalarda mikrofon o'chirilishi mumkin
    this.hear = true;    // do'stlar ovozini eshitish
    this.playing = 0;
  }

  get supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (!on) this.release();
  }

  // Mikrofonni bir marta ochish (keyingi bosishlarda darhol yozadi)
  async _open() {
    const ctx = this.sfx.ctx;
    // iPhone: mikrofon uchun audio sessiya "yozish + ijro" rejimida bo'lishi kerak
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch {}
    try {
      // echoCancellation o'chiq: aks holda telefon "qo'ng'iroq" rejimiga o'tib, o'yin ovozi balandlashib ketadi
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (e) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
      throw e;
    }
    this.src = ctx.createMediaStreamSource(this.stream);
    this.mute = ctx.createGain();
    this.mute.gain.value = 0;
    this.mute.connect(ctx.destination);
    this.chunks = [];
    let node = null;
    try {
      if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        if (!this.sfx._voiceWorklet) this.sfx._voiceWorklet = ctx.audioWorklet.addModule('voice-worklet.js');
        await this.sfx._voiceWorklet;
        node = new AudioWorkletNode(ctx, 'sk-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { rate: RATE } });
        node.port.onmessage = (e) => {
          if (e.data.data) this.chunks.push(e.data.data);
          if (e.data.done) { const r = this._done; this._done = null; r?.(); }
        };
        this.worklet = true;
      }
    } catch {
      node = null;
    }
    if (!node) {
      // eski brauzerlar: ScriptProcessor + yengil oqimli qayta ishlash
      this.worklet = false;
      this.rs = new Resampler(ctx.sampleRate, RATE);
      node = ctx.createScriptProcessor(2048, 1, 1);
      node.onaudioprocess = (e) => {
        if (this.recording) this.chunks.push(this.rs.push(e.inputBuffer.getChannelData(0)));
      };
    }
    this.node = node;
    this.src.connect(node);
    node.connect(this.mute);
  }

  async start() {
    if (!this.enabled || this.recording || this.busy) return;
    if (!this.supported) throw new Error('no mic');
    this.busy = true;
    try {
      this.sfx.unlock();
      if (!this.stream) await this._open();
      this.chunks = [];
      if (this.worklet) this.node.port.postMessage({ rec: true });
      else this.rs.reset();
      this.t0 = performance.now();
      this.recording = true;
      this.sfx.duck(0.3); // gapirganda o'yin ovozi pasayadi — mikrofonga kirmaydi
      this.sfx.radio(0.12);
    } finally {
      this.busy = false;
    }
  }

  // Mikrofonni butunlay yopish (menyuga qaytganda yoki sozlamada o'chirilganda)
  release() {
    if (this.recording) {
      this.recording = false;
      this.sfx.duck(1);
    }
    try { this.src?.disconnect(); this.node?.disconnect(); this.mute?.disconnect(); } catch {}
    this.src = this.node = this.mute = null;
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
      this.stream = null;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    }
  }

  elapsed() {
    return this.recording ? (performance.now() - this.t0) / 1000 : 0;
  }

  // Yozishni to'xtatadi va yuborishga tayyor matn (base64) qaytaradi
  async stop() {
    if (!this.recording) return null;
    this.recording = false;
    if (this.playing <= 0) this.sfx.duck(1);
    if (this.worklet && this.node) {
      await new Promise((res) => {
        this._done = res;
        this.node.port.postMessage({ rec: false });
        setTimeout(res, 300);
      });
    }
    const total = Math.min(RATE * MAX_SEC, this.chunks.reduce((n, c) => n + c.length, 0));
    if (total < RATE * 0.25) return null; // juda qisqa
    const all = new Float32Array(total);
    let o = 0;
    for (const c of this.chunks) {
      if (o >= total) break;
      const take = Math.min(c.length, total - o);
      all.set(take === c.length ? c : c.subarray(0, take), o);
      o += take;
    }
    this.chunks = [];
    clean(all);
    const out = new Uint8Array(total);
    for (let i = 0; i < total; i++) out[i] = muEncode(all[i]);
    this.sfx.radio(0.1);
    return toB64(out);
  }

  // Kelgan ovozni chalish (rate — yuboruvchining chastotasi; eski versiyalar 8000/16000 yuboradi)
  play(data, vol = 1, pan = 0, rate = 8000, opts = {}) {
    const sfx = this.sfx;
    if (!sfx.ok || !this.hear) return;
    let bytes;
    try { bytes = fromB64(data); } catch { return; }
    if (!bytes.length || bytes.length > rate * MAX_SEC + 10) return;
    let buf;
    try {
      buf = sfx.ctx.createBuffer(1, bytes.length, rate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bytes.length; i++) d[i] = muDecode(bytes[i]);
    } catch {
      // ba'zi eski brauzerlar past chastotali bufer yarata olmaydi — qo'lda kattalashtiramiz
      const k = Math.ceil(sfx.ctx.sampleRate / rate);
      buf = sfx.ctx.createBuffer(1, bytes.length * k, rate * k);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bytes.length; i++) {
        const a = muDecode(bytes[i]), b = i + 1 < bytes.length ? muDecode(bytes[i + 1]) : a;
        for (let j = 0; j < k; j++) d[i * k + j] = a + ((b - a) * j) / k;
      }
    }
    // do'st gapirganda o'yin ovozi biroz pasayadi — ovoz aniq eshitiladi
    const pitch = opts.pitch || 1;
    this.playing++;
    sfx.duck(this.recording ? 0.3 : 0.45);
    if (!opts.noRadio) sfx.radio(0.1 * vol);
    sfx.playVoice(buf, vol, pan, pitch);
    setTimeout(() => {
      this.playing--;
      if (this.playing <= 0 && !this.recording) sfx.duck(1);
      if (!opts.noRadio) sfx.radio(0.08 * vol);
    }, (buf.duration / pitch) * 1000);
  }
}
