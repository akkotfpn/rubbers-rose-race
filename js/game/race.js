// =============================================================
// race.js — Máquina de estados da corrida e desenho da camada 2D
// (HUD e cartelas, por cima da cena 3D).
// Estados: intro → title → countdown → race → finish → end
// A pausa é uma camada sobre countdown/race.
//
// Vários carros: `cars` guarda todos (hoje só o jogador). Cada carro
// tem seus dados de corrida (lap, lapTime, bestLap, lapTimes, place,
// finished) e um `driver`: null = jogador (Input); uma função
// (car, race) → inp para a IA dos rivais (próxima etapa).
// =============================================================
import { World } from '../core/world.js';
import { Car } from './car.js';

// hold = freio de estacionamento: segura o carro parado (nunca engata a ré)
const NEUTRAL = Object.freeze({ steer: 0, throttle: 0, brake: 1, turbo: false, drift: false, hold: true });

export class Race {
  constructor(path) {
    this.path = path;
    this.player = new Car(path, 'gato');
    this.cars = [this.player];
    World.player = this.player;
    World.cars = this.cars;
    this.state = 'intro';
    this.stateT = 0;
    this.time = 0;          // relógio de animação (line boil, piscadas)
    this.paused = false;
    this.lightningT = 6;
    this.secondFlash = -1;
    this.timers = [];       // ações atrasadas (respeitam a pausa, ao contrário de setTimeout)
    this.hitStop = 0;       // congelamento curto nas batidas (s)
    this.shake = 0;
    this.resetRace();
  }

  // ---- Campos lidos pelo HUD (mesmos nomes da Etapa 1) ----
  get speed() { return this.player.speed; }
  get maxSpeed() { return this.player.maxSpeed; }
  get speedPct() { return this.player.speedPct; }
  get turbo() { return this.player.turbo; }
  get drifting() { return this.player.drifting; }
  get boosting() { return this.player.boosting; }
  // volta / tempos do jogador (ficam no carro; aqui é um atalho)
  get lap() { return this.player.lap; }
  set lap(v) { this.player.lap = v; }
  get lapTime() { return this.player.lapTime; }
  set lapTime(v) { this.player.lapTime = v; }
  get bestLap() { return this.player.bestLap; }
  set bestLap(v) { this.player.bestLap = v; }
  get lapTimes() { return this.player.lapTimes; }

  // Posição de largada da vaga i (fileiras de 2, 8 m entre fileiras)
  gridSlot(i) {
    return { s: -6 - Math.floor(i / 2) * 8, d: this.cars.length > 1 ? (i % 2 ? 3 : -3) : 0 };
  }

  resetRace() {
    this.cars.forEach((c, i) => {
      const g = this.gridSlot(i);
      c.reset(g.s, g.d);
      c.lap = 1;
      c.lapTime = 0;
      c.lapTimes = [];
      c.bestLap = null;
      c.finished = false;
      c.finishTime = null;
      c.place = i + 1;
    });
    this.raceTime = 0;
    this.msgs = [];
    this.timers = [];
    this.lastCount = -1;
    this.paused = false;
    this.hitStop = 0;
    this.shake = 0;
  }

  setState(s) { this.state = s; this.stateT = 0; }
  startRace() { this.resetRace(); this.setState('countdown'); }

  later(delay, fn) { this.timers.push({ t: delay, fn }); }

  say(text, size = 110, x = CONFIG.W / 2, y = CONFIG.H * 0.34) {
    this.msgs.push({ text, size, x, y, life: 1.1, max: 1.1, rot: (Math.random() - 0.5) * 0.25 });
  }

  update(dt) {
    this.time += dt;
    this.stateT += dt;
    if (Input.was('mute')) { Sound.toggleMute(); this.say(Sound.muted ? 'SOM: MUDO' : 'SOM: ' + Math.round(Sound.volume * 100) + '%', 60); }
    if (Input.was('volDown')) this.say('SOM: ' + Math.round(Sound.changeVolume(-0.1) * 100) + '%', 60);
    if (Input.was('volUp')) this.say('SOM: ' + Math.round(Sound.changeVolume(0.1) * 100) + '%', 60);

    switch (this.state) {
      case 'intro':
        Sound.setRain(0.3); Sound.setEngine(false, 0, 0, false);
        if (Input.was('confirm') || this.stateT > 4.2) this.setState('title');
        break;
      case 'title':
        Sound.setRain(0.6); Sound.setEngine(false, 0, 0, false);
        this.idleCamera(dt);
        if (Input.was('confirm')) { Sound.horn(); this.startRace(); }
        break;
      case 'countdown':
      case 'race':
        if (this.handlePause()) break;
        this.updateRace(dt);
        break;
      case 'finish':
        this.updateRace(dt);
        if (this.stateT > 2.4) { this.setState('end'); Sound.setSkid(0); }
        break;
      case 'end':
        Sound.setEngine(false, 0, 0, false); Sound.setRain(0.4); Sound.setSkid(0);
        if (Input.was('confirm')) { Sound.horn(); this.startRace(); }
        else if (Input.was('back')) this.setState('title');
        break;
    }
    World.paused = this.paused;
  }

