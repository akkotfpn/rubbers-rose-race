// =============================================================
// portTrain.js — Ponte ferroviária ao lado do Viaduto da Estação,
// a "Estação Central" (galpão onde o trem nasce/some) e o trem a
// vapor: locomotiva + tênder + 3 vagões low poly com contorno,
// janelas com passageiros desenhados (line boil), fumaça de cartum
// (às vezes em forma de "?" e "!"), farol da locomotiva e apito
// sintetizado com Web Audio (mais alto quanto mais perto do carro).
//
// A ponte corre reta em z = -150 (zNorte = 150), 25 m ao norte do
// viaduto (zNorte 125), do galpão (x 300..385) até sumir na neblina
// a oeste (x -620). Pilares só onde há folga da pista (Clearance).
// =============================================================
import * as THREE from 'three';
import { boilFlatMaterial, addOutline } from '../core/toon.js';
import { GeoBuilder, vertexToonMaterial, windowAtlas, addSignQuad } from './portKit.js';

const RZ = -150;          // z (Three) do eixo da ferrovia
const RAIL_Y = 12.55;     // topo do trilho
const XW_FOG = -620, XE = 300;      // ponte: ponta oeste (some na neblina) .. frente do galpão
const SHED0 = 300, SHED1 = 385;     // galpão da estação (x)
const TRAIN_LEN = 66;

