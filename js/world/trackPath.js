// =============================================================
// trackPath.js — A linha central da pista como spline 3D fechada.
// É a base de TUDO: física (coordenadas s,d), malha da pista,
// posicionamento do cenário, câmera e minimapa.
//
// Convenção de coordenadas:
//   Na tabela de projeto: x = leste, z = norte, y = altura (metros).
//   No Three.js (destro, y para cima) o "norte" vira -Z.
//   Use sempre toThree(x, zNorte, y) para converter.
//
// Coordenadas de pista:
//   s = distância (m) ao longo da linha central, de 0 a L (volta).
//   d = deslocamento lateral (m); positivo = à DIREITA do sentido da corrida.
//   h = altura acima da superfície (m), na direção "up" já inclinada (banking).
// =============================================================
import * as THREE from 'three';

export const toThree = (x, zNorth, y) => new THREE.Vector3(x, y, -zNorth);

// Pontos de controle da "Avenida da Meia-Noite" (sentido horário visto de cima).
// bank: inclinação em graus (positivo = lado direito mais baixo, para curva à direita).
// width: largura total do asfalto em metros (antes da escala abaixo).
// Pista larga, estilo kart moderno: cabe um pelotão inteiro lado a lado
// (pensando no multiplayer). Todo o cenário lê a largura daqui.
export const WIDTH_SCALE = 1.5;
export const CONTROL_POINTS = [
  { id: 'P0',  x: 0,    z: 0,    y: 0,  width: 14, bank: 0, name: 'Praça do Relógio' },
  { id: 'P1',  x: 0,    z: 120,  y: 0,  width: 14, bank: 0, name: 'Reta da Avenida' },
  { id: 'P2',  x: 0,    z: 250,  y: 0,  width: 14, bank: 0, name: 'Reta da Avenida' },
  { id: 'P3',  x: 60,   z: 330,  y: 0,  width: 14, bank: 3, name: 'Curva do Teatro' },
  { id: 'P4',  x: 160,  z: 350,  y: 2,  width: 14, bank: 0, name: 'Rua dos Cinemas' },
  { id: 'P5',  x: 300,  z: 330,  y: 10, width: 14, bank: 0, name: 'Ladeira do Mirante' },
  { id: 'P6',  x: 400,  z: 280,  y: 18, width: 14, bank: 2, name: 'Topo do Mirante' },
  { id: 'P7',  x: 430,  z: 180,  y: 14, width: 14, bank: 8, name: 'Descida Inclinada' },
  { id: 'P8',  x: 400,  z: 90,   y: 9,  width: 15, bank: 7, name: 'Descida Inclinada' },
  { id: 'P9',  x: 300,  z: 120,  y: 10, width: 13, bank: 2, name: 'Entrada do Viaduto' },
  { id: 'P10', x: 150,  z: 125,  y: 12, width: 12, bank: 0, name: 'Viaduto da Estação' },
  { id: 'P11', x: 0,    z: 125,  y: 12, width: 12, bank: 0, name: 'Viaduto da Estação' },
  { id: 'P12', x: -100, z: 120,  y: 11, width: 12, bank: 0, name: 'Viaduto da Estação' },
  { id: 'P13', x: -180, z: 60,   y: 6,  width: 14, bank: -3, name: 'Descida do Porto' },
  { id: 'P14', x: -200, z: -60,  y: 2,  width: 14, bank: 0, name: 'Docas' },
  { id: 'P15', x: -140, z: -160, y: 0,  width: 14, bank: 0, name: 'Docas' },
  { id: 'P16', x: -40,  z: -190, y: 0,  width: 15, bank: -4, name: 'Grampo do Farol' },
  { id: 'P17', x: 0,    z: -110, y: 0,  width: 14, bank: 0, name: 'Reta Final' },
];

export const SIDEWALK = 5;      // largura de cada calçada (m)
const STEP = 1;                 // resolução da amostragem (m)

