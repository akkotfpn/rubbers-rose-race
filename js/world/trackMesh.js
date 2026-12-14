// =============================================================
// trackMesh.js — Malha da pista (VERSÃO INICIAL do núcleo):
// asfalto + calçadas como uma fita seguindo a spline, e um chão.
// O agente da pista vai substituir por: texturas desenhadas,
// meio-fio listrado, faixas, linha de largada quadriculada,
// muretas, deck e pilares do viaduto, aterros.
// =============================================================
import * as THREE from 'three';
import { toonMaterial } from '../core/toon.js';
import { SIDEWALK } from './trackPath.js';

export function build(World) {
  const path = World.path;
  const step = 2;
  const n = Math.ceil(path.L / step);
  const cols = [-1, -0.5, 0.5, 1];   // marcadores: calçada esq | asfalto | calçada dir
  const pos = [], idx = [], groups = [];
  const f = {};
  for (let i = 0; i <= n; i++) {
    const s = (i % n) * step;
    path.sample(s, f);
    const half = f.width / 2;
    const ds = [-(half + SIDEWALK), -half, half, half + SIDEWALK];
    for (const d of ds) {
      const p = f.pos.clone().addScaledVector(f.right, d).addScaledVector(f.up, Math.abs(d) > half ? 0.15 : 0);
      pos.push(p.x, p.y, p.z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // 3 faixas: calçada esquerda (0), asfalto (1), calçada direita (2)
  for (let strip = 0; strip < 3; strip++) {
    const start = idx.length;
    for (let i = 0; i < n; i++) {
      const a = i * 4 + strip, b = a + 1, c = a + 4, d = a + 5;
      idx.push(a, b, c, b, d, c);   // sentido anti-horário visto de cima
    }
    groups.push([start, idx.length - start, strip === 1 ? 1 : 0]);
  }
  geo.setIndex(idx);
  for (const [st, cnt, m] of groups) geo.addGroup(st, cnt, m);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, [toonMaterial(95), toonMaterial(45)]);
  World.scene.add(mesh);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), toonMaterial(22));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.3;
  World.scene.add(ground);
}
