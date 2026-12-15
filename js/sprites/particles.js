// =============================================================
// particles.js — Partículas 2D de desenho animado no mundo 3D.
//   World.fx.puff(pos, {big, tire, vel})  fumaça "nuvem-bigode" (ideia nº 66)
//   World.fx.stars(pos)                   estrelinhas de batida + gag pós-colisão
//                                          (estrelas e passarinhos girando sobre a
//                                          cabeça do piloto — ideia nº 100)
//   World.fx.splash(pos, {vel})           gotas d'água / coroa de respingo
//
// UM único draw call: quads instanciados (InstancedBufferGeometry) com
// atlas desenhado pelo Pen (4x4 células, 3 quadros de line boil),
// virados para a câmera no shader. Pool fixo (sem alocação por quadro),
// lista compacta (instanceCount = vivas). Sem mistura alfa: recorte com
// alphaToCoverage (bordas suaves com o MSAA, sem contorno retangular no
// pós de profundidade). As partículas somem encolhendo, como no desenho.
// =============================================================
import * as THREE from 'three';
import { boilTextures } from '../core/toon.js';

const MAX = 600;
const ACOLS = 4;
const PULL = 1.8;          // mesma "puxada" de profundidade do sprite do carro
// células do atlas
const C_PUFF = 0, C_PUFF_DARK = 3, C_STAR = 4, C_SPARK = 5, C_DROP = 6, C_CROWN = 7, C_BIRD = 8;
// tipos
const K_PUFF = 0, K_BURST = 1, K_DROP = 2, K_ORBIT = 3, K_CROWN = 4;

// ---- Arte do atlas (células de 128 px) ----
function drawAtlas(c, p) {
  const cell = (k, fn) => { c.save(); c.translate((k % ACOLS) * 128 + 64, Math.floor(k / ACOLS) * 128 + 64); fn(); c.restore(); };
  // Fumaça: bolinhas desiguais com um só contorno (traço grosso antes, recheio depois)
  const puff = (k, fill, seed) => cell(k, () => {
    const r = Util.rng(seed);
    const blobs = [[0, 6, 30]];
    for (let i = 0; i < 4; i++) {
      const a = r() * Math.PI * 2, d = 14 + r() * 12;
      blobs.push([Math.cos(a) * d, Math.sin(a) * d * 0.8, 13 + r() * 13]);
    }
    for (const [x, y, rr] of blobs) p.circle(x, y, rr).paint(null, 10);
    for (const [x, y, rr] of blobs) p.circle(x, y, rr).paint(fill, 0);
    p.smooth([[-14, -12], [-4, -20], [8, -18]]).paint(null, 3, '#fff');   // brilho
  });
  puff(0, '#d6d6d6', 3); puff(1, '#cbcbcb', 7); puff(2, '#e0e0e0', 13);
  puff(3, '#6e6e6e', 21);
  // Estrela de 5 pontas com carinha
  cell(C_STAR, () => {
    const pts = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 22 : 52; pts.push([Math.cos(a) * rr, Math.sin(a) * rr + 4]); }
    p.poly(pts, 18).paint('#f4f4f4', 6);
    p.ellipse(-8, 2, 3.5, 6).paint('#111', 0); p.ellipse(8, 2, 3.5, 6).paint('#111', 0);
  });
  // Brilho de 4 pontas
  cell(C_SPARK, () => {
    p.poly([[0, -50], [10, -10], [50, 0], [10, 10], [0, 50], [-10, 10], [-50, 0], [-10, -10]], 14).paint('#fafafa', 5);
  });
  // Gota
  cell(C_DROP, () => {
    p.smooth([[0, -48], [18, -6], [22, 18], [0, 40], [-22, 18], [-18, -6]], true).paint('#d0d0d0', 6);
    p.smooth([[-8, 4], [-10, 18]]).paint(null, 4, '#fff');
  });
  // Coroa de respingo
  cell(C_CROWN, () => {
    p.smooth([[-50, 30], [-40, -6], [-28, 18], [-14, -34], [0, 14], [14, -34], [28, 18], [40, -6], [50, 30]]).paint(null, 12);
    p.smooth([[-50, 30], [-40, -6], [-28, 18], [-14, -34], [0, 14], [14, -34], [28, 18], [40, -6], [50, 30]]).paint(null, 5, '#d8d8d8');
    p.ellipse(0, 32, 52, 10).paint('#bdbdbd', 5);
  });
  // Passarinho tonto
  cell(C_BIRD, () => {
    p.ellipse(0, 8, 30, 24).paint('#efefef', 5);                       // corpo
    p.circle(22, -14, 16).paint('#efefef', 5);                         // cabeça
    p.poly([[34, -16], [52, -10], [34, -6]]).paint('#888', 3);         // bico
    p.smooth([[-6, 0], [-30, -30], [-10, -8]], true).paint('#cfcfcf', 4); // asa
    p.line([[18, -18], [24, -12]]).paint(null, 3); p.line([[24, -18], [18, -12]]).paint(null, 3); // olho em X
    p.line([[-6, 30], [-8, 44]]).paint(null, 3); p.line([[8, 30], [10, 44]]).paint(null, 3);
  });
}

