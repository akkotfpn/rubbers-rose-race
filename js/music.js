// =============================================================
// music.js — Banda de jazz gerada em código: blues de 12 compassos
// em dó menor com swing. Baixo caminhante, prato, escovinha, piano e um
// trompete com surdina improvisando sobre frases próprias.
// Composição original, montada nota a nota na Web Audio API.
// =============================================================
'use strict';

const Music = {
  beat: 0, next: 0, on: false, bpm: 112, target: 112,
  // acordes: [fundamental (nota MIDI do baixo), intervalos do acorde]
  FORM: (() => {
    const i = [36, [0, 3, 7, 10]], iv = [41, [0, 3, 7, 10]], V = [43, [0, 4, 7, 10]], VI = [44, [0, 4, 7, 10]];
    return [i, iv, i, i, iv, iv, i, i, VI, V, i, V];
  })(),
  SCALE: [60, 63, 65, 66, 67, 70, 72, 75, 77, 78, 79],      // blues de dó
  // frases do trompete: [tempo dentro de 2 compassos, grau da escala, duração]
  LICKS: [
    [[0, 4, .6], [.67, 5, .3], [1, 6, .9], [2.67, 5, .3], [3, 4, .6], [3.67, 3, .3], [4, 2, 1.6]],
    [[.67, 6, .3], [1, 7, .6], [1.67, 6, .3], [2, 5, .9], [4, 4, .6], [4.67, 2, .3], [5, 1, 1.4]],
    [[0, 0, .3], [.67, 1, .3], [1, 2, .3], [1.67, 3, .3], [2, 4, 1.4], [4.67, 5, .3], [5, 4, .9]],
    [[1, 8, .5], [1.67, 7, .3], [2, 6, .5], [2.67, 7, .3], [3, 6, 1.2], [5, 4, .4], [5.67, 5, .3], [6, 6, 1]],
    [],                                                       // respiro
  ],

  midi(n) { return 440 * Math.pow(2, (n - 69) / 12); },

  // chamado a cada passo do jogo; agenda ~0,25 s à frente
  update(state, paused, lastLap) {
    if (!Sound.ready || Sound.ctx.state !== 'running') return;
    const c = Sound.ctx, t = c.currentTime;
    const racing = state === 'race' || state === 'countdown' || state === 'finish';
    this.target = racing ? (lastLap ? 208 : 184) : 116;
    const vol = Settings.get('musica') * (paused ? 0.35 : 1) * (racing ? 1.9 : 1.6);
    Sound.musicBus.gain.setTargetAtTime(vol, t, 0.2);
    if (Settings.get('musica') === 0) { this.next = 0; return; }
    if (this.next < t) this.next = t + 0.05;                  // começo ou aba que dormiu
    while (this.next < t + 0.25) {
      if (this.beat % 4 === 0) this.bpm = this.target;        // muda o andamento no compasso
      const q = 60 / this.bpm;
      this.play(this.beat, this.next, q, racing);
      this.next += q; this.beat++;
    }
  },

  play(beat, t, q, hot) {
    const bar = Math.floor(beat / 4) % 12, b = beat % 4;
    const [root, ch] = this.FORM[bar], nx = this.FORM[(bar + 1) % 12][0];
    const sw = q * 0.66, R = Math.random;
    // baixo caminhante: fundamental, terça, quinta, aproximação cromática
    const bass = [root, root + ch[1], root + ch[2], nx + (R() < 0.5 ? -1 : 1)][b];
    this.tone(bass, t, q * 0.85, 'triangle', 0.3, 700);
    // prato (tim, tim-ti) e escovinha no 2 e no 4
    this.hiss(t, 0.09, 0.05, 6000);
    if (b % 2) { this.hiss(t + sw, 0.05, 0.035, 6500); this.hiss(t, 0.14, 0.08, 1800); }
    if (hot && b === 0) this.tone(28, t, 0.12, 'sine', 0.3, 300);
    // piano sincopado
    const comp = hot ? (b === 1 || (b === 3 && R() < 0.5)) : (b === 1 && bar % 2 === 0) || (b === 3 && R() < 0.35);
    if (comp) for (const k of [1, 2, 3]) this.tone(root + 24 + ch[k], t + (b === 3 ? sw : 0), 0.16, 'triangle', 0.075, 2200);
    // trompete com surdina: sorteia uma frase a cada 2 compassos
    if (b === 0 && bar % 2 === 0) {
      const lick = this.LICKS[Math.floor(R() * this.LICKS.length)];
      for (const [when, deg, dur] of lick) this.horn(this.SCALE[deg], t + when * q, dur * q);
    }
  },

  tone(n, t, dur, type, vol, cut) {
    const c = Sound.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = type; o.frequency.value = this.midi(n);
    f.type = 'lowpass'; f.frequency.value = cut;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(Sound.musicBus);
    o.start(t); o.stop(t + dur + 0.03);
  },

  horn(n, t, dur) {
    const c = Sound.ctx, o = c.createOscillator(), v = c.createOscillator(), vg = c.createGain();
    const f = c.createBiquadFilter(), g = c.createGain(), hz = this.midi(n);
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(hz * 0.96, t); o.frequency.exponentialRampToValueAtTime(hz, t + 0.05);
    v.frequency.value = 5.8; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(hz * 0.012, t + dur);
    v.connect(vg); vg.connect(o.frequency);
    f.type = 'bandpass'; f.Q.value = 1.6; f.frequency.value = 1300;      // a surdina "uá"
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.03);
    g.gain.setTargetAtTime(0.0001, t + dur * 0.75, 0.05);
    o.connect(f); f.connect(g); g.connect(Sound.musicBus);
    o.start(t); v.start(t); o.stop(t + dur + 0.25); v.stop(t + dur + 0.25);
  },

  hiss(t, dur, vol, hp) {
    const c = Sound.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = Sound.noiseBuf; f.type = 'highpass'; f.frequency.value = hp;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f); f.connect(g); g.connect(Sound.musicBus);
    n.start(t, Math.random()); n.stop(t + dur + 0.02);
  },
};
