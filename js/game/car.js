// =============================================================
// car.js — Física arcade do carro em coordenadas de pista (s, d).
//   s     = distância ao longo da pista (m, contínuo: não dá a volta)
//   d     = deslocamento lateral (m), + = direita
//   vd    = velocidade lateral (m/s) no referencial da pista
//   yaw   = guinada do CORPO relativa à pista (rad), + = nariz à direita
//           (no drift o corpo gira mais que a trajetória: o sprite
//           mostra a lateral)
// A posição 3D (pos) e a direção (heading) saem da spline.
//
// Modelo lateral (estilo GTA, tudo em metros e segundos):
//   psi = para onde o nariz aponta, phi = para onde o carro anda.
//   O volante gira o nariz (sensível à velocidade); os pneus puxam o
//   movimento para o nariz até a aderência (GRIP.road). Sem volante o
//   carro segue reto — a curva é você que faz. Passou do limite, o
//   carro escorrega um pouco de lado e perde velocidade, sem "empurrão".
// =============================================================
import * as THREE from 'three';
import { World } from '../core/world.js';
import { SIDEWALK } from '../world/trackPath.js';
import { getTrackInfo, ObstacleIndex, GRIP, GRAV } from './trackInfo.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// Índice de obstáculos compartilhado por todos os carros da mesma pista
const obstacleIndexes = new WeakMap();
function obstacleIndexFor(path) {
  let ix = obstacleIndexes.get(path);
  if (!ix) { ix = new ObstacleIndex(path); obstacleIndexes.set(path, ix); }
  return ix;
}

// ---- Números da direção (ajuste fino aqui) ----
export const HANDLING = {
  wheelBase: 2.6,      // entre-eixos (m): giro em baixa velocidade
  steerLock: 0.6,      // ângulo máximo das rodas (rad)
  steerOver: 1.15,     // volante cheio pede 15% além da aderência
  yawResp: 12,         // rapidez do nariz para seguir o volante (1/s): alto = leve
  selfAlign: 4,        // realinhamento do nariz sem volante (1/s)
  tireStiff: 9,        // quão forte o pneu puxa a velocidade para o nariz
  curveCarry: 0.65,    // fração da curva que a rua faz sozinha (0 = simulação pura)
  laneAssist: 0.8,     // alinhamento suave com a rua sem volante (1/s)
  carHalfLen: 1.9,     // metade do comprimento (colisão), m
  carHalfWid: 1.0,     // metade da largura (colisão), m
  wallInset: 1.2,      // o muro fica a SIDEWALK − 1,2 m da borda do asfalto
  wallBounce: 0.65,    // "parede de borracha": restituição da velocidade lateral
  hopTime: 0.2,        // duração do pulinho do drift (s)
  hopHeight: 0.55,     // altura do pulinho (m)
  driftArc: 0.75,      // força do arco do drift (fração da aderência)
  spark1: 0.55,        // s de drift (carregando) para faísca nível 1
  spark2: 1.25,        //   nível 2
  spark3: 2.1,         //   nível 3
};

export class Car {
  constructor(path, id = 'gato') {
    this.path = path;
    this.id = id;               // qual piloto/sprite (gato, raposa, buldogue, galinha)
    this.info = getTrackInfo(path);
    this.obstacles = obstacleIndexFor(path);
    this.maxSpeed = 50;         // m/s (180 km/h = CONFIG.VEL_MAX_KMH do velocímetro)
    this.accel = this.maxSpeed / 5;        // 0→máx em ~6 s
    this.brakeForce = this.maxSpeed * 0.8; // 40 m/s²: freio de desenho animado
    this.decel = this.maxSpeed / 6;        // soltar o acelerador
    this.offRoadDecel = this.maxSpeed / 2;
    this.offRoadLimit = this.maxSpeed / 3;
    this.driver = null;         // null = jogador (Input); função(car, race) → inp para IA
    this.pos = new THREE.Vector3();
    this.heading = new THREE.Vector3();   // direção para onde o nariz aponta (mundo)
    this.up = new THREE.Vector3(0, 1, 0);
    this.frame = {};                      // amostra da pista em s (reaproveitada)
    this._apFrame = {};
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this.reset(0, 0);
  }

