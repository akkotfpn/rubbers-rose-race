// =============================================================
// trackMesh.js — Malha da pista (agente PISTA).
//
// Tudo é gerado a partir da spline (World.path), em amostras de 1,5 m,
// usando sample().right/up (já inclinados pelo banking):
//   • asfalto molhado (textura desenhada com Pen, 3 quadros de boil,
//     faixas tracejadas de 3 pistas, rachaduras, remendos, brilhos);
//   • meio-fio listrado preto e branco, 0,15 m, com face lateral;
//   • calçadas de lajotas (5 m de cada lado);
//   • faixa quadriculada de largada/chegada em s = 0;
//   • viaduto (P9–P12): laje de 1 m (faces laterais e de baixo),
//     encontros (cabeceiras) e pilares instanciados — nenhum pilar
//     sobre outro trecho da pista (a Reta da Avenida passa por baixo);
//   • muros de arrimo de pedra onde a pista está acima do chão;
//   • chão grande de paralelepípedos escuros.
//
// Ideias do IDEIAS.md implementadas aqui:
//   #48 Rua molhada com brilho especular em tiras — reflexos "em tiras"
//       das luzes registradas (World.addLight) no asfalto, no shader.
//   #10 Trilhos de bonde no chão — trilhos na Reta da Avenida
//       (zona 'rails' registrada para a física fazer o carro trepidar).
//
// Orçamento: ≤ 15 draw calls (usa ~10).
// =============================================================
import * as THREE from 'three';
import { toonMaterial, boilTextures, boilToonMaterial, addOutline } from '../core/toon.js';
import { SIDEWALK } from './trackPath.js';

const STEP = 1.5;          // espaçamento das amostras ao longo da pista (m)
const GROUND_Y = -0.35;    // altura do chão (abaixo do asfalto mais baixo, sem z-fighting)
const CURB_W = 0.6;        // largura do meio-fio (m)
const CURB_H = 0.15;       // altura do meio-fio e da calçada (m)
const SLAB = 1.0;          // espessura da laje do viaduto (m)
const MAX_LIGHTS = 8;      // luzes refletidas no asfalto ao mesmo tempo (ideia #48)

