// =============================================================
// cityArt.js — Texturas desenhadas à mão (Pen) da CIDADE.
//   • Atlas de fachadas (2048x2048): andares de janelas (tileáveis),
//     paredes laterais, térreos com lojas, toldo listrado, telhado, pedra.
//   • Atlas de letreiros (1024x1024): letreiros verticais e placas de rua.
// Cada atlas é desenhado 3 vezes (line boil) por boilTextures().
// Todos os nomes de lojas são inventados. Só tons de cinza.
// =============================================================

// ---- Layout do atlas de fachadas (pixels; origem no canto sup. esq.) ----
// Uma célula "andar" (U*) = 14 m x 14 m = 4 vãos x 4 andares de 3,5 m.
// Uma célula "térreo" (G*) = 14 m x 4,6 m.
export const FACADE_W = 2048, FACADE_H = 2048;
export const FACADE_CELLS = {
  U: [[0, 0, 512, 512], [512, 0, 512, 512], [1024, 0, 512, 512], [1536, 0, 512, 512],
      [0, 512, 512, 512], [512, 512, 512, 512]],
  SIDE: [[1024, 512, 512, 512], [1536, 512, 512, 512]],
  G: [[0, 1024, 512, 168], [512, 1024, 512, 168], [1024, 1024, 512, 168], [1536, 1024, 512, 168],
      [0, 1192, 512, 168], [512, 1192, 512, 168]],
  AWN: [1024, 1192, 512, 168],
  ROOF: [1536, 1192, 512, 168],
  STONE: [0, 1360, 512, 512],
};
// Térreos que ganham toldo 3D (café, bar, chapelaria)
export const GROUND_AWNING = [false, false, true, true, false, true];

// ---- Layout do atlas de letreiros ----
export const SIGN_W = 1024, SIGN_H = 1024;
export const SIGN_WORDS = ['HOTEL', 'JAZZ', 'CAFÉ', 'BAR', 'CINE'];
export const SIGN_CELLS = {
  V: SIGN_WORDS.map((_, i) => [i * 128, 0, 128, 760]),
  BLADE: [[650, 0, 370, 90], [650, 100, 370, 90]],   // AV. MEIA-NOITE, R. DO JAZZ
};

// Brilho radial (halo pintado na textura)
function glowAt(c, x, y, r, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,255,${a})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

// Silhueta de bicho numa janela acesa (gato, cachorro, coelho, pássaro, casal)
function silhouette(p, x, y, w, h, kind) {
  const cx = x + w / 2, by = y + h;
  const k = '#111';
  if (kind === 0) {           // gato: orelhas pontudas
    p.circle(cx, by - h * 0.42, w * 0.2).paint(k, 0);
    p.poly([[cx - w * 0.18, by - h * 0.5], [cx - w * 0.15, by - h * 0.7], [cx - w * 0.04, by - h * 0.58]]).paint(k, 0);
    p.poly([[cx + w * 0.18, by - h * 0.5], [cx + w * 0.15, by - h * 0.7], [cx + w * 0.04, by - h * 0.58]]).paint(k, 0);
    p.rect(cx - w * 0.3, by - h * 0.24, w * 0.6, h * 0.24).paint(k, 0);
  } else if (kind === 1) {    // cachorro: orelhas caídas
    p.ellipse(cx, by - h * 0.42, w * 0.2, h * 0.17).paint(k, 0);
    p.ellipse(cx - w * 0.2, by - h * 0.38, w * 0.07, h * 0.14).paint(k, 0);
    p.ellipse(cx + w * 0.2, by - h * 0.38, w * 0.07, h * 0.14).paint(k, 0);
    p.rect(cx - w * 0.32, by - h * 0.22, w * 0.64, h * 0.22).paint(k, 0);
  } else if (kind === 2) {    // coelho: orelhas compridas
    p.circle(cx, by - h * 0.36, w * 0.17).paint(k, 0);
    p.ellipse(cx - w * 0.08, by - h * 0.66, w * 0.05, h * 0.17, -0.2).paint(k, 0);
    p.ellipse(cx + w * 0.08, by - h * 0.66, w * 0.05, h * 0.17, 0.2).paint(k, 0);
    p.rect(cx - w * 0.26, by - h * 0.2, w * 0.52, h * 0.2).paint(k, 0);
  } else if (kind === 3) {    // pássaro com chapéu (jornalista?)
    p.circle(cx, by - h * 0.4, w * 0.18).paint(k, 0);
    p.poly([[cx + w * 0.15, by - h * 0.42], [cx + w * 0.36, by - h * 0.38], [cx + w * 0.15, by - h * 0.33]]).paint(k, 0);
    p.rect(cx - w * 0.22, by - h * 0.66, w * 0.4, h * 0.12).paint(k, 0);
    p.rect(cx - w * 0.14, by - h * 0.8, w * 0.26, h * 0.16).paint(k, 0);
    p.rect(cx - w * 0.28, by - h * 0.22, w * 0.56, h * 0.22).paint(k, 0);
  } else {                    // casal dançando (dois gatos)
    for (const s of [-1, 1]) {
      const hx = cx + s * w * 0.17;
      p.circle(hx, by - h * 0.5, w * 0.13).paint(k, 0);
      p.poly([[hx - w * 0.11, by - h * 0.56], [hx - w * 0.08, by - h * 0.72], [hx, by - h * 0.62]]).paint(k, 0);
      p.poly([[hx + w * 0.11, by - h * 0.56], [hx + w * 0.08, by - h * 0.72], [hx, by - h * 0.62]]).paint(k, 0);
      p.poly([[hx - w * 0.14, by], [hx + w * 0.14, by], [hx + w * 0.08, by - h * 0.38], [hx - w * 0.08, by - h * 0.38]]).paint(k, 0);
    }
  }
}