  // Na tela de título o carro "passeia" sozinho pela pista (fundo vivo)
  idleCamera(dt) {
    const p = this.player;
    p.update(dt, p.autopilot({ turbo: false }));
    this.tickWorld(dt);
  }

  // true = pausado (nada da corrida avança neste passo)
  handlePause() {
    if (this.paused) {
      Sound.setEngine(false, 0, 0, false); Sound.setSkid(0);
      if (Input.was('restart')) { this.startRace(); return true; }
      if (Input.was('pause') || Input.was('confirm')) this.paused = false;
      this.stateT -= 1 / 60;
      return this.paused;
    }
    if (Input.was('pause') || Input.was('autopause')) {
      this.paused = true; Sound.beep(330, 0.12, 'triangle');
      this.stateT -= 1 / 60;
      return true;
    }
    return false;
  }

  // Entrada de cada carro neste passo
  inputFor(car) {
    if (this.state === 'countdown') return NEUTRAL;
    if (this.state === 'finish' || car.finished) {
      // depois da chegada: tira o pé e volta devagar para o meio da pista
      return { throttle: car.speed < 12 ? 0.3 : 0, turbo: false, drift: false, brake: 0.15,
               steer: Math.max(-1, Math.min(1, -car.d * 0.2)) };
    }
    if (car.driver) return car.driver(car, this);
    if (window.RHR_AUTOPILOT) return car.autopilot();
    return Object.assign({}, Input.state);
  }

  updateRace(dt) {
    const p = this.player;
    // contramão: avisa depois de ~1 s andando para trás na pista
    this.wrongT = p.wrongWay ? (this.wrongT || 0) + dt : 0;
    if (this.wrongT > 1 && !this.wrongShown) { this.wrongShown = true; this.say('CONTRAMÃO!', 90); }
    if (this.wrongT === 0) this.wrongShown = false;

    // Pausa de impacto (hit-stop): congela a corrida por alguns quadros
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      for (const c of this.cars) c.events.length = 0;   // eventos já tratados
      Sound.setSkid(0);
      return;
    }

    if (this.state === 'countdown') {
      const n = Math.floor(this.stateT);
      if (n !== this.lastCount) { this.lastCount = n; if (n < 3) Sound.beep(440, 0.2); }
      const thr = Input.state.throttle || 0;
      Sound.setEngine(true, thr * 0.4, thr, false);
      Sound.setRain(1);
      for (const c of this.cars) c.update(dt, NEUTRAL);
      this.tickWorld(dt);
      if (this.stateT >= 3) { this.setState('race'); Sound.beep(880, 0.45); this.say('VAI!', 170); }
      return;
    }

    if (this.state === 'race') {
      this.raceTime += dt;
      if (Input.was('horn')) Sound.horn();
    }

    let pInp = null;
    for (const c of this.cars) {
      if (!c.finished && this.state === 'race') c.lapTime += dt;
      const inp = this.inputFor(c);
      if (c === p) pInp = inp;
      c.update(dt, inp);
      for (const e of c.events) this.onCarEvent(c, e);
    }
    this.updatePlaces();