export class TrackPath {
  constructor(points = CONTROL_POINTS) {
    this.points = points;
    const v = points.map(p => toThree(p.x, p.z, p.y));
    this.curve = new THREE.CatmullRomCurve3(v, true, 'centripetal');
    this.L = this.curve.getLength();
    this.N = Math.ceil(this.L / STEP);
    this.ds = this.L / this.N;

    const N = this.N;
    // Arrays planos para ser rápido (x,y,z por amostra)
    this.P = new Float32Array(N * 3);   // posição
    this.F = new Float32Array(N * 3);   // frente (tangente)
    this.R = new Float32Array(N * 3);   // direita (já inclinada)
    this.U = new Float32Array(N * 3);   // cima (já inclinado)
    this.W = new Float32Array(N);       // largura do asfalto
    this.B = new Float32Array(N);       // banking (rad)
    this.K = new Float32Array(N);       // curvatura com sinal (1/m), + = curva à direita
    this.G = new Float32Array(N);       // inclinação (subida +, descida -) = seno do ângulo

    const pts = this.curve.getSpacedPoints(N);   // N+1 pontos (o último = o primeiro)
    for (let i = 0; i < N; i++) {
      const p = pts[i];
      this.P[i * 3] = p.x; this.P[i * 3 + 1] = p.y; this.P[i * 3 + 2] = p.z;
    }

    // s de cada ponto de controle (amostra mais próxima)
    this.controlS = v.map(cp => this._nearestIndexGlobal(cp) * this.ds);

    // Interpola largura e banking entre pontos de controle (suave)
    const n = points.length;
    for (let i = 0; i < N; i++) {
      const s = i * this.ds;
      let k = 0;
      for (let j = 0; j < n; j++) {
        const a = this.controlS[j], b = this.controlS[(j + 1) % n];
        const span = (b - a + this.L) % this.L;
        const off = (s - a + this.L) % this.L;
        if (off <= span) { k = j; break; }
      }
      const a = this.controlS[k], b = this.controlS[(k + 1) % n];
      const span = ((b - a + this.L) % this.L) || 1;
      let t = ((s - a + this.L) % this.L) / span;
      t = t * t * (3 - 2 * t); // smoothstep
      const p0 = points[k], p1 = points[(k + 1) % n];
      this.W[i] = (p0.width + (p1.width - p0.width) * t) * WIDTH_SCALE;
      this.B[i] = THREE.MathUtils.degToRad(p0.bank + (p1.bank - p0.bank) * t);
    }

    // Referenciais (frente / direita / cima) e curvatura
    const f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3();
    const up0 = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      f.set(this.P[b * 3] - this.P[a * 3], this.P[b * 3 + 1] - this.P[a * 3 + 1], this.P[b * 3 + 2] - this.P[a * 3 + 2]).normalize();
      this.G[i] = f.y;
      // direita horizontal = frente × cima
      r.crossVectors(f, up0).normalize();
      // aplica banking: lado direito desce
      const bank = this.B[i];
      r.multiplyScalar(Math.cos(bank)).addScaledVector(up0, -Math.sin(bank)).normalize();
      u.crossVectors(r, f).normalize();
      this.F.set([f.x, f.y, f.z], i * 3);
      this.R.set([r.x, r.y, r.z], i * 3);
      this.U.set([u.x, u.y, u.z], i * 3);
    }
    for (let i = 0; i < N; i++) {
      const a = (i - 2 + N) % N, b = (i + 2) % N;
      const fx1 = this.F[a * 3], fz1 = this.F[a * 3 + 2], fx2 = this.F[b * 3], fz2 = this.F[b * 3 + 2];
      const l1 = Math.hypot(fx1, fz1) || 1, l2 = Math.hypot(fx2, fz2) || 1;
      // produto vetorial no plano: + = virou à direita (vista de cima, norte = -Z)
      const cross = (fx1 / l1) * (fz2 / l2) - (fz1 / l1) * (fx2 / l2);
      this.K[i] = cross / (4 * this.ds);
    }
  }

  wrap(s) { s %= this.L; return s < 0 ? s + this.L : s; }

  // Amostra interpolada em s. Escreve em `out` (objeto reaproveitável).
  sample(s, out = {}) {
    s = this.wrap(s);
    const x = s / this.ds;
    const i = Math.floor(x) % this.N, j = (i + 1) % this.N, t = x - Math.floor(x);
    const L3 = (A, o) => {
      const v = o || new THREE.Vector3();
      return v.set(
        A[i * 3] + (A[j * 3] - A[i * 3]) * t,
        A[i * 3 + 1] + (A[j * 3 + 1] - A[i * 3 + 1]) * t,
        A[i * 3 + 2] + (A[j * 3 + 2] - A[i * 3 + 2]) * t);
    };
    out.s = s;
    out.i = i;
    out.pos = L3(this.P, out.pos);
    out.fwd = L3(this.F, out.fwd).normalize();
    out.right = L3(this.R, out.right).normalize();
    out.up = L3(this.U, out.up).normalize();
    out.width = this.W[i] + (this.W[j] - this.W[i]) * t;
    out.bank = this.B[i] + (this.B[j] - this.B[i]) * t;
    out.curvature = this.K[i] + (this.K[j] - this.K[i]) * t;
    out.grade = this.G[i] + (this.G[j] - this.G[i]) * t;
    return out;
  }

  // Ponto do mundo a partir de (s, d, h)
  toWorld(s, d = 0, h = 0, out = new THREE.Vector3()) {
    const f = this.sample(s, this._tmp || (this._tmp = {}));
    return out.copy(f.pos).addScaledVector(f.right, d).addScaledVector(f.up, h);
  }

  _nearestIndexGlobal(p) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.N; i++) {
      const dx = this.P[i * 3] - p.x, dy = this.P[i * 3 + 1] - p.y, dz = this.P[i * 3 + 2] - p.z;
      const d = dx * dx + dy * dy * 4 + dz * dz;   // altura pesa mais (viaduto x reta)
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  // Coordenadas de pista (s, d) de um ponto do mundo. hintS acelera e
  // desambigua o cruzamento do viaduto (procura ±60 m em volta).
  nearest(p, hintS = null) {
    let best = 0, bd = Infinity;
    const scan = (i) => {
      const dx = this.P[i * 3] - p.x, dy = this.P[i * 3 + 1] - p.y, dz = this.P[i * 3 + 2] - p.z;
      const d = dx * dx + dy * dy * 4 + dz * dz;
      if (d < bd) { bd = d; best = i; }
    };
    if (hintS == null) for (let i = 0; i < this.N; i++) scan(i);
    else {
      const c = Math.round(this.wrap(hintS) / this.ds);
      for (let k = -60; k <= 60; k++) scan((c + k + this.N) % this.N);
    }
    const f = this.sample(best * this.ds, {});
    const rel = new THREE.Vector3().subVectors(p, f.pos);
    return { s: best * this.ds + rel.dot(f.fwd), d: rel.dot(f.right) };
  }

  // Nome do trecho em s
  sectionAt(s) {
    s = this.wrap(s);
    let k = 0;
    for (let j = 0; j < this.points.length; j++) if (this.controlS[j] <= s) k = j;
    return this.points[k].name;
  }
}
