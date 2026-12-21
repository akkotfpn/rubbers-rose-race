// =============================================================
// camera.js — Câmera de perseguição e câmera de "passeio".
//
// Perseguição (countdown / race / finish):
//   - A posição NÃO é suavizada no espaço do mundo (isso cortaria
//     caminho por dentro dos prédios nas curvas). Ela é suavizada em
//     coordenadas de pista (atraso em s, deslocamento d, altura h) e
//     só no fim vira um ponto 3D com path.toWorld(). Como a pista é um
//     corredor livre, a câmera nunca atravessa prédios.
//   - Sob o viaduto há um "teto": a altura é limitada pelo vão livre
//     calculado na partida (tabela this.ceil por metro de pista).
//   - Mira um pouco à frente do carro, puxada para dentro da curva.
//   - Roll com o banking da pista e um tiquinho no drift; FOV abre
//     no turbo; tremor nas batidas (race.shake).
//
// Passeio (intro / title / end):
//   Planos de "dolly" lentos pela pista, cortando a cada ~7 s, como
//   um cinejornal. A câmera continua presa ao corredor da pista.
// =============================================================
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;

// Mola criticamente amortecida (sem overshoot), estável para dt variável.
function spring(cur, vel, target, omega, dt) {
  const x = omega * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (vel + omega * change) * dt;
  const nv = (vel - omega * temp) * e;
  const nc = target + (change + temp) * e;
  return [nc, nv];
}

// Planos do passeio: s inicial (fração da volta), velocidade do dolly (m/s),
// lado (d), altura, quanto olha à frente e altura da mira.
const SHOTS = [
  { s: 0.985, v: 7,  d: -4.5, h: 2.2, ahead: 30, lookH: 3.0 },  // rasante na Praça do Relógio
  { s: 0.07,  v: 6,  d: 3.5,  h: 4.0, ahead: 45, lookH: 6.0 },  // avenida, viaduto ao fundo
  { s: 0.215, v: 5,  d: -5,   h: 7.5, ahead: 35, lookH: 2.0 },  // Rua dos Cinemas, de cima
  { s: 0.30,  v: 6,  d: 4.5,  h: 6.0, ahead: 50, lookH: 1.0 },  // Mirante: cidade lá embaixo
  { s: 0.50,  v: 7,  d: -2,   h: 3.0, ahead: 40, lookH: 3.0 },  // viaduto da estação
  { s: 0.70,  v: 6,  d: -5.5, h: 5.0, ahead: 40, lookH: 2.0 },  // docas
  { s: 0.86,  v: 5,  d: 4,    h: 3.5, ahead: 35, lookH: 4.0 },  // grampo do farol
];
const SHOT_TIME = 7.5;

export class CameraRig {
  constructor(camera, path) {
    this.camera = camera;
    this.path = path;
    this.baseFov = 64;            // FOV de cruzeiro (graus, vertical)
    this.boostFov = 13;           // quanto abre no turbo
    // Enquadramento de perseguição (metros)
    this.back = 7.2;              // distância atrás do carro (ao longo da pista)
    this.height = 3.4;            // altura da câmera sobre a pista
    this.lookAhead = 12;          // mira à frente do carro
    this.lookH = 2.6;             // altura da mira (baixa = carro no terço inferior)

    // Estado da mola (coordenadas de pista)
    this.lag = this.back; this.lagV = 0;
    this.cd = 0; this.cdV = 0;
    this.ch = this.height; this.chV = 0;
    this.roll = 0; this.rollV = 0;
    this.fov = this.baseFov; this.fovV = 0;
    this.look = new THREE.Vector3();
    this.lookV = new THREE.Vector3();

    this.pos = new THREE.Vector3();
    this.mode = '';
    this.camYaw = 0; this.camYawV = 0;   // ângulo da câmera em relação à pista
    this.first = true;
    this.cine = { shot: 0, t: 0, s: 0 };
    this._f = {}; this._g = {};
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3();

    this.buildCeiling();
  }

