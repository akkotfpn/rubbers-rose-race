// =============================================================
// audio.js — Sons gerados em tempo real com a Web Audio API.
// Motor "putt-putt" de calhambeque, derrapagem, chuva, buzina
// "a-uu-ga", boing, bonk, trovão e o "zuuum" do turbo.
// Nenhum arquivo de áudio externo.
// =============================================================
'use strict';

const Sound = {
  ctx: null,
  master: null,
  ready: false,
  muted: false,

  // O navegador só libera áudio depois de um gesto do usuário:
  // chamamos init() na primeira tecla/clique/botão do controle.
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // Buffer de ruído branco reutilizado por vários efeitos
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this._initEngine();
    this._initSkid();
    this._initRain();
    this.ready = true;
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime, 0.05);
  },

  _noise() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    return s;
  },

  // ---------- Sons contínuos ----------

  // Motor: dente-de-serra + quadrada filtradas, com volume "pulsando"
  // por um LFO (o putt-putt-putt de carro antigo).
  _initEngine() {
    const c = this.ctx;
    const o1 = c.createOscillator(); o1.type = 'sawtooth';
    const o2 = c.createOscillator(); o2.type = 'square';
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; lp.Q.value = 5;
    const amp = c.createGain(); amp.gain.value = 0.55;
    const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 8;
    const lfoG = c.createGain(); lfoG.gain.value = 0.4;
    lfo.connect(lfoG); lfoG.connect(amp.gain);
    const out = c.createGain(); out.gain.value = 0;
    o1.connect(lp); o2.connect(lp); lp.connect(amp); amp.connect(out); out.connect(this.master);
    o1.start(); o2.start(); lfo.start();
    this.eng = { o1, o2, lp, lfo, out };
  },

  setEngine(on, pct, throttle, boost) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, e = this.eng;
    const f = 42 + pct * 150 + throttle * 14 + (boost ? 45 : 0);
    e.o1.frequency.setTargetAtTime(f, t, 0.06);
    e.o2.frequency.setTargetAtTime(f * 0.502, t, 0.06);
    e.lfo.frequency.setTargetAtTime(6 + pct * 26, t, 0.06);
    e.lp.frequency.setTargetAtTime(350 + pct * 1300 + throttle * 400, t, 0.06);
    e.out.gain.setTargetAtTime(on ? 0.12 + throttle * 0.07 : 0, t, 0.1);
  },

  // Derrapagem: ruído em banda + um "guincho" com vibrato
  _initSkid() {
    const c = this.ctx;
    const n = this._noise();
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 2.5;
    const sq = c.createOscillator(); sq.type = 'triangle'; sq.frequency.value = 950;
    const vib = c.createOscillator(); vib.frequency.value = 23;
    const vibG = c.createGain(); vibG.gain.value = 60;
    vib.connect(vibG); vibG.connect(sq.frequency);
    const sqG = c.createGain(); sqG.gain.value = 0.25;
    const out = c.createGain(); out.gain.value = 0;
    n.connect(bp); bp.connect(out);
    sq.connect(sqG); sqG.connect(out);
    out.connect(this.master);
    n.start(); sq.start(); vib.start();
    this.skid = { out };
  },

  setSkid(amount) {
    if (!this.ready) return;
    this.skid.out.gain.setTargetAtTime(amount * 0.22, this.ctx.currentTime, 0.05);
  },

  // Chuva: ruído filtrado bem baixinho
  _initRain() {
    const c = this.ctx;
    const n = this._noise();
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000;
    const out = c.createGain(); out.gain.value = 0;
    n.connect(hp); hp.connect(lp); lp.connect(out); out.connect(this.master);
    n.start();
    this.rain = { out };
  },

  setRain(v) {
    if (!this.ready) return;
    this.rain.out.gain.setTargetAtTime(v * 0.06, this.ctx.currentTime, 0.3);
  },

  // ---------- Efeitos pontuais ----------

  // Envelope simples: sobe rápido e decai exponencialmente
  _env(g, t, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  },

  beep(freq = 440, dur = 0.18, type = 'square', vol = 0.25) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = c.createGain();
    this._env(g, t, vol, 0.01, dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  },

  // BOING de mola
  boing() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(460, t + 0.06);
    o.frequency.exponentialRampToValueAtTime(200, t + 0.7);
    const vib = c.createOscillator(); vib.frequency.value = 15;
    const vg = c.createGain(); vg.gain.value = 55;
    vib.connect(vg); vg.connect(o.frequency);
    const g = c.createGain();
    this._env(g, t, 0.45, 0.01, 0.75);
    o.connect(g); g.connect(this.master);
    o.start(t); vib.start(t); o.stop(t + 0.8); vib.stop(t + 0.8);
  },

  // BONK de batida
  bonk() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'square';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.2);
    const g = c.createGain(); this._env(g, t, 0.35, 0.005, 0.22);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200;
    o.connect(lp); lp.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.25);
    const n = this._noise();
    const ng = c.createGain(); this._env(ng, t, 0.3, 0.002, 0.08);
    n.connect(ng); ng.connect(this.master);
    n.start(t); n.stop(t + 0.1);
  },

  // Buzina "A-UU-GA" de calhambeque
  horn() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 3); }
    shaper.curve = curve;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 6;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.03);
    g.gain.setValueAtTime(0.3, t + 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    for (const det of [1, 1.26]) {
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(170 * det, t);
      o.frequency.exponentialRampToValueAtTime(330 * det, t + 0.35);
      o.frequency.setValueAtTime(330 * det, t + 0.6);
      o.frequency.exponentialRampToValueAtTime(250 * det, t + 0.9);
      o.connect(shaper);
      o.start(t); o.stop(t + 1);
    }
    shaper.connect(lp); lp.connect(g); g.connect(this.master);
  },

  // ZUUUM do turbo: apito subindo + sopro de ruído
  whoosh() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(420, t);
    o.frequency.exponentialRampToValueAtTime(1900, t + 0.35);
    const g = c.createGain(); this._env(g, t, 0.22, 0.02, 0.45);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.5);
    const n = this._noise();
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(3500, t + 0.5);
    const ng = c.createGain(); this._env(ng, t, 0.35, 0.05, 0.6);
    n.connect(bp); bp.connect(ng); ng.connect(this.master);
    n.start(t); n.stop(t + 0.65);
  },

  // Trovão: ruído grave e longo, com um segundo estalo
  thunder() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    for (const [delay, peak, dur] of [[0, 0.7, 3.2], [0.35, 0.5, 2.2]]) {
      const n = this._noise();
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
      const g = c.createGain(); this._env(g, t + delay, peak, 0.08, dur);
      n.connect(lp); lp.connect(g); g.connect(this.master);
      n.start(t + delay); n.stop(t + delay + dur + 0.1);
    }
  },
};