  reset(s = 0, d = 0) {
    this.s = s;               // s "contínuo": não dá a volta (para contar voltas)
    this.d = d;
    this.vd = 0;
    this.yaw = 0;
    this.psi = 0;             // nariz relativo à pista (rad)
    this.phi = 0;             // direção do movimento relativa à pista (rad)
    this.yawRate = 0;         // giro do nariz pedido pelo volante (rad/s)
    this.speed = 0;
    this.speedPct = 0;
    this.turbo = 1;
    this.boosting = false;
    this.drifting = false;
    this.driftDir = 0;
    this.driftT = 0;          // carga do drift (s)
    this.driftHeld = false;   // botão do drift já estava apertado
    this.hopT = 0;            // tempo restante do pulinho
    this.sparkLevel = 0;      // nível das faíscas (0..3)
    this.miniT = 0;           // tempo restante do mini-turbo
    this.miniBoost = 0;       // m/s extra permitidos acima do máximo durante o mini-turbo
    this.offroad = false;
    this.need = 0;            // aceleração lateral pedida pela curva (m/s²)
    this.sliding = 0;         // derrapagem sem drift (para fumaça e som)
    this.crashCooldown = 0;
    this.scrapeT = 0;
    this.hit = null;          // última batida: { kind, power, obstacle }
    this.lapsDone = Math.floor(s / this.path.L);
    // animação do sprite (squash & stretch com mola)
    this.squash = 0;
    this.squashV = 0;
    this.tilt = 0;
    this.bounce = 0;
    this.puffT = 0;
    this.events = [];         // eventos do passo lidos pela corrida:
                              // 'crash' 'turboStart' 'lap' 'driftStart' 'miniTurbo' 'scrape'
    this.sync();
  }

  // Recalcula pos/heading a partir de (s, d, yaw)
  sync() {
    const f = this.path.sample(this.s, this.frame);
    this.pos.copy(f.pos).addScaledVector(f.right, this.d);
    // heading = frente girada por yaw em torno do "up" da pista
    const c = Math.cos(this.yaw), sn = Math.sin(this.yaw);
    this.heading.copy(f.fwd).multiplyScalar(c).addScaledVector(f.right, sn).normalize();
    this.up.copy(f.up);
  }

  get lapS() { return this.path.wrap(this.s); }

