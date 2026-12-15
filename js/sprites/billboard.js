// =============================================================
// billboard.js — Carro 2D dentro do mundo 3D.
//
// • 8 direções: 5 vistas desenhadas (carArt.js) + 3 espelhadas por
//   UV invertido. A vista sai do ângulo entre o vetor câmera→carro e
//   car.heading (com histerese para não piscar na fronteira).
// • Plano "cilíndrico": gira em torno do car.up e se inclina um
//   pouco para a câmera; face da frente sempre para a câmera
//   (nada de DoubleSide). Âncora no chão.
// • Squash & stretch (car.squash), inclinação (car.tilt), quique
//   (car.bounce); volante/braços reagem à direção (células backL/R);
//   chapéu voa no turbo (célula backBoost).
// • Ideia nº 72: ao trocar de vista, o sprite "estica e assenta"
//   (pulso de squash de 0,18 s).
// • Sombra arredondada no asfalto (1 draw call).
// • Profundidade "puxada" para a câmera no shader: as rodas mais
//   próximas, desenhadas abaixo da linha do chão (a arte é vista
//   um pouco de cima), não afundam no asfalto.
// Draw calls: 2 (sprite + sombra).
// =============================================================
import * as THREE from 'three';
import { World } from '../core/world.js';
import { CarArt, CELLS } from './carArt.js';

const DEG = Math.PI / 180;
// fronteiras entre vistas (graus) e histerese
const BOUNDS = [22.5, 67.5, 112.5, 157.5];
const HYST = 6;
const PULL = 1.8;             // m que a profundidade do sprite é puxada para a câmera
const LEAN = 0.35;            // quanto o plano se inclina para a câmera (0 = vertical)
const SWAP_T = 0.18;          // duração do pulso ao trocar de vista (s)

// Textura da sombra (gerada uma vez)
let _shadowTex = null;
function shadowTexture() {
  if (_shadowTex) return _shadowTex;
  const cv = Util.makeCanvas(128, 128);
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.75)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.6)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  _shadowTex = new THREE.CanvasTexture(cv);
  _shadowTex.colorSpace = THREE.SRGBColorSpace;
  return _shadowTex;
}

