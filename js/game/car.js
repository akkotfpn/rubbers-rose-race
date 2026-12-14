// =============================================================
// car.js — Física arcade do carro em coordenadas de pista (s, d).
//   s     = distância ao longo da pista (m)
//   d     = deslocamento lateral (m), + = direita
//   yaw   = guinada relativa à pista (rad), + = nariz para a direita
// A posição 3D (pos) e a direção (heading) saem da spline.
// =============================================================
import * as THREE from 'three';
import { World } from '../core/world.js';
import { SIDEWALK } from '../world/trackPath.js';

export class Car {
  constructor(path, id = 'gato') {
    this.path = path;
    this.id = id;               // qual piloto/sprite (gato, raposa, buldogue, galinha)
    this.maxSpeed = 42;         // m/s (~150 km/h)
    this.accel = this.maxSpeed / 5;
    this.brakeForce = this.maxSpeed;
    this.decel = this.maxSpeed / 5;
    this.offRoadDecel = this.maxSpeed / 2;
    this.offRoadLimit = this.maxSpeed / 3;
    this.pos = new THREE.Vector3();
    this.heading = new THREE.Vector3();   // direção para onde o nariz aponta (mundo)
    this.up = new THREE.Vector3(0, 1, 0);
    this.frame = {};                      // amostra da pista em s (reaproveitada)
    this.reset(0, 0);
  }

  reset(s = 0, d = 0) {
    this.s = s;               // s "contínuo": não dá a volta (para contar voltas)
    this.d = d;
    this.yaw = 0;
    this.speed = 0;
    this.speedPct = 0;
    this.turbo = 1;
    this.boosting = false;
    this.drifting = false;
    this.driftDir = 0;
    this.offroad = false;
    this.crashCooldown = 0;
    // animação do sprite (squash & stretch com mola)
    this.squash = 0;
    this.squashV = 0;
    this.tilt = 0;
    this.bounce = 0;
    this.puffT = 0;
    this.events = [];         // eventos do passo ('crash', 'turboStart', 'lap') lidos pela corrida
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
    this.events.length = 0;
    const f = this.path.sample(this.s, this.frame);
    const half = f.width / 2;
    const max = this.maxSpeed;
    const speedPct = this.speed / max;

    // ---- Drift ----
    if (inp.drift && Math.abs(inp.steer) > 0.35 && speedPct > 0.35 && !this.drifting) {
      this.drifting = true;
      this.driftDir = Math.sign(inp.steer);
      this.squashV += 2.5;
    }
    if (this.drifting && (!inp.drift || speedPct < 0.25)) this.drifting = false;

    // ---- Direção: muda o deslocamento lateral; centrífuga empurra para fora ----
    const steerMul = this.drifting ? 1.5 : 1;
    const lateral = inp.steer * steerMul * 13 * Math.min(speedPct, 1.1)
                  - this.speed * this.speed * f.curvature * (this.drifting ? 0.05 : 0.11);
    this.d += lateral * dt;

    // Guinada visual (o drift mostra a lateral do carro)
    const yawT = inp.steer * 0.12 + (this.drifting ? this.driftDir * 0.55 : 0);
    this.yaw += (yawT - this.yaw) * Math.min(1, dt * 6);

    // ---- Turbo ----
    if (inp.turbo && this.turbo > 0.02 && this.speed > max * 0.1) {
      if (!this.boosting) { this.events.push('turboStart'); this.squashV -= 4.5; }
      this.boosting = true;
      this.turbo -= 0.45 * dt;
    } else this.boosting = false;
    if (this.turbo <= 0) { this.turbo = 0; this.boosting = false; }
    if (!this.boosting) this.turbo = Math.min(1, this.turbo + (this.drifting ? 0.3 : 0.04) * dt);

    // ---- Aceleração / freio / gravidade nas ladeiras ----
    const top = this.boosting ? max * 1.35 : max;
    if (this.boosting) this.speed += this.accel * 2.4 * dt;
    else if (inp.throttle > 0) this.speed += this.accel * inp.throttle * dt;
    else this.speed -= this.decel * dt;
    if (inp.brake > 0) this.speed -= this.brakeForce * inp.brake * dt;
    if (this.drifting) this.speed -= this.decel * 0.35 * dt;
    this.speed -= f.grade * 9.8 * 0.5 * dt;          // subida segura, descida embala
    if (this.speed > top) this.speed = Math.max(top, this.speed - this.decel * 2 * dt);

    // ---- Calçada freia ----
    this.offroad = Math.abs(this.d) > half;
    if (this.offroad && this.speed > this.offRoadLimit) this.speed -= this.offRoadDecel * dt;

    // ---- Obstáculos (postes, hidrantes...) registrados pelo cenário ----
    this.crashCooldown -= dt;
    if (this.crashCooldown <= 0) {
      const sNow = this.lapS;
      for (const o of World.obstacles) {
        let ds = o.s - sNow;
        if (ds > this.path.L / 2) ds -= this.path.L;
        if (ds < -this.path.L / 2) ds += this.path.L;
        if (Math.abs(ds) < o.r + 1.6 && Math.abs(o.d - this.d) < o.r + 1.1) { this.crash(o.d); break; }
      }
    }

    // ---- Mureta / parede no fim da calçada ----
    const wall = half + SIDEWALK - 1.2;
    if (Math.abs(this.d) > wall) {
      const side = Math.sign(this.d);
      this.d = side * wall;
      if (this.speed > max * 0.3 && this.crashCooldown <= 0) this.crash(side * (wall + 2));
    }

    this.speed = THREE.MathUtils.clamp(this.speed, 0, max * 1.35);
    this.speedPct = this.speed / max;

    // ---- Avança (o s contínuo cresce sem dar a volta) ----
    const before = Math.floor(this.s / this.path.L);
    this.s += this.speed * Math.cos(this.yaw * 0.5) * dt;
    // volta completa ao cruzar s = L, 2L... (a largada é em s < 0, antes da faixa)
    const after = Math.floor(this.s / this.path.L);
    if (after > before && after >= 1) this.events.push('lap');

    this.animate(dt, inp);
    this.sync();
  }