// -------------------------------------------------------------
// Construtor simples de geometria (posições + UV + índices)
// -------------------------------------------------------------
class GeoBuilder {
  constructor(withColor = false) {
    this.pos = []; this.uv = []; this.idx = []; this.col = withColor ? [] : null;
  }
  get count() { return this.pos.length / 3; }
  vert(x, y, z, u, v, c = 1) {
    this.pos.push(x, y, z); this.uv.push(u, v);
    if (this.col) this.col.push(c, c, c);
    return this.count - 1;
  }
  // Quadrilátero a-b-c-d (a,b na amostra i; c,d na i+1). Normal = (b-a)×(frente).
  quad(a, b, c, d) { this.idx.push(a, b, c, b, d, c); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

// -------------------------------------------------------------
// TEXTURAS desenhadas à mão (Pen). O layout usa um rng próprio
// (igual nos 3 quadros); só o tremor do traço muda entre quadros.
// -------------------------------------------------------------

// Asfalto: W = largura inteira da pista, H = um ladrilho de `tileLen` metros
function drawAsphalt(c, p, W, H, tileLen) {
  const r = Util.rng(4242);
  c.fillStyle = '#262626'; c.fillRect(0, 0, W, H);
  // granulado do asfalto
  for (let k = 0; k < 5000; k++) {
    const g = 18 + Math.floor(r() * 40);
    c.fillStyle = `rgba(${g},${g},${g},0.8)`;
    const s = 1 + r() * 2.5;
    c.fillRect(r() * W, r() * H, s, s);
  }
  // trilhas mais escuras e lisas onde os pneus passam (brilham mais molhadas)
  for (let lane = 0; lane < 3; lane++) {
    for (const off of [0.28, 0.72]) {
      const x = (lane + off) * W / 3;
      c.fillStyle = 'rgba(10,10,10,0.25)';
      c.fillRect(x - 14, 0, 28, H);
    }
  }
  // remendos de asfalto novo/velho
  for (let k = 0; k < 6; k++) {
    const cx = 40 + r() * (W - 80), cy = 80 + r() * (H - 160);
    const w = 40 + r() * 90, h = 50 + r() * 140;
    const g = r() < 0.5 ? '#1b1b1b' : '#323232';
    p.poly([[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2 + r() * 10],
            [cx + w / 2 - r() * 8, cy + h / 2], [cx - w / 2 + r() * 8, cy + h / 2]], 18)
      .paint(g, 2.5, '#0c0c0c');
  }
  // rachaduras (passeio aleatório)
  for (let k = 0; k < 14; k++) {
    let x = 20 + r() * (W - 40), y = 60 + r() * (H - 120);
    const pts = [[x, y]];
    let a = r() * Math.PI * 2;
    for (let n = 0; n < 6 + r() * 6; n++) {
      a += (r() - 0.5) * 1.6;
      x = Math.min(W - 4, Math.max(4, x + Math.cos(a) * 14));
      y = Math.min(H - 30, Math.max(30, y + Math.sin(a) * 14));
      pts.push([x, y]);
    }
    p.line(pts, 10).paint(null, 1.8, '#070707');
  }
  // linhas de borda contínuas (um pouco para dentro do meio-fio)
  p.line([[16, -6], [16, H + 6]], 40).paint(null, 7, '#b0b0b0');
  p.line([[W - 16, -6], [W - 16, H + 6]], 40).paint(null, 7, '#b0b0b0');
  // faixas tracejadas que separam as 3 pistas: 3 m de traço a cada 8 m
  const dash = 3 / tileLen * H, period = H / 3;
  for (const x of [W / 3, 2 * W / 3]) {
    for (let k = 0; k < 3; k++) {
      const y = period * k + (period - dash) / 2;
      p.rect(x - 5, y, 10, dash).paint('#c4c4c4', 2.2, '#0e0e0e');
      // tinta gasta
      for (let q = 0; q < 6; q++) { c.fillStyle = '#3a3a3a'; c.fillRect(x - 4 + r() * 6, y + r() * dash, 2 + r() * 3, 2 + r() * 4); }
    }
  }
  // brilhos de água (reflexos de céu nas poças rasas)
  for (let k = 0; k < 16; k++) {
    const x = 30 + r() * (W - 60), y = 60 + r() * (H - 120);
    const rx = 8 + r() * 22, ry = 20 + r() * 60;
    p.ellipse(x, y, rx, ry).paint('rgba(150,150,150,0.16)', 0);
    p.ellipse(x - rx * 0.2, y - ry * 0.2, rx * 0.35, ry * 0.5).paint('rgba(230,230,230,0.18)', 0);
  }
}

// Meio-fio: 2 m branco + 2 m preto (ladrilho de 4 m ao longo de v)
function drawCurb(c, p, W, H) {
  c.fillStyle = '#141414'; c.fillRect(0, 0, W, H);
  p.poly([[-10, 3], [W + 10, 3], [W + 10, H / 2], [-10, H / 2]], 16).paint('#e0e0e0', 4, '#000');
  const r = Util.rng(77);
  for (let k = 0; k < 60; k++) { c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(r() * W, r() * H, 2 + r() * 4, 2 + r() * 4); }
}

// Calçada: lajotas de 1,25 m (2×2 por ladrilho de 2,5 m)
function drawSlabs(c, p, W, H) {
  const r = Util.rng(909);
  c.fillStyle = '#121212'; c.fillRect(0, 0, W, H);
  const n = 2, s = W / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const g = 70 + Math.floor(r() * 35);
    p.rect(i * s + 4, j * s + 4, s - 8, s - 8).paint(`rgb(${g},${g},${g})`, 3, '#151515');
    if (r() < 0.5) {   // lajota rachada
      const x0 = i * s + 10 + r() * (s - 20), y0 = j * s + 8;
      p.line([[x0, y0], [x0 + (r() - 0.5) * 40, y0 + s * 0.4], [x0 + (r() - 0.5) * 50, y0 + s - 16]], 14).paint(null, 1.6, '#1a1a1a');
    }
    if (r() < 0.4) p.ellipse(i * s + s / 2, j * s + s / 2, 18 + r() * 20, 10 + r() * 10)
      .paint('rgba(190,190,190,0.15)', 0);   // poça rasa brilhando
  }
}

// Pedra: fiadas de blocos irregulares (ladrilho de 4 m, sem emenda)
function drawStone(c, p, W, H) {
  const r = Util.rng(31337);
  c.fillStyle = '#161616'; c.fillRect(0, 0, W, H);
  let y = 0;
  const rows = [];
  while (y < H) { const h = 48 + r() * 34; rows.push([y, Math.min(h, H - y)]); y += h; }
  if (rows.length > 1 && rows[rows.length - 1][1] < 30) { const last = rows.pop(); rows[rows.length - 1][1] += last[1]; }
  for (const [y0, h] of rows) {
    let x = -r() * 80;
    while (x < W) {
      const w = 60 + r() * 90, g = 78 + Math.floor(r() * 52);
      for (const ox of [0, -W]) {   // repete além da borda para emendar
        if (x + ox + w < 0) continue;
        const X = x + ox;
        p.poly([[X + 4, y0 + 4 + r() * 3], [X + w - 4, y0 + 3 + r() * 3],
                [X + w - 3 - r() * 4, y0 + h - 4], [X + 3 + r() * 4, y0 + h - 3]], 20)
          .paint(`rgb(${g},${g},${g})`, 3.5, '#0a0a0a');
      }
      // musgo/escorrido de chuva
      if (r() < 0.35) { c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x + w * 0.3, y0 + h * 0.5, 4 + r() * 6, h * 0.5); }
      x += w;
    }
  }
}

