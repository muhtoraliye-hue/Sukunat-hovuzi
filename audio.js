// Barcha tovushlar WebAudio bilan sintez qilinadi (fayl kerak emas)
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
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
      this.master.gain.value = 0.9;
      this.master.connect(this.comp).connect(ctx.destination);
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
      this._ambient();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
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

  _out(vol, pan = 0) {
    const g = this.ctx.createGain();
    g.gain.value = vol;
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p).connect(this.master);
    } else g.connect(this.master);
    return g;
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
    // past g'uvillash
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    lp.connect(amb);
    for (const f of [55, 55.7, 82.4]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.11;
      o.connect(g).connect(lp);
      o.start();
    }
    // lampa vizillashi
    const hum = ctx.createOscillator();
    hum.type = 'sawtooth';
    hum.frequency.value = 120;
    const hb = ctx.createBiquadFilter();
    hb.type = 'bandpass';
    hb.frequency.value = 2400;
    hb.Q.value = 8;
    const hg = ctx.createGain();
    hg.gain.value = 0.012;
    hum.connect(hb).connect(hg).connect(amb);
    hum.start();
    // suv chayqalishi
    const n = this._noise();
    const nl = ctx.createBiquadFilter();
    nl.type = 'lowpass';
    nl.frequency.value = 650;
    const ng = ctx.createGain();
    ng.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.23;
    const lg = ctx.createGain();
    lg.gain.value = 0.035;
    lfo.connect(lg).connect(ng.gain);
    n.connect(nl).connect(ng).connect(amb);
    n.start();
    lfo.start();
    // monstr xirillashi (yaqinlashganda)
    const gn = this._noise();
    const gl = ctx.createBiquadFilter();
    gl.type = 'bandpass';
    gl.frequency.value = 220;
    gl.Q.value = 1.5;
    const gg = ctx.createGain();
    gg.gain.value = 0;
    const glfo = ctx.createOscillator();
    glfo.frequency.value = 5.5;
    const glg = ctx.createGain();
    glg.gain.value = 0.5;
    const gmod = ctx.createGain();
    gmod.gain.value = 0.5;
    glfo.connect(glg).connect(gmod.gain);
    gn.connect(gl).connect(gmod).connect(gg).connect(this.master);
    gn.start();
    glfo.start();
    this.growlGain = gg;
  }

  ambience(on) {
    if (!this.ctx) return;
    this.amb.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.8);
    if (!on) this.growlGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
  }

  setDanger(x) {
    if (!this.ctx) return;
    this.growlGain.gain.setTargetAtTime(x * 0.5, this.ctx.currentTime, 0.15);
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
    this.screech(1.4, 0);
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
