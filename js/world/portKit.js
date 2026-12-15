// =============================================================
// portKit.js — Ferramentas do módulo PORTO (viaduto, trem, docas,
// farol). Tudo aqui é reaproveitado pelos outros arquivos port*.js:
//   • GeoBuilder: junta muitas peças numa só geometria com cores
//     por vértice (1 draw call para dezenas de objetos)
//   • IronBatch: vigas/caixas instanciadas (InstancedMesh + cor)
//   • SpriteBatch: cartões 2D sempre virados para a câmera, com
//     atlas de quadros, transparência por instância e line boil
//   • Clearance: confere se algo invade a pista/calçada
//   • Texturas desenhadas com Pen (3 quadros de tremor)
// =============================================================
import * as THREE from 'three';
import { grayColor, toonMaterial, boilTextures, registerBoil, addOutline } from '../core/toon.js';
import { SIDEWALK } from './trackPath.js';

// ---------------------------------------------------------------
// Temporários reaproveitados (nada de alocar em laço quente)
// ---------------------------------------------------------------
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _s = new THREE.Vector3();
const _m3 = new THREE.Matrix3();
const _grayCache = new Map();
function gray(v) {
  let c = _grayCache.get(v);
  if (!c) { c = grayColor(v); _grayCache.set(v, c); }
  return c;
}

// Matriz de uma caixa unitária esticada de `a` até `b`
// (seção w × h; `up` orienta a altura da seção).
export function beamMatrix(a, b, w, h, up, out = new THREE.Matrix4()) {
  _Z.subVectors(b, a);
  const len = _Z.length() || 1e-3;
  _Z.divideScalar(len);
  _Y.copy(up || THREE.Object3D.DEFAULT_UP);
  if (Math.abs(_Y.dot(_Z)) > 0.98) _Y.set(1, 0, 0);
  if (Math.abs(_Y.dot(_Z)) > 0.98) _Y.set(0, 0, 1);
  _X.crossVectors(_Y, _Z).normalize();
  _Y.crossVectors(_Z, _X);
  out.makeBasis(_X, _Y, _Z);
  out.scale(_s.set(w, h, len));
  out.setPosition(_v.addVectors(a, b).multiplyScalar(0.5));
  return out;
}

// Matriz de caixa com centro, tamanho e giro em torno de Y
export function boxMatrix(cx, cy, cz, sx, sy, sz, rotY = 0, out = new THREE.Matrix4()) {
  out.makeRotationY(rotY);
  out.scale(_s.set(sx, sy, sz));
  out.setPosition(cx, cy, cz);
  return out;
}

// Geometrias unitárias compartilhadas
export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

// ---------------------------------------------------------------
// GeoBuilder — acumula peças com cor por vértice numa geometria só
// ---------------------------------------------------------------
export class GeoBuilder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; }

  /** Acrescenta uma geometria transformada por `matrix`, pintada de `g` (0..255) */
  add(geo, matrix, g = 128) {
    const src = geo.index ? geo.toNonIndexed() : geo;
    const P = src.attributes.position, N = src.attributes.normal, U = src.attributes.uv;
    _m3.getNormalMatrix(matrix);
    const c = gray(g);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(matrix);
      this.pos.push(_v.x, _v.y, _v.z);
      if (N) _n.fromBufferAttribute(N, i).applyMatrix3(_m3).normalize(); else _n.set(0, 1, 0);
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(c.r, c.g, c.b);
      if (U) this.uv.push(U.getX(i), U.getY(i)); else this.uv.push(0, 0);
    }
    if (src !== geo) src.dispose();
    return this;
  }

  box(cx, cy, cz, sx, sy, sz, g, rotY = 0) {
    return this.add(UNIT_BOX, boxMatrix(cx, cy, cz, sx, sy, sz, rotY, _tmpM), g);
  }
  beam(a, b, w, h, g, up) { return this.add(UNIT_BOX, beamMatrix(a, b, w, h, up, _tmpM), g); }

  /** Quadrilátero (a,b,c,d em sentido anti-horário visto da frente) */
  quad(a, b, c, d, g) {
    const col = gray(g);
    _X.subVectors(b, a); _Y.subVectors(d, a); _n.crossVectors(_X, _Y).normalize();
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(p.x, p.y, p.z); this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(col.r, col.g, col.b); this.uv.push(0, 0);
    }
    return this;
  }

  get count() { return this.pos.length / 3; }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.computeBoundingSphere();
    return geo;
  }
}
const _tmpM = new THREE.Matrix4();

