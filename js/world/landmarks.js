// =============================================================
// landmarks.js — MARCOS da "Avenida da Meia-Noite" (agente Marcos).
//
//   • Praça do Relógio (s≈0): torre art déco com relógio de ponteiros
//     nervosos (ideia #4), pórtico de LARGADA, arquibancada de madeira
//     com plateia de bichos recortados que pulam, varais de bandeirinhas.
//   • Curva do Teatro (P3): fachada com marquise de lâmpadas em "chase",
//     cartaz de filme fictício, cortina de palco que abre quando o carro
//     se aproxima revelando a plateia (ideia #7) e fardos de feno.
//   • Topo do Mirante (P6): terraço com mureta de pedra, banco e
//     binóculo de moedas que acompanha o carro.
//   • Descida inclinada (P6→P8): muro de pedra e placas "DEVAGAR" com
//     gotas escorrendo.
//   • Grampo do Farol (P16): pilhas de pneus como barreira.
//
// Orçamento de desenho (constante, tudo mesclado):
//   sólidos toon (1) + contornos (1) + decalques animados no atlas (1)
//   + brilhos aditivos (1) + ponteiros instanciados (1)
//   + cabeça do binóculo (2) = 7 draw calls.
// Animação no vertex shader (plateia, gotas, bandeirinhas, chase,
// cortina, careta do relógio): nada é alocado por quadro.
// =============================================================
import * as THREE from 'three';
import { grayColor, boilTextures, boilFlatMaterial, toonMaterial, flatMaterial } from '../core/toon.js';
import { SIDEWALK } from './trackPath.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const GROUND_Y = -0.35;          // altura do chão da cidade
const AW = 2048, AH = 2048;      // tamanho do atlas de texturas

// ---------------------------------------------------------------
// Regiões do atlas [x, y, largura, altura] em pixels
// ---------------------------------------------------------------
const R = {
  face: [0, 0, 512, 512], grim: [512, 0, 512, 512],
  banF: [1024, 0, 1024, 128], banB: [1024, 128, 1024, 128],
  marq: [1024, 256, 1024, 128],
  tname: [1536, 512, 512, 256],
  poster: [0, 512, 512, 768],
  stage: [512, 512, 1024, 384],
  curtain: [512, 896, 256, 512],
  slow: [768, 896, 512, 256],
  stone: [1280, 896, 512, 256],
  doors: [768, 1152, 896, 256],
  bulb: [0, 1408, 64, 64], drop: [64, 1408, 32, 64], rope: [96, 1408, 32, 32],
  flagW: [128, 1408, 128, 128], flagD: [256, 1408, 128, 128],
  coin: [384, 1408, 256, 128],
  crowd: (i) => [i * 128, 1792, 128, 192],
};

// Tipos de animação (atributo aAnim.x), interpretados no shader
const K = { STATIC: 0, CROWD: 1, DRIP: 2, FLAG: 3, CHASE: 4, CURTAIN: 5, GRIM: 6, FACE: 7 };

// =============================================================
// ARTE DO ATLAS (canvas + Pen; 3 quadros de line boil)
// =============================================================
function region(c, r, fn) {
  c.save();
  c.beginPath(); c.rect(r[0], r[1], r[2], r[3]); c.clip();
  c.translate(r[0], r[1]);
  fn(r[2], r[3]);
  c.restore();
}

// Mostrador do relógio. grim = careta da hora cheia
function drawFace(c, p, grim) {
  const cx = 256, cy = 256;
  p.circle(cx, cy, 246).paint('#1e1e1e', 6);
  p.circle(cx, cy, 214).paint(grim ? '#f4f4f4' : '#e4e4e4', 6);
  // raios art déco
  c.save(); c.globalAlpha = 0.18;
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    p.line([[cx, cy], [cx + Math.cos(a) * 205, cy + Math.sin(a) * 205]]).paint(null, 3, '#000');
  }
  c.restore();
  // números romanos
  const rom = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  c.font = 'bold 40px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 - Math.PI / 2;
    p.text(rom[i], cx + Math.cos(a) * 180, cy + Math.sin(a) * 180, '#111');
  }
  if (!grim) {
    // olhos de "torta" sonolentos e sorriso
    for (const s of [-1, 1]) {
      p.ellipse(cx + s * 58, cy - 62, 30, 40).paint('#fff', 5);
      p.ellipse(cx + s * 52, cy - 56, 15, 24).paint('#111', 0);
      p.line([[cx + s * 92, cy - 108], [cx + s * 30, cy - 98]]).paint(null, 6);
    }
    p.smooth([[cx - 70, cy + 70], [cx, cy + 112], [cx + 70, cy + 70]]).paint(null, 7);
  } else {
    // CARETA: olhos apertados, boca de dentes cerrados, gotas de suor
    for (const s of [-1, 1]) {
      p.line([[cx + s * 90, cy - 90], [cx + s * 40, cy - 66], [cx + s * 90, cy - 44]]).paint(null, 8);
      p.smooth([[cx + s * 150, cy - 120], [cx + s * 160, cy - 96], [cx + s * 150, cy - 86], [cx + s * 140, cy - 96]], true).paint('#fff', 4);
    }
    p.rrect(cx - 92, cy + 52, 184, 70, 18).paint('#fff', 7);
    for (let i = 1; i < 6; i++) p.line([[cx - 92 + i * 30.6, cy + 54], [cx - 92 + i * 30.6, cy + 120]]).paint(null, 4);
    p.line([[cx - 90, cy + 87], [cx + 90, cy + 87]]).paint(null, 4);
  }
  p.circle(cx, cy, 16).paint('#111', 4);
}

// Faixa de pórtico com xadrez em cima e embaixo
function drawBannerStrip(c, p, w, h, label) {
  c.fillStyle = '#ececec'; c.fillRect(0, 0, w, h);
  const sq = 16;
  for (let i = 0; i < w / sq; i++) {
    for (let r = 0; r < 2; r++) {
      c.fillStyle = (i + r) % 2 ? '#ececec' : '#111';
      c.fillRect(i * sq, r * sq, sq, sq);
      c.fillStyle = (i + r + 1) % 2 ? '#ececec' : '#111';
      c.fillRect(i * sq, h - 32 + r * sq, sq, sq);
    }
  }
  p.rect(4, 4, w - 8, h - 8).paint(null, 7);
  c.font = 'bold 62px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  p.text(label, w / 2, h / 2 + 2, '#111');
  for (const s of [-1, 1]) {
    p.circle(w / 2 + s * 330, h / 2, 14).paint('#111', 3);
    p.circle(w / 2 + s * 400, h / 2, 9).paint('#111', 3);
  }
}