// ---- Célula de andares (tileável: nada cruza a borda, exceto frisos) ----
function drawUpper(c, p, x0, y0, v) {
  const rng = Util.rng(900 + v * 17);     // mesmo layout nos 3 quadros
  const body = [58, 44, 72, 50, 64, 40][v];
  c.fillStyle = Util.gray(body);
  c.fillRect(x0, y0, 512, 512);
  // textura de reboco/tijolo
  c.fillStyle = Util.gray(body - 10);
  for (let i = 0; i < 70; i++) c.fillRect(x0 + rng() * 500, y0 + rng() * 500, 10 + rng() * 14, 3);
  // pilastras art déco (variante 3)
  if (v === 3) {
    for (let col = 0; col < 4; col++) {
      const px = x0 + col * 128;
      c.fillStyle = Util.gray(body + 22);
      c.fillRect(px, y0, 14, 512);
      p.line([[px + 14, y0 + 2], [px + 14, y0 + 510]]).paint(null, 3, '#1a1a1a');
    }
  }
  for (let row = 0; row < 4; row++) {
    const fy = y0 + row * 128;
    // friso do andar (atravessa a célula toda → emenda com a vizinha)
    c.fillStyle = Util.gray(body + 26);
    c.fillRect(x0, fy + 116, 512, 8);
    c.fillStyle = '#121212';
    c.fillRect(x0, fy + 124, 512, 4);
    for (let col = 0; col < 4; col++) {
      const wx = x0 + col * 128 + 30, wy = fy + 18, ww = 68, wh = 86;
      const lit = rng() < 0.42;
      const glass = lit ? (rng() < 0.5 ? '#e2e2e2' : '#cfcfcf') : '#141414';
      if (lit) glowAt(c, wx + ww / 2, wy + wh / 2, 70, 0.12);
      if (v === 1) {
        // janela de arco
        p.poly([[wx, wy + wh], [wx + ww, wy + wh], [wx + ww, wy + 30], [wx + ww * 0.85, wy + 8],
          [wx + ww / 2, wy], [wx + ww * 0.15, wy + 8], [wx, wy + 30]], 14).paint(glass, 4);
      } else if (v === 4) {
        // janelas duplas estreitas com venezianas
        p.rect(wx + 4, wy, 26, wh).paint(glass, 4);
        p.rect(wx + 38, wy, 26, wh).paint(glass, 4);
        p.rect(wx - 12, wy, 12, wh).paint('#2a2a2a', 3);
        p.rect(wx + ww, wy, 12, wh).paint('#2a2a2a', 3);
      } else {
        p.rect(wx, wy, ww, wh).paint(glass, 4);
      }
      if (lit) {
        const r = rng();
        if (r < 0.34) silhouette(p, wx + 6, wy + 8, ww - 12, wh - 8, Math.floor(rng() * 5));
        else if (r < 0.6) {
          // cortinas meio fechadas
          p.poly([[wx + 3, wy + 3], [wx + 24, wy + 3], [wx + 12, wy + wh - 3], [wx + 3, wy + wh - 3]]).paint('#9a9a9a', 0);
          p.poly([[wx + ww - 3, wy + 3], [wx + ww - 24, wy + 3], [wx + ww - 12, wy + wh - 3], [wx + ww - 3, wy + wh - 3]]).paint('#9a9a9a', 0);
        } else if (r < 0.8) {
          // persiana americana
          c.fillStyle = '#8c8c8c';
          for (let k = 0; k < 7; k++) c.fillRect(wx + 3, wy + 8 + k * 11, ww - 6, 4);
        }
      } else if (rng() < 0.35) {
        p.line([[wx + 10, wy + wh - 14], [wx + 30, wy + 12]]).paint(null, 3, '#4a4a4a');   // reflexo no vidro
      }
      if (v !== 4) p.line([[wx + ww / 2, wy + 4], [wx + ww / 2, wy + wh - 2]]).paint(null, 3);   // caixilho
      p.line([[wx - 8, wy + wh + 6], [wx + ww + 8, wy + wh + 6]]).paint(null, 6, Util.gray(body + 50)); // peitoril
      // varandinha (variante 5)
      if (v === 5 && (col === 1 || col === 2)) {
        p.rect(wx - 10, wy + wh - 22, ww + 20, 26).paint(null, 4, '#0c0c0c');
        for (let k = 0; k <= 6; k++) p.line([[wx - 10 + k * 14.6, wy + wh - 22], [wx - 10 + k * 14.6, wy + wh + 4]]).paint(null, 3, '#0c0c0c');
      }
    }
    // escada de incêndio (variante 2): plataforma + degraus em zigue-zague
    if (v === 2) {
      const ex = x0 + 18;
      p.line([[ex, fy + 110], [ex + 236, fy + 110]]).paint(null, 7, '#050505');
      p.line([[ex, fy + 84], [ex + 236, fy + 84]]).paint(null, 3, '#050505');
      for (let k = 0; k <= 8; k++) p.line([[ex + k * 29.5, fy + 84], [ex + k * 29.5, fy + 110]]).paint(null, 2, '#050505');
      const a = row % 2 ? [ex + 30, fy + 110, ex + 200, fy - 18] : [ex + 200, fy + 110, ex + 30, fy - 18];
      p.line([[a[0], a[1]], [a[2], a[3]]]).paint(null, 5, '#050505');
      for (let k = 1; k < 8; k++) {
        const t = k / 8, sx = a[0] + (a[2] - a[0]) * t, sy = a[1] + (a[3] - a[1]) * t;
        p.line([[sx - 8, sy], [sx + 8, sy]]).paint(null, 3, '#050505');
      }
    }
  }
}

