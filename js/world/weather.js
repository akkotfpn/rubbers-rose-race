// =============================================================
// weather.js — Clima noir: chuva 3D, respingos, poças, asfalto
// molhado com reflexos dos postes, relâmpago com raio desenhado e
// neblina (global + lençóis baixos).
//
// Orçamento: 6 draw calls (chuva, anéis, poças, reflexos, névoa, raio).
// Nada é alocado por quadro: pools fixos e objetos reaproveitados.
//
// Ideias do IDEIAS.md implementadas aqui:
//   #18  Chuva que muda de intensidade (garoa ↔ temporal por trecho;
//        sob o viaduto quase não chove). Afeta riscos, respingos,
//        neblina e brilho do asfalto. Estado exposto em World.weather.
//   #326 Névoa de rua em camadas — lençóis de névoa baixa nos trechos
//        baixos, mais claros perto dos postes, escurecendo ao fundo.
// Bônus: #325 (riscos mais longos no turbo), #319 (anéis nas poças),
//        #324 (vento muda de força/direção por trecho).
// =============================================================
import * as THREE from 'three';
import { registerBoil } from '../core/toon.js';
import { SIDEWALK } from './trackPath.js';
import { ringTextures, puddleTextures, reflectionTextures, fogTextures, boltTexture, BOLT_COLS, BOLT_ROWS } from './weatherArt.js';

// ---- Parâmetros ----
const RAIN_N = 7000;              // riscos de chuva (instâncias)
const RAIN_BOX = new THREE.Vector3(46, 26, 46);   // volume em volta da câmera (m)
const RING_N = 220;               // pool de anéis de respingo
const PUDDLE_N = 76;              // poças na volta inteira
const REF_N = 40;                 // reflexos simultâneos de luzes
const REF_RANGE = 120;            // alcance dos reflexos (m)
const FOG_N = 48;                 // lençóis de névoa
const RAIN_LIGHTS = 8;            // luzes que iluminam a chuva (shader)

// Intensidade alvo (0..1) e vento lateral (m/s) por trecho — ideia #18/#324
const SECTION_WEATHER = {
  'Praça do Relógio':   [0.70, 3],
  'Reta da Avenida':    [0.55, 2],
  'Curva do Teatro':    [0.80, 4],
  'Rua dos Cinemas':    [0.40, 1.5],   // garoa entre os prédios
  'Ladeira do Mirante': [0.65, 5],
  'Topo do Mirante':    [1.00, 9],     // temporal, aberto ao vento
  'Descida Inclinada':  [0.90, 7],
  'Entrada do Viaduto': [0.70, 5],
  'Viaduto da Estação': [0.85, 6],
  'Descida do Porto':   [0.75, 5],
  'Docas':              [1.00, 8],
  'Grampo do Farol':    [1.00, 10],
  'Reta Final':         [0.60, 3],
};

