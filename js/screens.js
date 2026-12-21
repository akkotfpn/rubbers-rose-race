// =============================================================
// screens.js — Cartelas de cinema mudo: abertura do estúdio,
// título, pausa e "THE END". Todas com moldura ornamentada tremida.
// Etapa 2: a cena 3D é desenhada por baixo desta camada, então o
// título e o THE END usam cartelas semitransparentes e deixam a
// cidade na chuva aparecer ao fundo. A abertura continua opaca.
// =============================================================
'use strict';

const Screens = {
  bg: null,
  veil: null,

  init(ctx) {
    const { W, H } = CONFIG;
    // Fundo de cartela: "luz de projetor" no centro
    this.bg = ctx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, H * 0.95);
    this.bg.addColorStop(0, '#3a3a3a');
    this.bg.addColorStop(0.55, '#1b1b1b');
    this.bg.addColorStop(1, '#060606');
    // Véu sobre a cena 3D: centro quase limpo, bordas escuras (vinheta de cartela)
    this.veil = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 1.0);
    this.veil.addColorStop(0, 'rgba(0,0,0,0.18)');
    this.veil.addColorStop(0.7, 'rgba(0,0,0,0.5)');
    this.veil.addColorStop(1, 'rgba(0,0,0,0.88)');
  },

  // Pôster do título (assets/titulo.webp)
  async load() { this.poster = new Image(); this.poster.src = 'assets/titulo.webp'; await this.poster.decode(); },

  // Escurece a cena 3D por trás (em vez de fundo opaco)
  dim(ctx) {
    ctx.fillStyle = this.veil;
    ctx.fillRect(0, 0, CONFIG.W, CONFIG.H);
  },

  // Painel de vidro fosco com filete duplo, para o texto ficar legível
  card(ctx, x, y, w, h, boil, alpha = 0.72) {
    const p = new Pen(ctx, 3500 + boil, 1.6);
    const k = 28;
    const oct = (a, b, ww, hh, kk) => [[a + kk, b], [a + ww - kk, b], [a + ww, b + kk], [a + ww, b + hh - kk], [a + ww - kk, b + hh], [a + kk, b + hh], [a, b + hh - kk], [a, b + kk]];
    p.poly(oct(x, y, w, h, k), 50).paint(`rgba(8,8,8,${alpha})`, 5, '#e8e8e8');
    p.poly(oct(x + 14, y + 14, w - 28, h - 28, k - 8), 50).paint(null, 2, '#a8a8a8');
  },

  // Moldura dupla com cantoneiras art déco
  frame(ctx, boil, inset = 70) {
    const { W, H } = CONFIG;
    const p = new Pen(ctx, 3000 + boil, 2);
    const x0 = inset, y0 = inset, x1 = W - inset, y1 = H - inset;
    p.rect(x0, y0, x1 - x0, y1 - y0).paint(null, 6, '#e8e8e8');
    p.rect(x0 + 18, y0 + 18, x1 - x0 - 36, y1 - y0 - 36).paint(null, 2.5, '#bdbdbd');
    // cantoneiras: leque de raios + arabesco
    for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 4) * Math.PI / 2;
        const r = 90;
        p.line([[cx + sx * 18, cy + sy * 18], [cx + sx * (18 + Math.cos(a) * r), cy + sy * (18 + Math.sin(a) * r)]]).paint(null, 2.5, '#d6d6d6');
      }
      p.smooth([[cx + sx * 120, cy + sy * 40], [cx + sx * 150, cy + sy * 10], [cx + sx * 180, cy + sy * 40], [cx + sx * 150, cy + sy * 55]]).paint(null, 3, '#d6d6d6');
      p.smooth([[cx + sx * 40, cy + sy * 120], [cx + sx * 10, cy + sy * 150], [cx + sx * 40, cy + sy * 180], [cx + sx * 55, cy + sy * 150]]).paint(null, 3, '#d6d6d6');
    }
  },

  // Linha decorativa com losango no meio
  divider(ctx, cx, y, w, boil) {
    const p = new Pen(ctx, 4000 + boil + y, 1.5);
    p.line([[cx - w / 2, y], [cx - 30, y]]).paint(null, 3, '#d0d0d0');
    p.line([[cx + 30, y], [cx + w / 2, y]]).paint(null, 3, '#d0d0d0');
    p.poly([[cx, y - 14], [cx + 18, y], [cx, y + 14], [cx - 18, y]]).paint('#e8e8e8', 2);
  },

  clear(ctx) {
    ctx.fillStyle = this.bg;
    ctx.fillRect(0, 0, CONFIG.W, CONFIG.H);
  },

  // Texto com leve tremor (cartela escrita à mão)
  t(ctx, str, x, y, size, boil, opts = {}) {
    const p = new Pen(ctx, 5000 + boil * 13 + y, 1.2);
    ctx.font = `${opts.italic ? 'italic ' : ''}${opts.weight || 'bold'} ${size}px ${FONT}`;
    ctx.textAlign = opts.align || 'center';
    ctx.textBaseline = 'middle';
    if (opts.spacing && 'letterSpacing' in ctx) ctx.letterSpacing = `${opts.spacing}px`;
    p.text(str, x, y, opts.fill || '#ececec', opts.stroke || null, opts.lw || 0);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  },

  // ---- Abertura: "AKKO'S CORPORATION apresenta" ----
  intro(ctx, t, boil) {
    const { W, H } = CONFIG;
    this.clear(ctx);
    this.frame(ctx, boil);
    this.t(ctx, 'uma produção', W / 2, H / 2 - 170, 40, boil, { italic: true, weight: 'normal', fill: '#cfcfcf' });
    this.divider(ctx, W / 2, H / 2 - 110, 700, boil);
    this.t(ctx, CONFIG.ESTUDIO, W / 2, H / 2, 112, boil, { spacing: 6, stroke: '#000', lw: 10 });
    this.divider(ctx, W / 2, H / 2 + 110, 700, boil);
    this.t(ctx, 'apresenta', W / 2, H / 2 + 175, 44, boil, { italic: true, weight: 'normal', fill: '#cfcfcf' });
    // íris abrindo no começo e fade no final
    if (t < 0.8) FX.iris(ctx, W / 2, H / 2, Util.easeOut(0, 1300, t / 0.8));
    if (t > 3.6) {
      ctx.fillStyle = `rgba(0,0,0,${Util.clamp((t - 3.6) / 0.6, 0, 1)})`;
      ctx.fillRect(0, 0, W, H);
    }
  },

  // ---- Título ----
  title(ctx, t, boil) {
    const { W, H } = CONFIG;
    // pôster com zoom lento (projetor "respirando")
    const im = this.poster;
    const k = Math.max(W / im.width, H / im.height) * (1.03 + 0.02 * Math.sin(t * 0.25));
    ctx.drawImage(im, (W - im.width * k) / 2 + Math.sin(t * 0.18) * 10, (H - im.height * k) / 2, im.width * k, im.height * k);
    ctx.fillStyle = this.veil; ctx.globalAlpha = 0.55; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    // chuva em movimento por cima
    ctx.strokeStyle = 'rgba(255,255,255,0.32)'; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i < 130; i++) {
      const sp = 1500 + (i * 137) % 900, y = (i * 311 + t * sp) % (H + 120) - 60, x = (i * 173.7) % (W + 200) - y * 0.12;
      ctx.moveTo(x, y); ctx.lineTo(x - 7, y + 46 + i % 30);
    }
    ctx.stroke();
    // relâmpago raro
    const z = t % 11; if (t > 5 && z < 0.22 && z % 0.11 < 0.06) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0, 0, W, H); }

    this.t(ctx, `${CONFIG.ESTUDIO} apresenta`, 960, 62, 32, boil, { italic: true, weight: 'normal', fill: '#e0e0e0', stroke: '#000', lw: 6 });
    this.t(ctx, 'RUBBER HOSE', 960, 150, 116, boil, { spacing: 6, stroke: '#000', lw: 20 });
    this.t(ctx, 'RACE', 960, 262, 116, boil, { spacing: 24, stroke: '#000', lw: 20 });
    this.card(ctx, 1290, 590, 590, 390, boil, 0.88);      // itens: menu.js
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, H - 62, W, 50);
    this.t(ctx, Input.usingPad ? 'RT acelera · LT freia · LB/RB freio de mão · Ⓑ turbo · Ⓨ buzina · Select volta à pista · Start pausa'
      : 'Setas/WASD dirigir · Espaço freio de mão · Shift turbo · R volta à pista · H buzina · Esc pausa · F tela cheia · − + volume',
      W / 2, H - 36, 26, boil, { weight: 'normal', fill: '#d0d0d0' });
    if (t < 0.6) FX.iris(ctx, W / 2, H / 2, Util.easeOut(0, 1300, t / 0.6));
  },

  // ---- Pausa (por cima da cena congelada) ----
  pause(ctx, boil) {
    const { W, H } = CONFIG;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);
    const p = new Pen(ctx, 6000 + boil, 2);
    p.rect(W / 2 - 480, H / 2 - 260, 960, 540).paint('rgba(20,20,20,0.92)', 6, '#e8e8e8');
    p.rect(W / 2 - 462, H / 2 - 242, 924, 504).paint(null, 2.5, '#bdbdbd');
    this.t(ctx, 'INTERVALO', W / 2, H / 2 - 165, 96, boil, { spacing: 8, stroke: '#000', lw: 10 });
    this.divider(ctx, W / 2, H / 2 - 92, 520, boil);
  },

  // Tabela de chegada (posição, piloto, tempo, melhor volta)
  standings(ctx, g, boil) {
    const x = CONFIG.W / 2 - 620, w = 1240;
    this.t(ctx, 'melhor volta', x + w - 30, 388, 26, boil, { align: 'right', weight: 'normal', italic: true, fill: '#a8a8a8' });
    this.t(ctx, 'tempo', x + w - 330, 388, 26, boil, { align: 'right', weight: 'normal', italic: true, fill: '#a8a8a8' });
    g.results.forEach((r, i) => {
      const y = 445 + i * 72;
      if (r.player) { ctx.fillStyle = 'rgba(236,236,236,0.92)'; ctx.fillRect(x, y - 32, w, 64); }
      const fill = r.player ? '#111' : '#e0e0e0';
      this.t(ctx, `${i + 1}º`, x + 40, y + 2, 46, boil, { align: 'left', fill });
      CarArt.portrait(ctx, r.id, x + 168, y, 31);
      this.t(ctx, r.nome, x + 225, y + 2, 40, boil, { align: 'left', fill });
      this.t(ctx, Util.formatTime(r.time), x + w - 330, y + 2, 36, boil, { align: 'right', fill });
      this.t(ctx, Util.formatTime(r.best), x + w - 30, y + 2, 32, boil, { align: 'right', fill, weight: 'normal' });
    });
  },

  // ---- Final: cartela "THE END" ----
  end(ctx, t, boil, g) {
    const { W, H } = CONFIG;
    // fundo de projetor translúcido: a cidade fica visível, bem escura
    ctx.save();
    ctx.globalAlpha = 0.86;
    this.clear(ctx);
    ctx.restore();
    this.frame(ctx, boil);
    const s = t < 0.5 ? Util.easeOut(0.4, 1, t / 0.5) : 1;
    ctx.save();
    ctx.translate(W / 2, 235);
    ctx.scale(s, s);
    this.t(ctx, 'THE END', 0, 0, 150, boil, { italic: true, stroke: '#000', lw: 14, spacing: 10 });
    ctx.restore();
    this.divider(ctx, W / 2, 335, 800, boil);
    if (g.results.length > 1) this.standings(ctx, g, boil);
    else {
      this.t(ctx, g.newRecord ? 'NOVO RECORDE!' : `${CONFIG.PISTA} — concluída!`, W / 2, 410, 50, boil, { italic: true });
      this.t(ctx, `Tempo total  ${Util.formatTime(g.player.finishTime)}`, W / 2, 500, 50, boil);
      this.t(ctx, `Melhor volta  ${Util.formatTime(g.bestLap)}`, W / 2, 570, 42, boil, { fill: '#c8c8c8' });
      if (g.ghost.best) this.t(ctx, `Recorde (fantasma)  ${Util.formatTime(g.ghost.best.t)}`, W / 2, 635, 42, boil, { fill: '#c8c8c8' });
      const laps = g.lapTimes.map((x, k) => `${k + 1}ª ${Util.formatTime(x)}`).join('   ·   ');
      this.t(ctx, laps, W / 2, 720, 32, boil, { weight: 'normal', fill: '#a8a8a8' });
    }
    if (Math.floor(t * 2) % 2 === 0) {
      this.t(ctx, Input.usingPad ? 'Ⓐ correr de novo   ·   Ⓑ título' : 'ENTER correr de novo   ·   Esc título',
        W / 2, 865, 38, boil, { weight: 'normal' });
    }
    this.t(ctx, CONFIG.ESTUDIO, W / 2, H - 130, 30, boil, { weight: 'normal', fill: '#9a9a9a', spacing: 6 });
    if (t < 0.6) FX.iris(ctx, W / 2, H / 2, Util.easeOut(0, 1300, t / 0.6));
  },
};
