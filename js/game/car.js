// =============================================================
// car.js — Física de carro de verdade (estilo Forza Horizon, arcade-sim).
//
// Modelo de "bicicleta" com pneus, no referencial do CORPO do carro:
//   vx  velocidade para a frente do nariz (m/s, negativa = ré)
//   vy  velocidade para a direita do nariz (m/s)
//   r   giro (yaw rate, rad/s), + = nariz girando para a direita
//   psi ângulo do nariz em relação à pista (rad), LIVRE: dá 360°
// As rodas da frente esterçam (steerAngle); cada eixo tem um pneu com
// curva de aderência (sobe com o ângulo de deriva, passa do pico e cai
// um pouco: é o que dá a sensação de limite). Tração traseira com
// "círculo de atrito": acelerar forte em curva solta a traseira.
// Transferência de peso: frear carrega a frente (vira mais), acelerar
// carrega a traseira. Freio de mão (Espaço) solta a traseira = drift.
//
// Assistências (como o "Padrão" do Forza, todas ajustáveis em HANDLING):
//   • esterço sensível à velocidade: o volante cheio pede só um pouco
//     além do pico de aderência da frente (não "trava" a frente);
//   • contra-esterço assistido: quando a traseira escorrega, as rodas
//     apontam para onde o carro está indo;
//   • estabilidade: amortece o giro que passa do que o volante pede;
//   • ABS: o freio não trava as rodas.
// A posição continua em coordenadas de pista (s, d): o movimento do
// corpo é convertido para (s, d) a cada passo, e a curva da pista gira
// o referencial (psi -= k·ds). Muros, voltas, câmera e IA usam (s, d).
// =============================================================
import * as THREE from 'three';
import { World } from '../core/world.js';
import { SIDEWALK } from '../world/trackPath.js';
import { getTrackInfo, ObstacleIndex, GRIP, GRAV } from './trackInfo.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));

// Índice de obstáculos compartilhado por todos os carros da mesma pista
const obstacleIndexes = new WeakMap();
function obstacleIndexFor(path) {
  let ix = obstacleIndexes.get(path);
  if (!ix) { ix = new ObstacleIndex(path); obstacleIndexes.set(path, ix); }
  return ix;
}

// ---- Números do carro (ajuste fino aqui) ----
export const HANDLING = {
  mass: 1100,          // kg
  inertia: 1700,       // momento de inércia de giro (kg·m²): maior = gira mais "pesado"
  cgFront: 1.25,       // centro de gravidade → eixo dianteiro (m)
  cgRear: 1.35,        // centro de gravidade → eixo traseiro (m)
  cgHeight: 0.42,      // altura do CG (transferência de peso)
  wheelRadius: 0.5,    // raio da roda (m) — giro visual dos raios
  steerLock: 0.62,     // esterço máximo das rodas parado (rad ≈ 35°)
  steerRate: 5,        // velocidade do esterço das rodas (rad/s)
  tireB: 9,            // rigidez do pneu (curva "mágica" simplificada)
  tireC: 1.45,         // forma da curva (acima de 1 = cai depois do pico)
  peakSlip: 0.14,      // deriva do pico de aderência (rad ≈ 8°)
  handbrakeGrip: 0.42, // aderência da traseira com freio de mão
  curveCarry: 0.6,     // a rua "carrega" 60% da curva quando o carro está alinhado (0 = simulação pura)
  rearGrip: 1.25,      // traseira mais aderente: carro estável (sai de frente no limite)
  // assistências (0 = desligada)
  steerAssist: 1.12,   // volante cheio pede 12% além do pico em alta velocidade
  counterSteer: 0.7,   // contra-esterço automático
  stability: 0.6,      // amortece giro excessivo (controle de estabilidade)
  brakeBias: 0.7,      // fração do freio na frente
  traction: 0.55,      // controle de tração (0 = desligado): quanto do atrito que sobra o motor pode usar (÷0,6)
  // muros e batidas
  carHalfLen: 1.9,
  carHalfWid: 1.0,
  wallInset: 1.2,      // o muro fica a SIDEWALK − 1,2 m da borda do asfalto
  wallBounce: 0.55,    // "parede de borracha": devolve 55% da velocidade contra o muro
};

