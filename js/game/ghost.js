// =============================================================
// ghost.js — Fantasma da melhor volta (modo Contra o relógio).
// Grava s, d, psi, esterço e inclinação 15 vezes por segundo e
// reproduz interpolando. A melhor volta fica salva no navegador.
// =============================================================
import * as THREE from 'three';

const HZ = 15, F = 5;                 // amostras por segundo, números por amostra
const KEY = 'rhr.fantasma.v1';

export class Ghost {
  constructor(path) {
    this.path = path;
    this.rec = [];
    this.best = null;                 // { t, data }
    this.frame = {};
    // "carro" só para desenho (os campos que o billboard lê)
    this.car = { id: 'gato', active: false, isGhost: true, pos: new THREE.Vector3(), heading: new THREE.Vector3(0, 0, -1),
      up: new THREE.Vector3(0, 1, 0), tilt: 0, squash: 0, bounce: 0, steerAngle: 0, wheelSpin: 0 };
    // o recorde só vale para esta versão da pista
    this.sig = `${path.L.toFixed(1)}/${path.sample(0, {}).width.toFixed(1)}`;
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (o && o.sig === this.sig && o.t > 0 && Array.isArray(o.data)) this.best = o;
    } catch (e) { /* sem storage */ }
  }

  startLap() { this.rec = []; }

  // chamado a cada passo com o tempo da volta atual
  record(car, t) {
    const n = this.rec.length / F;
    if (t * HZ < n || n > HZ * 300) return;
    const s = car.s - (car.lap - 1) * this.path.L;
    this.rec.push(+s.toFixed(2), +car.d.toFixed(2), +car.psi.toFixed(3), +car.steerAngle.toFixed(3), +car.tilt.toFixed(3));
  }

  // fim da volta: guarda se for recorde. Retorna true se bateu.
  finishLap(t) {
    const data = this.rec; this.rec = [];
    if (this.best && t >= this.best.t) return false;
    this.best = { sig: this.sig, t, data };
    try { localStorage.setItem(KEY, JSON.stringify(this.best)); } catch (e) { /* sem espaço */ }
    return true;
  }

  play(t) {
    const g = this.car, b = this.best;
    const n = b ? b.data.length / F : 0;
    const x = t * HZ, i = Math.floor(x);
    if (!b || i >= n - 1) { g.active = false; return; }
    const a = b.data, k = x - i, o = i * F, q = o + F;
    const mix = j => a[o + j] + (a[q + j] - a[o + j]) * k;
    let dp = a[q + 2] - a[o + 2]; dp = Math.atan2(Math.sin(dp), Math.cos(dp));
    const psi = a[o + 2] + dp * k, s = mix(0);
    const f = this.path.sample(this.path.wrap(s), this.frame);
    g.pos.copy(f.pos).addScaledVector(f.right, mix(1));
    g.heading.copy(f.fwd).multiplyScalar(Math.cos(psi)).addScaledVector(f.right, Math.sin(psi)).normalize();
    g.up.copy(f.up);
    g.steerAngle = mix(3); g.tilt = mix(4); g.wheelSpin = s / 0.5;
    g.active = true;
  }
}
