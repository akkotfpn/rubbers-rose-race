// =============================================================
// hud.js — Interface durante a corrida: volta, tempos, velocímetro
// de ponteiro, medidor de turbo, letreiros de desenho animado
// ("BONK!", "TURBO!"), a contagem regressiva de "líder de filme",
// o minimapa art déco (ideia 415) e a cartelinha de trecho.
// HUD.update também alimenta o som do ambiente: eco sob o viaduto
// (ideia 367) e trepidação dos pneus na calçada.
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

  // ---- Estado do minimapa / cartelinha / som de ambiente ----
  map: null,         // { frames[3], path, sc, ox, oy, minX, minZ, w, h }
  secName: null,     // trecho atual
  secCard: null,     // { text, t, max }
  tunnel: 0,         // 0..1 suavizado (sob o viaduto)
  rumble: 0,         // 0..1 suavizado (pneus no paralelepípedo)

  update(g, dt) {
    this.updateAmbience(g, dt);
    this.updateSection(g, dt);

    // ponteiro com mola: passa do ponto e treme um pouco
    const kmh = g.speed / g.maxSpeed * CONFIG.VEL_MAX_KMH;
    const target = (135 + Math.min(kmh, 240) / 240 * 270) * Math.PI / 180;
    const acc = (target - this.needle) * 160 - this.needleV * 14;
    this.needleV += acc * dt;
    this.needle += this.needleV * dt;
  },

  // Eco do viaduto e trepidação na calçada (só com a corrida rodando)
  updateAmbience(g, dt) {
    const p = g.player;
    const live = p && !g.paused && (g.state === 'countdown' || g.state === 'race' || g.state === 'finish');
    const tgtT = live ? this.tunnelAmount(g) : 0;
    const tgtR = live && p.offroad && g.speed > 1 ? 1 : 0;
    const k = Math.min(1, dt * 5);
    this.tunnel += (tgtT - this.tunnel) * k;
    this.rumble += (tgtR - this.rumble) * Math.min(1, dt * 12);
    if (typeof Sound === 'undefined') return;
    if (Sound.setTunnel) Sound.setTunnel(this.tunnel);
    if (Sound.setRumble) Sound.setRumble(this.rumble, g.speedPct || 0);
  },

  // Quanto o carro está "debaixo do viaduto" (0..1).
  // Usa as zonas 'tunnel' do mundo; se ninguém registrou nenhuma,
  // estima pela geometria: reta da avenida (y≈0) perto de zNorte=125.
  tunnelAmount(g) {
    const Wd = window.RHR && window.RHR.World;
    const p = g.player;
    if (Wd && Wd.zones && Wd.zones.some(z => z.kind === 'tunnel')) return Wd.inZone(p.lapS, 'tunnel') ? 1 : 0;
    const pos = p.pos;
    if (!pos || pos.y > 5 || Math.abs(pos.x) > 20) return 0;
    const dz = Math.abs(pos.z + 125);           // no Three.js, norte = -Z
    return Util.clamp(1 - (dz - 7) / 12, 0, 1);
  },

  // Cartelinha de trecho: ao entrar num trecho novo, mostra o nome por ~2 s
  updateSection(g, dt) {
    if (this.secCard) {
      this.secCard.t += dt;
      if (this.secCard.t >= this.secCard.max) this.secCard = null;
    }
    if (!g.path || !g.player) return;
    const name = g.path.sectionAt(g.player.lapS);
    if (g.state !== 'race') { this.secName = name; if (g.state !== 'finish') this.secCard = null; return; }
    if (name !== this.secName) {
      this.secName = name;
      this.secCard = { text: name.toUpperCase(), t: 0, max: 2.2 };
    }
  },

  draw(ctx, g, boil) {
    const { W, H } = CONFIG;

    this.drawMinimap(ctx, g, boil);
    this.drawSectionCard(ctx, boil);

    // ---- Volta e tempos (canto superior esquerdo) ----
    this.panel(ctx, 40, 36, 430, 170, boil);
    const lap = Math.min(g.lap, g.totalLaps);
    this.text(ctx, `VOLTA ${lap}/${g.totalLaps}`, 72, 86, 46);
    this.drawPlace(ctx, g, boil);
    this.speedLines(ctx, g);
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

  // Posição grande + distância (em segundos) para o vizinho de corrida;
  // no Contra o relógio mostra a diferença para o fantasma.
  drawPlace(ctx, g, boil) {
    const p = g.player;
    if (g.mode === 'relogio') {
      const b = g.ghost && g.ghost.best;
      if (b) this.text(ctx, `RECORDE  ${Util.formatTime(b.t)}`, 60, 250, 30, 'left', '#dcdcdc', 8);
      return;
    }
    if (g.cars.length < 2) return;
    this.panel(ctx, 40, 222, 230, 130, boil);
    this.text(ctx, `${p.place}º`, 66, 290, 92, 'left', '#ffffff', 8);
    this.text(ctx, `/${g.cars.length}`, 190, 312, 38, 'left', '#bdbdbd', 6);
    const near = g.cars.find(c => c.place === (p.place > 1 ? p.place - 1 : 2));
    if (near && !near.finished && !p.finished) {
      const dt = Math.abs(near.s - p.s) / Math.max(15, p.speed);
      this.text(ctx, `${p.place > 1 ? '▲' : '▼'} ${dt.toFixed(1)}s`, 288, 290, 32, 'left', '#dcdcdc', 8);
    }
  },

  // Riscos de velocidade nas bordas (aparecem acima de ~150 km/h; fortes no turbo)
  speedLines(ctx, g) {
    if (g.paused) return;
    const k = Util.clamp((g.speedPct - 0.82) / 0.4, 0, 1) * 0.5 + (g.boosting ? 0.5 : 0) + (g.player.draft > 0.4 ? 0.25 : 0);
    if (k <= 0.02) return;
    const cx = CONFIG.W / 2, cy = CONFIG.H * 0.45;
    ctx.save();
    ctx.strokeStyle = '#fff'; ctx.lineCap = 'round';
    for (let i = 0, n = Math.round(10 + 22 * k); i < n; i++) {
      const a = Math.random() * Math.PI * 2, r0 = 780 + Math.random() * 260, len = 90 + Math.random() * 260 * k;
      ctx.globalAlpha = (0.12 + Math.random() * 0.3) * k; ctx.lineWidth = 2 + Math.random() * 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.62);
      ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len) * 0.62);
      ctx.stroke();
    }
    ctx.restore();
  },

  // ---------------------------------------------------------
  // Minimapa art déco (planta vista de cima, norte = -Z para cima).
  // O traçado é desenhado UMA vez em 3 quadros de boil; por quadro só
  // desenhamos a imagem pronta e os pontinhos dos carros.
  // ---------------------------------------------------------
  buildMinimap(path) {
    const w = 340, h = 300, pad = 34;
    const N = path.N, P = path.P;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < N; i++) {
      const x = P[i * 3], z = P[i * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const sc = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxZ - minZ));
    const ox = (w - (maxX - minX) * sc) / 2, oy = (h - (maxZ - minZ) * sc) / 2 + 4;
    const m = { path, sc, ox, oy, minX, minZ, w, h, frames: [] };
    const toMap = (x, z) => [ox + (x - minX) * sc, oy + (z - minZ) * sc];
    const ptAt = s => { const i = Math.floor(path.wrap(s) / path.ds) % N; return toMap(P[i * 3], P[i * 3 + 2]); };

    // trechos: pista inteira (fechada) e o viaduto (P9..P12) por cima
    const STEP_M = 10;
    const loop = [];
    for (let s = 0; s < path.L; s += STEP_M) loop.push(ptAt(s));
    const v0 = path.controlS[9] - 8, v1 = path.controlS[12] + 8;
    const via = [];
    for (let s = v0; s <= v1; s += STEP_M) via.push(ptAt(s));
    via.push(ptAt(v1));

    m.frames = boilFrames(w, h, (c, pen, i) => {
      // moldura octogonal com cantos chanfrados + filete interno
      const k = 22;
      const oct = (x, y, ww, hh, kk) => [[x + kk, y], [x + ww - kk, y], [x + ww, y + kk], [x + ww, y + hh - kk], [x + ww - kk, y + hh], [x + kk, y + hh], [x, y + hh - kk], [x, y + kk]];
      pen.poly(oct(4, 4, w - 8, h - 8, k), 40).paint('rgba(10,10,10,0.8)', 4, '#e6e6e6');
      pen.poly(oct(12, 12, w - 24, h - 24, k - 6), 40).paint(null, 1.6, '#8a8a8a');
      // leques de raios nos cantos (sunburst art déco)
      for (const [cx, cy, sx, sy] of [[12, 12, 1, 1], [w - 12, 12, -1, 1], [12, h - 12, 1, -1], [w - 12, h - 12, -1, -1]]) {
        for (let r = 0; r < 4; r++) {
          const a = (r + 0.5) / 4 * Math.PI / 2;
          pen.line([[cx + sx * 10, cy + sy * 10], [cx + sx * (10 + Math.cos(a) * 22), cy + sy * (10 + Math.sin(a) * 22)]], 100).paint(null, 1.4, '#9a9a9a');
        }
      }
      // pista: contorno preto grosso + miolo claro
      pen.amp = 0.7;
      pen.smooth(loop, true).paint(null, 13, '#000');
      pen.smooth(loop, true).paint(null, 7, '#cfcfcf');
      // viaduto passando POR CIMA: "corta" a reta com uma faixa preta larga
      pen.smooth(via, false).paint(null, 17, '#000');
      pen.smooth(via, false).paint(null, 8, '#8c8c8c');
      // trilhos/treliça: risquinhos perpendiculares ao longo do viaduto
      c.save();
      c.strokeStyle = '#111'; c.lineWidth = 1.6;
      for (let j = 1; j < via.length - 1; j++) {
        const [ax, ay] = via[j - 1], [bx, by] = via[j + 1];
        const l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l * 4, ny = (bx - ax) / l * 4;
        c.beginPath(); c.moveTo(via[j][0] - nx, via[j][1] - ny); c.lineTo(via[j][0] + nx, via[j][1] + ny); c.stroke();
      }
      c.restore();
      pen.amp = 1.2;
      // linha de largada (xadrez) em s = 0
      const [sx0, sy0] = ptAt(0), [sx1, sy1] = ptAt(6);
      const l = Math.hypot(sx1 - sx0, sy1 - sy0) || 1, nx = -(sy1 - sy0) / l, ny = (sx1 - sx0) / l;
      for (let q = -2; q < 2; q++) {
        c.fillStyle = q % 2 ? '#000' : '#fff';
        c.beginPath();
        c.arc(sx0 + nx * (q + 0.5) * 4, sy0 + ny * (q + 0.5) * 4, 2.6, 0, Math.PI * 2);
        c.fill();
      }
      // rosa dos ventos: seta do norte
      const nxp = w - 40, nyp = 48;
      pen.poly([[nxp, nyp - 16], [nxp + 7, nyp + 6], [nxp, nyp + 1], [nxp - 7, nyp + 6]], 100).paint('#e6e6e6', 1.5, '#000');
      c.font = `bold 15px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      pen.text('N', nxp, nyp + 18, '#e6e6e6', '#000', 3);
    }, 3, 1.2, 415);
    this.map = m;
  },

  drawMinimap(ctx, g, boil) {
    const path = g.path;
    if (!path || !path.P) return;
    if (!this.map || this.map.path !== path) this.buildMinimap(path);
    const m = this.map;
    const x0 = CONFIG.W - 40 - m.w, y0 = 36;
    ctx.drawImage(m.frames[boil % 3], x0, y0);
    const Wd = window.RHR && window.RHR.World;
    const cars = (Wd && Wd.cars && Wd.cars.length) ? Wd.cars : [g.player];
    // rivais primeiro (cinza), jogador por cima (branco, com anel pulsando)
    for (const c of cars) {
      if (!c || !c.pos || c === g.player) continue;
      const px = x0 + m.ox + (c.pos.x - m.minX) * m.sc, py = y0 + m.oy + (c.pos.z - m.minZ) * m.sc;
      ctx.fillStyle = '#7a7a7a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    const p = g.player;
    if (p && p.pos) {
      const px = x0 + m.ox + (p.pos.x - m.minX) * m.sc, py = y0 + m.oy + (p.pos.z - m.minZ) * m.sc;
      const pulse = 9 + (g.time * 2 % 1) * 9;
      ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - (g.time * 2 % 1))})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, py, pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(px, py, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // nariz: risquinho na direção do carro
      if (p.heading) {
        const hl = Math.hypot(p.heading.x, p.heading.z) || 1;
        ctx.beginPath(); ctx.moveTo(px, py);
        ctx.lineTo(px + p.heading.x / hl * 14, py + p.heading.z / hl * 14); ctx.stroke();
      }
    }
  },

  // ---------------------------------------------------------
  // Cartelinha de cinema mudo com o nome do trecho
  // ---------------------------------------------------------
  drawSectionCard(ctx, boil) {
    const c = this.secCard;
    if (!c) return;
    const { W } = CONFIG;
    const t = c.t, max = c.max;
    const a = Math.min(1, t / 0.18, (max - t) / 0.35);
    if (a <= 0) return;
    const pop = t < 0.18 ? Util.lerp(0.6, 1.06, t / 0.18) : Util.lerp(1.06, 1, Math.min(1, (t - 0.18) / 0.12));
    ctx.save();
    ctx.font = `bold 46px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '5px';
    const tw = ctx.measureText(c.text).width;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    const w = Math.max(420, tw + 140), h = 118;
    const cx = W / 2, cy = 150;
    ctx.globalAlpha = a * (0.94 + Math.random() * 0.06);   // cintila como projetor
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    const p = new Pen(ctx, 7000 + boil, 1.3);
    p.rect(-w / 2, -h / 2, w, h).paint('rgba(8,8,8,0.9)', 5, '#e8e8e8');
    p.rect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20).paint(null, 1.8, '#a8a8a8');
    // losangos nas pontas e filete
    for (const sx of [-1, 1]) {
      const x = sx * (w / 2 - 34);
      p.poly([[x, -9], [x + 9, 0], [x, 9], [x - 9, 0]], 100).paint('#dcdcdc', 1.5);
    }
    ctx.font = `italic 20px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    p.text('~ entrando em ~', 0, -30, '#bdbdbd');
    ctx.font = `bold 46px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '5px';
    p.text(c.text, 0, 14, '#f2f2f2', '#000', 6);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.restore();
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