export class Car {
  constructor(path, id = 'gato') {
    this.path = path;
    this.id = id;               // qual piloto/sprite (gato, raposa, buldogue, galinha)
    this.info = getTrackInfo(path);
    this.obstacles = obstacleIndexFor(path);
    this.maxSpeed = 50;         // m/s (180 km/h = CONFIG.VEL_MAX_KMH do velocímetro)
    this.accel = 10;            // m/s² de tração em baixa
    this.brakeForce = 15;       // m/s² de freio (ABS)
    this.reverseMax = 11;       // m/s de ré
    this.driver = null;         // null = jogador (Input); função(car, race) → inp para IA
    this.pos = new THREE.Vector3();
    this.heading = new THREE.Vector3();   // direção do nariz (mundo)
    this.up = new THREE.Vector3(0, 1, 0);
    this.frame = {};
    this._apFrame = {};
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this.reset(0, 0);
  }

  reset(s = 0, d = 0) {
    this.s = s;               // s "contínuo": não dá a volta (para contar voltas)
    this.d = d;
    this.psi = 0;             // nariz relativo à pista (rad, livre)
    this.yaw = 0;             // = psi (nome usado pelo sprite/câmera)
    this.vx = 0; this.vy = 0; this.r = 0;
    this.ax = 0;              // aceleração longitudinal (transferência de peso)
    this.steerAngle = 0;      // ângulo real das rodas da frente (rad)
    this.wheelSpin = 0;       // giro acumulado das rodas (rad) — para o desenho
    this.slip = 0;            // ângulo de deriva do corpo (rad)
    this.vd = 0;              // velocidade lateral no referencial da pista
    this.speed = 0;
    this.speedPct = 0;
    this.turbo = 1;
    this.boosting = false;
    this.drifting = false;
    this.driftDir = 0;
    this.driftT = 0;
    this.handbrake = false;
    this.wrongWay = false;
    this.offroad = false;
    this.need = 0;            // aceleração lateral atual (m/s²) — câmera/animação
    this.sliding = 0;         // derrapagem (para fumaça e som)
    this.crashCooldown = 0;
    this.ghostT = 0;
    this.stuckT = 0;
    this.scrapeT = 0;
    this.hit = null;
    this.miniT = 0; this.miniBoost = 0; this.miniLevel = 0;   // (compatibilidade)
    this.lapsDone = Math.floor(s / this.path.L);
    this.squash = 0; this.squashV = 0; this.tilt = 0; this.bounce = 0; this.puffT = 0;
    this.events = [];         // 'crash' 'turboStart' 'lap' 'driftStart' 'scrape'
    this.sync();
  }

  // Recalcula pos/heading a partir de (s, d, psi)
  sync() {
    const f = this.path.sample(this.s, this.frame);
    this.pos.copy(f.pos).addScaledVector(f.right, this.d);
    const c = Math.cos(this.psi), sn = Math.sin(this.psi);
    this.heading.copy(f.fwd).multiplyScalar(c).addScaledVector(f.right, sn).normalize();
    this.up.copy(f.up);
  }

  get lapS() { return this.path.wrap(this.s); }

  // força lateral de um pneu (N) para a deriva alpha e carga N
  tire(alpha, load, mu) {
    const H = HANDLING;
    return -mu * load * Math.sin(H.tireC * Math.atan(H.tireB * alpha));
  }

