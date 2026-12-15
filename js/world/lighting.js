// =============================================================
// lighting.js — Luz de verdade na noite chuvosa.
//
// • Poças de luz dos postes: um "pool" fixo de PointLights que, a cada
//   quadro, vai para os postes/letreiros (World.lights) mais próximos
//   da câmera. Número de luzes constante = nenhum shader recompila.
//   As que trocam de poste acendem suave (sem piscar).
// • Faróis do carro: um SpotLight saindo da frente do calhambeque,
//   iluminando o asfalto molhado à frente (a cara do filme noir).
// • Um pouco mais de luz de preenchimento (pretos menos "esmagados").
// =============================================================
import * as THREE from 'three';

const POOL = 4;           // postes acesos de verdade ao redor da câmera (custo: ~1 fps cada)
const LAMP_I = 85;        // intensidade (candela) de cada poste
const LAMP_R = 24;        // alcance (m)

export function build(World) {
  const scene = World.scene;

  // ---- Preenchimento: hemisfério um pouco mais forte, névoa menos preta ----
  scene.traverse(o => { if (o.isHemisphereLight) o.intensity *= 1.25; });
  if (scene.fog) scene.fog.color.setHex(0x111111);

  // ---- Pool de luzes dos postes ----
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const L = new THREE.PointLight(0xfff4e0, 0, LAMP_R, 1.6);
    L.userData = { src: null, cur: 0 };
    scene.add(L);
    pool.push(L);
  }

  // ---- Faróis ----
  const head = new THREE.SpotLight(0xffffff, 0, 55, 0.42, 0.65, 1.3);
  const headT = new THREE.Object3D();
  scene.add(head); scene.add(headT);
  head.target = headT;

  const cand = [];
  const tmp = new THREE.Vector3();
  World.addFrameUpdater(() => {
    const cam = World.camera;
    const lights = World.lights;
    if (!cam) return;

    // escolhe os postes mais próximos da câmera (um pouco à frente dela)
    const fwd = tmp.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const cx = cam.position.x + fwd.x * 14, cz = cam.position.z + fwd.z * 14;
    cand.length = 0;
    for (const l of lights) {
      if (l.kind !== 'lamp' || (l.strength ?? 1) < 0.2) continue;
      const dx = l.pos.x - cx, dz = l.pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 90 * 90) continue;
      cand.push({ l, d2 });
    }
    cand.sort((a, b) => a.d2 - b.d2);
    const want = cand.slice(0, POOL).map(c => c.l);
    // mantém quem já está aceso; reaproveita as luzes livres para os novos
    const free = [];
    for (const L of pool) { if (!want.includes(L.userData.src)) free.push(L); }
    for (const l of want) {
      if (pool.some(L => L.userData.src === l)) continue;
      const L = free.shift();
      if (!L) break;
      L.userData.src = l; L.userData.cur = 0;
      L.position.copy(l.pos);
    }
    for (const L of pool) {
      const on = L.userData.src && want.includes(L.userData.src);
      const target = on ? LAMP_I * Math.min(1.2, L.userData.src.strength ?? 1) : 0;
      L.userData.cur += (target - L.userData.cur) * 0.12;   // acende/apaga suave
      L.intensity = L.userData.cur;
      if (!on && L.userData.cur < 0.5) L.userData.src = null;
    }

    // faróis do carro do jogador
    const car = World.player;
    const racing = World.race && ['countdown', 'race', 'finish'].includes(World.race.state);
    if (car && racing) {
      head.position.copy(car.pos).addScaledVector(car.heading, 1.9).addScaledVector(car.up, 1.1);
      headT.position.copy(car.pos).addScaledVector(car.heading, 22).addScaledVector(car.up, -0.5);
      head.intensity += (900 - head.intensity) * 0.1;
    } else head.intensity *= 0.85;
  });

  World.lighting = { pool, head };
}