// Silhueta de bicho da plateia (8 espécies x 2 poses)
function drawAnimal(c, p, type, armsUp) {
  const ink = '#1b1b1b';
  const hx = 64, hy = 78;
  // braços de mangueira
  if (armsUp) {
    for (const s of [-1, 1]) {
      p.smooth([[64 + s * 30, 140], [64 + s * 50, 112], [64 + s * 52, 62]]).paint(null, 9, ink);
      p.circle(64 + s * 52, 54, 11).paint('#f0f0f0', 3);
    }
  }
  // tronco
  p.poly([[26, 192], [34, 130], [94, 130], [102, 192]]).paint(ink, 3);
  // orelhas / detalhes por espécie
  switch (type) {
    case 0: for (const s of [-1, 1]) p.poly([[hx + s * 14, hy - 28], [hx + s * 34, hy - 58], [hx + s * 34, hy - 14]]).paint(ink, 3); break;
    case 1: for (const s of [-1, 1]) p.ellipse(hx + s * 33, hy + 6, 10, 26, s * 0.3).paint(ink, 3); break;
    case 2: for (const s of [-1, 1]) p.ellipse(hx + s * 14, hy - 52, 9, 32, s * 0.15).paint(ink, 3); break;
    case 3: for (const s of [-1, 1]) p.poly([[hx + s * 12, hy - 28], [hx + s * 30, hy - 44], [hx + s * 30, hy - 20]]).paint(ink, 3); break;
    case 4: for (const s of [-1, 1]) p.circle(hx + s * 26, hy - 26, 12).paint(ink, 3); break;
    case 5: for (let i = -1; i <= 1; i++) p.circle(hx + i * 11, hy - 34, 9).paint(ink, 3); break;
    case 6: for (const s of [-1, 1]) p.smooth([[hx + s * 10, hy - 26], [hx + s * 30, hy - 50], [hx + s * 44, hy - 36]]).paint(null, 7, ink); break;
    case 7: for (const s of [-1, 1]) p.circle(hx + s * 18, hy - 26, 13).paint(ink, 3); break;
  }
  // cabeça
  if (type === 7) p.ellipse(hx, hy, 36, 26).paint(ink, 3);
  else p.circle(hx, hy, 30).paint(ink, 3);
  // focinhos
  if (type === 3) p.ellipse(hx, hy + 10, 12, 8).paint('#555', 3);
  if (type === 5) p.poly([[hx - 8, hy + 6], [hx + 8, hy + 6], [hx, hy + 20]]).paint('#ddd', 2);
  if (type === 6) p.poly([[hx - 6, hy + 24], [hx + 6, hy + 24], [hx, hy + 44]]).paint(ink, 2);
  // olhos brancos de torta
  const ey = type === 7 ? hy - 26 : hy - 6;
  for (const s of [-1, 1]) {
    p.ellipse(hx + s * 10, ey, 7, 10).paint('#f2f2f2', 0);
    p.ellipse(hx + s * 9, ey + 3, 3, 5).paint('#000', 0);
  }
  // sorriso
  p.smooth([[hx - 10, hy + 14], [hx, hy + 20], [hx + 10, hy + 14]]).paint(null, 3, '#cfcfcf');
}

function drawAtlas(c, p) {
  c.clearRect(0, 0, AW, AH);
  region(c, R.face, () => drawFace(c, p, false));
  region(c, R.grim, () => drawFace(c, p, true));
  region(c, R.banF, (w, h) => drawBannerStrip(c, p, w, h, 'LARGADA'));
  region(c, R.banB, (w, h) => drawBannerStrip(c, p, w, h, 'CHEGADA'));

  // Letreiro da marquise
  region(c, R.marq, (w, h) => {
    p.rect(3, 3, w - 6, h - 6).paint('#f0f0f0', 6);
    c.font = 'bold 30px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    p.text('SESSÃO DA MEIA-NOITE', w / 2, 34, '#222');
    c.font = 'bold 50px Georgia, serif';
    p.text('O GATO QUE NÃO DORMIA', w / 2, 88, '#111');
  });

  // Nome do teatro (coroa)
  region(c, R.tname, (w, h) => {
    p.rect(4, 4, w - 8, h - 8).paint('#2a2a2a', 6);
    p.rect(22, 22, w - 44, h - 44).paint(null, 3, '#ddd');
    c.font = 'bold 104px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    p.text('IMPÉRIO', w / 2, h / 2 + 6, '#f2f2f2', '#000', 8);
    c.font = 'bold 26px Georgia, serif';
    p.text('★ CINE-TEATRO ★', w / 2, 46, '#ddd');
  });

  // Cartaz de filme fictício
  region(c, R.poster, (w, h) => {
    p.rect(6, 6, w - 12, h - 12).paint('#dcdcdc', 8);
    p.rect(30, 30, w - 60, 430).paint('#1a1a1a', 4);
    p.circle(360, 140, 70).paint('#f0f0f0', 4);                      // lua
    // gato de olhos arregalados no telhado
    p.poly([[30, 460], [30, 380], [200, 330], [482, 400], [482, 460]]).paint('#3a3a3a', 4);
    p.ellipse(220, 300, 70, 62).paint('#0a0a0a', 4);
    for (const s of [-1, 1]) p.poly([[220 + s * 30, 258], [220 + s * 62, 210], [220 + s * 66, 280]]).paint('#0a0a0a', 4);
    for (const s of [-1, 1]) {
      p.circle(220 + s * 26, 292, 22).paint('#fff', 4);
      p.circle(220 + s * 24, 296, 7).paint('#000', 0);
    }
    p.smooth([[290, 330], [350, 360], [330, 420], [380, 440]]).paint(null, 10, '#0a0a0a');  // rabo
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 50px Georgia, serif';
    p.text('O GATO', w / 2, 520, '#111');
    p.text('QUE NÃO', w / 2, 574, '#111');
    p.text('DORMIA', w / 2, 628, '#111');
    c.font = 'italic 24px Georgia, serif';
    p.text('com Felisberto Bigode', w / 2, 680, '#333');
    c.font = 'bold 22px Georgia, serif';
    p.text('HOJE · 24 HORAS', w / 2, 718, '#111');
  });

  // Palco atrás da cortina: tela de cinema e plateia em silhueta
  region(c, R.stage, (w, h) => {
    c.fillStyle = '#0c0c0c'; c.fillRect(0, 0, w, h);
    p.poly([[w / 2 - 20, 0], [w / 2 + 20, 0], [w / 2 + 330, 250], [w / 2 - 330, 250]]).paint('rgba(200,200,200,0.12)', 0);
    p.rect(250, 40, 524, 220).paint('#d6d6d6', 6);
    p.circle(512, 150, 50).paint('#111', 3);                             // gato na tela
    for (const s of [-1, 1]) p.poly([[512 + s * 22, 112], [512 + s * 46, 80], [512 + s * 48, 128]]).paint('#111', 3);
    for (const s of [-1, 1]) p.circle(512 + s * 18, 146, 11).paint('#fff', 2);
    // fileiras de cabeças
    for (let row = 0; row < 3; row++) {
      const y = 300 + row * 34;
      for (let i = 0; i < 18; i++) {
        const x = 28 + i * 56 + (row % 2) * 28;
        p.circle(x, y, 22).paint('#000', 0);
        if ((i + row) % 3 === 0) for (const s of [-1, 1]) p.poly([[x + s * 6, y - 16], [x + s * 20, y - 34], [x + s * 22, y - 8]]).paint('#000', 0);
        if ((i + row) % 4 === 1) for (const s of [-1, 1]) p.ellipse(x + s * 8, y - 30, 6, 16).paint('#000', 0);
      }
    }
  });

  // Cortina de veludo (dobras verticais e franja)
  region(c, R.curtain, (w, h) => {
    for (let i = 0; i < 8; i++) {
      const x = i * 32;
      c.fillStyle = i % 2 ? '#3a3a3a' : '#5c5c5c';
      c.fillRect(x, 0, 32, h);
      p.line([[x, 0], [x + 3, h * 0.5], [x, h]]).paint(null, 3, '#151515');
    }
    for (let i = 0; i < 8; i++) p.circle(i * 32 + 16, h - 18, 13).paint('#9a9a9a', 3);
    p.line([[0, h - 34], [w, h - 34]]).paint(null, 5, '#bdbdbd');
  });

  // Placa DEVAGAR com caracol
  region(c, R.slow, (w, h) => {
    p.rrect(8, 8, w - 16, h - 16, 22).paint('#efefef', 9);
    p.rrect(24, 24, w - 48, h - 48, 14).paint(null, 4);
    c.font = 'bold 68px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    p.text('DEVAGAR', w / 2 + 52, h / 2 + 4, '#111');
    // caracol
    p.ellipse(72, 160, 44, 16).paint('#999', 4);
    p.circle(80, 126, 30).paint('#cfcfcf', 4);
    p.smooth([[80, 126], [92, 120], [86, 110], [72, 116], [70, 132], [88, 140]]).paint(null, 3);
    p.line([[36, 150], [30, 110]]).paint(null, 3); p.circle(30, 106, 5).paint('#111', 0);
  });

  // Pedras do muro (mesmo arranjo nos 3 quadros; só o traço treme)
  region(c, R.stone, (w, h) => {
    c.fillStyle = '#1a1a1a'; c.fillRect(0, 0, w, h);
    const rnd = Util.rng(77);
    for (let row = 0; row < 4; row++) {
      let x = row % 2 ? -40 : 0;
      while (x < w) {
        const sw = 70 + rnd() * 70;
        const g = Math.floor(95 + rnd() * 55);
        p.rrect(x + 4, row * 64 + 4, sw - 8, 56, 12).paint(`rgb(${g},${g},${g})`, 3);
        x += sw;
      }
    }
  });

  // Portas do teatro
  region(c, R.doors, (w, h) => {
    c.fillStyle = '#464646'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      const x = 60 + i * 280;
      p.rect(x, 40, 220, h - 40).paint('#262626', 5);
      for (const s of [0, 1]) {
        p.rect(x + 12 + s * 102, 52, 94, h - 52).paint('#5a5a5a', 4);
        p.circle(x + 59 + s * 102, 100, 26).paint('#d8d8d8', 4);
      }
    }
    c.font = 'bold 30px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    p.text('ENTRADA', w / 2, 20, '#e0e0e0');
  });

  // Pequenos: lâmpada, gota, corda, bandeirinhas, plaquinha do binóculo
  region(c, R.bulb, () => { p.circle(32, 32, 24).paint('#fff', 5); p.circle(25, 25, 6).paint('#fff', 0); });
  region(c, R.drop, () => { p.smooth([[16, 4], [26, 38], [16, 58], [6, 38]], true).paint('#f4f4f4', 3); });
  region(c, R.rope, (w, h) => { c.fillStyle = '#0e0e0e'; c.fillRect(0, 0, w, h); });
  region(c, R.flagW, () => { p.poly([[8, 6], [120, 6], [64, 122]]).paint('#efefef', 6); p.circle(64, 40, 12).paint('#222', 0); });
  region(c, R.flagD, () => { p.poly([[8, 6], [120, 6], [64, 122]]).paint('#3c3c3c', 6); p.line([[30, 30], [98, 30]]).paint(null, 6, '#ddd'); });
  region(c, R.coin, (w, h) => {
    p.rect(4, 4, w - 8, h - 8).paint('#e8e8e8', 5);
    c.font = 'bold 30px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    p.text('VEJA A CIDADE', w / 2, 44, '#111');
    p.text('10 ¢', w / 2, 90, '#111');
  });
  for (let i = 0; i < 16; i++) region(c, R.crowd(i), () => drawAnimal(c, p, i % 8, i >= 8));
}