  /**
   * Um passo de física (60 Hz, com 4 sub-passos internos).
   * inp: { steer -1..1, throttle 0..1, brake 0..1, turbo bool, drift bool (freio de mão) }
   */
  update(dt, inp) {
    this.events.length = 0;
    const H = HANDLING;
    const steerIn = clamp(inp.steer || 0, -1, 1);
    this.steer = steerIn;
    const throttle = clamp(inp.throttle || 0, 0, 1);
    const brake = clamp(inp.brake || 0, 0, 1);
    this.handbrake = !!inp.drift;
    this.braking = brake > 0.1;      // lanternas do sprite
    this.hold = !!inp.hold;          // largada/chegada: parado, sem ré

    // ---- Turbo: gasta o medidor; derrapar recarrega ----
    if (inp.turbo && this.turbo > 0.02 && this.vx > this.maxSpeed * 0.1) {
      if (!this.boosting) { this.events.push('turboStart'); this.squashV -= 4.5; }
      this.boosting = true;
      this.turbo -= 0.45 * dt;
    } else this.boosting = false;
    if (this.turbo <= 0) { this.turbo = 0; this.boosting = false; }
    if (!this.boosting) {
      const charge = this.drifting ? 0.18 + 0.25 * Math.min(1, Math.abs(this.slip) / 0.6) : 0.03;
      this.turbo = Math.min(1, this.turbo + charge * dt);
    }

    const SUB = 4, h = dt / SUB;
    for (let i = 0; i < SUB; i++) this.substep(h, steerIn, throttle, brake);

    // ---- Estado derivado ----
    const v = Math.hypot(this.vx, this.vy);
    this.speed = v;
    this.speedPct = v / this.maxSpeed;
    this.slip = v > 2 ? Math.atan2(this.vy, Math.abs(this.vx)) : 0;
    const wasDrift = this.drifting;
    this.drifting = v > 9 && Math.abs(this.slip) > (wasDrift ? 0.14 : 0.22);
    if (this.drifting) {
      this.driftDir = -Math.sign(this.slip) || 1;   // nariz para dentro
      this.driftT += dt;
      if (!wasDrift) this.events.push('driftStart');
    } else this.driftT = 0;
    this.sliding = this.drifting ? 0 : Math.max(0, Math.abs(this.slip) - 0.06) * v * 1.5;
    this.wrongWay = this.vx > 3 && Math.cos(this.psi) < -0.3;
    this.wheelSpin += this.vx / H.wheelRadius * dt;

    // ---- Colisões ----
    this.crashCooldown -= dt;
    if (this.ghostT > 0) this.ghostT -= dt;
    this.scrapeT -= dt;
    const f = this.path.sample(this.s, this.frame);
    this.collideObstacles();
    this.collideWall(f.width / 2, dt);
    this.speed = Math.hypot(this.vx, this.vy);
    this.speedPct = this.speed / this.maxSpeed;

    // voltas: lapsDone só sobe (dar ré e voltar não conta de novo)
    const laps = Math.floor(this.s / this.path.L);
    if (laps > this.lapsDone) { this.lapsDone = laps; if (laps >= 1) this.events.push('lap'); }

    this.yaw = this.psi;
    this.animate(dt, steerIn);
    this.sync();
  }

