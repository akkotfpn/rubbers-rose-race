// =============================================================
// camera.js — Câmera de perseguição (VERSÃO INICIAL do núcleo).
// Fica atrás e acima do carro, seguindo a própria pista (assim
// nunca entra em prédios). O agente de câmera vai refinar: mola,
// inclinação nas curvas inclinadas, FOV no turbo, tremor.
// =============================================================
import * as THREE from 'three';

export class CameraRig {
  constructor(camera, path) {
    this.camera = camera;
    this.path = path;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.first = true;
  }

  update(car, dt, opts = {}) {
    const back = 8.5, height = 3.6;
    const want = this.path.toWorld(car.s - back, car.d * 0.75, height);
    const look = car.pos.clone().addScaledVector(car.up, 1.4).addScaledVector(car.heading, 6);
    const k = this.first ? 1 : 1 - Math.exp(-dt * 8);
    this.first = false;
    this.pos.lerp(want, k);
    this.look.lerp(look, this.first ? 1 : 1 - Math.exp(-dt * 12));
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  snap() { this.first = true; }
}
