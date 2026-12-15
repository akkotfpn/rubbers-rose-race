// =============================================================
// cityGeo.js — Ajudantes de geometria da CIDADE.
// Tudo que é estático vira UM BufferGeometry por material (lotes),
// para gastar poucas draw calls:
//   • PropBatch   — peças toon com cor por vértice + casca de contorno
//   • QuadBatch   — quads texturizados (fachadas, letreiros, nuvens)
// E os materiais especiais (fachada com atlas repetido por fract(),
// letreiro que pisca, globos/halos que acendem em onda).
// =============================================================
import * as THREE from 'three';
import { boilFlatMaterial, toonMaterial } from '../core/toon.js';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

// Cinza 0..255 (sRGB) → valor linear para atributo de cor
const linCache = new Map();
function lin(g) {
  if (!linCache.has(g)) linCache.set(g, new THREE.Color().setRGB(g / 255, g / 255, g / 255, THREE.SRGBColorSpace).r);
  return linCache.get(g);
}

/** Matriz de transformação: posição, rotação (Euler XYZ… aplicada YXZ) */
export function mat(x, y, z, rx = 0, ry = 0, rz = 0, out = new THREE.Matrix4()) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _s.set(1, 1, 1);
  _v.set(x, y, z);
  return out.compose(_v, _q, _s);
}

// ---------------------------------------------------------------
// Lote de peças toon (cor por vértice) + casca preta de contorno
// ---------------------------------------------------------------
export class PropBatch {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.opos = []; }

  _push(geo, m, gray) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const P = g.attributes.position, N = g.attributes.normal;
    _nm.getNormalMatrix(m);
    const c = gray == null ? 0 : lin(gray);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(m);
      this.pos.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize();
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(c, c, c);
    }
  }
  _pushOutline(geo, m) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(m);
      this.opos.push(_v.x, _v.y, _v.z);
    }
  }

  /**
   * Acrescenta uma peça. type: 'box' [w,h,d] | 'cyl' [rTop,rBot,h,seg] |
   * 'cone' [r,h,seg] | 'sph' [r,seg]. gray=null → só o contorno.
   * t = espessura do contorno (0 = sem contorno).
   */
  part(type, dims, gray, m, t = 0.05) {
    if (gray != null) this._push(makeGeo(type, dims, 0), m, gray);
    if (t > 0) this._pushOutline(makeGeo(type, dims, t), m);
    return this;
  }

  /** Copia outro lote (protótipo local) aplicando a matriz m */
  addBatch(b, m) {
    _nm.getNormalMatrix(m);
    for (let i = 0; i < b.pos.length; i += 3) {
      _v.set(b.pos[i], b.pos[i + 1], b.pos[i + 2]).applyMatrix4(m);
      this.pos.push(_v.x, _v.y, _v.z);
      _n.set(b.nor[i], b.nor[i + 1], b.nor[i + 2]).applyMatrix3(_nm).normalize();
      this.nor.push(_n.x, _n.y, _n.z);
    }
    for (let i = 0; i < b.col.length; i++) this.col.push(b.col[i]);
    for (let i = 0; i < b.opos.length; i += 3) {
      _v.set(b.opos[i], b.opos[i + 1], b.opos[i + 2]).applyMatrix4(m);
      this.opos.push(_v.x, _v.y, _v.z);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
  outlineGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.opos, 3));
    g.computeBoundingSphere();
    return g;
  }
}

function makeGeo(type, d, t) {
  switch (type) {
    case 'box': return new THREE.BoxGeometry(d[0] + 2 * t, d[1] + 2 * t, d[2] + 2 * t);
    case 'cyl': return new THREE.CylinderGeometry(d[0] + t, d[1] + t, d[2] + 2 * t, d[3] || 8);
    case 'cone': return new THREE.ConeGeometry(d[0] + t, d[1] + 2 * t, d[2] || 8);
    case 'sph': return new THREE.SphereGeometry(d[0] + t, d[1] || 8, Math.max(4, Math.round((d[1] || 8) * 0.6)));
  }
  throw new Error('peça desconhecida ' + type);
}

