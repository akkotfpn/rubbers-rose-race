// =============================================================
// pen.js — "Caneta tremida": desenha formas vetoriais com pequenas
// variações aleatórias. Desenhando a mesma figura com sementes
// diferentes e alternando os quadros, temos o efeito "line boil"
// dos desenhos animados feitos à mão dos anos 1930.
// =============================================================
'use strict';

class Pen {
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} seed  semente (cada quadro de "boil" usa uma diferente)
   * @param {number} amp   intensidade do tremor em pixels
   */
  constructor(ctx, seed, amp = 2) {
    this.ctx = ctx;
    this.rnd = Util.rng(seed);
    this.amp = amp;
  }

  // Deslocamento aleatório em [-amp, amp]
  j(scale = 1) { return (this.rnd() * 2 - 1) * this.amp * scale; }

  // Subdivide as arestas e aplica tremor em cada ponto
  _jitterPts(pts, closed, step) {
    const out = [];
    const n = pts.length;
    const edges = closed ? n : n - 1;
    for (let i = 0; i < edges; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const k = Math.max(1, Math.ceil(len / step));
      for (let s = 0; s < k; s++) {
        const t = s / k;
        out.push([a[0] + (b[0] - a[0]) * t + this.j(), a[1] + (b[1] - a[1]) * t + this.j()]);
      }
    }
    if (!closed) out.push([pts[n - 1][0] + this.j(), pts[n - 1][1] + this.j()]);
    return out;
  }

  // Traça o caminho (reto ou suavizado pelos pontos médios)
  _trace(pts, closed, smooth) {
    const c = this.ctx;
    c.beginPath();
    const n = pts.length;
    if (!smooth || n < 3) {
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < n; i++) c.lineTo(pts[i][0], pts[i][1]);
    } else if (closed) {
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const start = mid(pts[n - 1], pts[0]);
      c.moveTo(start[0], start[1]);
      for (let i = 0; i < n; i++) {
        const m = mid(pts[i], pts[(i + 1) % n]);
        c.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
      }
    } else {
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < n - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
        c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      c.lineTo(pts[n - 1][0], pts[n - 1][1]);
    }
    if (closed) c.closePath();
    return this;
  }

  // ---- Formas básicas (cada uma prepara o caminho; depois chame paint) ----

  /** Polígono fechado com arestas tremidas */
  poly(pts, step = 24) { return this._trace(this._jitterPts(pts, true, step), true, false); }

  /** Linha aberta (polilinha) tremida */
  line(pts, step = 24) { return this._trace(this._jitterPts(pts, false, step), false, false); }

  /** Curva suave passando perto dos pontos (ótima para braços de mangueira) */
  smooth(pts, closed = false) {
    const p = pts.map(q => [q[0] + this.j(), q[1] + this.j()]);
    return this._trace(p, closed, true);
  }

  /** Elipse "à mão livre" */
  ellipse(cx, cy, rx, ry, rot = 0) {
    const n = Math.max(12, Math.round((rx + ry) / 6));
    const pts = [];
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a) * (rx + this.j(0.6));
      const y = Math.sin(a) * (ry + this.j(0.6));
      pts.push([cx + x * cr - y * sr, cy + x * sr + y * cr]);
    }
    return this._trace(pts, true, true);
  }

  circle(cx, cy, r) { return this.ellipse(cx, cy, r, r); }

  rect(x, y, w, h) { return this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); }

  /** Retângulo de cantos arredondados */
  rrect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    const pts = [];
    const corners = [
      [x + w - r, y + r, -Math.PI / 2],
      [x + w - r, y + h - r, 0],
      [x + r, y + h - r, Math.PI / 2],
      [x + r, y + r, Math.PI],
    ];
    for (const [cx, cy, a0] of corners) {
      for (let i = 0; i <= 4; i++) {
        const a = a0 + (i / 4) * Math.PI / 2;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    }
    return this.poly(pts, 30);
  }

  /** Preenche e contorna o caminho atual (contorno preto grosso por padrão) */
  paint(fill, lw = 5, stroke = '#000') {
    const c = this.ctx;
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (lw > 0) {
      c.lineWidth = lw;
      c.strokeStyle = stroke;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.stroke();
    }
    return this;
  }

  /** Texto levemente deslocado a cada quadro */
  text(str, x, y, fill = '#000', stroke = null, lw = 0) {
    const c = this.ctx;
    const dx = this.j(0.5), dy = this.j(0.5);
    if (stroke && lw) {
      c.lineWidth = lw; c.strokeStyle = stroke; c.lineJoin = 'round';
      c.strokeText(str, x + dx, y + dy);
    }
    c.fillStyle = fill;
    c.fillText(str, x + dx, y + dy);
    return this;
  }
}

// Desenha a mesma arte N vezes (com sementes diferentes) em canvases
// separados. Retorna a lista de quadros para animar o "line boil".
function boilFrames(w, h, drawFn, frames = 3, amp = 2, seed = 1) {
  const out = [];
  for (let i = 0; i < frames; i++) {
    const cv = Util.makeCanvas(w, h);
    const ctx = cv.getContext('2d');
    const pen = new Pen(ctx, seed * 7919 + i * 977 + 13, amp);
    drawFn(ctx, pen, i);
    out.push(cv);
  }
  return out;
}