  crash(objD) {
    this.speed *= 0.3;
    this.d += (this.d > objD ? 1 : -1) * 0.6;
    this.squashV += 7;
    this.crashCooldown = 0.6;
    this.drifting = false;
    this.events.push('crash');
  }

  // Mola do squash & stretch, inclinação, quique e fumaças
  animate(dt, inp) {
    const target = this.boosting ? -0.12 : 0;
    const acc = (target - this.squash) * 260 - this.squashV * 11;
    this.squashV += acc * dt;
    this.squash = THREE.MathUtils.clamp(this.squash + this.squashV * dt, -0.35, 0.4);
    const tiltT = inp.steer * 0.05 + (this.drifting ? this.driftDir * 0.1 : 0);
    this.tilt += (tiltT - this.tilt) * Math.min(1, dt * 8);
    this.bounce = Math.abs(Math.sin(World.time * 22)) * 0.05 * this.speedPct
                + (this.offroad ? Math.random() * 0.12 * this.speedPct : 0);

    // fumaça de escapamento / derrapagem / respingos (no mundo)
    this.puffT -= dt;
    if (this.puffT <= 0) {
      this.puffT = this.boosting ? 0.03 : 0.09;
      const back = this.pos.clone().addScaledVector(this.heading, -1.6).add(new THREE.Vector3(0, 0.4, 0));
      World.fx.puff(back, { big: this.boosting, vel: this.heading.clone().multiplyScalar(this.speed * 0.6) });
    }
    if (this.drifting && Math.random() < 0.7) {
      const side = this.frame.right;
      for (const sgn of [-1, 1]) {
        const p = this.pos.clone().addScaledVector(side, sgn * 1.0).addScaledVector(this.heading, -1.2);
        World.fx.puff(p, { tire: true, vel: this.heading.clone().multiplyScalar(this.speed * 0.5) });
      }
    }
    if (this.speedPct > 0.3 && Math.random() < 0.25 + (this.offroad ? 0.5 : 0)) {
      World.fx.splash(this.pos.clone().addScaledVector(this.heading, -1.4), { vel: this.heading.clone().multiplyScalar(this.speed * 0.7) });
    }
  }

  // Piloto automático simples (testes e, no futuro, base da IA)
  autopilot(lookahead = 25) {
    const ahead = this.path.sample(this.s + lookahead, {});
    const k = ahead.curvature;
    const targetD = THREE.MathUtils.clamp(-k * 400, -ahead.width * 0.3, ahead.width * 0.3);
    const steer = THREE.MathUtils.clamp((targetD - this.d) * 0.35 + this.speed * this.speed * k * 0.012, -1, 1);
    const tight = Math.abs(k) > 0.02 && this.speedPct > 0.75;
    return { steer, throttle: tight ? 0 : 1, brake: tight ? 0.4 : 0, turbo: false, drift: false };
  }
}
