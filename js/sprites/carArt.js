// =============================================================
// carArt.js — Arte dos carros 2D por ângulo (sprites billboard).
//
// Cada carro registra 5 vistas desenhadas com o Pen:
//   back (traseira), back34 (3/4 traseira), side (lateral),
//   front34 (3/4 frontal) e front (frente).
// As outras 3 direções saem espelhadas no billboard (UV invertido).
// Convenção das vistas assimétricas: a câmera está do lado DIREITO
// do carro e o nariz aponta para a DIREITA da imagem.
//
// Extras (opcionais, gerados a partir de views.back com opções):
//   backL / backR  — traseira com o volante virado (braços reagem)
//   backBoost      — traseira no turbo (chapéu voa, ideia nº 53)
//
// Tudo vai para UM atlas por quadro de boil (4 x 2 células de
// 768 x 576 px), 3 quadros → 3 texturas. O billboard só troca a
// textura (boil) e o deslocamento de UV (vista).
//
// Unidades de desenho: px, 125 px = 1 m. Origem de cada célula =
// centro do chão do carro; y negativo = para cima (como art.js).
//
// O gato detetive é desenhado por um "mini-projetor" ortográfico:
// as peças do calhambeque são cascas convexas de pontos 3D (rodas,
// para-lamas, caçamba, capô...) ordenadas por profundidade (pintor),
// e o gato tem a cabeça mapeada numa esfera. Assim as 5 vistas
// saem coerentes entre si e com drawCatCar/drawCatPortrait.
// Raposa, buldogue e galinha podem reaproveitar jalopyViews(spec).
// =============================================================
import * as THREE from 'three';

export const CELL_W = 768, CELL_H = 576;
export const ORIGIN_X = 384, ORIGIN_Y = 500;   // chão do carro dentro da célula
export const PX_PER_M = 125;                   // traseira do gato ≈ 3,4 m de largura
export const COLS = 4, ROWS = 2;
export const CELLS = { back: 0, back34: 1, side: 2, front34: 3, front: 4, backL: 5, backR: 6, backBoost: 7 };
export const VIEW_NAMES = ['back', 'back34', 'side', 'front34', 'front'];
const ELEV = 10 * Math.PI / 180;               // câmera um pouco acima (embutido no desenho)

const defs = new Map();
const cache = new Map();

export const CarArt = {
  CELL_W, CELL_H, ORIGIN_X, ORIGIN_Y, PX_PER_M, COLS, ROWS, CELLS,

  /**
   * Registra a arte de um piloto.
   * def = { views: { back, back34, side, front34, front }, extras?: {...}, amp?, seed? }
   * Cada vista: fn(ctx, pen, frameIndex, opts) com origem no chão do carro.
   * opts = { steer: -1..1, boost: bool }
   */
  register(id, def) { defs.set(id, def); cache.delete(id); },
  has(id) { return defs.has(id); },

  // Atlas pronto do piloto (gera na primeira vez). Sem arte → gato.
  get(id) {
    if (!defs.has(id)) id = 'gato';
    if (cache.has(id)) return cache.get(id);
    const atlas = buildAtlas(id, defs.get(id));
    cache.set(id, atlas);
    return atlas;
  },
};

function buildAtlas(id, def) {
  const v = def.views;
  const back = v.back;
  const ex = def.extras || {};
  // célula → função de desenho
  const cellFns = [
    v.back, v.back34 || back, v.side || back, v.front34 || v.front || back, v.front || back,
    ex.backL || ((c, p, i) => back(c, p, i, { steer: -1 })),
    ex.backR || ((c, p, i) => back(c, p, i, { steer: 1 })),
    ex.backBoost || ((c, p, i) => back(c, p, i, { boost: true })),
  ];
  const canvases = boilFrames(COLS * CELL_W, ROWS * CELL_H, (c, p, i) => {
    cellFns.forEach((fn, k) => {
      const cx = (k % COLS) * CELL_W, cy = Math.floor(k / COLS) * CELL_H;
      c.save();
      c.beginPath(); c.rect(cx + 2, cy + 2, CELL_W - 4, CELL_H - 4); c.clip();
      c.translate(cx + ORIGIN_X, cy + ORIGIN_Y);
      try { fn(c, p, i, {}); } catch (e) { console.error('[carArt]', id, k, e); }
      c.restore();
    });
  }, 3, def.amp || 1.6, def.seed || 11);
  const textures = canvases.map(cv => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
  return { id, textures, cols: COLS, rows: ROWS, cellW: CELL_W, cellH: CELL_H,
           originX: ORIGIN_X, originY: ORIGIN_Y, pxPerM: PX_PER_M };
}

// =============================================================
// Mini-projetor ortográfico. Eixos do carro (px):
//   X = direita do carro, Y = cima, Z = frente (nariz).
// theta (graus) = de onde a câmera olha: 0 atrás, 90 lado direito,
// 180 frente. Câmera ligeiramente acima (ELEV).
// =============================================================
class Proj {
  constructor(thetaDeg) {
    const t = thetaDeg * Math.PI / 180;
    this.ct = Math.cos(t); this.st = Math.sin(t);
    this.ce = Math.cos(ELEV); this.se = Math.sin(ELEV);
  }
  // ponto 3D → [x, y] no canvas (y para baixo)
  p(X, Y, Z) {
    const x = X * this.ct + Z * this.st, z = Z * this.ct - X * this.st;
    return [x, -(Y * this.ce + z * this.se)];
  }
  // profundidade (maior = mais longe da câmera)
  depth(X, Y, Z) {
    const z = Z * this.ct - X * this.st;
    return z * this.ce - Y * this.se;
  }
  // a direção (normal) aponta para a câmera?
  facing(nx, ny, nz, lim = -0.05) { return this.depth(nx, ny, nz) < lim; }
  // casca convexa 2D dos pontos 3D projetados
  hull(pts3) {
    const pts = pts3.map(q => this.p(q[0], q[1], q[2]));
    return convexHull(pts);
  }
}

function convexHull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  lo.pop(); up.pop();
  return lo.concat(up);
}

