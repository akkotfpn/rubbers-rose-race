// =============================================================
// track.js — Construção da pista pseudo-3D "Avenida da Meia-Noite".
// A pista é uma lista de segmentos; cada um tem curvatura (curve)
// e altura (y). Curvas e morros entram/saem suavemente.
// =============================================================
'use strict';

const Track = {
  segments: [],
  length: 0,        // comprimento total em unidades do mundo
  startIndex: 0,    // segmento da linha de largada

  LENGTH: { NONE: 0, SHORT: 25, MEDIUM: 50, LONG: 100 },
  HILL: { NONE: 0, LOW: 20, MEDIUM: 40, HIGH: 60 },
  CURVE: { NONE: 0, EASY: 2, MEDIUM: 4, HARD: 6 },

  lastY() {
    return this.segments.length === 0 ? 0 : this.segments[this.segments.length - 1].p2.world.y;
  },

  addSegment(curve, y) {
    const n = this.segments.length;
    const L = CONFIG.SEGMENT_LENGTH;
    this.segments.push({
      index: n,
      p1: { world: { y: this.lastY(), z: n * L }, camera: {}, screen: {} },
      p2: { world: { y: y, z: (n + 1) * L }, camera: {}, screen: {} },
      curve: curve,
      sprites: [],
      light: 0,
      checker: false,
      clip: 0,
      fog: 1,
    });
  },

  // Trecho com entrada, meio e saída suavizados
  addRoad(enter, hold, leave, curve, y) {
    const startY = this.lastY();
    const endY = startY + (Math.round(y) * CONFIG.SEGMENT_LENGTH);
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) this.addSegment(Util.easeIn(0, curve, n / enter), Util.easeInOut(startY, endY, n / total));
    for (let n = 0; n < hold; n++) this.addSegment(curve, Util.easeInOut(startY, endY, (enter + n) / total));
    for (let n = 0; n < leave; n++) this.addSegment(Util.easeInOut(curve, 0, n / leave), Util.easeInOut(startY, endY, (enter + hold + n) / total));
  },

  addStraight(num) { this.addRoad(num, num, num, 0, 0); },
  addHill(num, height) { this.addRoad(num, num, num, 0, height); },
  addCurve(num, curve, height) { this.addRoad(num, num, num, curve, height); },

  addSCurves() {
    const { MEDIUM } = this.LENGTH, C = this.CURVE, H = this.HILL;
    this.addRoad(MEDIUM, MEDIUM, MEDIUM, -C.EASY, H.NONE);
    this.addRoad(MEDIUM, MEDIUM, MEDIUM, C.MEDIUM, H.MEDIUM);
    this.addRoad(MEDIUM, MEDIUM, MEDIUM, C.EASY, -H.LOW);
    this.addRoad(MEDIUM, MEDIUM, MEDIUM, -C.EASY, H.MEDIUM);
    this.addRoad(MEDIUM, MEDIUM, MEDIUM, -C.MEDIUM, -H.MEDIUM);
  },

  // Lombadas (paralelepípedos irregulares da cidade velha)
  addBumps() {
    for (const h of [5, -2, -5, 8, -5, 2]) this.addRoad(10, 10, 10, 0, h);
  },

  // Volta para a altura zero para fechar o circuito sem degrau
  addDownhillToEnd(num) {
    this.addRoad(num, num, num, -this.CURVE.EASY, -this.lastY() / CONFIG.SEGMENT_LENGTH);
  },

  findSegment(z) {
    return this.segments[Math.floor(z / CONFIG.SEGMENT_LENGTH) % this.segments.length];
  },

  // ---------------------------------------------------------
  // Monta o traçado da Avenida da Meia-Noite
  // ---------------------------------------------------------
  build(playerZ) {
    this.segments = [];
    const L = this.LENGTH, C = this.CURVE, H = this.HILL;

    this.addStraight(L.SHORT);
    this.addCurve(L.MEDIUM, C.EASY, H.NONE);          // leve à direita saindo da largada
    this.addHill(L.MEDIUM, H.LOW);                    // subidinha
    this.addStraight(L.SHORT);
    this.addCurve(L.LONG, -C.MEDIUM, H.MEDIUM);       // longa à esquerda, subindo
    this.addSCurves();                                // "S" do centro velho
    this.addCurve(L.LONG, C.HARD, -H.MEDIUM);         // descida fechada à direita
    this.addBumps();
    this.addStraight(L.MEDIUM);
    this.addCurve(L.MEDIUM, -C.HARD, H.LOW);
    this.addHill(L.LONG, H.HIGH);                     // ladeira do mirante
    this.addCurve(L.LONG, C.MEDIUM, -H.HIGH);         // descida longa
    this.addStraight(L.MEDIUM);
    this.addCurve(L.MEDIUM, -C.EASY, H.NONE);
    this.addDownhillToEnd(100);

    this.length = this.segments.length * CONFIG.SEGMENT_LENGTH;

    // Linha de largada logo à frente do carro (xadrez)
    this.startIndex = this.findSegment(playerZ).index + 1;
    this.segments[this.startIndex].checker = true;
    this.segments[this.startIndex + 1].checker = true;

    this.decorate();
    this.computeColors();
  },

  addSprite(n, type, offset, variant = 0) {
    const t = Art.TYPES[type];
    // Prédios: a borda interna encosta na calçada
    let anchor = t.anchor;
    if (type === 'BUILDING') anchor = offset < 0 ? 1 : 0;
    this.segments[n % this.segments.length].sprites.push({ type: t, offset, variant, anchor });
  },

  // Espalha postes, prédios, hidrantes etc. pela avenida
  decorate() {
    const rng = Util.rng(1930);
    const N = this.segments.length;
    const lamps = [];
    const billboards = [300, 1150, 2050];
    const nearBillboard = n => billboards.some(b => Math.abs(n - b) < 24);

    for (let n = 0; n < N; n++) {
      // postes alternando os lados
      if (n % 30 === 0) { this.addSprite(n, 'LAMP', -1.3); lamps.push(n); }
      else if (n % 30 === 15) { this.addSprite(n, 'LAMP', 1.3); lamps.push(n); }

      // fachadas dos prédios
      if (!nearBillboard(n)) {
        if (n % 12 === 0 && rng() > 0.1) this.addSprite(n, 'BUILDING', -2.25, Math.floor(rng() * 4));
        if (n % 12 === 6 && rng() > 0.1) this.addSprite(n, 'BUILDING', 2.25, Math.floor(rng() * 4));
      }

      // miudezas na calçada
      if (n % 15 !== 0 && n > 20) {
        const r = rng();
        if (r < 0.012) this.addSprite(n, 'HYDRANT', rng() < 0.5 ? -1.12 : 1.12);
        else if (r < 0.02) this.addSprite(n, 'TRASH', rng() < 0.5 ? -1.18 : 1.18);
      }
      if (n % 400 === 200) this.addSprite(n, 'SIGN', -1.22);
    }
    for (const b of billboards) this.addSprite(b, 'BILLBOARD', b % 2 ? 2.1 : -2.1);
    this.addSprite(this.startIndex, 'BANNER', 0);

    // Poças de luz dos postes no asfalto molhado
    for (const L0 of lamps) {
      for (let d = -8; d <= 8; d++) {
        const seg = this.segments[(L0 + d + N) % N];
        seg.light = Math.max(seg.light, Math.pow(1 - Math.abs(d) / 9, 2));
      }
    }
  },

  // Pré-calcula as cores de cada segmento (asfalto, calçada, meio-fio)
  computeColors() {
    for (const seg of this.segments) {
      const dark = Math.floor(seg.index / CONFIG.RUMBLE_LENGTH) % 2 === 1;
      const l = seg.light;
      seg.color = {
        road: Util.gray((dark ? 30 : 36) + l * 62),
        side: Util.gray((dark ? 58 : 66) + l * 70),
        rumble: dark ? Util.gray(28) : Util.gray(205 + l * 40),
        lane: dark ? null : Util.gray(175 + l * 60),
      };
    }
  },
};