  /**
   * Um passo de física.
   * inp: { steer -1..1, throttle 0..1, brake 0..1, turbo bool, drift bool }
   */
  update(dt, inp) {
    this.steer = inp.steer || 0;   // direção atual (o sprite vira o volante)
    this.events.length = 0;
    const H = HANDLING;
    const f = this.path.sample(this.s, this.frame);
    const half = f.width / 2;
    const max = this.maxSpeed;
    const steer = clamp(inp.steer || 0, -1, 1);
    const throttle = clamp(inp.throttle || 0, 0, 1);
    const brake = clamp(inp.brake || 0, 0, 1);
    let v = this.speed;
    const pct = v / max;

    this.offroad = Math.abs(this.d) > half;

    // ---- Drift estilo kart ----
    // Apertou o botão: o carro dá um PULINHO. Se estiver virando (no ar ou
    // ao aterrissar), entra em drift para aquele lado e fica nele enquanto
    // o botão estiver seguro. Volante para dentro fecha, para fora abre;
    // nunca roda. Faíscas sobem de nível; ao soltar, mini-turbo.
    const driftEdge = inp.drift && !this.driftHeld;
    this.driftHeld = !!inp.drift;
    if (driftEdge && this.hopT <= 0 && !this.drifting && !this.offroad) {
      this.hopT = H.hopTime;
      this.squashV += 3;
      this.events.push('hop');
    }
    if (this.hopT > 0) {
      this.hopT -= dt;
      // decide o lado no ar; aterrissou ainda segurando e virando = drift
      if (this.hopT <= 0 && inp.drift && Math.abs(steer) > 0.3 && pct > 0.3 && !this.offroad) {
        this.drifting = true;
        this.driftDir = Math.sign(steer);
        this.driftT = 0;
        this.sparkLevel = 0;
        this.squashV += 2.5;
        this.events.push('driftStart');
      }
    }
    if (this.drifting) {
      // carrega mais rápido fechando a curva (como no kart)
      const into = clamp(steer * this.driftDir, -1, 1);
      this.driftT += dt * (0.7 + 0.5 * Math.max(0, into));
      const lvl = this.driftT >= H.spark3 ? 3 : this.driftT >= H.spark2 ? 2 : this.driftT >= H.spark1 ? 1 : 0;
      if (lvl > this.sparkLevel) { this.sparkLevel = lvl; this.events.push('sparkUp'); }
      if (!inp.drift || pct < 0.22) this.endDrift(true);
    }

    // ---- Lateral: modelo de "nariz" (estilo GTA) ----
    // psi = para onde o NARIZ aponta (relativo à pista); phi = para onde o
    // carro ANDA. O volante gira o nariz; os pneus puxam a velocidade para
    // o nariz até o limite de aderência. A pista curvando é só o mundo
    // girando por baixo (wt): se você não virar, o carro segue reto.
    const k = this.info.k(this.s);                          // curvatura suavizada
    const kd = k / Math.max(0.4, 1 - k * this.d);           // na faixa em que o carro está
    const vv = Math.max(v, 0.5);
    let grip = this.offroad ? GRIP.curb : GRIP.road;
    const vs0 = v * Math.cos(this.phi);
    const wt = kd * vs0;                                    // giro da pista (rad/s)
    // a rua "carrega" parte da curva (arcade): o jogador só completa o resto
    const wtFree = wt * (1 - H.curveCarry);
    this.need = v * v * kd - GRAV * Math.sin(f.bank);       // p/ câmera e animação
    // banking: o lado baixo "ajuda" a curva para aquele lado
    const bankA = GRAV * Math.sin(f.bank);
    const gripR = grip + bankA, gripL = grip - bankA;       // aceleração disponível p/ direita / esquerda

    if (this.drifting) {
      // DRIFT: a traseira solta. O nariz fica girado para dentro e o volante
      // dosa quanto da aderência (aumentada) vira curva.
      const into = steer * this.driftDir;                   // +1 a favor, −1 contra-esterço
      // arco do drift: neutro ≈ curva comum; fechado ≈ grampo; aberto ≈ quase reto
      const aCar = this.driftDir * GRIP.road * H.driftArc * (0.6 + 0.4 * into);
      this.phi += (aCar / vv - wtFree) * dt;
      const psiT = this.phi + this.driftDir * (0.45 + 0.15 * into);
      this.psi += (psiT - this.psi) * Math.min(1, dt * 6);
      this.yawRate = 0;
    } else {
      // volante → giro do nariz. Em baixa velocidade gira como carro de rua;
      // em alta, o volante cheio pede ~15% além da aderência (dá para sentir
      // o limite sem o carro "voar" para fora).
      const wMax = Math.min(vv * H.steerLock / H.wheelBase, (grip * H.steerOver) / vv);
      const wT = steer * wMax;
      this.yawRate += (wT - this.yawRate) * Math.min(1, dt * H.yawResp);
      this.psi += (this.yawRate - wtFree) * dt;
      // sem volante, o nariz se realinha com o movimento (estabilidade)
      if (Math.abs(steer) < 0.1) this.psi += (this.phi - this.psi) * Math.min(1, dt * H.selfAlign);
      // ajuda leve para teclado: sem volante, carro e movimento alinham
      // devagar com a rua (não faz a curva sozinho, só evita zigue-zague)
      if (Math.abs(steer) < 0.1) { const al = Math.min(1, dt * H.laneAssist); this.psi -= this.psi * al; this.phi -= this.phi * al; }
      // os pneus puxam a velocidade para o nariz, limitados pela aderência
      let aLat = (this.psi - this.phi) * vv * H.tireStiff;
      aLat = clamp(aLat, -gripL, gripR);
      this.phi += (aLat / vv - wtFree) * dt;
    }
    this.phi = clamp(this.phi, -1.1, 1.1);
    this.psi = clamp(this.psi, this.phi - 1.2, this.phi + 1.2);
    if (v < 1) this.phi += (this.psi - this.phi) * Math.min(1, dt * 10);  // parado: anda para onde aponta
    const slip = Math.abs(this.psi - this.phi);
    this.sliding = this.drifting ? 0 : Math.max(0, slip - 0.06) * v * 1.5;
    this.vd = v * Math.sin(this.phi);
    this.d += this.vd * dt;
    this.yaw = this.psi;
    this._vdLast = this.vd;                                    // o sprite mostra o nariz

    // ---- Turbo: gasta o medidor; o drift recarrega ----
    if (inp.turbo && this.turbo > 0.02 && v > max * 0.1) {
      if (!this.boosting) { this.events.push('turboStart'); this.squashV -= 4.5; }
      this.boosting = true;
      this.turbo -= 0.45 * dt;
    } else this.boosting = false;
    if (this.turbo <= 0) { this.turbo = 0; this.boosting = false; }
    if (!this.boosting) {
      const charge = this.drifting ? 0.3 * (0.6 + 0.5 * Math.min(1, Math.abs(this.yaw) / 0.8)) : 0.04;
      this.turbo = Math.min(1, this.turbo + charge * dt);
    }

    // ---- Aceleração / freio / ladeiras ----
    this.miniT = Math.max(0, this.miniT - dt);
    if (this.miniT <= 0) this.miniBoost = 0;
    const downhill = Math.max(0, -f.grade);
    const top = (this.boosting ? max * 1.35 : max) * (1 + downhill * 1.5) + this.miniBoost;
    if (this.boosting) v += this.accel * 2.4 * dt;
    else if (throttle > 0) v += this.accel * throttle * (1 - 0.35 * pct * pct) * (this.drifting ? 0.5 : 1) * dt;
    else v -= this.decel * dt;
    if (brake > 0) v -= this.brakeForce * brake * dt;
    if (this.drifting) v -= this.decel * 0.12 * dt;      // drift de kart quase não perde velocidade
    if (!this.drifting) v -= Math.max(0, slip - 0.06) * v * 0.9 * dt;   // pneu arrastando de lado
    v -= f.grade * GRAV * 0.75 * dt;                     // subida segura, descida embala
    if (v > top) v = Math.max(top, v - this.decel * 2 * dt);

    // ---- Calçada freia ----
    if (this.offroad && v > this.offRoadLimit) v -= this.offRoadDecel * dt;
    this.speed = v;

    // ---- Colisões ----
    this.crashCooldown -= dt;
    this.scrapeT -= dt;
    this.collideObstacles();
    this.collideWall(half, dt);
    if (this.vd !== this._vdLast) {                        // batida mexeu na lateral
      this.phi = Math.asin(clamp(this.vd / Math.max(this.speed, 0.5), -0.9, 0.9));
      this.psi = this.yaw;
    }

    this.speed = clamp(this.speed, 0, max * 1.35 + this.miniBoost + 8);
    this.speedPct = this.speed / max;

    // ---- Avança: componente ao longo da pista; por dentro da curva é mais curto ----
    const vsNow = Math.sqrt(Math.max(0, this.speed * this.speed - this.vd * this.vd));
    this.s += vsNow / Math.max(0.4, 1 - f.curvature * this.d) * dt;
    // volta completa ao cruzar s = L, 2L... (a largada é em s < 0, antes da faixa).
    // lapsDone só sobe: nunca conta a mesma volta duas vezes.
    const laps = Math.floor(this.s / this.path.L);
    if (laps > this.lapsDone) { this.lapsDone = laps; if (laps >= 1) this.events.push('lap'); }

    this.animate(dt, steer);
    this.sync();
  }