// Puxa o vértice ao longo do raio da câmera (a posição na tela não muda)
function addDepthPull(mat, pull) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPull = { value: pull };
    sh.vertexShader = 'uniform float uPull;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
       float _len = length(mvPosition.xyz);
       mvPosition.xyz *= max(0.05, 1.0 - uPull / max(_len, 0.001));
       gl_Position = projectionMatrix * mvPosition;`);
  };
  mat.customProgramCacheKey = () => 'rhr-pull-' + pull;
}

export class CarBillboard {
  constructor(car) {
    this.car = car;
    this.atlas = CarArt.get(car.id || 'gato');
    const A = this.atlas;
    // Clones das 3 texturas (mesma imagem na GPU) para ter UV próprio por carro
    this.textures = A.textures.map(t => { const k = t.clone(); k.needsUpdate = true; return k; });
    this.width = A.cellW / A.pxPerM;            // ~6,1 m de célula (carro ≈ 3,4 m)
    this.height = A.cellH / A.pxPerM;

    this.material = new THREE.MeshBasicMaterial({
      map: this.textures[0], transparent: false, alphaTest: 0.08,
      alphaToCoverage: true, fog: true, side: THREE.FrontSide,
    });
    addDepthPull(this.material, PULL);
    const geo = new THREE.PlaneGeometry(1, 1);
    // âncora: a linha do chão da arte (originY) fica em y = 0
    geo.translate(0, 0.5 - (A.cellH - A.originY) / A.cellH, 0);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
    World.scene.add(this.mesh);

    // Sombra no asfalto
    const sgeo = new THREE.PlaneGeometry(1, 1);
    sgeo.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexture(), transparent: true, depthWrite: false, fog: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    this.shadow = new THREE.Mesh(sgeo, this.shadowMat);
    this.shadow.renderOrder = 9;
    World.scene.add(this.shadow);

    // estado
    this.sector = 0;          // 0 back .. 4 front
    this.mirror = false;
    this.cell = -1;
    this.swapT = SWAP_T;      // pulso da ideia 72 (SWAP_T = parado)
    this.lastTime = World.time;
    this.viewName = 'back';

    // temporários (sem alocação por quadro)
    this._v = new THREE.Vector3(); this._r = new THREE.Vector3();
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._z = new THREE.Vector3();
    this._n = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion();
  }

  // Ângulo (graus, com sinal) da câmera em relação ao carro: 0 = atrás,
  // ±180 = frente, negativo = câmera do lado direito do carro.
  viewAngle(camera) {
    const c = this.car;
    const v = this._v.subVectors(c.pos, camera.position);
    const r = this._r.crossVectors(c.heading, c.up);
    return Math.atan2(v.dot(r), v.dot(c.heading)) / DEG;
  }

  pickSector(absA) {
    let s = this.sector;
    // sobe/desce de setor só quando passa da fronteira + histerese
    while (s < 4 && absA > BOUNDS[s] + HYST) s++;
    while (s > 0 && absA < BOUNDS[s - 1] - HYST) s--;
    return s;
  }

  update(camera) {
    try { this._update(camera); } catch (e) {
      if (!this._warned) { this._warned = true; console.error('[billboard]', e); }
    }
  }

  _update(camera) {
    const c = this.car, A = this.atlas;
    let dt = World.time - this.lastTime; this.lastTime = World.time;
    dt = Math.min(Math.max(dt, 0), 0.1);

    // ---- Vista (8 direções) ----
    const a = this.viewAngle(camera);
    const sector = this.pickSector(Math.abs(a));
    const mirror = sector > 0 && sector < 4 && a > 0;
    if (sector !== this.sector || (mirror !== this.mirror && sector !== 0 && sector !== 4)) this.swapT = 0;
    this.sector = sector; this.mirror = mirror;

    let name = ['back', 'back34', 'side', 'front34', 'front'][sector];
    if (sector === 0) {
      const steer = c.drifting ? c.driftDir : THREE.MathUtils.clamp((c.tilt || 0) / 0.05, -1, 1);
      if (c.boosting) name = 'backBoost';
      else {
        // histerese: entra em 0,45 e só sai abaixo de 0,25 (não pisca)
        const was = this.viewName;
        if (steer > 0.45 || (was === 'backR' && steer > 0.25)) name = 'backR';
        else if (steer < -0.45 || (was === 'backL' && steer < -0.25)) name = 'backL';
      }
    }
    this.viewName = name;
    const cell = CELLS[name];
    const tex = this.textures[World.boil % this.textures.length];
    if (cell !== this.cell || this.material.map !== tex || tex.userData.mir !== mirror || tex.userData.cell !== cell) {
      this.cell = cell;
      const col = cell % A.cols, row = Math.floor(cell / A.cols);
      for (const t of this.textures) {
        t.repeat.set((mirror ? -1 : 1) / A.cols, 1 / A.rows);
        t.offset.set((col + (mirror ? 1 : 0)) / A.cols, 1 - (row + 1) / A.rows);
        t.userData.mir = mirror; t.userData.cell = cell;
      }
      this.material.map = tex;
    }

    // ---- Orientação: gira em torno de up e inclina para a câmera ----
    const up = c.up;
    const z = this._z.subVectors(camera.position, c.pos);
    const full = this._n.copy(z).normalize();
    z.addScaledVector(up, -z.dot(up));
    if (z.lengthSq() < 1e-6) z.copy(c.heading).negate();
    z.normalize().lerp(full, LEAN).normalize();
    const y = this._y.copy(up).addScaledVector(z, -up.dot(z)).normalize();
    const x = this._x.crossVectors(y, z).normalize();
    this._m.makeBasis(x, y, z);
    this.mesh.quaternion.setFromRotationMatrix(this._m);
    // inclinação lateral do carro: aparece inteira de trás, invertida de frente
    this.mesh.rotateZ(-(c.tilt || 0) * Math.cos(a * DEG));

    this.mesh.position.copy(c.pos).addScaledVector(up, (c.bounce || 0) + 0.02);

    // ---- Escala: squash & stretch + pulso da troca de vista ----
    let px = 1, py = 1;
    if (this.swapT < SWAP_T) {
      this.swapT += dt;
      const t = Math.min(1, this.swapT / SWAP_T);
      const k = Math.sin(Math.PI * t) * (1 - t * 0.5);
      px = 1 - 0.25 * k; py = 1 + 0.12 * k;
    }
    const sq = c.squash || 0;
    this.mesh.scale.set(this.width * (1 + sq) * px, this.height * (1 - sq) * py, 1);

    // ---- Sombra (alinhada ao carro, encolhe quando quica) ----
    const r = this._r.crossVectors(c.heading, up).normalize();
    this._m.makeBasis(r, up, this._v.copy(c.heading).negate());
    this.shadow.quaternion.setFromRotationMatrix(this._m);
    this.shadow.position.copy(c.pos).addScaledVector(up, 0.04);
    const shrink = 1 - Math.min(0.3, (c.bounce || 0) * 2);
    this.shadow.scale.set(3.3 * (1 + sq * 0.5) * shrink, 1, 5.4 * shrink);
  }
}
