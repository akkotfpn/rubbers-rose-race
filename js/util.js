// =============================================================
// util.js — Funções utilitárias: matemática, aleatoriedade, projeção
// =============================================================
'use strict';

const Util = {
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  lerp: (a, b, t) => a + (b - a) * t,

  // Curvas de suavização usadas para montar curvas e morros da pista
  easeIn: (a, b, p) => a + (b - a) * Math.pow(p, 2),
  easeOut: (a, b, p) => a + (b - a) * (1 - Math.pow(1 - p, 2)),
  easeInOut: (a, b, p) => a + (b - a) * ((-Math.cos(p * Math.PI) / 2) + 0.5),

  // Fração percorrida dentro do segmento atual
  percentRemaining: (n, total) => (n % total) / total,

  // Soma com "volta" (wrap) dentro de [0, max)
  increase(start, inc, max) {
    let r = start + inc;
    while (r >= max) r -= max;
    while (r < 0) r += max;
    return r;
  },

  // Neblina exponencial (1 = sem neblina, 0 = totalmente encoberto)
  exponentialFog: (distance, density) => 1 / Math.pow(Math.E, distance * distance * density),

  // Gerador pseudoaleatório determinístico (mulberry32)
  rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  // Hash rápido de inteiro → [0, 1)
  hash(n) {
    n = (n ^ 61) ^ (n >>> 16);
    n = (n + (n << 3)) | 0;
    n = n ^ (n >>> 4);
    n = Math.imul(n, 0x27d4eb2d);
    n = n ^ (n >>> 15);
    return (n >>> 0) / 4294967296;
  },

  // Tom de cinza como string CSS
  gray(v, a) {
    v = Math.round(Util.clamp(v, 0, 255));
    return a === undefined ? `rgb(${v},${v},${v})` : `rgba(${v},${v},${v},${a})`;
  },

  // Projeta um ponto do mundo para a tela (câmera atrás do carro)
  project(p, camX, camY, camZ, camDepth, w, h, roadWidth) {
    p.camera.x = (p.world.x || 0) - camX;
    p.camera.y = (p.world.y || 0) - camY;
    p.camera.z = (p.world.z || 0) - camZ;
    p.screen.scale = camDepth / p.camera.z;
    p.screen.x = Math.round(w / 2 + p.screen.scale * p.camera.x * w / 2);
    p.screen.y = Math.round(h / 2 - p.screen.scale * p.camera.y * h / 2);
    p.screen.w = Math.round(p.screen.scale * roadWidth * w / 2);
  },

  makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  },

  // Formata segundos como m:ss.cc
  formatTime(t) {
    if (t == null) return '--:--.--';
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    const c = Math.floor((t * 100) % 100);
    return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
  },
};