// Concreto do viaduto: tábuas da fôrma, manchas de chuva
function drawConcrete(c, p, W, H) {
  const r = Util.rng(5150);
  c.fillStyle = '#585858'; c.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 32) p.line([[x, -4], [x, H + 4]], 30).paint(null, 1.6, '#3a3a3a');
  for (let k = 0; k < 18; k++) {
    const x = r() * W, w = 4 + r() * 14, h = 40 + r() * 160;
    c.fillStyle = 'rgba(20,20,20,0.28)'; c.fillRect(x, 0, w, h);
  }
  p.line([[0, 10], [W, 10]], 40).paint(null, 3, '#202020');
}

// Paralelepípedos do chão (um quadro só: o chão é enorme, o boil viraria ruído)
function drawCobbles(c, p, W, H) {
  const r = Util.rng(2024);
  c.fillStyle = '#0d0d0d'; c.fillRect(0, 0, W, H);
  const n = 8, s = W / n;
  for (let j = 0; j < n; j++) for (let i = -1; i <= n; i++) {
    const x = i * s + (j % 2) * s / 2 + s / 2, y = j * s + s / 2;
    const g = 34 + Math.floor(r() * 24);
    p.ellipse(x, y, s * 0.42, s * 0.38).paint(`rgb(${g},${g},${g})`, 2, '#060606');
  }
}

// Faixa de largada quadriculada (8 × 2 casas na textura, repetida 2× na largura)
function drawChecker(c, p, W, H) {
  c.fillStyle = '#101010'; c.fillRect(0, 0, W, H);
  const cols = 8, rows = 2, cw = W / cols, ch = H / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    if ((i + j) % 2) continue;
    p.rect(i * cw + 2, j * ch + 2, cw - 4, ch - 4).paint('#e8e8e8', 2.5, '#000');
  }
}