// Material toon que usa as cores por vértice (cor base branca)
export function vertexToonMaterial(opts = {}) {
  const m = toonMaterial(255, opts);
  m.vertexColors = true;
  return m;
}

// Malha estática feita de um GeoBuilder, com contorno
export function builderMesh(World, builder, outline = 0.08, mode = 'normal') {
  const mesh = new THREE.Mesh(builder.build(), vertexToonMaterial());
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  if (outline) addOutline(mesh, outline, mode);
  World.scene.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------
// IronBatch — vigas e caixas instanciadas (1 draw call + contorno)
// ---------------------------------------------------------------
export class IronBatch {
  constructor() { this.mats = []; this.grays = []; }
  beam(a, b, w, h, g = 70, up = null) {
    this.mats.push(beamMatrix(a, b, w, h, up, new THREE.Matrix4())); this.grays.push(g);
  }
  box(cx, cy, cz, sx, sy, sz, g = 70, rotY = 0) {
    this.mats.push(boxMatrix(cx, cy, cz, sx, sy, sz, rotY, new THREE.Matrix4())); this.grays.push(g);
  }
  matrix(m, g = 70) { this.mats.push(m.clone()); this.grays.push(g); }
  build(World, { geometry = UNIT_BOX, material = null, outline = 0.1, map = null } = {}) {
    const mat = material || toonMaterial(255, { map });
    const mesh = new THREE.InstancedMesh(geometry, mat, Math.max(1, this.mats.length));
    for (let i = 0; i < this.mats.length; i++) {
      mesh.setMatrixAt(i, this.mats[i]);
      mesh.setColorAt(i, gray(this.grays[i]));
    }
    mesh.count = this.mats.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    if (outline) addOutline(mesh, outline, 'scale');
    World.scene.add(mesh);
    return mesh;
  }
}

// ---------------------------------------------------------------
// SpriteBatch — cartões 2D instanciados virados para a câmera.
// Cada instância escolhe uma célula do atlas (aCell) e tem sua
// própria transparência (aAlpha). Um draw call para todos.
//   mode 'sphere'   = encara a câmera (fumaça, brilhos)
//   mode 'cylinder' = só gira em torno do eixo vertical (névoa)
// ---------------------------------------------------------------
export class SpriteBatch {
  constructor(World, maps, { max = 64, cols = 4, additive = false, mode = 'sphere', renderOrder = 0, depthTest = true, fog = true } = {}) {
    this.max = max; this.cols = cols; this.mode = mode;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.aCell = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    this.aAlpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    this.aCell.setUsage(THREE.DynamicDrawUsage); this.aAlpha.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCell', this.aCell);
    geo.setAttribute('aAlpha', this.aAlpha);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, depthWrite: false, depthTest, fog,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      alphaTest: additive ? 0 : 0.02,
    });
    registerBoil(mat, maps);
    const inv = (1 / cols).toFixed(6);
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aCell;\nattribute float aAlpha;\nvarying float vAlpha;\n' +
        sh.vertexShader.replace('#include <uv_vertex>',
          `#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = vec2((vMapUv.x + aCell) * ${inv}, vMapUv.y);\n#endif\nvAlpha = aAlpha;`);
      sh.fragmentShader = 'varying float vAlpha;\n' + sh.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.a *= vAlpha;');
    };
    mat.customProgramCacheKey = () => 'portSprite' + cols;
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = renderOrder;
    World.scene.add(this.mesh);
    this.n = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._qz = new THREE.Quaternion();
    this._sc = new THREE.Vector3(); this._axisZ = new THREE.Vector3(0, 0, 1); this._axisY = new THREE.Vector3(0, 1, 0);
  }

  begin(camera) { this.n = 0; this.cam = camera; }

  /** Põe um cartão em `pos` com tamanho (sx, sy), célula, alfa e giro no plano da tela */
  push(pos, sx, sy, cell = 0, alpha = 1, rot = 0) {
    if (this.n >= this.max || alpha <= 0.003) return;
    const cam = this.cam;
    if (this.mode === 'cylinder') {
      this._q.setFromAxisAngle(this._axisY, Math.atan2(cam.position.x - pos.x, cam.position.z - pos.z));
    } else {
      this._q.copy(cam.quaternion);
      if (rot) this._q.multiply(this._qz.setFromAxisAngle(this._axisZ, rot));
    }
    this._m.compose(pos, this._q, this._sc.set(sx, sy, 1));
    this.mesh.setMatrixAt(this.n, this._m);
    this.aCell.array[this.n] = cell;
    this.aAlpha.array[this.n] = alpha;
    this.n++;
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.aCell.needsUpdate = true;
    this.aAlpha.needsUpdate = true;
  }
}