export function build(World) {
  const { scene, path } = World;
  const L = path.L;

  // ---------------------------------------------------------
  // Estado compartilhado (outros módulos podem ler: som, HUD)
  // ---------------------------------------------------------
  const weather = World.weather = {
    intensity: 0.7,          // 0 = seco, 1 = temporal
    wind: new THREE.Vector3(),// vento horizontal atual (m/s)
    covered: false,          // câmera/carro sob o viaduto
    puddles: [],             // { s, d, rs, rd, cool }
  };

  // Objetos reaproveitados (nunca alocar no laço)
  const smp = {};
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), sc = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const rnd = Util.rng(2024);

  // Ponto da pista + "up" inclinado, sem alocar
  function trackPoint(s, d, h, out) {
    const f = path.sample(s, smp);
    return out.copy(f.pos).addScaledVector(f.right, d).addScaledVector(f.up, h);
  }

  // ---------------------------------------------------------
  // Trechos cobertos (sob o viaduto): sem chuva nem respingos.
  // Calculado uma vez: amostra i está coberta se outra amostra da
  // pista passa por cima (≥5 m mais alta, a menos de 9 m na horizontal).
  // ---------------------------------------------------------
  const N = path.N, P = path.P;
  const covered = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const xi = P[i * 3], yi = P[i * 3 + 1], zi = P[i * 3 + 2];
    for (let j = 0; j < N; j++) {
      const dy = P[j * 3 + 1] - yi;
      if (dy < 5) continue;
      const dx = P[j * 3] - xi, dz = P[j * 3 + 2] - zi;
      if (dx * dx + dz * dz < 81) { covered[i] = 1; break; }
    }
  }
  const isCovered = (s) => {
    const Z = World.zones;
    for (let k = 0; k < Z.length; k++) if (Z[k].kind === 'tunnel') return World.inZone(s, 'tunnel');
    return covered[Math.floor(path.wrap(s) / path.ds) % N] === 1;
  };

  // Luzes de teste (só com ?wxdebug na URL e se a Cidade não registrou nada)
  if (/wxdebug/.test(location.search) && World.lights.length === 0) {
    for (let s = 0; s < L; s += 28) {
      const w = path.sample(s, smp).width;
      const side = (Math.floor(s / 28) % 2) ? 1 : -1;
      World.addLight(trackPoint(s, side * (w / 2 + 1.6), 6.5, new THREE.Vector3()), 1, 'lamp');
    }
  }

  // ---------------------------------------------------------
  // 1) CHUVA — um único draw: quads finos instanciados, toda a
  //    animação no shader (posição = semente + velocidade·tempo,
  //    embrulhada num volume que acompanha a câmera).
  // ---------------------------------------------------------
  const rainGeo = new THREE.InstancedBufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  rainGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(RAIN_N * 4);
  for (let i = 0; i < RAIN_N * 4; i++) seeds[i] = rnd();
  rainGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  rainGeo.instanceCount = RAIN_N;

  const lightU = [];
  for (let i = 0; i < RAIN_LIGHTS; i++) lightU.push(new THREE.Vector4(0, -9999, 0, 0));
  const rainMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uIntensity: { value: 0.7 }, uExposure: { value: 0.03 },
      uWidth: { value: 0.012 }, uFlash: { value: 0 },
      uCenter: { value: new THREE.Vector3() }, uBox: { value: RAIN_BOX },
      uVel: { value: new THREE.Vector3(0, -22, 0) }, uCamVel: { value: new THREE.Vector3() },
      uLights: { value: lightU },
    },
    vertexShader: /* glsl */`
      attribute vec4 aSeed;
      uniform float uTime, uIntensity, uExposure, uWidth;
      uniform vec3 uCenter, uBox, uVel, uCamVel;
      uniform vec4 uLights[${RAIN_LIGHTS}];
      varying float vA, vT, vX, vLit;
      void main() {
        vT = position.y; vX = position.x;
        // garoa/temporal: parte das gotas some (ideia #18)
        if (fract(aSeed.w * 91.7) > uIntensity) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vA = 0.0; vLit = 0.0; return; }
        float sp = 0.8 + 0.4 * aSeed.w;
        vec3 v = uVel * sp;
        vec3 wp = aSeed.xyz * uBox + v * uTime;
        vec3 p = uCenter + (fract((wp - uCenter) / uBox + 0.5) - 0.5) * uBox;
        // risco = movimento relativo à câmera durante a "exposição"
        vec3 tail = (v - uCamVel) * uExposure;
        float tl = length(tail);
        if (tl > 5.0) tail *= 5.0 / tl;
        vec3 q = p - tail * position.y;
        vec3 toCam = cameraPosition - q;
        float dist = length(toCam);
        vec3 dir = normalize(tail + vec3(0.0, 1e-4, 0.0));
        vec3 side = normalize(cross(dir, toCam / max(dist, 1e-3)));
        q += side * position.x * max(uWidth, dist * 0.0011);
        // mais visível perto da câmera; some nas bordas do volume
        vA = smoothstep(0.35, 1.6, dist) * (1.0 - smoothstep(9.0, uBox.x * 0.5, dist))
           * (0.35 + 0.65 * fract(aSeed.w * 13.1));
        // gotas que passam perto de postes acendem
        float lit = 0.0;
        for (int i = 0; i < ${RAIN_LIGHTS}; i++) {
          lit += uLights[i].w * max(0.0, 1.0 - distance(q, uLights[i].xyz) / 11.0);
        }
        vLit = lit;
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uFlash;
      varying float vA, vT, vX, vLit;
      void main() {
        float a = vA * (1.0 - vT * 0.75) * (1.0 - abs(vX) * 1.2);
        float lit = min(vLit, 1.6);
        float c = 0.62 + 0.38 * lit + 0.5 * uFlash;
        gl_FragColor = vec4(vec3(min(c, 1.0)), a * (0.30 + 0.45 * lit + 0.4 * uFlash));
      }`,
    transparent: true, depthWrite: false, fog: false,
    side: THREE.DoubleSide, forceSinglePass: true,   // o quad gira para a câmera: não depender do sentido
  });
  const rain = new THREE.Mesh(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.renderOrder = 20;              // depois do carro (que é transparente, ordem 10)
  rain.name = 'clima-rain';
  scene.add(rain);

  // ---------------------------------------------------------
  // 2) ANÉIS DE RESPINGO — pool instanciado no asfalto
  // ---------------------------------------------------------
  const flatQuad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);   // normal +Y
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xb4b4b4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
  });
  registerBoil(ringMat, ringTextures());
  const rings = new THREE.InstancedMesh(flatQuad, ringMat, RING_N);
  rings.frustumCulled = false;
  rings.renderOrder = 2;
  const rAge = new Float32Array(RING_N), rLife = new Float32Array(RING_N);
  const rSize = new Float32Array(RING_N), rBright = new Float32Array(RING_N);
  const rPos = new Float32Array(RING_N * 3), rUp = new Float32Array(RING_N * 3);
  const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < RING_N; i++) { rings.setMatrixAt(i, zeroM); rings.setColorAt(i, col.setScalar(0)); rLife[i] = 0; }
  rings.name = 'clima-rings';
  scene.add(rings);
  let ringNext = 0;

  function spawnRing(x, y, z, ux, uy, uz, size, life, bright) {
    const i = ringNext; ringNext = (ringNext + 1) % RING_N;
    rAge[i] = 0; rLife[i] = life; rSize[i] = size; rBright[i] = bright;
    rPos[i * 3] = x; rPos[i * 3 + 1] = y; rPos[i * 3 + 2] = z;
    rUp[i * 3] = ux; rUp[i * 3 + 1] = uy; rUp[i * 3 + 2] = uz;
  }
  function spawnRingAt(s, d, size, life, bright) {
    trackPoint(s, d, 0.05, v1);
    spawnRing(v1.x, v1.y, v1.z, smp.up.x, smp.up.y, smp.up.z, size, life, bright);
  }

  // ---------------------------------------------------------
  // 3) POÇAS — decals estáticos (1 draw)
  // ---------------------------------------------------------
  const puddleMat = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  });
  registerBoil(puddleMat, puddleTextures());
  const puddles = new THREE.InstancedMesh(flatQuad, puddleMat, PUDDLE_N);
  puddles.renderOrder = 1;
  {
    const pr = Util.rng(555);
    const r = new THREE.Vector3(), f = new THREE.Vector3();
    for (let i = 0; i < PUDDLE_N; i++) {
      let s = path.wrap((i + 0.15 + pr() * 0.7) / PUDDLE_N * L);
      if (s < 12 || s > L - 6) s = path.wrap(s + 20);          // longe da faixa de largada
      const fr = path.sample(s, smp);
      const d = (pr() * 2 - 1) * (fr.width / 2 - 1.8);
      const sx = 1.6 + pr() * 2.6, sz = sx * (0.9 + pr() * 1.0);   // alongadas ao longo da pista
      const a = (pr() - 0.5) * 0.8;
      const c = Math.cos(a), sn = Math.sin(a);
      r.copy(fr.right).multiplyScalar(c).addScaledVector(fr.fwd, sn);
      f.copy(fr.fwd).multiplyScalar(c).addScaledVector(fr.right, -sn).negate();
      const pos = v1.copy(fr.pos).addScaledVector(fr.right, d).addScaledVector(fr.up, 0.03);
      m4.makeBasis(r, fr.up, f).scale(sc.set(pr() < 0.5 ? -sx : sx, 1, sz)).setPosition(pos);
      puddles.setMatrixAt(i, m4);
      weather.puddles.push({ s, d, rs: sz * 0.45, rd: sx * 0.45, cool: 0 });
    }
    puddles.computeBoundingSphere();
  }
  puddles.name = 'clima-puddles';
  scene.add(puddles);

  // ---------------------------------------------------------
  // 4) REFLEXOS MOLHADOS — quad aditivo no chão, do pé do poste
  //    esticado em direção à câmera; pool reaproveitado por distância.
  // ---------------------------------------------------------
  const refGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.47);  // z de -0.03 a 0.97
  const refMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
  });
  registerBoil(refMat, reflectionTextures());
  const refl = new THREE.InstancedMesh(refGeo, refMat, REF_N);
  refl.frustumCulled = false;
  refl.renderOrder = 3;
  for (let i = 0; i < REF_N; i++) { refl.setMatrixAt(i, zeroM); refl.setColorAt(i, col.setScalar(0)); }
  refl.name = 'clima-refl';
  scene.add(refl);
  // pé de cada luz no chão (calculado uma vez por luz; null = longe da pista)
  const lightFoot = new WeakMap();
  function footOf(light) {
    let f = lightFoot.get(light);
    if (f !== undefined) return f;
    f = null;
    try {
      const p = light.pos;
      if (p && isFinite(p.x)) {
        const n = path.nearest(p);
        const w = path.sample(n.s, smp).width;
        if (Math.abs(n.d) <= w / 2 + SIDEWALK + 2) {
          const g = trackPoint(n.s, n.d, 0.06, new THREE.Vector3());
          f = { x: p.x, y: g.y, z: p.z, h: Math.max(1.5, p.y - g.y) };
        }
      }
    } catch (e) { f = null; }
    lightFoot.set(light, f);
    return f;
  }
  const selD = new Float32Array(REF_N), selF = new Array(REF_N).fill(null), selS = new Float32Array(REF_N);

  // ---------------------------------------------------------
  // 5) NÉVOA — Fog global ajustada + lençóis baixos (ideia #326)
  // ---------------------------------------------------------
  if (!scene.fog) scene.fog = new THREE.Fog(0x0a0a0a, 70, 380);
  const fogBase = 0x0a / 255;
  const fogMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, forceSinglePass: true, fog: false,
  });
  registerBoil(fogMat, fogTextures());
  const fogGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const fogs = new THREE.InstancedMesh(fogGeo, fogMat, FOG_N);
  fogs.frustumCulled = false;
  fogs.renderOrder = 15;              // depois do carro: engole a parte de baixo
  const fogX = new Float32Array(FOG_N), fogY = new Float32Array(FOG_N), fogZ = new Float32Array(FOG_N);
  const fogW = new Float32Array(FOG_N), fogLit = new Float32Array(FOG_N);
  let fogCount = 0;
  {
    // trechos baixos: amostras com altura ≤ 2.5 m (Praça, Avenida, Docas, Grampo, Reta Final)
    const fr = Util.rng(808);
    const step = L / 70;
    for (let s = 0; s < L && fogCount < FOG_N; s += step) {
      const ss = s + fr() * step * 0.6;
      const f = path.sample(ss, smp);
      if (f.pos.y > 2.5 || isCovered(ss)) continue;
      const d = (fr() * 2 - 1) * (f.width / 2 + 3);
      trackPoint(ss, d, 0, v1);
      fogX[fogCount] = v1.x; fogY[fogCount] = v1.y - 0.3; fogZ[fogCount] = v1.z;
      fogW[fogCount] = 18 + fr() * 16;
      fogCount++;
    }
    for (let i = 0; i < FOG_N; i++) { fogs.setMatrixAt(i, zeroM); fogs.setColorAt(i, col.setScalar(0)); }
  }
  fogs.name = 'clima-fogs';
  scene.add(fogs);
  let fogLitTimer = 0;
  function refreshFogLit() {
    // quanto cada lençol está perto de um poste (clareia sob a luz)
    const Ls = World.lights;
    for (let i = 0; i < fogCount; i++) {
      let best = 0;
      for (let k = 0; k < Ls.length; k++) {
        const p = Ls[k].pos; if (!p) continue;
        const dx = p.x - fogX[i], dz = p.z - fogZ[i];
        const b = (Ls[k].strength || 1) * Math.max(0, 1 - Math.sqrt(dx * dx + dz * dz) / 22);
        if (b > best) best = b;
      }
      fogLit[i] = best;
    }
  }

  // ---------------------------------------------------------
  // 6) RELÂMPAGO — raio 2D (Pen) no céu + luz da cena reforçada
  // ---------------------------------------------------------
  const boltTex = boltTexture();
  const boltMat = new THREE.MeshBasicMaterial({
    map: boltTex, transparent: true, depthWrite: false, fog: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
  });
  const bolt = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), boltMat);
  bolt.visible = false;
  bolt.frustumCulled = false;
  bolt.renderOrder = -5;
  bolt.name = 'clima-bolt';
  scene.add(bolt);
  let boltT = 0, boltShape = 0, lastFlash = 0;
  // luzes existentes da cena (hemisfério / direcional / ambiente)
  const sceneLights = [];
  scene.traverse(o => {
    if (o.isHemisphereLight || o.isDirectionalLight || o.isAmbientLight) sceneLights.push({ o, base: o.intensity });
  });

  function strike(cam) {
    boltT = 0.32 + Math.random() * 0.12;
    boltShape = Math.floor(Math.random() * BOLT_COLS);
    // longe, mais ou menos na direção da câmera
    cam.getWorldDirection(v2); v2.y = 0;
    if (v2.lengthSq() < 1e-4) v2.set(0, 0, -1);
    v2.normalize().applyAxisAngle(Y, (Math.random() - 0.5) * 1.2);
    const dist = 330 + Math.random() * 60;
    const hgt = 260 + Math.random() * 60;
    bolt.position.set(cam.position.x + v2.x * dist, cam.position.y - 15 + hgt / 2, cam.position.z + v2.z * dist);
    bolt.scale.set(hgt * 0.25 * (Math.random() < 0.5 ? -1 : 1), hgt, 1);
    bolt.visible = true;
  }

  // ---------------------------------------------------------
  // Lógica a 60 Hz: intensidade/vento por trecho e poças (respingo grande)
  // ---------------------------------------------------------
  const splashPos = [], splashVel = [];
  for (let i = 0; i < 8; i++) { splashPos.push(new THREE.Vector3()); splashVel.push(new THREE.Vector3()); }
  let splashNext = 0, errored = false;
  let windDir = 1, windTimer = 0;

  World.addUpdater((dt) => {
    try {
      const pl = World.player;
      const s = pl ? pl.lapS : 0;
      // ---- intensidade e vento por trecho (ideia #18) ----
      const sec = SECTION_WEATHER[path.sectionAt(s)] || [0.7, 3];
      const cov = isCovered(s);
      weather.covered = cov;
      // rajadas lentas: o temporal "respira"
      const gust = 0.85 + 0.15 * Math.sin(World.time * 0.21) + 0.1 * Math.sin(World.time * 0.53 + 1.3);
      const target = cov ? 0.06 : Math.min(1, sec[0] * gust);
      weather.intensity += (target - weather.intensity) * Math.min(1, dt * (cov ? 2.5 : 0.5));
      windTimer -= dt;
      if (windTimer <= 0) { windTimer = 6 + Math.random() * 8; if (Math.random() < 0.35) windDir = -windDir; }
      const f = path.sample(s, smp);
      const ws = sec[1] * windDir * (0.8 + 0.4 * gust);
      weather.wind.x += (f.right.x * ws - weather.wind.x) * dt * 0.6;
      weather.wind.z += (f.right.z * ws - weather.wind.z) * dt * 0.6;

      // ---- poças: o carro passou? ----
      if (!pl) return;
      const spd = Math.abs(pl.speed || 0);
      for (const p of weather.puddles) {
        if (p.cool > 0) { p.cool -= dt; continue; }
        let ds = s - p.s;
        if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
        if (Math.abs(ds) > p.rs + 0.8 || Math.abs(pl.d - p.d) > p.rd + 1.0 || spd < 3) continue;
        p.cool = 0.9;
        const power = Math.min(1, spd / (pl.maxSpeed || 42));
        const pos = splashPos[splashNext], vel = splashVel[splashNext];
        splashNext = (splashNext + 1) % 8;
        trackPoint(p.s, pl.d, 0.1, pos);
        vel.copy(pl.heading || f.fwd).multiplyScalar(spd);
        World.fx.splash(pos, { vel, speed: spd, power, big: true, intensity: 0.6 + power });
        // coroa grande no asfalto (anéis próprios)
        const up = smp.up;
        spawnRing(pos.x, pos.y - 0.05, pos.z, up.x, up.y, up.z, 2.2 + 2.2 * power, 0.55, 1.0);
        for (let k = 0; k < 3; k++) {
          trackPoint(p.s + (Math.random() - 0.5) * p.rs, p.d + (Math.random() - 0.5) * p.rd * 1.5, 0.05, v1);
          spawnRing(v1.x, v1.y, v1.z, up.x, up.y, up.z, 1.0 + power * 1.2, 0.45 + Math.random() * 0.2, 0.8);
        }
      }
    } catch (e) {
      if (!errored) { errored = true; console.warn('[clima] updater', e); }
    }
  });

  // ---------------------------------------------------------
  // Por quadro: tudo que depende da câmera
  // ---------------------------------------------------------
  const prevCam = new THREE.Vector3(), camVel = new THREE.Vector3();
  let hasPrev = false, rainTime = 0, ringAcc = 0;
  let errored2 = false;

  World.addFrameUpdater((dt) => {
    try { frame(dt); } catch (e) {
      if (!errored2) { errored2 = true; console.warn('[clima] quadro', e); }
    }
  });

  function frame(dt) {
    const cam = World.camera;
    if (!cam) return;
    const cp = cam.position;
    const I = weather.intensity;
    const flash = World.flash || 0;
    const pl = World.player;

    // ---- velocidade da câmera (para inclinar os riscos) ----
    if (dt > 0) {
      if (hasPrev) {
        v1.subVectors(cp, prevCam).divideScalar(dt);
        if (v1.lengthSq() > 120 * 120) v1.set(0, 0, 0);     // teletransporte (troca de câmera)
        camVel.lerp(v1, Math.min(1, dt * 12));
      }
      prevCam.copy(cp); hasPrev = true;
      rainTime += dt;
    }

    // ---- chuva ----
    const u = rainMat.uniforms;
    u.uTime.value = rainTime % 1000;
    u.uIntensity.value = 0.12 + 0.88 * I;
    u.uFlash.value = flash;
    u.uVel.value.set(weather.wind.x, -21 - 4 * I, weather.wind.z);
    u.uCamVel.value.copy(camVel);
    // turbo: riscos esticados (ideia #325)
    u.uExposure.value = (pl && pl.boosting) ? 0.055 : 0.032;
    cam.getWorldDirection(v2); v2.y = 0;
    if (v2.lengthSq() < 1e-4) v2.set(0, 0, -1);
    v2.normalize();
    u.uCenter.value.set(cp.x + v2.x * 14, cp.y + 3, cp.z + v2.z * 14);

    // ---- seleção das luzes mais próximas (reflexos + chuva acesa) ----
    const Ls = World.lights;
    let nSel = 0, maxI = 0;
    for (let k = 0; k < Ls.length; k++) {
      const lt = Ls[k];
      const ft = footOf(lt);
      if (!ft) continue;
      const dx = ft.x - cp.x, dz = ft.z - cp.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > REF_RANGE * REF_RANGE) continue;
      // atrás da câmera e longe: não aparece
      if (dx * v2.x + dz * v2.z < -8 && d2 > 400) continue;
      if (nSel < REF_N) {
        selD[nSel] = d2; selF[nSel] = lt; nSel++;
        if (d2 > selD[maxI]) maxI = nSel - 1;
      } else if (d2 < selD[maxI]) {
        selD[maxI] = d2; selF[maxI] = lt;
        maxI = 0;
        for (let j = 1; j < REF_N; j++) if (selD[j] > selD[maxI]) maxI = j;
      }
    }
    // luzes da chuva: as RAIN_LIGHTS mais próximas (seleção simples)
    for (let j = 0; j < RAIN_LIGHTS; j++) {
      let bi = -1, bd = 1e12;
      for (let k = 0; k < nSel; k++) if (selD[k] < bd && selS[k] !== 1) { bd = selD[k]; bi = k; }
      const U = lightU[j];
      if (bi < 0 || bd > 60 * 60) { U.set(0, -9999, 0, 0); continue; }
      selS[bi] = 1;
      const lt = selF[bi];
      U.set(lt.pos.x, lt.pos.y - 1.0, lt.pos.z, Math.min(1.5, lt.strength || 1));
    }
    for (let k = 0; k < nSel; k++) selS[k] = 0;

    // ---- reflexos no asfalto molhado ----
    const wet = 0.55 + 0.45 * I;
    const t = World.time;
    for (let k = 0; k < REF_N; k++) {
      if (k >= nSel) { refl.setMatrixAt(k, zeroM); continue; }
      const lt = selF[k];
      const ft = footOf(lt);
      let dx = cp.x - ft.x, dz = cp.z - ft.z;
      const dist = Math.sqrt(dx * dx + dz * dz) || 1;
      dx /= dist; dz /= dist;
      // tremido: comprimento e largura oscilam (água correndo)
      const wob = 1 + 0.08 * Math.sin(t * 9 + k * 1.7) + 0.05 * Math.sin(t * 23 + k * 3.1);
      let len = Math.min(3 + ft.h * 1.3 + dist * 0.07, 22) * wob;
      len = Math.min(len, dist * 0.92);
      const wid = (0.9 + 0.3 * (lt.strength || 1)) * (2 - wob);
      v1.set(dz, 0, -dx);                    // lado (horizontal)
      v3.set(dx, 0, dz);                      // em direção à câmera
      m4.makeBasis(v1, Y, v3).scale(sc.set(wid, 1, len));
      m4.elements[12] = ft.x; m4.elements[13] = ft.y; m4.elements[14] = ft.z;
      refl.setMatrixAt(k, m4);
      const far = 1 - THREE.MathUtils.smoothstep(dist, REF_RANGE * 0.55, REF_RANGE);
      const near = THREE.MathUtils.smoothstep(dist, 1.5, 5);
      const b = Math.min(1, (lt.strength || 1)) * far * near * wet * (0.8 + 0.6 * flash);
      refl.setColorAt(k, col.setScalar(b * 0.6));
    }
    refl.instanceMatrix.needsUpdate = true;
    // brilho em tiras do asfalto (trackMesh, ideia #48): acompanha o quanto a
    // pista está molhada, mais fraco que o padrão para não duplicar meus reflexos
    if (World.trackSheen) World.trackSheen.intensity = weather.covered ? 0.15 : 0.22 + 0.2 * I;
    if (refl.instanceColor) refl.instanceColor.needsUpdate = true;

    // ---- respingos de chuva no asfalto (anéis) ----
    if (dt > 0 && pl) {
      ringAcc += dt * 150 * I;
      const s0 = pl.lapS;
      while (ringAcc >= 1) {
        ringAcc -= 1;
        // ~35% caem nas poças próximas (anéis em poças — ideia #319)
        let done = false;
        if (Math.random() < 0.35) {
          const ps = weather.puddles;
          const p = ps[Math.floor(Math.random() * ps.length)];
          let ds = p.s - s0;
          if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
          if (ds > -14 && ds < 45 && !isCovered(p.s)) {
            spawnRingAt(p.s + (Math.random() - 0.5) * p.rs * 1.6, p.d + (Math.random() - 0.5) * p.rd * 1.6,
              0.35 + Math.random() * 0.35, 0.5 + Math.random() * 0.25, 0.9);
            done = true;
          }
        }
        if (!done) {
          const ss = s0 - 10 + Math.random() * 40;
          if (isCovered(ss)) continue;
          const w = path.sample(ss, smp).width / 2 + 3;
          spawnRingAt(ss, (Math.random() * 2 - 1) * w, 0.18 + Math.random() * 0.25, 0.28 + Math.random() * 0.15, 0.7);
        }
      }
    }
    for (let i = 0; i < RING_N; i++) {
      if (rLife[i] <= 0) continue;
      rAge[i] += dt;
      const k = rAge[i] / rLife[i];
      if (k >= 1) { rLife[i] = 0; rings.setMatrixAt(i, zeroM); continue; }
      v3.set(rUp[i * 3], rUp[i * 3 + 1], rUp[i * 3 + 2]);
      q4.setFromUnitVectors(Y, v3);
      const e = 1 - (1 - k) * (1 - k);              // abre rápido e desacelera
      const s = rSize[i] * (0.2 + 0.8 * e);
      v1.set(rPos[i * 3], rPos[i * 3 + 1], rPos[i * 3 + 2]);
      m4.compose(v1, q4, sc.set(s, 1, s));
      rings.setMatrixAt(i, m4);
      rings.setColorAt(i, col.setScalar(rBright[i] * Math.pow(1 - k, 1.5) * (1 + flash)));
    }
    rings.instanceMatrix.needsUpdate = true;
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true;

    // ---- neblina global: mais fechada no temporal, clareia no relâmpago ----
    const fog = World.scene.fog;
    if (fog && fog.isFog) {
      fog.near = 70 - 38 * I;
      fog.far = 380 - 150 * I;
      fog.color.setRGB(fogBase + 0.012 * I + 0.05 * flash, fogBase + 0.012 * I + 0.05 * flash, fogBase + 0.012 * I + 0.05 * flash, THREE.SRGBColorSpace);
    }

    // ---- lençóis de névoa baixa (ideia #326) ----
    fogLitTimer -= dt;
    if (fogLitTimer <= 0) { refreshFogLit(); fogLitTimer = 1.0; }
    for (let i = 0; i < fogCount; i++) {
      const drift = Math.sin(t * 0.15 + i * 2.3) * 2.5;
      const x = fogX[i] + drift, z = fogZ[i];
      const dx = cp.x - x, dz = cp.z - z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist > 220) { fogs.setMatrixAt(i, zeroM); continue; }
      const ang = Math.atan2(dx, dz);             // encara a câmera (só no eixo vertical)
      q4.setFromAxisAngle(Y, ang);
      const hgt = 3.2 + 0.6 * Math.sin(t * 0.4 + i);
      m4.compose(v1.set(x, fogY[i], z), q4, sc.set(fogW[i], hgt, 1));
      fogs.setMatrixAt(i, m4);
      // some ao chegar perto, escurece ao fundo, clareia sob postes e no relâmpago
      const nearF = THREE.MathUtils.smoothstep(dist, 5, 16);
      const farF = 1 - 0.75 * THREE.MathUtils.smoothstep(dist, 40, 200);
      const b = (0.16 + 0.42 * fogLit[i]) * nearF * farF * (0.7 + 0.5 * I) + 0.35 * flash * nearF;
      fogs.setColorAt(i, col.setScalar(b));
    }
    fogs.instanceMatrix.needsUpdate = true;
    if (fogs.instanceColor) fogs.instanceColor.needsUpdate = true;

    // ---- relâmpago ----
    if (flash > lastFlash + 0.25) strike(cam);
    lastFlash = flash;
    if (boltT > 0) {
      boltT -= dt;
      if (boltT <= 0 && flash < 0.05) bolt.visible = false;
      else {
        boltTex.offset.set(boltShape / BOLT_COLS, 1 - ((World.boil % BOLT_ROWS) + 1) / BOLT_ROWS);
        boltMat.opacity = Math.min(1, 0.25 + flash * 1.3);
      }
    } else bolt.visible = false;
    for (const L0 of sceneLights) L0.o.intensity = L0.base * (1 + 2.2 * flash);
  }
}