  substep(h, steerIn, throttle, brake) {
    const H = HANDLING, m = H.mass, a = H.cgFront, b = H.cgRear, L = a + b;
    const f = this.path.sample(this.s, this.frame);
    const half = f.width / 2;
    this.offroad = Math.abs(this.d) > half;
    const mu = (this.offroad ? GRIP.curb : GRIP.road) / GRAV;
    let vx = this.vx, vy = this.vy, r = this.r;
    const v = Math.hypot(vx, vy);
    const avx = Math.max(Math.abs(vx), 3);       // evita divisão por zero parado

    // ---- Volante → ângulo das rodas (esterço sensível à velocidade) ----
    // em alta, o máximo é o ângulo que leva a frente ao pico de aderência
    // (+ steerAssist): é isso que faz o carro "morder" sem travar a frente.
    const kinMax = Math.atan(L * mu * GRAV / Math.max(v * v, 1));
    let lock = Math.min(H.steerLock, (kinMax + H.peakSlip) * H.steerAssist);
    let target = steerIn * lock;
    // contra-esterço assistido: aponta as rodas para onde o carro vai
    if (v > 5 && H.counterSteer > 0) {
      const beta = Math.atan2(vy, avx);                   // + = indo para a direita do nariz
      // só age quando a traseira passou do pico (curva normal tem um pouco de deriva)
      const ex = Math.sign(beta) * Math.max(0, Math.abs(beta) - H.peakSlip * 0.8);
      const cs = ex * H.counterSteer;
      if (Math.sign(cs) !== Math.sign(target) || Math.abs(cs) > Math.abs(target)) target += cs * (1 - Math.abs(steerIn) * 0.5);
    }
    target = clamp(target, -H.steerLock, H.steerLock);
    const ds = H.steerRate * h;
    this.steerAngle += clamp(target - this.steerAngle, -ds, ds);
    const delta = this.steerAngle * Math.sign(vx || 1);   // de ré o volante inverte o giro

    // ---- Cargas nos eixos (transferência de peso) ----
    const Nf = Math.max(0, m * GRAV * b / L - m * this.ax * H.cgHeight / L);
    const Nr = Math.max(0, m * GRAV * a / L + m * this.ax * H.cgHeight / L);

    // ---- Forças longitudinais ----
    // motor → só traseira; freio → 60% frente / 40% traseira (ABS);
    // ar e rolagem agem no corpo (não gastam aderência dos pneus).
    const max = this.maxSpeed;
    const pct = vx / max;
    let drive = 0, brk = 0;
    const reversing = brake > 0 && vx < 1.5 && throttle === 0 && !this.hold;
    if (this.boosting) drive += m * this.accel * 2.2 * Math.max(0, 1 - pct / 1.35);
    else if (throttle > 0) drive += m * this.accel * throttle * Math.max(0, 1 - 0.35 * pct * pct) * (pct > 1 ? 0 : 1);
    if (reversing) drive -= m * this.accel * 0.6 * brake * (vx > -this.reverseMax ? 1 : 0);
    else if (brake > 0 && vx > 0.3) brk = m * this.brakeForce * brake;
    let body = -Math.sign(vx) * (m * 0.6 + 0.42 * vx * vx);
    if (this.offroad) body -= Math.sign(vx) * m * 6 * Math.min(1, Math.abs(vx) / 15);

    // freio de mão: trava a traseira (puxa para trás e solta a lateral)
    let muR = mu * H.rearGrip;
    if (this.handbrake && Math.abs(vx) > 2) { muR *= H.handbrakeGrip; brk += m * 3; }

    // ---- Forças laterais (pneus) com círculo de atrito por eixo ----
    const af = Math.atan2(vy + a * r, avx) - delta;
    const ar = Math.atan2(vy - b * r, avx);
    // ABS: o freio usa no máx. 80% do atrito de cada eixo (sobra para virar)
    const FxF = -Math.min(brk * H.brakeBias, mu * Nf * 0.8);
    // controle de tração (TCS): corta o motor antes de soltar a traseira,
    // e corta mais se ela já estiver escorregando
    if (H.traction > 0 && drive > 0) {
      const arE = Math.atan2(vy - b * r, avx);
      const cap = muR * Nr, fy = this.tire(arE, Nr, muR);
      const avail = Math.sqrt(Math.max(0, cap * cap - fy * fy));       // o que sobra do círculo de atrito
      const slide = clamp(Math.abs(arE) / 0.25, 0, 1);
      drive = Math.min(drive, Math.max(cap * H.traction * 0.5, avail * H.traction / 0.6) * (1 - 0.6 * slide));
    }
    // ESC: se a traseira já escorrega, alivia o freio dela
    const rearSlide = clamp(Math.abs(Math.atan2(vy - b * r, avx)) / 0.12, 0, 1);
    const brkR = this.handbrake ? brk * (1 - H.brakeBias) : Math.min(brk * (1 - H.brakeBias) * (1 - 0.8 * rearSlide), muR * Nr * 0.8);
    const FxR = clamp(drive - brkR, -muR * Nr * 0.98, muR * Nr * 0.98);
    const latF = Math.sqrt(Math.max(0, (mu * Nf) ** 2 - FxF * FxF));
    const latR = Math.sqrt(Math.max(0, (muR * Nr) ** 2 - FxR * FxR));
    let Fyf = clamp(this.tire(af, Nf, mu), -latF, latF);
    let Fyr = clamp(this.tire(ar, Nr, muR), -latR, latR);
    // em baixa velocidade os pneus "colam" (sem tremedeira de deriva)
    const lowK = clamp((v - 1) / 4, 0, 1);
    Fyf *= lowK; Fyr *= lowK;
    const Fbody = vx > 0.3 || vx < -0.3 ? body : 0;

    // ---- Gravidade: banking e ladeira (no referencial do corpo) ----
    const cp = Math.cos(this.psi), sp = Math.sin(this.psi);
    const gB = GRAV * Math.sin(f.bank), gG = -GRAV * f.grade;
    const gx = gB * sp + gG * cp, gy = gB * cp - gG * sp;

    // ---- Equações de movimento ----
    const sd = Math.sin(delta), cd = Math.cos(delta);
    let dvx = (FxR + FxF * cd - Fyf * sd + Fbody) / m + vy * r + gx;
    let dvy = (Fyr + Fyf * cd + FxF * sd) / m - vx * r + gy;
    let dr = (a * (Fyf * cd + FxF * sd) - b * Fyr) / H.inertia;
    // estabilidade: amortece giro além do que o esterço pede (como o "Padrão")
    // giro que o esterço pede, limitado ao que os pneus aguentam
    const rGeo = vx * Math.tan(delta) / L;
    const rCap = mu * GRAV / Math.max(Math.abs(vx), 1) * 1.05;
    const rKin = clamp(rGeo, -rCap, rCap);
    if (!this.handbrake) {
      // estabilidade: mais forte quando o giro passa do limite dos pneus
      const over = Math.abs(r) > rCap ? 1.8 : 1;
      dr -= (r - rKin) * H.stability * 6 * over * lowK;
    }
    // transferência de peso: só as FORÇAS (sem o termo de rotação vy·r)
    this.ax = clamp((FxR + FxF * cd - Fyf * sd + Fbody) / m, -20, 12);

    vx += dvx * h; vy += dvy * h; r += dr * h;
    // baixa velocidade: giro cinemático (manobra parado/de ré sem patinar)
    if (v < 4) { const k = 1 - v / 4; r += (rGeo - r) * k; vy *= 1 - k * 0.5; }
    // ré não passa do limite; parado não anda sozinho
    if (Math.abs(vx) < 0.05 && throttle === 0 && !reversing) vx = 0;
    if (this.hold && Math.abs(vx) < 0.5) { vx = 0; vy *= 0.5; r *= 0.5; }
    if (this.miniT > 0) this.miniT -= h;

    // ---- Corpo → pista ----
    const u = vx * cp - vy * sp;          // ao longo da pista
    const w = vx * sp + vy * cp;          // para a direita da pista
    const k = this.info.k(this.s);
    const sdot = u / Math.max(0.4, 1 - k * this.d);
    this.s += sdot * h;
    this.d += w * h;
    // ajuda de curva: gira carro + movimento junto com a rua (só alinhado,
    // andando para a frente e sem freio de mão; some ao derrapar)
    const align = Math.max(0, Math.cos(this.psi)) * clamp(1 - Math.abs(Math.atan2(vy, avx)) / 0.35, 0, 1);
    const carry = this.handbrake || vx < 2 ? 0 : H.curveCarry * align * align;
    this.carryNow = carry;
    this.psi = wrapPi(this.psi + (r - k * sdot * (1 - carry)) * h);
    this.vx = vx; this.vy = vy; this.r = r;
    this.vd = w;
    this.need = (dvy + vx * r);
  }

