// =============================================================
// game.js — Estados do jogo e física do carro.
// Estados: intro → title → countdown → race → finish → end
// (a pausa é uma "camada" por cima de countdown/race).
// =============================================================
'use strict';

const Game = {
  state: 'intro',
  stateT: 0,          // tempo dentro do estado atual
  time: 0,            // relógio global (anima o line boil mesmo pausado)
  paused: false,

  init() {
    const C = CONFIG;
    this.cameraDepth = 1 / Math.tan((C.FOV / 2) * Math.PI / 180);
    this.playerZ = C.CAMERA_HEIGHT * this.cameraDepth;   // distância câmera → carro
    // Física no estilo arcade: velocidade máxima = 1 segmento por quadro a 60 fps
    this.maxSpeed = C.SEGMENT_LENGTH * 60;
    this.accel = this.maxSpeed / 5;
    this.breaking = -this.maxSpeed;
    this.decel = -this.maxSpeed / 5;
    this.offRoadDecel = -this.maxSpeed / 2;
    this.offRoadLimit = this.maxSpeed / 4;
    this.centrifugal = 0.3;

    Track.build(this.playerZ);
    this.resetRace();
    this.lightningT = 6;
    this.flash = 0;
  },

  resetRace() {
    this.position = 0;
    this.playerX = 0;
    this.speed = 0;
    this.speedPct = 0;
    this.skyOffset = 0;
    this.farOffset = 0;
    this.nearOffset = 0;
    this.turbo = 1;
    this.boosting = false;
    this.drifting = false;
    this.driftDir = 0;
    this.lap = 1;
    this.raceTime = 0;
    this.lapTime = 0;
    this.bestLap = null;
    // animação do carro
    this.squash = 0; this.squashV = 0;
    this.tilt = 0; this.slide = 0; this.bounce = 0;
    this.shake = 0;
    this.crashCooldown = 0;
    this.lastCurveForce = 0;
    this.particles = [];
    this.msgs = [];
    this.puffT = 0;
    this.lastCount = -1;
    this.paused = false;
  },

  setState(s) { this.state = s; this.stateT = 0; },

  startRace() {
    this.resetRace();
    this.setState('countdown');
  },

  // Letreiro de cartoon ("BONK!", "TURBO!")
  say(text, size = 110, x = CONFIG.W / 2, y = CONFIG.H * 0.34) {
    this.msgs.push({ text, size, x, y, life: 1.1, max: 1.1, rot: (Math.random() - 0.5) * 0.25 });
  },

  // ---------------------------------------------------------
  // Atualização por passo fixo (1/60 s)
  // ---------------------------------------------------------
  update(dt) {
    this.time += dt;
    this.stateT += dt;

    // Atalhos globais
    if (Input.was('mute')) Sound.toggleMute();

    switch (this.state) {
      case 'intro':
        Sound.setRain(0.3);
        Sound.setEngine(false, 0, 0, false);
        if (Input.was('confirm') || this.stateT > 4.2) this.setState('title');
        break;

      case 'title':
        Sound.setRain(0.6);
        Sound.setEngine(false, 0, 0, false);
        if (Input.was('confirm')) { Sound.horn(); this.startRace(); }
        break;

      case 'countdown':
      case 'race':
        if (this.handlePause()) return;
        this.updateRace(dt);
        break;

      case 'finish':
        this.updateRace(dt);
        if (this.stateT > 2.4) { this.setState('end'); Sound.setSkid(0); }
        break;

      case 'end':
        Sound.setEngine(false, 0, 0, false);
        Sound.setRain(0.4);
        if (Input.was('confirm')) { Sound.horn(); this.startRace(); }
        else if (Input.was('back')) this.setState('title');
        break;
    }
  },

  // Retorna true se o jogo está pausado (e não deve simular)
  handlePause() {
    if (this.paused) {
      Sound.setEngine(false, 0, 0, false);
      Sound.setSkid(0);
      if (Input.was('restart')) { this.startRace(); return true; }
      if (Input.was('pause') || Input.was('confirm')) this.paused = false;
      this.stateT -= 1 / 60;   // não avança o relógio do estado
      return this.paused;
    }
    if (Input.was('pause') || Input.was('autopause')) { this.paused = true; Sound.beep(330, 0.12, 'triangle'); return true; }
    return false;
  },

  updateRace(dt) {
    const inp = Object.assign({}, Input.state);

    if (this.state === 'countdown') {
      // Durante a contagem o carro fica parado (mas dá para acelerar o motor)
      const n = Math.floor(this.stateT);
      if (n !== this.lastCount) {
        this.lastCount = n;
        if (n < 3) Sound.beep(440, 0.2);
      }
      Sound.setEngine(true, inp.throttle * 0.4, inp.throttle, false);
      Sound.setRain(1);
      this.updateFx(dt, inp);
      if (this.stateT >= 3) {
        this.setState('race');
        Sound.beep(880, 0.45);
        this.say('VAI!', 170);
      }
      return;
    }

    if (this.state === 'finish') {
      // piloto automático: solta o acelerador e volta para o meio da pista
      inp.throttle = 0; inp.turbo = false; inp.drift = false; inp.brake = 0.15;
      inp.steer = Util.clamp(-this.playerX * 2, -1, 1) * 0.6;
    } else {
      this.raceTime += dt;
      this.lapTime += dt;
      if (Input.was('horn')) Sound.horn();
    }

    this.physics(dt, inp);
    this.updateFx(dt, inp);
    Sound.setEngine(true, this.speedPct, inp.throttle, this.boosting);
    Sound.setRain(1);
  },

  // ---------------------------------------------------------
  // Física do carro
  // ---------------------------------------------------------
  physics(dt, inp) {
    const C = CONFIG;
    const playerSegment = Track.findSegment(this.position + this.playerZ);
    const speedPct = this.speed / this.maxSpeed;
    this.speedPct = speedPct;
    const dx = dt * 2 * Math.min(speedPct, 1.15);
    const startPosition = this.position;

    // Avança na pista
    this.position = Util.increase(this.position, dt * this.speed, Track.length);

    // Paralaxe do fundo acompanha as curvas
    const segAdvance = (this.position - startPosition + (this.position < startPosition ? Track.length : 0)) / C.SEGMENT_LENGTH;
    this.skyOffset = Util.increase(this.skyOffset, 0.001 * playerSegment.curve * segAdvance, 1);
    this.farOffset = Util.increase(this.farOffset, 0.002 * playerSegment.curve * segAdvance, 1);
    this.nearOffset = Util.increase(this.nearOffset, 0.004 * playerSegment.curve * segAdvance, 1);

    // ---- Drift (Shift + direção) ----
    if (inp.drift && Math.abs(inp.steer) > 0.35 && speedPct > 0.35 && !this.drifting) {
      this.drifting = true;
      this.driftDir = Math.sign(inp.steer);
      this.squashV += 2.5;
    }
    if (this.drifting && (!inp.drift || speedPct < 0.25)) this.drifting = false;
    Sound.setSkid(this.drifting ? 0.6 + speedPct * 0.4 : 0);

    // ---- Direção e força centrífuga ----
    const steerMul = this.drifting ? 1.55 : 1;
    this.playerX += dx * inp.steer * steerMul;
    const cf = this.drifting ? 0.45 : 1;
    this.playerX -= dx * speedPct * playerSegment.curve * this.centrifugal * cf;
    this.lastCurveForce = playerSegment.curve * speedPct * 0.1;

    // ---- Turbo: gasta o medidor; o drift recarrega ----
    if (inp.turbo && this.turbo > 0.02 && this.speed > this.maxSpeed * 0.1) {
      if (!this.boosting) {
        Sound.whoosh();
        this.squashV -= 4.5;          // estica como borracha!
        this.say('TURBO!', 100, C.W / 2, C.H * 0.3);
      }
      this.boosting = true;
      this.turbo -= 0.45 * dt;
    } else {
      this.boosting = false;
    }
    if (this.turbo <= 0) { this.turbo = 0; this.boosting = false; }
    if (!this.boosting) this.turbo = Math.min(1, this.turbo + (this.drifting ? 0.3 : 0.04) * dt);

    // ---- Aceleração / freio ----
    const top = this.boosting ? this.maxSpeed * 1.35 : this.maxSpeed;
    if (this.boosting) this.speed += this.accel * 2.4 * dt;
    else if (inp.throttle > 0) this.speed += this.accel * inp.throttle * dt;
    else this.speed += this.decel * dt;
    if (inp.brake > 0) this.speed += this.breaking * inp.brake * dt;
    if (this.drifting) this.speed += this.decel * 0.35 * dt;
    if (this.speed > top) this.speed = Math.max(top, this.speed + this.decel * 2 * dt);

    // ---- Fora da pista (calçada) ----
    const offroad = Math.abs(this.playerX) > 1;
    if (offroad && this.speed > this.offRoadLimit) this.speed += this.offRoadDecel * dt;

    // ---- Colisões com objetos da calçada ----
    this.crashCooldown -= dt;
    if (offroad && this.crashCooldown <= 0) {
      const prev = Track.segments[(playerSegment.index - 1 + Track.segments.length) % Track.segments.length];
      for (const seg of [playerSegment, prev]) {
        for (const s of seg.sprites) {
          if (!s.type.hitW) continue;
          const half = C.CAR_WIDTH / 2 + s.type.hitW / C.ROAD_WIDTH / 2;
          if (Math.abs(this.playerX - s.offset) < half) { this.crash(s.offset); break; }
        }
      }
    }
    // Paredes dos prédios: limite lateral
    if (Math.abs(this.playerX) > 2.05) {
      const side = Math.sign(this.playerX);
      this.playerX = side * 2.05;
      if (this.speed > this.maxSpeed * 0.3 && this.crashCooldown <= 0) this.crash(side * 2.4);
    }

    this.speed = Util.clamp(this.speed, 0, this.maxSpeed * 1.35);
    this.speedPct = this.speed / this.maxSpeed;

    // ---- Volta completa: a posição "deu a volta" no circuito ----
    if (this.position < startPosition && this.state === 'race') this.completeLap();
  },

  crash(objX) {
    this.speed *= 0.3;
    this.playerX += (this.playerX > objX ? 1 : -1) * 0.08;
    this.squashV += 7;            // amassa!
    this.shake = 0.35;
    this.crashCooldown = 0.6;
    this.drifting = false;
    Sound.bonk();
    setTimeout(() => Sound.boing(), 60);
    this.say(Math.random() < 0.5 ? 'BONK!' : 'CRASH!', 120);
    const a = Renderer.carAnchor(this);
    for (let i = 0; i < 7; i++) {
      this.particles.push({
        kind: 'star', front: true, x: a.x + (Math.random() - 0.5) * 200, y: a.y - 300,
        vx: (Math.random() - 0.5) * 600, vy: -200 - Math.random() * 300, r: 18 + Math.random() * 14,
        rot: Math.random() * 6, spin: (Math.random() - 0.5) * 10, grav: 900, life: 0.9, max: 0.9,
      });
    }
  },

  completeLap() {
    const t = this.lapTime;
    if (this.bestLap == null || t < this.bestLap) this.bestLap = t;
    this.lapTime = 0;
    this.lap++;
    if (this.lap > CONFIG.VOLTAS) {
      this.say('CHEGADA!', 150);
      Sound.horn();
      this.setState('finish');
    } else {
      this.say(this.lap === CONFIG.VOLTAS ? 'ÚLTIMA VOLTA!' : `VOLTA ${this.lap}!`, 110);
      Sound.beep(660, 0.25);
    }
  },

  // ---------------------------------------------------------
  // Animação do carro, partículas, letreiros e relâmpagos
  // ---------------------------------------------------------
  updateFx(dt, inp) {
    const C = CONFIG;
    const offroad = Math.abs(this.playerX) > 1;

    // squash & stretch com mola (o turbo segura o carro esticado)
    const target = this.boosting ? -0.12 : 0;
    const acc = (target - this.squash) * 260 - this.squashV * 11;
    this.squashV += acc * dt;
    this.squash = Util.clamp(this.squash + this.squashV * dt, -0.35, 0.4);

    // inclinação / deslize lateral
    const tiltT = inp.steer * 0.035 + (this.drifting ? this.driftDir * 0.12 : 0);
    const slideT = inp.steer * 22 * this.speedPct - (this.drifting ? this.driftDir * 45 : 0);
    this.tilt += (tiltT - this.tilt) * Math.min(1, dt * 8);
    this.slide += (slideT - this.slide) * Math.min(1, dt * 6);
    this.bounce = Math.sin(this.time * 30) * 1.8 * this.speedPct + (offroad ? (Math.random() - 0.5) * 12 * this.speedPct : 0);
    if (this.state === 'countdown') this.bounce = Math.sin(this.time * 40) * 1.5 * (0.4 + inp.throttle);
    this.shake = Math.max(0, this.shake - dt);

    // fumaça do escapamento e da derrapagem
    const a = Renderer.carAnchor(this);
    const sc = C.CAR_SCALE * (1 + this.squash);
    this.puffT -= dt;
    if (this.puffT <= 0) {
      this.puffT = this.boosting ? 0.03 : 0.09;
      const big = this.boosting;
      this.particles.push({
        x: a.x - 112 * sc, y: a.y - 44 * C.CAR_SCALE,
        vx: -60 - Math.random() * 80, vy: 20 + Math.random() * 40 - (big ? 0 : 50),
        r: big ? 16 + Math.random() * 10 : 7 + Math.random() * 5,
        color: big ? '#f0f0f0' : '#9a9a9a', life: 0.5, max: 0.5, front: true, alpha: big ? 0.95 : 0.7,
      });
    }
    if (this.drifting && Math.random() < 0.7) {
      for (const s of [-1, 1]) {
        this.particles.push({
          x: a.x + s * 140 * sc, y: a.y - 20,
          vx: s * (60 + Math.random() * 120) + this.driftDir * -120, vy: -40 - Math.random() * 60,
          r: 14 + Math.random() * 12, color: '#e2e2e2', life: 0.55, max: 0.55, front: true, alpha: 0.9,
        });
      }
    }
    // respingos de poça ao andar rápido
    if (this.speedPct > 0.3 && Math.random() < 0.25 + (offroad ? 0.5 : 0)) {
      const s = Math.random() < 0.5 ? -1 : 1;
      this.particles.push({
        kind: 'drop', x: a.x + s * 140 * sc, y: a.y - 10,
        vx: s * (100 + Math.random() * 200), vy: -300 - Math.random() * 300, grav: 1400,
        life: 0.35, max: 0.35, front: true,
      });
    }
    for (const p of this.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.grav) p.vy += p.grav * dt;
      if (p.spin) p.rot += p.spin * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter(p => p.life > 0);

    for (const m of this.msgs) m.life -= dt;
    this.msgs = this.msgs.filter(m => m.life > 0);

    // ---- Relâmpagos ocasionais ----
    this.lightningT -= dt;
    if (this.lightningT <= 0) {
      this.lightningT = C.RELAMPAGO_MIN + Math.random() * (C.RELAMPAGO_MAX - C.RELAMPAGO_MIN);
      this.flash = 1;
      this.secondFlash = Math.random() < 0.5 ? 0.18 : -1;
      setTimeout(() => Sound.thunder(), 400 + Math.random() * 900);
    }
    if (this.secondFlash > 0) {
      this.secondFlash -= dt;
      if (this.secondFlash <= 0) this.flash = 0.8;
    }
    this.flash = Math.max(0, this.flash - dt * 4);
  },
};
