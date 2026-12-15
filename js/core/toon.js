// =============================================================
// toon.js — Kit visual "desenho animado no 3D" compartilhado:
//   • texturas desenhadas em canvas (com 3 quadros de line boil)
//   • materiais chapados em tons de cinza (toon)
//   • contornos pretos ("casca invertida")
// Todos os módulos de cenário devem usar estas funções para o
// visual ficar coerente.
// =============================================================
import * as THREE from 'three';
import { World } from './world.js';

// Rampa de sombreamento em 3 degraus (luz chapada de cartoon)
let _gradient = null;
export function toonGradient() {
  if (_gradient) return _gradient;
  const data = new Uint8Array([88, 170, 255]);   // sombra menos esmagada
  _gradient = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  _gradient.minFilter = _gradient.magFilter = THREE.NearestFilter;
  _gradient.needsUpdate = true;
  return _gradient;
}

// Cinza 0..255 → THREE.Color (no espaço sRGB, como no canvas)
export function grayColor(v) {
  const c = new THREE.Color();
  c.setRGB(v / 255, v / 255, v / 255, THREE.SRGBColorSpace);
  return c;
}

/**
 * Material toon chapado.
 * @param {number} gray  tom de cinza 0..255
 * @param {object} opts  { map, emissive (0..255), side, transparent, alphaTest }
 */
export function toonMaterial(gray = 128, opts = {}) {
  const m = new THREE.MeshToonMaterial({
    color: grayColor(gray),
    gradientMap: toonGradient(),
    map: opts.map || null,
    side: opts.side || THREE.FrontSide,
    transparent: !!opts.transparent,
    alphaTest: opts.alphaTest || 0,
  });
  if (opts.emissive) m.emissive = grayColor(opts.emissive);
  if (opts.emissiveMap) { m.emissiveMap = opts.emissiveMap; m.emissive = grayColor(255); }
  return m;
}

// Material sem luz (para letreiros acesos, céu, lâmpadas)
export function flatMaterial(gray = 255, opts = {}) {
  return new THREE.MeshBasicMaterial({
    color: grayColor(gray), map: opts.map || null,
    transparent: !!opts.transparent, alphaTest: opts.alphaTest || 0,
    side: opts.side || THREE.FrontSide, depthWrite: opts.depthWrite !== false,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    fog: opts.fog !== false,
  });
}

/**
 * Textura desenhada à mão em canvas, com 3 quadros de "line boil".
 * drawFn(ctx, pen, frameIndex) usa a mesma API do Pen de pen.js.
 * Retorna [tex0, tex1, tex2].
 */
export function boilTextures(w, h, drawFn, { amp = 2, seed = 1, repeat = null, frames = 3 } = {}) {
  // boilFrames vem de js/pen.js (script clássico, global)
  const canvases = boilFrames(w, h, drawFn, frames, amp, seed);
  return canvases.map(cv => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    return t;
  });
}

// Registra o material para trocar a textura a cada quadro de boil
export function registerBoil(material, maps) {
  material.userData.boilMaps = maps;
  material.map = maps[0];
  World.boilMaterials.push(material);
  return material;
}

// Atalho: material toon com textura tremida
export function boilToonMaterial(maps, gray = 255, opts = {}) {
  return registerBoil(toonMaterial(gray, opts), maps);
}
export function boilFlatMaterial(maps, gray = 255, opts = {}) {
  return registerBoil(flatMaterial(gray, opts), maps);
}

// ---------------------------------------------------------------
// Contorno preto por "casca invertida": desenha só as faces de trás,
// infladas um pouco. mode 'normal' empurra pela normal (formas
// arredondadas); mode 'scale' escala a partir do centro (caixas).
// Funciona com Mesh e InstancedMesh (compartilha instanceMatrix).
// ---------------------------------------------------------------
const _outlineMats = new Map();
export function outlineMaterial(thickness = 0.08, mode = 'normal') {
  const key = mode + thickness;
  if (_outlineMats.has(key)) return _outlineMats.get(key);
  const m = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uThick = { value: thickness };
    sh.vertexShader = 'uniform float uThick;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      mode === 'scale'
        ? 'vec3 transformed = position * (1.0 + uThick);'
        : 'vec3 transformed = position + normalize(normal) * uThick;');
  };
  m.customProgramCacheKey = () => 'outline-' + key;
  _outlineMats.set(key, m);
  return m;
}

export function addOutline(mesh, thickness = 0.08, mode = 'normal') {
  let o;
  if (mesh.isInstancedMesh) {
    o = new THREE.InstancedMesh(mesh.geometry, outlineMaterial(thickness, mode), mesh.count);
    o.instanceMatrix = mesh.instanceMatrix;
  } else {
    o = new THREE.Mesh(mesh.geometry, outlineMaterial(thickness, mode));
  }
  o.matrixAutoUpdate = mesh.matrixAutoUpdate;
  o.frustumCulled = mesh.frustumCulled;
  mesh.add(o);   // filho: herda posição/rotação/escala
  if (mesh.isInstancedMesh) { o.position.set(0, 0, 0); }
  return o;
}