// Brilho suave (aditivo), textura única sem boil
function glowTexture() {
  const cv = Util.makeCanvas(64, 64);
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// =============================================================
// MATERIAL ANIMADO (uniforms compartilhados, animação no shader)
// =============================================================
const U = {
  uTime: { value: 0 }, uCheer: { value: 0 }, uCurtain: { value: 0 }, uGrimace: { value: 0 },
};

function animate(material, key) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = `attribute vec4 aAnim;\nattribute vec3 aDir;\nuniform float uTime, uCheer, uCurtain, uGrimace;\nvarying float vBright;\nvarying float vVis;\n`
      + sh.vertexShader.replace('#include <begin_vertex>', `
        vec3 transformed = vec3(position);
        vBright = 1.0; vVis = 1.0;
        float kd = aAnim.x, ph = aAnim.y, wg = aAnim.z, am = aAnim.w;
        if (kd > 0.5 && kd < 1.5) {            // plateia: pulos e balanço
          transformed.y += abs(sin(uTime * (4.0 + 4.0 * uCheer) + ph)) * am * (0.2 + uCheer);
          transformed += aDir * sin(uTime * 2.3 + ph) * 0.12 * wg * (1.0 + uCheer);
        } else if (kd > 1.5 && kd < 2.5) {     // gota escorrendo
          float t = fract(uTime * 0.3 + ph);
          transformed.y -= t * am;
          vVis = 1.0 - smoothstep(0.7, 1.0, t);
        } else if (kd > 2.5 && kd < 3.5) {     // bandeirinha ao vento
          transformed += aDir * sin(uTime * 3.5 + ph) * am * wg;
        } else if (kd > 3.5 && kd < 4.5) {     // lâmpadas em sequência (chase)
          vBright = mod(floor(uTime * 7.0) - ph, 3.0) < 0.5 ? 1.0 : 0.3;
        } else if (kd > 4.5 && kd < 5.5) {     // cortina de palco
          transformed += aDir * uCurtain * wg;
        } else if (kd > 5.5 && kd < 6.5) {     // careta (só na hora cheia)
          vVis = step(0.5, uGrimace);
          transformed += aDir * sin(uTime * 45.0) * 0.06 * uGrimace;
        } else if (kd > 6.5) {                 // rosto normal
          vVis = 1.0 - step(0.5, uGrimace);
        }`);
    sh.fragmentShader = 'varying float vBright;\nvarying float vVis;\n' + sh.fragmentShader.replace(
      '#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vBright; diffuseColor.a *= vVis;');
  };
  material.customProgramCacheKey = () => 'rhr-marcos-' + key;
  return material;
}

// =============================================================
// CONSTRUTORES DE GEOMETRIA
// =============================================================
// Sólidos mesclados: posição, normal, cor (cinza) + casca de contorno inflada
class Solid {
  constructor() { this.p = []; this.n = []; this.c = []; this.o = []; }