const VERT = /* glsl */`
  attribute vec3 iPos;
  attribute vec4 iData;     // tamanho (m), rotação, célula, tom
  uniform float uCols, uPull;
  varying vec2 vUv;
  varying float vShade;
  varying float vFog;
  void main() {
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    float c = cos(iData.y), s = sin(iData.y);
    vec2 q = position.xy * iData.x;
    mv.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    vFog = -mv.z;
    float L = length(mv.xyz);
    mv.xyz *= max(0.05, 1.0 - uPull / max(L, 0.001));
    gl_Position = projectionMatrix * mv;
    float col = mod(iData.z, uCols), row = floor(iData.z / uCols);
    vUv = vec2((uv.x + col) / uCols, (uv.y + (uCols - 1.0 - row)) / uCols);
    vShade = iData.w;
  }`;
const FRAG = /* glsl */`
  uniform sampler2D map;
  uniform vec3 fogColor;
  uniform float fogNear, fogFar;
  varying vec2 vUv;
  varying float vShade;
  varying float vFog;
  void main() {
    vec4 t = texture2D(map, vUv);
    if (t.a < 0.08) discard;
    vec3 col = t.rgb * vShade;
    col = mix(col, fogColor, smoothstep(fogNear, fogFar, vFog));
    gl_FragColor = vec4(col, t.a);
    #include <colorspace_fragment>
  }`;