  // converte velocidade do corpo ↔ pista (para colisões)
  bodyToTrack() {
    const cp = Math.cos(this.psi), sp = Math.sin(this.psi);
    return [this.vx * cp - this.vy * sp, this.vx * sp + this.vy * cp];
  }
  trackToBody(u, w) {
    const cp = Math.cos(this.psi), sp = Math.sin(this.psi);
    this.vx = u * cp + w * sp;
    this.vy = -u * sp + w * cp;
  }

  // Postes, hidrantes... (World.obstacles via índice ordenado por s)
  collideObstacles() {
    if (this.crashCooldown > 0) return;
    const H = HANDLING;
    const ix = this.obstacles;
    const range = ix.maxR + H.carHalfLen + 1;
    ix.query(this.s, range, (o, ds) => {
      const dd = this.d - o.d;
      if (Math.abs(ds) > o.r + H.carHalfLen || Math.abs(dd) > o.r + H.carHalfWid) return false;
      // BONK! perde velocidade, quica para o lado e gira
      const side = Math.sign(dd) || Math.sign(this.d) || 1;
      const power = Math.min(1, this.speed / this.maxSpeed);
      this.d = o.d + side * (o.r + H.carHalfWid + 0.05);
      let [u, w] = this.bodyToTrack();
      u *= 0.35;
      w = side * (4 + 6 * power);
      this.trackToBody(u, w);
      this.r += side * (1.5 + 3 * power);
      this.crash({ kind: o.kind || 'obj', power, obstacle: o });
      return true;
    });
  }