// ---------------------------------------------------------------
// Clearance — distância (m) de um ponto (x, z do Three) até a borda
// externa da calçada mais próxima, em qualquer trecho da pista.
// Negativo = invade pista/calçada. Ignora trechos cuja altura
// difere mais de `dy` (ex.: algo no alto passando sobre a avenida).
// ---------------------------------------------------------------
export class Clearance {
  constructor(path, step = 3) {
    this.path = path;
    const n = Math.ceil(path.L / step);
    this.n = n;
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n); this.h = new Float32Array(n);
    const f = {};
    for (let i = 0; i < n; i++) {
      path.sample(i * step, f);
      this.x[i] = f.pos.x; this.y[i] = f.pos.y; this.z[i] = f.pos.z;
      this.h[i] = f.width / 2 + SIDEWALK;
    }
  }
  at(x, z, y = null, dy = 1e9) {
    let best = 1e9;
    for (let i = 0; i < this.n; i++) {
      if (y !== null && Math.abs(this.y[i] - y) > dy) continue;
      const d = Math.hypot(this.x[i] - x, this.z[i] - z) - this.h[i];
      if (d < best) best = d;
    }
    return best;
  }
}

// Quadro horizontal da pista em s: posição, frente e direita no plano
export function flatFrame(path, s, out = {}) {
  path.sample(s, out);
  out.fwdH = (out.fwdH || new THREE.Vector3()).set(out.fwd.x, 0, out.fwd.z).normalize();
  out.rightH = (out.rightH || new THREE.Vector3()).set(-out.fwdH.z, 0, out.fwdH.x);
  return out;
}

// ---------------------------------------------------------------
// Texturas desenhadas (3 quadros de line boil cada)
// ---------------------------------------------------------------

// Nuvem de cartum: círculos com contorno único (traço grosso por
// baixo, recheio por cima) — fica com silhueta só por fora.
function cloud(p, circles, fill = '#d6d6d6', lw = 9) {
  for (const [x, y, r] of circles) p.circle(x, y, r).paint(null, lw, '#000');
  for (const [x, y, r] of circles) p.circle(x, y, r).paint(fill, 0);
  for (const [x, y, r] of circles) if (r > 12) p.ellipse(x - r * 0.3, y - r * 0.35, r * 0.35, r * 0.18, -0.5).paint('#f4f4f4', 0);
}

/** Atlas de fumaça 512×128: [baforada, baforada 2, "?", "!"] */
export function puffAtlas() {
  return boilTextures(512, 128, (c, p) => {
    cloud(p, [[64, 70, 30], [40, 78, 20], [88, 76, 22], [60, 46, 22], [80, 54, 18]]);
    cloud(p, [[192, 66, 26], [168, 82, 18], [214, 84, 20], [196, 42, 18], [176, 56, 16], [216, 60, 14]]);
    // "?" feito de fumaça
    const q = [];
    for (let k = 0; k <= 7; k++) {
      const a = Math.PI * 1.1 + k / 7 * Math.PI * 1.35;
      q.push([320 + Math.cos(a) * 24, 40 + Math.sin(a) * 22, 11 - k * 0.4]);
    }
    q.push([322, 74, 9], [320, 88, 8], [320, 113, 10]);
    cloud(p, q, '#dcdcdc', 8);
    // "!" feito de fumaça
    const e = [];
    for (let k = 0; k < 6; k++) e.push([448, 18 + k * 14, 13 - k * 1.3]);
    e.push([448, 112, 11]);
    cloud(p, e, '#dcdcdc', 8);
  }, { amp: 1.6, seed: 301 });
}