export function buildTrain(ctx) {
  const { World, iron, stat, clr } = ctx;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // ---------- Algo da cidade bloqueia o corredor da ferrovia? ----------
  // Raios horizontais saindo da estação para oeste; se baterem num
  // prédio, a ferrovia termina num pórtico de túnel antes dele.
  const XW = findWestEnd(World);
  const tunnel = XW > XW_FOG;
  ctx.railWest = XW;

  // ---------- Ponte ferroviária (vigas-caixão em segmentos de 6 m) ----------
  const SEG = 6;
  for (let x = XW; x < XE; x += SEG) {
    const x2 = Math.min(XE, x + SEG + 0.05);
    for (const dz of [-2.3, 2.3]) {
      iron.beam(V(x, 11.85, RZ + dz), V(x2, 11.85, RZ + dz), 0.35, 2.1, 58);    // vigas laterais
      iron.beam(V(x, 13.6, RZ + dz * 1.05), V(x2, 13.6, RZ + dz * 1.05), 0.12, 0.12, 80); // guarda-corpo
    }
    iron.beam(V(x, 11.9, RZ), V(x2, 11.9, RZ), 4.5, 0.35, 45);                  // laje
    for (const dz of [-0.72, 0.72]) iron.beam(V(x, RAIL_Y - 0.08, RZ + dz), V(x2, RAIL_Y - 0.08, RZ + dz), 0.1, 0.16, 150); // trilhos
    for (let xx = x + 0.75; xx < x2; xx += 1.5) iron.box(xx, 12.2, RZ, 0.28, 0.16, 2.7, 35);   // dormentes
    // montantes do guarda-corpo
    for (const dz of [-2.4, 2.4]) iron.beam(V(x, 12.9, RZ + dz), V(x, 13.7, RZ + dz), 0.1, 0.1, 70);
  }
  // Pórtico de túnel (quando um prédio fecha o caminho a oeste)
  if (tunnel) {
    const x0 = XW - 6, x1 = XW;
    stat.box((x0 + x1) / 2, 15.5, RZ, x1 - x0, 9, 9, 86);                       // bloco de pedra
    stat.box(x1 + 0.3, 20.3, RZ, 0.8, 0.8, 9.6, 112);                           // cornija
    for (const s of [-1, 1]) stat.box(x1 + 0.25, 15.5, RZ + s * 3.4, 0.6, 9, 1.0, 104); // ombreiras
    stat.box(x1 + 0.25, 19.3, RZ, 0.6, 0.8, 6.8, 104);                          // verga
    // boca escura do túnel (virada para leste)
    stat.quad(V(x1 + 0.06, 11.0, RZ + 2.9), V(x1 + 0.06, 11.0, RZ - 2.9), V(x1 + 0.06, 18.9, RZ - 2.9), V(x1 + 0.06, 18.9, RZ + 2.9), 4);
    stat.box(x0 + 2, 5.25, RZ, 3, 11.2, 4.4, 88);                                // pilar sob o pórtico
  }

  // Pilares de pedra a cada 30 m — só onde não invadem a pista
  for (let x = XW + (tunnel ? 20 : 15); x < XE - 5; x += 30) {
    const c = Math.min(clr.at(x - 1.6, RZ - 2.6), clr.at(x + 1.6, RZ + 2.6), clr.at(x - 1.6, RZ + 2.6), clr.at(x + 1.6, RZ - 2.6));
    if (c < 2) { ctx.warn.push(`pilar ferrovia x=${x} pulado (folga ${c.toFixed(1)})`); continue; }
    stat.box(x, 5.25, RZ, 2.6, 11.2, 4.4, 88);
    stat.box(x, 10.9, RZ, 3.2, 0.6, 5.2, 110);        // capitel
    stat.box(x, 0.6, RZ, 3.4, 1.4, 5.4, 70);          // sapata
  }

  // ---------- Galpão da Estação Central ----------
  {
    const zc = RZ, half = 9, x0 = SHED0, x1 = SHED1;
    const xm = (x0 + x1) / 2, L = x1 - x0;
    stat.box(xm, 5.5, zc, L, 11.6, half * 2, 92);                 // base de pedra
    stat.box(xm, 11.6, zc, L + 0.8, 0.6, half * 2 + 0.8, 120);    // cornija
    // paredes laterais e do fundo (o trem fica escondido aqui dentro)
    stat.box(xm, 16.5, zc - half + 0.5, L, 9.2, 1, 78);
    stat.box(xm, 16.5, zc + half - 0.5, L, 9.2, 1, 78);
    stat.box(x1 - 0.5, 16.5, zc, 1, 9.2, half * 2, 78);
    // fachada oeste com a boca do túnel (vão de 5,6 m)
    for (const s of [-1, 1]) stat.box(x0 + 0.5, 16.5, zc + s * (half + 2.8) / 2, 1.2, 9.2, half - 2.8, 84);
    stat.box(x0 + 0.5, 19.9, zc, 1.2, 2.4, 5.6, 84);
    // arco da boca (degraus)
    for (let k = 0; k < 3; k++) stat.box(x0 + 0.2, 18.4 + k * 0.5, zc, 1.4, 0.5, 5.8 - (2 - k) * 1.6, 60 + k * 10);
    // telhado de duas águas
    const roof = (s) => {
      const a = V(x0 - 1, 21.1, zc + s * (half + 1.2)), b = V(x0 - 1, 25.6, zc);
      const m = new THREE.Matrix4();
      const len = a.distanceTo(b);
      // cada água: caixa fina inclinada ao longo do galpão
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const ang = Math.atan2(b.y - a.y, Math.abs(b.z - a.z));
      m.makeRotationX(s > 0 ? ang : -ang);
      m.scale(new THREE.Vector3(L + 2, 0.5, len));
      m.setPosition(xm, mid.y, zc + s * (half + 1.2) / 2);
      stat.add(new THREE.BoxGeometry(1, 1, 1), m, 40);
    };
    roof(-1); roof(1);
    // empena (triângulo da frente) feita de degraus
    for (let k = 0; k < 5; k++) stat.box(x0 + 0.4, 21.4 + k * 0.9, zc, 0.8, 0.9, (half * 2) * (1 - k / 5.2), 96);
    // relógio da estação na empena
    stat.add(new THREE.CylinderGeometry(1.3, 1.3, 0.4, 16).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(x0 - 0.1, 24.4, zc), 235);
    ctx.glowsStatic.push({ pos: V(x0 - 0.6, 24.4, zc), size: 5, cell: 0, alpha: 0.45 });
    // placa "ESTAÇÃO CENTRAL" sobre a boca, virada para oeste
    const p = (z, y) => V(x0 - 0.25, y, zc + z);
    addSignQuad(ctx.signQuads, p(-7, 21.2), p(7, 21.2), p(7, 22.9), p(-7, 22.9), 1);
    // janelas acesas no galpão (halos)
    for (let x = x0 + 8; x < x1 - 4; x += 11) for (const s of [-1, 1]) ctx.glowsStatic.push({ pos: V(x, 17.5, zc + s * (half + 0.2)), size: 2.6, cell: 3, alpha: 0.6, flick: x * 0.1 });
    // confere folga do galpão
    for (const [x, z] of [[x0, zc - half], [x0, zc + half], [x1, zc - half], [x1, zc + half]]) {
      const c = clr.at(x, z); if (c < 2) ctx.warn.push(`galpão encosta na pista (${c.toFixed(1)} m)`);
    }
  }

  // ---------- O trem (geometria local: frente em x=0, corpo para -x) ----------
  const gb = new GeoBuilder();
  const win = new GeoBuilder();
  const cyl = (rt, rb, h, seg = 14) => new THREE.CylinderGeometry(rt, rb, h, seg);
  const M = () => new THREE.Matrix4();
  const wheel = (x, r, z) => {
    gb.add(cyl(r, r, 0.3, 14).rotateX(Math.PI / 2), M().makeTranslation(x, r, z), 18);
    gb.add(cyl(r * 0.55, r * 0.55, 0.34, 10).rotateX(Math.PI / 2), M().makeTranslation(x, r, z), 175);
  };
  // Locomotiva
  gb.box(-6.5, 1.15, 0, 13, 0.5, 2.8, 30);                                   // chassi
  gb.add(cyl(1.25, 1.25, 7.2, 16).rotateZ(Math.PI / 2), M().makeTranslation(-4.4, 2.75, 0), 34); // caldeira
  for (const x of [-2.2, -4.6, -7]) gb.add(cyl(1.31, 1.31, 0.18, 16).rotateZ(Math.PI / 2), M().makeTranslation(x, 2.75, 0), 150); // cintas
  gb.add(cyl(1.34, 1.34, 1.1, 16).rotateZ(Math.PI / 2), M().makeTranslation(-0.9, 2.75, 0), 24); // caixa de fumaça
  gb.add(cyl(0.95, 0.95, 0.1, 16).rotateZ(Math.PI / 2), M().makeTranslation(-0.32, 2.75, 0), 70); // porta
  gb.add(cyl(0.8, 0.42, 2.0, 12), M().makeTranslation(-1.4, 4.9, 0), 18);   // chaminé de cartum (boca larga)
  gb.add(cyl(0.88, 0.88, 0.2, 12), M().makeTranslation(-1.4, 5.95, 0), 60);
  gb.add(new THREE.SphereGeometry(0.62, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), M().makeTranslation(-4.6, 3.85, 0), 165); // domo
  gb.add(cyl(0.22, 0.22, 0.7, 8), M().makeTranslation(-6.4, 4.3, 0), 200);   // apito
  gb.box(-0.55, 4.15, 0, 0.7, 0.7, 0.8, 210);                                // lanterna
  gb.box(-10.5, 3.0, 0, 4, 3.2, 3.0, 52);                                    // cabine
  gb.box(-10.5, 4.75, 0, 4.6, 0.3, 3.5, 22);                                 // teto da cabine
  gb.box(0.45, 0.65, 0, 1.0, 0.7, 2.6, 60);                                  // limpa-trilhos
  gb.add(new THREE.BoxGeometry(1, 1, 1), M().makeRotationZ(-0.6).premultiply(M().makeTranslation(0.6, 0.55, 0)).multiply(M().makeScale(1.3, 0.2, 2.6)), 75);
  for (const z of [-1.35, 1.35]) {
    for (const x of [-3.2, -5.4, -7.6]) wheel(x, 0.95, z);
    wheel(-1.3, 0.5, z);
    gb.box(-5.4, 0.95, z * 1.16, 4.6, 0.18, 0.12, 140);                     // biela
  }
  // janelas da cabine
  addWin(win, -9.2, 3.3, 1.0, 0.8, 0);
  // Tênder
  gb.box(-15.3, 2.25, 0, 4.2, 2.6, 2.9, 44);
  gb.box(-15.3, 3.7, 0, 3.8, 0.4, 2.5, 12);
  for (const z of [-1.35, 1.35]) for (const x of [-14.1, -16.5]) wheel(x, 0.5, z);
  // 3 vagões de passageiros
  const rnd = Util.rng(77);
  for (let c = 0; c < 3; c++) {
    const a = -18.2 - c * 15.9, xm = a - 7.5;
    gb.box(xm, 2.65, 0, 15, 3.1, 2.9, 82);                                   // caixa
    gb.box(xm, 1.35, 0, 15.05, 0.5, 2.95, 38);                               // faixa baixa
    gb.box(xm, 4.35, 0, 15.3, 0.3, 3.2, 28);                                 // teto
    gb.box(xm, 4.65, 0, 13, 0.3, 1.6, 28);                                   // claraboia
    gb.box(a - 15.3, 2.4, 0, 0.6, 2.4, 1.6, 30);                             // sanfona
    for (const z of [-1.35, 1.35]) for (const x of [a - 2.2, a - 3.4, a - 11.6, a - 12.8]) wheel(x, 0.45, z);
    for (let w = 0; w < 7; w++) {
      const x = a - 1.6 - w * 1.95;
      for (const side of [-1, 1]) {
        const r = rnd();
        addWin(win, x, 2.95, 1.2, 1.15, side, r < 0.45 ? 0 : r < 0.65 ? 1 : r < 0.85 ? 2 : 3);
      }
    }
  }
  function addWin(b, x, y, w, h, side, cell = 0) {
    // side 0 = vidro da frente da cabine (as duas laterais)
    const sides = side === 0 ? [-1, 1] : [side];
    for (const sd of sides) {
      const z = sd * 1.47;
      const p = (dx, dy) => new THREE.Vector3(x + dx, y + dy, z);
      const n0 = b.count;
      if (sd > 0) b.quad(p(-w / 2, -h / 2), p(w / 2, -h / 2), p(w / 2, h / 2), p(-w / 2, h / 2), 255);
      else b.quad(p(w / 2, -h / 2), p(-w / 2, -h / 2), p(-w / 2, h / 2), p(w / 2, h / 2), 255);
      const u0 = cell / 4, u1 = (cell + 1) / 4;
      const uv = [[u0, 0], [u1, 0], [u1, 1], [u0, 0], [u1, 1], [u0, 1]];
      for (let i = 0; i < 6; i++) { b.uv[(n0 + i) * 2] = uv[i][0]; b.uv[(n0 + i) * 2 + 1] = uv[i][1]; }
    }
  }

  const group = new THREE.Group();
  const body = new THREE.Mesh(gb.build(), vertexToonMaterial());
  addOutline(body, 0.07, 'normal');
  const winMesh = new THREE.Mesh(win.build(), boilFlatMaterial(windowAtlas(), 235));
  group.add(body, winMesh);
  group.visible = false;
  World.scene.add(group);

  // ---------- Estado do trem ----------
  const tr = {
    group, active: false, dir: -1, x: 0, v: 0, vmax: 25, idle: 20, chuff: 0, whistled: false,
    head: new THREE.Vector3(), chimney: new THREE.Vector3(), puffT: 0, qT: 4,
  };
  ctx.train = tr;
  const puffs = [];     // { pos, vel, age, life, size, cell, rot, spin }
  ctx.trainPuffs = puffs;

  const start = (dir) => {
    tr.active = true; tr.dir = dir; tr.whistled = false;
    if (dir < 0) { tr.x = SHED0 + 12; tr.v = 6; }   // sai do galpão rumo a oeste (mesmo sentido do carro)
    else { tr.x = tunnel ? XW - 4 : XW - 10; tr.v = tr.vmax; }   // vem do oeste (neblina ou túnel) rumo à estação
    group.visible = true;
  };
  ctx.startTrain = start;  // depuração: RHR.World.port.startTrain(-1)

  // Lógica a 60 Hz: dispara o trem quando o carro chega ao fim da descida
  World.addUpdater((dt, W) => {
    const car = W.race && W.race.player;
    const ps = car ? W.path.wrap(car.s) : 0;
    const cs = W.path.controlS;
    if (!tr.active) {
      tr.idle += dt;
      const near = ps > cs[8] - 70 && ps < cs[8] + 10;
      const far = ps < cs[7] || ps > cs[12] + 50;
      if (near && tr.idle > 6) start(-1);
      else if (far && tr.idle > 30) start(1);
      return;
    }
    tr.v = Math.min(tr.vmax, tr.v + 4 * dt);
    tr.x += tr.dir * tr.v * dt;
    const tail = tr.x - tr.dir * TRAIN_LEN;
    if ((tr.dir < 0 && tail < XW - (tunnel ? 2 : 20)) || (tr.dir > 0 && tr.x > SHED1 - 3)) {
      tr.active = false; tr.idle = 0; group.visible = false;
    }
  });

  // Por quadro: posição, balanço, fumaça, farol, som
  const camPos = new THREE.Vector3(), tmp = new THREE.Vector3(), camRight = new THREE.Vector3();
  const qBeam = new THREE.Quaternion(), mBeam = new THREE.Matrix4(), sBeam = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const rndP = Util.rng(5);
  ctx.frameFns.push((dt, W, c) => {
    const cam = W.camera;
    camPos.copy(cam.position);
    // ---- partículas de fumaça (vivem mesmo depois do trem sumir) ----
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.age += dt;
      if (p.age >= p.life) { puffs[i] = puffs[puffs.length - 1]; puffs.pop(); continue; }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.y *= 1 - 0.6 * dt;
      p.rot += p.spin * dt;
      const t = p.age / p.life;
      const sz = p.size * (0.45 + 0.9 * Math.sqrt(t));
      const a = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      c.puffs.push(p.pos, sz, sz, p.cell, a, p.cell >= 2 ? Math.sin(p.age * 3) * 0.15 : p.rot);
    }
    if (!tr.active) { c.beams && c.beams.setMatrixAt(2, zero); trainSound(tr, null, dt); return; }

    group.position.set(tr.x, RAIL_Y, RZ);
    group.rotation.y = tr.dir > 0 ? 0 : Math.PI;
    tr.chuff += tr.v * dt / 4.5;                     // ~5 baforadas/s a 25 m/s
    group.scale.set(1, 1 + 0.03 * Math.sin(tr.chuff * Math.PI * 2), 1);
    group.updateMatrixWorld(true);
    tr.head.set(tr.x + tr.dir * 0.2, RAIL_Y + 4.15, RZ);
    tr.chimney.set(tr.x - tr.dir * 1.4, RAIL_Y + 6.1, RZ);
    const inShed = (tr.dir < 0 && tr.x > SHED0 + 1) || (tr.dir > 0 && tr.x > SHED0 + 2) || (tunnel && tr.x < XW + 1);

    // baforada a cada "chuff"
    tr.puffT += dt;
    const period = 4.5 / Math.max(4, tr.v);
    if (tr.puffT >= period && puffs.length < 70 && !inShed) {
      tr.puffT = 0;
      tr.qT -= period;
      let cell = rndP() < 0.5 ? 0 : 1, size = 3 + rndP() * 1.5;
      if (tr.bang) { cell = 3; size = 6; tr.bang = false; }             // "!" logo depois do apito
      else if (tr.qT <= 0) { tr.qT = 3 + rndP() * 4; if (rndP() < 0.35) { cell = 2; size = 5; } }  // "?" de vez em quando
      puffs.push({
        pos: tr.chimney.clone(), vel: new THREE.Vector3(tr.dir * tr.v * 0.15, 3.2 + rndP(), (rndP() - 0.5) * 1.2),
        age: 0, life: cell >= 2 ? 2.6 : 2.0, size, cell, rot: rndP() * 6, spin: (rndP() - 0.5) * 1.5,
      });
    }

    // farol da locomotiva: brilho + cone
    const dHead = tr.head.distanceTo(camPos);
    if (!inShed) {
      c.glows.push(tr.head, 3.5, 3.5, 1, 1);
      tmp.subVectors(camPos, tr.head).normalize();
      const facing = Math.max(0, tmp.x * tr.dir);       // olhando de frente para a locomotiva → ofusca
      if (facing > 0.6) c.glows.push(tr.head, 6 + 30 * (facing - 0.6), 6 + 30 * (facing - 0.6), 2, (facing - 0.6) * 1.6);
      if (c.beams) {
        qBeam.setFromUnitVectors(UNIT_Z, tmp.set(tr.dir, -0.12, 0).normalize());
        mBeam.compose(tr.head, qBeam, sBeam.set(5, 5, 60));
        c.beams.setMatrixAt(2, mBeam);
      }
    } else if (c.beams) c.beams.setMatrixAt(2, zero);

    // apito quando passa perto do carro
    const car = W.race && W.race.player;
    const dCar = car ? tr.head.distanceTo(car.pos) : 999;
    if (!tr.whistled && dCar < 130 && !inShed) { tr.whistled = true; tr.bang = true; whistle(); }
    camRight.setFromMatrixColumn(cam.matrixWorld, 0);
    tmp.subVectors(tr.head, camPos).normalize();
    trainSound(tr, { dist: Math.min(dCar, dHead), pan: THREE.MathUtils.clamp(tmp.dot(camRight), -1, 1) * 0.8 }, dt);
  });
}
const UNIT_Z = new THREE.Vector3(0, 0, 1);

