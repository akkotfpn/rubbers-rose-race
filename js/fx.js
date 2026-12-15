// =============================================================
// fx.js — Transições de cartela em Canvas 2D.
// O "filme antigo" (granulado, riscos, poeira, vinheta, cintilação
// e balanço do quadro) virou shader em js/core/post.js; aqui sobra
// só a "íris" (círculo que abre/fecha) usada nas transições.
// =============================================================
'use strict';

const FX = {
  // Íris: tudo preto, exceto um círculo de raio r
  iris(ctx, cx, cy, r) {
    const { W, H } = CONFIG;
    ctx.save();
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.rect(-20, -20, W + 40, H + 40);
    if (r > 0) ctx.arc(cx, cy, r, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    ctx.restore();
  },
};