  // Vão livre acima de cada metro da pista (m). Onde outro trecho da
  // pista passa por cima (o viaduto sobre a avenida), guarda a distância
  // até a parte de baixo do deck. Calculado uma vez (~10 ms).
  buildCeiling() {
    const p = this.path, N = p.N, P = p.P;
    this.ceil = new Float32Array(N).fill(99);
    const DECK = 1.8;   // espessura do deck + vigas (margem)
    for (let i = 0; i < N; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      for (let j = 0; j < N; j += 2) {
        const dy = P[j * 3 + 1] - y;
        if (dy < 4) continue;                                  // não está acima
        const dx = P[j * 3] - x, dz = P[j * 3 + 2] - z;
        if (dx * dx + dz * dz > 22 * 22) continue;             // longe na horizontal
        let ds = Math.abs(i - j) * p.ds; ds = Math.min(ds, p.L - ds);
        if (ds < 60) continue;                                 // é a própria ladeira
        this.ceil[i] = Math.min(this.ceil[i], dy - DECK);
      }
    }
    // Espalha o teto um pouco para frente e para trás (entrada/saída do vão)
    const c = Float32Array.from(this.ceil);
    for (let i = 0; i < N; i++) {
      let m = 99;
      for (let k = -6; k <= 6; k++) m = Math.min(m, c[(i + k + N) % N]);
      this.ceil[i] = m;
    }
  }

  ceilingAt(s) {
    const i = Math.round(this.path.wrap(s) / this.path.ds) % this.path.N;
    return this.ceil[i];
  }

  // Altura segura em s: abaixo do teto (sob o viaduto) e acima do chão
  safeH(s, h) {
    const c = this.ceilingAt(s);
    return clamp(h, 0.8, Math.max(0.8, c - 0.6));
  }

  update(car, dt, opts = {}) {
    const race = opts.race;
    const st = race ? race.state : 'race';
    const cine = st === 'intro' || st === 'title' || st === 'end';
    const mode = cine ? 'cine' : 'chase';
    if (mode !== this.mode) { this.mode = mode; this.first = true; }
    if (cine) this.updateCine(dt);
    else this.updateChase(car, dt, race);
    this.first = false;
  }

