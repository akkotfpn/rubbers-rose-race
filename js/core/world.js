// =============================================================
// world.js — Registro central compartilhado entre os módulos.
// Cada módulo de cenário recebe `World` em build(World) e se
// pendura aqui: atualizadores por quadro, luzes, obstáculos etc.
// Assim os módulos não precisam importar uns aos outros.
// =============================================================
import * as THREE from 'three';

export const World = {
  THREE,
  scene: null,      // THREE.Scene
  camera: null,     // THREE.PerspectiveCamera
  renderer: null,   // THREE.WebGLRenderer
  path: null,       // TrackPath (js/world/trackPath.js)
  race: null,       // Race (js/game/race.js) — estado da corrida
  player: null,     // Car do jogador (js/game/car.js)
  cars: [],         // todos os carros (jogador + rivais no futuro)

  time: 0,          // relógio global (s), avança só quando não pausado
  boil: 0,          // quadro atual do line boil (0..2), 12 por segundo
  paused: false,
  flash: 0,         // clarão do relâmpago (0..1), lido pelo pós-processamento
  errors: [],       // erros de carregamento de módulos (mostrados com F3)

  // ---- Registros ----
  updaters: [],     // fn(dt, World) chamadas a cada passo de lógica (60 Hz)
  frameUpdaters: [],// fn(dt, World) chamadas a cada quadro desenhado (antes do render)
  lights: [],       // { pos: Vector3, strength: 0..1, kind } — postes, letreiros (para reflexos)
  obstacles: [],    // { s, d, r, kind } — colisão com o carro (coordenadas de pista)
  zones: [],        // { s0, s1, kind } — trechos especiais ('tunnel' = sob o viaduto etc.)
  boilMaterials: [],// materiais com userData.boilMaps = [tex0, tex1, tex2]

  // Efeitos de partículas: o módulo de sprites substitui estas funções.
  // Todas recebem posição no mundo (Vector3) e opções.
  fx: {
    puff(pos, opts) {},     // fumaça de escapamento / derrapagem
    stars(pos, opts) {},    // estrelinhas de batida
    splash(pos, opts) {},   // respingo de poça
    text(str, opts) {},     // letreiro de cartoon no HUD ("BONK!") — a corrida cuida disso
  },

  addUpdater(fn) { this.updaters.push(fn); },
  addFrameUpdater(fn) { this.frameUpdaters.push(fn); },
  addLight(pos, strength = 1, kind = 'lamp') { this.lights.push({ pos, strength, kind }); },
  addObstacle(s, d, r, kind = 'obj') { this.obstacles.push({ s, d, r, kind }); },
  addZone(s0, s1, kind) { this.zones.push({ s0, s1, kind }); },

  // Está dentro de uma zona do tipo `kind` em s?
  inZone(s, kind) {
    for (const z of this.zones) {
      if (z.kind !== kind) continue;
      if (z.s0 <= z.s1 ? (s >= z.s0 && s <= z.s1) : (s >= z.s0 || s <= z.s1)) return true;
    }
    return false;
  },

  // Troca o quadro de boil de todos os materiais registrados
  setBoil(b) {
    if (b === this.boil) return;
    this.boil = b;
    for (const m of this.boilMaterials) {
      const maps = m.userData.boilMaps;
      if (maps) m.map = maps[b % maps.length];
    }
  },
};