// -------------------------------------------------------------
export function build(World) {
  const path = World.path;
  const L = path.L;
  const n = Math.round(L / STEP);
  const ds = L / n;
  const wrapDist = (a, b) => { const d = Math.abs(a - b) % L; return Math.min(d, L - d); };

  // ---- Amostras (n+1: a última repete a primeira para fechar a volta) ----
  const S = [];
  const tmp = {};
  for (let i = 0; i <= n; i++) {
    const s = (i % n) * ds;
    path.sample(s, tmp);
    const rh = new THREE.Vector3(tmp.right.x, 0, tmp.right.z).normalize();   // direita horizontal
    S.push({ s: i * ds, pos: tmp.pos.clone(), right: tmp.right.clone(), up: tmp.up.clone(),
             fwd: tmp.fwd.clone(), rh, half: tmp.width / 2 });
  }
  const P = (i, d, h) => {   // ponto de pista (s_i, d, h) → [x,y,z]
    const a = S[i];
    return [a.pos.x + a.right.x * d + a.up.x * h, a.pos.y + a.right.y * d + a.up.y * h, a.pos.z + a.right.z * d + a.up.z * h];
  };
  // Comprimento do ladrilho ajustado para emendar exatamente na volta
  const tile = (len) => L / Math.max(1, Math.round(L / len));

  // ---- Trechos especiais ----
  const sb = path.controlS[9], se = path.controlS[12];     // viaduto (ponte)
  const ib = Math.round(sb / ds), ie = Math.round(se / ds);   // índices das amostras

  // Distância horizontal de (x,z) ao trecho da pista mais próximo, ignorando
  // as amostras a menos de `skipS` metros de `sRef`. Retorna a folga em relação
  // à borda externa da calçada (negativo = em cima daquele trecho) e a altura dele.
  const coarse = [];
  for (let i = 0; i < n; i += 2) coarse.push(i);
  function clearance(x, z, sRef, skipS = 70) {
    let best = Infinity, by = 0;
    for (const i of coarse) {
      const a = S[i];
      if (wrapDist(a.s, sRef) < skipS) continue;
      const dx = a.pos.x - x, dz = a.pos.z - z;
      const d = Math.sqrt(dx * dx + dz * dz) - (a.half + SIDEWALK);
      if (d < best) { best = d; by = a.pos.y; }
    }
    return { gap: best, y: by };
  }

  // =============================================================
  // 1) ASFALTO (com o brilho em tiras da ideia #48)
  // =============================================================
  const aTile = tile(24);
  const asphaltMaps = boilTextures(512, 1024, (c, p) => drawAsphalt(c, p, 512, 1024, aTile),
    { amp: 1.6, seed: 101, repeat: [1, 1] });
  for (const t of asphaltMaps) { t.wrapS = THREE.ClampToEdgeWrapping; t.anisotropy = 8; }
  const asphaltMat = boilToonMaterial(asphaltMaps, 255);
  installWetSheen(World, asphaltMat);

  const ga = new GeoBuilder();
  for (let i = 0; i <= n; i++) {
    const h = S[i].half, v = S[i].s / aTile;
    const l = P(i, -h, 0), r = P(i, h, 0);
    ga.vert(l[0], l[1], l[2], 0, v);
    ga.vert(r[0], r[1], r[2], 1, v);
    if (i > 0) { const b = (i - 1) * 2; ga.quad(b, b + 1, b + 2, b + 3); }
  }
  const asphalt = new THREE.Mesh(ga.build(), asphaltMat);
  asphalt.name = 'pista-asfalto';
  World.scene.add(asphalt);

  // =============================================================
  // 2) MEIO-FIO listrado (topo + face lateral voltada para o asfalto)
  // =============================================================
  const cTile = tile(4);
  const curbMaps = boilTextures(64, 256, (c, p) => drawCurb(c, p, 64, 256), { amp: 1.4, seed: 202, repeat: [1, 1] });
  const gc = new GeoBuilder();
  for (const side of [-1, 1]) {
    const base = gc.count;
    for (let i = 0; i <= n; i++) {
      const h = S[i].half, v = S[i].s / cTile;
      // 4 vértices: pé da face, topo interno, topo externo (+ topo interno duplicado p/ quina viva)
      const a = P(i, side * h, 0), b = P(i, side * h, CURB_H), c2 = P(i, side * (h + CURB_W), CURB_H);
      gc.vert(a[0], a[1], a[2], 0, v);
      gc.vert(b[0], b[1], b[2], 0.25, v);
      gc.vert(b[0], b[1], b[2], 0.25, v);
      gc.vert(c2[0], c2[1], c2[2], 1, v);
      if (i > 0) {
        const o = base + (i - 1) * 4, q = o + 4;
        if (side > 0) {   // lado direito: face olha para a esquerda (-right)
          gc.quad(o, o + 1, q, q + 1);
          gc.quad(o + 2, o + 3, q + 2, q + 3);
        } else {          // lado esquerdo: face olha para a direita
          gc.quad(o + 1, o, q + 1, q);
          gc.quad(o + 3, o + 2, q + 3, q + 2);
        }
      }
    }
  }
  const curb = new THREE.Mesh(gc.build(), boilToonMaterial(curbMaps, 255));
  curb.name = 'pista-meiofio';
  World.scene.add(curb);

  // =============================================================
  // 3) CALÇADAS de lajotas
  // =============================================================
  const sTile = tile(2.5);
  const slabMaps = boilTextures(256, 256, (c, p) => drawSlabs(c, p, 256, 256), { amp: 1.4, seed: 303, repeat: [1, 1] });
  const gs = new GeoBuilder();
  for (const side of [-1, 1]) {
    const base = gs.count;
    for (let i = 0; i <= n; i++) {
      const h = S[i].half, v = S[i].s / sTile;
      const a = P(i, side * (h + CURB_W), CURB_H), b = P(i, side * (h + SIDEWALK), CURB_H);
      gs.vert(a[0], a[1], a[2], 0, v);
      gs.vert(b[0], b[1], b[2], (SIDEWALK - CURB_W) / 2.5, v);
      if (i > 0) {
        const o = base + (i - 1) * 2;
        if (side > 0) gs.quad(o, o + 1, o + 2, o + 3); else gs.quad(o + 1, o, o + 3, o + 2);
      }
    }
  }
  const walk = new THREE.Mesh(gs.build(), boilToonMaterial(slabMaps, 255));
  walk.name = 'pista-calcadas';
  World.scene.add(walk);

  // =============================================================
  // 4) MUROS DE ARRIMO de pedra (borda da calçada → chão) e cabeceiras
  //    do viaduto. Fora da ponte; cortados onde invadiriam outro trecho.
  // =============================================================
  const wTile = tile(6);
  const stoneMaps = boilTextures(512, 512, (c, p) => drawStone(c, p, 512, 512), { amp: 1.8, seed: 404, repeat: [1, 1] });
  const stoneMat = boilToonMaterial(stoneMaps, 255, { side: THREE.DoubleSide });
  const gw = new GeoBuilder();
  let wallSkipped = 0;
  for (const side of [-1, 1]) {
    const base = gw.count;
    const ok = [];
    for (let i = 0; i <= n; i++) {
      const a = S[i], d = side * (a.half + SIDEWALK);
      const top = P(i, d, CURB_H);
      const hgt = top[1] - GROUND_Y;
      const batter = Math.max(0, hgt - 1) * 0.08;   // muro levemente inclinado (talude)
      const bx = top[0] + a.rh.x * side * batter, bz = top[2] + a.rh.z * side * batter;
      const v0 = a.s / wTile;
      gw.vert(top[0], top[1], top[2], v0, top[1] / 6);
      gw.vert(bx, GROUND_Y, bz, v0, GROUND_Y / 6);
      // válido se não está na ponte e não invade outro trecho mais baixo
      let valid = !(i > ib && i < ie);   // na ponte não há muro (as amostras ib/ie fecham o aterro)
      if (valid && hgt > 1.2) {
        const c = clearance(bx, bz, a.s % L);
        if (c.gap < 1.0 && c.y < top[1] - 1) { valid = false; wallSkipped++; }
      }
      ok.push(valid);
    }
    for (let i = 1; i <= n; i++) {
      if (!ok[i] || !ok[i - 1]) continue;
      const o = base + (i - 1) * 2;
      if (side > 0) gw.quad(o, o + 1, o + 2, o + 3); else gw.quad(o + 1, o, o + 3, o + 2);
    }
  }
  // Cabeceiras (encontros) do viaduto: fecham o aterro sob o início/fim da laje
  for (const i of [ib, ie]) {
    const a = S[i], w = a.half + SIDEWALK;
    const l = P(i, -w, -SLAB), r = P(i, w, -SLAB);
    const u = 2 * w / 6;
    const k0 = gw.vert(l[0], l[1], l[2], 0, l[1] / 6);
    const k1 = gw.vert(r[0], r[1], r[2], u, r[1] / 6);
    const k2 = gw.vert(l[0], GROUND_Y, l[2], 0, GROUND_Y / 6);
    const k3 = gw.vert(r[0], GROUND_Y, r[2], u, GROUND_Y / 6);
    gw.idx.push(k0, k2, k1, k1, k2, k3);
  }
  const walls = new THREE.Mesh(gw.build(), stoneMat);
  walls.name = 'pista-muros';
  World.scene.add(walls);

  // =============================================================
  // 5) VIADUTO: laje (faces laterais + fundo) e pilares instanciados
  // =============================================================
  const concMaps = boilTextures(256, 256, (c, p) => drawConcrete(c, p, 256, 256), { amp: 1.4, seed: 505, repeat: [1, 1] });
  const concMat = boilToonMaterial(concMaps, 255, { side: THREE.DoubleSide });
  const gd = new GeoBuilder();
  {
    const base = gd.count;
    for (let i = ib; i <= ie; i++) {
      const a = S[i], w = a.half + SIDEWALK, v = a.s / 4;
      const lt = P(i, -w, CURB_H), lb = P(i, -w, -SLAB), rb = P(i, w, -SLAB), rt = P(i, w, CURB_H);
      // 6 vértices: lateral esq (topo, baixo), fundo (esq, dir), lateral dir (baixo, topo)
      gd.vert(lt[0], lt[1], lt[2], v, 1);
      gd.vert(lb[0], lb[1], lb[2], v, 0.75);
      gd.vert(lb[0], lb[1], lb[2], 0, v);
      gd.vert(rb[0], rb[1], rb[2], 2 * w / 4, v);
      gd.vert(rb[0], rb[1], rb[2], v, 0.75);
      gd.vert(rt[0], rt[1], rt[2], v, 1);
      if (i > ib) {
        const o = base + (i - 1 - ib) * 6, q = o + 6;
        gd.quad(o + 1, o, q + 1, q);           // lateral esquerda (olha para fora)
        gd.quad(o + 3, o + 2, q + 3, q + 2);   // fundo (olha para baixo)
        gd.quad(o + 5, o + 4, q + 5, q + 4);   // lateral direita
      }
    }
  }
  const deck = new THREE.Mesh(gd.build(), concMat);
  deck.name = 'viaduto-laje';
  World.scene.add(deck);

  // Pilares: pórticos (2 colunas + travessa) a cada ~22 m, todos numa InstancedMesh.
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  {   // UV das faces esticado para a textura não ficar "borrachuda" nas colunas altas
    const uv = boxGeo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 0.4, uv.getY(k) * 2.5);
  }
  const mats = [];
  const m4 = new THREE.Matrix4(), vX = new THREE.Vector3(), vY = new THREE.Vector3(0, 1, 0), vZ = new THREE.Vector3();
  const pushBox = (cx, cy, cz, a, sx, sy, sz) => {
    vX.copy(a.rh).multiplyScalar(sx);
    vZ.set(-a.rh.z, 0, a.rh.x).multiplyScalar(sz);   // frente horizontal
    const m = new THREE.Matrix4().makeBasis(vX, vY.clone().multiplyScalar(sy), vZ);
    m.setPosition(cx, cy, cz);
    mats.push(m);
  };
  let bentsSkipped = 0;
  const span = 22;
  for (let s = sb + 14; s <= se - 10; s += span) {
    const i = Math.round(s / ds), a = S[i];
    const w = a.half + SIDEWALK;
    const colD = w - 2.2;
    const tops = [P(i, -colD, -SLAB), P(i, colD, -SLAB)];
    // confere a folga de cada coluna (e do centro) a todos os outros trechos
    let blocked = false;
    for (const t of [...tops, P(i, 0, -SLAB)]) {
      const c = clearance(t[0], t[2], s, 60);
      if (c.gap < 3.0) blocked = true;
    }
    if (blocked) { bentsSkipped++; continue; }
    for (const t of tops) {
      const h = t[1] - GROUND_Y - 0.9;
      pushBox(t[0], GROUND_Y + h / 2, t[2], a, 1.5, h, 1.5);
    }
    const cy = (tops[0][1] + tops[1][1]) / 2;
    pushBox(a.pos.x, cy - 0.45, a.pos.z, a, 2 * w - 1.0, 0.9, 1.8);   // travessa sob a laje
  }
  const pillars = new THREE.InstancedMesh(boxGeo, concMat, mats.length);
  mats.forEach((m, k) => pillars.setMatrixAt(k, m));
  pillars.instanceMatrix.needsUpdate = true;
  pillars.computeBoundingSphere();
  pillars.name = 'viaduto-pilares';
  World.scene.add(pillars);
  addOutline(pillars, 0.05, 'scale');

  // =============================================================
  // 6) FAIXA DE LARGADA/CHEGADA quadriculada em s = 0
  // =============================================================
  const checkMaps = boilTextures(512, 128, (c, p) => drawChecker(c, p, 512, 128), { amp: 1.4, seed: 606, repeat: [1, 1] });
  const checkMat = boilToonMaterial(checkMaps, 255, { });
  checkMat.polygonOffset = true; checkMat.polygonOffsetFactor = -2; checkMat.polygonOffsetUnits = -2;
  {
    const g = new GeoBuilder();
    const f0 = {}, len = 3;
    const rowsN = 2, steps = [-len / 2, len / 2];
    steps.forEach((s, k) => {
      path.sample(s, f0);
      const h = f0.width / 2 - 0.4;
      const l = f0.pos.clone().addScaledVector(f0.right, -h).addScaledVector(f0.up, 0.02);
      const r = f0.pos.clone().addScaledVector(f0.right, h).addScaledVector(f0.up, 0.02);
      g.vert(l.x, l.y, l.z, 0, k * rowsN / 2);
      g.vert(r.x, r.y, r.z, 2, k * rowsN / 2);
    });
    g.quad(0, 1, 2, 3);
    for (const t of checkMaps) { t.wrapS = THREE.RepeatWrapping; }
    const start = new THREE.Mesh(g.build(), checkMat);
    start.name = 'pista-largada';
    World.scene.add(start);
  }

  // =============================================================
  // 7) TRILHOS DE BONDE na Reta da Avenida (ideia #10)
  // =============================================================
  const railS0 = 14, railS1 = path.controlS[2] - 8;
  {
    const g = new GeoBuilder(true);
    const strips = [];   // [d centro, meia largura, h, cor]
    for (const dc of [-0.72, 0.72]) {
      strips.push([dc, 0.16, 0.006, 0.05]);   // sulco escuro
      strips.push([dc, 0.04, 0.014, 0.85]);   // boleto do trilho, polido pela chuva
    }
    const i0 = Math.round(railS0 / ds), i1 = Math.round(railS1 / ds);
    for (const [dc, hw, hh, col] of strips) {
      const base = g.count;
      for (let i = i0; i <= i1; i++) {
        const l = P(i, dc - hw, hh), r = P(i, dc + hw, hh);
        g.vert(l[0], l[1], l[2], 0, 0, col);
        g.vert(r[0], r[1], r[2], 1, 0, col);
        if (i > i0) { const o = base + (i - 1 - i0) * 2; g.quad(o, o + 1, o + 2, o + 3); }
      }
    }
    const railMat = toonMaterial(255);
    railMat.vertexColors = true;
    railMat.polygonOffset = true; railMat.polygonOffsetFactor = -1; railMat.polygonOffsetUnits = -1;
    const rails = new THREE.Mesh(g.build(), railMat);
    rails.name = 'pista-trilhos';
    World.scene.add(rails);
    World.addZone(railS0, railS1, 'rails');
  }

  // =============================================================
  // 8) CHÃO de paralelepípedos
  // =============================================================
  const GROUND = 1800;
  const cobble = boilTextures(256, 256, (c, p) => drawCobbles(c, p, 256, 256),
    { amp: 1, seed: 707, repeat: [GROUND / 3, GROUND / 3], frames: 1 })[0];
  cobble.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND, GROUND), toonMaterial(255, { map: cobble }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(50, GROUND_Y, -60);
  ground.name = 'chao';
  World.scene.add(ground);

  // =============================================================
  // 9) ZONA 'tunnel': trecho da Reta que passa sob a laje do viaduto
  // =============================================================
  let t0 = Infinity, t1 = -Infinity;
  for (let i = 0; i <= Math.round(path.controlS[2] / ds); i++) {
    const a = S[i];
    for (let j = ib; j <= ie; j++) {
      const b = S[j];
      if (b.pos.y - a.pos.y < 4) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      // projeção na direção da ponte: dentro da largura da laje?
      const lat = Math.abs(dx * b.rh.x + dz * b.rh.z), lon = Math.abs(dx * b.fwd.x + dz * b.fwd.z);
      if (lat <= b.half + SIDEWALK + 0.5 && lon <= ds) { t0 = Math.min(t0, a.s); t1 = Math.max(t1, a.s); }
    }
  }
  if (t0 < t1) World.addZone(t0 - 1, t1 + 1, 'tunnel');

  // Dados úteis para outros módulos (clima, porto, câmera)
  World.track = {
    groundY: GROUND_Y, curbH: CURB_H, slab: SLAB,
    bridge: { s0: sb, s1: se },
    tunnel: t0 < t1 ? { s0: t0 - 1, s1: t1 + 1 } : null,
    rails: { s0: railS0, s1: railS1, d: [-0.72, 0.72] },
    meshes: { asphalt, curb, walk, walls, deck, pillars, ground },
    stats: { pillars: mats.length, bentsSkipped, wallSkipped },
  };
}