  // Fim do drift. release=true dá o mini-turbo se o drift foi longo.
  endDrift(release) {
    if (!this.drifting) return;
    this.drifting = false;
    const lvl = this.sparkLevel || 0;
    this.sparkLevel = 0;
    if (release && !this.offroad && lvl > 0) {
      const kick = [0, 4, 6.5, 9][lvl];              // m/s
      this.speed += kick;
      this.miniBoost = kick;
      this.miniT = [0, 0.6, 0.9, 1.3][lvl];
      this.squashV -= 3 + lvl;                       // estica como borracha
      this.miniLevel = lvl;
      this.events.push('miniTurbo');
    }
    this.driftT = 0;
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
      // BONK! perde velocidade e é jogado para o lado oposto ao obstáculo
      const side = Math.sign(dd) || Math.sign(this.d) || 1;
      const power = Math.min(1, this.speed / this.maxSpeed);
      this.d = o.d + side * (o.r + H.carHalfWid + 0.05);
      this.vd = side * (4 + 6 * power);
      this.speed *= 0.35;
      this.yaw += side * 0.5;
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
    const vin = Math.max(0, this.vd * side);           // velocidade contra o muro
    this.vd = -side * (vin * H.wallBounce + 1.5);      // quica de volta (+1,5 m/s de mola)
    const hard = vin > 4 || (vin > 2 && this.speed > this.maxSpeed * 0.45);
    if (hard && this.crashCooldown <= 0) {
      const power = Math.min(1, vin / 12 + this.speedPct * 0.3);
      this.speed *= Math.max(0.45, 0.8 - vin * 0.03);  // de raspão perde pouco; de frente, bastante
      this.yaw -= side * 0.35;
      this.crash({ kind: 'wall', power });
    } else {
      this.speed -= 6 * dt;                       // raspando no muro
      if (this.scrapeT <= 0) { this.scrapeT = 0.25; this.events.push('scrape'); }
    }
  }

