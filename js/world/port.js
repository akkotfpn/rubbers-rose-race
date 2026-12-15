// =============================================================
// port.js — Módulo PORTO: Viaduto da Estação (treliça de ferro
// rebitado, portais, trilhos de bonde), ponte ferroviária com trem a
// vapor, Docas (rio, cais, guindastes, caixotes, navio, névoa) e o
// Grampo do Farol (farol listrado com facho girando).
//
// Este arquivo monta o "contexto" compartilhado (lotes instanciados,
// geometria estática mesclada, fumaça, brilhos) e chama:
//   portTrain.js — ponte ferroviária, estação, trem, apito
//   portDocks.js — rio, cais, guindastes, navio, névoa, farol
// Orçamento: ≤ 25 draw calls (medido ~20 com o trem visível).
// =============================================================
import * as THREE from 'three';
import { boilFlatMaterial, registerBoil } from '../core/toon.js';
import {
  GeoBuilder, IronBatch, SpriteBatch, Clearance, builderMesh, flatFrame,
  puffAtlas, glowAtlas, crateTexture, signTexture, addSignQuad, beamConeGeometry,
} from './portKit.js';
import { buildTrain } from './portTrain.js';
import { buildDocks } from './portDocks.js';

export async function build(World) {
  const path = World.path;
  const cs = path.controlS;
  const n0 = World.scene.children.length;   // para listar os objetos do porto (depuração)

  // ---- Contexto compartilhado entre as partes do porto ----
  const ctx = {
    World, path, cs,
    iron: new IronBatch(),            // ferro (vigas, trilhos, guindastes) → 1 call + contorno
    stat: new GeoBuilder(),           // pedra/estruturas estáticas com cor por vértice → 1 + contorno
    crates: new IronBatch(),          // caixotes com textura → 1 + contorno
    clr: new Clearance(path, 3),      // conferência "não invadir a pista"
    glowsStatic: [],                  // { pos, size, cell, alpha, flick }
    reflections: [],                  // { pos (na água), w, len, bright }
    frameFns: [],                     // fn(dt, World, ctx) por quadro (antes de fechar os lotes)
    signQuads: new GeoBuilder(),      // placas (1 call)
    warn: [],
  };

  // Partes isoladas: se uma quebrar, as outras continuam
  const parts = [['viaduto', buildViaduct], ['trem', buildTrain], ['docas', buildDocks]];
  for (const [name, fn] of parts) {
    try { fn(ctx); }
    catch (e) { console.error('[porto]', name, e); World.errors.push(`port/${name}: ${e.message}`); }
  }

  // ---- Fecha os lotes estáticos ----
  ctx.ironMesh = ctx.iron.build(World, { outline: 0.1 });
  if (ctx.stat.count) ctx.statMesh = builderMesh(World, ctx.stat, 0.09);
  if (ctx.crates.mats.length) {
    // caixotes com line boil (a textura troca 12x/s)
    const maps = crateTexture();
    ctx.crateMesh = ctx.crates.build(World, { map: maps[0], outline: 0.06 });
    registerBoil(ctx.crateMesh.material, maps);
  }
  if (ctx.signQuads.count) {
    const m = boilFlatMaterial(signTexture(), 215, { side: THREE.DoubleSide });
    const sign = new THREE.Mesh(ctx.signQuads.build(), m);
    sign.matrixAutoUpdate = false;
    World.scene.add(sign);
  }

  // ---- Fumaça (baforadas, "?" e "!") e brilhos aditivos ----
  ctx.puffs = new SpriteBatch(World, puffAtlas(), { max: 96, cols: 4, renderOrder: 2 });
  ctx.glows = new SpriteBatch(World, glowAtlas(), { max: 96, cols: 4, additive: true, renderOrder: 3 });
  // Fachos de luz (2 do farol + 1 da locomotiva): cones aditivos, sem luz real
  ctx.beams = new THREE.InstancedMesh(beamConeGeometry(), new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, fog: true,
  }), 3);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < 3; i++) ctx.beams.setMatrixAt(i, zero);
  ctx.beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ctx.beams.frustumCulled = false;
  ctx.beams.renderOrder = 4;
  World.scene.add(ctx.beams);

  // ---- Atualização por quadro: cada parte empurra seus cartões ----
  const cam = World.camera;
  World.addFrameUpdater((dt, W) => {
    ctx.glows.begin(cam);
    ctx.puffs.begin(cam);
    const t = W.time;
    for (const g of ctx.glowsStatic) {
      const fl = g.flick ? 0.85 + 0.15 * Math.sin(t * 13 + g.flick * 7.1) * Math.sin(t * 5.3 + g.flick) : 1;
      ctx.glows.push(g.pos, g.size, g.size, g.cell, g.alpha * fl);
    }
    for (const fn of ctx.frameFns) {
      try { fn(dt, W, ctx); } catch (e) { if (!fn._err) { fn._err = 1; console.error('[porto] quadro', e); W.errors.push('port/quadro: ' + e.message); } }
    }
    ctx.glows.end();
    ctx.puffs.end();
    ctx.beams.instanceMatrix.needsUpdate = true;
  });

  if (ctx.warn.length) console.warn('[porto] avisos de folga:', ctx.warn);
  ctx.objects = World.scene.children.slice(n0);
  World.port = ctx;   // depuração no console (RHR.World.port)
}

