// =============================================================
// city.js — A CIDADE (agente Cidade).
//   • Prédios 3D low poly com fachadas desenhadas (atlas + line boil),
//     topos art déco escalonados, cornijas, caixas d'água, agulhas,
//     toldos listrados 3D e letreiros verticais (HOTEL, JAZZ, CAFÉ...).
//   • Postes art déco duplos na pista inteira (a cada ~30 m, lados
//     alternados), globos sem luz + halo aditivo.
//   • Mobiliário: hidrantes, latas de lixo com espinha de peixe,
//     placas "AV. MEIA-NOITE / R. DO JAZZ".
//   • Céu: 2 anéis de silhueta da cidade, lua sonolenta enorme,
//     nuvens escuras passando devagar.
// Ideias do IDEIAS.md:
//   #8  Holofotes varrendo o céu — 2 fachos aditivos girando.
//   #38 Cadeia de lampiões acendendo em onda — na contagem os postes
//       acendem em sequência à frente do carro; na corrida os postes
//       distantes acendem (tremelicando) quando o carro se aproxima.
//   (+ #13 de brinde: letreiros de néon com pisca-pisca de mau contato.)
// Orçamento: ≤ 40 draw calls (usa 12).
// =============================================================
import * as THREE from 'three';
import { boilTextures, boilFlatMaterial } from '../core/toon.js';
import { SIDEWALK } from './trackPath.js';
import * as ART from './cityArt.js';
import { PropBatch, QuadBatch, mat, propMaterial, outlineMat, facadeMaterial, signMaterial,
  globeMaterial, haloMaterial, bindWave } from './cityGeo.js';

const MARGIN = 2.0;          // folga além da calçada (m)
const FLOOR = 3.5;           // altura de um andar
const GROUND_H = 4.6;        // altura do térreo
const TILE = 14;             // uma célula do atlas = 14 m
const LAMP_STEP = 30;        // poste a cada 30 m
const RACE_REACH = 220;      // na corrida: postes acesos até 220 m à frente

// célula em pixels → (u0, v0, du, dv) no atlas (canvas com flipY)
function cellUV(r, W, H) { return [r[0] / W, 1 - (r[1] + r[3]) / H, r[2] / W, r[3] / H]; }