// Ponta oeste livre da ferrovia: lança raios da estação para oeste
// contra o que já está na cena (cidade, marcos) acima do deck.
function findWestEnd(World) {
  const objs = [];
  World.scene.traverse(o => {
    if (!(o.isMesh || o.isInstancedMesh) || !o.visible) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.transparent || m.side === THREE.BackSide) return;
    objs.push(o);
  });
  const rc = new THREE.Raycaster();
  rc.far = XE - XW_FOG;
  let block = -Infinity;
  const dir = new THREE.Vector3(-1, 0, 0), o = new THREE.Vector3();
  for (const y of [12.8, 15.5, 18.2]) for (const dz of [-2.4, 0, 2.4]) {
    o.set(XE - 2, y, RZ + dz);
    rc.set(o, dir);
    const h = rc.intersectObjects(objs, false);
    if (h.length && h[0].point.x > block) block = h[0].point.x;
  }
  return block > XW_FOG ? Math.min(XE - 80, block + 6) : XW_FOG;
}

// =============================================================
// Som do trem (Web Audio). Usa Sound.ctx / Sound.master do audio.js
// sem editá-lo. Um "barramento" com volume pela distância + pan.
// =============================================================
let bus = null;
function getBus() {
  if (bus) return bus;
  if (typeof Sound === 'undefined' || !Sound.ready || !Sound.ctx) return null;
  const c = Sound.ctx;
  const gain = c.createGain(); gain.gain.value = 0;
  const pan = c.createStereoPanner ? c.createStereoPanner() : null;
  if (pan) { gain.connect(pan); pan.connect(Sound.master); } else gain.connect(Sound.master);
  bus = { gain, pan, chuffT: 0 };
  return bus;
}