  // "Parede de borracha": o muro no fim da calçada devolve o carro quicando
  collideWall(half, dt) {
    const H = HANDLING;
    const wall = half + SIDEWALK - H.wallInset;
    if (Math.abs(this.d) <= wall) return;
    const side = Math.sign(this.d);
    this.d = side * wall;
    let [u, w] = this.bodyToTrack();
    const vin = Math.max(0, w * side);                 // velocidade contra o muro
    w = -side * (vin * H.wallBounce + 1.0);
    const hard = vin > 4 || (vin > 2 && this.speed > this.maxSpeed * 0.45);
    if (hard && this.crashCooldown <= 0) {
      const power = Math.min(1, vin / 12 + this.speedPct * 0.3);
      u *= Math.max(0.5, 0.85 - vin * 0.03);
      this.r = -side * Math.sign(u || 1) * (0.6 + vin * 0.12);   // o muro gira o nariz para longe
      this.trackToBody(u, w);
      this.crash({ kind: 'wall', power });
    } else {
      u -= Math.sign(u) * 6 * dt;                      // raspando
      this.r *= 0.9;
      this.trackToBody(u, w);
      if (this.scrapeT <= 0) { this.scrapeT = 0.25; this.events.push('scrape'); }
    }
  }

  // Volta para a pista: no meio da linha ideal, um pouco atrás, parado e
  // alinhado (botão R / Select, ou automático quando fica preso).
  recover() {
    const s = this.s - 4;
    const d = clamp(this.info.lineAt(s), -3, 3);
    const lapsDone = this.lapsDone;
    const st = { turbo: this.turbo };
    this.reset(s, d);
    this.lapsDone = lapsDone;          // não conta volta de novo
    this.turbo = st.turbo;
    this.ghostT = 1.6;                  // pisca e atravessa os outros carros por um tempinho
    this.events.push('recover');
  }

  crash(hit) {
    this.hit = hit;
    this.squashV += 5 + 4 * hit.power;
    this.crashCooldown = 0.5;
    this.events.push('crash');
  }

  // Mola do squash & stretch, inclinação, quique e fumaças
  animate(dt, steer) {
    const target = this.boosting ? -0.12 : 0;
    const acc = (target - this.squash) * 260 - this.squashV * 11;
    this.squashV += acc * dt;
    this.squash = clamp(this.squash + this.squashV * dt, -0.35, 0.4);
    // inclina para fora da curva (rolagem de borracha)
    // rolagem: a carroceria deita para fora da curva (borracha!)
    const tiltT = -clamp(this.need * 0.006, -0.09, 0.09);
    this.tilt += (tiltT - this.tilt) * Math.min(1, dt * 8);
    this.bounce = Math.abs(Math.sin(World.time * 22)) * 0.05 * this.speedPct
                + (this.offroad ? Math.random() * 0.12 * this.speedPct : 0);
    // trilhos de bonde (zona 'rails' registrada pela pista): o carro trepida
    this.onRails = World.inZone(this.lapS, 'rails');
    if (this.onRails) {
      this.bounce += Math.random() * 0.07 * Math.min(1, this.speedPct + 0.2);
      this.tilt += (Math.random() - 0.5) * 0.02;
    }

    // fumaça de escapamento / derrapagem / respingos (no mundo)
    const fx = World.fx;
    this.puffT -= dt;
    if (this.puffT <= 0) {
      this.puffT = this.boosting ? 0.03 : 0.09;
      const back = this._v.copy(this.pos).addScaledVector(this.heading, -2.4);
      back.y += 0.4;
      fx.puff(back.clone(), { big: this.boosting, vel: this.heading.clone().multiplyScalar(this.speed * 0.6) });
    }
    if ((this.drifting || this.sliding > 2) && Math.random() < 0.7) {
      const side = this.frame.right;
      for (const sgn of [-1, 1]) {
        const p = this.pos.clone().addScaledVector(side, sgn * 1.0).addScaledVector(this.heading, -1.2);
        fx.puff(p, { tire: true, vel: this.heading.clone().multiplyScalar(this.speed * 0.5) });
      }
    }
    if (this.speedPct > 0.3 && Math.random() < 0.25 + (this.offroad ? 0.5 : 0)) {
      fx.splash(this.pos.clone().addScaledVector(this.heading, -1.4), { vel: this.heading.clone().multiplyScalar(this.speed * 0.7) });
    }
  }

