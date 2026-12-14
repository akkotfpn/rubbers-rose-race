// =============================================================
// fx.js — Efeitos de "filme antigo" aplicados por cima de tudo:
// granulado, cintilação do projetor, riscos verticais, poeira,
// vinheta e tremor de gate (o quadro balança levemente).
// Também tem a "íris" (círculo que abre/fecha) das transições.
// =============================================================
'use strict';

const FX = {
  grain: [],
  vignette: null,
  scratches: [],
  dust: [],
  flicker: 0,
  weave: { x: 0, y: 0 },
  t: 0,

  init() {
    const { W, H } = CONFIG;
    // Granulado: algumas texturas de ruído em meia resolução (sorteadas por quadro)
    for (let i = 0; i < 6; i++) {
      const cv = Util.makeCanvas(W / 2, H / 2);
      const c = cv.getContext('2d');
      const img = c.createImageData(cv.width, cv.height);
      const d = new Uint32Array(img.data.buffer);
      for (let p = 0; p < d.length; p++) {
        const r = Math.random();
        if (r < 0.22) d[p] = ((Math.random() * 70) << 24) >>> 0;                         // pontinho escuro
        else if (r > 0.80) d[p] = (((Math.random() * 55) << 24) | 0x00ffffff) >>> 0;     // pontinho claro
        else d[p] = 0;
      }
      c.putImageData(img, 0, 0);
      this.grain.push(cv);
    }
    // Vinheta (bordas escuras arredondadas)
    this.vignette = Util.makeCanvas(W, H);
    const v = this.vignette.getContext('2d');
    const g = v.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 1.05);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0.92)');
    v.fillStyle = g;
    v.fillRect(0, 0, W, H);
  },

  update(dt) {
    this.t += dt;
    // Gate weave: balanço suave + solavancos raros
    this.weave.x = Math.sin(this.t * 1.3) * 1.2 + (Math.random() < 0.02 ? (Math.random() - 0.5) * 6 : 0);
    this.weave.y = Math.sin(this.t * 2.1) * 1.5 + (Math.random() < 0.03 ? (Math.random() - 0.5) * 8 : 0);
    // Cintilação do projetor
    this.flicker = 0.03 + Math.random() * 0.06;
    // Riscos verticais no filme
    if (Math.random() < 0.03) {
      this.scratches.push({
        x: Math.random() * CONFIG.W, life: 0.2 + Math.random() * 1.2,
        light: Math.random() < 0.6, w: 1 + Math.random() * 2, drift: (Math.random() - 0.5) * 40,
      });
    }
    for (const s of this.scratches) { s.life -= dt; s.x += s.drift * dt; }
    this.scratches = this.scratches.filter(s => s.life > 0);
    // Poeira e fiapos (duram pouquíssimos quadros)
    this.dust = this.dust.filter(d => (d.life -= dt) > 0);
    if (Math.random() < 0.18) {
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        this.dust.push({
          x: Math.random() * CONFIG.W, y: Math.random() * CONFIG.H,
          r: 1.5 + Math.random() * 4, hair: Math.random() < 0.25,
          a: Math.random() * Math.PI * 2, life: 0.04 + Math.random() * 0.05,
          light: Math.random() < 0.5,
        });
      }
    }
  },

  // Aplicado depois de desenhar a cena
  post(ctx) {
    const { W, H } = CONFIG;
    ctx.save();
    // granulado
    const gimg = this.grain[Math.floor(Math.random() * this.grain.length)];
    const ox = Math.floor(Math.random() * 2), oy = Math.floor(Math.random() * 2);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(gimg, -ox * 2, -oy * 2, W + 4, H + 4);
    ctx.globalAlpha = 1;

    // riscos
    for (const s of this.scratches) {
      ctx.strokeStyle = s.light ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.45)';
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(s.x, 0);
      for (let y = 0; y <= H; y += 120) ctx.lineTo(s.x + Math.sin(y * 0.01 + s.x) * 2, y);
      ctx.stroke();
    }
    // poeira / fiapos
    for (const d of this.dust) {
      ctx.fillStyle = ctx.strokeStyle = d.light ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.8)';
      if (d.hair) {
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.quadraticCurveTo(d.x + Math.cos(d.a) * 30, d.y + Math.sin(d.a) * 30, d.x + 40 * Math.cos(d.a + 1), d.y + 40 * Math.sin(d.a + 1));
        ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      }
    }
    // cintilação
    ctx.fillStyle = `rgba(0,0,0,${this.flicker})`;
    ctx.fillRect(0, 0, W, H);
    // vinheta
    ctx.drawImage(this.vignette, 0, 0);
    ctx.restore();
  },

  // Íris: tudo preto, exceto um círculo de raio r
  iris(ctx, cx, cy, r) {
    const { W, H } = CONFIG;
    ctx.save();
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.rect(-20, -20, W + 40, H + 40);
    if (r > 0) ctx.arc(cx, cy, r, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    ctx.restore();
  },
};