// -------------------------------------------------------------
// Ideia #48 — "Rua molhada com brilho especular em tiras".
// As MAX_LIGHTS luzes (World.lights) mais próximas da câmera deixam
// reflexos alongados no asfalto, da base da luz em direção à câmera,
// partidos em tiras horizontais e quantizados em 3 degraus (cartoon).
// World.trackSheen.intensity (0..1) controla tudo (o clima pode mexer).
// -------------------------------------------------------------
function installWetSheen(World, mat) {
  const lights = [];
  for (let k = 0; k < MAX_LIGHTS; k++) lights.push(new THREE.Vector4(0, 0, 0, 0));
  const uniforms = {
    uLights: { value: lights },
    uCam: { value: new THREE.Vector3() },
    uSheen: { value: 0.55 },
  };
  World.trackSheen = { intensity: 0.55, uniforms };

  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `uniform vec4 uLights[${MAX_LIGHTS}];\nuniform vec3 uCam;\nuniform float uSheen;\nvarying vec3 vWPos;\n`
      + sh.fragmentShader.replace('#include <opaque_fragment>', `
  {
    float sheen = 0.0;
    vec2 pc = vWPos.xz - uCam.xz;
    for (int k = 0; k < ${MAX_LIGHTS}; k++) {
      vec4 Lt = uLights[k];
      if (Lt.w <= 0.0) continue;
      vec2 v = Lt.xz - uCam.xz;
      float len = length(v);
      if (len < 2.0) continue;
      vec2 dir = v / len;
      float along = dot(pc, dir);
      float lat = abs(dot(pc, vec2(-dir.y, dir.x)));
      float w = 0.3 + along * 0.012;                       // mais larga ao longe
      float a = (1.0 - smoothstep(w * 0.45, w, lat))
              * smoothstep(len * 0.2, len * 0.55, along)
              * (1.0 - smoothstep(len - 0.5, len + 1.5, along));
      float stripe = step(0.42, fract(along * 0.45 + float(k) * 0.37)); // tiras
      sheen += a * stripe * Lt.w / (1.0 + len * 0.025);
    }
    sheen = floor(min(sheen, 1.0) * 3.0 + 0.35) / 3.0;   // 3 degraus de cartoon
    outgoingLight += vec3(sheen * uSheen);
  }
  #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'pista-asfalto-sheen';

  // A cada quadro: escolhe as luzes mais próximas da câmera (sem alocar)
  const bestD = new Float32Array(MAX_LIGHTS), bestI = new Int32Array(MAX_LIGHTS);
  World.addFrameUpdater((dt, W) => {
    const cam = W.camera.position;
    uniforms.uCam.value.copy(cam);
    uniforms.uSheen.value = W.trackSheen.intensity;
    bestD.fill(1e9); bestI.fill(-1);
    const Ls = W.lights;
    for (let k = 0; k < Ls.length; k++) {
      const p = Ls[k].pos;
      if (!p) continue;
      const dx = p.x - cam.x, dz = p.z - cam.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 140 * 140 || d2 >= bestD[MAX_LIGHTS - 1]) continue;
      let j = MAX_LIGHTS - 1;
      while (j > 0 && bestD[j - 1] > d2) { bestD[j] = bestD[j - 1]; bestI[j] = bestI[j - 1]; j--; }
      bestD[j] = d2; bestI[j] = k;
    }
    for (let j = 0; j < MAX_LIGHTS; j++) {
      const k = bestI[j];
      if (k < 0) { lights[j].w = 0; continue; }
      const L = Ls[k];
      lights[j].set(L.pos.x, L.pos.y, L.pos.z, L.strength == null ? 1 : L.strength);
    }
  });
}
