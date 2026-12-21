// =============================================================
// billboard.js — Carro 2D dentro do mundo 3D.
//
// • 8 direções: 5 vistas desenhadas (carArt.js) + 3 espelhadas por
//   UV invertido. A vista sai do ângulo entre o vetor câmera→carro e
//   car.heading (com histerese para não piscar na fronteira).
// • Plano "cilíndrico": gira em torno do car.up e se inclina um
//   pouco para a câmera; face da frente sempre para a câmera
//   (nada de DoubleSide). Âncora no chão.
// • Squash & stretch (car.squash), inclinação (car.tilt), quique (car.bounce).
// • Ideia nº 72: ao trocar de vista, o sprite "estica e assenta"
//   (pulso de squash de 0,18 s).
// • Sombra arredondada no asfalto (1 draw call).
// • Profundidade "puxada" para a câmera no shader: as rodas mais
//   próximas, desenhadas abaixo da linha do chão (a arte é vista
//   um pouco de cima), não afundam no asfalto.
// • Rodas, esterço, inclinação do piloto e lanternas: no shader do
//   sprite (SPRITE_FRAG), sobre a própria imagem. 2 draw calls por carro.
// =============================================================
import * as THREE from 'three';
import { World } from '../core/world.js';
import { CarArt, VIEWS, CELL_W, CELL_H, ORIGIN_Y, PX_PER_M, COLS, ROWS } from './carArt.js';

const DEG = Math.PI / 180;
// fronteiras entre vistas (graus) e histerese
const BOUNDS = [22.5, 67.5, 112.5, 157.5];
// rivais ao lado do jogador continuam de costas por mais tempo (a troca
// cedo demais parecia que eles estavam atravessando a pista)
const BOUNDS_RIVAL = [36, 70, 112.5, 157.5];
const HYST = 6;
const PULL = 1.8;             // m que a profundidade do sprite é puxada para a câmera
const LEAN = 0.35;            // quanto o plano se inclina para a câmera (0 = vertical)
const SWAP_T = 0.18;          // duração do pulso ao trocar de vista (s)

// ---- Shader do sprite: escolhe a célula, deforma as rodas da frente
// (esterço), gira marcas nos pneus, inclina o piloto, "ferve" o traço e
// acende as lanternas. Trabalha em px da célula (y para baixo). ----
const SPRITE_PARS = `
  uniform vec2 uCell; uniform float uMirror, uSteer, uSpin, uLean, uBoil, uBrake, uType;
  uniform vec4 uRear, uFront, uSA, uSB; uniform vec4 uTail;
  const vec2 CS = vec2(${CELL_W}.0, ${CELL_H}.0);
  vec4 cellTex(vec2 q) {
    if (q.x < 1.0 || q.y < 1.0 || q.x > CS.x - 1.0 || q.y > CS.y - 1.0) return vec4(0.0);
    vec2 a = (uCell * CS + q) / (CS * vec2(${COLS}.0, ${ROWS}.0));
    return texture2D(map, vec2(a.x, 1.0 - a.y));
  }
  // estreita/alarga a região da roda sem abrir buracos em volta
  float warpX(vec2 q, vec4 w, float k, float shear) {
    float t = (q.x - w.x) / w.z, v = (q.y - w.y) / w.w;
    float a = abs(t), lim = 1.45;
    float m = a < k ? a / k : 1.0 + (a - k) * (lim - 1.0) / (lim - k);
    float f = (1.0 - smoothstep(1.0, lim, a)) * smoothstep(-0.95, -0.45, v);
    return (a < lim ? mix(t, sign(t) * m, smoothstep(-0.95, -0.45, v)) - t : 0.0) * w.z - shear * v * w.z * f;
  }
  // marcas girando na faixa branca do pneu
  float ticks(vec2 q, vec4 w) {
    if (w.z < 1.0) return 0.0;
    vec2 p = (q - w.xy) / w.zw; float r = length(p);
    float an = mod(atan(p.y, p.x) - uSpin, 2.0944) - 1.0472;
    return step(0.66, r) * step(r, 0.88) * (1.0 - smoothstep(0.05, 0.09, abs(an) * r));
  }
  float tread(vec2 q, vec4 w) {
    vec2 p = (q - w.xy) / w.zw;
    if (w.z < 1.0 || abs(p.x) > 1.0 || abs(p.y) > 1.0) return 0.0;
    return step(fract(q.y / 15.0 + uSpin * 1.6 * uType), 0.2);
  }
`;
const SPRITE_FRAG = `
  vec2 q = vec2(vMapUv.x, 1.0 - vMapUv.y) * CS;
  if (uMirror > 0.5) q.x = CS.x - q.x;
  q += 0.8 * vec2(sin(q.y * 0.05 + uBoil * 2.1), sin(q.x * 0.05 + uBoil * 4.2));
  q.x -= uLean * pow(max(0.0, 330.0 - q.y) / 330.0, 1.5) * 60.0;
  vec2 q0 = q;
  if (uFront.z > 1.0) q.x += warpX(q0, uFront, uSteer, 0.0);
  if (uType < 0.0) { float k = 1.0 + abs(uSteer) * 0.3; q.x += warpX(q0, uSA, k, uSteer) + warpX(q0, uSB, k, uSteer); }
  vec4 tx = cellTex(q);
  float white = smoothstep(0.35, 0.6, tx.g);
  float mark = max(max(ticks(q, uRear), ticks(q, uFront)), max(tread(q, uSA), tread(q, uSB)));
  tx.rgb = mix(tx.rgb, vec3(0.05), mark * white * 0.8);
  // luz de contorno: filete claro em volta (separa o carro preto da noite)
  float rim = max(max(cellTex(q + vec2(3.0, 0.0)).a, cellTex(q - vec2(3.0, 0.0)).a), cellTex(q + vec2(0.0, 3.0)).a);
  if (tx.a < 0.5 && rim > 0.5) tx = vec4(vec3(0.32), 1.0);
  else if (tx.a >= 0.5) tx.a = max(tx.a, 0.99);
  if (uBrake > 0.01) {
    float dl = min(distance(q, uTail.xy), distance(q, uTail.zw));
    tx.rgb = mix(tx.rgb, vec3(1.0), uBrake * (1.0 - smoothstep(12.0, 30.0, dl)));
  }
  diffuseColor *= tx;
`;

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