    Sound.setEngine(true, p.speedPct, pInp.throttle || 0, p.boosting);
    Sound.setSkid(p.drifting ? 0.4 + p.speedPct * 0.3 : Math.min(0.35, p.sliding * 0.04));
    if (typeof Sound.setRumble === 'function') Sound.setRumble(p.offroad ? 1 : 0, p.speedPct);
    Sound.setRain(1);
    this.tickWorld(dt);
  }

  // Ordem na corrida: quem terminou primeiro, depois quem andou mais
  updatePlaces() {
    if (this.cars.length < 2) { this.player.place = 1; return; }
    const order = this.cars.slice().sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished) return a.finishTime - b.finishTime;
      return b.s - a.s;
    });
    order.forEach((c, i) => { c.place = i + 1; });
  }

  onCarEvent(car, e) {
    const isP = car === this.player;
    if (e === 'lap') { if (this.state === 'race' || car !== this.player) this.completeLap(car); return; }
    if (!isP) return;                           // efeitos de tela só para o jogador
    const p = car;
    if (e === 'turboStart') { Sound.whoosh(); this.say('TURBO!', 100, CONFIG.W / 2, CONFIG.H * 0.3); }
    else if (e === 'miniTurbo') {
      Sound.whoosh();
      this.say(['', 'ZUM!', 'ZUUM!', 'ZUUUUM!'][p.miniLevel] || 'ZUM!', 80 + 15 * p.miniLevel, CONFIG.W / 2, CONFIG.H * 0.3);
    }
    else if (e === 'crash') {
      const hit = p.hit || { kind: 'obj', power: 0.5 };
      Sound.bonk(); this.later(0.06, () => Sound.boing());
      const words = hit.kind === 'wall' ? ['BOING!', 'CRASH!'] : ['BONK!', 'CRASH!'];
      this.say(words[Math.random() < 0.6 ? 0 : 1], 100 + 40 * hit.power);
      this.shake = 0.2 + 0.25 * hit.power;
      // pausa de impacto: 3 a 6 quadros conforme a força + clarão curto
      this.hitStop = (3 + Math.round(3 * hit.power)) / 60;
      World.flash = Math.max(World.flash, 0.15 + 0.25 * hit.power);
      World.fx.stars(p.pos.clone().addScaledVector(p.up, 2.2), { power: hit.power });
    } else if (e === 'scrape') {
      World.fx.puff(p.pos.clone().addScaledVector(p.up, 0.5), { tire: true });
    }
  }

  completeLap(car) {
    if (car.finished) return;
    const t = car.lapTime;
    car.lapTimes.push(t);
    if (car.bestLap == null || t < car.bestLap) car.bestLap = t;
    car.lapTime = 0;
    car.lap++;
    const done = car.lap > CONFIG.VOLTAS;
    if (done) { car.finished = true; car.finishTime = this.raceTime; }   // lap = VOLTAS+1 (o HUD limita)
    if (car !== this.player) return;
    if (done) {
      this.say('CHEGADA!', 150); Sound.horn(); this.setState('finish');
    } else {
      this.say(car.lap === CONFIG.VOLTAS ? 'ÚLTIMA VOLTA!' : `VOLTA ${car.lap}!`, 110);
      Sound.beep(660, 0.25);
    }
  }

  // Mensagens, timers e relâmpagos
  tickWorld(dt) {
    for (const m of this.msgs) m.life -= dt;
    this.msgs = this.msgs.filter(m => m.life > 0);
    const due = this.timers.filter(t => (t.t -= dt) <= 0);
    this.timers = this.timers.filter(t => t.t > 0);
    for (const t of due) t.fn();                 // depois de filtrar: fn pode agendar outro
    this.shake = Math.max(0, (this.shake || 0) - dt);

    this.lightningT -= dt;
    if (this.lightningT <= 0) {
      this.lightningT = CONFIG.RELAMPAGO_MIN + Math.random() * (CONFIG.RELAMPAGO_MAX - CONFIG.RELAMPAGO_MIN);
      World.flash = 1;
      this.secondFlash = Math.random() < 0.5 ? 0.18 : -1;
      this.later(0.4 + Math.random() * 0.9, () => Sound.thunder());
    }
    if (this.secondFlash > 0) { this.secondFlash -= dt; if (this.secondFlash <= 0) World.flash = 0.8; }
    World.flash = Math.max(0, World.flash - dt * 4);
  }

  // ---------------------------------------------------------
  // Camada 2D (HUD e cartelas). Retorna o raio da íris (ou -1).
  // ---------------------------------------------------------
  drawOverlay(ctx) {
    const boil = World.boil;
    ctx.clearRect(0, 0, CONFIG.W, CONFIG.H);
    this.iris = -1;
    switch (this.state) {
      case 'intro': Screens.intro(ctx, this.stateT, boil); break;
      case 'title': Screens.title(ctx, this.stateT, boil); break;
      case 'end': Screens.end(ctx, this.stateT, boil, this); break;
      default:
        HUD.draw(ctx, this, boil);
        if (this.state === 'countdown') HUD.leader(ctx, this.stateT, boil);
        if (this.state === 'finish' && this.stateT > 0.5) {
          const k = Math.min(1, (this.stateT - 0.5) / 1.7);
          this.iris = 1300 * (1 - k * k);
          FX.iris(ctx, CONFIG.W / 2, CONFIG.H * 0.62, this.iris);
        }
        if (this.paused) Screens.pause(ctx, boil);
    }
    return this.iris;
  }
}