// ---------------------------------------------------------------
// Lote de quads texturizados. Cada vértice: posição, uv, e atributos
// extras opcionais (ex.: aCell vec4 + aShade para as fachadas).
// ---------------------------------------------------------------
export class QuadBatch {
  constructor(extras = {}) {
    this.pos = []; this.uv = [];
    this.extras = extras;                         // { nome: tamanho }
    this.ex = {}; for (const k in extras) this.ex[k] = [];
  }
  _vert(p, u, v, ex) {
    this.pos.push(p[0], p[1], p[2]); this.uv.push(u, v);
    for (const k in this.extras) { const a = ex[k]; if (typeof a === 'number') this.ex[k].push(a); else this.ex[k].push(...a); }
  }
  /** Quad p0..p3 = baixo-esq, baixo-dir, cima-dir, cima-esq (anti-horário visto da frente) */
  quad(p0, p1, p2, p3, uv0, uv1, ex = {}) {
    const [u0, v0] = uv0, [u1, v1] = uv1;
    this._vert(p0, u0, v0, ex); this._vert(p1, u1, v0, ex); this._vert(p2, u1, v1, ex);
    this._vert(p0, u0, v0, ex); this._vert(p2, u1, v1, ex); this._vert(p3, u0, v1, ex);
  }
  /**
   * Parede vertical com normal horizontal (nx, nz), centro da base (cx, cz),
   * meia-largura hw, de y0 a y1. A textura sempre "lê" certo para quem olha.
   */
  wall(cx, cz, nx, nz, hw, y0, y1, uv0, uv1, ex) {
    const rx = nz, rz = -nx;                     // direita de quem olha
    const ax = cx - rx * hw, az = cz - rz * hw, bx = cx + rx * hw, bz = cz + rz * hw;
    this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], uv0, uv1, ex);
  }
  /** Quad qualquer; inverte a ordem se a normal não apontar para `want` */
  quadFacing(p0, p1, p2, p3, uv0, uv1, want, ex) {
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    if (nx * want[0] + ny * want[1] + nz * want[2] >= 0) this.quad(p0, p1, p2, p3, uv0, uv1, ex);
    else this.quad(p1, p0, p3, p2, [uv1[0], uv0[1]], [uv0[0], uv1[1]], ex);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    for (const k in this.extras) g.setAttribute(k, new THREE.Float32BufferAttribute(this.ex[k], this.extras[k]));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------
// Materiais
// ---------------------------------------------------------------

/** Peças toon com cor por vértice (postes, hidrantes, caixas d'água...) */
export function propMaterial() {
  const m = toonMaterial(255);
  m.vertexColors = true;
  return m;
}

/** Casca preta (contorno), vista por dentro */
export function outlineMat() {
  return new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide });
}

/**
 * Fachada: atlas com células repetidas por fract() no shader.
 * uv = coordenada em "ladrilhos"; aCell = (u0, v0, du, dv) da célula;
 * aShade = sombra chapada da face. Janelas acesas (texel claro)
 * ignoram a sombra → brilham à noite (material sem luz).
 */
export function facadeMaterial(maps) {
  const m = boilFlatMaterial(maps, 255);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec4 aCell;\nattribute float aShade;\nvarying vec4 vCell;\nvarying float vShade;\n' +
      sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vCell = aCell; vShade = aShade;');
    sh.fragmentShader = 'varying vec4 vCell;\nvarying float vShade;\n' +
      sh.fragmentShader.replace('#include <map_fragment>', `
        vec2 cuv = vCell.xy + fract(vMapUv) * vCell.zw;
        vec4 tcol = textureGrad(map, cuv, dFdx(vMapUv) * vCell.zw, dFdy(vMapUv) * vCell.zw);
        float lumC = dot(tcol.rgb, vec3(0.3333));
        diffuseColor.rgb *= tcol.rgb * mix(vShade, 1.0, smoothstep(0.3, 0.55, lumC));`);
  };
  m.customProgramCacheKey = () => 'city-facade';
  return m;
}

