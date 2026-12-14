// =============================================================
// art.js — Toda a arte do jogo, desenhada em código (vetores no Canvas).
// Cada arte é pré-desenhada em 3 quadros de "line boil" na inicialização,
// e o renderizador só alterna entre eles (rápido e com cara de desenho
// animado feito à mão). Nada aqui depende de imagens externas.
// =============================================================
'use strict';

const Art = {
  img: {},        // img[chave][variante][quadroBoil] → canvas
  BOIL: 3,        // quantos quadros de tremor por arte

  // Tipos de objetos de beira de pista.
  // worldW = largura no mundo; hitW = largura de colisão (0 = sem colisão)
  TYPES: {
    LAMP:      { key: 'lamp',      worldW: 1500, hitW: 150, anchor: 0.5, light: true },
    HYDRANT:   { key: 'hydrant',   worldW: 330,  hitW: 260, anchor: 0.5 },
    TRASH:     { key: 'trash',     worldW: 420,  hitW: 340, anchor: 0.5 },
    SIGN:      { key: 'sign',      worldW: 650,  hitW: 120, anchor: 0.5 },
    BILLBOARD: { key: 'billboard', worldW: 3800, hitW: 0,   anchor: 0.5 },
    BANNER:    { key: 'banner',    worldW: 5300, hitW: 0,   anchor: 0.5 },
    BUILDING:  { key: 'building',  worldW: 3600, hitW: 0,   anchor: 0.5, variants: 4 },
  },

  init() {
    const B = this.BOIL;
    this.img.car = [boilFrames(460, 460, (c, p) => drawCatCar(c, p), B, 1.6, 11)];
    this.img.lamp = [boilFrames(440, 1000, (c, p) => drawLamp(c, p), B, 1.8, 21)];
    this.img.hydrant = [boilFrames(140, 180, (c, p) => drawHydrant(c, p), B, 1.4, 31)];
    this.img.trash = [boilFrames(170, 210, (c, p) => drawTrash(c, p), B, 1.4, 41)];
    this.img.sign = [boilFrames(260, 900, (c, p) => drawStreetSign(c, p), B, 1.6, 51)];
    this.img.billboard = [boilFrames(900, 700, (c, p) => drawBillboard(c, p), B, 2, 61)];
    this.img.banner = [boilFrames(1400, 800, (c, p) => drawBanner(c, p), B, 2.2, 71)];
    this.img.building = [];
    for (let v = 0; v < 4; v++) {
      this.img.building.push(boilFrames(600, 1100, (c, p) => drawBuilding(c, p, v), B, 2, 81 + v));
    }
    // Cenário de fundo (camadas de paralaxe)
    this.img.moon = boilFrames(360, 360, (c, p) => drawMoon(c, p), B, 1.5, 91);
    this.img.cloud = boilFrames(620, 220, (c, p) => drawCloud(c, p), B, 2, 92);
    this.img.skyFar = boilFrames(2048, 520, (c, p) => drawSkyline(c, p, 2048, 520,
      { seed: 5, minH: 120, maxH: 380, body: 44, win: 120, lit: 0.12, outline: 3 }), B, 1.5, 93);
    this.img.skyNear = boilFrames(2048, 520, (c, p) => drawSkyline(c, p, 2048, 520,
      { seed: 9, minH: 60, maxH: 260, body: 22, win: 200, lit: 0.2, outline: 4, towers: true }), B, 1.8, 94);
    // Retrato do gato detetive (tela de título)
    this.img.catPortrait = boilFrames(520, 620, (c, p) => drawCatPortrait(c, p), B, 2, 95);
    // Mostrador do velocímetro
    this.img.dial = boilFrames(340, 340, (c, p) => drawDial(c, p), B, 1.4, 96);
    // Reflexo de poste na pista molhada (mancha vertical suave)
    this.img.reflection = makeReflection();
  },
};

// -------------------------------------------------------------
// Pequenos ajudantes de desenho
// -------------------------------------------------------------