// ---- Parede lateral: tijolos e poucas janelinhas ----
function drawSide(c, p, x0, y0, v) {
  const rng = Util.rng(1300 + v * 7);
  const body = v ? 46 : 38;
  c.fillStyle = Util.gray(body);
  c.fillRect(x0, y0, 512, 512);
  c.fillStyle = Util.gray(body - 12);
  for (let y = 0; y < 512; y += 16) {
    c.fillRect(x0, y0 + y, 512, 2);
    for (let x = (y / 16) % 2 ? 0 : 20; x < 512; x += 40) c.fillRect(x0 + x, y0 + y, 2, 16);
  }
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 2; col++) {
      if (rng() < 0.35) continue;
      const wx = x0 + 80 + col * 256 + rng() * 60, wy = y0 + row * 128 + 30;
      const lit = rng() < 0.25;
      p.rect(wx, wy, 44, 60).paint(lit ? '#d0d0d0' : '#121212', 4);
      if (lit && rng() < 0.5) silhouette(p, wx + 4, wy + 6, 36, 54, Math.floor(rng() * 4));
    }
  }
  // cano de calha
  p.line([[x0 + 500, y0], [x0 + 500, y0 + 512]]).paint(null, 6, '#1c1c1c');
}

// ---- Térreos (lojas inventadas). 512x168 px = 14 m x 4,6 m ----
const GROUND_NAMES = ['HOTEL AURORA', 'CLUBE DO SWING', 'CAFÉ DA ESQUINA', 'BAR DO BIGODE', 'CINE LUAR', 'CHAPELARIA FELINA'];
function drawGround(c, p, x0, y0, v) {
  const rng = Util.rng(2100 + v * 13);
  const body = [70, 34, 60, 48, 56, 66][v];
  c.fillStyle = Util.gray(body);
  c.fillRect(x0, y0, 512, 168);
  // faixa do letreiro
  p.rect(x0 + 14, y0 + 6, 484, 30).paint('#0e0e0e', 4);
  glowAt(c, x0 + 256, y0 + 21, 150, 0.18);
  c.font = 'bold 22px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  p.text(GROUND_NAMES[v], x0 + 256, y0 + 22, '#f2f2f2');
  const base = y0 + 168;
  // porta
  const dx = v === 0 ? x0 + 226 : x0 + 400;
  p.rect(dx, base - 98, 60, 98).paint('#101010', 4);
  if (v === 0) {
    // porta giratória do hotel
    p.line([[dx + 30, base - 96], [dx + 30, base - 2]]).paint(null, 4, '#bbb');
    p.line([[dx + 6, base - 50], [dx + 54, base - 50]]).paint(null, 3, '#999');
  } else p.rect(dx + 10, base - 88, 40, 34).paint('#8f8f8f', 3);
  // vitrines acesas
  const wins = v === 0 ? [[x0 + 40, 160], [x0 + 312, 160]] : [[x0 + 30, 340]];
  for (const [wx, ww] of wins) {
    const wy = base - 116, wh = 92;
    glowAt(c, wx + ww / 2, wy + wh / 2, ww * 0.7, 0.18);
    p.rect(wx, wy, ww, wh).paint('#d6d6d6', 5);
    const cx = wx + ww / 2;
    if (v === 1) {
      // clube de jazz: escuro, vigias redondas e notas musicais
      p.rect(wx, wy, ww, wh).paint('#1a1a1a', 5);
      for (let k = 0; k < 3; k++) {
        const ox = wx + 60 + k * 110;
        p.circle(ox, wy + 46, 30).paint('#dcdcdc', 5);
        silhouette(p, ox - 22, wy + 22, 44, 50, k === 1 ? 4 : k);
      }
      c.font = 'bold 34px Georgia, serif';
      p.text('♪', wx + 20, wy + 20, '#eee'); p.text('♫', wx + ww - 20, wy + 24, '#eee');
    } else if (v === 2) {
      // café: xícaras, mesinhas e fregueses
      for (let k = 0; k < 3; k++) {
        const tx = wx + 60 + k * 110;
        p.line([[tx - 26, wy + 70], [tx + 26, wy + 70]]).paint(null, 5, '#111');
        p.line([[tx, wy + 70], [tx, wy + 92]]).paint(null, 4, '#111');
        p.rect(tx - 8, wy + 56, 16, 14).paint('#111', 0);
        if (rng() < 0.7) silhouette(p, tx + 12, wy + 26, 40, 52, Math.floor(rng() * 4));
      }
    } else if (v === 3) {
      // bar: prateleira de garrafas e bigode desenhado no vidro
      for (let k = 0; k < 14; k++) {
        const bx = wx + 18 + k * 22, bh = 22 + rng() * 14;
        p.rect(bx, wy + 40 - bh, 12, bh).paint('#1a1a1a', 0);
      }
      p.line([[wx + 10, wy + 42], [wx + ww - 10, wy + 42]]).paint(null, 4);
      p.smooth([[cx - 60, wy + 70], [cx - 30, wy + 58], [cx, wy + 68], [cx + 30, wy + 58], [cx + 60, wy + 70]]).paint(null, 8, '#111');
    } else if (v === 4) {
      // cinema: cartazes de filme com moldura de lâmpadas
      p.rect(wx, wy, ww, wh).paint('#1c1c1c', 5);
      for (let k = 0; k < 2; k++) {
        const px = wx + 30 + k * 170;
        p.rect(px, wy + 8, 110, 78).paint('#e0e0e0', 4);
        silhouette(p, px + 25, wy + 16, 60, 66, k ? 1 : 0);
        for (let b = 0; b < 6; b++) { p.circle(px + b * 22, wy + 6, 3).paint('#fff', 0); p.circle(px + b * 22, wy + 88, 3).paint('#fff', 0); }
      }
      c.font = 'bold 16px Georgia, serif';
      p.text('HOJE: O GATO DE CHAPÉU', cx, wy + 50, '#111');
    } else if (v === 5) {
      // chapelaria: chapéus em suportes
      for (let k = 0; k < 4; k++) {
        const hx = wx + 50 + k * 80;
        p.line([[hx, wy + 50], [hx, wy + 90]]).paint(null, 4, '#222');
        p.ellipse(hx, wy + 48, 28, 6).paint('#111', 0);
        p.rect(hx - 15, wy + 22, 30, 26).paint('#111', 0);
      }
    } else {
      // hotel: recepcionista e vaso
      silhouette(p, cx - 30, wy + 20, 60, 72, Math.floor(rng() * 4));
      p.line([[wx + 10, wy + 70], [wx + ww - 10, wy + 70]]).paint(null, 5, '#111');
    }
  }
  // soleira escura
  c.fillStyle = '#1a1a1a';
  c.fillRect(x0, base - 8, 512, 8);
}

