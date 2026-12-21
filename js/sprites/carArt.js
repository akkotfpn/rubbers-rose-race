// =============================================================
// carArt.js — Atlas dos pilotos (assets/pilotos/*.webp), recortados das
// folhas de modelo criadas pelo autor do jogo. Cada atlas tem 5 vistas em
// células de 576×512+16 px: atrás, 3/4 atrás, lado, 3/4 frente, frente
// (sempre com o nariz para a direita; as outras 3 são espelhadas).
// =============================================================
import * as THREE from 'three';

export const CELL_W = 576, CELL_H = 528;
export const ORIGIN_X = 288, ORIGIN_Y = 504;   // chão do carro dentro da célula
export const PX_PER_M = 125;                   // carro ≈ 2,7 m × 4,3 m
export const COLS = 3, ROWS = 2;

// Geometria por vista, em px da célula (y para baixo):
//  rear/front: [centro x, centro y, raio x, raio y] das rodas com a face visível
//  strips: pneus vistos de trás/frente [cx, cy, meia-largura, meia-altura]
//  tail: lanternas traseiras
export const VIEWS = [
  { strips: [[178, 484, 32, 28], [399, 484, 32, 28]], steers: false, tail: [[186, 388], [396, 388]] },
  { rear: [323, 455, 46, 67], front: [496, 425, 28, 58], tail: [[81, 400], [251, 405]] },
  { rear: [146, 442, 66, 66], front: [453, 442, 66, 66] },
  { rear: [75, 419, 40, 67], front: [283, 456, 47, 67] },
  { strips: [[143, 462, 38, 48], [437, 462, 38, 48]], steers: true },
];

// Ficha dos pilotos: nome e "personalidade" (lida pela IA)
export const DRIVERS = {
  gato:     { nome: 'Gato Detetive' },
  raposa:   { nome: 'Raposa Rubina',   ritmo: 1.0,  agressao: 0.7, linha: 0.0,  erro: 0.25 },
  buldogue: { nome: 'Bruto Buldogue',  ritmo: 0.98, agressao: 1.0, linha: 0.5,  erro: 0.15 },
  galinha:  { nome: 'Dona Cocó',       ritmo: 1.02, agressao: 0.3, linha: -0.4, erro: 0.35 },
  porco:    { nome: 'Toucinho',        ritmo: 0.95, agressao: 0.5, linha: 0.3,  erro: 0.2 },
};

const atlas = new Map();

export const CarArt = {
  async load() {
    await Promise.all(Object.keys(DRIVERS).map(async id => {
      const im = new Image();
      im.src = `assets/pilotos/${id}.webp`;
      await im.decode();
      const t = new THREE.Texture(im);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = true;
      atlas.set(id, { id, image: im, texture: t });
    }));
  },
  get(id) { return atlas.get(id) || atlas.get('gato'); },

  // Retrato (cabeça, vista de frente) num canvas 2D, dentro de um círculo
  portrait(ctx, id, x, y, r) {
    const a = atlas.get(id);
    if (!a) return;
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#9a9a9a'; ctx.fill(); ctx.clip();
    ctx.drawImage(a.image, CELL_W + 173, CELL_H + 2, 230, 230, x - r, y - r, r * 2, r * 2);
    ctx.restore();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  },
};
window.CarArt = CarArt;      // a tela de resultado (script clássico) usa os retratos