// Brilho radial (halo de luz)
function glow(c, x, y, r, alpha) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.4, `rgba(255,255,255,${alpha * 0.35})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}

// Luva branca clássica de desenho (vista de costas, segurando o volante)
function drawGlove(p, x, y, s) {
  p.ellipse(x + s * 17, y + 3, 10, 15).paint('#f2f2f2', 4);   // punho dobrado
  p.ellipse(x, y, 21, 18).paint('#f2f2f2', 4);                 // mão
  for (let k = -1; k <= 1; k++) p.ellipse(x - s * 3 + k * 11, y - 16, 6.5, 8).paint('#f2f2f2', 3); // dedos
  for (let k = -1; k <= 1; k++) p.line([[x + k * 7, y - 5], [x + k * 7, y + 7]]).paint(null, 2.5); // costuras
}

// -------------------------------------------------------------
// CARRO DO JOGADOR: calhambeque do "Gato Detetive" visto de trás.
// Origem em (230, 450) = centro do chão; y negativo é para cima.
// -------------------------------------------------------------
function drawCatCar(c, p) {
  c.save();
  c.translate(230, 450);

  // --- Volante (fica atrás do piloto) ---
  p.ellipse(0, -300, 92, 20).paint(null, 9, '#000');

  // --- Braços de mangueira (grossura uniforme, sem cotovelo!) ---
  for (const s of [-1, 1]) {
    p.smooth([[s * 50, -272], [s * 122, -262], [s * 136, -292], [s * 98, -303]]).paint(null, 17, '#000');
  }
  // --- Luvas brancas ---
  for (const s of [-1, 1]) drawGlove(p, s * 92, -303, s);

  // --- Sobretudo (trench coat) ---
  p.poly([[-80, -200], [80, -200], [62, -284], [-62, -284]]).paint('#8a8a8a', 6);
  for (const s of [-1, 1]) {   // gola levantada
    p.poly([[s * 64, -284], [s * 22, -266], [s * 36, -306]]).paint('#a8a8a8', 5);
  }

  // --- Cabeça ---
  p.ellipse(0, -322, 54, 50).paint('#111', 6);

  // --- Chapéu fedora ---
  p.ellipse(0, -357, 88, 17).paint('#5d5d5d', 6);       // aba
  p.smooth([[-52, -358], [-50, -398], [-20, -414], [0, -404], [20, -414], [50, -398], [52, -358]], true).paint('#5d5d5d', 6);
  p.poly([[-52, -362], [52, -362], [51, -377], [-51, -377]]).paint('#111', 4); // fita

  // --- Orelhas atravessando furos no chapéu ---
  for (const s of [-1, 1]) {
    p.poly([[s * 30, -392], [s * 66, -432], [s * 52, -378]]).paint('#111', 5);
  }

  // --- Pneus (vistos de trás) ---
  for (const s of [-1, 1]) {
    p.rrect(s * 152 - 42, -128, 84, 128, 30).paint('#141414', 6);
    for (let k = 0; k < 5; k++) {
      p.line([[s * 152 - 28, -112 + k * 22], [s * 152 + 28, -106 + k * 22]]).paint(null, 3, '#4a4a4a');
    }
  }

  // --- Para-lamas ---
  for (const s of [-1, 1]) {
    p.smooth([[s * 100, -95], [s * 110, -150], [s * 160, -170], [s * 206, -140], [s * 212, -100], [s * 150, -110]], true)
      .paint('#1d1d1d', 6);
  }

  // --- Carroceria arredondada de calhambeque ---
  p.smooth([[-150, -70], [-162, -160], [-125, -224], [0, -238], [125, -224], [162, -160], [150, -70], [0, -62]], true)
    .paint('#262626', 7);
  // brilhos (verniz)
  p.smooth([[-118, -202], [-60, -224], [12, -228]]).paint(null, 7, '#d0d0d0');
  p.smooth([[-140, -118], [-147, -168]]).paint(null, 5, '#9a9a9a');

  // --- Lanternas traseiras acesas ---
  for (const s of [-1, 1]) {
    glow(c, s * 128, -176, 46, 0.5);
    p.circle(s * 128, -176, 15).paint('#f6f6f6', 4);
  }

  // --- Estepe ---
  p.circle(0, -150, 60).paint('#141414', 6);
  p.circle(0, -150, 36).paint('#6a6a6a', 4);
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2;
    p.line([[0, -150], [Math.cos(a) * 32, -150 + Math.sin(a) * 32]]).paint(null, 3);
  }
  p.circle(0, -150, 12).paint('#e6e6e6', 3);

  // --- Escapamento ---
  p.rrect(-130, -52, 36, 16, 6).paint('#777', 4);

  // --- Para-choque ---
  p.rrect(-192, -68, 384, 22, 10).paint('#a8a8a8', 5);

  // --- Placa ---
  p.rrect(-48, -100, 96, 32, 5).paint('#efefef', 4);
  c.font = 'bold 22px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  p.text('AKKO', 0, -83, '#111');

  // --- Rabo do gato (sai por cima do banco e enrola) ---
  p.smooth([[40, -230], [80, -252], [114, -300], [106, -346], [78, -354], [70, -332]]).paint(null, 15, '#111');

  c.restore();
}

// -------------------------------------------------------------
// POSTE DE LUZ art déco com dois globos. Origem: (220, 990)
// -------------------------------------------------------------
function drawLamp(c, p) {
  c.save();
  c.translate(220, 990);
  // halos de luz (atrás da estrutura)
  for (const s of [-1, 1]) glow(c, s * 112, -858, 140, 0.55);

  p.poly([[-42, 0], [42, 0], [30, -64], [-30, -64]]).paint('#2a2a2a', 6);       // base
  p.poly([[-14, -64], [14, -64], [10, -820], [-10, -820]]).paint('#222', 5);     // haste
  p.rrect(-22, -250, 44, 18, 6).paint('#383838', 4);                             // anéis
  p.rrect(-18, -620, 36, 14, 5).paint('#383838', 4);
  p.poly([[-8, -820], [8, -820], [0, -880]]).paint('#222', 4);                   // ponta

  for (const s of [-1, 1]) {
    // braço curvo
    p.smooth([[0, -790], [s * 40, -860], [s * 90, -912], [s * 122, -906]]).paint(null, 9, '#222');
    // voluta decorativa
    p.smooth([[s * 18, -806], [s * 50, -826], [s * 56, -804], [s * 40, -798]]).paint(null, 5, '#222');
    // chapéu da lâmpada
    p.poly([[s * 112 - 28, -884], [s * 112 + 28, -884], [s * 112, -910]]).paint('#222', 4);
    // globo
    p.ellipse(s * 112, -858, 22, 26).paint('#fafafa', 4);
  }
  c.restore();
}

// Reflexo de luz em asfalto molhado (vertical, suave)
function makeReflection() {
  const cv = Util.makeCanvas(64, 256);
  const c = cv.getContext('2d');
  c.save();
  c.scale(1, 4);
  const g = c.createRadialGradient(32, 0, 0, 32, 0, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  c.restore();
  return cv;
}

// -------------------------------------------------------------
// HIDRANTE. Origem: (70, 175)
// -------------------------------------------------------------
function drawHydrant(c, p) {
  c.save();
  c.translate(70, 175);
  p.rrect(-36, -20, 72, 20, 5).paint('#8a8a8a', 4);
  p.rrect(-26, -122, 52, 106, 12).paint('#c4c4c4', 5);
  p.rrect(-46, -92, 20, 24, 5).paint('#a0a0a0', 4);
  p.rrect(26, -92, 20, 24, 5).paint('#a0a0a0', 4);
  p.smooth([[-28, -120], [-22, -150], [0, -162], [22, -150], [28, -120]], true).paint('#c4c4c4', 5);
  p.rrect(-7, -174, 14, 16, 3).paint('#8a8a8a', 3);
  p.line([[-14, -110], [-14, -40]]).paint(null, 4, '#f0f0f0');
  c.restore();
}

// -------------------------------------------------------------
// LATA DE LIXO amassada com espinha de peixe (é cidade de gato!)
// Origem: (85, 205)
// -------------------------------------------------------------
function drawTrash(c, p) {
  c.save();
  c.translate(85, 205);
  // espinha de peixe saindo da lata
  p.line([[10, -150], [40, -196]]).paint(null, 4);
  for (let k = 0; k < 4; k++) {
    const t = k / 4;
    const x = 10 + 30 * t, y = -150 - 46 * t;
    p.line([[x - 10, y - 2], [x + 8, y + 6]]).paint(null, 3);
  }
  p.circle(44, -200, 9).paint('#ddd', 3);
  // corpo
  p.poly([[-58, -4], [58, -4], [64, -150], [-64, -150]]).paint('#8d8d8d', 5);
  for (let k = -2; k <= 2; k++) p.line([[k * 24, -14], [k * 26, -140]]).paint(null, 3, '#444');
  // tampa torta
  p.ellipse(4, -160, 74, 16, -0.08).paint('#a8a8a8', 5);
  p.rrect(-10, -184, 24, 14, 5).paint('#a8a8a8', 4);
  c.restore();
}

// -------------------------------------------------------------
// PLACA DE RUA com os nomes das ruas. Origem: (130, 890)
// -------------------------------------------------------------
function drawStreetSign(c, p) {
  c.save();
  c.translate(130, 890);
  p.poly([[-8, 0], [8, 0], [6, -760], [-6, -760]]).paint('#2a2a2a', 4);
  p.circle(0, -770, 10).paint('#2a2a2a', 3);
  c.font = 'bold 30px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  p.rrect(-120, -740, 240, 56, 8).paint('#e8e8e8', 5);
  p.text('AV. MEIA-NOITE', 0, -711, '#111');
  p.rrect(-100, -672, 200, 50, 8).paint('#e8e8e8', 5);
  c.font = 'bold 26px Georgia, serif';
  p.text('R. DO JAZZ', 0, -646, '#111');
  c.restore();
}

// -------------------------------------------------------------
// OUTDOOR de propaganda fictícia com lâmpadas na moldura.
// Origem: (450, 690)
// -------------------------------------------------------------
function drawBillboard(c, p) {
  c.save();
  c.translate(450, 690);
  // pernas
  for (const x of [-300, 300]) p.poly([[x - 14, 0], [x + 14, 0], [x + 10, -260], [x - 10, -260]]).paint('#222', 5);
  // painel
  p.rrect(-440, -680, 880, 440, 16).paint('#dcdcdc', 8);
  p.rrect(-410, -652, 820, 384, 10).paint('#efefef', 4);
  // lâmpadas na moldura
  for (let i = 0; i <= 16; i++) {
    const x = -420 + i * 52.5;
    glow(c, x, -666, 20, 0.6); p.circle(x, -666, 7).paint('#fff', 2);
    glow(c, x, -254, 20, 0.6); p.circle(x, -254, 7).paint('#fff', 2);
  }
  // garrafa de refresco
  p.smooth([[-330, -300], [-340, -420], [-312, -480], [-312, -560], [-288, -560], [-288, -480], [-260, -420], [-270, -300]], true)
    .paint('#333', 5);
  p.rrect(-336, -440, 72, 60, 6).paint('#efefef', 4);
  c.font = 'bold 20px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  p.text('AKKO', -300, -410, '#111');
  // textos
  c.textAlign = 'left';
  c.font = 'bold 120px Georgia, serif';
  p.text("AKKO'S", -200, -520, '#111', '#fff', 0);
  c.font = 'italic 44px Georgia, serif';
  p.text('Refresco de Gengibre', -195, -420, '#222');
  c.font = 'bold 32px Georgia, serif';
  p.text('O GOLE MAIS ELÁSTICO DA CIDADE!', -195, -350, '#111');
  c.restore();
}

// -------------------------------------------------------------
// FAIXA DE LARGADA/CHEGADA sobre a pista. Origem: (700, 790)
// -------------------------------------------------------------
function drawBanner(c, p) {
  c.save();
  c.translate(700, 790);
  // postes laterais
  for (const s of [-1, 1]) {
    p.poly([[s * 660 - 16, 0], [s * 660 + 16, 0], [s * 660 + 12, -770], [s * 660 - 12, -770]]).paint('#222', 5);
    p.circle(s * 660, -780, 16).paint('#ddd', 4);
  }
  // cordas
  p.smooth([[-660, -760], [-300, -740], [0, -748], [300, -740], [660, -760]]).paint(null, 4);
  // faixa
  p.poly([[-640, -730], [640, -730], [640, -560], [-640, -560]], 40).paint('#ececec', 7);
  // xadrez em cima e embaixo
  for (let i = 0; i < 32; i++) {
    const x = -640 + i * 40;
    for (let r = 0; r < 2; r++) {
      const black = (i + r) % 2 === 0;
      c.fillStyle = black ? '#111' : '#ececec';
      c.fillRect(x, -730 + r * 18, 40, 18);
      const black2 = (i + r + 1) % 2 === 0;
      c.fillStyle = black2 ? '#111' : '#ececec';
      c.fillRect(x, -596 + r * 18, 40, 18);
    }
  }
  p.poly([[-640, -730], [640, -730], [640, -560], [-640, -560]], 40).paint(null, 7);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = 'bold 74px Georgia, serif';
  p.text('LARGADA', 0, -657, '#111');
  c.restore();
}

// -------------------------------------------------------------
// PRÉDIOS (fachadas) em 4 variações, com janelas, toldos e letreiros
// Canvas 600x1100, origem no canto superior esquerdo.
// -------------------------------------------------------------
function drawBuilding(c, p, v) {
  const rng = Util.rng(500 + v * 31);   // mesmo layout em todos os quadros
  const body = [54, 40, 64, 46][v];
  const signs = ['HOTEL', 'JAZZ', 'CAFÉ', 'BAR'];

  // telhado / topo
  if (v === 1) p.rect(130, 8, 340, 70).paint(Util.gray(body - 8), 5);           // bloco escalonado
  if (v === 3) {                                                                // caixa d'água
    p.rect(400, 10, 110, 60).paint('#333', 4);
    for (const x of [410, 500]) p.line([[x, 70], [x, 90]]).paint(null, 4);
    p.poly([[392, 10], [518, 10], [455, -20]]).paint('#2a2a2a', 4);
  }
  p.rect(10, 70, 580, 1030).paint(Util.gray(body), 6);                          // corpo
  p.rect(0, 56, 600, 36).paint(Util.gray(body + 40), 5);                        // cornija

  // janelas
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 4; col++) {
      const x = 60 + col * 130, y = 130 + row * 112;
      const lit = rng() < 0.38;
      p.rect(x, y, 78, 82).paint(lit ? '#d4d4d4' : '#141414', 4);
      if (lit && rng() < 0.35) {
        // silhueta de alguém na janela (orelhas de bicho, claro)
        p.circle(x + 40, y + 46, 15).paint('#111', 0);
        p.poly([[x + 28, y + 36], [x + 30, y + 22], [x + 38, y + 33]]).paint('#111', 0);
        p.poly([[x + 52, y + 36], [x + 50, y + 22], [x + 42, y + 33]]).paint('#111', 0);
        p.rect(x + 18, y + 62, 44, 20).paint('#111', 0);
      }
      p.line([[x - 6, y + 86], [x + 84, y + 86]]).paint(null, 5, '#888');       // peitoril
      p.line([[x + 39, y], [x + 39, y + 82]]).paint(null, 3);                   // caixilho
    }
  }

  // escada de incêndio (variações 2 e 3)
  if (v >= 2) {
    for (let row = 0; row < 5; row++) {
      const y = 214 + row * 112;
      p.line([[20, y], [190, y]]).paint(null, 5, '#0a0a0a');
      p.line([[30, y], [180, y - 100]]).paint(null, 4, '#0a0a0a');
    }
  }

  // toldo listrado com borda ondulada
  const ay = 812;
  for (let i = 0; i < 13; i++) {
    c.fillStyle = i % 2 ? '#e6e6e6' : '#1a1a1a';
    c.fillRect(40 + i * 40, ay, 40, 56);
  }
  for (let i = 0; i < 13; i++) {
    p.ellipse(60 + i * 40, ay + 56, 20, 12).paint(i % 2 ? '#e6e6e6' : '#1a1a1a', 3);
  }
  p.rect(40, ay, 520, 56).paint(null, 5);

  // vitrine iluminada e porta
  glow(c, 210, 960, 220, 0.25);
  p.rect(60, 890, 300, 170).paint('#c8c8c8', 5);
  p.rect(400, 880, 130, 220).paint('#121212', 5);
  p.rect(425, 905, 80, 70).paint('#9a9a9a', 3);
  p.circle(510, 1000, 6).paint('#ddd', 2);

  // letreiro
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (v === 0 || v === 1) {
    // vertical, pendurado na fachada
    const word = signs[v];
    p.rect(500, 150, 74, 60 + word.length * 76).paint('#101010', 5);
    p.rect(508, 158, 58, 44 + word.length * 76).paint(null, 3, '#e8e8e8');
    c.font = 'bold 64px Georgia, serif';
    for (let i = 0; i < word.length; i++) {
      glow(c, 537, 212 + i * 76, 46, 0.25);
      p.text(word[i], 537, 214 + i * 76, '#f4f4f4');
    }
  } else {
    p.rect(120, 742, 360, 64).paint('#101010', 5);
    glow(c, 300, 774, 160, 0.2);
    c.font = 'bold 52px Georgia, serif';
    p.text(signs[v], 300, 776, '#f4f4f4');
  }
  c.font = 'bold 34px Georgia, serif';
  p.text(['Hotel Aurora', 'Clube do Swing', 'Café da Esquina', 'Bar do Bigode'][v], 210, 975, '#222');
}

// -------------------------------------------------------------
// LUA de desenho animado com carinha sonolenta
// -------------------------------------------------------------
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

// -------------------------------------------------------------
// SILHUETA DA CIDADE (camada de fundo que se repete horizontalmente)
// -------------------------------------------------------------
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

// -------------------------------------------------------------
// RETRATO DO GATO DETETIVE (tela de título), olhos "pie-cut"
// Canvas 520x620, origem no centro da cabeça (260, 340)
// -------------------------------------------------------------
function drawCatPortrait(c, p) {
  c.save();
  c.translate(260, 340);
  // sobretudo
  p.poly([[-210, 280], [210, 280], [160, 128], [-160, 128]]).paint('#8a8a8a', 7);
  for (const s of [-1, 1]) p.poly([[s * 160, 128], [s * 34, 140], [s * 6, 280], [s * 120, 280]]).paint('#a2a2a2', 6);
  p.poly([[-34, 140], [34, 140], [0, 270]]).paint('#eeeeee', 5);
  p.poly([[-12, 150], [12, 150], [16, 240], [0, 262], [-16, 240]]).paint('#111', 4); // gravata

  // cabeça
  p.ellipse(0, 0, 150, 136).paint('#111', 8);
  // tufos das bochechas
  for (const s of [-1, 1]) p.poly([[s * 140, 30], [s * 178, 52], [s * 140, 66], [s * 166, 92], [s * 120, 90]]).paint('#111', 6);
  // máscara branca do rosto
  p.smooth([[-112, 42], [-120, -18], [-82, -62], [-30, -42], [0, -56], [30, -42], [82, -62], [120, -18], [112, 42], [60, 110], [0, 126], [-60, 110]], true)
    .paint('#efefef', 6);
  // olhos: ovais altos com pupila em "fatia de torta"
  for (const s of [-1, 1]) {
    const ex = s * 42, ey = -22;
    p.ellipse(ex, ey, 30, 46).paint('#fff', 6);
    const px = ex + 8, py = ey + 6;
    p.ellipse(px, py, 16, 27).paint('#111', 0);
    c.fillStyle = '#fff';
    c.beginPath(); c.moveTo(px, py); c.arc(px, py, 30, -1.25, -0.75); c.closePath(); c.fill();
  }
  // nariz e sorrisão
  p.ellipse(0, 40, 19, 12).paint('#111', 4);
  p.smooth([[-66, 58], [-24, 100], [24, 100], [66, 58]]).paint(null, 7);
  p.smooth([[-22, 98], [0, 116], [22, 98]]).paint('#555', 4);
  // bigodes
  for (const s of [-1, 1]) {
    p.line([[s * 70, 50], [s * 170, 30]]).paint(null, 4);
    p.line([[s * 70, 62], [s * 172, 66]]).paint(null, 4);
  }
  // chapéu (aba + copa + fita)
  p.ellipse(0, -112, 205, 34).paint('#5d5d5d', 7);
  p.smooth([[-118, -118], [-112, -198], [-60, -236], [0, -214], [60, -236], [112, -198], [118, -118]], true).paint('#5d5d5d', 7);
  p.poly([[-116, -126], [116, -126], [114, -160], [-114, -160]]).paint('#111', 5);
  // orelhas pelos furos do chapéu
  for (const s of [-1, 1]) p.poly([[s * 64, -196], [s * 138, -300], [s * 118, -176]]).paint('#111', 6);
  c.restore();
}

// -------------------------------------------------------------
// MOSTRADOR DO VELOCÍMETRO (o ponteiro é desenhado em tempo real)
// Canvas 340x340, centro (170,170); arco de 270° (de 135° a 405°)
// -------------------------------------------------------------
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
