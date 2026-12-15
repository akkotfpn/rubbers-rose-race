// =============================================================
// portDocks.js — Docas (P13→P15) e Grampo do Farol (P16).
//   • rio escuro à DIREITA da pista (lado de fora do laço oeste,
//     que é percorrido no sentido anti-horário) — a largura do rio
//     é limitada pela folga de qualquer outro trecho da pista
//   • cais de pedra, cabeços, postes, pilhas de caixotes (AKKO)
//   • 3 guindastes de pórtico com lança girando devagar
//   • navio cargueiro ancorado (balança na água, solta fumaça)
//   • névoa baixa em cartões transparentes que derivam
//   • reflexos tremidos das luzes na água (faixas aditivas)
//   • farol listrado num rochedo, com 2 fachos girando e o
//     OFUSCAMENTO quando o facho aponta para a câmera (ideia 31)
// =============================================================
import * as THREE from 'three';
import { addOutline, registerBoil } from '../core/toon.js';
import {
  GeoBuilder, SpriteBatch, flatFrame, vertexToonMaterial, fogTexture, streakTexture, waterTexture,
} from './portKit.js';

const WATER_Y = -0.15;
const QUAY_D = 22;          // borda externa do cais (d)

export function buildDocks(ctx) {
  const { World, path, cs, iron, stat, crates, clr } = ctx;
  const f = {};
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const Q0 = cs[13], Q1 = cs[16] + 50;
  const edge = (s) => { path.sample(s, f); return f.width / 2 + 5; };
  const rnd = Util.rng(1313);

  // Ponto do cais: borda externa da calçada em s, depois horizontal até d
  const fq = {};
  const quayPt = (s, d, out = new THREE.Vector3()) => {
    flatFrame(path, s, fq);
    const E = fq.width / 2 + 5;
    path.toWorld(s, E, 0.15, out);
    return out.addScaledVector(fq.rightH, d - E);
  };

  // ---------- Cais de pedra (topo + paredão) ----------
  const STEP = 4;
  const stations = [];
  for (let s = Q0; s <= Q1 + 0.01; s += STEP) stations.push(s);
  let k = 0;
  for (let i = 0; i < stations.length - 1; i++, k++) {
    const sA = stations[i], sB = stations[i + 1];
    const IA = quayPt(sA, edge(sA)), IB = quayPt(sB, edge(sB));
    const OA = quayPt(sA, QUAY_D), OB = quayPt(sB, QUAY_D);
    stat.quad(IA, OA, OB, IB, k & 1 ? 84 : 94);                              // lajes do cais
    const bA = OA.clone().setY(-0.35), bB = OB.clone().setY(-0.35);
    stat.quad(bA, bB, OB, OA, k & 1 ? 52 : 60);                               // paredão para o rio
    stat.beam(OA.clone().setY(OA.y + 0.15), OB.clone().setY(OB.y + 0.15), 0.7, 0.3, 120, null); // meio-fio do cais
  }
  // Molhes de pedra nas duas pontas (degraus descendo até o rio)
  const mole = (s, dirSign) => {
    flatFrame(path, s, f);
    const top = quayPt(s, QUAY_D);
    const n = 9;
    for (let j = 0; j < n; j++) {
      const d0 = QUAY_D + j * 6;
      const h = THREE.MathUtils.lerp(top.y, 1.2, j / (n - 1));
      const p = quayPt(s, d0 + 3);
      stat.box(p.x, (h - 0.35) / 2, p.z, 6, h + 0.35, 6.2, 70 + (j & 1) * 10, Math.atan2(f.rightH.x, f.rightH.z));
    }
  };
  mole(Q0 + 2, -1); mole(Q1 - 2, 1);
  // paredão transversal no início do cais (a pista ainda está alta ali)
  {
    const I = quayPt(Q0, edge(Q0)), O = quayPt(Q0, QUAY_D);
    stat.quad(I.clone().setY(-0.35), O.clone().setY(-0.35), O, I, 60);
  }

  // ---------- Rio: faixa do cais até onde houver folga ----------
  const wpos = [], wuv = [];
  const wst = [];
  for (let s = Q0; s <= Q1 + 0.01; s += 6) {
    flatFrame(path, s, f);
    let dOut = QUAY_D + 8;
    for (let d = QUAY_D + 10; d <= 260; d += 10) {
      const p = quayPt(s, d);
      if (clr.at(p.x, p.z) < 10 + (d - QUAY_D) * 0.02) break;
      dOut = d;
    }
    wst.push([s, dOut]);
  }
  // suaviza (mínimo com vizinhos) para a borda não serrilhar
  const dOutS = wst.map((w, i) => Math.min(w[1], (wst[i - 1] || w)[1] + 15, (wst[i + 1] || w)[1] + 15));
  const pushW = (p) => { wpos.push(p.x, WATER_Y, p.z); wuv.push(p.x / 22, -p.z / 22); };
  for (let i = 0; i < wst.length - 1; i++) {
    const a0 = quayPt(wst[i][0], QUAY_D - 0.4), a1 = quayPt(wst[i][0], dOutS[i]);
    const b0 = quayPt(wst[i + 1][0], QUAY_D - 0.4), b1 = quayPt(wst[i + 1][0], dOutS[i + 1]);
    // dois triângulos com normal para cima (a0 → a1 → b1, a0 → b1 → b0)
    for (const p of [a0, a1, b1, a0, b1, b0]) pushW(p);
  }
  const wgeo = new THREE.BufferGeometry();
  wgeo.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
  wgeo.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2));
  wgeo.computeVertexNormals();
  wgeo.computeBoundingSphere();
  const wmaps = waterTexture();
  const wmat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: true });
  wmat.polygonOffset = true; wmat.polygonOffsetFactor = -1; wmat.polygonOffsetUnits = -2;
  registerBoil(wmat, wmaps);
  const water = new THREE.Mesh(wgeo, wmat);
  water.matrixAutoUpdate = false;
  World.scene.add(water);
  ctx.water = water;
  ctx.waterInfo = wst.map((w, i) => [w[0].toFixed(0), dOutS[i]]);

  // ---------- Guindastes de pórtico ----------
  const craneS = [Q0 + 60, cs[14] - 4, cs[14] + 58];
  const craneTop = new GeoBuilder();
  {
    const g = craneTop;
    g.box(0, 1.6, -0.5, 3, 3.2, 4, 105);                     // cabine
    g.box(0, 3.35, -0.5, 3.4, 0.3, 4.4, 38);                 // teto
    g.box(0, 2.2, 1.51, 2.2, 1.0, 0.05, 220);                // janela da cabine
    for (const x of [-1.2, 1.2]) g.beam(V(x, 3.3, -1.2), V(0, 8.2, -0.6), 0.25, 0.25, 62);   // cavalete
    // lança treliçada (3 banzos + zigue-zague)
    const L = (t) => V(-0.8 + 0.55 * t, 2.7 + 2.9 * t, 1.5 + 22.5 * t);
    const R = (t) => V(0.8 - 0.55 * t, 2.7 + 2.9 * t, 1.5 + 22.5 * t);
    const T = (t) => V(0, 4.3 + 2.1 * t, 1.5 + 22.5 * t);
    g.beam(L(0), L(1), 0.38, 0.38, 92); g.beam(R(0), R(1), 0.38, 0.38, 92); g.beam(T(0), T(1), 0.34, 0.34, 92);
    for (let j = 0; j < 8; j++) {
      const a = j / 8, b = (j + 1) / 8;
      g.beam(L(a), T(b), 0.16, 0.16, 100); g.beam(R(a), T(b), 0.16, 0.16, 100); g.beam(L(a), R(a), 0.16, 0.16, 100);
    }
    g.beam(V(0, 8.2, -0.6), T(1), 0.06, 0.06, 25);            // tirante
    g.beam(V(0, 8.2, -0.6), V(0, 3.4, -4.6), 0.06, 0.06, 25);
    g.box(0, 3.1, -3.6, 1.6, 0.5, 4, 62);                     // contra-lança
    g.box(0, 2.3, -5.0, 2.6, 2.4, 1.6, 52);                   // contrapeso
    g.beam(V(0, 5.9, 23.6), V(0, -5.0, 23.6), 0.06, 0.06, 25); // cabo
    g.box(0, -5.3, 23.6, 0.6, 0.6, 0.6, 30);                   // moitão
    g.box(0, -6.7, 23.6, 2.4, 1.9, 1.9, 140);                  // caixote pendurado
    g.beam(V(0, -5.4, 23.6), V(-1.1, -5.8, 22.8), 0.04, 0.04, 25);
    g.beam(V(0, -5.4, 23.6), V(1.1, -5.8, 24.4), 0.04, 0.04, 25);
  }
  const craneMesh = new THREE.InstancedMesh(craneTop.build(), vertexToonMaterial(), craneS.length);
  addOutline(craneMesh, 0.06, 'normal');
  craneMesh.frustumCulled = false;
  World.scene.add(craneMesh);
  const cranes = [];
  for (let i = 0; i < craneS.length; i++) {
    const s = craneS[i];
    flatFrame(path, s, f);
    const rot = Math.atan2(f.fwdH.x, f.fwdH.z);
    const c = quayPt(s, 17.5);
    const y0 = c.y;
    // pernas do pórtico (4), travessas e torre
    for (const dd of [14.4, 20.6]) for (const ds of [-3, 3]) {
      const p = quayPt(s + ds, dd);
      iron.beam(V(p.x, y0, p.z), V(p.x, y0 + 10, p.z), 0.55, 0.55, 64);
    }
    for (const ds of [-3, 3]) iron.beam(quayPt(s + ds, 14.4).setY(y0 + 9.6), quayPt(s + ds, 20.6).setY(y0 + 9.6), 0.5, 0.6, 64);
    for (const dd of [14.4, 20.6]) iron.beam(quayPt(s - 3, dd).setY(y0 + 9.6), quayPt(s + 3, dd).setY(y0 + 9.6), 0.5, 0.6, 64);
    for (const dd of [14.4, 20.6]) iron.beam(quayPt(s - 3, dd).setY(y0 + 1), quayPt(s + 3, dd).setY(y0 + 9.2), 0.14, 0.14, 78);
    iron.box(c.x, y0 + 10.2, c.z, 7.4, 0.6, 7.4, 58, rot);
    iron.box(c.x, y0 + 12.7, c.z, 2.4, 4.4, 2.4, 70, rot);
    // trilhos do guindaste no cais
    const base = Math.atan2(f.rightH.x, f.rightH.z);
    cranes.push({ pos: V(c.x, y0 + 15, c.z), base, ph: i * 2.1 });
    ctx.glowsStatic.push({ pos: V(c.x, y0 + 18.6, c.z), size: 2.4, cell: 1, alpha: 0.8, flick: 11 + i });
  }
  const mC = new THREE.Matrix4(), qC = new THREE.Quaternion(), sC = new THREE.Vector3(1, 1, 1), axY = new THREE.Vector3(0, 1, 0);
  ctx.frameFns.push((dt, W) => {
    const t = W.time;
    for (let i = 0; i < cranes.length; i++) {
      const c = cranes[i];
      qC.setFromAxisAngle(axY, c.base + 0.65 * Math.sin(t * 0.2 + c.ph));   // gira só por cima do rio
      mC.compose(c.pos, qC, sC);
      craneMesh.setMatrixAt(i, mC);
    }
    craneMesh.instanceMatrix.needsUpdate = true;
  });

  // ---------- Caixotes, barris, cabeços, postes ----------
  for (let s = Q0 + 14; s < cs[15] + 25; s += 7 + rnd() * 6) {
    if (craneS.some(c => Math.abs(c - s) < 6)) continue;
    if (rnd() < 0.25) continue;
    flatFrame(path, s, f);
    const rot = Math.atan2(f.fwdH.x, f.fwdH.z);
    const cols = 1 + (rnd() * 3 | 0);
    for (let cI = 0; cI < cols; cI++) {
      const d = 14 + cI * 1.9 + rnd() * 0.3;
      if (d > 20.4) break;
      const h = 1 + (rnd() * 3 | 0) - (cI > 0 ? 1 : 0);
      const p = quayPt(s + (rnd() - 0.5) * 0.4, d);
      for (let j = 0; j < Math.max(1, h); j++) {
        const sz = 1.7 - j * 0.1;
        crates.box(p.x, p.y + sz / 2 + j * 1.68, p.z, sz, sz, sz, 150 + (rnd() * 90 | 0), rot + (rnd() - 0.5) * 0.25);
      }
    }
    // barris de vez em quando
    if (rnd() < 0.4) {
      const p = quayPt(s + 3, 19.8);
      for (let j = 0; j < 3; j++) stat.add(new THREE.CylinderGeometry(0.45, 0.45, 1.1, 10),
        new THREE.Matrix4().makeTranslation(p.x + (j - 1) * 0.95 * f.fwdH.x, p.y + 0.55, p.z + (j - 1) * 0.95 * f.fwdH.z), j === 1 ? 70 : 45);
    }
  }
  for (let s = Q0 + 6; s < Q1 - 4; s += 11) {
    const p = quayPt(s, 21.3);
    stat.add(new THREE.CylinderGeometry(0.32, 0.38, 0.8, 8), new THREE.Matrix4().makeTranslation(p.x, p.y + 0.4, p.z), 32);
    stat.add(new THREE.CylinderGeometry(0.45, 0.45, 0.15, 8), new THREE.Matrix4().makeTranslation(p.x, p.y + 0.85, p.z), 32);
  }
  const lampRefl = [];
  for (let s = Q0 + 18; s < Q1 - 10; s += 32) {
    if (craneS.some(c => Math.abs(c - s) < 5)) continue;
    flatFrame(path, s, f);
    const p = quayPt(s, 21);
    const top = V(p.x, p.y + 5.4, p.z);
    iron.beam(V(p.x, p.y, p.z), top, 0.2, 0.2, 40);
    iron.beam(V(p.x, p.y, p.z), V(p.x, p.y + 0.7, p.z), 0.45, 0.45, 40);
    const arm = top.clone().addScaledVector(f.rightH, 1.0);
    iron.beam(top, arm, 0.12, 0.12, 40);
    iron.beam(arm, arm.clone().setY(arm.y - 0.5), 0.5, 0.5, 30);
    const lp = arm.clone().setY(arm.y - 0.75);
    ctx.glowsStatic.push({ pos: lp, size: 3.6, cell: 1, alpha: 0.95, flick: s });
    World.addLight(lp.clone(), 0.9, 'lamp');
    const base = quayPt(s, QUAY_D + 1.2).setY(WATER_Y + 0.03);
    ctx.reflections.push({ pos: base, w: 1.6, len: 1, bright: 0.85, ph: s });
  }

  // ---------- Navio cargueiro ancorado ----------
  {
    const s = cs[14];
    flatFrame(path, s, f);
    const C = quayPt(s, 52).setY(0);
    const yaw = Math.atan2(-f.fwdH.z, f.fwdH.x);
    const g = new GeoBuilder();
    const hull = new THREE.Shape();
    hull.moveTo(-30, -5.5); hull.lineTo(18, -5.5);
    hull.quadraticCurveTo(28, -4.5, 33, 0);
    hull.quadraticCurveTo(28, 4.5, 18, 5.5);
    hull.lineTo(-30, 5.5);
    hull.quadraticCurveTo(-33.5, 5, -33.5, 0);
    hull.quadraticCurveTo(-33.5, -5, -30, -5.5);
    const ext = (depth) => new THREE.ExtrudeGeometry(hull, { depth, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2);
    const M = new THREE.Matrix4();
    g.add(ext(7), M.makeTranslation(0, -2, 0), 38);                                           // casco
    g.add(ext(0.7), new THREE.Matrix4().makeTranslation(0, -0.35, 0).multiply(new THREE.Matrix4().makeScale(1.015, 1, 1.03)), 150); // linha d'água
    g.add(ext(0.2), new THREE.Matrix4().makeTranslation(0, 5, 0).multiply(new THREE.Matrix4().makeScale(0.96, 1, 0.9)), 95);       // convés
    g.box(25, 6, 0, 8, 2.2, 6.5, 58);                                     // castelo de proa
    g.box(-22, 7.6, 0, 10, 5, 9.5, 178);                                  // superestrutura
    g.box(-23, 11, 0, 6.5, 2, 7, 196);                                    // passadiço
    g.box(-23, 12.15, 0, 7.5, 0.3, 8.6, 40);
    g.add(new THREE.CylinderGeometry(1.35, 1.5, 6.5, 14), new THREE.Matrix4().makeTranslation(-16.5, 12.5, 0), 30);   // chaminé
    g.add(new THREE.CylinderGeometry(1.38, 1.38, 1.1, 14), new THREE.Matrix4().makeTranslation(-16.5, 14.2, 0), 215);
    for (const x of [-5, 12]) {
      g.add(new THREE.CylinderGeometry(0.22, 0.3, 15, 8), new THREE.Matrix4().makeTranslation(x, 12.5, 0), 48);       // mastros
      g.beam(V(x, 7.5, 0), V(x + 7, 12, 0), 0.18, 0.18, 60);                                                          // paus de carga
      g.beam(V(x, 19.8, 0), V(x + 7, 12, 0), 0.04, 0.04, 25);
      g.box(x + 6, 5.8, 0, 7, 1.3, 5.6, 72);                                                                            // escotilha
    }
    g.box(3, 6.8, 1.5, 1.7, 1.6, 1.7, 160); g.box(4.2, 6.8, -1.3, 1.7, 1.6, 1.7, 130); g.box(3.4, 8.4, 0, 1.6, 1.6, 1.6, 190);
    for (const z of [-5.2, 5.2]) g.add(new THREE.SphereGeometry(1, 10, 6), new THREE.Matrix4().makeTranslation(-22, 9.3, z).multiply(new THREE.Matrix4().makeScale(3, 0.6, 0.7)), 225); // botes
    g.beam(V(31, 3, 2), V(36, -1, 5), 0.12, 0.12, 25);                    // corrente da âncora
    const ship = new THREE.Mesh(g.build(), vertexToonMaterial());
    addOutline(ship, 0.08, 'normal');
    ship.position.copy(C); ship.rotation.y = yaw;
    World.scene.add(ship);
    // luzes do navio (vigias, passadiço, topo dos mastros)
    const toW = (x, y, z) => new THREE.Vector3(x, y, z).applyAxisAngle(axY, yaw).add(C);
    for (let x = -28; x <= 16; x += 4.5) for (const z of [-5.6, 5.6]) if (rnd() < 0.6) ctx.glowsStatic.push({ pos: toW(x, 2.6, z), size: 1.2, cell: 3, alpha: 0.75, flick: x + z });
    for (let x = -26; x <= -18; x += 2) for (const z of [-4.85, 4.85]) ctx.glowsStatic.push({ pos: toW(x, 8.6, z), size: 1.3, cell: 3, alpha: 0.8 });
    for (let x = -25.5; x <= -20.5; x += 1.6) ctx.glowsStatic.push({ pos: toW(x, 11, (rnd() < 0.5 ? -1 : 1) * 3.6), size: 1.1, cell: 3, alpha: 0.9 });
    for (const x of [-5, 12]) ctx.glowsStatic.push({ pos: toW(x, 20.2, 0), size: 2.2, cell: 1, alpha: 1, flick: x });
    World.addLight(toW(-22, 9, -5), 0.6, 'ship');
    for (const x of [-22, -6, 10]) ctx.reflections.push({ pos: toW(x, 0, -7.2).setY(WATER_Y + 0.03), w: 1.3, len: 1, bright: 0.6, ph: x });
    ctx.reflections.push({ pos: toW(-5, 0, -8).setY(WATER_Y + 0.03), w: 2, len: 1.4, bright: 0.8, ph: 3 });
    // balanço e fumaça da chaminé
    const funnel = new THREE.Vector3();
    let smokeT = 0;
    ctx.frameFns.push((dt, W, c) => {
      const t = W.time;
      ship.position.y = C.y + Math.sin(t * 0.7) * 0.18;
      ship.rotation.x = Math.sin(t * 0.55) * 0.012;
      ship.rotation.z = Math.sin(t * 0.43 + 1) * 0.008;
      smokeT += dt;
      const list = c.trainPuffs;
      if (list && smokeT > 1.3 && list.length < 80) {
        smokeT = 0;
        funnel.copy(toW(-16.5, 16.2, 0));
        list.push({ pos: funnel.clone(), vel: new THREE.Vector3(0.6, 1.3, 0.3), age: 0, life: 4.5, size: 5.5, cell: rnd() < 0.5 ? 0 : 1, rot: rnd() * 6, spin: 0.2 });
      }
    });
  }

  // ---------- Farol no rochedo (fora da curva do Grampo) ----------
  const fS = cs[16];
  flatFrame(path, fS, f);
  const Fc = quayPt(fS, 42).setY(0);
  {
    const fc = clr.at(Fc.x, Fc.z);
    if (fc < 18) ctx.warn.push(`farol perto da pista (${fc.toFixed(1)} m)`);
    stat.add(new THREE.IcosahedronGeometry(1, 0), new THREE.Matrix4().makeTranslation(Fc.x, 0.2, Fc.z).multiply(new THREE.Matrix4().makeScale(9, 3.4, 8)), 58);
    stat.add(new THREE.IcosahedronGeometry(1, 0), new THREE.Matrix4().makeTranslation(Fc.x + 6, -0.2, Fc.z + 5).multiply(new THREE.Matrix4().makeScale(5, 2, 4.5)), 46);
    stat.add(new THREE.CylinderGeometry(4, 4.4, 1.6, 16), new THREE.Matrix4().makeTranslation(Fc.x, 2.6, Fc.z), 120);
    const bands = 7, y0 = 3.4, H = 20;
    for (let b = 0; b < bands; b++) {
      const r0 = THREE.MathUtils.lerp(2.7, 1.8, b / bands), r1 = THREE.MathUtils.lerp(2.7, 1.8, (b + 1) / bands);
      const hh = H / bands;
      stat.add(new THREE.CylinderGeometry(r1, r0, hh, 16), new THREE.Matrix4().makeTranslation(Fc.x, y0 + hh * (b + 0.5), Fc.z), b & 1 ? 26 : 236);
    }
    const yT = y0 + H;
    stat.add(new THREE.CylinderGeometry(2.7, 2.5, 0.4, 16), new THREE.Matrix4().makeTranslation(Fc.x, yT + 0.2, Fc.z), 30);  // galeria
    stat.add(new THREE.CylinderGeometry(2.6, 2.6, 0.08, 16, 1, true), new THREE.Matrix4().makeTranslation(Fc.x, yT + 1.1, Fc.z), 30); // grade
    stat.add(new THREE.CylinderGeometry(1.5, 1.5, 2.4, 12), new THREE.Matrix4().makeTranslation(Fc.x, yT + 1.6, Fc.z), 252);  // lanterna (vidro aceso)
    for (let m = 0; m < 6; m++) {
      const a = m / 6 * Math.PI * 2;
      stat.box(Fc.x + Math.cos(a) * 1.52, yT + 1.6, Fc.z + Math.sin(a) * 1.52, 0.12, 2.4, 0.12, 25);
    }
    stat.add(new THREE.ConeGeometry(1.95, 1.7, 12), new THREE.Matrix4().makeTranslation(Fc.x, yT + 3.65, Fc.z), 24);           // cúpula
    stat.add(new THREE.SphereGeometry(0.35, 8, 6), new THREE.Matrix4().makeTranslation(Fc.x, yT + 4.6, Fc.z), 30);
    // casinha do faroleiro (do lado de fora, longe da pista)
    const hp = Fc.clone().addScaledVector(f.rightH, 5).addScaledVector(f.fwdH, 3.5);
    const rot = Math.atan2(f.fwdH.x, f.fwdH.z);
    stat.box(hp.x, 3.7, hp.z, 4.2, 2.6, 5.2, 190, rot);
    stat.add(new THREE.BoxGeometry(1, 1, 1), new THREE.Matrix4().makeRotationY(rot).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0))
      .premultiply(new THREE.Matrix4().makeTranslation(hp.x, 5.0, hp.z)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 4)).multiply(new THREE.Matrix4().makeScale(3.2, 3.2, 5.6)), 34);
    ctx.glowsStatic.push({ pos: hp.clone().addScaledVector(f.rightH, -2.15).setY(3.8), size: 1.5, cell: 3, alpha: 0.8, flick: 9 });
  }
  const lantern = V(Fc.x, 3.4 + 20 + 1.6, Fc.z);
  World.addLight(lantern.clone(), 1, 'farol');
  const lighthouse = { lantern, period: 7, glare: 0 };
  ctx.lighthouse = lighthouse;
  const farRefl = { pos: V(0, WATER_Y + 0.03, 0), w: 3, len: 1.6, bright: 0.7, ph: 0 };
  ctx.reflections.push(farRefl);
  {
    const dirB = new THREE.Vector3(), toCam = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), sc = new THREE.Vector3(9, 9, 150);
    const glarePos = new THREE.Vector3();
    const UZ = new THREE.Vector3(0, 0, 1);
    ctx.frameFns.push((dt, W, c) => {
      const t = W.time;
      const cam = W.camera.position;
      toCam.set(cam.x - lantern.x, 0, cam.z - lantern.z);
      const dist = toCam.length();
      toCam.divideScalar(dist || 1);
      let glare = 0;
      for (let b = 0; b < 2; b++) {
        const a = t * Math.PI * 2 / lighthouse.period + b * Math.PI;
        dirB.set(Math.cos(a), -0.1, Math.sin(a)).normalize();
        q.setFromUnitVectors(UZ, dirB);
        m.compose(lantern, q, sc);
        c.beams.setMatrixAt(b, m);
        const dot = (dirB.x * toCam.x + dirB.z * toCam.z) / Math.hypot(dirB.x, dirB.z);
        glare = Math.max(glare, THREE.MathUtils.smoothstep(dot, 0.9, 0.997));
      }
      // ofuscamento: some com a distância (perto do Grampo é forte)
      glare *= THREE.MathUtils.clamp(1.3 - dist / 260, 0, 1);
      lighthouse.glare = glare;
      c.glows.push(lantern, 7, 7, 0, 1);
      if (glare > 0.01) {
        glarePos.copy(lantern).addScaledVector(toCam, 3).setY(lantern.y);
        const sz = 10 + 120 * glare * glare;
        c.glows.push(glarePos, sz, sz, 2, 0.3 + 0.7 * glare);
      }
      farRefl.pos.set(lantern.x + toCam.x * 10, WATER_Y + 0.03, lantern.z + toCam.z * 10);
      farRefl.bright = 0.45 + 0.8 * glare;
    });
  }

  // ---------- Reflexos tremidos na água ----------
  {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5); // começa na base, vai para -Z
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
    registerBoil(mat, streakTexture());
    const R = ctx.reflections;
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, R.length));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    World.scene.add(mesh);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), col = new THREE.Color();
    ctx.frameFns.push((dt, W) => {
      const cam = W.camera.position, t = W.time;
      for (let i = 0; i < R.length; i++) {
        const r = R[i];
        const dx = cam.x - r.pos.x, dz = cam.z - r.pos.z, dist = Math.hypot(dx, dz) || 1;
        // faixa deitada na água, esticada em direção à câmera
        q.setFromAxisAngle(axY, Math.atan2(-dx / dist, -dz / dist));
        const len = THREE.MathUtils.clamp(dist * 0.5, 6, 42) * r.len;
        const wob = 1 + 0.3 * Math.sin(t * 3.1 + r.ph) * Math.sin(t * 1.7 + r.ph * 0.3);
        m.compose(r.pos, q, sc.set(r.w * wob, 1, len));
        mesh.setMatrixAt(i, m);
        const b = r.bright * (0.75 + 0.25 * Math.sin(t * 5 + r.ph * 1.3));
        mesh.setColorAt(i, col.setRGB(b, b, b));
      }
      mesh.count = R.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      // água "correndo" devagar
      const off = (t * 0.012) % 1;
      for (const tx of wmaps) tx.offset.set(off, off * 0.3);
    });
  }

  // ---------- Névoa baixa (cartões cilíndricos que derivam) ----------
  {
    const fogB = new SpriteBatch(World, fogTexture(), { max: 40, cols: 1, mode: 'cylinder', renderOrder: 1 });
    const cards = [];
    for (let i = 0; i < 34; i++) {
      const s = THREE.MathUtils.lerp(Q0 - 10, cs[16] + 30, rnd());
      const d = -8 + rnd() * 70;
      flatFrame(path, s, f);
      const base = d < QUAY_D ? path.toWorld(s, Math.min(d, edge(s)), 0, new THREE.Vector3()) : quayPt(s, d).setY(WATER_Y);
      if (d < QUAY_D && d > edge(s)) base.copy(quayPt(s, d));
      cards.push({ base, fwd: f.fwdH.clone(), y: base.y + 1.1 + rnd() * 0.9, w: 20 + rnd() * 14, h: 4 + rnd() * 2, ph: rnd() * 6.28, sp: 0.05 + rnd() * 0.08, a: 0.35 + rnd() * 0.3 });
    }
    const p = new THREE.Vector3();
    ctx.frameFns.push((dt, W) => {
      const cam = W.camera, t = W.time;
      fogB.begin(cam);
      for (const c of cards) {
        p.copy(c.base).addScaledVector(c.fwd, Math.sin(t * c.sp + c.ph) * 7);
        p.y = c.y + Math.sin(t * 0.3 + c.ph) * 0.3;
        const dist = p.distanceTo(cam.position);
        const a = c.a * THREE.MathUtils.smoothstep(dist, 5, 22);   // some quando a câmera atravessa
        fogB.push(p, c.w, c.h, 0, a);
      }
      fogB.end();
    });
  }
}
const axY = new THREE.Vector3(0, 1, 0);
