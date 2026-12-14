// =============================================================
// config.js — Valores ajustáveis do jogo (um lugar só para "tunar")
// =============================================================
'use strict';

const CONFIG = {
  TITULO: 'RUBBER HOSE RACE',
  ESTUDIO: "AKKO'S CORPORATION",
  PISTA: 'Avenida da Meia-Noite',

  // Resolução interna fixa (a tela é escalada para a janela)
  W: 1920,
  H: 1080,

  // Número de voltas. Nesta primeira versão: 1 volta (depois: 3).
  VOLTAS: 1,

  // --- Câmera / pista pseudo-3D (modelo clássico estilo OutRun) ---
  ROAD_WIDTH: 2000,      // meia-largura da pista em unidades do mundo
  SEGMENT_LENGTH: 200,   // comprimento de cada segmento
  RUMBLE_LENGTH: 3,      // segmentos por faixa de meio-fio
  LANES: 3,
  FOV: 100,              // campo de visão (graus)
  CAMERA_HEIGHT: 1000,
  DRAW_DISTANCE: 300,    // quantos segmentos desenhar
  FOG_DENSITY: 5,

  // --- Carro ---
  CAR_SCALE: 0.85,       // escala do sprite do carro na tela
  CAR_WIDTH: 0.2,        // largura do carro em "larguras de pista" (colisão)
  VEL_MAX_KMH: 180,      // velocidade máxima exibida no velocímetro (sem turbo)

  // --- Clima ---
  GOTAS_CHUVA: 260,
  RELAMPAGO_MIN: 14,     // segundos entre relâmpagos (mín/máx)
  RELAMPAGO_MAX: 30,

  // Ritmo do "line boil" (desenhos por segundo, como animação em "twos")
  BOIL_FPS: 12,
};
