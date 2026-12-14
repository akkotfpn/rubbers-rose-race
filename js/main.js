// =============================================================
// main.js — Inicialização, ajuste da tela à janela, tela cheia e
// laço principal (lógica em passo fixo de 60 Hz + desenho por quadro).
// =============================================================
'use strict';

(function () {
  const canvas = document.getElementById('tela');
  const ctx = canvas.getContext('2d', { alpha: false });

  // Escala o canvas 1920x1080 para caber na janela mantendo 16:9
  function fit() {
    const s = Math.min(innerWidth / CONFIG.W, innerHeight / CONFIG.H);
    canvas.style.width = Math.floor(CONFIG.W * s) + 'px';
    canvas.style.height = Math.floor(CONFIG.H * s) + 'px';
  }
  addEventListener('resize', fit);
  fit();

  function toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen();
  }
  canvas.addEventListener('dblclick', toggleFullscreen);

  // ---- Prepara tudo ----
  Art.init();
  FX.init();
  Renderer.init(ctx);
  Screens.init(ctx);
  Input.init();
  Game.init();

  // ---- Laço principal ----
  const STEP = 1 / 60;
  let last = performance.now();
  let acc = 0;

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= STEP) {
      Input.update(STEP);
      if (Input.was('fullscreen')) toggleFullscreen();
      Game.update(STEP);
      HUD.update(Game, STEP);
      acc -= STEP;
    }
    FX.update(dt);
    draw(dt);
    requestAnimationFrame(frame);
  }

  function draw(dt) {
    const g = Game;
    const boil = Math.floor(g.time * CONFIG.BOIL_FPS) % Art.BOIL;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, CONFIG.W, CONFIG.H);
    ctx.save();
    ctx.translate(FX.weave.x, FX.weave.y);   // o quadro "balança" no projetor

    switch (g.state) {
      case 'intro': Screens.intro(ctx, g.stateT, boil); break;
      case 'title': Screens.title(ctx, g.stateT, boil); break;
      case 'end': Screens.end(ctx, g.stateT, boil, g); break;
      default: {
        Renderer.drawScene(g, g.paused ? 0 : dt);
        HUD.draw(ctx, g, boil);
        if (g.state === 'countdown') HUD.leader(ctx, g.stateT, boil);
        if (g.state === 'finish' && g.stateT > 0.5) {
          // íris fechando no carro, como no fim dos desenhos
          const k = Util.clamp((g.stateT - 0.5) / 1.7, 0, 1);
          const a = Renderer.carAnchor(g);
          FX.iris(ctx, a.x, a.y - 220, Util.easeIn(1300, 0, k));
        }
        if (g.paused) Screens.pause(ctx, boil);
      }
    }
    ctx.restore();
    FX.post(ctx);
  }

  requestAnimationFrame(frame);

  // Ganchos de depuração no console (úteis durante o desenvolvimento)
  window.RHR = { Game, Track, Art, CONFIG };
})();