// Volume/pan por quadro + batidas de vapor ("tchuf") quando perto
function trainSound(tr, info, dt) {
  const b = getBus();
  if (!b) return;
  const c = Sound.ctx, t = c.currentTime;
  if (!info) { b.gain.gain.setTargetAtTime(0, t, 0.3); return; }
  const vol = 0.4 / (1 + Math.pow(info.dist / 45, 2));   // (0,4: não estoura perto do trem)
  b.gain.gain.setTargetAtTime(vol, t, 0.1);
  if (b.pan) b.pan.pan.setTargetAtTime(info.pan, t, 0.1);
  b.chuffT += dt;
  const period = 4.5 / Math.max(4, tr.v) / 2;     // 2 tchufs por baforada
  if (vol > 0.04 && b.chuffT >= period) {
    b.chuffT = 0;
    const n = c.createBufferSource(); n.buffer = Sound.noiseBuf;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500 + Math.random() * 250; bp.Q.value = 0.9;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    n.connect(bp); bp.connect(g); g.connect(b.gain);
    n.start(t, Math.random()); n.stop(t + 0.15);
  }
}

// Apito a vapor: acorde menor (sol, si♭, ré) com vibrato, sopro de
// ruído e "caída" de afinação no fim. Dois toques: curto e longo.
function whistle() {
  const b = getBus();
  if (!b) return;
  const c = Sound.ctx, t0 = c.currentTime + 0.02;
  const out = c.createGain(); out.gain.value = 0.0001;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.Q.value = 2;
  lp.connect(out); out.connect(b.gain);
  const lfo = c.createOscillator(); lfo.frequency.value = 5.5;
  const lfoG = c.createGain(); lfoG.gain.value = 5;
  lfo.connect(lfoG);
  const blasts = [[0, 0.55], [0.75, 2.4]];
  const oscs = [];
  for (const f of [392, 466.2, 587.3]) {
    const o = c.createOscillator(); o.type = 'sawtooth';
    lfoG.connect(o.frequency);
    for (const [a, e] of blasts) {
      o.frequency.setValueAtTime(f * 0.93, t0 + a);
      o.frequency.exponentialRampToValueAtTime(f, t0 + a + 0.12);
      o.frequency.setValueAtTime(f, t0 + e - 0.22);
      o.frequency.exponentialRampToValueAtTime(f * 0.9, t0 + e);
    }
    const g = c.createGain(); g.gain.value = 0.12;
    o.connect(g); g.connect(lp);
    oscs.push(o);
  }
  // sopro (ruído filtrado)
  const n = c.createBufferSource(); n.buffer = Sound.noiseBuf; n.loop = true;
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.2;
  const ng = c.createGain(); ng.gain.value = 0.25;
  n.connect(bp); bp.connect(ng); ng.connect(out);
  // envelope dos dois toques
  const G = out.gain;
  for (const [a, e] of blasts) {
    G.setValueAtTime(0.0001, t0 + a);
    G.exponentialRampToValueAtTime(0.5, t0 + a + 0.06);
    G.setValueAtTime(0.5, t0 + e - 0.2);
    G.exponentialRampToValueAtTime(0.0001, t0 + e);
  }
  const end = t0 + 2.5;
  for (const o of oscs) { o.start(t0); o.stop(end); }
  lfo.start(t0); lfo.stop(end); n.start(t0); n.stop(end);
}