  // Quad (a,b,c,d anti-horário visto de fora)
  _quad(a, b, c, d, n, g, out) {
    for (const v of [a, b, c, a, c, d]) {
      out.push(v.x, v.y, v.z);
      if (out === this.p) { this.n.push(n.x, n.y, n.z); this.c.push(g.r, g.g, g.b); }
    }
  }
  _tri(a, b, c, n, g) {
    for (const v of [a, b, c]) { this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); this.c.push(g.r, g.g, g.b); }
  }

  // Caixa orientada: centro, eixos (X,Y,Z destros), meias-medidas
  boxW(ctr, X, Y, Z, hx, hy, hz, gray, t = 0.06) {
    const g = grayColor(gray);
    this._box(ctr, X, Y, Z, hx, hy, hz, g, this.p);
    if (t > 0) this._box(ctr, X, Y, Z, hx + t, hy + t, hz + t, g, this.o);
  }
  _box(ctr, X, Y, Z, hx, hy, hz, g, out) {
    const faces = [[X, Y, Z, hx, hy, hz], [Z, X, Y, hz, hx, hy], [Y, Z, X, hy, hz, hx]];
    for (const [N, A, B, hn, ha, hb] of faces) {
      for (const sg of [1, -1]) {
        // u × v = sg*N
        const u = sg > 0 ? A : B, v = sg > 0 ? B : A, hu = sg > 0 ? ha : hb, hv = sg > 0 ? hb : ha;
        const nn = N.clone().multiplyScalar(sg);
        const cc = ctr.clone().addScaledVector(nn, hn);
        const P = (su, sv) => cc.clone().addScaledVector(u, su * hu).addScaledVector(v, sv * hv);
        this._quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), nn, g, out);
      }
    }
  }

  // Cilindro/cone: base no centro `b`, eixo Y; X×Y = Z
  cylW(b, X, Y, Z, r, h, gray, seg = 10, t = 0.05, rTop = r) {
    const g = grayColor(gray);
    this._cyl(b, X, Y, Z, r, h, rTop, seg, g, this.p);
    if (t > 0) this._cyl(b.clone().addScaledVector(Y, -t), X, Y, Z, r + t, h + 2 * t, rTop + t, seg, g, this.o);
  }
  _cyl(b, X, Y, Z, r, h, rt, seg, g, out) {
    const top = b.clone().addScaledVector(Y, h);
    const pt = (base, rad, a) => base.clone().addScaledVector(X, Math.cos(a) * rad).addScaledVector(Z, Math.sin(a) * rad);
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, am = (a0 + a1) / 2;
      const n = X.clone().multiplyScalar(Math.cos(am)).addScaledVector(Z, Math.sin(am));
      this._quad(pt(b, r, a1), pt(b, r, a0), pt(top, rt, a0), pt(top, rt, a1), n, g, out);
      if (out === this.p) {
        this._tri(top, pt(top, rt, a1), pt(top, rt, a0), Y, g);
        this._tri(b, pt(b, r, a0), pt(b, r, a1), Y.clone().negate(), g);
      } else {
        for (const v of [top, pt(top, rt, a1), pt(top, rt, a0), b, pt(b, r, a0), pt(b, r, a1)]) out.push(v.x, v.y, v.z);
      }
    }
  }

  build(material, outlineMat) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    const mesh = new THREE.Mesh(geo, material);
    if (this.o.length) {
      const og = new THREE.BufferGeometry();
      og.setAttribute('position', new THREE.Float32BufferAttribute(this.o, 3));
      mesh.add(new THREE.Mesh(og, outlineMat));
    }
    return mesh;
  }
}

// Decalques do atlas: quads com atributos de animação
class Decals {
  constructor(full = false) { this.p = []; this.uv = []; this.a = []; this.d = []; this.full = full; }
  // centro, ex/ey = meio-eixos (vetores), r = região do atlas
  quad(ctr, ex, ey, r, kind = 0, ph = 0, amp = 0, dir = null, w = [0, 0, 1, 1], flipU = false) {
    let u0 = 0, u1 = 1, vB = 0, vT = 1;
    if (!this.full) {
      u0 = (r[0] + 1.5) / AW; u1 = (r[0] + r[2] - 1.5) / AW;
      vT = 1 - (r[1] + 1.5) / AH; vB = 1 - (r[1] + r[3] - 1.5) / AH;
    }
    if (flipU) [u0, u1] = [u1, u0];
    const P = [
      ctr.clone().sub(ex).sub(ey), ctr.clone().add(ex).sub(ey),
      ctr.clone().add(ex).add(ey), ctr.clone().sub(ex).add(ey)];
    const UV = [[u0, vB], [u1, vB], [u1, vT], [u0, vT]];
    const D = dir || UP;
    for (const k of [0, 1, 2, 0, 2, 3]) {
      this.p.push(P[k].x, P[k].y, P[k].z);
      this.uv.push(UV[k][0], UV[k][1]);
      this.a.push(kind, ph, w[k], amp);
      this.d.push(D.x, D.y, D.z);
    }
  }
  // quad voltado para a direção n (normal horizontal), largura w, altura h
  face(ctr, n, w, h, r, kind, ph, amp, dir, wts, flipU) {
    const ex = new V3().crossVectors(UP, n).normalize().multiplyScalar(w / 2);
    const ey = UP.clone().multiplyScalar(h / 2);
    this.quad(ctr, ex, ey, r, kind, ph, amp, dir, wts, flipU);
  }
  build(material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('aAnim', new THREE.Float32BufferAttribute(this.a, 4));
    geo.setAttribute('aDir', new THREE.Float32BufferAttribute(this.d, 3));
    geo.computeBoundingSphere();
    return new THREE.Mesh(geo, material);
  }
}

