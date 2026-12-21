// =============================================================
// art.js — Arte 2D do HUD desenhada em código (vetores no Canvas), em 3
// quadros de "line boil". Os pilotos vêm de assets/pilotos (carArt.js);
// a cidade é desenhada em js/world.
// =============================================================
'use strict';

const Art = {
  img: {},        // img[chave][quadroBoil] → canvas
  init() { this.img.dial = boilFrames(340, 340, (c, p) => drawDial(c, p), 3, 1.4, 96); },
};

// Mostrador do velocímetro
function drawDial(c, p) {
  const cx = 170, cy = 170;
  p.circle(cx, cy, 160).paint('#111', 6);
  p.circle(cx, cy, 146).paint('#e9e9e9', 5);
  c.font = 'bold 26px Georgia, serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const maxKmh = 240;
  for (let v = 0; v <= maxKmh; v += 10) {
    const a = (135 + (v / maxKmh) * 270) * Math.PI / 180;
    const big = v % 40 === 0;
    const r1 = big ? 112 : 124, r2 = 138;
    p.line([[cx + Math.cos(a) * r1, cy + Math.sin(a) * r1], [cx + Math.cos(a) * r2, cy + Math.sin(a) * r2]])
      .paint(null, big ? 6 : 3, v > 180 ? '#777' : '#000');
    if (big) p.text(String(v), cx + Math.cos(a) * 88, cy + Math.sin(a) * 88, '#111');
  }
  c.font = 'italic bold 22px Georgia, serif';
  p.text('km/h', cx, cy + 62, '#111');
}

// Linha de prédios distantes (usada pelo horizonte da cidade)
function drawSkyline(c, p, w, h, o) {
  const rng = Util.rng(o.seed);
  let x = 0;
  while (x < w) {
    let bw = 70 + Math.floor(rng() * 130);
    if (x + bw > w) bw = w - x;
    const bh = o.minH + rng() * (o.maxH - o.minH);
    const top = h - bh;
    const style = rng();
    const fill = Util.gray(o.body + rng() * 10);
    // topo do prédio
    if (style < 0.2 && bw > 90) {
      // topo escalonado art déco com agulha
      p.rect(x + bw * 0.25, top - 50, bw * 0.5, 52).paint(fill, o.outline);
      p.rect(x + bw * 0.38, top - 90, bw * 0.24, 42).paint(fill, o.outline);
      p.line([[x + bw * 0.5, top - 90], [x + bw * 0.5, top - 150]]).paint(null, o.outline);
    } else if (style < 0.35 && bw > 80) {
      p.poly([[x + 6, top], [x + bw - 6, top], [x + bw / 2, top - 70]]).paint(fill, o.outline);
    } else if (o.towers && style < 0.5) {
      p.rect(x + bw * 0.55, top - 46, 36, 34).paint('#151515', o.outline);
      p.poly([[x + bw * 0.55 - 4, top - 46], [x + bw * 0.55 + 40, top - 46], [x + bw * 0.55 + 18, top - 66]]).paint('#151515', o.outline);
    }
    p.rect(x, top, bw, bh + 4).paint(fill, o.outline);
    // janelas acesas espalhadas
    c.fillStyle = Util.gray(o.win);
    for (let wy = top + 16; wy < h - 14; wy += 22) {
      for (let wx = x + 10; wx < x + bw - 14; wx += 18) {
        if (rng() < o.lit) c.fillRect(wx + p.j(0.3), wy + p.j(0.3), 8, 11);
      }
    }
    x += bw;
  }
}

// Lua e nuvens (céu da cidade)
function drawMoon(c, p) {
  glow(c, 180, 180, 175, 0.35);
  p.circle(180, 180, 105).paint('#ececec', 6);
  p.circle(130, 140, 16).paint('#cfcfcf', 3);   // crateras
  p.circle(232, 238, 12).paint('#cfcfcf', 3);
  p.circle(150, 250, 8).paint('#cfcfcf', 2);
  // olhos fechados e sorriso
  p.smooth([[132, 178], [150, 190], [168, 178]]).paint(null, 5);
  p.smooth([[198, 178], [216, 190], [234, 178]]).paint(null, 5);
  p.smooth([[150, 222], [184, 242], [218, 222]]).paint(null, 5);
  // "Zzz"
  c.font = 'bold 30px Georgia, serif'; c.textAlign = 'center';
  p.text('z', 300, 92, '#ddd');
  c.font = 'bold 22px Georgia, serif';
  p.text('z', 322, 60, '#ddd');
}
function drawCloud(c, p) {
  const blobs = [[120, 140, 80], [220, 110, 95], [340, 100, 105], [460, 125, 85], [540, 150, 60], [300, 160, 90]];
  for (const [x, y, r] of blobs) p.ellipse(x, y, r, r * 0.6).paint('#262626', 5);
  for (const [x, y, r] of blobs) p.ellipse(x, y + 4, r - 8, r * 0.6 - 8).paint('#262626', 0);
  p.smooth([[170, 96], [260, 64], [360, 56]]).paint(null, 4, '#555');
}

// Halo de luz suave
function glow(c, x, y, r, alpha) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.4, `rgba(255,255,255,${alpha * 0.35})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}
