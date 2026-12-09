// Barcha tovushlar WebAudio bilan sintez qilinadi (fayl kerak emas)
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.vol = 1;     // foydalanuvchi sozlamasi (0..1)
    this.duckV = 1;   // ratsiyada gapirganda o'yin ovozi pasayadi
  }

  _gain() {
    if (!this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0.9 * this.vol * this.duckV, t, 0.06);
  }

  setVolume(v) {
    this.vol = Math.max(0, Math.min(1, v));
    this._gain();
  }

  // o'yin ovozini vaqtincha pasaytirish (gapirish / do'st ovozi eshitilganda)
  duck(level = 1) {
    if (this.duckV === level) return;
    this.duckV = level;
    this._gain();
  }

  // iPhone: jim rejim (yon tugma) yoqilgan bo'lsa ham ovoz chiqsin
  _iosAudio() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    if (!this.silentEl) {
      // 0.5 s jimlik (WAV). HTML audio o'ynab turganda iOS WebAudio'ni ovozli rejimga o'tkazadi
      const n = 4000, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
      const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
      w(36, 'data'); v.setUint32(40, n, true);
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
      const el = document.createElement('audio');
      el.src = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
      el.loop = true;
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      el.setAttribute('x-webkit-airplay', 'deny');
      this.silentEl = el;
    }
    if (this.silentEl.paused && !this.hidden) this.silentEl.play().catch(() => {});
  }

  pause() {
    this.hidden = true;
    try { this.silentEl?.pause(); } catch {}
  }

  resume() {
    this.hidden = false;
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  unlock() {
    this.hidden = document.visibilityState === 'hidden';
    this._iosAudio();
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.ratio.value = 6;
      this.master = ctx.createGain();
      this.master.gain.value = 0.9 * this.vol * this.duckV;
      this.master.connect(this.comp).connect(ctx.destination);
      // do'stlar ovozi alohida yo'ldan (o'yin ovozi pasaytirilganda u pasaymaydi)
      this.voiceBus = ctx.createGain();
      this.voiceBus.gain.value = 1;
      this.voiceBus.connect(this.comp);
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = (i / 1023) * 2 - 1;
        curve[i] = Math.tanh(x * 6);
      }
      this.distCurve = curve;
      // aks-sado (katta bo'sh zal): sun'iy impuls javobi
      const irLen = Math.floor(ctx.sampleRate * 3.2);
      const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        for (let i = 0; i < irLen; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.6) * (i < 400 ? i / 400 : 1);
      }
      this.verb = ctx.createConvolver();
      this.verb.buffer = ir;
      this.verbIn = ctx.createGain();
      this.verbIn.gain.value = 0.7;
      this.verbIn.connect(this.verb).connect(this.master);
      this.samples = {};
      this._ambient();
      this._loadSamples();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  // Ratsiya shitirlashi (gapirish boshi/oxirida)
  radio(vol = 0.25) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = this._noise();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2500;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    this._env(g, t, 0.005, vol, 0.14);
    n.connect(bp).connect(g).connect(this.master);
    n.start(t);
    n.stop(t + 0.16);
  }

  // Do'stning ovozi — toza va tushunarli (faqat past g'uvillash kesiladi, ovoz tekislanadi)
  playVoice(buf, vol = 1, pan = 0, rate = 1) {
    if (!this.ok) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 90;
    const pres = ctx.createBiquadFilter();
    pres.type = 'peaking';
    pres.frequency.value = 2800;
    pres.Q.value = 0.8;
    pres.gain.value = 3;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -22;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.005;
    comp.release.value = 0.15;
    const g = ctx.createGain();
    g.gain.value = vol * 1.5 * Math.max(0.3, this.vol);
    let node = src.connect(hp).connect(pres).connect(comp).connect(g);
    if (ctx.createStereoPanner && pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node = node.connect(p);
    }
    node.connect(this.voiceBus || this.master);
    src.start();
  }

  // Fonarik tugmasi
  flashClick() {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = 1800;
    const g = ctx.createGain();
    this._env(g, t, 0.001, 0.05, 0.03);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.04);
  }

  // Jamoa signali: yumshoq "ding" (xavf bo'lsa pastroq)
  ping(danger = false) {
    if (!this.ok) return;
    const ctx = this.ctx;
    (danger ? [520, 390] : [880, 1320]).forEach((f, i) => {
      const t = ctx.currentTime + i * 0.11;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      this._env(g, t, 0.008, 0.18, 0.35);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.4);
    });
  }

  get ok() {
    return this.ctx && !this.muted;
  }

  // vol: balandlik, pan: chap/o'ng, wet: aks-sado miqdori
  _out(vol, pan = 0, wet = 0.25) {
    const g = this.ctx.createGain();
    g.gain.value = vol;
    let node = g;
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      node = p;
    }
    node.connect(this.master);
    if (wet > 0 && this.verbIn) {
      const w = this.ctx.createGain();
      w.gain.value = wet;
      node.connect(w).connect(this.verbIn);
    }
    return g;
  }

  // Tayyor ovoz fayli: monster.mp3 — monstr qichqirig'i (bo'lmasa, sintez ishlatiladi)
  _loadSamples() {
    for (const name of ['monster']) {
      fetch(name + '.mp3')
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((b) => this.ctx.decodeAudioData(b))
        .then((buf) => { this.samples[name] = buf; })
        .catch(() => {});
    }
  }

  _play(buf, vol, pan, rate = 1, wet = 0.35, offset = 0) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.connect(this._out(vol, pan, wet));
    src.start(this.ctx.currentTime, offset);
    return src;
  }
  _noise() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    s.loopStart = Math.random();
    return s;
  }

  _env(gain, t, a, peak, dur) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  _ambient() {
    const ctx = this.ctx;
    const amb = ctx.createGain();
    amb.gain.value = 0.0;
    amb.connect(this.master);
    this.amb = amb;
    // juda past g'uvillash (shovqinsiz)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180;
    lp.connect(amb);
    for (const f of [55, 55.6, 82.4]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.07;
      o.connect(g).connect(lp);
      o.start();
    }
  }

  // Aks-sadoli suv tomchisi
  drip(vol = 0.15, pan = 0) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(vol, pan, 0.9);
    const f = 900 + Math.random() * 1300;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(f * 1.15, t + 0.09);
    const g = ctx.createGain();
    this._env(g, t, 0.002, 0.9, 0.13);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.16);
  }

  _dripLoop() {
    if (!this.ambOn) return;
    if (!this.hidden) {
      this.drip(0.06 + Math.random() * 0.16, Math.random() * 1.6 - 0.8);
      if (Math.random() < 0.25) setTimeout(() => this.drip(0.05 + Math.random() * 0.08, Math.random() * 1.6 - 0.8), 120 + Math.random() * 200);
    }
    this.dripTimer = setTimeout(() => this._dripLoop(), 400 + Math.random() * 2000);
  }
  ambience(on) {
    if (!this.ctx) return;
    this.amb.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.8);
    this.ambOn = on;
    clearTimeout(this.dripTimer);
    if (on) this._dripLoop();
  }
  setDanger(x) {
    // xavf oshganda past g'uvillash kuchayadi (yurak urishi alohida)
    if (!this.ctx || !this.ambOn) return;
    this.amb.gain.setTargetAtTime(1 + x * 1.5, this.ctx.currentTime, 0.3);
  }

  // Monstr nafasi: mode 0 — uxlayapti (xurrak), 1 — oddiy, 2 — tez (ov paytida)
  breath(vol = 0.5, pan = 0, mode = 1) {
    if (!this.ok || vol < 0.02) return;
    if (this.samples?.breath) {
      this._play(this.samples.breath, vol, pan, mode === 2 ? 1.15 : mode === 0 ? 0.85 : 1, 0.4);
      return;
    }
    const ctx = this.ctx, t = ctx.currentTime;
    const sp = mode === 2 ? 0.55 : mode === 0 ? 1.35 : 1;
    const inD = 0.8 * sp, exD = 1.1 * sp;
    const out = this._out(vol * 0.9, pan, 0.4);
    // nafas olish (ichkariga, xirillab)
    const n1 = this._noise();
    const b1 = ctx.createBiquadFilter();
    b1.type = 'bandpass';
    b1.Q.value = 1.6;
    b1.frequency.setValueAtTime(420, t);
    b1.frequency.linearRampToValueAtTime(950, t + inD);
    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, t);
    g1.gain.linearRampToValueAtTime(0.35, t + inD * 0.7);
    g1.gain.linearRampToValueAtTime(0.0001, t + inD);
    n1.connect(b1).connect(g1).connect(out);
    n1.start(t);
    n1.stop(t + inD + 0.05);
    // chiqarish (baland, pastroq, xirillagan)
    const t2 = t + inD + 0.08;
    const n2 = this._noise();
    const b2 = ctx.createBiquadFilter();
    b2.type = 'bandpass';
    b2.Q.value = 1.1;
    b2.frequency.setValueAtTime(900, t2);
    b2.frequency.exponentialRampToValueAtTime(320, t2 + exD);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t2);
    g2.gain.linearRampToValueAtTime(0.6, t2 + 0.12);
    g2.gain.exponentialRampToValueAtTime(0.0001, t2 + exD);
    n2.connect(b2).connect(g2).connect(out);
    n2.start(t2);
    n2.stop(t2 + exD + 0.05);
    // tomoqdagi xirillash (uyquda xurrak kabi kuchliroq)
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(mode === 0 ? 48 : 62, t2);
    o.frequency.linearRampToValueAtTime(mode === 0 ? 40 : 52, t2 + exD);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.0001, t2);
    g3.gain.linearRampToValueAtTime(mode === 0 ? 0.32 : 0.16, t2 + 0.15);
    g3.gain.exponentialRampToValueAtTime(0.0001, t2 + exD);
    o.connect(lp).connect(g3).connect(out);
    o.start(t2);
    o.stop(t2 + exD + 0.05);
  }
  splash(vol = 1, pan = 0, big = true) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(vol, pan);
    const n = this._noise();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(big ? 1800 : 1300, t);
    bp.frequency.exponentialRampToValueAtTime(350, t + (big ? 0.8 : 0.35));
    const g = ctx.createGain();
    this._env(g, t, 0.006, big ? 0.9 : 0.35, big ? 0.9 : 0.35);
    n.connect(bp).connect(g).connect(out);
    n.start(t);
    n.stop(t + 1);
    // "bulq" tovushi
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(big ? 220 : 320, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.18);
    const og = ctx.createGain();
    this._env(og, t, 0.005, big ? 0.5 : 0.2, 0.22);
    o.connect(og).connect(out);
    o.start(t);
    o.stop(t + 0.25);
  }

  wade(vol = 0.5, pan = 0) {
    this.splash(vol * 0.6, pan, false);
  }

  step(vol = 0.25) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(vol);
    const n = this._noise();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const g = ctx.createGain();
    this._env(g, t, 0.002, 0.5, 0.06);
    n.connect(hp).connect(g).connect(out);
    n.start(t);
    n.stop(t + 0.08);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.06);
    const og = ctx.createGain();
    this._env(og, t, 0.002, 0.4, 0.08);
    o.connect(og).connect(out);
    o.start(t);
    o.stop(t + 0.1);
  }

  land(vol = 0.5) {
    this.step(vol);
    this.step(vol * 0.6);
  }

  jump() {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(0.08);
    const n = this._noise();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    const g = ctx.createGain();
    this._env(g, t, 0.01, 0.6, 0.12);
    n.connect(bp).connect(g).connect(out);
    n.start(t);
    n.stop(t + 0.15);
  }

  screech(vol = 1, pan = 0) {
    if (!this.ok) return;
    if (this.samples?.monster) {
      this._play(this.samples.monster, Math.min(1.3, vol * 0.95), pan, 0.9 + Math.random() * 0.18, 0.45);
      return;
    }
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(vol * 0.55, pan);
    const ws = ctx.createWaveShaper();
    ws.curve = this.distCurve;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7, t + 0.05);
    g.gain.setValueAtTime(0.7, t + 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    const trem = ctx.createOscillator();
    trem.frequency.value = 28;
    const tg = ctx.createGain();
    tg.gain.value = 0.35;
    const mod = ctx.createGain();
    mod.gain.value = 0.65;
    trem.connect(tg).connect(mod.gain);
    ws.connect(bp).connect(mod).connect(g).connect(out);
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const f = 520 + i * 170 + Math.random() * 60;
      o.frequency.setValueAtTime(f * 0.7, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.25);
      o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 1.35);
      const og = ctx.createGain();
      og.gain.value = 0.4;
      o.connect(og).connect(ws);
      o.start(t);
      o.stop(t + 1.45);
    }
    const n = this._noise();
    const ng = ctx.createGain();
    ng.gain.value = 0.25;
    n.connect(ng).connect(ws);
    n.start(t);
    n.stop(t + 1.45);
    trem.start(t);
    trem.stop(t + 1.45);
  }

  heartbeat(vol = 0.6) {
    if (!this.ok) return;
    const ctx = this.ctx;
    for (const [dt, v] of [[0, 1], [0.17, 0.7]]) {
      const t = ctx.currentTime + dt;
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(62, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.12);
      const g = ctx.createGain();
      this._env(g, t, 0.008, vol * v, 0.16);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.2);
    }
  }

  chime() {
    if (!this.ok) return;
    const ctx = this.ctx;
    [659, 880, 1319].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.09;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      this._env(g, t, 0.01, 0.22, 0.7);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.75);
    });
  }

  door() {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = this._noise();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 140;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1.2, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
    n.connect(lp).connect(g).connect(this.master);
    n.start(t);
    n.stop(t + 3.1);
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(90, t);
    o.frequency.linearRampToValueAtTime(60, t + 2.5);
    const og = ctx.createGain();
    this._env(og, t, 0.2, 0.06, 2.6);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 2.7);
  }

  caught() {
    if (!this.ok) return;
    if (this.samples?.monster) this._play(this.samples.monster, 1.4, 0, 0.82, 0.3);
    else this.screech(1.4, 0);
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 0.8);
    const g = ctx.createGain();
    this._env(g, t, 0.005, 1.2, 0.9);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 1);
    this.splash(1.2, 0, true);
  }

  thud(vol = 0.5, pan = 0) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(vol, pan);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.4);
    const g = ctx.createGain();
    this._env(g, t, 0.004, 0.9, 0.5);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.55);
    const n = this._noise();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const ng = ctx.createGain();
    this._env(ng, t, 0.004, 0.6, 0.6);
    n.connect(lp).connect(ng).connect(out);
    n.start(t);
    n.stop(t + 0.65);
  }

  // ---------- Qo'rqinchli monstr tovushlari ----------
  // Ovdagi monstr: suyaklar shaqirlashi (tez-tez chiqillash)
  rattle(vol = 0.5, pan = 0) {
    if (!this.ok) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const out = this._out(vol, pan, 0.35);
    const n = 7 + Math.floor(Math.random() * 7);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.028 + Math.random() * 0.03);
      const src = this._noise();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400 + Math.random() * 2200;
      bp.Q.value = 6;
      const g = ctx.createGain();
      this._env(g, t, 0.002, 0.9, 0.03);
      src.connect(bp).connect(g).connect(out);
      src.start(t);
      src.stop(t + 0.05);
    }
  }

  // Suyak qarsillashi (bosh keskin burilganda)
  boneCrack(vol = 0.4, pan = 0) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(vol, pan, 0.4);
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.045 + Math.random() * 0.02;
      const src = this._noise();
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 900;
      const g = ctx.createGain();
      this._env(g, tt, 0.001, 1.2, 0.04);
      src.connect(hp).connect(g).connect(out);
      src.start(tt);
      src.stop(tt + 0.06);
    }
  }

  // Shivirlash: qayerdandir eshitiladigan tushunarsiz pichirlash
  whisper(vol = 0.25, pan = 0) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime, dur = 1.6 + Math.random() * 1.2;
    const src = this._noise();
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.Q.value = 9;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.Q.value = 7;
    // "so'z"larni taqlid qilish: formantlar sakrab turadi
    for (let k = 0; k < dur / 0.12; k++) {
      const tt = t + k * 0.12;
      f1.frequency.setValueAtTime(500 + Math.random() * 900, tt);
      f2.frequency.setValueAtTime(1800 + Math.random() * 1600, tt);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let k = 0; k < dur / 0.18; k++) g.gain.setValueAtTime(Math.random() < 0.7 ? 0.6 + Math.random() * 0.6 : 0.05, t + k * 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const mix = ctx.createGain();
    src.connect(f1).connect(mix);
    src.connect(f2).connect(mix);
    mix.connect(g).connect(this._out(vol, pan, 0.7));
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  // Hidlash (qidirayotgan monstr)
  sniff(vol = 0.3, pan = 0) {
    if (!this.ok) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = t0 + i * 0.16;
      const src = this._noise();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2400;
      bp.Q.value = 1.2;
      const g = ctx.createGain();
      this._env(g, t, 0.02, 0.8, 0.12);
      src.connect(bp).connect(g).connect(this._out(vol, pan, 0.3));
      src.start(t);
      src.stop(t + 0.14);
    }
  }

  // Qo'rqitish zarbasi (ushlanganda): kuchli gumburlash + chiyillash
  scareHit(vol = 1) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(vol, 0, 0.5);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.7);
    const g = ctx.createGain();
    this._env(g, t, 0.005, 1.6, 0.9);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 1);
    const n = this._noise();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    const g2 = ctx.createGain();
    this._env(g2, t, 0.003, 0.9, 0.5);
    n.connect(hp).connect(g2).connect(out);
    n.start(t);
    n.stop(t + 0.6);
    const s = ctx.createOscillator();
    s.type = 'sawtooth';
    s.frequency.setValueAtTime(1800, t);
    s.frequency.linearRampToValueAtTime(2600, t + 0.4);
    const g3 = ctx.createGain();
    this._env(g3, t, 0.01, 0.25, 0.6);
    s.connect(g3).connect(out);
    s.start(t);
    s.stop(t + 0.65);
  }

  // ---------- Muz ----------
  iceStep(vol = 0.2, pan = 0) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = this._noise();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3200 + Math.random() * 1500;
    bp.Q.value = 2;
    const g = ctx.createGain();
    this._env(g, t, 0.002, 0.8, 0.07);
    src.connect(bp).connect(g).connect(this._out(vol, pan, 0.4));
    src.start(t);
    src.stop(t + 0.09);
  }

  iceCrack(vol = 0.6, pan = 0) {
    if (!this.ok) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const out = this._out(vol, pan, 0.6);
    for (let i = 0; i < 9; i++) {
      const t = t0 + i * (0.02 + Math.random() * 0.05);
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(3000 + Math.random() * 3000, t);
      o.frequency.exponentialRampToValueAtTime(400 + Math.random() * 400, t + 0.06);
      const g = ctx.createGain();
      this._env(g, t, 0.001, 0.5, 0.08);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.1);
    }
    const n = this._noise();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const g2 = ctx.createGain();
    this._env(g2, t0 + 0.1, 0.02, 1, 0.7);
    n.connect(lp).connect(g2).connect(out);
    n.start(t0 + 0.1);
    n.stop(t0 + 0.85);
  }

  // Kodli qulf tugmasi
  beep(ok = true) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = ok ? 1250 : 180;
    const g = ctx.createGain();
    this._env(g, t, 0.003, 0.12, ok ? 0.08 : 0.45);
    o.connect(g).connect(this._out(0.5, 0, 0.1));
    o.start(t);
    o.stop(t + (ok ? 0.1 : 0.5));
  }

  // Sirena (tasodifiy hodisa): uzoqdan kelayotgan qo'rqinchli uvillash
  siren(vol = 0.7, pan = 0) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime, dur = 4.2;
    const out = this._out(vol, pan, 0.6);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.55;
    const lg = ctx.createGain();
    lg.gain.value = 260;
    lfo.connect(lg).connect(o.frequency);
    o.frequency.value = 760;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.4);
    g.gain.setValueAtTime(0.5, t + dur - 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(bp).connect(g).connect(out);
    o.start(t); lfo.start(t);
    o.stop(t + dur); lfo.stop(t + dur);
  }

  // Zilzila: past gumburlash
  rumble(dur = 3, vol = 0.8) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = this._noise();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 90;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1.4, t + 0.5);
    g.gain.setValueAtTime(1.4, t + dur - 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(lp).connect(g).connect(this._out(vol, 0, 0.3));
    n.start(t);
    n.stop(t + dur + 0.1);
  }

  // Tok o'chishi: elektr chirsillashi
  buzz(vol = 0.4) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = 100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 6; i++) {
      g.gain.setValueAtTime(i % 2 ? 0.0001 : 0.25, t + i * 0.07);
    }
    g.gain.setValueAtTime(0.0001, t + 0.5);
    o.connect(g).connect(this._out(vol, 0, 0.2));
    o.start(t);
    o.stop(t + 0.55);
  }

  // Suv toshqini: shovullash
  rush(vol = 0.5) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = this._noise();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(300, t);
    lp.frequency.linearRampToValueAtTime(1200, t + 1.5);
    lp.frequency.linearRampToValueAtTime(400, t + 3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7, t + 1.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    n.connect(lp).connect(g).connect(this._out(vol, 0, 0.5));
    n.start(t);
    n.stop(t + 3.3);
  }

  click() {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.value = 520;
    const g = ctx.createGain();
    this._env(g, t, 0.003, 0.12, 0.08);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.1);
  }
}