// =============================================================
// BUILD
// =============================================================
export function build(World) {
  const path = World.path;
  const L = path.L;
  const S = new Solid(), D = new Decals(), G = new Decals(true);
  const CLOCK = [];   // mostradores {c, n, right} para os ponteiros
  const warnings = [];
  const smp = {};

  // Referencial horizontal na pista: o = ponto (s,d,h); X = frente, Y = cima, Z = direita
  function frame(s, d, h = 0) {
    path.sample(s, smp);
    const o = path.toWorld(s, d, h, new V3());
    const X = new V3(smp.fwd.x, 0, smp.fwd.z).normalize();
    const Z = new V3(-X.z, 0, X.x);
    return { o, X, Y: UP.clone(), Z, half: smp.width / 2, k: smp.curvature };
  }
  const at = (F, x, y, z) => F.o.clone().addScaledVector(F.X, x).addScaledVector(F.Y, y).addScaledVector(F.Z, z);
  const halfAt = (s) => path.sample(s, smp).width / 2;

  // ---- Conferência: nada pode invadir pista/calçada de NENHUM trecho ----
  const P = path.P, Wd = path.W, Bk = path.B, N = path.N;
  function clashAt(p, y0, y1) {
    for (let i = 0; i < N; i += 2) {
      const dx = P[i * 3] - p.x, dz = P[i * 3 + 2] - p.z;
      const lim = (Wd[i] / 2 + SIDEWALK) * Math.cos(Bk[i]) - 0.05;   // banking encurta a largura horizontal
      if (dx * dx + dz * dz < lim * lim) {
        const ty = P[i * 3 + 1];
        if (y1 > ty - 0.5 && y0 < ty + 5.5) return i * path.ds;
      }
    }
    return -1;
  }
  // caixa em referencial F (eixo Y vertical); confere a pegada em grade
  function box(F, x, y, z, hx, hy, hz, gray, t = 0.06, label = '', check = true) {
    const c = at(F, x, y, z);
    if (check) {
      const nx = Math.max(1, Math.ceil(hx)), nz = Math.max(1, Math.ceil(hz));
      outer: for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) {
        const q = at(F, x + hx * i / nx, y, z + hz * j / nz);
        const hit = clashAt(q, c.y - hy, c.y + hy);
        if (hit >= 0) { warnings.push(`${label} invade a pista em s=${hit.toFixed(0)}`); break outer; }
      }
    }
    S.boxW(c, F.X, F.Y, F.Z, hx, hy, hz, gray, t);
  }
  // cilindro vertical no referencial F (base em x,y,z)
  function cylV(F, x, y, z, r, h, gray, seg = 10, t = 0.05, rTop = r, label = '') {
    const b = at(F, x, y, z);
    if (label && clashAt(b, b.y, b.y + h) >= 0) warnings.push(`${label} invade a pista`);
    // X'×Y = Z' : X' = X, Z' = X×Y
    const Zp = new V3().crossVectors(F.X, F.Y);
    S.cylW(b, F.X, F.Y, Zp, r, h, gray, seg, t, rTop);
  }

  // =========================================================
  // 1) PRAÇA DO RELÓGIO
  // =========================================================
  {
    // ---- Pórtico de LARGADA em s = 0 ----
    const F = frame(0, 0);
    const half = F.half;
    const px = half + SIDEWALK + 1.3;                  // pilares fora da calçada
    for (const sd of [-1, 1]) {
      box(F, 0, GROUND_Y + 0.6, sd * px, 1.1, 0.6, 1.1, 60, 0.07, 'base do pórtico');
      box(F, 0, 5.2, sd * px, 0.65, 5.2, 0.65, 150, 0.07, 'pilar do pórtico');
      box(F, 0, 10.6, sd * px, 0.9, 0.35, 0.9, 90, 0.07, 'capitel', false);
      cylV(F, 0, 10.95, sd * px, 0.45, 0.9, 200, 10, 0.05, 0.1);
    }
    // viga e faixa (por cima da pista: vão livre de 6,5 m)
    box(F, 0, 9.85, 0, 0.35, 0.4, px + 0.4, 70, 0.07, '', false);
    box(F, 0, 8.0, 0, 0.18, 1.5, px - 1.1, 225, 0.05, '', false);
    D.face(at(F, -0.2, 8.0, 0), F.X.clone().negate(), 2 * (px - 1.1), 3.0, R.banF);
    D.face(at(F, 0.2, 8.0, 0), F.X.clone(), 2 * (px - 1.1), 3.0, R.banB);
    // lâmpadas em chase na viga (dos dois lados)
    const nb = 18;
    for (let i = 0; i < nb; i++) {
      const z = -px + 1 + (i / (nb - 1)) * (2 * px - 2);
      for (const sx of [-1, 1]) {
        const n = F.X.clone().multiplyScalar(sx);
        const c = at(F, sx * 0.4, 9.85, z);
        D.face(c, n, 0.45, 0.45, R.bulb, K.CHASE, i);
        G.face(c.clone().addScaledVector(n, 0.05), n, 1.6, 1.6, null, K.CHASE, i);
      }
    }
    World.addLight(at(F, 0, 9.8, -4), 0.8, 'porticoLargada');
    World.addLight(at(F, 0, 9.8, 4), 0.8, 'porticoLargada');

    // ---- Torre do relógio art déco (lado direito, antes da largada) ----
    const T = frame(-30, halfAt(-30) + SIDEWALK + 6.5);
    const tl = (x, y, z, hx, hy, hz, g, t = 0.08) => box(T, x, y, z, hx, hy, hz, g, t, 'torre do relógio');
    tl(0, GROUND_Y + 0.8, 0, 5.2, 0.8, 5.2, 70);
    tl(0, 9.5, 0, 4, 8.2, 4, 115);
    for (const a of [-1, 1]) for (const b of [-1, 1]) tl(a * 3.7, 9.8, b * 3.7, 0.7, 8.6, 0.7, 165);
    for (const a of [-1, 0, 1]) { tl(a * 1.6, 9.5, 4.05, 0.3, 7.5, 0.15, 90, 0.04); tl(a * 1.6, 9.5, -4.05, 0.3, 7.5, 0.15, 90, 0.04); }
    tl(0, 21.4, 0, 3.6, 3.6, 3.6, 175);                 // bloco do mostrador (y 17.8..25)
    tl(0, 25.6, 0, 2.9, 0.7, 2.9, 110);
    tl(0, 27.2, 0, 2.2, 0.9, 2.2, 150);
    tl(0, 28.8, 0, 1.5, 0.7, 1.5, 120);
    cylV(T, 0, 29.5, 0, 1.1, 6.5, 190, 8, 0.07, 0.08);
    // asas escalonadas ao lado do relógio
    for (const a of [-1, 1]) { tl(a * 4.1, 16.4, 0, 0.35, 1.2, 2.6, 95, 0.05); tl(0, 16.4, a * 4.1, 2.6, 1.2, 0.35, 95, 0.05); }
    const clockY = 21.6;
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = T.X.clone().multiplyScalar(nx).addScaledVector(T.Z, nz).normalize();
      const c = at(T, nx * 3.63, clockY, nz * 3.63);
      const right = new V3().crossVectors(UP, n).normalize();
      D.face(c, n, 6.2, 6.2, R.face, K.FACE);
      D.face(c.clone().addScaledVector(n, 0.01), n, 6.2, 6.2, R.grim, K.GRIM, 0, 0, right);
      CLOCK.push({ c, n, right });
    }
    World.addLight(at(T, 0, clockY, -3.7), 0.6, 'relogio');

    // ---- Arquibancada de madeira (lado esquerdo, s 12..62) ----
    const tiers = 5, segLen = 10;
    let crowdI = 0;
    const rnd = Util.rng(1933);
    for (let s0 = 12; s0 < 62; s0 += segLen) {
      const sc = s0 + segLen / 2;
      const A = frame(sc, 0);
      const e = A.half + SIDEWALK + 0.6;                 // borda interna (lado esquerdo = d negativo)
      for (let k = 0; k < tiers; k++) {
        const top = 0.9 + k * 0.75;
        const zc = -(e + 0.75 + k * 1.5);
        box(A, 0, (top + GROUND_Y) / 2, zc, segLen / 2 + 0.02, (top - GROUND_Y) / 2, 0.75, k % 2 ? 150 : 175, 0.05, 'arquibancada');
        // plateia: ~8 bichos por degrau por segmento
        if (k < tiers - 1) for (let j = 0; j < 8; j++) {
          if (rnd() < 0.12) continue;
          const x = -segLen / 2 + 0.6 + j * 1.25 + (rnd() - 0.5) * 0.3;
          const c = at(A, x, top + 0.78, zc - 0.25);
          const slot = Math.floor(rnd() * 16);
          D.face(c, A.Z, 1.05, 1.58, R.crowd(slot), K.CROWD, rnd() * 6.28, 0.25 + rnd() * 0.3, A.X, [0, 0, 1, 1]);
          crowdI++;
        }
      }
      // parede do fundo, telhado e colunas
      const back = -(e + tiers * 1.5 + 0.3);
      box(A, 0, (7.4 + GROUND_Y) / 2, back, segLen / 2 + 0.02, (7.4 - GROUND_Y) / 2, 0.3, 110, 0.05, 'fundo da arquibancada');
      box(A, 0, 7.55, (back - e) / 2 - 0.2, segLen / 2 + 0.05, 0.15, (e - back) / 2 + 0.6, 55, 0.05, 'telhado');
      box(A, -segLen / 2 + 0.3, (7.4 + GROUND_Y) / 2, -(e - 0.1), 0.14, (7.4 - GROUND_Y) / 2, 0.14, 150, 0.04, 'coluna');
      box(A, 0, 1.4, -(e - 0.1), segLen / 2, 0.06, 0.06, 160, 0.03, 'grade');   // corrimão
      // franja de bandeirinhas na beira do telhado
      for (let j = 0; j < 8; j++) {
        const c = at(A, -segLen / 2 + 0.6 + j * 1.25, 7.05, -(e - 0.45));
        D.face(c, A.Z, 0.8, 0.8, j % 2 ? R.flagD : R.flagW, K.FLAG, sc * 0.3 + j, 0.2, A.Z, [1, 1, 0, 0]);
      }
    }

    // ---- Varais de bandeirinhas cruzando a pista ----
    for (const sv of [-55, -16, 30, 56]) {
      const B = frame(sv, 0);
      const pz = B.half + SIDEWALK + 0.5;
      for (const sd of [-1, 1]) cylV(B, 0, GROUND_Y, sd * pz, 0.13, 8.4 - GROUND_Y, 60, 6, 0.04, 0.1, 'poste do varal');
      const segs = 14;
      const yAt = (u) => 8.1 - 1.4 * (1 - (2 * u - 1) * (2 * u - 1));   // corda com barriga (mín 6,7 m)
      for (let i = 0; i < segs; i++) {
        const u0 = i / segs, u1 = (i + 1) / segs;
        const a = at(B, 0, yAt(u0), -pz + u0 * 2 * pz), b = at(B, 0, yAt(u1), -pz + u1 * 2 * pz);
        const mid = a.clone().add(b).multiplyScalar(0.5);
        D.quad(mid, b.clone().sub(a).multiplyScalar(0.5), UP.clone().multiplyScalar(0.04), R.rope);
      }
      const nf = 22;
      for (let i = 1; i < nf; i++) {
        const u = i / nf;
        const c = at(B, 0, yAt(u) - 0.42, -pz + u * 2 * pz);
        D.face(c, B.X, 0.65, 0.8, i % 2 ? R.flagD : R.flagW, K.FLAG, i * 0.7 + sv, 0.35, B.X, [1, 1, 0, 0]);
      }
    }
  }

  // =========================================================
  // 2) CURVA DO TEATRO (lado de fora)
  // =========================================================
  const sTheatre = path.controlS[3];
  {
    const k = path.sample(sTheatre, smp).curvature;
    const out = k >= 0 ? -1 : 1;                       // lado de fora
    const T0 = frame(sTheatre, out * (halfAt(sTheatre) + SIDEWALK + 5));
    // base local da fachada: X = frente da pista, Y = cima, Z = normal (aponta para a pista)
    const n = T0.Z.clone().multiplyScalar(-out);
    const X = new V3().crossVectors(UP, n).normalize();
    const T = { o: T0.o.setY(path.sample(sTheatre, smp).pos.y + 0.15), X, Y: UP.clone(), Z: n };
    const tb = (x, y, z, hx, hy, hz, g, t = 0.08, chk = true) => box(T, x, y, z, hx, hy, hz, g, t, 'teatro', chk);
    tb(0, (15 + GROUND_Y) / 2, -6, 17, (15 - GROUND_Y) / 2, 6, 70);
    tb(0, 18.5, -2.5, 5, 3.5, 2.5, 110);                // coroa art déco
    tb(0, 22.6, -2.5, 3.4, 0.6, 1.8, 140);
    tb(0, 23.8, -2.5, 2, 0.6, 1.2, 120);
    for (const x of [-16.4, -10.5, 10.5, 16.4]) tb(x, 7.5, 0.3, 0.6, 7.7, 0.3, 140, 0.05);
    tb(0, 15.2, 0.2, 17.2, 0.3, 0.4, 150, 0.05);         // cornija
    // marquise saliente (até 3,2 m para fora da fachada)
    tb(0, 6.0, 1.6, 11, 1.4, 1.6, 205);
    D.face(at(T, 0, 6.0, 3.22), n, 20, 2.5, R.marq);
    for (const sx of [-1, 1]) D.face(at(T, sx * 11.02, 6.0, 1.6), X.clone().multiplyScalar(sx), 3.2, 2.0, R.rope);
    // lâmpadas chase: bordas de cima e de baixo da marquise + moldura do nome
    let li = 0;
    for (const yy of [7.25, 4.75]) for (let i = 0; i < 32; i++) {
      const c = at(T, -10.6 + i * (21.2 / 31), yy, 3.24);
      D.face(c, n, 0.38, 0.38, R.bulb, K.CHASE, li);
      G.face(c.clone().addScaledVector(n, 0.05), n, 1.3, 1.3, null, K.CHASE, li);
      li++;
    }
    D.face(at(T, 0, 18.4, 0.02), n, 9, 4.5, R.tname);
    for (let i = 0; i < 24; i++) {
      const u = i / 24;
      // contorno do retângulo do nome (perímetro)
      const per = u * 27, w = 9.6, h = 5.1;
      let x, y;
      if (per < w) { x = -w / 2 + per; y = h / 2; }
      else if (per < w + h / 1) { x = w / 2; y = h / 2 - (per - w); }
      else if (per < 2 * w + h) { x = w / 2 - (per - w - h); y = -h / 2; }
      else { x = -w / 2; y = -h / 2 + (per - 2 * w - h); }
      const c = at(T, x, 18.4 + y, 0.06);
      D.face(c, n, 0.4, 0.4, R.bulb, K.CHASE, i);
      G.face(c.clone().addScaledVector(n, 0.05), n, 1.3, 1.3, null, K.CHASE, i);
    }
    // portas e cartazes no térreo
    D.face(at(T, 0, 2.3, 0.02), n, 14, 4.0, R.doors);
    for (const sx of [-1, 1]) {
      tb(sx * 13.5, 3.1, 0.12, 1.6, 2.3, 0.12, 30, 0.04);
      D.face(at(T, sx * 13.5, 3.1, 0.26), n, 2.7, 4.0, R.poster);
    }
    // janela de palco com cortina (ideia #7)
    D.face(at(T, 0, 11.0, 0.02), n, 16, 6, R.stage);
    for (const sx of [-1, 1]) {
      const dir = X.clone().multiplyScalar(sx * 6.6);   // quanto a borda interna anda ao abrir
      // pesos: borda interna (perto de x=0) anda 1; externa 0,1
      const w = sx > 0 ? [1, 0.1, 0.1, 1] : [0.1, 1, 1, 0.1];
      D.face(at(T, sx * 4, 11.0, 0.08), n, 8, 6, R.curtain, K.CURTAIN, 0, 0, dir, w, sx > 0);
    }
    tb(0, 14.4, 0.35, 8.8, 0.4, 0.35, 40, 0.04);
    for (const sx of [-1, 1]) tb(sx * 8.4, 11, 0.35, 0.4, 3.4, 0.35, 40, 0.04);
    tb(0, 7.75, 0.4, 8.8, 0.25, 0.4, 150, 0.04);
    for (let i = -2; i <= 2; i++) World.addLight(at(T, i * 5, 6, 3.4), 0.9, 'marquise');

    // ---- Fardos de feno empilhados no lado de fora ----
    const bales = [];
    for (let s = sTheatre - 38; s <= sTheatre + 38; s += 1.4) bales.push(s);
    bales.forEach((s, i) => {
      const hb = halfAt(s);
      const B = frame(s, out * (hb + SIDEWALK + 0.5));
      const rows = (i % 6 === 0) ? 1 : 2;
      for (let r = 0; r < rows; r++) {
        const x = r === 1 ? 0.7 : 0;
        const y = 0.15 + 0.38 + r * 0.76;
        box(B, x, y, 0, 0.66, 0.38, 0.45, 185 - (i * 37 % 30), 0.05, 'fardo de feno');
        for (const bx of [-0.3, 0.3]) box(B, x + bx, y, 0, 0.05, 0.39, 0.46, 70, 0, '', false);
      }
      if (i % 2 === 0) World.addObstacle(path.wrap(s), out * (hb + SIDEWALK + 0.6), 1.0, 'feno');
    });
  }

  // =========================================================
  // 3) TOPO DO MIRANTE + 4) DESCIDA (muro de pedra no lado de fora)
  // =========================================================
  const sMir = path.controlS[6], sEnd = path.controlS[8];
  const outM = path.sample(sMir, smp).curvature >= 0 ? -1 : 1;
  const terrace0 = sMir - 22, terrace1 = sMir + 22, terraceW = 4.2;
  let binoc = null;
  {
    const step = 2.2;
    for (let s = sMir - 60; s < sEnd - 10; s += step) {
      const sc = s + step / 2;
      const onTerrace = sc > terrace0 && sc < terrace1;
      const hb = halfAt(sc);
      const ext = onTerrace ? terraceW : 0;
      const dWall = outM * (hb + SIDEWALK + ext + 0.45);
      const F = frame(sc, dWall);
      const roadY = path.toWorld(sc, outM * (hb + SIDEWALK), 0.15).y;
      const top = roadY + (onTerrace ? 0.95 : 1.3);
      const yc = (top + GROUND_Y) / 2, hy = (top - GROUND_Y) / 2;
      // muro (do chão até a mureta)
      box(F, 0, yc - F.o.y, 0, step / 2 + 0.05, hy, 0.45, 95, 0.06, 'muro do mirante');
      box(F, 0, top + 0.1 - F.o.y, 0, step / 2 + 0.08, 0.1, 0.55, 140, 0.04, '', false);   // capa da mureta
      // pedras: face interna (para a pista) e faixas na face externa
      const nIn = F.Z.clone().multiplyScalar(-outM);
      const hIn = top - roadY;
      D.face(F.o.clone().setY(roadY + hIn / 2).addScaledVector(nIn, 0.47), nIn, step + 0.1, hIn, R.stone);
      for (let r = 0; r < 4; r++) {
        const yy = top - 0.75 - r * 1.5;
        if (yy - 0.75 < GROUND_Y) break;
        D.face(F.o.clone().setY(yy).addScaledVector(nIn, -0.47), nIn.clone().negate(), step + 0.1, 1.5, R.stone);
      }
      // piso do terraço
      if (onTerrace) {
        const Ft = frame(sc, outM * (hb + SIDEWALK + terraceW / 2));
        box(Ft, 0, (roadY + GROUND_Y) / 2 - Ft.o.y, 0, step / 2 + 0.05, (roadY - GROUND_Y) / 2, terraceW / 2, 80, 0.04, 'terraço');
      }
    }
    // ---- Banco e binóculo no terraço ----
    const Fb = frame(sMir - 6, outM * (halfAt(sMir - 6) + SIDEWALK + 2.3));
    const yb = path.toWorld(sMir - 6, outM * (halfAt(sMir - 6) + SIDEWALK), 0.15).y - Fb.o.y;
    const zo = -outM;   // +zo aponta para a pista
    box(Fb, 0, yb + 0.48, 0, 1.1, 0.06, 0.3, 125, 0.04, 'banco');
    box(Fb, 0, yb + 0.85, -zo * 0.32, 1.1, 0.25, 0.04, 125, 0.04, 'banco');
    for (const x of [-0.9, 0.9]) box(Fb, x, yb + 0.24, 0, 0.06, 0.24, 0.26, 40, 0.03, 'banco');
    const sB = sMir + 8;
    const Fq = frame(sB, outM * (halfAt(sB) + SIDEWALK + 2.6));
    const yq = path.toWorld(sB, outM * (halfAt(sB) + SIDEWALK), 0.15).y - Fq.o.y;
    cylV(Fq, 0, yq, 0, 0.32, 0.2, 60, 8, 0.04);
    cylV(Fq, 0, yq + 0.2, 0, 0.1, 1.05, 90, 8, 0.04, 0.1, 'binóculo');
    D.face(at(Fq, 0, yq + 0.75, zo * 0.12), Fq.Z.clone().multiplyScalar(zo), 0.6, 0.3, R.coin);
    // cabeça giratória (malha própria, gira para o carro)
    const H = new Solid();
    const o = new V3(), X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1);
    H.boxW(o.clone().setY(0.1), X, Y, Z, 0.28, 0.24, 0.3, 150, 0.04);
    for (const sx of [-0.15, 0.15]) {
      // tubos ao longo de +Z: X'=X, Y'=Z, Z'= X×Z = -Y
      H.cylW(new V3(sx, 0.15, 0.2), X, Z, Y.clone().negate(), 0.12, 0.45, 60, 8, 0.03, 0.15);
    }
    binoc = H.build(toonMaterial(255), flatMaterial(0, { side: THREE.BackSide }));
    binoc.material.vertexColors = true;
    binoc.position.copy(at(Fq, 0, yq + 1.4, 0));
    World.scene.add(binoc);

    // ---- Placas DEVAGAR com gotas escorrendo ----
    const span = sEnd - sMir;
    for (const f of [0.3, 0.55, 0.8]) {
      const s = sMir + span * f;
      const hb = halfAt(s);
      const Fp = frame(s, outM * (hb + SIDEWALK + 1.6));
      const roadY = path.toWorld(s, outM * (hb + SIDEWALK), 0.15).y;
      // contraforte no muro para apoiar o poste
      box(Fp, 0, (roadY + 1.3 + GROUND_Y) / 2 - Fp.o.y, 0, 0.7, (roadY + 1.3 - GROUND_Y) / 2, 1.1, 85, 0.06, 'contraforte');
      cylV(Fp, 0, roadY + 1.3 - Fp.o.y, 0, 0.09, 2.2, 50, 6, 0.03, 0.09, 'poste DEVAGAR');
      // placa virada para quem desce, girada para a pista
      const nS = Fp.X.clone().negate().addScaledVector(Fp.Z, -outM * 1.1).normalize();
      const c = new V3(Fp.o.x, roadY + 4.1, Fp.o.z);
      const right = new V3().crossVectors(UP, nS).normalize();
      // conferência: a borda da placa não pode passar da calçada
      for (const sg of [-1, 1]) if (clashAt(c.clone().addScaledVector(right, sg * 1.3), c.y - 0.7, c.y + 0.7) >= 0) warnings.push('placa DEVAGAR invade');
      S.boxW(c.clone().addScaledVector(nS, -0.06), right, UP, nS, 1.32, 0.68, 0.05, 30, 0.05);
      D.face(c.clone().addScaledVector(nS, 0.01), nS, 2.6, 1.3, R.slow);
      for (let j = 0; j < 5; j++) {
        const dc = c.clone().addScaledVector(right, -1.0 + j * 0.5 + (j % 2) * 0.1).addScaledVector(UP, 0.5).addScaledVector(nS, 0.03);
        D.face(dc, nS, 0.12, 0.24, R.drop, K.DRIP, j * 0.37 + f, 1.15);
      }
      World.addObstacle(path.wrap(s), outM * (hb + SIDEWALK + 0.6), 1.0, 'muro');
    }
  }

  // =========================================================
  // 5) GRAMPO DO FAROL: pilhas de pneus no lado de fora
  // =========================================================
  {
    const sG = path.controlS[16];
    const outG = path.sample(sG, smp).curvature >= 0 ? -1 : 1;
    let i = 0;
    for (let s = sG - 34; s <= sG + 34; s += 1.05, i++) {
      const hb = halfAt(s);
      for (let row = 0; row < 2; row++) {
        const F = frame(s + row * 0.5, outG * (hb + SIDEWALK + 0.55 + row * 0.95));
        const y0 = path.toWorld(s, outG * (hb + SIDEWALK), 0.15).y - F.o.y;
        const white = (i + row) % 2 === 0;
        const n = row ? 3 : 4;
        for (let t = 0; t < n; t++) cylV(F, 0, y0 + t * 0.29, 0, 0.47, 0.27, white || t === n - 1 ? 210 : 75, 10, 0.03, 0.47, t ? '' : 'pneus');
        cylV(F, 0, y0 + n * 0.29 - 0.01, 0, 0.22, 0.02, 10, 8, 0);   // furo escuro no topo
      }
      if (i % 2 === 0) World.addObstacle(path.wrap(s), outG * (hb + SIDEWALK + 0.6), 1.0, 'pneus');
    }
  }

  // =========================================================
  // MALHAS FINAIS
  // =========================================================
  const solidMat = toonMaterial(255);
  solidMat.vertexColors = true;
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide });
  World.scene.add(S.build(solidMat, outlineMat));

  // atlas com line boil (recortes com alphaTest por causa do contorno por profundidade)
  const maps = boilTextures(AW, AH, (c, p) => drawAtlas(c, p), { amp: 1.6, seed: 31 });
  const decalMat = animate(boilFlatMaterial(maps, 255, { alphaTest: 0.5, side: THREE.DoubleSide }), 'decal');
  World.scene.add(D.build(decalMat));

  const glowMat = animate(flatMaterial(200, { map: glowTexture(), transparent: true, additive: true, depthWrite: false, side: THREE.DoubleSide }), 'glow');
  const glow = G.build(glowMat);
  glow.renderOrder = 5;
  World.scene.add(glow);

  // ---- Ponteiros do relógio (InstancedMesh: 4 mostradores x 2) ----
  const handGeo = new THREE.PlaneGeometry(1, 1);
  handGeo.translate(0, 0.38, 0);
  const hands = new THREE.InstancedMesh(handGeo, flatMaterial(12, { side: THREE.DoubleSide }), 8);
  hands.frustumCulled = false;
  World.scene.add(hands);
  // ---- Estado animado ----
  const mBasis = new THREE.Matrix4(), mRot = new THREE.Matrix4(), mScale = new THREE.Matrix4(), mTmp = new THREE.Matrix4();
  const tmpP = new V3();
  let clockT = 0, curtain = 0, cheer = 0;
  const DEG = Math.PI / 180;

  function setHands(minAng, hourAng) {
    for (let f = 0; f < CLOCK.length; f++) {
      const { c, n, right } = CLOCK[f];
      mBasis.makeBasis(right, UP, n);
      for (let h = 0; h < 2; h++) {
        const ang = h ? hourAng : minAng;
        mRot.makeRotationZ(-ang);
        mScale.makeScale(h ? 0.34 : 0.22, h ? 1.7 : 2.6, 1);
        tmpP.copy(c).addScaledVector(n, h ? 0.06 : 0.09);
        mTmp.copy(mBasis).multiply(mRot).multiply(mScale).setPosition(tmpP);
        hands.setMatrixAt(f * 2 + h, mTmp);
      }
    }
    hands.instanceMatrix.needsUpdate = true;
  }

  World.addFrameUpdater((dt, W) => {
    U.uTime.value = W.time;
    const race = W.race;
    const st = race ? race.state : 'intro';
    const car = race && race.player;
    const ls = car ? car.lapS : 0;

    // relógio: 23:59 trêmulo antes da largada; meia-noite no "VAI!",
    // depois 1 minuto a cada 3 s, com saltos nervosos e careta na hora cheia
    let minutes, minAng;
    if (st === 'race' || st === 'finish' || st === 'end') {
      clockT += dt;
      const m = Math.floor(clockT / 3);
      minutes = 24 * 60 + m;
      const x = clockT - m * 3;                         // tempo desde o último salto
      minAng = ((minutes % 60) * 6 - 6 * Math.exp(-x * 12) * Math.cos(x * 30)) * DEG;
    } else {
      clockT = 0;
      minutes = 23 * 60 + 59;
      const nerv = Math.sin(W.time * 1.3) > 0.55 ? Math.sin(W.time * 31) * 2.5 : 0;
      minAng = (354 + nerv) * DEG;
    }
    const hourAng = ((minutes / 60) % 12) * 30 * DEG;
    U.uGrimace.value = (st === 'race' || st === 'finish') && minutes % 60 === 0 ? 1 : 0;
    setHands(minAng, hourAng);

    // plateia anima perto da largada e na contagem
    const dS = Math.min(Math.abs(ls), Math.abs(L - ls));
    const cheerT = st === 'countdown' || (st === 'race' && dS < 90) || st === 'finish' ? 1 : 0.1;
    cheer += (cheerT - cheer) * Math.min(1, dt * 3);
    U.uCheer.value = cheer;

    // cortina abre quando o carro se aproxima do teatro
    const dT = ((sTheatre - ls) % L + L) % L;
    const near = dT < 170 || dT > L - 60;
    curtain += ((near ? 1 : 0) - curtain) * Math.min(1, dt * 1.5);
    U.uCurtain.value = curtain;

    // binóculo acompanha o carro (com tremidinha)
    if (binoc && car && car.pos) {
      const dx = car.pos.x - binoc.position.x, dz = car.pos.z - binoc.position.z;
      binoc.rotation.set(Math.sin(W.time * 7) * 0.04, Math.atan2(dx, dz), 0, 'YXZ');
    }
  });

  setHands(354 * DEG, 0);

  World.landmarks = { warnings, uniforms: U };
  if (warnings.length) console.warn('[landmarks]', warnings);
}

