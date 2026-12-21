// =============================================================
// main.js — Ponto de entrada (módulo ES).
// Monta o renderizador Three.js, carrega os módulos de cenário,
// e roda o laço: lógica em passo fixo de 60 Hz + desenho por quadro.
//
// Pipeline de cada quadro:
//   1) cena 3D → render target (cor + profundidade)
//   2) HUD/cartelas → canvas 2D "overlay" (código legado da Etapa 1)
//   3) Post: junta os dois e aplica o filme antigo (shader)
// =============================================================
import * as THREE from 'three';
import { World } from './world.js';
import { TrackPath } from '../world/trackPath.js';
import { Race } from '../game/race.js';
import { CameraRig } from './camera.js';
import { Post } from './post.js';
import { CarBillboard } from '../sprites/billboard.js';
import { CarArt } from '../sprites/carArt.js';

// Módulos de cenário/efeitos. Cada um exporta build(World).
// Um módulo com erro não derruba o jogo: o erro aparece com F3.
const MODULES = [
  '../world/trackMesh.js',
  '../world/city.js',
  '../world/landmarks.js',
  '../world/port.js',
  '../world/weather.js',
  '../sprites/particles.js',
  '../world/lighting.js',     // postes acesos de verdade + faróis (depois da cidade e do clima)
];

const { W, H } = CONFIG;
const canvas = document.getElementById('tela');

// ---- Ajuste da tela à janela (16:9 com tarjas) ----
function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = Math.floor(W * s) + 'px';
  canvas.style.height = Math.floor(H * s) + 'px';
}
addEventListener('resize', fit);
fit();
function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  else document.exitFullscreen();
}
canvas.addEventListener('dblclick', toggleFullscreen);

// ---- Renderizador e cena ----
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0a0a);
scene.fog = new THREE.Fog(0x0b0b0b, 70, 380);
const camera = new THREE.PerspectiveCamera(62, W / H, 0.3, 1600);

// Luz de "lua" + luz ambiente fraca (os materiais toon fazem o resto)
scene.add(new THREE.HemisphereLight(0xbfbfbf, 0x202020, 1.1));
const moon = new THREE.DirectionalLight(0xffffff, 1.6);
moon.position.set(-200, 300, 150);
scene.add(moon);

// Render target com profundidade (o pós-processamento usa para contornos)
const target = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
target.depthTexture = new THREE.DepthTexture(W, H);

// Camada 2D para HUD e cartelas
const overlay = document.createElement('canvas');
overlay.width = W; overlay.height = H;
const octx = overlay.getContext('2d');
const overlayTex = new THREE.CanvasTexture(overlay);
overlayTex.colorSpace = THREE.SRGBColorSpace;
overlayTex.minFilter = THREE.LinearFilter;
overlayTex.generateMipmaps = false;

Object.assign(World, { scene, camera, renderer });

// ---- Inicialização ----
Art.init();                 // mostrador do velocímetro
Screens.init(octx);
Input.init();
World.path = new TrackPath();
const race = new Race(World.path);
World.race = race;

for (const m of MODULES) {
  try {
    const mod = await import(m);
    if (mod.build) await mod.build(World);
  } catch (e) {
    console.error('[módulo]', m, e);
    World.errors.push(`${m}: ${e.message}`);
  }
}

const rig = new CameraRig(camera, World.path);
const post = new Post(renderer);
await Promise.all([CarArt.load(), Screens.load()]);
const sprites = [...race.allCars, race.ghost.car].map(c => new CarBillboard(c));
const playerSprite = sprites[0];
Menu.init(canvas);

// ---- Qualidade gráfica: resolução interna da cena 3D e antisserrilhado ----
function applyQuality() {
  const [k, samples] = { baixa: [0.5, 0], media: [0.75, 2], alta: [1, 4] }[Settings.get('qualidade')];
  target.dispose();
  target.samples = samples;
  target.setSize(Math.round(W * k), Math.round(H * k));
}
if (Settings.get('qualidade') !== 'alta') applyQuality();
Settings.onChange(k => { if (k === 'qualidade') applyQuality(); });

