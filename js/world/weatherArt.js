// =============================================================
// weatherArt.js — Texturas do clima, todas desenhadas por código
// com a caneta tremida (Pen). Só tons de cinza.
//   • anel de respingo (coroa) — 3 quadros de boil
//   • poça (mancha escura com brilho molhado) — 3 quadros
//   • reflexo vertical de poste no asfalto — 3 quadros
//   • lençol de névoa — 3 quadros (tremor suave)
//   • raio: atlas 4 formas × 3 quadros de boil
// =============================================================
import * as THREE from 'three';

function toTex(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const frames = (w, h, fn, amp, seed) => boilFrames(w, h, fn, 3, amp, seed).map(toTex);

// Anel de respingo: círculo tremido + gotinhas da coroa (fundo preto → uso aditivo)
export function ringTextures() {
  return frames(128, 128, (ctx, pen, i) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 128, 128);
    pen.ellipse(64, 64, 44, 44).paint(null, 7, 'rgba(255,255,255,0.95)');
    pen.ellipse(64, 64, 30, 30).paint(null, 3, 'rgba(200,200,200,0.5)');
    // gotinhas da coroa
    const rnd = Util.rng(31 + i);
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * Math.PI * 2 + rnd() * 0.5;
      const r = 52 + rnd() * 6;
      pen.circle(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 3 + rnd() * 2).paint('#fff', 0);
    }
  }, 2.2, 7);
}

// Poça: mancha escura irregular, borda mais clara e traços de brilho
export function puddleTextures() {
  return frames(256, 256, (ctx, pen, i) => {
    ctx.clearRect(0, 0, 256, 256);
    const rnd = Util.rng(77);
    const pts = [];
    const n = 14;
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2;
      const r = 92 + (rnd() - 0.5) * 50;
      pts.push([128 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.8]);
    }
    // corpo escuro
    pen.smooth(pts, true).paint('rgba(0,0,0,0.78)', 6, 'rgba(120,120,120,0.55)');
    // miolo um pouco mais "espelhado"
    const inner = pts.map(p => [128 + (p[0] - 128) * 0.7, 128 + (p[1] - 128) * 0.7]);
    pen.smooth(inner, true).paint('rgba(25,25,25,0.6)', 0);
    // traços de brilho molhado (reflexo do céu)
    for (let k = 0; k < 5; k++) {
      const y = 80 + k * 22 + (rnd() - 0.5) * 10;
      const x0 = 70 + rnd() * 30, x1 = x0 + 50 + rnd() * 60;
      pen.line([[x0, y], [x1, y + (rnd() - 0.5) * 6]], 14).paint(null, 2 + rnd() * 2, 'rgba(230,230,230,0.55)');
    }
  }, 2.5, 11);
}

// Reflexo vertical: coluna de tracinhos horizontais tremidos, forte no pé
// do poste (v = 0, embaixo do canvas) e sumindo em direção à câmera.
export function reflectionTextures() {
  // flipY = false: a base do canvas (forte) fica em v = 1, no pé do poste
  return frames(64, 256, (ctx, pen, i) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 64, 256);
    const rnd = Util.rng(5 + i * 3);
    // brilho de fundo suave
    const g = ctx.createLinearGradient(0, 256, 0, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(32, 256, 12, 256, 0, 0, Math.PI * 2); ctx.fill();
    // tracinhos (ondulação da água)
    for (let y = 250; y > 6; y -= 5 + rnd() * 5) {
      const k = y / 256;                 // 1 no pé, 0 na ponta
      const half = 4 + 22 * k * (0.5 + rnd() * 0.5);
      const a = 0.25 + 0.75 * k;
      pen.line([[32 - half, y], [32 + half, y + (rnd() - 0.5) * 2]], 10)
        .paint(null, 1.5 + 2.5 * k, `rgba(255,255,255,${a.toFixed(2)})`);
    }
  }, 1.6, 19).map(t => { t.flipY = false; return t; });
}

// Lençol de névoa: manchas macias + alguns fiapos tremidos (fundo preto, aditivo)
export function fogTextures() {
  return frames(256, 64, (ctx, pen, i) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 64);
    const rnd = Util.rng(91);
    for (let k = 0; k < 18; k++) {
      const x = 20 + rnd() * 216, y = 30 + rnd() * 22, r = 18 + rnd() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let k = 0; k < 4; k++) {
      const y = 22 + k * 9, x0 = 30 + rnd() * 60;
      pen.smooth([[x0, y], [x0 + 50, y - 4], [x0 + 100, y + 3], [x0 + 150, y - 2]])
        .paint(null, 2, 'rgba(255,255,255,0.22)');
    }
    // bordas somem (não aparece o retângulo)
    ctx.globalCompositeOperation = 'destination-in';
    const m = ctx.createLinearGradient(0, 0, 256, 0);
    m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(0.2, '#000');
    m.addColorStop(0.8, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = m; ctx.fillRect(0, 0, 256, 64);
    const v = ctx.createLinearGradient(0, 0, 0, 64);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.5, '#000'); v.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, 256, 64);
    ctx.globalCompositeOperation = 'source-over';
  }, 1.5, 23);
}

// Raio: atlas com 4 formas (colunas) × 3 quadros de boil (linhas).
export const BOLT_COLS = 4, BOLT_ROWS = 3;
export function boltTexture() {
  const CW = 128, CH = 512;
  const cv = Util.makeCanvas(CW * BOLT_COLS, CH * BOLT_ROWS);
  const ctx = cv.getContext('2d');
  for (let shape = 0; shape < BOLT_COLS; shape++) {
    // forma base (mesma para os 3 quadros de boil)
    const rnd = Util.rng(400 + shape * 17);
    const main = [];
    let x = CW / 2 + (rnd() - 0.5) * 20, y = 6;
    main.push([x, y]);
    while (y < CH - 20) {
      y += 30 + rnd() * 40;
      x += (rnd() - 0.5) * 60;
      x = Math.max(16, Math.min(CW - 16, x));
      main.push([x, Math.min(y, CH - 8)]);
    }
    const branches = [];
    for (let b = 0; b < 3; b++) {
      const k = 1 + Math.floor(rnd() * (main.length - 3));
      const br = [main[k].slice()];
      let bx = main[k][0], by = main[k][1];
      const dir = rnd() < 0.5 ? -1 : 1;
      for (let s = 0; s < 3; s++) {
        bx += dir * (8 + rnd() * 18); by += 20 + rnd() * 30;
        br.push([Math.max(4, Math.min(CW - 4, bx)), by]);
      }
      branches.push(br);
    }
    for (let row = 0; row < BOLT_ROWS; row++) {
      ctx.save();
      ctx.translate(shape * CW, row * CH);
      ctx.beginPath(); ctx.rect(0, 0, CW, CH); ctx.clip();
      const pen = new Pen(ctx, 900 + shape * 31 + row * 7, 2.5);
      // brilho largo, depois núcleo branco
      for (const [lw, col] of [[22, 'rgba(255,255,255,0.12)'], [10, 'rgba(255,255,255,0.35)'], [4, '#fff']]) {
        pen.line(main, 40).paint(null, lw, col);
        for (const br of branches) pen.line(br, 30).paint(null, lw * 0.6, col);
      }
      ctx.restore();
    }
  }
  const t = toTex(cv);
  t.repeat.set(1 / BOLT_COLS, 1 / BOLT_ROWS);
  return t;
}