// ---- Toldo listrado com borda ondulada (para quads 3D) ----
function drawAwning(c, p, x0, y0) {
  c.fillStyle = '#0a0a0a';
  c.fillRect(x0, y0, 512, 168);
  const n = 13, sw = 512 / n;
  for (let i = 0; i < n; i++) {
    c.fillStyle = i % 2 ? '#e6e6e6' : '#1c1c1c';
    c.fillRect(x0 + i * sw, y0, sw + 1, 118);
  }
  for (let i = 0; i < n; i++) p.ellipse(x0 + i * sw + sw / 2, y0 + 118, sw / 2, 18).paint(i % 2 ? '#e6e6e6' : '#1c1c1c', 3);
  p.line([[x0, y0 + 2], [x0 + 512, y0 + 2]]).paint(null, 5);
}

function drawRoof(c, p, x0, y0) {
  const rng = Util.rng(77);
  c.fillStyle = '#2e2e2e';
  c.fillRect(x0, y0, 512, 168);
  for (let i = 0; i < 20; i++) p.ellipse(x0 + 30 + rng() * 450, y0 + 20 + rng() * 128, 10 + rng() * 26, 6 + rng() * 10).paint('#242424', 0);
}

function drawStone(c, p, x0, y0) {
  c.fillStyle = '#5a5a5a';
  c.fillRect(x0, y0, 512, 512);
  const rng = Util.rng(55);
  for (let r = 0; r < 8; r++) {
    const off = r % 2 ? 0 : 64;
    for (let k = -1; k < 4; k++) {
      const bx = x0 + off + k * 128, by = y0 + r * 64;
      const g = 74 + rng() * 26;
      c.fillStyle = Util.gray(g);
      c.fillRect(Math.max(x0, bx + 4), by + 4, Math.min(120, x0 + 512 - bx - 4), 56);
    }
    c.fillStyle = '#222';
    c.fillRect(x0, y0 + r * 64, 512, 4);
  }
}