// Material do sprite: MeshBasic (névoa e cor) + os trechos acima, e o
// vértice "puxado" para a câmera (a posição na tela não muda)
function spriteMaterial(texture, ghost) {
  const v4 = () => ({ value: new THREE.Vector4() });
  const u = { uPull: { value: PULL }, uCell: { value: new THREE.Vector2() }, uMirror: { value: 0 }, uSteer: { value: 1 },
    uSpin: { value: 0 }, uLean: { value: 0 }, uBoil: { value: 0 }, uBrake: { value: 0 }, uType: { value: 1 },
    uRear: v4(), uFront: v4(), uSA: v4(), uSB: v4(), uTail: v4() };
  const mat = new THREE.MeshBasicMaterial(ghost
    ? { map: texture, transparent: true, opacity: 0.38, depthWrite: false, fog: true }
    : { map: texture, alphaTest: 0.5, alphaToCoverage: true, fog: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'uniform float uPull;\n' + sh.vertexShader.replace('#include <project_vertex>',
      `#include <project_vertex>
       float _len = length(mvPosition.xyz);
       mvPosition.xyz *= max(0.05, 1.0 - uPull / max(_len, 0.001));
       gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + SPRITE_PARS)
      .replace('#include <map_fragment>', SPRITE_FRAG);
  };
  mat.customProgramCacheKey = () => 'rhr-sprite';
  return { mat, u };
}

const V0 = [0, 0, 0, 0];

export class CarBillboard {
  constructor(car) {
    this.car = car;
    this.width = CELL_W / PX_PER_M;
    this.height = CELL_H / PX_PER_M;
    const { mat, u } = spriteMaterial(CarArt.get(car.id).texture, car.isGhost);
    this.material = mat; this.u = u;
    const geo = new THREE.PlaneGeometry(1, 1);
    // âncora: a linha do chão da arte fica em y = 0
    geo.translate(0, 0.5 - (CELL_H - ORIGIN_Y) / CELL_H, 0);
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
    this.lean = 0;
    this.swapT = SWAP_T;      // pulso da ideia 72 (SWAP_T = parado)
    this.lastTime = World.time;

    // temporários (sem alocação por quadro)
    this._v = new THREE.Vector3(); this._r = new THREE.Vector3();
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._z = new THREE.Vector3();
    this._n = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion();
  }

  // Ângulo (graus, com sinal) da câmera em relação ao carro: 0 = atrás,
  // ±180 = frente, negativo = câmera do lado direito do carro.
  // Passa para o shader a vista atual e o movimento das rodas
  updateView(sector, mirror, dt) {
    const c = this.car, u = this.u, V = VIEWS[sector];
    u.uCell.value.set(sector % COLS, Math.floor(sector / COLS));
    u.uMirror.value = mirror ? 1 : 0;
    u.uBoil.value = World.boil;
    u.uRear.value.fromArray(V.rear || V0); u.uFront.value.fromArray(V.front || V0);
    u.uSA.value.fromArray(V.strips ? V.strips[0] : V0); u.uSB.value.fromArray(V.strips ? V.strips[1] : V0);
    u.uTail.value.fromArray(V.tail ? V.tail.flat() : V0);
    // esterço visível (exagerado 1,8× — desenho animado)
    const st = THREE.MathUtils.clamp((c.steerAngle || 0) * 1.8, -0.7, 0.7) * (mirror ? -1 : 1);
    if (V.front) {      // face da roda: larga/estreita conforme o ângulo com a câmera
      const th = sector * 45 * DEG;
      u.uSteer.value = THREE.MathUtils.clamp(Math.abs(Math.sin(th + st)) / Math.sin(th), 0.62, 1.32);
    } else u.uSteer.value = V.steers ? st : 0;
    u.uType.value = V.steers ? -1 : 1;
    u.uSpin.value = (c.wheelSpin || 0) % (Math.PI * 200);
    // o piloto se inclina para dentro da curva (só de trás e de frente)
    const lean = THREE.MathUtils.clamp((c.steerAngle || 0) * 1.6 + (c.drifting ? c.driftDir * 0.25 : 0), -0.6, 0.6);
    this.lean += (lean * Math.cos(sector * 45 * DEG) * (mirror ? -1 : 1) - this.lean) * Math.min(1, dt * 8);
    u.uLean.value = this.lean;
    const b = V.tail && c.braking ? 1 : 0;
    u.uBrake.value += (b - u.uBrake.value) * Math.min(1, dt * 14);
  }

  viewAngle(camera) {
    const c = this.car;
    const v = this._v.subVectors(c.pos, camera.position);
    const r = this._r.crossVectors(c.heading, c.up);
    return Math.atan2(v.dot(r), v.dot(c.heading)) / DEG;
  }

  pickSector(absA) {
    let s = this.sector;
    const B = this.car.driver ? BOUNDS_RIVAL : BOUNDS;
    // sobe/desce de setor só quando passa da fronteira + histerese
    while (s < 4 && absA > B[s] + HYST) s++;
    while (s > 0 && absA < B[s - 1] - HYST) s--;
    return s;
  }

  update(camera) {
    try { this._update(camera); } catch (e) {
      if (!this._warned) { this._warned = true; console.error('[billboard]', e); }
    }
  }

  _update(camera) {
    const c = this.car;
    // só desenha quem está na corrida; quem acabou de voltar à pista pisca
    const vis = c.active !== false && !(c.ghostT > 0 && Math.floor(c.ghostT * 10) % 2);
    this.mesh.visible = vis; this.shadow.visible = vis && !c.isGhost;
    if (!vis) return;
    let dt = World.time - this.lastTime; this.lastTime = World.time;
    dt = Math.min(Math.max(dt, 0), 0.1);

    // ---- Vista (8 direções) ----
    const a = this.viewAngle(camera);
    const sector = this.pickSector(Math.abs(a));
    const mirror = sector > 0 && sector < 4 && a > 0;
    if (sector !== this.sector || (mirror !== this.mirror && sector !== 0 && sector !== 4)) this.swapT = 0;
    this.sector = sector; this.mirror = mirror;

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

    this.updateView(sector, mirror, dt);

    // ---- Sombra (alinhada ao carro, encolhe quando quica) ----
    const r = this._r.crossVectors(c.heading, up).normalize();
    this._m.makeBasis(r, up, this._v.copy(c.heading).negate());
    this.shadow.quaternion.setFromRotationMatrix(this._m);
    this.shadow.position.copy(c.pos).addScaledVector(up, 0.04);
    const shrink = 1 - Math.min(0.3, (c.bounce || 0) * 2);
    this.shadow.scale.set(3.3 * (1 + sq * 0.5) * shrink, 1, 5.4 * shrink);
  }
}
