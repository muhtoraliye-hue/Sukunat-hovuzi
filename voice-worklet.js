// Ratsiya: mikrofon ovozini audio oqimida (asosiy oqimni qotirmasdan) 22 kHz ga tushiradi.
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

class SkCapture extends AudioWorkletProcessor {
  constructor(opts) {
    super();
    this.rs = new Resampler(sampleRate, opts.processorOptions.rate);
    this.rec = false;
    this.acc = [];
    this.n = 0;
    this.port.onmessage = (e) => {
      if (e.data.rec === true) {
        this.rs.reset();
        this.acc = [];
        this.n = 0;
        this.rec = true;
      } else if (e.data.rec === false) {
        this.rec = false;
        this.flush(true);
      }
    };
  }
  flush(done) {
    let data = null;
    if (this.n) {
      data = new Float32Array(this.n);
      let k = 0;
      for (const a of this.acc) { data.set(a, k); k += a.length; }
    }
    this.acc = [];
    this.n = 0;
    this.port.postMessage({ data, done }, data ? [data.buffer] : []);
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (this.rec && ch) {
      const o = this.rs.push(ch);
      if (o.length) {
        this.acc.push(o);
        this.n += o.length;
        if (this.n >= 4096) this.flush(false);
      }
    }
    return true;
  }
}

registerProcessor('sk-capture', SkCapture);