/** Atlas de brilhos 512×128 (aditivo): [halo, estrela, ofuscamento, janelinha] */
export function glowAtlas() {
  return boilTextures(512, 128, (c, p) => {
    const radial = (x, y, r, a) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.25, `rgba(255,255,255,${a * 0.55})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    };
    radial(64, 64, 62, 1);
    // estrela de 4 pontas (lâmpada vista de perto)
    radial(192, 64, 40, 1);
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    for (const [dx, dy] of [[1, 0], [0, 1], [0.7, 0.7], [0.7, -0.7]]) {
      const L = dx && dy ? 34 : 60;
      p.line([[192 - dx * L, 64 - dy * L], [192 + dx * L, 64 + dy * L]]).paint(null, dx && dy ? 2 : 4, 'rgba(255,255,255,0.85)');
    }
    // ofuscamento do farol: halo largo + raios
    radial(320, 64, 63, 1);
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2 + p.j(0.02);
      p.line([[320, 64], [320 + Math.cos(a) * 62, 64 + Math.sin(a) * 62]]).paint(null, 3, 'rgba(255,255,255,0.5)');
    }
    // janelinha / vigia acesa
    radial(448, 64, 40, 0.9);
    p.rrect(434, 50, 28, 28, 8).paint('rgba(255,255,255,1)', 0);
  }, { amp: 1.2, seed: 302 });
}

/** Névoa: faixa de fiapos suaves 256×64 */
export function fogTexture() {
  return boilTextures(256, 64, (c, p) => {
    for (let k = 0; k < 16; k++) {
      const x = 20 + (k * 37) % 216 + p.j(4), y = 30 + p.j(8), rx = 40 + (k * 13) % 30, ry = 10 + (k % 3) * 4;
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, 'rgba(200,200,200,0.33)');
      g.addColorStop(1, 'rgba(200,200,200,0)');
      c.save(); c.translate(x, y); c.scale(rx, ry);
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    // apaga as bordas (sem cantos retos)
    c.globalCompositeOperation = 'destination-in';
    const gx = c.createLinearGradient(0, 0, 256, 0);
    gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(0.2, 'rgba(0,0,0,1)');
    gx.addColorStop(0.8, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gx; c.fillRect(0, 0, 256, 64);
    c.globalCompositeOperation = 'source-over';
  }, { amp: 3, seed: 303 });
}

/** Reflexo na água: tracinhos ondulados, fortes embaixo (v=0) */
export function streakTexture() {
  return boilTextures(64, 256, (c, p) => {
    for (let y = 250; y > 6; y -= 9) {
      const t = 1 - y / 256;                       // 0 embaixo → 1 em cima
      const a = Math.pow(t, 0.9) * 0.95;           // canvas: embaixo = perto da luz (v=0)
      const w = 8 + (1 - t) * 6 + p.j(4);
      p.line([[32 - w + p.j(3), 256 - y], [32 + p.j(2), 256 - y + p.j(1.5)], [32 + w + p.j(3), 256 - y]], 8)
        .paint(null, 4 + (1 - t) * 3, `rgba(255,255,255,${(1 - a).toFixed(3)})`);
    }
  }, { amp: 1.5, seed: 304 });
}

/** Água escura com ondinhas (repete) */
export function waterTexture() {
  return boilTextures(256, 256, (c, p) => {
    c.fillStyle = '#121212'; c.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 14; k++) {
      const y0 = 9 + k * 18 + p.j(2), ph = k * 1.7;
      const pts = [];
      for (let x = 0; x <= 256; x += 16) pts.push([x, y0 + Math.sin(x / 256 * Math.PI * 4 + ph) * 3]);
      p.line(pts, 16).paint(null, k % 3 ? 2 : 3, k % 3 ? '#262626' : '#3a3a3a');
    }
  }, { amp: 1.2, seed: 305, repeat: [1, 1] });
}

/** Caixote de madeira 128×128 */
export function crateTexture() {
  return boilTextures(128, 128, (c, p) => {
    c.fillStyle = '#9a9a9a'; c.fillRect(0, 0, 128, 128);
    for (let k = 1; k < 5; k++) p.line([[8, k * 25], [120, k * 25 + p.j()]]).paint(null, 2, '#555');
    p.line([[14, 14], [114, 114]]).paint(null, 9, '#6a6a6a');
    p.rect(5, 5, 118, 118).paint(null, 10, '#3a3a3a');
    c.font = 'bold 22px Georgia, serif'; c.textAlign = 'center';
    p.text('AKKO', 64, 72, '#222');
  }, { amp: 1.4, seed: 306 });
}

/** Janelas do trem 256×64: [vazia, gato de chapéu, dois passageiros, jornal] */
export function windowAtlas() {
  return boilTextures(256, 64, (c, p) => {
    for (let k = 0; k < 4; k++) {
      const x = k * 64;
      c.fillStyle = '#e8e8e8'; c.fillRect(x, 0, 64, 64);
      if (k === 1) {
        p.ellipse(x + 32, 46, 14, 12).paint('#111', 0);
        p.poly([[x + 20, 40], [x + 22, 24], [x + 29, 36]]).paint('#111', 0);
        p.poly([[x + 44, 40], [x + 42, 24], [x + 35, 36]]).paint('#111', 0);
        p.rect(x + 18, 30, 28, 4).paint('#111', 0);
        p.rect(x + 23, 18, 18, 13).paint('#111', 0);
        p.rect(x + 14, 58, 36, 6).paint('#111', 0);
      } else if (k === 2) {
        p.circle(x + 20, 42, 10).paint('#111', 0); p.rect(x + 8, 52, 24, 12).paint('#111', 0);
        p.circle(x + 44, 38, 11).paint('#111', 0); p.rect(x + 32, 49, 26, 15).paint('#111', 0);
        p.ellipse(x + 44, 26, 15, 4).paint('#111', 0);
      } else if (k === 3) {
        p.circle(x + 34, 30, 9).paint('#111', 0);
        p.poly([[x + 14, 34], [x + 52, 32], [x + 54, 60], [x + 12, 62]]).paint('#cfcfcf', 3, '#111');
        for (let l = 0; l < 3; l++) p.line([[x + 18, 42 + l * 6], [x + 48, 41 + l * 6]]).paint(null, 2, '#555');
      }
      p.rect(x + 3, 3, 58, 58).paint(null, 6, '#111');
    }
  }, { amp: 1.2, seed: 307 });
}

/** Placas 1024×256: linha de cima "VIADUTO DA ESTAÇÃO", de baixo "ESTAÇÃO CENTRAL" */
export function signTexture() {
  return boilTextures(1024, 256, (c, p) => {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const row = (y, txt) => {
      p.rrect(10, y + 10, 1004, 108, 18).paint('#1c1c1c', 8, '#000');
      p.rrect(26, y + 24, 972, 80, 10).paint(null, 4, '#d8d8d8');
      for (const x of [42, 982]) p.circle(x, y + 64, 6).paint('#bbb', 2);
      c.font = 'bold 62px Georgia, serif';
      p.text(txt, 512, y + 66, '#efefef', '#000', 6);
    };
    row(0, 'VIADUTO DA ESTAÇÃO');
    row(128, 'ESTAÇÃO CENTRAL · 1933');
  }, { amp: 1.6, seed: 308 });
}

// Cone de luz (facho): ápice na origem, abre ao longo de +Z até z=1,
// raio 1. Cor por vértice: forte no ápice, some na ponta.
export function beamConeGeometry() {
  const g = new THREE.ConeGeometry(1, 1, 18, 4, true);
  g.translate(0, -0.5, 0);
  g.rotateX(-Math.PI / 2);
  const P = g.attributes.position, col = [];
  for (let i = 0; i < P.count; i++) {
    const t = THREE.MathUtils.clamp(P.getZ(i), 0, 1);
    const v = Math.pow(1 - t, 1.6) * 0.55;
    col.push(v, v, v);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// Quadrilátero de placa com as UVs de uma linha do atlas (0 = viaduto, 1 = estação)
export function addSignQuad(gb, a, b, c, d, row) {
  const n0 = gb.count;
  gb.quad(a, b, c, d, 255);
  const v0 = row === 0 ? 0.5 : 0, v1 = row === 0 ? 1 : 0.5;
  const uvs = [[0, v0], [1, v0], [1, v1], [0, v0], [1, v1], [0, v1]];
  for (let i = 0; i < 6; i++) { gb.uv[(n0 + i) * 2] = uvs[i][0]; gb.uv[(n0 + i) * 2 + 1] = uvs[i][1]; }
}
