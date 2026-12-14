// =============================================================
// billboard.js — Carro 2D dentro do mundo 3D (VERSÃO INICIAL).
// Um plano que sempre encara a câmera (gira só em torno do "up"),
// com a arte desenhada à mão e os 3 quadros de line boil.
// O agente de sprites vai trocar por 8 direções (5 vistas + espelho)
// escolhidas pelo ângulo entre a câmera e a direção do carro.
// =============================================================
import * as THREE from 'three';
import { World } from '../core/world.js';

export class CarBillboard {
  constructor(car) {
    this.car = car;
    const frames = Art.img.car[0];   // vista traseira da Etapa 1 (460x460)
    this.textures = frames.map(cv => {
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
    this.width = 3.4;                 // metros
    this.material = new THREE.MeshBasicMaterial({ map: this.textures[0], transparent: true, alphaTest: 0.05, fog: true, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5 - 10 / 460, 0);  // âncora no chão
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.renderOrder = 10;
    World.scene.add(this.mesh);
  }

  update(camera) {
    const c = this.car;
    this.material.map = this.textures[World.boil % this.textures.length];
    this.mesh.position.copy(c.pos).addScaledVector(c.up, c.bounce);
    // encara a câmera girando só no eixo vertical
    const dx = camera.position.x - c.pos.x, dz = camera.position.z - c.pos.z;
    this.mesh.rotation.set(0, Math.atan2(dx, dz), 0);
    this.mesh.rotateZ(-c.tilt);
    const sx = this.width * (1 + c.squash), sy = this.width * (1 - c.squash);
    this.mesh.scale.set(sx, sy, 1);
  }
}