  crash(hit) {
    this.hit = hit;
    this.squashV += 5 + 4 * hit.power;
    this.crashCooldown = 0.5;
    this.endDrift(false);
    this.miniBoost = 0; this.miniT = 0;
    this.events.push('crash');
  }

  // Mola do squash & stretch, inclinação, quique e fumaças
  animate(dt, steer) {
    const target = this.boosting || this.miniT > 0 ? -0.12 : 0;
    const acc = (target - this.squash) * 260 - this.squashV * 11;
    this.squashV += acc * dt;
    this.squash = clamp(this.squash + this.squashV * dt, -0.35, 0.4);
    // inclina para fora da curva (rolagem de borracha)
    const tiltT = steer * 0.05 + (this.drifting ? this.driftDir * 0.1 : 0)
                - clamp(this.need * 0.004, -0.06, 0.06);
    this.tilt += (tiltT - this.tilt) * Math.min(1, dt * 8);
    const hopK = this.hopT > 0 ? Math.sin(Math.PI * (1 - this.hopT / HANDLING.hopTime)) : 0;
    this.bounce = hopK * HANDLING.hopHeight
                + Math.abs(Math.sin(World.time * 22)) * 0.05 * this.speedPct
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
      this.puffT = this.boosting || this.miniT > 0 ? 0.03 : 0.09;
      const back = this._v.copy(this.pos).addScaledVector(this.heading, -2.4);
      back.y += 0.4;
      fx.puff(back.clone(), { big: this.boosting || this.miniT > 0, vel: this.heading.clone().multiplyScalar(this.speed * 0.6) });
    }
    // faíscas do drift saindo das rodas de trás (mais e maiores a cada nível)
    if (this.drifting && this.sparkLevel > 0 && fx.sparks) {
      const side = this.frame.right;
      const p = this.pos.clone().addScaledVector(this.heading, -1.5).addScaledVector(side, -this.driftDir * 0.9);
      fx.sparks(p, { level: this.sparkLevel, vel: this.heading.clone().multiplyScalar(this.speed * 0.4) });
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
  // Piloto automático: segue a linha ideal pré-calculada, freia pelo
  // perfil de velocidade (que já antecipa as curvas), desvia de
  // obstáculos na pista e usa turbo em retas longas.
  // Base para a IA dos rivais (eles poderão variar `skill`).
  // =============================================================
  autopilot(opts = {}) {
    const H = HANDLING, info = this.info;
    const skill = opts.skill ?? 1;          // 1 = linha e frenagem ideais
    const useTurbo = opts.turbo ?? true;
    const v = this.speed;

    // ---- Direção: alvo lateral um pouco à frente ----
    const la = 4 + v * 0.35;
    let dT = info.lineAt(this.s + la);
    // desvia de obstáculos que estejam na linha (pista ou calçada)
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
    // mira: direção que leva ao alvo lateral; o volante gira o nariz para
    // acompanhar a pista (feed-forward) e corrigir o erro de mira
    const k = info.k(this.s);
    const kd = k / Math.max(0.4, 1 - k * this.d);
    const vv = Math.max(v, 1);
    const phiT = Math.atan2(dT - this.d, la);
    const wWant = kd * vv * Math.cos(this.phi) * (1 - H.curveCarry) + (phiT - this.psi) * 3.5;
    const grip = this.offroad ? GRIP.curb : GRIP.road;
    const wMax = Math.min(vv * H.steerLock / H.wheelBase, (grip * H.steerOver) / vv);
    const steer = clamp(wWant / wMax, -1, 1);

    // ---- Velocidade: perfil com frenagem antecipada ----
    const vT = info.vAt(this.s + v * 0.12) * skill;
    let throttle = 1, brake = 0;
    if (v > vT + 0.8) { throttle = 0; brake = clamp((v - vT) / 5, 0.15, 1); }
    else if (v > vT - 0.3) throttle = 0.5;

    // ---- Turbo em reta longa (precisa de pista livre por ~150 m) ----
    let turbo = false;
    if (useTurbo && this.turbo > 0.35 && !this.offroad && v > this.maxSpeed * 0.7) {
      turbo = true;
      for (let x = 20; x <= 150; x += 26) if (info.vAt(this.s + x) < this.maxSpeed * 1.4) { turbo = false; break; }
    }
    if (this.boosting && this.turbo > 0.02) {
      // continua o turbo enquanto houver pista boa à frente
      turbo = info.vAt(this.s + 50 + v * 0.5) > v + 4;
    }
    return { steer, throttle, brake, turbo, drift: false };
  }
}
