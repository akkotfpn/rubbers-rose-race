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
  // Volume geral 0..1 (começa em 30%; fica salvo no navegador). Teclas − e +.
  volume: (() => { const v = parseFloat(localStorage.getItem('rhr.volume')); return isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.3; })(),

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

    // master = canal dos EFEITOS; musicBus = canal da música; os dois
    // passam pelo volume geral (out).
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : this.volume;
    this.master = ctx.createGain();
    this.master.gain.value = Settings.get('efeitos');
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0;
    const radio = ctx.createBiquadFilter(); radio.type = 'highpass'; radio.frequency.value = 70;
    this.master.connect(this.out); this.musicBus.connect(radio); radio.connect(this.out);
    Settings.onChange((k, v) => { if (k === 'efeitos') this.master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); });
    // Cadeia de saída: filtro "rádio de época" (corta o chiado agudo que
    // estoura) → compressor suave → limitador → alto-falante.
    const warm = ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 6500; warm.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 18; comp.ratio.value = 3;
    comp.attack.value = 0.008; comp.release.value = 0.25;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20;
    lim.attack.value = 0.002; lim.release.value = 0.1;
    const outG = ctx.createGain(); outG.gain.value = 0.85;
    this.out.connect(warm); warm.connect(comp); comp.connect(lim); lim.connect(outG); outG.connect(ctx.destination);
    this.comp = this.out;      // retorno do eco também obedece ao volume

    // Buffer de ruído branco reutilizado por vários efeitos
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this._initReverb();
    this._initEngine();
    this._initSkid();
    this._initRain();
    this._initRumble();
    this.ready = true;
  },

  toggleMute() {
    this.muted = !this.muted;
    this._applyVolume();
  },

  // muda o volume em passos de 10% e salva
  changeVolume(delta) {
    this.volume = Math.round(Math.min(1, Math.max(0, this.volume + delta)) * 10) / 10;
    this.muted = false;
    try { localStorage.setItem('rhr.volume', String(this.volume)); } catch (e) {}
    this._applyVolume();
    return this.volume;
  },

  _applyVolume() {
    if (this.out) this.out.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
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
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; lp.Q.value = 1.4;
    const amp = c.createGain(); amp.gain.value = 0.55;
    // LFO senoidal (a quadrada dava estalos = som "estourado")
    const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 8;
    const lfoG = c.createGain(); lfoG.gain.value = 0.22;
    lfo.connect(lfoG); lfoG.connect(amp.gain);
    const out = c.createGain(); out.gain.value = 0;
    o1.connect(lp); o2.connect(lp); lp.connect(amp); amp.connect(out); out.connect(this.master);
    o1.start(); o2.start(); lfo.start();
    this.eng = { o1, o2, lp, lfo, out };
  },

  // pct = velocidade / velocidade máxima (o carro anda em m/s; 1.0 ≈ 150 km/h,
  // até ~1.35 no turbo). O motor sobe de giro dentro de cada "marcha" e cai
  // um pouco na troca, como um calhambeque de 3 marchas.
  setEngine(on, pct, throttle, boost) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, e = this.eng;
    const GEARS = [0, 0.33, 0.66, 1.0];
    let g = 0;
    while (g < GEARS.length - 2 && pct > GEARS[g + 1]) g++;
    const span = GEARS[g + 1] - GEARS[g];
    const rev = Math.min(1.3, (pct - GEARS[g]) / span);       // giro dentro da marcha
    const mix = 0.55 * (0.35 + rev * 0.65) + 0.45 * Math.min(pct, 1.35);
    const f = 42 + mix * 150 + throttle * 14 + (boost ? 45 : 0);
    e.o1.frequency.setTargetAtTime(f, t, 0.06);
    e.o2.frequency.setTargetAtTime(f * 0.502, t, 0.06);
    e.lfo.frequency.setTargetAtTime(6 + pct * 26, t, 0.06);
    e.lp.frequency.setTargetAtTime(300 + pct * 900 + throttle * 250, t, 0.06);
    e.out.gain.setTargetAtTime(on ? 0.13 + throttle * 0.07 : 0, t, 0.1);
  },

  // Derrapagem: ruído em banda + um "guincho" com vibrato
  _initSkid() {
    const c = this.ctx;
    const n = this._noise();
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1.2;
    const sq = c.createOscillator(); sq.type = 'triangle'; sq.frequency.value = 950;
    const vib = c.createOscillator(); vib.frequency.value = 23;
    const vibG = c.createGain(); vibG.gain.value = 60;
    vib.connect(vibG); vibG.connect(sq.frequency);
    const sqG = c.createGain(); sqG.gain.value = 0.1;
    const out = c.createGain(); out.gain.value = 0;
    n.connect(bp); bp.connect(out);
    sq.connect(sqG); sqG.connect(out);
    out.connect(this.master);
    n.start(); sq.start(); vib.start();
    this.skid = { out };
  },

  setSkid(amount) {
    if (!this.ready) return;
    this.skid.out.gain.setTargetAtTime(amount * 0.14, this.ctx.currentTime, 0.08);
  },

  // Chuva: ruído filtrado bem baixinho
  _initRain() {
    const c = this.ctx;
    const n = this._noise();
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000;
    const out = c.createGain(); out.gain.value = 0;
    const roof = c.createGain(); roof.gain.value = 1;     // abafado sob o viaduto
    n.connect(hp); hp.connect(lp); lp.connect(out); out.connect(roof); roof.connect(this.master);
    n.start();
    this.rain = { out, roof };
  },

  setRain(v) {
    if (!this.ready) return;
    this.rain.out.gain.setTargetAtTime(v * 0.045, this.ctx.currentTime, 0.3);
  },

  // ---------- Eco sob o viaduto (ideia 367) ----------
  // Reverberação por convolução com uma resposta ao impulso sintética
  // (ruído decaindo + "tapas" de eco nas paredes de pedra), somada a um
  // eco curto com realimentação. Tudo que passa pelo master alimenta o envio.
  _initReverb() {
    const c = this.ctx, sr = c.sampleRate;
    const len = Math.floor(sr * 2.4);
    const ir = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) * 0.6;
      }
      // reflexões iniciais (arcos de ferro e pilares)
      for (const [ms, a] of [[23, 0.9], [41, 0.6], [67, 0.5], [97, 0.35], [131, 0.25]]) {
        const k = Math.floor(sr * (ms + ch * 3) / 1000);
        if (k < len) d[k] += a * (ch ? -1 : 1);
      }
    }
    const conv = c.createConvolver(); conv.buffer = ir;
    const send = c.createGain(); send.gain.value = 0;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 160;
    // eco curto ("slapback") com realimentação
    const dly = c.createDelay(1); dly.delayTime.value = 0.13;
    const fb = c.createGain(); fb.gain.value = 0.38;
    const dlyLp = c.createBiquadFilter(); dlyLp.type = 'lowpass'; dlyLp.frequency.value = 2200;
    this.master.connect(send);
    send.connect(hp);
    hp.connect(conv); conv.connect(this.comp);
    hp.connect(dly); dly.connect(dlyLp); dlyLp.connect(fb); fb.connect(dly); dlyLp.connect(this.comp);
    this.verb = { send };
    this.tunnel = 0;
  },

  // 0 = céu aberto, 1 = bem debaixo do viaduto
  setTunnel(v) {
    if (!this.ready) return;
    v = Math.max(0, Math.min(1, v));
    if (Math.abs(v - this.tunnel) < 0.01) return;
    this.tunnel = v;
    const t = this.ctx.currentTime;
    this.verb.send.gain.setTargetAtTime(v * 0.55, t, 0.08);
    this.rain.roof.gain.setTargetAtTime(1 - v * 0.75, t, 0.1);
  },

  // ---------- Trepidação no paralelepípedo / calçada ----------
  // Ruído grave "picado" por um LFO quadrado (pneu batendo nas pedras)
  // + baque de baixa frequência. Ritmo acompanha a velocidade.
  _initRumble() {
    const c = this.ctx;
    const n = this._noise();
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 3;
    const chop = c.createGain(); chop.gain.value = 0.5;
    const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 12;
    const lfoG = c.createGain(); lfoG.gain.value = 0.5;
    lfo.connect(lfoG); lfoG.connect(chop.gain);
    const thump = c.createOscillator(); thump.type = 'triangle'; thump.frequency.value = 55;
    const thG = c.createGain(); thG.gain.value = 0.5;
    const out = c.createGain(); out.gain.value = 0;
    n.connect(lp); lp.connect(chop);
    thump.connect(thG); thG.connect(chop);
    chop.connect(out); out.connect(this.master);
    n.start(); lfo.start(); thump.start();
    this.rumble = { out, lfo, thump, lp, on: -1 };
  },

  // amount 0..1 (0 = asfalto liso), pct = velocidade relativa
  setRumble(amount, pct = 0) {
    if (!this.ready) return;
    const r = this.rumble, t = this.ctx.currentTime;
    const a = amount * Math.min(1, pct * 1.6);
    if (a < 0.005 && r.on === 0) return;
    r.on = a < 0.005 ? 0 : 1;
    r.out.gain.setTargetAtTime(a * 0.18, t, 0.04);
    r.lfo.frequency.setTargetAtTime(7 + pct * 26, t, 0.05);
    r.thump.frequency.setTargetAtTime(45 + pct * 30, t, 0.05);
    r.lp.frequency.setTargetAtTime(200 + pct * 260, t, 0.05);
  },

  // ---------- Efeitos pontuais ----------

  // Envelope simples: sobe rápido e decai exponencialmente
  _env(g, t, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  },

  beep(freq = 440, dur = 0.18, type = 'square', vol = 0.12) {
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
    this._env(g, t, 0.24, 0.01, 0.75);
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
    const g = c.createGain(); this._env(g, t, 0.2, 0.005, 0.22);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200;
    o.connect(lp); lp.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.25);
    const n = this._noise();
    const ng = c.createGain(); this._env(ng, t, 0.14, 0.002, 0.08);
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
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
    g.gain.setValueAtTime(0.16, t + 0.75);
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
    const g = c.createGain(); this._env(g, t, 0.12, 0.02, 0.45);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.5);
    const n = this._noise();
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(3500, t + 0.5);
    const ng = c.createGain(); this._env(ng, t, 0.18, 0.05, 0.6);
    n.connect(bp); bp.connect(ng); ng.connect(this.master);
    n.start(t); n.stop(t + 0.65);
  },

  // Trovão: ruído grave e longo, com um segundo estalo
  thunder() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    for (const [delay, peak, dur] of [[0, 0.4, 3.2], [0.35, 0.28, 2.2]]) {
      const n = this._noise();
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
      const g = c.createGain(); this._env(g, t + delay, peak, 0.08, dur);
      n.connect(lp); lp.connect(g); g.connect(this.master);
      n.start(t + delay); n.stop(t + delay + dur + 0.1);
    }
  },
};