// =============================================================
// VIADUTO DA ESTAÇÃO — treliça de ferro rebitado nas duas bordas
// da calçada (padrão em X), portais altos a cada ~20 m, lâmpadas
// penduradas, trilhos de bonde no deck e uma placa na entrada.
// O deck e os pilares são do agente Pista.
// =============================================================
function buildViaduct(ctx) {
  const { World, path, cs, iron } = ctx;
  const br = World.track && World.track.bridge;
  const s0 = br && br.s0 != null ? br.s0 : cs[9];
  const s1 = br && br.s1 != null ? br.s1 : cs[12];
  const len = s1 - s0;
  const panels = Math.max(4, Math.round(len / 5));
  const dsP = len / panels;
  const H = 5.2;                 // altura da treliça
  const f = {};
  const up = new THREE.Vector3();
  const IRON = 62, PLATE = 96, RAIL = 150;

  // Nós da treliça para um lado (σ = -1 esquerda, +1 direita)
  const node = (s, side, h) => {
    path.sample(s, f);
    const D = f.width / 2 + 5 + 0.25;  // logo além da borda externa da calçada
    return path.toWorld(s, side * D, h, new THREE.Vector3());
  };

  for (const side of [-1, 1]) {
    for (let k = 0; k <= panels; k++) {
      const s = s0 + k * dsP;
      path.sample(s, f); up.copy(f.up);
      const B = node(s, side, 0.15), T = node(s, side, H);
      const portal = k % 4 === 0;
      // montante (mais grosso nos portais)
      iron.beam(B, portal ? node(s, side, H + 1.6) : T, portal ? 0.45 : 0.3, portal ? 0.6 : 0.3, IRON, f.fwd);
      // chapas de ligação (rebites "de cartum": placa mais clara)
      iron.beam(node(s - 0.45, side, H - 0.1), node(s + 0.45, side, H - 0.1), 0.42, 0.9, PLATE, f.up);
      iron.beam(node(s - 0.45, side, 0.6), node(s + 0.45, side, 0.6), 0.42, 0.9, PLATE, f.up);
      if (k === panels) break;
      const s2 = s + dsP;
      const B2 = node(s2, side, 0.15), T2 = node(s2, side, H);
      iron.beam(B, B2, 0.4, 0.55, IRON, up);     // banzo inferior
      iron.beam(T, T2, 0.4, 0.5, IRON, up);      // banzo superior
      iron.beam(B, T2, 0.16, 0.26, IRON + 8, up); // diagonais em X
      iron.beam(T, B2, 0.16, 0.26, IRON + 8, up);
      // longarina do meio (corrimão de ferro)
      iron.beam(node(s, side, 1.1), node(s2, side, 1.1), 0.2, 0.22, IRON + 15, up);
    }
  }

  // Portais transversais a cada 4 painéis (~20 m)
  let lampI = 0;
  for (let k = 0; k <= panels; k += 4) {
    const s = s0 + k * dsP;
    path.sample(s, f);
    const D = f.width / 2 + 5 + 0.25;
    const a = path.toWorld(s, -D, H + 1.2, new THREE.Vector3()), b = path.toWorld(s, D, H + 1.2, new THREE.Vector3());
    iron.beam(a, b, 0.5, 0.7, IRON, f.fwd);                       // viga principal
    const a2 = path.toWorld(s, -D, H + 0.2, new THREE.Vector3()), b2 = path.toWorld(s, D, H + 0.2, new THREE.Vector3());
    iron.beam(a2, b2, 0.25, 0.3, IRON, f.fwd);                    // viga inferior
    // treliça em X entre as duas vigas
    const nX = Math.round(2 * D / 2);
    for (let j = 0; j < nX; j++) {
      const d0 = -D + j * (2 * D / nX), d1 = d0 + 2 * D / nX;
      iron.beam(path.toWorld(s, d0, H + 0.2, new THREE.Vector3()), path.toWorld(s, d1, H + 1.2, new THREE.Vector3()), 0.12, 0.14, IRON + 10, f.fwd);
    }
    // mãos-francesas (só junto da treliça, bem acima da calçada)
    for (const side of [-1, 1]) {
      iron.beam(path.toWorld(s, side * D, H - 1.2, new THREE.Vector3()),
        path.toWorld(s, side * (D - 1.8), H + 0.2, new THREE.Vector3()), 0.18, 0.22, IRON, f.fwd);
    }
    // lâmpada pendurada no meio (portal sim, portal não)
    if ((lampI++ & 1) === 0) {
      const top = path.toWorld(s, 0, H + 0.2, new THREE.Vector3());
      const lamp = path.toWorld(s, 0, H - 0.9, new THREE.Vector3());
      iron.beam(top, lamp, 0.06, 0.06, 30, f.fwd);
      iron.beam(path.toWorld(s, 0, H - 0.75, new THREE.Vector3()), path.toWorld(s, 0, H - 1.05, new THREE.Vector3()), 0.7, 0.7, 40, f.fwd);
      ctx.glowsStatic.push({ pos: lamp.clone().addScaledVector(f.up, -0.35), size: 3.2, cell: 1, alpha: 0.9, flick: k + 1 });
      World.addLight(lamp.clone(), 0.8, 'lamp');
    }
  }

  // Placa na entrada (sobre o primeiro portal, virada para quem chega)
  {
    const s = s0;
    path.sample(s, f);
    const c = path.toWorld(s, 0, H + 2.6, new THREE.Vector3()).addScaledVector(f.fwd, -0.4);
    const hw = 6.5, hh = 0.9, r = f.right;
    // virada para trás (-fwd): da esquerda (d-) do motorista para a direita (d+)
    const p = (dx, dy) => c.clone().addScaledVector(r, dx).addScaledVector(f.up, dy);
    addSignQuad(ctx.signQuads, p(-hw, -hh), p(hw, -hh), p(hw, hh), p(-hw, hh), 0);
    // suportes da placa
    for (const dx of [-4, 4]) iron.beam(p(dx, -hh - 1.1), p(dx, -hh), 0.2, 0.2, IRON, f.fwd);
  }

  // Trilhos de bonde no deck: duas linhas (bitola 1,435 m), finas e rentes
  const step = 4;
  for (const lane of [-3, 3]) {
    for (const g of [-0.72, 0.72]) {
      for (let s = s0; s < s1 - 0.1; s += step) {
        const e = Math.min(s1, s + step + 0.05);
        path.sample(s, f);
        iron.beam(path.toWorld(s, lane + g, 0.04, new THREE.Vector3()), path.toWorld(e, lane + g, 0.04, new THREE.Vector3()), 0.09, 0.05, RAIL, f.up);
      }
    }
  }
}