/**
 * Letreiros (sem luz). aBlink = 0 fixo; > 0 = fase do pisca-pisca de néon
 * (ideia #13: cada letreiro tem seu ritmo de "mau contato").
 */
export function signMaterial(maps, timeU) {
  const m = boilFlatMaterial(maps, 255, { transparent: true, alphaTest: 0.3 });
  m.side = THREE.FrontSide;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeU;
    sh.vertexShader = 'attribute float aBlink;\nvarying float vBlink;\n' +
      sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vBlink = aBlink;');
    sh.fragmentShader = 'uniform float uTime;\nvarying float vBlink;\n' +
      sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        if (vBlink > 0.5) {
          float ph = fract(uTime * (0.25 + 0.1 * vBlink) + vBlink * 0.37);
          float k = ph < 0.06 ? 0.15 : (ph > 0.5 && ph < 0.53 ? 0.25 : (ph > 0.56 && ph < 0.58 ? 0.2 : 1.0));
          float lumS = dot(diffuseColor.rgb, vec3(0.3333));
          diffuseColor.rgb *= mix(1.0, k, smoothstep(0.25, 0.5, lumS));
        }`);
  };
  m.customProgramCacheKey = () => 'city-sign';
  return m;
}

// Trecho GLSL comum: o poste em s está aceso? (ideia #38: acendem em onda)
const LAMP_ON_GLSL = /* glsl */`
  uniform float uS, uL, uReach, uTime;
  float lampOn(float s) {
    float d = mod(s - uS + uL, uL);          // distância à frente do carro
    if (d > uL - 70.0) return 1.0;           // logo atrás: continua aceso
    float k = clamp((uReach - d) / 12.0, 0.0, 1.0);
    // lâmpada "pegando": tremelica enquanto acende
    if (k > 0.0 && k < 1.0) k *= step(0.45, fract(sin(s * 12.9898 + floor(uTime * 20.0)) * 43758.5453));
    return k;
  }`;

/** Globos brancos dos postes (sem luz; apagados ficam cinza) */
export function globeMaterial(waveU) {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: LAMP_ON_GLSL + `
      attribute float aS;
      varying float vOn;
      #include <fog_pars_vertex>
      void main() {
        vOn = lampOn(aS);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying float vOn;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(vec3(mix(0.06, 1.0, vOn)), 1.0);
        #include <fog_fragment>
      }`,
    fog: true,
  });
}

/** Halos aditivos (quads virados para a câmera no shader) */
export function haloMaterial(waveU, size = 1.5) {
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: LAMP_ON_GLSL + `
      uniform float fogNear, fogFar;
      attribute vec3 aCenter; attribute vec2 aCorner; attribute float aS;
      varying vec2 vC; varying float vK;
      void main() {
        vec4 mv = modelViewMatrix * vec4(aCenter, 1.0);
        mv.xy += aCorner * ${size.toFixed(2)};
        gl_Position = projectionMatrix * mv;
        vC = aCorner;
        vK = lampOn(aS) * (1.0 - smoothstep(fogNear, fogFar * 1.1, -mv.z));
      }`,
    fragmentShader: `
      varying vec2 vC; varying float vK;
      void main() {
        float r = length(vC);
        float a = pow(max(0.0, 1.0 - r), 2.2) * vK;
        gl_FragColor = vec4(vec3(a * 0.6), 1.0);
      }`,
    fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  return mat;
}

/** Liga os uniforms da onda a um material já criado */
export function bindWave(mat, waveU) {
  Object.assign(mat.uniforms, waveU);
  return mat;
}