/** Desenha o atlas inteiro de fachadas (2048x2048) */
export function drawFacadeAtlas(c, p) {
  c.fillStyle = '#333';
  c.fillRect(0, 0, FACADE_W, FACADE_H);
  FACADE_CELLS.U.forEach(([x, y], v) => drawUpper(c, p, x, y, v));
  FACADE_CELLS.SIDE.forEach(([x, y], v) => drawSide(c, p, x, y, v));
  FACADE_CELLS.G.forEach(([x, y], v) => drawGround(c, p, x, y, v));
  drawAwning(c, p, FACADE_CELLS.AWN[0], FACADE_CELLS.AWN[1]);
  drawRoof(c, p, FACADE_CELLS.ROOF[0], FACADE_CELLS.ROOF[1]);
  drawStone(c, p, FACADE_CELLS.STONE[0], FACADE_CELLS.STONE[1]);
}

/** Atlas de letreiros: verticais com lâmpadas + placas da rua */
export function drawSignAtlas(c, p) {
  c.clearRect(0, 0, SIGN_W, SIGN_H);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  SIGN_CELLS.V.forEach(([x, y, w, h], i) => {
    const word = SIGN_WORDS[i];
    c.fillStyle = '#0c0c0c';
    c.fillRect(x, y, w, h);
    p.rrect(x + 6, y + 6, w - 12, h - 12, 14).paint('#141414', 6, '#000');
    p.rrect(x + 16, y + 16, w - 32, h - 32, 10).paint(null, 4, '#d8d8d8');
    // lâmpadas na moldura
    for (let k = 0; k < 18; k++) {
      const by = y + 24 + k * ((h - 48) / 17);
      p.circle(x + 11, by, 4).paint('#fff', 0);
      p.circle(x + w - 11, by, 4).paint('#fff', 0);
    }
    const n = word.length, step = (h - 90) / n;
    c.font = `bold ${Math.min(96, step * 0.9)}px Georgia, serif`;
    for (let k = 0; k < n; k++) {
      const ly = y + 45 + step * (k + 0.5);
      glowAt(c, x + w / 2, ly, 58, 0.35);
      p.text(word[k], x + w / 2, ly + 4, '#ffffff', '#000', 6);
    }
  });
  const blades = ['AV. MEIA-NOITE', 'R. DO JAZZ'];
  SIGN_CELLS.BLADE.forEach(([x, y, w, h], i) => {
    p.rrect(x + 4, y + 4, w - 8, h - 8, 10).paint('#e4e4e4', 6);
    c.font = `bold ${i ? 46 : 40}px Georgia, serif`;
    p.text(blades[i], x + w / 2, y + h / 2 + 2, '#111');
  });
}