export function build(World) {
  // ---- Pool (arrays planos) ----
  const P = new Float32Array(MAX * 3), V = new Float32Array(MAX * 3);
  const age = new Float32Array(MAX), life = new Float32Array(MAX), size = new Float32Array(MAX);
  const rot = new Float32Array(MAX), rotV = new Float32Array(MAX), cellA = new Float32Array(MAX);
  const shade = new Float32Array(MAX), grav = new Float32Array(MAX), drag = new Float32Array(MAX);
  const kind = new Uint8Array(MAX);
  const orbitCar = new Array(MAX).fill(null);
  let n = 0;

  // ---- Malha instanciada ----
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const aData = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', aPos);
  geo.setAttribute('iData', aData);
  geo.instanceCount = 0;

  const maps = boilTextures(512, 512, (c, p) => drawAtlas(c, p), { amp: 1.4, seed: 77 });
  const fog = World.scene.fog;
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: {
      map: { value: maps[0] }, uCols: { value: ACOLS }, uPull: { value: PULL },
      fogColor: { value: fog ? fog.color : new THREE.Color(0) },
      fogNear: { value: fog ? fog.near : 1e6 }, fogFar: { value: fog ? fog.far : 2e6 },
    },
    alphaToCoverage: true, transparent: false, depthWrite: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  World.scene.add(mesh);
  World.particles = { mesh, get count() { return n; } };

  // ---- Criação ----
  function spawn(x, y, z, vx, vy, vz, k, cell, sz, lf) {
    if (n >= MAX) return -1;
    const i = n++;
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    V[i * 3] = vx; V[i * 3 + 1] = vy; V[i * 3 + 2] = vz;
    kind[i] = k; cellA[i] = cell; size[i] = sz; life[i] = lf; age[i] = 0;
    rot[i] = Math.random() * 6.28; rotV[i] = (Math.random() - 0.5) * 2;
    shade[i] = 1; grav[i] = 0; drag[i] = 0; orbitCar[i] = null;
    return i;
  }
  function kill(i) {
    const j = --n;
    if (i === j) { orbitCar[j] = null; return; }
    P[i * 3] = P[j * 3]; P[i * 3 + 1] = P[j * 3 + 1]; P[i * 3 + 2] = P[j * 3 + 2];
    V[i * 3] = V[j * 3]; V[i * 3 + 1] = V[j * 3 + 1]; V[i * 3 + 2] = V[j * 3 + 2];
    age[i] = age[j]; life[i] = life[j]; size[i] = size[j]; rot[i] = rot[j]; rotV[i] = rotV[j];
    cellA[i] = cellA[j]; shade[i] = shade[j]; grav[i] = grav[j]; drag[i] = drag[j]; kind[i] = kind[j];
    orbitCar[i] = orbitCar[j]; orbitCar[j] = null;
  }
  const rnd = (a) => (Math.random() * 2 - 1) * a;

  World.fx.puff = (pos, o = {}) => {
    if (!pos) return;
    const v = o.vel;
    const vx = v ? v.x * 0.35 : 0, vy = v ? v.y * 0.35 : 0, vz = v ? v.z * 0.35 : 0;
    let cell, sz, lf;
    if (o.tire) { cell = C_PUFF_DARK; sz = 1.2 + Math.random() * 0.4; lf = 0.75; }
    else if (o.big) { cell = C_PUFF + (Math.random() * 3 | 0); sz = 1.4 + Math.random() * 0.4; lf = 0.7; }
    else { cell = C_PUFF + (Math.random() * 3 | 0); sz = 0.75 + Math.random() * 0.3; lf = 0.6; }
    const i = spawn(pos.x, pos.y + (o.tire ? 0.25 : 0), pos.z, vx + rnd(0.6), vy + 0.9 + Math.random() * 0.6, vz + rnd(0.6), K_PUFF, cell, sz, lf);
    if (i >= 0) { drag[i] = 2.5; shade[i] = 0.85 + Math.random() * 0.15; }
  };

  World.fx.splash = (pos, o = {}) => {
    if (!pos) return;
    const v = o.vel;
    for (let k = 0; k < 3; k++) {
      const i = spawn(pos.x + rnd(0.6), pos.y + 0.1, pos.z + rnd(0.6),
        (v ? v.x * 0.25 : 0) + rnd(1.6), 2.4 + Math.random() * 2.2, (v ? v.z * 0.25 : 0) + rnd(1.6),
        K_DROP, C_DROP, 0.26 + Math.random() * 0.16, 0.45 + Math.random() * 0.15);
      if (i >= 0) { grav[i] = 14; rot[i] = 0; rotV[i] = 0; shade[i] = 0.9; }
    }
    if (Math.random() < 0.3) {
      const i = spawn(pos.x, pos.y + 0.25, pos.z, 0, 0, 0, K_CROWN, C_CROWN, 0.65, 0.25);
      if (i >= 0) { rot[i] = 0; rotV[i] = 0; }
    }
  };

  // Faíscas do drift (kart). level 1 = poucas e cinzas, 2 = brancas,
  // 3 = muitas, grandes, com estrelinhas (o "roxo" do preto e branco).
  World.fx.sparks = (pos, o = {}) => {
    if (!pos) return;
    const lv = o.level || 1, v = o.vel;
    const count = lv === 3 ? 3 : lv === 2 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const star = lv === 3 && Math.random() < 0.35;
      const i = spawn(pos.x + rnd(0.2), pos.y + 0.15, pos.z + rnd(0.2),
        (v ? v.x * 0.3 : 0) + rnd(3), 1.5 + Math.random() * 2.5, (v ? v.z * 0.3 : 0) + rnd(3),
        K_BURST, star ? C_STAR : C_SPARK, (0.22 + 0.1 * lv) * (0.8 + Math.random() * 0.4), 0.22 + 0.06 * lv);
      if (i >= 0) { grav[i] = 10; drag[i] = 2; rotV[i] = rnd(10); shade[i] = lv === 1 ? 0.6 : 1; }
    }
  };

  // carro mais próximo (para a gag de estrelas seguir a cabeça do piloto)
  function nearestCar(pos) {
    const cars = World.cars && World.cars.length ? World.cars : (World.race && World.race.player ? [World.race.player] : []);
    let best = null, bd = 64;
    for (const c of cars) { const d = c.pos.distanceToSquared(pos); if (d < bd) { bd = d; best = c; } }
    return best;
  }

  World.fx.stars = (pos, o = {}) => {
    if (!pos) return;
    // estouro: estrelinhas e brilhos voando para fora
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      const i = spawn(pos.x, pos.y, pos.z, Math.cos(a) * 4.5, 3 + Math.random() * 2, Math.sin(a) * 4.5,
        K_BURST, k % 2 ? C_SPARK : C_STAR, 0.55 + Math.random() * 0.25, 0.7);
      if (i >= 0) { grav[i] = 9; drag[i] = 1.2; rotV[i] = rnd(8); }
    }
    // gag (ideia 100): 4 estrelas + 2 passarinhos rodando sobre a cabeça
    const car = o.car || nearestCar(pos);
    if (!car) return;
    for (let i = 0; i < n; i++) if (kind[i] === K_ORBIT && orbitCar[i] === car) { life[i] = Math.max(life[i], age[i] + 1.8); }
    let has = false;
    for (let i = 0; i < n; i++) if (kind[i] === K_ORBIT && orbitCar[i] === car) { has = true; break; }
    if (has) return;
    for (let k = 0; k < 6; k++) {
      const bird = k >= 4;
      const i = spawn(0, 0, 0, 0, 0, 0, K_ORBIT, bird ? C_BIRD : C_STAR, bird ? 0.55 : 0.42, 2.0);
      if (i < 0) break;
      orbitCar[i] = car;
      V[i * 3] = k / 6 * Math.PI * 2;      // fase da órbita (reaproveita V)
      rotV[i] = bird ? 0 : 3;
      rot[i] = 0;
    }
  };

  // ---- Lógica (60 Hz) ----
  const tmpR = new THREE.Vector3();
  World.addUpdater((dt) => {
    for (let i = n - 1; i >= 0; i--) {
      age[i] += dt;
      if (age[i] >= life[i]) { kill(i); continue; }
      const k = kind[i];
      if (k === K_ORBIT) {
        const car = orbitCar[i];
        if (!car) { kill(i); continue; }
        const ph = V[i * 3] + age[i] * 2.2 * Math.PI * 2 * 0.5;   // ~1,1 voltas/s
        tmpR.crossVectors(car.heading, car.up).normalize();
        const cx = Math.cos(ph), sz = Math.sin(ph);
        // centro: acima da cabeça (2,64 m de altura, 0,9 m atrás do centro)
        P[i * 3]     = car.pos.x + car.up.x * 3.25 - car.heading.x * 0.9 + tmpR.x * cx * 1.0 + car.heading.x * sz * 0.7;
        P[i * 3 + 1] = car.pos.y + car.up.y * 3.25 - car.heading.y * 0.9 + tmpR.y * cx * 1.0 + car.heading.y * sz * 0.7 + Math.sin(ph * 2) * 0.08;
        P[i * 3 + 2] = car.pos.z + car.up.z * 3.25 - car.heading.z * 0.9 + tmpR.z * cx * 1.0 + car.heading.z * sz * 0.7;
        rot[i] += rotV[i] * dt;
        continue;
      }
      const d = drag[i] ? Math.max(0, 1 - drag[i] * dt) : 1;
      V[i * 3] *= d; V[i * 3 + 1] = V[i * 3 + 1] * d - grav[i] * dt; V[i * 3 + 2] *= d;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      rot[i] += rotV[i] * dt;
    }
  });

  // ---- Envio para a GPU (por quadro desenhado) ----
  World.addFrameUpdater(() => {
    const pa = aPos.array, da = aData.array;
    for (let i = 0; i < n; i++) {
      const t = age[i] / life[i];
      let s;
      switch (kind[i]) {
        case K_PUFF:  s = t < 0.15 ? 0.3 + t / 0.15 * 0.7 : 1 - Math.pow((t - 0.15) / 0.85, 2); break;  // cresce e encolhe
        case K_BURST: s = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4; break;
        case K_ORBIT: s = t < 0.1 ? t / 0.1 : (t > 0.85 ? (1 - t) / 0.15 : 1); break;
        case K_CROWN: s = 0.5 + t; break;
        default:      s = 1 - t * t;
      }
      pa[i * 3] = P[i * 3]; pa[i * 3 + 1] = P[i * 3 + 1]; pa[i * 3 + 2] = P[i * 3 + 2];
      da[i * 4] = size[i] * Math.max(0, s); da[i * 4 + 1] = rot[i]; da[i * 4 + 2] = cellA[i]; da[i * 4 + 3] = shade[i];
    }
    geo.instanceCount = n;
    if (n) {
      aPos.clearUpdateRanges(); aPos.addUpdateRange(0, n * 3); aPos.needsUpdate = true;
      aData.clearUpdateRanges(); aData.addUpdateRange(0, n * 4); aData.needsUpdate = true;
    }
    mat.uniforms.map.value = maps[World.boil % maps.length];
    if (fog) { mat.uniforms.fogNear.value = fog.near; mat.uniforms.fogFar.value = fog.far; }
    mesh.visible = n > 0;
  });
}