export function build(World) {
  const path = World.path, L = path.L, N = path.N, CS = path.controlS;
  const P = path.P, WD = path.W;
  const scene = World.scene;
  const rng = Util.rng(4242);
  const timeU = { value: 0 };

  const FC = {};
  for (const k in ART.FACADE_CELLS) {
    const v = ART.FACADE_CELLS[k];
    FC[k] = Array.isArray(v[0]) ? v.map(r => cellUV(r, ART.FACADE_W, ART.FACADE_H)) : cellUV(v, ART.FACADE_W, ART.FACADE_H);
  }
  const SC = {
    V: ART.SIGN_CELLS.V.map(r => cellUV(r, ART.SIGN_W, ART.SIGN_H)),
    BLADE: ART.SIGN_CELLS.BLADE.map(r => cellUV(r, ART.SIGN_W, ART.SIGN_H)),
  };

  const props = new PropBatch();
  const facades = new QuadBatch({ aCell: 4, aShade: 1 });
  const signs = new QuadBatch({ aBlink: 1 });
  const f = {};

  // ---- Sombra chapada por direção da face (luz da lua vem de noroeste) ----
  const LX = -0.8, LZ = 0.6;
  const shadeOf = (nx, nz) => 0.5 + 0.5 * Math.max(0, nx * LX + nz * LZ);

  // =============================================================
  // 1) PRÉDIOS — teste de pegada contra TODAS as amostras da pista
  // =============================================================
  const placed = [];
  const exclusions = [];   // círculos proibidos {x, z, r}
  // Teatro (agente Marcos): lado de fora da Curva do Teatro, perto de P3
  { const p = path.toWorld(CS[3], -30); exclusions.push({ x: p.x, z: p.z, r: 55 }); }
  // Áreas reservadas pelos Marcos (coordenadas de pista s, d): viram uma
  // grade de pontos; nenhum prédio pode conter um desses pontos (folga 1,5 m).
  const reserved = [];
  function reserve(s0, s1, dFn0, dFn1) {
    for (let s = s0; s <= s1; s += 2) {
      path.sample(path.wrap(s), f);
      const a = dFn0(f.width), b = dFn1(f.width);
      for (let d = Math.min(a, b); d <= Math.max(a, b) + 0.01; d += 2) {
        const p = path.toWorld(path.wrap(s), d); reserved.push(p.x, p.z);
      }
    }
  }
  // corredor da ferrovia do Porto (o trem atravessa a avenida e o rio)
  for (let x = -620; x <= 385; x += 2) for (let z = -158; z <= -142; z += 2) reserved.push(x, z);
  reserve(L - 42, L - 18, () => 13, () => 25);                                   // torre do relógio
  reserve(12, 62, () => -12, () => -20);                                         // arquibancada
  reserve(CS[3] - 17, CS[3] + 17, () => -17, () => -29);                         // teatro
  reserve(CS[6], CS[8] < CS[6] ? CS[8] + L : CS[8], w => -(w / 2 + SIDEWALK), w => -(w / 2 + SIDEWALK + 6.5)); // terraço/muro do Mirante

  function fits(b) {
    const reach = b.hw + b.hd + SIDEWALK + MARGIN + 10;
    for (let i = 0; i < N; i++) {
      const px = P[i * 3] - b.cx, pz = P[i * 3 + 2] - b.cz;
      if (px * px + pz * pz > reach * reach) continue;
      const lx = Math.abs(px * b.fx + pz * b.fz) - b.hw, lz = Math.abs(px * b.ox + pz * b.oz) - b.hd;
      const dist = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
      if (dist < WD[i] / 2 + SIDEWALK + MARGIN) return false;
    }
    for (const e of exclusions) if (Math.hypot(b.cx - e.x, b.cz - e.z) < e.r + Math.max(b.hw, b.hd)) return false;
    for (let i = 0; i < reserved.length; i += 2) {
      const px = reserved[i] - b.cx, pz = reserved[i + 1] - b.cz;
      if (Math.abs(px * b.fx + pz * b.fz) < b.hw + 1.5 && Math.abs(px * b.ox + pz * b.oz) < b.hd + 1.5) return false;
    }
    for (const a of placed) if (obbOverlap(a, b)) return false;
    return true;
  }
  function obbOverlap(a, b) {
    const tx = b.cx - a.cx, tz = b.cz - a.cz;
    for (const [axx, axz] of [[a.fx, a.fz], [a.ox, a.oz], [b.fx, b.fz], [b.ox, b.oz]]) {
      const ra = a.hw * Math.abs(a.fx * axx + a.fz * axz) + a.hd * Math.abs(a.ox * axx + a.oz * axz);
      const rb = b.hw * Math.abs(b.fx * axx + b.fz * axz) + b.hd * Math.abs(b.ox * axx + b.oz * axz);
      if (Math.abs(tx * axx + tz * axz) > ra + rb + 0.4) return false;
    }
    return true;
  }

  // Caixa com fachadas: faces verticais + topo. opts.front = {ground, upper}
  function box(b, cx, cz, hw, hd, y0, y1, faceCells, yg) {
    const faces = [
      [-b.ox, -b.oz, hw, hd, 'front'], [b.ox, b.oz, hw, hd, 'back'],
      [b.fx, b.fz, hd, hw, 'side'], [-b.fx, -b.fz, hd, hw, 'side'],
    ];
    for (const [nx, nz, half, dist, kind] of faces) {
      const fx = cx + nx * dist, fz = cz + nz * dist;
      const sh = shadeOf(nx, nz);
      const wTiles = (half * 2) / TILE;
      const cells = faceCells[kind];
      let y = y0;
      if (cells.ground != null && yg != null) {
        if (yg > y0 + 0.2) {   // fundação de pedra abaixo do nível da rua
          facades.wall(fx, fz, nx, nz, half, y0, yg, [0, 0], [wTiles, (yg - y0) / TILE], { aCell: FC.STONE, aShade: sh });
        }
        const n = Math.max(1, Math.round(wTiles));
        facades.wall(fx, fz, nx, nz, half, yg, yg + GROUND_H, [0, 0.002], [n, 0.998], { aCell: FC.G[cells.ground], aShade: sh });
        y = yg + GROUND_H;
      }
      if (y1 > y + 0.1) facades.wall(fx, fz, nx, nz, half, y, y1, [0, 0], [wTiles, (y1 - y) / TILE], { aCell: cells.upper, aShade: sh });
    }
    // topo (telhado)
    const c = (a, o) => [cx + b.fx * a + b.ox * o, y1, cz + b.fz * a + b.oz * o];
    facades.quadFacing(c(-hw, -hd), c(hw, -hd), c(hw, hd), c(-hw, hd), [0.01, 0.01], [0.99, 0.99], [0, 1, 0],
      { aCell: FC.ROOF, aShade: 0.8 });
    // contorno (casca) + cornija
    const yaw = Math.atan2(-b.fz, b.fx);
    const m = mat(cx, (y0 + y1) / 2, cz, 0, yaw, 0);
    props.part('box', [hw * 2, y1 - y0, hd * 2], null, m, 0.22);
    props.part('box', [hw * 2 + 0.5, 0.45, hd * 2 + 0.5], 110, mat(cx, y1, cz, 0, yaw, 0), 0.06);
  }

  // Protótipos (geometria local) reaproveitados com addBatch
  const waterTower = new PropBatch();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) waterTower.part('box', [0.14, 2.4, 0.14], 28, mat(sx * 1.1, 1.2, sz * 1.1), 0.03);
  waterTower.part('box', [2.4, 0.08, 0.08], 28, mat(0, 1.2, 1.1, 0, 0, 0.7), 0);
  waterTower.part('box', [2.4, 0.08, 0.08], 28, mat(0, 1.2, -1.1, 0, 0, -0.7), 0);
  waterTower.part('cyl', [1.6, 1.6, 2.6, 12], 82, mat(0, 3.7, 0));
  for (const y of [2.8, 3.7, 4.6]) waterTower.part('cyl', [1.64, 1.64, 0.1, 12], 36, mat(0, y, 0), 0);
  waterTower.part('cone', [1.8, 1.3, 12], 50, mat(0, 5.65, 0));
  waterTower.part('sph', [0.14, 6], 50, mat(0, 6.35, 0), 0.03);

  const spire = new PropBatch();
  spire.part('box', [1.6, 1.2, 1.6], 95, mat(0, 0.6, 0), 0.06);
  spire.part('cone', [0.55, 7, 6], 120, mat(0, 4.7, 0), 0.06);
  spire.part('sph', [0.22, 6], 230, mat(0, 8.3, 0), 0.04);

  // Letreiro vertical saindo da fachada (dois lados) + braçadeiras
  function verticalSign(b, cx, cz, hw, hd, yg, word, phase) {
    const side = rng() < 0.5 ? -1 : 1;
    const fx0 = cx - b.ox * hd + b.fx * side * (hw - 1.2), fz0 = cz - b.oz * hd + b.fz * side * (hw - 1.2);
    const y0 = yg + GROUND_H + 0.4, y1 = y0 + 6.5;
    const ix = fx0 - b.ox * 0.25, iz = fz0 - b.oz * 0.25, ox = fx0 - b.ox * 1.35, oz = fz0 - b.oz * 1.35;
    const cell = SC.V[word];
    for (const s of [1, -1]) {
      const nx = b.fx * s, nz = b.fz * s;
      const rx = nz, rz = -nx;     // direita de quem olha esta face
      const inRight = ((ox - ix) * rx + (oz - iz) * rz) < 0;
      const [lx, lz, rx2, rz2] = inRight ? [ox, oz, ix, iz] : [ix, iz, ox, oz];
      signs.quad([lx + nx * 0.03, y0, lz + nz * 0.03], [rx2 + nx * 0.03, y0, rz2 + nz * 0.03],
        [rx2 + nx * 0.03, y1, rz2 + nz * 0.03], [lx + nx * 0.03, y1, lz + nz * 0.03],
        [cell[0], cell[1]], [cell[0] + cell[2], cell[1] + cell[3]], { aBlink: phase });
    }
    const yaw = Math.atan2(-b.fz, b.fx);
    for (const y of [y0 + 0.6, y1 - 0.6]) {
      props.part('box', [0.08, 0.08, 1.4], 30, mat(fx0 - b.ox * 0.7, y, fz0 - b.oz * 0.7, 0, yaw, 0), 0);
    }
    World.addLight(new THREE.Vector3((ix + ox) / 2, (y0 + y1) / 2, (iz + oz) / 2), 0.6, 'sign');
  }

  // Toldo listrado 3D sobre o térreo
  function awning(b, cx, cz, hw, hd, yg) {
    const wa = Math.min(hw * 2 - 1, 9) / 2;
    const fx0 = cx - b.ox * hd, fz0 = cz - b.oz * hd;
    const rx = -b.oz, rz = b.ox;     // ao longo da fachada
    const nx = -b.ox, nz = -b.oz;    // para fora (rua)
    const yIn = yg + 3.5, yOut = yg + 2.9, out = 1.6;
    const pIn = (s) => [fx0 + rx * s * wa + nx * 0.05, yIn, fz0 + rz * s * wa + nz * 0.05];
    const pOut = (s, y) => [fx0 + rx * s * wa + nx * out, y, fz0 + rz * s * wa + nz * out];
    const uMax = (wa * 2) / TILE * 1.6;
    const ex = { aCell: FC.AWN, aShade: 1 };
    const exU = { aCell: FC.AWN, aShade: 0.55 };
    // de cima (listras) e de baixo
    facades.quadFacing(pOut(-1, yOut), pOut(1, yOut), pIn(1), pIn(-1), [0, 0.3], [uMax, 0.999], [nx, 1, nz], ex);
    facades.quadFacing(pOut(-1, yOut), pOut(1, yOut), pIn(1), pIn(-1), [0, 0.3], [uMax, 0.999], [-nx, -1, -nz], exU);
    // babado ondulado na frente (e atrás)
    facades.quadFacing(pOut(-1, yOut - 0.45), pOut(1, yOut - 0.45), pOut(1, yOut), pOut(-1, yOut), [0, 0.001], [uMax, 0.4], [nx, 0, nz], ex);
    facades.quadFacing(pOut(-1, yOut - 0.45), pOut(1, yOut - 0.45), pOut(1, yOut), pOut(-1, yOut), [0, 0.001], [uMax, 0.4], [-nx, 0, -nz], exU);
  }

  const SIGN_FOR_GROUND = [0, 1, 2, 3, 4, -1];   // térreo → palavra do letreiro (-1 = sorteia)
  let nBuildings = 0;

  function makeBuilding(b, row, yg, floors, sectionCine) {
    const top = yg + GROUND_H + floors * FLOOR;
    const variant = Math.floor(rng() * 6);
    let ground = Math.floor(rng() * 6);
    if (sectionCine && rng() < 0.5) ground = 4;
    const upper = FC.U[variant];
    const sideCell = FC.SIDE[Math.floor(rng() * 2)];
    const y0 = Math.min(-0.6, yg - 0.5);
    box(b, b.cx, b.cz, b.hw, b.hd, y0, top,
      { front: { ground, upper }, back: { upper: sideCell }, side: { upper: sideCell } }, yg);
    // letreiro vertical e toldo (só na fila da frente)
    if (row === 0) {
      if (floors >= 2 && rng() < 0.5) {
        let w = SIGN_FOR_GROUND[ground]; if (w < 0) w = Math.floor(rng() * 5);
        verticalSign(b, b.cx, b.cz, b.hw, b.hd, yg, w, rng() < 0.6 ? 1 + rng() * 3 : 0);
      }
      if (ART.GROUND_AWNING[ground]) awning(b, b.cx, b.cz, b.hw, b.hd, yg);
    }
    // topo escalonado art déco
    let cx = b.cx, cz = b.cz, hw = b.hw, hd = b.hd, y = top;
    const yaw = Math.atan2(-b.fz, b.fx);
    const tiers = floors >= 5 ? (rng() < 0.7 ? 1 + (rng() < 0.5 ? 1 : 0) : 0) : 0;
    for (let t = 0; t < tiers; t++) {
      const nhw = hw - FLOOR >= 2.5 ? hw - FLOOR : hw * 0.7, nhd = hd * 0.68;
      cx += b.ox * (hd - nhd) * 0.3; cz += b.oz * (hd - nhd) * 0.3;
      hw = nhw; hd = nhd;
      const ny = y + (2 + Math.floor(rng() * 3)) * FLOOR;
      box(b, cx, cz, hw, hd, y, ny, { front: { upper }, back: { upper }, side: { upper: sideCell } }, null);
      y = ny;
    }
    if (tiers === 2 && rng() < 0.7) props.addBatch(spire, mat(cx, y, cz, 0, yaw, 0));
    else if (hw > 3.5 && hd > 3.5 && rng() < 0.55) {
      const sx = (rng() * 2 - 1) * (hw - 2.2), sz = (rng() * 2 - 1) * (hd - 2.2);
      props.addBatch(waterTower, mat(cx + b.fx * sx + b.ox * sz, y, cz + b.fz * sx + b.oz * sz, 0, rng() * 6, 0));
    }
    placed.push(b);
    nBuildings++;
  }

  // Percorre um trecho de um lado da pista e enfileira prédios
  function street(s0, s1, side, row, opts = {}) {
    if (s1 < s0) s1 += L;
    let s = s0 + rng() * 4;
    const widths = [10.5, 14, 14, 17.5, 21];
    while (s < s1) {
      const w = widths[Math.floor(rng() * widths.length)];
      const hd = (row === 0 ? 5 + rng() * 2.5 : 6 + rng() * 3);
      const sc = path.wrap(s + w / 2);
      path.sample(sc, f);
      let fx = f.fwd.x, fz = f.fwd.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
      // "direita" horizontal = (-fz, fx) no Three (norte = -Z)
      const ox = -fz * side, oz = fx * side;
      const base = f.width / 2 + SIDEWALK + MARGIN + (row === 0 ? 0 : 17);
      let ok = false;
      for (const push of [0.3, 2, 4, 7, 10]) {
        const dd = base + push + hd;
        const b = { cx: f.pos.x + ox * dd, cz: f.pos.z + oz * dd, fx, fz, ox, oz, hw: w / 2, hd };
        if (fits(b)) {
          const yg = opts.groundZero ? 0 : f.pos.y + 0.15;
          const floors = opts.minFloors + Math.floor(rng() * (opts.maxFloors - opts.minFloors + 1)) + (row ? 3 : 0);
          makeBuilding(b, row, yg, floors, opts.cine);
          ok = true; break;
        }
      }
      s += ok ? w + 0.3 + rng() * 1.5 : 4;
    }
  }

  // Trechos urbanos (s inicial, s final, lados)
  const PRACA = 45;   // praça aberta em volta da largada (relógio/arquibancada)
  for (const side of [-1, 1]) for (const row of [0, 1]) {
    street(CS[17], L - PRACA, side, row, { minFloors: 2, maxFloors: 6 });      // Reta Final
    street(PRACA, CS[2], side, row, { minFloors: 2, maxFloors: 7 });           // Reta da Avenida
    street(CS[4], CS[5], side, row, { minFloors: 2, maxFloors: 5, cine: true }); // Rua dos Cinemas
  }
  for (const row of [0, 1]) {
    street(CS[2], CS[4], 1, row, { minFloors: 2, maxFloors: 5 });              // lado de dentro do Teatro
    street(CS[7], CS[8], -1, row, { minFloors: 5, maxFloors: 9, groundZero: true }); // fora da Descida
  }

  // =============================================================
  // 2) POSTES art déco duplos (pista inteira)
  // =============================================================
  const lamp = new PropBatch();
  lamp.part('cyl', [0.28, 0.38, 0.6, 8], 45, mat(0, 0.3, 0), 0.04);
  lamp.part('cyl', [0.07, 0.11, 4.2, 8], 40, mat(0, 2.7, 0), 0.04);
  lamp.part('cyl', [0.16, 0.16, 0.12, 8], 75, mat(0, 1.5, 0), 0.03);
  lamp.part('cyl', [0.14, 0.14, 0.1, 8], 75, mat(0, 3.7, 0), 0.03);
  lamp.part('box', [1.7, 0.1, 0.1], 40, mat(0, 4.78, 0), 0.04);
  for (const s of [-1, 1]) {
    lamp.part('box', [0.85, 0.06, 0.06], 40, mat(s * 0.36, 4.5, 0, 0, 0, s * 0.62), 0.03);
    lamp.part('cone', [0.2, 0.2, 8], 30, mat(s * 0.8, 4.7, 0), 0.03);
  }
  lamp.part('cone', [0.1, 0.55, 6], 40, mat(0, 5.1, 0), 0.03);
  const GLOBE_Y = 4.42, GLOBE_X = 0.8;

  const globePos = [], globeS = [];
  const haloC = [], haloK = [], haloS = [];
  const globeGeo = new THREE.SphereGeometry(0.22, 10, 7).toNonIndexed();
  const gP = globeGeo.attributes.position;
  const lampList = [];      // {s, side, light}
  const vS = CS[9], vE = CS[12];
  const up = new THREE.Vector3(0, 1, 0), xa = new THREE.Vector3(), za = new THREE.Vector3(), m4 = new THREE.Matrix4();
  for (let s = 6, k = 0; s < L - 12; s += LAMP_STEP, k++) {
    const side = k % 2 ? 1 : -1;
    if (side < 0 && s >= 8 && s <= 66) continue;   // calçada em frente à arquibancada fica livre
    path.sample(s, f);
    const onBridge = s >= vS && s <= vE;
    const d = side * (f.width / 2 + (onBridge ? 0.5 : 1.2));
    const base = path.toWorld(s, d, 0.15);
    xa.set(f.fwd.x, 0, f.fwd.z).normalize();
    za.crossVectors(xa, up);
    m4.makeBasis(xa, up, za).setPosition(base);
    props.addBatch(lamp, m4);
    const light = [];
    for (const gx of [-GLOBE_X, GLOBE_X]) {
      const c = new THREE.Vector3(gx, GLOBE_Y, 0).applyMatrix4(m4);
      for (let i = 0; i < gP.count; i++) { globePos.push(gP.getX(i) + c.x, gP.getY(i) + c.y, gP.getZ(i) + c.z); globeS.push(s); }
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        haloC.push(c.x, c.y, c.z); haloK.push(a, b); haloS.push(s);
      }
      // luz de cada globo (reflexos em tiras no asfalto molhado)
      World.addLight(c, 1, 'lamp');
      light.push(World.lights[World.lights.length - 1]);
    }
    World.addObstacle(s, d, 0.35, 'poste');
    lampList.push({ s, side, light });
  }

  // =============================================================
  // 3) MOBILIÁRIO: hidrantes, latas de lixo, placas de rua
  // =============================================================
  const hydrant = new PropBatch();
  hydrant.part('cyl', [0.2, 0.22, 0.08, 10], 140, mat(0, 0.04, 0), 0.03);
  hydrant.part('cyl', [0.14, 0.16, 0.5, 10], 200, mat(0, 0.33, 0), 0.035);
  hydrant.part('sph', [0.15, 10], 200, mat(0, 0.58, 0), 0.035);
  hydrant.part('cyl', [0.05, 0.05, 0.1, 6], 140, mat(0, 0.76, 0), 0.02);
  hydrant.part('cyl', [0.06, 0.06, 0.44, 6], 160, mat(0, 0.42, 0, 0, 0, Math.PI / 2), 0.025);
  hydrant.part('cyl', [0.07, 0.07, 0.2, 6], 160, mat(0, 0.42, 0.12, Math.PI / 2, 0, 0), 0.025);

  const trash = new PropBatch();
  trash.part('cyl', [0.3, 0.25, 0.75, 10], 125, mat(0, 0.375, 0), 0.04);
  for (const y of [0.2, 0.55]) trash.part('cyl', [0.3, 0.3, 0.05, 10], 90, mat(0, y, 0), 0);
  trash.part('cyl', [0.35, 0.35, 0.06, 10], 155, mat(0.05, 0.8, 0, 0, 0, -0.18), 0.03);
  trash.part('box', [0.16, 0.05, 0.05], 100, mat(0.05, 0.86, 0, 0, 0, -0.18), 0);
  // espinha de peixe saindo da lata
  trash.part('box', [0.03, 0.42, 0.03], 230, mat(-0.12, 1.02, 0, 0, 0, 0.55), 0.015);
  for (let k = 0; k < 4; k++) trash.part('box', [0.2 - k * 0.03, 0.025, 0.025], 230, mat(-0.06 - k * 0.055, 0.92 + k * 0.08, 0, 0, 0, 0.55 - 0.5), 0.012);
  trash.part('sph', [0.07, 6], 230, mat(-0.25, 1.22, 0), 0.02);
  trash.part('cone', [0.09, 0.12, 4], 230, mat(0.02, 0.78, 0, 0, 0, Math.PI), 0.015);

  const signPole = new PropBatch();
  signPole.part('cyl', [0.04, 0.05, 3.1, 6], 40, mat(0, 1.55, 0), 0.03);
  signPole.part('sph', [0.07, 6], 40, mat(0, 3.12, 0), 0.02);

  const lampNear = (s, side) => lampList.some(l => l.side === side && Math.abs(path.wrap(l.s - s + L / 2) - L / 2) < 6);
  function furniture(kind, s, side) {
    path.sample(s, f);
    const d = side * (f.width / 2 + 2.6);
    const base = path.toWorld(s, d, 0.15);
    xa.set(f.fwd.x, 0, f.fwd.z).normalize();
    za.crossVectors(xa, up);
    m4.makeBasis(xa, up, za).setPosition(base);
    if (kind === 'hydrant') { props.addBatch(hydrant, m4); World.addObstacle(s, d, 0.3, 'hidrante'); }
    else if (kind === 'trash') { props.addBatch(trash, m4); World.addObstacle(s, d, 0.4, 'lixo'); }
    else {
      props.addBatch(signPole, m4);
      World.addObstacle(s, d, 0.15, 'placa');
      // lâmina 1 (AV. MEIA-NOITE) de frente para quem vem; lâmina 2 (R. DO JAZZ) cruzada
      const zx = za.x, zz = za.z;           // lateral (para fora, se side>0)
      const toRoad = -side;
      for (const [cell, y, nx, nz, sx, sz] of [
        [SC.BLADE[0], 2.75, xa.x, xa.z, zx * toRoad, zz * toRoad],
        [SC.BLADE[1], 2.33, zx, zz, xa.x, xa.z],
      ]) {
        const cx = base.x + sx * 0.6, cz = base.z + sz * 0.6;
        for (const sg of [1, -1]) {
          signs.wall(cx + nx * sg * 0.04, cz + nz * sg * 0.04, nx * sg, nz * sg, 0.8, base.y + y - 0.195, base.y + y + 0.195,
            [cell[0], cell[1]], [cell[0] + cell[2], cell[1] + cell[3]], { aBlink: 0 });
        }
      }
    }
  }
  const urban = [[CS[17], L - 12], [12, CS[2]], [CS[4], CS[5]]];
  for (const [a, b] of urban) {
    for (let s = a + 8; s < b; s += 18 + rng() * 14) {
      const side = rng() < 0.5 ? -1 : 1;
      const sw = path.wrap(s);
      if (lampNear(sw, side) || sw < 30 || sw > L - 30) continue;   // praça livre
      s = sw;
      furniture(rng() < 0.5 ? 'hydrant' : 'trash', s, side);
    }
  }
  for (const [s, side] of [[60, 1], [CS[1] - 40, -1], [CS[4] + 35, 1], [CS[17] + 30, -1]]) {
    if (!lampNear(s, side)) furniture('sign', s, side);
  }

  // =============================================================
  // 4) Holofotes (ideia #8): bases no chão
  // =============================================================
  const beamSrc = [new THREE.Vector3(-75, 0, -345), new THREE.Vector3(530, 0, -55)];
  for (const p of beamSrc) {
    props.part('cyl', [1.2, 1.4, 1.2, 10], 60, mat(p.x, 0.6, p.z));
    props.part('cyl', [0.9, 0.9, 1.4, 10], 90, mat(p.x, 1.8, p.z, 0.5, 0, 0));
  }

  // =============================================================
  // Monta as malhas
  // =============================================================
  const facadeMaps = boilTextures(ART.FACADE_W, ART.FACADE_H, (c, p) => ART.drawFacadeAtlas(c, p), { amp: 2.2, seed: 301 });
  const facadeMesh = new THREE.Mesh(facades.geometry(), facadeMaterial(facadeMaps));
  facadeMesh.name = 'city-fachadas';
  scene.add(facadeMesh);

  const signMaps = boilTextures(ART.SIGN_W, ART.SIGN_H, (c, p) => ART.drawSignAtlas(c, p), { amp: 1.6, seed: 302 });
  const signMesh = new THREE.Mesh(signs.geometry(), signMaterial(signMaps, timeU));
  signMesh.name = 'city-letreiros';
  scene.add(signMesh);

  const propMesh = new THREE.Mesh(props.geometry(), propMaterial());
  propMesh.name = 'city-pecas';
  scene.add(propMesh);
  const outlineMesh = new THREE.Mesh(props.outlineGeometry(), outlineMat());
  outlineMesh.name = 'city-contornos';
  scene.add(outlineMesh);

  // Onda dos postes (uniforms compartilhados)
  const waveU = { uS: { value: 0 }, uL: { value: L }, uReach: { value: 1e5 }, uTime: timeU };
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.Float32BufferAttribute(globePos, 3));
  gGeo.setAttribute('aS', new THREE.Float32BufferAttribute(globeS, 1));
  gGeo.computeBoundingSphere();
  const globeMesh = new THREE.Mesh(gGeo, bindWave(globeMaterial(), waveU));
  globeMesh.name = 'city-globos';
  scene.add(globeMesh);

  const hGeo = new THREE.BufferGeometry();
  hGeo.setAttribute('position', new THREE.Float32BufferAttribute(haloC, 3));   // só para o bounding
  hGeo.setAttribute('aCenter', new THREE.Float32BufferAttribute(haloC, 3));
  hGeo.setAttribute('aCorner', new THREE.Float32BufferAttribute(haloK, 2));
  hGeo.setAttribute('aS', new THREE.Float32BufferAttribute(haloS, 1));
  hGeo.computeBoundingSphere();
  hGeo.boundingSphere.radius += 3;
  const haloMesh = new THREE.Mesh(hGeo, bindWave(haloMaterial(null, 1.6), waveU));
  haloMesh.name = 'city-halos';
  haloMesh.renderOrder = 5;
  scene.add(haloMesh);

  // =============================================================
  // 5) CÉU: anéis de silhueta, lua, nuvens, fachos
  // =============================================================
  const center = new THREE.Vector3(115, 0, -80);
  function ring(radius, height, repeat, opts, seed, tint) {
    const maps = boilTextures(2048, 520, (c, p) => drawSkyline(c, p, 2048, 520, opts), { amp: 1.5, seed, repeat: [repeat, 1] });
    for (const t of maps) t.wrapT = THREE.ClampToEdgeWrapping;
    // sem escrever profundidade: não esconde o raio do relâmpago (desenhado a ~350 m)
    const m = boilFlatMaterial(maps, tint, { transparent: true, alphaTest: 0.5, depthWrite: false, fog: false, side: THREE.BackSide });
    const g = new THREE.CylinderGeometry(radius, radius, height, 72, 1, true);
    g.translate(0, height / 2 - 6, 0);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.copy(center);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    scene.add(mesh);
    return mesh;
  }
  ring(1000, 190, 7, { seed: 15, minH: 140, maxH: 420, body: 30, win: 95, lit: 0.08, outline: 3 }, 401, 200);
  ring(720, 120, 6, { seed: 19, minH: 70, maxH: 300, body: 20, win: 170, lit: 0.16, outline: 4, towers: true }, 402, 255);

  // Lua sonolenta enorme (acompanha a câmera, como se estivesse no infinito)
  const moonMaps = boilTextures(360, 360, (c, p) => drawMoon(c, p), { amp: 1.5, seed: 403 });
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(430, 430),
    boilFlatMaterial(moonMaps, 255, { transparent: true, depthWrite: false, fog: false }));
  moon.frustumCulled = false;
  moon.renderOrder = -11;   // antes dos anéis: a silhueta da cidade cobre a base da lua
  scene.add(moon);
  const moonDir = new THREE.Vector3(1, 0.2, 0.3).normalize();   // leste-sudeste: de frente para quem sobe ao Mirante

  // Nuvens escuras: quads num grupo que segue a câmera e gira devagar
  const cloudMaps = boilTextures(620, 220, (c, p) => drawCloud(c, p), { amp: 2, seed: 404 });
  const clouds = new QuadBatch({});
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rng() * 0.4, r = 1050 + rng() * 150;
    const y = 160 + rng() * 170, w = 200 + rng() * 160, h = w * 0.355;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    clouds.wall(cx, cz, -Math.cos(a), -Math.sin(a), w / 2, y, y + h, [0, 0], [1, 1], {});
  }
  const cloudMesh = new THREE.Mesh(clouds.geometry(),
    boilFlatMaterial(cloudMaps, 255, { transparent: true, depthWrite: false, fog: false }));
  cloudMesh.frustumCulled = false;
  cloudMesh.renderOrder = -8;
  scene.add(cloudMesh);

  // Fachos dos holofotes (ideia #8)
  const beamGeo = new THREE.CylinderGeometry(16, 1.2, 620, 16, 4, true);
  beamGeo.translate(0, 310, 0);
  const bc = [];
  const bp = beamGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) { const k = 0.2 * Math.pow(1 - bp.getY(i) / 620, 1.4); bc.push(k, k, k); }
  beamGeo.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
  const beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const beams = beamSrc.map((p, i) => {
    const pivot = new THREE.Object3D();
    pivot.position.set(p.x, 2, p.z);
    const mesh = new THREE.Mesh(beamGeo, beamMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    pivot.add(mesh);
    scene.add(pivot);
    return { pivot, mesh, ph: i * 2.1 };
  });

  // =============================================================
  // Atualização por quadro
  // =============================================================
  const tmp = new THREE.Vector3();
  let clock = 0;
  World.addFrameUpdater((dt, W) => {
    clock += dt;
    timeU.value = clock;
    const cam = W.camera;
    // lua e nuvens "no infinito"
    moon.position.copy(cam.position).addScaledVector(moonDir, 1350);
    moon.lookAt(cam.position);
    cloudMesh.position.copy(cam.position);
    cloudMesh.position.y = 0;
    cloudMesh.rotation.y += dt * 0.006;
    // fachos varrendo o céu
    for (const b of beams) {
      const t = clock * 0.35 + b.ph;
      b.pivot.rotation.y = Math.sin(t) * 1.3 + b.ph;
      b.mesh.rotation.z = 0.42 + Math.sin(t * 1.7) * 0.18;
    }
    // onda dos postes (#38)
    const race = W.race;
    if (!race) return;
    const st = race.state;
    let reach = 1e5;
    if (st === 'countdown') reach = Math.min(RACE_REACH, 10 + race.stateT * 72);
    else if (st === 'race') reach = RACE_REACH;
    const ps = race.player ? race.player.lapS : 0;
    waveU.uS.value = ps;
    waveU.uReach.value = reach;
    // reflexos acompanham: poste apagado quase não reflete
    for (const l of lampList) {
      const d = ((l.s - ps) % L + L) % L;
      const on = d > L - 70 || d < reach ? 1 : 0.08;
      l.light[0].strength = l.light[1].strength = on;
    }
  });

  World.cityStats = { buildings: nBuildings, lamps: lampList.length };
}
