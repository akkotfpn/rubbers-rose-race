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
// Modelo lateral (tudo em metros e segundos):
//   need  = v²·k − g·sen(banking)   aceleração para "fazer a curva"
//   Até a aderência (GRIP.road) a pista "carrega" o carro e o volante
//   comanda uma velocidade lateral (resposta arcade, rápida). Passou
//   da aderência, o excesso empurra para fora (força centrífuga) e o
//   volante para dentro perde efeito: é preciso aliviar ou frear.
//   Banking a favor da curva diminui o need; ladeiras mudam a velocidade.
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
  steerLatMax: 10,     // velocidade lateral máxima comandada pelo volante (m/s)
  steerGain: 10,       // quão rápido a velocidade lateral segue o volante (1/s)
  steerAccel: 32,      // aceleração lateral máxima do volante (m/s²), sem curva
  push: 0.07,          // empurrão arcade para fora: m/s de deriva por m/s² de need
  carHalfLen: 1.9,     // metade do comprimento (colisão), m
  carHalfWid: 1.0,     // metade da largura (colisão), m
  wallInset: 1.2,      // o muro fica a SIDEWALK − 1,2 m da borda do asfalto
  wallBounce: 0.65,    // "parede de borracha": restituição da velocidade lateral
  miniTurbo1: 0.7,     // s de drift para o mini-turbo nível 1
  miniTurbo2: 1.6,     // s de drift para o nível 2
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
    this.speed = 0;
    this.speedPct = 0;
    this.turbo = 1;
    this.boosting = false;
    this.drifting = false;
    this.driftDir = 0;
    this.driftT = 0;          // há quanto tempo está no drift (s)
    this.miniT = 0;           // tempo restante do mini-turbo
    this.miniBoost = 0;       // m/s extra permitidos acima do máximo durante o mini-turbo
    this.offroad = false;
    this.need = 0;            // aceleração lateral pedida pela curva (m/s²)
    this.sliding = 0;         // excesso de centrífuga (m/s²) — derrapando para fora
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

    // ---- Drift: começa com botão + volante; mini-turbo ao soltar ----
    if (inp.drift && Math.abs(steer) > 0.35 && pct > 0.35 && !this.drifting && !this.offroad) {
      this.drifting = true;
      this.driftDir = Math.sign(steer);
      this.driftT = 0;
      this.squashV += 2.5;
      this.events.push('driftStart');
    }
    if (this.drifting) {
      this.driftT += dt;
      if (!inp.drift || pct < 0.25) this.endDrift(true);
    }

    // ---- Lateral: curva, banking, aderência ----
    const k = this.info.k(this.s);                          // curvatura suavizada
    const kd = k / Math.max(0.4, 1 - k * this.d);           // na faixa em que o carro está
    const vs = Math.sqrt(Math.max(0, v * v - this.vd * this.vd));
    const need = vs * vs * kd - GRAV * Math.sin(f.bank);    // + = precisa ir para a direita
    let grip = this.offroad ? GRIP.curb : GRIP.road;
    if (this.drifting) grip *= GRIP.driftMul;
    const excess = Math.sign(need) * Math.max(0, Math.abs(need) - grip);
    this.sliding = this.drifting ? 0 : Math.abs(excess);
    this.need = need;

    if (this.drifting) {
      // DRIFT: a pista não "carrega" mais o carro. O volante escolhe quanto
      // da aderência (aumentada) vira curva: a favor do drift fecha a curva,
      // contra-esterço abre. Excesso de velocidade = sai de traseira para fora.
      const into = steer * this.driftDir;                    // +1 a favor, −1 contra
      const aCar = this.driftDir * grip * (0.55 + 0.45 * into);
      this.vd += (aCar - need) * dt;
      this.vd *= 1 - 0.6 * dt;                               // a borracha amortece o deslize
    } else {
      // velocidade lateral que o volante pede (+ empurrão arcade para fora)
      const sr = H.steerLatMax * Math.min(1, v / 12);
      const vdT = steer * sr - need * H.push;
      // o volante gasta a aderência que sobrou da curva (só para dentro)
      let aSteer = (vdT - this.vd) * H.steerGain;
      const inward = Math.sign(aSteer) === Math.sign(need);
      const left = Math.max(0, 1 - Math.abs(need) / grip);
      const cap = inward ? H.steerAccel * Math.sqrt(left) : H.steerAccel;
      aSteer = clamp(aSteer, -cap, cap);
      this.vd += (aSteer - excess) * dt;
    }
    this.vd = clamp(this.vd, -0.7 * v - 0.5, 0.7 * v + 0.5);
    this.d += this.vd * dt;

    // ---- Guinada do corpo (o que o sprite mostra) ----
    let yawT, yawRate;
    if (this.drifting) {
      const into = steer * this.driftDir;                     // contra-esterço reduz o ângulo
      yawT = this.driftDir * (0.72 + 0.2 * into);
      yawRate = 5;
    } else {
      yawT = Math.atan2(this.vd, Math.max(4, vs)) + steer * 0.08 - excess * 0.012;
      yawRate = 8;
    }
    this.yaw += (yawT - this.yaw) * Math.min(1, dt * yawRate);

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
    if (this.drifting) v -= (this.decel * 0.3 + Math.abs(this.yaw) * 2.5) * dt;
    v -= this.sliding * 0.25 * dt;                       // pneu arrastando na derrapagem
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
    if (release && !this.offroad && this.driftT >= HANDLING.miniTurbo1) {
      const lvl = this.driftT >= HANDLING.miniTurbo2 ? 2 : 1;
      const kick = lvl === 2 ? 7 : 4;              // m/s
      this.speed += kick;
      this.miniBoost = kick;
      this.miniT = 0.9;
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
      this.puffT = this.boosting || this.miniT > 0 ? 0.03 : 0.09;
      const back = this._v.copy(this.pos).addScaledVector(this.heading, -2.4);
      back.y += 0.4;
      fx.puff(back.clone(), { big: this.boosting || this.miniT > 0, vel: this.heading.clone().multiplyScalar(this.speed * 0.6) });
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
    const sr = H.steerLatMax * Math.min(1, Math.max(v, 1) / 12);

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
    const k = info.k(this.s);
    const kd = k / Math.max(0.4, 1 - k * this.d);
    const f = this.path.sample(this.s, this._apFrame);
    const need = v * v * kd - GRAV * Math.sin(f.bank);
    const wantVd = clamp((dT - this.d) * 1.6, -sr, sr);
    const steer = clamp((wantVd + need * H.push) / Math.max(sr, 1), -1, 1);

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