  // ---------------------------------------------------------
  // Perseguição
  // ---------------------------------------------------------
  updateChase(car, dt, race) {
    const p = this.path;
    const spd = car.speedPct || 0;
    const boost = car.boosting ? 1 : 0;

    // Direção da câmera (estilo Forza): segue o NARIZ com atraso; em
    // derrapagem puxa para a direção do movimento (vê o carro de lado).
    // Em coordenadas de pista: ângulo relativo à rua (pode dar 360°).
    const mv = car.speed > 6 ? car.psi + (car.slip || 0) * 0.6 : car.psi;
    if (this.first) { this.camYaw = mv; this.camYawV = 0; }
    const dy = Math.atan2(Math.sin(mv - this.camYaw), Math.cos(mv - this.camYaw));
    let yT = this.camYaw + dy;
    [this.camYaw, this.camYawV] = spring(this.camYaw, this.camYawV, yT, 6, dt);

    const backT = this.back + spd * 1.6 + boost * 1.4;
    const hT = this.height + spd * 0.25 - boost * 0.25;
    if (this.first) {
      this.lag = backT; this.ch = hT;
      this.lagV = this.chV = this.rollV = this.fovV = 0;
      this.fov = this.baseFov; this.roll = 0;
    }
    [this.lag, this.lagV] = spring(this.lag, this.lagV, backT, 5, dt);
    [this.ch, this.chV] = spring(this.ch, this.chV, hT, 5, dt);
    this.lag = clamp(this.lag, 4, 14);

    // atrás do carro, ao longo do ângulo da câmera (preso ao corredor da pista)
    const cy = Math.cos(this.camYaw), sy = Math.sin(this.camYaw);
    const camS = car.s - this.lag * cy;
    const g = p.sample(camS, this._g);
    const cd = clamp(car.d - this.lag * sy, -(g.width / 2 + 3), g.width / 2 + 3);
    const ch = this.safeH(camS, this.ch);
    p.toWorld(camS, cd, ch, this.pos);

    // mira à frente do carro, na direção da câmera
    const LA = this.lookAhead + spd * 6;
    const lookS = car.s + LA * cy;
    const look = p.toWorld(lookS, car.d + LA * sy * 0.9, this.safeH(lookS, this.lookH), this._w);
    if (this.first) { this.look.copy(look); this.lookV.set(0, 0, 0); }
    for (const k of ['x', 'y', 'z']) [this.look[k], this.lookV[k]] = spring(this.look[k], this.lookV[k], look[k], 10, dt);

    // Roll: banking da pista sob a câmera + um pouco no drift
    const rollT = -g.bank * 0.85 * Math.cos(this.camYaw) + (car.tilt || 0) * 0.15;
    [this.roll, this.rollV] = spring(this.roll, this.rollV, rollT, 4, dt);

    // FOV: abre no turbo, fecha suave
    const fovT = this.baseFov + 11 * Math.min(1.2, spd) ** 2 + boost * this.boostFov;
    [this.fov, this.fovV] = spring(this.fov, this.fovV, fovT, car.boosting ? 6 : 2.5, dt);

    // Tremor nas batidas (ruído de ~12 Hz, amortecido)
    const on = race && dt > 1e-3 && Settings.get('tremor');   // pausado (dt≈0) = sem tremor
    const sh = on ? (race.shake || 0) : 0;
    const tq = performance.now() / 1000;
    // + trepidação leve na calçada e no turbo
    const amp = sh * sh * 2.2 + (on ? (car.offroad ? 0.035 : 0) * Math.min(1, spd * 1.5) + boost * 0.022 : 0);
    const ox = (Math.sin(tq * 71.3) + Math.sin(tq * 43.1)) * amp;
    const oy = (Math.sin(tq * 63.7) + Math.sin(tq * 37.9)) * amp;

    this.apply(this.pos, this.look, this.roll, this.fov, ox, oy);
  }

  // ---------------------------------------------------------
  // Passeio cinematográfico
  // ---------------------------------------------------------
  updateCine(dt) {
    const p = this.path, c = this.cine;
    if (this.first) { c.shot = Math.floor(Math.random() * SHOTS.length); c.t = 0; c.s = SHOTS[c.shot].s * p.L; }
    c.t += dt;
    if (c.t > SHOT_TIME) {                       // corte seco para o próximo plano
      c.shot = (c.shot + 1) % SHOTS.length; c.t = 0; c.s = SHOTS[c.shot].s * p.L;
    }
    const sh = SHOTS[c.shot];
    c.s += sh.v * dt;
    const g = p.sample(c.s, this._g);
    const k = c.t / SHOT_TIME;
    // o dolly sobe/desce devagar e corre de lado durante o plano
    const d = clamp(sh.d * (1 - 0.3 * k), -(g.width / 2 + 3), g.width / 2 + 3);
    const h = this.safeH(c.s, sh.h + Math.sin(k * Math.PI) * 1.2);
    p.toWorld(c.s, d, h, this.pos);
    const ls = c.s + sh.ahead;
    p.toWorld(ls, -d * 0.3, this.safeH(ls, sh.lookH), this.look);
    this.roll = -g.bank * 0.6 + Math.sin(c.t * 0.4) * 0.01;
    this.fov = 58;
    this.apply(this.pos, this.look, this.roll, this.fov, 0, 0);
  }

  // Posiciona a câmera: olha para `look`, aplica roll, FOV e tremor
  apply(pos, look, roll, fov, ox, oy) {
    const cam = this.camera;
    cam.position.copy(pos);
    cam.up.copy(UP);
    cam.lookAt(look);
    if (roll) cam.rotateZ(roll);
    if (ox || oy) { cam.rotateY(ox * 0.02); cam.rotateX(oy * 0.02); cam.translateX(ox * 0.15); cam.translateY(oy * 0.15); }
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  snap() { this.first = true; }
}