// ---- Geradores de pontos 3D ----
// Seção transversal arredondada (no plano X-Y) em Z
function section(Z, hw, y0, y1, r, out) {
  const cs = [[hw - r, y1 - r, 0], [-hw + r, y1 - r, Math.PI / 2], [-hw + r, y0 + r, Math.PI], [hw - r, y0 + r, Math.PI * 1.5]];
  for (const [cx, cy, a0] of cs) for (let k = 0; k <= 3; k++) {
    const a = a0 + k / 3 * Math.PI / 2;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, Z]);
  }
  return out;
}
function loft(secs) { const out = []; for (const s of secs) section(s[0], s[1], s[2], s[3], s[4], out); return out; }
function box(x0, x1, y0, y1, z0, z1) {
  const o = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) o.push([x, y, z]);
  return o;
}
// Anel de raio r em torno de c, no plano gerado por u, v
function ring(c, u, v, r, n = 18, out = []) {
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
    out.push([c[0] + u[0] * ca + v[0] * sa, c[1] + u[1] * ca + v[1] * sa, c[2] + u[2] * ca + v[2] * sa]);
  }
  return out;
}

// Desenha em coordenadas locais de uma face plana (u = direita local,
// v = baixo local), já projetada. Só desenha se a normal encara a câmera.
function face(c, pr, o, u, v, n, fn, lim = -0.05) {
  if (n && !pr.facing(n[0], n[1], n[2], lim)) return;
  const O = pr.p(o[0], o[1], o[2]);
  const U = pr.p(o[0] + u[0], o[1] + u[1], o[2] + u[2]);
  const V = pr.p(o[0] + v[0], o[1] + v[1], o[2] + v[2]);
  c.save();
  c.transform(U[0] - O[0], U[1] - O[1], V[0] - O[0], V[1] - O[1], O[0], O[1]);
  fn();
  c.restore();
}

