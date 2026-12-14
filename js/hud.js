// =============================================================
// hud.js — Interface durante a corrida: volta, tempos, velocímetro
// de ponteiro, medidor de turbo, letreiros de desenho animado
// ("BONK!", "TURBO!") e a contagem regressiva de "líder de filme".
// =============================================================
'use strict';

const FONT = 'Georgia, "Times New Roman", serif';

const HUD = {
  needle: 0,       // ângulo atual do ponteiro (com mola)
  needleV: 0,

  // Texto branco com contorno preto grosso (estilo letreiro de cartoon)
  text(ctx, str, x, y, size, align = 'left', fill = '#f0f0f0', lw = 8, weight = 'bold') {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = lw;
    ctx.strokeStyle = '#000';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(str, x, y);
  },

  // Moldura art déco com cantos chanfrados
  panel(ctx, x, y, w, h, boil) {
    const p = new Pen(ctx, 500 + boil, 1.2);
    const k = 14;
    p.poly([[x + k, y], [x + w - k, y], [x + w, y + k], [x + w, y + h - k], [x + w - k, y + h], [x + k, y + h], [x, y + h - k], [x, y + k]], 40)
      .paint('rgba(10,10,10,0.78)', 4, '#e6e6e6');
    p.poly([[x + k + 6, y + 8], [x + w - k - 6, y + 8], [x + w - 8, y + k + 6], [x + w - 8, y + h - k - 6], [x + w - k - 6, y + h - 8], [x + k + 6, y + h - 8], [x + 8, y + h - k - 6], [x + 8, y + k + 6]], 40)
      .paint(null, 2, '#9a9a9a');
  },

  update(g, dt) {
    // ponteiro com mola: passa do ponto e treme um pouco
    const kmh = g.speed / g.maxSpeed * CONFIG.VEL_MAX_KMH;
    const target = (135 + Math.min(kmh, 240) / 240 * 270) * Math.PI / 180;
    const acc = (target - this.needle) * 160 - this.needleV * 14;
    this.needleV += acc * dt;
    this.needle += this.needleV * dt;
  },

  draw(ctx, g, boil) {
    const { W, H } = CONFIG;

    // ---- Volta e tempos (canto superior esquerdo) ----
    this.panel(ctx, 40, 36, 430, 170, boil);
    const lap = Math.min(g.lap, CONFIG.VOLTAS);
    this.text(ctx, `VOLTA ${lap}/${CONFIG.VOLTAS}`, 72, 86, 46);
    this.text(ctx, `TEMPO   ${Util.formatTime(g.raceTime)}`, 74, 138, 30, 'left', '#dcdcdc', 6);
    this.text(ctx, `MELHOR  ${Util.formatTime(g.bestLap)}`, 74, 176, 30, 'left', '#bdbdbd', 6);

    // ---- Velocímetro de ponteiro (canto inferior direito) ----
    const cx = W - 210, cy = H - 210;
    ctx.drawImage(Art.img.dial[boil], cx - 170, cy - 170);
    const jitter = (Math.random() - 0.5) * 0.02 * (g.speedPct + 0.1);
    const a = this.needle + jitter;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.moveTo(-26, -7); ctx.lineTo(126, -2); ctx.lineTo(132, 0); ctx.lineTo(126, 2); ctx.lineTo(-26, 7);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ddd';
    ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();
    const kmh = Math.round(g.speed / g.maxSpeed * CONFIG.VEL_MAX_KMH);
    this.text(ctx, String(kmh), cx, cy + 112, 40, 'center', '#111', 0);

    // ---- Medidor de turbo ("mangueira" que enche) ----
    const tx = W - 560, ty = H - 92, tw = 290, th = 34;
    this.text(ctx, 'TURBO', tx, ty - 40, 30, 'left', '#e6e6e6', 6);
    const p = new Pen(ctx, 900 + boil, 1.2);
    p.rrect(tx, ty - th / 2, tw, th, th / 2).paint('#1a1a1a', 5);
    const fillW = Math.max(th, tw * g.turbo);
    const full = g.turbo >= 0.999;
    const blink = full && Math.floor(g.time * 6) % 2 === 0;
    p.rrect(tx + 5, ty - th / 2 + 5, fillW - 10, th - 10, (th - 10) / 2).paint(blink ? '#ffffff' : '#bdbdbd', 0);
    if (g.drifting) this.text(ctx, 'DRIFT!', tx + tw / 2, ty - 40, 30, 'center', '#ffffff', 6);

    // ---- Letreiros de cartoon que pulam na tela ----
    for (const m of g.msgs) {
      const age = m.max - m.life;
      const pop = age < 0.15 ? Util.easeOut(0.2, 1.25, age / 0.15) : Util.lerp(1.25, 1, Math.min(1, (age - 0.15) / 0.15));
      ctx.save();
      ctx.globalAlpha = Math.min(1, m.life / 0.25);
      ctx.translate(m.x, m.y - age * 40);
      ctx.rotate(m.rot);
      ctx.scale(pop, pop);
      this.text(ctx, m.text, 0, 0, m.size, 'center', '#f6f6f6', 14);
      ctx.restore();
    }
  },

  // Contagem regressiva como o "líder" (countdown) de rolo de filme
  leader(ctx, t, boil) {
    const { W, H } = CONFIG;
    const n = 3 - Math.floor(t);
    if (n < 1) return;
    const frac = t % 1;
    const cx = W / 2, cy = H * 0.42, R = 190;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#2a2a2a';
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    // ponteiro varrendo (setor mais claro)
    ctx.fillStyle = '#6e6e6e';
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    const p = new Pen(ctx, 700 + boil, 1.5);
    p.circle(cx, cy, R).paint(null, 7, '#e8e8e8');
    p.circle(cx, cy, R * 0.78).paint(null, 4, '#e8e8e8');
    p.line([[cx - R - 40, cy], [cx + R + 40, cy]]).paint(null, 3, '#e8e8e8');
    p.line([[cx, cy - R - 40], [cx, cy + R + 40]]).paint(null, 3, '#e8e8e8');
    this.text(ctx, String(n), cx, cy + 8, 230, 'center', '#f4f4f4', 12);
    ctx.restore();
  },
};
