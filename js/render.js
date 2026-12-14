// =============================================================
// render.js — Desenha a cena de corrida: céu, cidade ao fundo,
// pista pseudo-3D, objetos de beira de pista, o carro, partículas
// e a chuva. (HUD e telas ficam em hud.js e screens.js.)
// =============================================================
'use strict';

const Renderer = {
  ctx: null,
  boil: 0,          // quadro atual do "line boil" (0..2)
  rain: [],
  splashes: [],
  speedLines: [],
  skyGrad: null,

  init(ctx) {
    this.ctx = ctx;
    const { W, H } = CONFIG;
    // Céu: preto no alto, cinza enevoado perto do horizonte (luz da cidade)
    this.skyGrad = ctx.createLinearGradient(0, 0, 0, H / 2 + 60);
    this.skyGrad.addColorStop(0, '#040404');
    this.skyGrad.addColorStop(0.65, '#1c1c1c');
    this.skyGrad.addColorStop(1, '#3c3c3c');
    // Gotas de chuva (espaço de tela)
    for (let i = 0; i < CONFIG.GOTAS_CHUVA; i++) this.rain.push(this._newDrop(true));
  },

  _newDrop(anywhere) {
    const near = Math.random() < 0.15;   // algumas gotas "perto da câmera", maiores
    return {
      x: Math.random() * (CONFIG.W + 400) - 200,
      y: anywhere ? Math.random() * CONFIG.H : -80 - Math.random() * 200,
      len: near ? 70 + Math.random() * 50 : 25 + Math.random() * 35,
      spd: near ? 2400 + Math.random() * 600 : 1500 + Math.random() * 700,
      w: near ? 2.5 : 1.4,
    };
  },

  // ---------------------------------------------------------
  // Cena completa da corrida
  // ---------------------------------------------------------
  drawScene(g, dt) {
    const ctx = this.ctx;
    this.boil = Math.floor(g.time * CONFIG.BOIL_FPS) % Art.BOIL;
    const shake = g.shake > 0 ? g.shake * 14 : 0;
    ctx.save();
    if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    const playerY = this.drawBackgroundAndRoad(g);
    this.drawParticles(g, false);
    this.drawPlayer(g);
    this.drawParticles(g, true);
    if (g.boosting) this.drawSpeedLines(g);
    this.drawRain(g, dt);
    // clarão do relâmpago
    if (g.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.75, g.flash)})`;
      ctx.fillRect(0, 0, CONFIG.W, CONFIG.H);
    }
    ctx.restore();
    return playerY;
  },

  // ---------------------------------------------------------
  // Fundo (céu, lua, nuvens, silhueta) + pista + sprites
  // ---------------------------------------------------------
  drawBackgroundAndRoad(g) {
    const ctx = this.ctx;
    const { W, H, SEGMENT_LENGTH: SL, ROAD_WIDTH, DRAW_DISTANCE, CAMERA_HEIGHT, FOG_DENSITY } = CONFIG;
    const segs = Track.segments;

    const baseSegment = Track.findSegment(g.position);
    const basePercent = Util.percentRemaining(g.position, SL);
    const playerSegment = Track.findSegment(g.position + g.playerZ);
    const playerPercent = Util.percentRemaining(g.position + g.playerZ, SL);
    const playerY = Util.lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);

    // ----- Céu -----
    ctx.fillStyle = this.skyGrad;
    ctx.fillRect(0, 0, W, H);
    const yS = Util.clamp(playerY * 0.003, -80, 80);
    const b = this.boil;

    // Lua (quase parada) e nuvens passando
    ctx.drawImage(Art.img.moon[b], W * 0.7 - g.skyOffset * 300, 70 + yS * 0.2);
    for (let i = 0; i < 3; i++) {
      const cw = 620;
      const x = ((i * 900 + g.time * (14 + i * 6) - g.skyOffset * 900) % (W + cw * 2) + (W + cw * 2)) % (W + cw * 2) - cw;
      ctx.globalAlpha = 0.85;
      ctx.drawImage(Art.img.cloud[(b + i) % Art.BOIL], x, 40 + i * 70 + yS * 0.3);
    }
    ctx.globalAlpha = 1;

    // Silhuetas da cidade (duas camadas com paralaxe)
    const horizon = H / 2;
    this._drawLayer(Art.img.skyFar[b], g.farOffset, horizon + 20 + yS * 0.5 - 520);
    this._drawLayer(Art.img.skyNear[b], g.nearOffset, horizon + 50 + yS - 520);
    ctx.fillStyle = '#0c0c0c';
    ctx.fillRect(0, horizon + 48 + yS, W, H);

    // ----- Pista (de perto para longe, recortando o que já foi coberto) -----
    let maxy = H;
    let x = 0;
    let dx = -(baseSegment.curve * basePercent);
    const camX = g.playerX * ROAD_WIDTH;
    const camY = playerY + CAMERA_HEIGHT;

    for (let n = 0; n < DRAW_DISTANCE; n++) {
      const seg = segs[(baseSegment.index + n) % segs.length];
      seg.looped = seg.index < baseSegment.index;
      seg.fog = Util.exponentialFog(n / DRAW_DISTANCE, FOG_DENSITY);
      seg.clip = maxy;
      const camZ = g.position - (seg.looped ? Track.length : 0);
      Util.project(seg.p1, camX - x, camY, camZ, g.cameraDepth, W, H, ROAD_WIDTH);
      Util.project(seg.p2, camX - x - dx, camY, camZ, g.cameraDepth, W, H, ROAD_WIDTH);
      x += dx;
      dx += seg.curve;

      if (seg.p1.camera.z <= g.cameraDepth ||   // atrás da câmera
          seg.p2.screen.y >= seg.p1.screen.y ||  // virado de costas (morro)
          seg.p2.screen.y >= maxy) continue;     // escondido por morro mais perto

      this.drawSegment(seg, n);
      maxy = seg.p1.screen.y;
    }

    // ----- Objetos (de longe para perto) -----
    for (let n = DRAW_DISTANCE - 1; n > 0; n--) {
      const seg = segs[(baseSegment.index + n) % segs.length];
      if (seg.sprites.length === 0 || seg.p1.camera.z <= g.cameraDepth) continue;
      for (const s of seg.sprites) {
        const scale = seg.p1.screen.scale;
        const sx = seg.p1.screen.x + scale * s.offset * ROAD_WIDTH * W / 2;
        const sy = seg.p1.screen.y;
        this.drawSprite(s, scale, sx, sy, seg.clip, seg.fog);
      }
    }
    return playerY;
  },

  // Desenha uma camada de fundo repetida horizontalmente
  _drawLayer(img, offset, y) {
    const w = img.width;
    let x0 = -((offset % 1 + 1) % 1) * w;
    for (let x = x0; x < CONFIG.W; x += w) this.ctx.drawImage(img, Math.floor(x), Math.floor(y));
  },

  // Um "fatia" da pista: calçada, meio-fio, asfalto, faixas e neblina
  drawSegment(seg, n) {
    const ctx = this.ctx;
    const W = CONFIG.W;
    const x1 = seg.p1.screen.x, y1 = seg.p1.screen.y, w1 = seg.p1.screen.w;
    const x2 = seg.p2.screen.x, y2 = seg.p2.screen.y, w2 = seg.p2.screen.w;
    const r1 = w1 / 6, r2 = w2 / 6;
    const l1 = w1 / 40, l2 = w2 / 40;
    // tremor das bordas (line boil na pista também)
    const jb = (Util.hash(seg.index * 7 + this.boil * 131) - 0.5) * 3;
    const c = seg.color;

    ctx.fillStyle = c.side;
    ctx.fillRect(0, y2, W, y1 - y2 + 1);

    this.quad(x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, c.rumble);
    this.quad(x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, c.rumble);
    this.quad(x1 - w1 + jb, y1, x1 + w1 + jb, y1, x2 + w2 + jb, y2, x2 - w2 + jb, y2, c.road);

    if (seg.checker) {
      // linha de largada quadriculada
      const cols = 12;
      for (let i = 0; i < cols; i++) {
        const a = i / cols, b = (i + 1) / cols;
        const xa1 = x1 - w1 + 2 * w1 * a, xb1 = x1 - w1 + 2 * w1 * b;
        const xa2 = x2 - w2 + 2 * w2 * a, xb2 = x2 - w2 + 2 * w2 * b;
        const black = (i + seg.index) % 2 === 0;
        this.quad(xa1, y1, xb1, y1, xb2, y2, xa2, y2, black ? '#111' : '#e8e8e8');
      }
    } else if (c.lane) {
      const lanes = CONFIG.LANES;
      const lw1 = w1 * 2 / lanes, lw2 = w2 * 2 / lanes;
      let lx1 = x1 - w1 + lw1, lx2 = x2 - w2 + lw2;
      for (let lane = 1; lane < lanes; lane++, lx1 += lw1, lx2 += lw2) {
        this.quad(lx1 - l1 / 2 + jb, y1, lx1 + l1 / 2 + jb, y1, lx2 + l2 / 2 + jb, y2, lx2 - l2 / 2 + jb, y2, c.lane);
      }
    }

    // neblina noturna (escurece ao longe)
    if (seg.fog < 1) {
      ctx.globalAlpha = 1 - seg.fog;
      ctx.fillStyle = '#0b0b0b';
      ctx.fillRect(0, y2, W, y1 - y2 + 1);
      ctx.globalAlpha = 1;
    }
  },

  quad(x1, y1, x2, y2, x3, y3, x4, y4, color) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
    ctx.closePath();
    ctx.fill();
  },

  // Desenha um objeto escalado, recortado pelo morro à frente (clipY)
  drawSprite(s, scale, x, y, clipY, fog) {
    const ctx = this.ctx;
    const img = Art.img[s.type.key][s.variant][this.boil];
    const destW = s.type.worldW * scale * CONFIG.W / 2;
    if (destW < 2) return;
    const destH = destW * img.height / img.width;
    const dx = x - destW * s.anchor;
    const dy = y - destH;
    if (dx > CONFIG.W || dx + destW < 0) return;
    const clipH = clipY ? Math.max(0, dy + destH - clipY) : 0;
    if (clipH >= destH) return;

    ctx.globalAlpha = Util.clamp(fog * 1.3, 0, 1);

    // reflexo dos postes no asfalto molhado
    if (s.type.light && clipH === 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha *= 0.22;
      const rw = destW * 0.16, rh = destH * 0.45;
      for (const side of [-1, 1]) {
        const lx = x + side * destW * (112 / 440);
        ctx.drawImage(Art.img.reflection, lx - rw / 2, y - rh * 0.05, rw, rh);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = Util.clamp(fog * 1.3, 0, 1);
    }

    if (clipH > 0) {
      const srcH = img.height - img.height * clipH / destH;
      ctx.drawImage(img, 0, 0, img.width, srcH, dx, dy, destW, destH - clipH);
    } else {
      ctx.drawImage(img, dx, dy, destW, destH);
    }
    ctx.globalAlpha = 1;
  },

  // ---------------------------------------------------------
  // Carro do jogador (com squash & stretch, inclinação e sombra)
  // ---------------------------------------------------------
  carAnchor(g) {
    return {
      x: CONFIG.W / 2 + g.slide,
      y: CONFIG.H - 6 + g.bounce,
    };
  },

  drawPlayer(g) {
    const ctx = this.ctx;
    const a = this.carAnchor(g);
    const sc = CONFIG.CAR_SCALE;
    const sx = sc * (1 + g.squash), sy = sc * (1 - g.squash);

    // sombra
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.ellipse(a.x, a.y - 4, 225 * sx, 26 * sc, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(g.tilt);
    ctx.scale(sx, sy);
    ctx.drawImage(Art.img.car[0][this.boil], -230, -450);
    ctx.restore();
  },

  // Fumacinhas de desenho animado (contorno preto, miolo claro)
  drawParticles(g, front) {
    const ctx = this.ctx;
    for (const p of g.particles) {
      if (!!p.front !== front) continue;
      const k = p.life / p.max;
      ctx.globalAlpha = Math.min(1, k * 1.6) * (p.alpha || 1);
      ctx.beginPath();
      if (p.kind === 'drop') {
        ctx.strokeStyle = '#ddd'; ctx.lineWidth = 3;
        ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02);
        ctx.stroke();
      } else if (p.kind === 'star') {
        // estrelinhas de batida
        ctx.fillStyle = '#f4f4f4'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
        const r = p.r;
        for (let i = 0; i < 10; i++) {
          const ang = p.rot + i * Math.PI / 5;
          const rr = i % 2 ? r * 0.45 : r;
          const px = p.x + Math.cos(ang) * rr, py = p.y + Math.sin(ang) * rr;
          i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        const r = p.r * (1.6 - k * 0.6);
        ctx.fillStyle = p.color || '#cfcfcf';
        ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  },

  // Linhas de velocidade radiais do turbo (trocam junto com o boil)
  drawSpeedLines(g) {
    const ctx = this.ctx;
    const cx = CONFIG.W / 2, cy = CONFIG.H * 0.48;
    const rng = Util.rng(this.boil * 31 + Math.floor(g.time * CONFIG.BOIL_FPS));
    ctx.strokeStyle = 'rgba(240,240,240,0.45)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2;
      const r1 = 520 + rng() * 300, r2 = r1 + 200 + rng() * 400;
      ctx.lineWidth = 2 + rng() * 5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.62);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2 * 0.62);
      ctx.stroke();
    }
  },

  // Chuva inclinada pelo vento e pela velocidade/curva
  drawRain(g, dt) {
    const ctx = this.ctx;
    const { W, H } = CONFIG;
    const wind = -120 - g.lastCurveForce * 900;
    const speedK = 1 + g.speedPct * 0.6;

    ctx.strokeStyle = 'rgba(225,225,225,0.32)';
    ctx.lineCap = 'round';
    for (const big of [false, true]) {
      ctx.lineWidth = big ? 2.5 : 1.4;
      ctx.beginPath();
      for (const d of this.rain) {
        if ((d.w > 2) !== big) continue;
        const vx = wind, vy = d.spd * speedK;
        const k = d.len / vy;
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - vx * k, d.y - vy * k);
      }
      ctx.stroke();
    }
    // atualiza posições (efeito puramente visual)
    for (let i = 0; i < this.rain.length; i++) {
      const d = this.rain[i];
      d.x += wind * dt;
      d.y += d.spd * speedK * dt;
      if (d.y > H + 50 || d.x < -250 || d.x > W + 250) this.rain[i] = this._newDrop(false);
    }
    // respingos no chão (metade de baixo da tela)
    if (dt > 0) {
      for (let i = 0; i < 5; i++) {
        this.splashes.push({ x: Math.random() * W, y: H * 0.56 + Math.random() * H * 0.44, life: 0.12 });
      }
    }
    ctx.strokeStyle = 'rgba(230,230,230,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const s of this.splashes) {
      const r = (1 - s.life / 0.12) * (4 + (s.y / H) * 10);
      ctx.moveTo(s.x - r, s.y);
      ctx.quadraticCurveTo(s.x, s.y - r * 1.2, s.x + r, s.y);
      s.life -= dt;
    }
    ctx.stroke();
    this.splashes = this.splashes.filter(s => s.life > 0);
  },
};