// Halo de luz (lanternas, faróis)
function glow(c, x, y, r, alpha) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.4, `rgba(255,255,255,${alpha * 0.35})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}

// Várias cascas com um só contorno: primeiro todos os traços grossos,
// depois todos os preenchimentos (as costuras internas somem).
function unionPaint(p, hulls, fill, lw) {
  for (const h of hulls) p.smooth(h, true).paint(null, lw * 2);
  for (const h of hulls) p.smooth(h, true).paint(fill, 0);
}

// Luva branca de desenho animado (s = lado, a = giro)
function drawGlove(p, c, x, y, s, k = 1) {
  c.save(); c.translate(x, y); c.scale(k, k);
  p.ellipse(s * 15, 5, 9, 13).paint('#f2f2f2', 4);                 // punho dobrado
  p.ellipse(0, 0, 19, 16).paint('#f2f2f2', 4);                      // mão
  for (let i = -1; i <= 1; i++) p.ellipse(-s * 3 + i * 10, -14, 6, 7.5).paint('#f2f2f2', 3); // dedos
  for (let i = -1; i <= 1; i++) p.line([[i * 6.5, -4], [i * 6.5, 6]]).paint(null, 2.5);      // costuras
  c.restore();
}

// =============================================================
// Calhambeque genérico (corpo, rodas, luzes). spec define cores,
// placa e o piloto. Retorna as 5 vistas.
// =============================================================
const TRACK = 152, WR = 62, TW = 34, AX_R = -150, AX_F = 185;
// As rodas NÃO entram mais no desenho: são desenhadas à parte (billboard.js,
// shader) para esterçar e girar de verdade. Medidas em px (125 px = 1 m).
export const WHEELS = { track: TRACK, radius: WR, halfWidth: TW, rearZ: AX_R, frontZ: AX_F, elev: 10 };

export function jalopyViews(spec) {
  const make = (theta) => (c, p, i, opts = {}) => drawJalopy(c, p, theta, opts, spec);
  return { back: make(0), back34: make(45), side: make(90), front34: make(135), front: make(180) };
}

function drawJalopy(c, p, theta, opts, S) {
  const pr = new Proj(theta);
  const parts = [];   // { d: profundidade, fn }
  const add = (d, fn) => parts.push({ d, fn });

  // ---- Rodas e para-lamas ----
  for (const s of [-1, 1]) for (const az of [AX_R, AX_F]) {
    const cx = s * TRACK;
    const pts = [];
    ring([cx - TW, WR, az], [0, 1, 0], [0, 0, 1], WR, 18, pts);
    ring([cx + TW, WR, az], [0, 1, 0], [0, 0, 1], WR, 18, pts);
    if (!S.drawWheels) { /* rodas separadas (billboard.js) */ } else add(pr.depth(cx, WR, az), () => {
      p.smooth(pr.hull(pts), true).paint('#141414', 6);
      // cubo com raios na face de fora
      face(c, pr, [cx + s * TW, WR, az], [0, 0, s], [0, -1, 0], [s, 0, 0], () => {
        p.circle(0, 0, 40).paint('#5a5a5a', 4);
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * Math.PI * 2 + (az > 0 ? 0.2 : 0);
          p.line([[0, 0], [Math.cos(a) * 38, Math.sin(a) * 38]]).paint(null, 3);
        }
        p.circle(0, 0, 13).paint('#e6e6e6', 3);
      });
      // listras do pneu (vista de trás/frente)
      if (Math.abs(pr.ct) > 0.6) {
        const zf = pr.ct > 0 ? az - WR * 0.7 : az + WR * 0.7;
        for (let k = 0; k < 4; k++) {
          const y = 24 + k * 24;
          const a = pr.p(cx - TW * 0.7, y, zf), b = pr.p(cx + TW * 0.7, y + 4, zf);
          p.line([a, b]).paint(null, 3, '#4a4a4a');
        }
      }
    });
    // para-lama: arco de segmentos convexos (o pneu aparece por baixo)
    const segs = [];
    const N = 5, x0 = cx - s * 44, x1 = cx + s * 46;
    for (let k = 0; k < N; k++) {
      const seg = [];
      for (const a of [k / N * Math.PI, (k + 1) / N * Math.PI]) for (const r of [WR + 6, WR + 30]) for (const x of [x0, x1]) {
        seg.push([x, WR + 6 + Math.sin(a) * r * 0.95, az + Math.cos(a) * r * 1.05]);
      }
      segs.push(seg);
    }
    if (az === AX_F) {   // para-lama dianteiro escorrega até o estribo
      const seg = [];
      for (const x of [x0, x1]) seg.push([x, WR + 6, az - WR - 30], [x, WR + 34, az - WR - 6], [x, 58, az - 150], [x, 72, az - 150]);
      segs.push(seg);
    }
    add(pr.depth(cx, WR + 40, az) - 6, () => unionPaint(p, segs.map(sg => pr.hull(sg)), S.fender, 5));
  }

  // ---- Estribos ----
  for (const s of [-1, 1]) {
    const pts = box(s * 118, s * 196, 52, 64, AX_R + 60, AX_F - 70);
    add(pr.depth(s * 157, 58, 0) - 2, () => p.smooth(pr.hull(pts), true).paint('#5d5d5d', 4));
  }

  // ---- Caçamba / cabine (traseira arredondada) ----
  const tub = loft([[-285, 104, 72, 188, 36], [-245, 136, 66, 230, 46], [-70, 140, 66, 236, 40], [-20, 134, 68, 240, 30]]);
  add(pr.depth(0, 150, -150), () => {
    p.smooth(pr.hull(tub), true).paint(S.body, 7);
    // porta com bolacha de corrida (lado que encara a câmera)
    for (const s of [-1, 1]) {
      face(c, pr, [s * 141, 160, -150], [0, 0, s], [0, -1, 0], [s, 0, 0], () => {
        p.rrect(-70, -60, 140, 110, 18).paint(null, 4, '#000');
        p.line([[38, -12], [58, -12]]).paint(null, 5, '#bbb');      // maçaneta
        p.circle(-8, -4, 32).paint('#e8e8e8', 4);
        c.font = 'bold 40px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        p.text(S.number || '1', -8, -2, '#111');
      });
    }
    // brilho do verniz
    if (pr.ct > 0.3) {
      const a = pr.p(-118, 205, -250), b = pr.p(-60, 226, -250), d = pr.p(12, 230, -250);
      p.smooth([a, b, d]).paint(null, 7, '#d0d0d0');
    }
  });

  // ---- Capô + radiador ----
  const hood = loft([[-30, 128, 80, 214, 25], [262, 102, 86, 192, 26]]);
  add(pr.depth(0, 150, 120), () => {
    p.smooth(pr.hull(hood), true).paint(S.hood || S.body, 6);
    for (const s of [-1, 1]) face(c, pr, [s * 116, 150, 120], [0, 0, s], [0, -1, 0], [s, 0, 0], () => {
      for (let k = -3; k <= 3; k++) p.line([[k * 22, -26], [k * 22, 26]]).paint(null, 4, '#000');   // venezianas
    });
    p.line([pr.p(0, 214, -30), pr.p(0, 192, 262)]).paint(null, 3, '#555');                     // dobra do capô
  });
  const rad = loft([[258, 86, 72, 232, 18], [288, 86, 72, 232, 18]]);
  add(pr.depth(0, 150, 275), () => {
    p.smooth(pr.hull(rad), true).paint(S.chrome, 5);
    face(c, pr, [0, 152, 289], [-1, 0, 0], [0, -1, 0], [0, 0, 1], () => {
      p.rrect(-66, -66, 132, 136, 12).paint('#1a1a1a', 4);
      for (let k = -5; k <= 5; k++) p.line([[k * 11, -60], [k * 11, 64]]).paint(null, 3, '#888');
      p.circle(0, -84, 11).paint('#efefef', 3);    // tampinha do radiador
    });
  });

  // ---- Faróis (com halo quando de frente) ----
  for (const s of [-1, 1]) {
    const pts = [];
    ring([s * 112, 200, 236], [1, 0, 0], [0, 1, 0], 28, 14, pts);
    ring([s * 112, 200, 262], [1, 0, 0], [0, 1, 0], 30, 14, pts);
    add(pr.depth(s * 112, 200, 255), () => {
      p.smooth(pr.hull(pts), true).paint('#2a2a2a', 5);
      face(c, pr, [s * 112, 200, 263], [-1, 0, 0], [0, -1, 0], [0, 0, 1], () => {
        glow(c, 0, 0, 70, 0.45);
        p.circle(0, 0, 23).paint('#f6f6f6', 4);
        p.smooth([[-10, -12], [0, -16], [10, -12]]).paint(null, 3, '#999');
      });
    });
  }

  // ---- Para-choques ----
  for (const zz of [[-306, -290], [300, 316]]) {
    const pts = loft([[zz[0], 192, 42, 66, 10], [zz[1], 192, 42, 66, 10]]);
    add(pr.depth(0, 54, (zz[0] + zz[1]) / 2) - 8, () => p.smooth(pr.hull(pts), true).paint(S.chrome, 5));
  }

  // ---- Escapamento ----
  {
    const pts = [];
    ring([-112, 48, -312], [1, 0, 0], [0, 1, 0], 9, 10, pts);
    ring([-112, 48, -250], [1, 0, 0], [0, 1, 0], 9, 10, pts);
    add(pr.depth(-112, 48, -300) + 4, () => p.smooth(pr.hull(pts), true).paint('#777', 4));
  }

  // ---- Lanternas traseiras ----
  for (const s of [-1, 1]) add(pr.depth(s * 96, 176, -287) - 3, () => {
    face(c, pr, [s * 96, 176, -288], [1, 0, 0], [0, -1, 0], [0, 0, -1], () => {
      glow(c, 0, 0, 46, 0.5);
      p.circle(0, 0, 15).paint('#f6f6f6', 4);
    });
  });

  // ---- Placa ----
  add(pr.depth(0, 86, -300) - 10, () => {
    face(c, pr, [0, 86, -302], [1, 0, 0], [0, -1, 0], [0, 0, -1], () => {
      p.rrect(-48, -16, 96, 32, 5).paint('#efefef', 4);
      c.font = 'bold 22px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      p.text(S.plate || 'AKKO', 0, 1, '#111');
    }, 0.1);
  });

  // ---- Estepe ----
  {
    const pts = [];
    ring([0, 152, -294], [1, 0, 0], [0, 1, 0], 58, 18, pts);
    ring([0, 152, -326], [1, 0, 0], [0, 1, 0], 58, 18, pts);
    add(pr.depth(0, 152, -310), () => {
      p.smooth(pr.hull(pts), true).paint('#141414', 6);
      face(c, pr, [0, 152, -327], [1, 0, 0], [0, -1, 0], [0, 0, -1], () => {
        p.circle(0, 0, 35).paint('#6a6a6a', 4);
        for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; p.line([[0, 0], [Math.cos(a) * 31, Math.sin(a) * 31]]).paint(null, 3); }
        p.circle(0, 0, 12).paint('#e6e6e6', 3);
      });
    });
  }

  // ---- Piloto (com volante e braços) e rabo ----
  if (S.driver) S.driver(c, p, pr, add, opts, S);

  // Pintor: do mais longe para o mais perto
  parts.sort((a, b) => b.d - a.d);
  for (const pt of parts) pt.fn();
}

// =============================================================
// GATO DETETIVE — piloto. Peças separadas na ordem de profundidade.
// =============================================================
const HEAD = [0, 330, -112], HR = 52;

function drawCatDriver(c, p, pr, add, opts, S = {}) {
  const steer = opts.steer || 0;
  const boost = !!opts.boost;

  // Volante (anel inclinado) e coluna de direção
  const W = [0, 256, -28], WRAD = 76;
  const U = [1, 0, 0], V = [0, 0.34, 0.94];
  const rot = -steer * 0.75;
  const rim = (a) => [W[0] + WRAD * (Math.cos(a) * U[0] + Math.sin(a) * V[0]),
                      W[1] + WRAD * (Math.cos(a) * U[1] + Math.sin(a) * V[1]),
                      W[2] + WRAD * (Math.cos(a) * U[2] + Math.sin(a) * V[2])];
  add(pr.depth(W[0], W[1], W[2]), () => {
    p.line([pr.p(W[0], W[1], W[2]), pr.p(0, 150, 70)]).paint(null, 7);
    const pts = ring(W, U, V, WRAD, 22).map(q => pr.p(q[0], q[1], q[2]));
    p.smooth(pts, true).paint(null, 9, '#000');
    p.line([pr.p(...rim(rot + 0.3)), pr.p(...rim(rot + Math.PI - 0.3))]).paint(null, 4);   // raio do volante
  });

  // Braços de mangueira (sem cotovelo!) e luvas
  for (const s of [-1, 1]) {
    const hand = rim(s > 0 ? rot : Math.PI + rot);   // as duas mãos giram junto com o volante
    const sh = [s * 56, 282, -116];
    const ctrl = [[...sh], [s * 120, 272, -92], [s * 118, 262, -52], hand];
    const mid = ctrl[2];
    add(pr.depth(mid[0], mid[1], mid[2]), () => {
      p.smooth(ctrl.map(q => pr.p(q[0], q[1], q[2]))).paint(null, 17, '#000');
    });
    add(pr.depth(hand[0], hand[1], hand[2]) - 8, () => {
      const h = pr.p(hand[0], hand[1], hand[2]);
      drawGlove(p, c, h[0], h[1], s * (pr.ct >= 0 ? 1 : -1), 1);
    });
  }

  // Corpo: sobretudo (tronco de cone) + gola / lapela / gravata
  const dTorso = pr.depth(0, 240, -120);
  add(dTorso, () => {
    const pts = [];
    ring([0, 205, -120], [1, 0, 0], [0, 0, 0.7], 80, 16, pts);
    ring([0, 284, -120], [1, 0, 0], [0, 0, 0.75], 60, 16, pts);
    p.smooth(pr.hull(pts), true).paint(S.coat || '#8a8a8a', 6);
    const fr = pr.facing(0, 0.2, 1, -0.1);
    if (fr && S.stripes) {   // suéter listrado (buldogue)
      for (const yy of [226, 246, 266]) p.line([pr.p(-62, yy, -92), pr.p(62, yy, -92)]).paint(null, 6, '#e8e8e8');
    } else if (fr && S.scarf) {   // cachecol de aviador (galinha)
      p.smooth([pr.p(-50, 280, -88), pr.p(0, 268, -70), pr.p(50, 280, -88)]).paint(null, 16, '#efefef');
      p.line([pr.p(18, 270, -72), pr.p(40, 220, -70)]).paint(null, 14, '#efefef');
    } else if (fr) {
      for (const s of [-1, 1]) p.poly([pr.p(s * 58, 282, -92), pr.p(s * 26, 280, -74), pr.p(s * 6, 214, -66), pr.p(s * 46, 210, -80)]).paint('#a2a2a2', 5);
      p.poly([pr.p(-24, 280, -72), pr.p(24, 280, -72), pr.p(0, 218, -66)]).paint('#eeeeee', 4);
      p.poly([pr.p(-7, 276, -70), pr.p(7, 276, -70), pr.p(9, 236, -66), pr.p(0, 222, -65), pr.p(-9, 236, -66)]).paint('#111', 3);
    }
    // gola levantada (atrás do pescoço)
    for (const s of [-1, 1]) p.poly([pr.p(s * 62, 284, -128), pr.p(s * 22, 268, -165), pr.p(s * 36, 310, -150)]).paint('#a8a8a8', 5);
  });

  // Cabeça sempre por cima do corpo
  add(Math.min(pr.depth(HEAD[0], HEAD[1], HEAD[2]), dTorso - 1), () => (S.head || drawCatHead)(c, p, pr, boost));

  // Rabo (sai por cima do banco e enrola)
  if (S.tail === false) return;
  if (S.tail) { add(pr.depth(80, 290, -230), () => S.tail(c, p, pr)); return; }
  const tail = [[56, 244, -205], [86, 262, -232], [114, 300, -252], [106, 346, -252], [78, 354, -244], [70, 332, -238]];
  add(pr.depth(80, 290, -230), () => p.smooth(tail.map(q => pr.p(q[0], q[1], q[2]))).paint(null, 15, '#111'));
}

// Cabeça do gato numa esfera: rosto (máscara, olhos "fatia de torta",
// focinho, sorrisão, bigodes) aparece conforme o ângulo.
function drawCatHead(c, p, pr, boost) {
  const H = pr.p(HEAD[0], HEAD[1], HEAD[2]);
  const R = HR;
  // ponto da esfera a partir de coordenadas do retrato (u → esquerda do carro)
  const sph = (u, v, out = 1) => {
    const z = Math.sqrt(Math.max(0, 1 - u * u - v * v));
    return [-u * R * out, -v * R * out, z * R * out];
  };
  // projeta; pontos escondidos atrás da cabeça vão para a borda do disco
  const P = (q, clamp = true) => {
    const s = pr.p(q[0], q[1], q[2]);
    const hidden = pr.depth(q[0], q[1], q[2]) > 0;
    if (hidden && clamp) {
      const L = Math.hypot(s[0], s[1]) || 1;
      return { x: H[0] + s[0] / L * R, y: H[1] + s[1] / L * R, hidden };
    }
    return { x: H[0] + s[0], y: H[1] + s[1], hidden };
  };
  const xy = (o) => [o.x, o.y];

  // tufos das bochechas (atrás da cabeça)
  for (const s of [-1, 1]) {
    const pts = [[140, 30], [178, 52], [140, 66], [166, 92], [120, 90]].map(([u, v]) => {
      const q = [-s * u / 150 * R, -v / 150 * R * 0.9, 0.12 * R];
      return xy(P(q, false));
    });
    p.poly(pts).paint('#111', 4);
  }
  p.circle(H[0], H[1], R).paint('#111', 6);

  // rosto (só se estiver minimamente virado para a câmera)
  const fz = pr.depth(0, 0, 1);
  if (fz < 0.35) {
    // focinho branco (sobressai no perfil)
    const mz = P(sph(0, 0.36, 1.0));
    if (!mz.hidden) p.circle(mz.x, mz.y, R * 0.36).paint('#efefef', 4);
    // máscara
    const mask = [[-112, 42], [-120, -18], [-82, -62], [-30, -42], [0, -56], [30, -42], [82, -62], [120, -18], [112, 42], [60, 110], [0, 126], [-60, 110]]
      .map(([u, v]) => xy(P(sph(u / 150, v / 150))));
    p.smooth(mask, true).paint('#efefef', 5);
    // olhos ovais com pupila em fatia de torta
    for (const s of [-1, 1]) {
      const u = s * 0.28, v = -0.147;
      const q = sph(u, v);
      const n = [q[0] / R, q[1] / R, q[2] / R];
      if (!pr.facing(n[0], n[1], n[2], 0.02)) continue;
      // base tangente: tu = n × Y, tv = n × tu
      const tu = [-n[2], 0, n[0]];
      const L = Math.hypot(tu[0], tu[2]) || 1; tu[0] /= L; tu[2] /= L;
      const tv = [n[1] * tu[2] - n[2] * tu[1], n[2] * tu[0] - n[0] * tu[2], n[0] * tu[1] - n[1] * tu[0]];
      const o = [HEAD[0] + q[0], HEAD[1] + q[1], HEAD[2] + q[2]];
      face(c, pr, o, tu, tv, null, () => {
        p.ellipse(0, 0, 10.5, 16).paint('#fff', 3.5);
        const px = 2.8, py = 2;
        p.ellipse(px, py, 5.6, 9.4).paint('#111', 0);
        c.fillStyle = '#fff';
        c.beginPath(); c.moveTo(px, py); c.arc(px, py, 11, -1.25, -0.75); c.closePath(); c.fill();
      });
    }
    // nariz
    const no = P(sph(0, 0.27, 1.1));
    if (!no.hidden) p.ellipse(no.x, no.y, 7, 4.5).paint('#111', 3);
    // sorrisão
    const grin = [[-66, 58], [-24, 100], [24, 100], [66, 58]].map(([u, v]) => P(sph(u / 150, v / 150))).filter(o => !o.hidden).map(xy);
    if (grin.length >= 2) p.smooth(grin).paint(null, 4);
    // bigodes
    for (const s of [-1, 1]) for (const dv of [0, 0.09]) {
      const a = sph(s * 0.45, 0.34 + dv);
      if (pr.depth(a[0], a[1], a[2]) > 0) continue;
      const b = [a[0] - s * R * 0.75, a[1] + (dv ? -6 : 6), a[2] + R * 0.1];
      const A = P(a), B = P(b, false);
      p.line([xy(A), xy(B)]).paint(null, 2.5);
    }
  }

  // chapéu fedora (no turbo ele levanta voo — ideia nº 53)
  const lift = boost ? 46 : 0, tilt = boost ? -0.25 : 0;
  c.save();
  const hb = pr.p(HEAD[0], HEAD[1] + 35, HEAD[2]);
  c.translate(hb[0], hb[1] - lift);
  c.rotate(tilt);
  p.ellipse(0, 0, 88, 88 * Math.sin(ELEV) + 3).paint('#5d5d5d', 6);                               // aba
  p.smooth([[-52, -1], [-50, -41], [-20, -57], [0, -47], [20, -57], [50, -41], [52, -1]], true).paint('#5d5d5d', 6); // copa
  p.poly([[-52, -5], [52, -5], [51, -20], [-51, -20]]).paint('#111', 4);                         // fita
  if (boost) { p.line([[-70, 26], [-96, 40]]).paint(null, 3); p.line([[70, 26], [96, 40]]).paint(null, 3); } // risquinhos de susto
  c.restore();

  // orelhas pelos furos do chapéu
  for (const s of [-1, 1]) {
    const tri = [[s * 22, 40, 0], [s * 66, 106, 0], [s * 50, 30, 0]]
      .map(q => pr.p(HEAD[0] + q[0], HEAD[1] + q[1], HEAD[2] + q[2]));
    p.poly(tri).paint('#111', 5);
    if (pr.facing(0, 0, 1, -0.2)) {
      const inner = [[s * 30, 46, 4], [s * 58, 92, 4], [s * 48, 42, 4]].map(q => pr.p(HEAD[0] + q[0], HEAD[1] + q[1], HEAD[2] + q[2]));
      p.poly(inner).paint('#555', 0);
    }
  }
}

// =============================================================
// RIVAIS — mesmo esqueleto do gato (cabeça numa esfera), com feições
// próprias. Personagens originais da Avenida da Meia-Noite.
// =============================================================

// Ferramentas comuns das cabeças: projeção na esfera e olhos "torta"
function headKit(c, p, pr) {
  const H = pr.p(HEAD[0], HEAD[1], HEAD[2]);
  const R = HR;
  const sph = (u, v, out = 1) => {
    const z = Math.sqrt(Math.max(0, 1 - u * u - v * v));
    return [-u * R * out, -v * R * out, z * R * out];
  };
  const P = (q, clamp = true) => {
    const sc = pr.p(q[0], q[1], q[2]);
    const hidden = pr.depth(q[0], q[1], q[2]) > 0;
    if (hidden && clamp) {
      const L = Math.hypot(sc[0], sc[1]) || 1;
      return { x: H[0] + sc[0] / L * R, y: H[1] + sc[1] / L * R, hidden };
    }
    return { x: H[0] + sc[0], y: H[1] + sc[1], hidden };
  };
  const xy = o => [o.x, o.y];
  const at = (x, y, z) => pr.p(HEAD[0] + x, HEAD[1] + y, HEAD[2] + z);
  const faceOn = pr.depth(0, 0, 1) < 0.35;
  // olhos ovais com pupila de fatia de torta (o "rubber hose" clássico)
  const eyes = (sep = 0.28, v = -0.147, sx = 10.5, sy = 16, lid = false) => {
    for (const sg of [-1, 1]) {
      const q = sph(sg * sep, v);
      const n = [q[0] / R, q[1] / R, q[2] / R];
      if (!pr.facing(n[0], n[1], n[2], 0.02)) continue;
      const tu = [-n[2], 0, n[0]];
      const L = Math.hypot(tu[0], tu[2]) || 1; tu[0] /= L; tu[2] /= L;
      const tv = [n[1] * tu[2] - n[2] * tu[1], n[2] * tu[0] - n[0] * tu[2], n[0] * tu[1] - n[1] * tu[0]];
      const o = [HEAD[0] + q[0], HEAD[1] + q[1], HEAD[2] + q[2]];
      face(c, pr, o, tu, tv, null, () => {
        p.ellipse(0, 0, sx, sy).paint('#fff', 3.5);
        const px = 2.8, py = 2;
        p.ellipse(px, py, sx * 0.53, sy * 0.59).paint('#111', 0);
        c.fillStyle = '#fff';
        c.beginPath(); c.moveTo(px, py); c.arc(px, py, sx * 1.05, -1.25, -0.75); c.closePath(); c.fill();
        if (lid) p.poly([[-sx - 2, -sy - 2], [sx + 2, -sy - 2], [sx + 2, -sy * 0.15], [-sx - 2, -sy * 0.35]]).paint('#111', 0);  // pálpebra (cara de mau)
      });
    }
  };
  return { H, R, sph, P, xy, at, faceOn, eyes };
}

// Chapéus (em coordenadas de tela, centrados no topo da cabeça)
function drawHat(c, p, pr, kind, boost) {
  const lift = boost ? 46 : 0, tilt = boost ? -0.25 : 0;
  c.save();
  const hb = pr.p(HEAD[0], HEAD[1] + 35, HEAD[2]);
  c.translate(hb[0], hb[1] - lift);
  c.rotate(tilt);
  const flat = 88 * Math.sin(ELEV) + 3;
  if (kind === 'boina') {            // boina de jornaleiro com pala
    p.smooth([[-60, 4], [-58, -30], [-20, -44], [30, -40], [62, -22], [60, 4]], true).paint('#3c3c3c', 6);
    p.ellipse(0, 4, 62, flat).paint('#3c3c3c', 5);
    p.circle(0, -42, 7).paint('#3c3c3c', 4);
  } else if (kind === 'coco') {      // chapéu-coco
    p.ellipse(0, 0, 76, flat).paint('#1a1a1a', 6);
    p.smooth([[-46, -2], [-46, -40], [-24, -62], [24, -62], [46, -40], [46, -2]], true).paint('#1a1a1a', 6);
    p.poly([[-46, -6], [46, -6], [46, -16], [-46, -16]]).paint('#777', 3);
  } else if (kind === 'palheta') {   // chapéu de palha (palheta)
    p.ellipse(0, 0, 92, flat + 2).paint('#d8d8d8', 6);
    p.poly([[-50, 0], [-48, -42], [48, -42], [50, 0]]).paint('#d8d8d8', 6);
    p.ellipse(0, -42, 48, flat * 0.6).paint('#e6e6e6', 4);
    p.poly([[-50, -6], [50, -6], [49, -18], [-49, -18]]).paint('#111', 3);
    for (let k = -3; k <= 3; k++) p.line([[k * 13, -24], [k * 13 + 4, -36]]).paint(null, 1.5, '#888');
  } else if (kind === 'aviador') {   // touca de aviador com óculos na testa
    p.smooth([[-56, 6], [-54, -34], [-20, -52], [20, -52], [54, -34], [56, 6]], true).paint('#6a6a6a', 6);
    for (const sg of [-1, 1]) { p.circle(sg * 22, -10, 17).paint('#efefef', 5); p.circle(sg * 22, -10, 9).paint('#9a9a9a', 3); }
    p.line([[-5, -10], [5, -10]]).paint(null, 5);
  }
  if (boost) { p.line([[-70, 26], [-96, 40]]).paint(null, 3); p.line([[70, 26], [96, 40]]).paint(null, 3); }
  c.restore();
}

// ---- RAPOSA: focinho comprido, orelhonas, boina ----
function drawFoxHead(c, p, pr, boost) {
  const K = headKit(c, p, pr);
  for (const sg of [-1, 1]) {    // orelhas grandes e pontudas (atrás)
    p.poly([K.at(sg * 18, 36, -4), K.at(sg * 76, 132, -4), K.at(sg * 54, 22, -4)]).paint('#8c8c8c', 5);
    if (pr.facing(0, 0, 1, -0.2)) p.poly([K.at(sg * 28, 42, 0), K.at(sg * 66, 112, 0), K.at(sg * 50, 34, 0)]).paint('#111', 0);
  }
  p.circle(K.H[0], K.H[1], K.R).paint('#8c8c8c', 6);
  if (K.faceOn) {
    // bochechas brancas
    const mask = [[-120, 10], [-96, 70], [-40, 112], [0, 120], [40, 112], [96, 70], [120, 10], [60, 40], [0, 30], [-60, 40]]
      .map(([u, v]) => K.xy(K.P(K.sph(u / 150, v / 150))));
    p.smooth(mask, true).paint('#efefef', 4);
    K.eyes(0.27, -0.16, 9.5, 15, true);
    // focinho em cone (aparece de lado e de frente)
    const tip = K.P([0, -K.R * 0.18, K.R * 1.75], false);
    const l = K.P(K.sph(-0.4, 0.2)), r = K.P(K.sph(0.4, 0.2)), b = K.P(K.sph(0, 0.5));
    p.poly([K.xy(l), K.xy(tip), K.xy(r), K.xy(b)]).paint('#efefef', 4);
    p.circle(tip.x, tip.y, 8).paint('#111', 3);                     // nariz na ponta
    p.smooth([K.xy(b), [b.x * 0.5 + tip.x * 0.5, b.y * 0.5 + tip.y * 0.5 + 6]]).paint(null, 3);   // sorriso de lado
  }
  drawHat(c, p, pr, 'boina', boost);
}
function drawFoxTail(c, p, pr) {   // rabo peludo com ponta branca
  const pts = [[50, 240, -210], [90, 250, -250], [130, 290, -270], [150, 340, -262], [120, 360, -246], [88, 330, -236], [70, 280, -224]];
  p.smooth(pts.map(q => pr.p(...q)), true).paint('#8c8c8c', 5);
  const tip = [[130, 330, -262], [150, 340, -262], [122, 362, -246], [112, 344, -250]];
  p.smooth(tip.map(q => pr.p(...q)), true).paint('#efefef', 4);
}

// ---- BULDOGUE: cara branca, mancha no olho, bochechas, chapéu-coco ----
function drawBulldogHead(c, p, pr, boost) {
  const K = headKit(c, p, pr);
  for (const sg of [-1, 1]) {   // orelhas caídas
    p.smooth([K.at(sg * 34, 36, -6), K.at(sg * 72, 40, -6), K.at(sg * 78, 6, -6), K.at(sg * 56, 14, -6)], true).paint('#2a2a2a', 5);
  }
  // cabeça mais larga (bochechas)
  p.ellipse(K.H[0], K.H[1] + 6, K.R * 1.12, K.R * 0.98).paint('#e6e6e6', 6);
  if (K.faceOn) {
    const patch = K.P(K.sph(0.3, -0.12));
    if (!patch.hidden) p.ellipse(patch.x, patch.y, 22, 20).paint('#2a2a2a', 0);   // mancha no olho
    K.eyes(0.3, -0.14, 9, 13, true);
    // focinho achatado com bochechonas
    for (const sg of [-1, 1]) { const ch = K.P(K.sph(sg * 0.26, 0.36, 1.05)); if (!ch.hidden) p.circle(ch.x, ch.y, K.R * 0.3).paint('#f4f4f4', 4); }
    const no = K.P(K.sph(0, 0.18, 1.12));
    if (!no.hidden) p.ellipse(no.x, no.y, 13, 8).paint('#111', 3);
    // mandíbula para fora com dois dentinhos
    const jaw = [[-56, 96], [-30, 124], [30, 124], [56, 96]].map(([u, v]) => K.P(K.sph(u / 150, v / 150))).filter(o => !o.hidden).map(K.xy);
    if (jaw.length >= 2) {
      p.smooth(jaw).paint(null, 5);
      for (const sg of [-1, 1]) { const t = K.P(K.sph(sg * 0.18, 0.66)); if (!t.hidden) p.poly([[t.x - 5, t.y], [t.x + 5, t.y], [t.x, t.y - 12]]).paint('#fff', 2.5); }
    }
  }
  drawHat(c, p, pr, 'coco', boost);
}
function drawStubTail(c, p, pr) {
  const pts = [[60, 250, -205], [74, 272, -222], [70, 288, -226]];
  p.smooth(pts.map(q => pr.p(...q))).paint(null, 14, '#e6e6e6');
}

// ---- GALINHA: bico, crista, barbela, touca de aviador ----
function drawHenHead(c, p, pr, boost) {
  const K = headKit(c, p, pr);
  // crista (três bolotas) — fica por cima da touca
  p.circle(K.H[0], K.H[1], K.R * 0.96).paint('#efefef', 6);
  if (K.faceOn) {
    K.eyes(0.3, -0.12, 9, 14);
    // bico em cunha
    const tip = K.P([0, -K.R * 0.05, K.R * 1.55], false);
    const l = K.P(K.sph(-0.24, 0.05)), r = K.P(K.sph(0.24, 0.05)), m = K.P(K.sph(0, 0.22));
    p.poly([K.xy(l), K.xy(tip), K.xy(r), K.xy(m)]).paint('#b8b8b8', 4);
    p.line([[(l.x + r.x) / 2, (l.y + r.y) / 2 + 4], [tip.x, tip.y]]).paint(null, 2.5);
    // barbela
    const w = K.P(K.sph(0, 0.55, 1.02));
    if (!w.hidden) { p.ellipse(w.x - 6, w.y + 14, 9, 14).paint('#555', 3); p.ellipse(w.x + 7, w.y + 12, 8, 12).paint('#555', 3); }
  }
  drawHat(c, p, pr, 'aviador', boost);
  const lift = boost ? 46 : 0;
  for (const [x, z, r] of [[0, -20, 15], [0, 4, 18], [0, 28, 14]]) {
    const q = pr.p(HEAD[0] + x, HEAD[1] + K.R + 26, HEAD[2] + z);
    p.circle(q[0], q[1] - lift, r).paint('#555', 4);
  }
}
function drawHenTail(c, p, pr) {   // penas do rabo em leque
  for (const [x, y] of [[40, 330], [64, 344], [88, 336]]) {
    p.smooth([pr.p(40, 250, -210), pr.p(x, y, -246), pr.p(x + 18, y - 20, -240)]).paint(null, 10, '#efefef');
  }
}

// ---- PORCO: focinho de tomada, orelhas dobradas, palheta ----
function drawPigHead(c, p, pr, boost) {
  const K = headKit(c, p, pr);
  for (const sg of [-1, 1]) p.poly([K.at(sg * 22, 40, 4), K.at(sg * 64, 84, 10), K.at(sg * 56, 30, 6)]).paint('#b0b0b0', 5);
  p.circle(K.H[0], K.H[1], K.R).paint('#b0b0b0', 6);
  if (K.faceOn) {
    K.eyes(0.3, -0.2, 8.5, 12.5);
    // focinho: disco que sai da cara com duas narinas
    const sn = K.P([0, -K.R * 0.12, K.R * 1.22], false);
    p.ellipse(sn.x, sn.y, 24, 18).paint('#d2d2d2', 4);
    for (const sg of [-1, 1]) p.ellipse(sn.x + sg * 8, sn.y, 4, 6.5).paint('#111', 0);
    const grin = [[-60, 70], [-20, 104], [20, 104], [60, 70]].map(([u, v]) => K.P(K.sph(u / 150, v / 150))).filter(o => !o.hidden).map(K.xy);
    if (grin.length >= 2) p.smooth(grin).paint(null, 4);
  }
  drawHat(c, p, pr, 'palheta', boost);
}
function drawPigTail(c, p, pr) {   // rabinho em saca-rolhas
  const pts = [];
  for (let k = 0; k <= 14; k++) { const a = k / 14 * Math.PI * 3.2; pts.push(pr.p(64 + Math.cos(a) * 14, 262 + k * 3, -214 - Math.sin(a) * 14)); }
  p.smooth(pts).paint(null, 7, '#b0b0b0');
}

// Ficha dos pilotos: nome, cor do carro e "personalidade" (lida pela IA)
export const DRIVERS = {
  gato:     { nome: 'Gato Detetive' },
  raposa:   { nome: 'Raposa Rubina',   ritmo: 1.0,  agressao: 0.7, linha: 0.0,  erro: 0.25 },
  buldogue: { nome: 'Bruto Buldogue',  ritmo: 0.98, agressao: 1.0, linha: 0.5,  erro: 0.15 },
  galinha:  { nome: 'Dona Cocó',       ritmo: 1.02, agressao: 0.3, linha: -0.4, erro: 0.35 },
  porco:    { nome: 'Toucinho',        ritmo: 0.95, agressao: 0.5, linha: 0.3,  erro: 0.2 },
};

CarArt.register('raposa', { views: jalopyViews({ body: '#6e6e6e', hood: '#777777', fender: '#5a5a5a', chrome: '#c8c8c8', plate: 'RUBI', number: '2',
  coat: '#3c3c3c', head: drawFoxHead, tail: drawFoxTail, driver: drawCatDriver }), amp: 1.6, seed: 23 });
CarArt.register('buldogue', { views: jalopyViews({ body: '#141414', hood: '#3a3a3a', fender: '#0e0e0e', chrome: '#9a9a9a', plate: 'BRUT', number: '3',
  coat: '#2a2a2a', stripes: true, head: drawBulldogHead, tail: drawStubTail, driver: drawCatDriver }), amp: 1.6, seed: 37 });
CarArt.register('galinha', { views: jalopyViews({ body: '#bdbdbd', hood: '#cfcfcf', fender: '#9a9a9a', chrome: '#efefef', plate: 'COCO', number: '4',
  coat: '#5a5a5a', scarf: true, head: drawHenHead, tail: drawHenTail, driver: drawCatDriver }), amp: 1.6, seed: 41 });
CarArt.register('porco', { views: jalopyViews({ body: '#4a4a4a', hood: '#9a9a9a', fender: '#3a3a3a', chrome: '#bdbdbd', plate: 'OINC', number: '5',
  coat: '#8a8a8a', head: drawPigHead, tail: drawPigTail, driver: drawCatDriver }), amp: 1.6, seed: 53 });

// ---- Registro do gato (os outros pilotos usam o gato até terem arte) ----
const GATO = { body: '#262626', hood: '#2a2a2a', fender: '#1d1d1d', chrome: '#a8a8a8', plate: 'AKKO', number: '1', driver: drawCatDriver };
CarArt.register('gato', { views: jalopyViews(GATO), amp: 1.6, seed: 11 });
// Estrutura pronta para os rivais: basta registrar views próprias, ex.:
// CarArt.register('raposa', { views: jalopyViews({ ...cores, driver: drawFoxDriver }) });