  // =============================================================
  // Piloto automático: mira um ponto da linha ideal à frente e esterça
  // para levar o nariz até ele (feed-forward da curva + correção);
  // freia pelo perfil de velocidade; usa turbo em retas longas.
  // Base para a IA dos rivais (eles poderão variar `skill`).
  // =============================================================
  autopilot(opts = {}) {
    const H = HANDLING, info = this.info;
    const skill = opts.skill ?? 1;
    const useTurbo = opts.turbo ?? true;
    const v = Math.max(this.speed, 1);
    const L = H.cgFront + H.cgRear;

    // ---- Direção ----
    const la = 7 + v * 0.4;
    const halfHere = this.path.sample(this.s + la, this._apFrame).width / 2 - 1.6;
    // faixa preferida do piloto (rivais não andam todos em fila indiana)
    let dT = clamp(info.lineAt(this.s + la) + (opts.shift || 0), -halfHere, halfHere);
    // outros carros à frente: desvia para o lado com mais espaço; sem
    // espaço, segura o ritmo do da frente (vacuo, sem bater na traseira)
    let followV = Infinity;
    if (opts.cars) {
      const Lp = this.path.L;
      for (const o of opts.cars) {
        if (o === this || o.ghostT > 0) continue;
        let ds = ((o.lapS - this.lapS) % Lp + Lp * 1.5) % Lp - Lp / 2;
        if (ds < 1 || ds > 10 + v * 0.7) continue;
        const dd = o.d - dT;
        if (Math.abs(dd) > 3.2) continue;
        const left = o.d - 3.4, right = o.d + 3.4;
        const okL = left > -halfHere, okR = right < halfHere;
        const prefer = (opts.aggr || 0.5) > 0.6 ? (this.d < o.d ? left : right) : (Math.abs(left - this.d) < Math.abs(right - this.d) ? left : right);
        if (prefer === left && okL) dT = left; else if (prefer === right && okR) dT = right;
        else if (okL) dT = left; else if (okR) dT = right;
        else followV = Math.min(followV, o.speed - 0.5);
      }
    }
    this.obstacles.query(this.s + 15 + v * 0.4, 15 + v * 0.4, (o, ds) => {
      if (ds < -15 - v * 0.4) return false;
      const gap = o.r + H.carHalfWid + 0.8;
      if (Math.abs(o.d - dT) < gap) {
        const w = this.path.sample(o.s, this._apFrame).width / 2 - 1.2;
        const l = o.d - gap, r = o.d + gap;
        dT = Math.abs(l - this.d) < Math.abs(r - this.d) && l > -w ? l : (r < w ? r : l);
      }
      return false;
    });
    // pure pursuit: ponto-alvo real (3D) no referencial do carro
    const tgt = this.path.toWorld(this.path.wrap(this.s + la), dT, 0, this._v2);
    const rel = tgt.sub(this.pos);
    const right = this._v.crossVectors(this.heading, this.up);
    const ahead = rel.dot(this.heading), side = rel.dot(right);
    const dist2 = Math.max(ahead * ahead + side * side, 1);
    const kap = 2 * side / dist2;                              // curvatura até o alvo
    const kNow = info.k(this.s);
    const kapCar = kap - kNow * (this.carryNow || 0);                // a rua já faz parte
    const want = Math.atan(L * kapCar) + (kapCar * v - this.r) * 0.03;
    const mu = GRIP.road / GRAV;
    const kinMax = Math.atan(L * mu * GRAV / Math.max(v * v, 1));
    const lock = Math.min(H.steerLock, (kinMax + H.peakSlip) * H.steerAssist);
    const steer = clamp(want / lock, -1, 1);

    // ---- Velocidade ----
    const vT = Math.min(info.vAt(this.s + v * 0.12) * skill, followV);
    let throttle = 1, brake = 0;
    if (v > vT + 0.8) { throttle = 0; brake = clamp((v - vT) / 5, 0.15, 1); }
    else if (v > vT - 0.3) throttle = 0.5;

    let turbo = false;
    if (useTurbo && this.turbo > 0.35 && !this.offroad && v > this.maxSpeed * 0.7) {
      turbo = true;
      for (let x = 20; x <= 150; x += 26) if (info.vAt(this.s + x) < this.maxSpeed * 1.4) { turbo = false; break; }
    }
    if (this.boosting && this.turbo > 0.02) turbo = info.vAt(this.s + 50 + v * 0.5) > v + 4;
    return { steer, throttle, brake, turbo, drift: false };
  }
}