// PC lento: se a corrida ficar abaixo de 40 fps por 4 s, baixa um nível
// sozinho (só na sessão em que ninguém mexeu na opção).
let slowT = 0, autoQ = true;
Settings.onChange(k => { if (k === 'qualidade' && !applyingAuto) autoQ = false; });
let applyingAuto = false;
function autoQuality(dt) {
  if (!autoQ || race.state !== 'race' || race.paused || !document.hasFocus()) { slowT = 0; return; }
  slowT = fps < 40 ? slowT + dt : 0;
  if (slowT > 4 && Settings.get('qualidade') !== 'baixa') {
    slowT = 0; applyingAuto = true; Settings.cycle('qualidade', -1); applyingAuto = false;
    race.say('QUALIDADE: ' + Settings.label('qualidade').toUpperCase(), 54);
  }
}
World.rig = rig;
document.getElementById('carregando')?.remove();
let lastState = race.state;

// ---- Medidor de FPS (F3) ----
let fps = 60, fpsAcc = 0, fpsN = 0;

// ---- Laço principal ----
const STEP = 1 / 60;
let last = performance.now(), acc = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  while (acc >= STEP) {
    Input.update(STEP);
    if (Input.was('fullscreen')) toggleFullscreen();
    if (Input.was('fps')) Settings.set('fps', !Settings.get('fps'));
    race.update(STEP);
    if (race.state !== lastState) { if (race.state === 'countdown') rig.snap(); lastState = race.state; }
    HUD.update(race, STEP);
    Music.update(race.state, race.paused, race.totalLaps > 1 && race.lap >= race.totalLaps);
    if (!World.paused) {
      World.time += STEP;
      for (const u of World.updaters) u(STEP, World);
    }
    acc -= STEP;
  }
  fpsAcc += dt; fpsN++;
  autoQuality(dt);
  if (fpsAcc >= 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }

  draw(World.paused ? 0 : dt);
  requestAnimationFrame(frame);
}

function draw(dt) {
  World.setBoil(Math.floor(race.time * CONFIG.BOIL_FPS) % 3);
  rig.update(race.player, Math.max(dt, 1e-4), { race });
  for (const s of sprites) s.update(camera);
  for (const u of World.frameUpdaters) u(dt, World);

  renderer.setRenderTarget(target);
  renderer.render(scene, camera);

  race.drawOverlay(octx);
  if (Settings.get('fps')) drawDebug(octx);
  overlayTex.needsUpdate = true;
  post.render(target, overlayTex, { time: World.time, flash: World.flash, race });
}

function drawDebug(ctx) {
  const info = renderer.info.render;
  const lines = [
    `${fps.toFixed(0)} fps`,
    `${info.calls} draw calls · ${(info.triangles / 1000).toFixed(0)}k tri`,
    `s ${race.player.lapS.toFixed(0)} / ${World.path.L.toFixed(0)} m · d ${race.player.d.toFixed(1)}`,
    World.path.sectionAt(race.player.lapS),
    ...World.errors.map(e => 'ERRO ' + e),
  ];
  ctx.save();
  ctx.font = 'bold 22px monospace';
  ctx.textBaseline = 'top';
  lines.forEach((l, i) => {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(16, 16 + i * 28, ctx.measureText(l).width + 16, 28);
    ctx.fillStyle = l.startsWith('ERRO') ? '#ff8080' : '#fff';
    ctx.fillText(l, 24, 19 + i * 28);
  });
  ctx.restore();
}

requestAnimationFrame(frame);

// Ganchos de depuração/teste no console
window.RHR = { World, race, THREE, renderer, scene, camera, rig, post, playerSprite, sprites, step(n = 1, inp = null) {
  for (let i = 0; i < n; i++) { if (inp) Object.assign(Input.state, inp); race.update(STEP); if (World.paused) continue; World.time += STEP; for (const u of World.updaters) u(STEP, World); }
} };
