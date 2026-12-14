// =============================================================
// race.js — Máquina de estados da corrida e desenho da camada 2D
// (HUD e cartelas, por cima da cena 3D).
// Estados: intro → title → countdown → race → finish → end
// A pausa é uma camada sobre countdown/race.
// =============================================================
import { World } from '../core/world.js';
import { Car } from './car.js';

export class Race {
  constructor(path) {
    this.path = path;
    this.player = new Car(path, 'gato');
    World.player = this.player;
    World.cars = [this.player];
    this.state = 'intro';
    this.stateT = 0;
    this.time = 0;          // relógio de animação (line boil, piscadas)
    this.paused = false;
    this.lightningT = 6;
    this.secondFlash = -1;
    this.timers = [];       // ações atrasadas (respeitam a pausa, ao contrário de setTimeout)
    this.resetRace();
  }

  // ---- Campos lidos pelo HUD (mesmos nomes da Etapa 1) ----
  get speed() { return this.player.speed; }
  get maxSpeed() { return this.player.maxSpeed; }
  get speedPct() { return this.player.speedPct; }
  get turbo() { return this.player.turbo; }
  get drifting() { return this.player.drifting; }
  get boosting() { return this.player.boosting; }

  resetRace() {
    // carro começa um pouco antes da linha de largada (s = 0)
    this.player.reset(-6, 0);
    this.lap = 1;
    this.raceTime = 0;
    this.lapTime = 0;
    this.bestLap = null;
    this.msgs = [];
    this.lastCount = -1;
    this.paused = false;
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
    if (Input.was('mute')) Sound.toggleMute();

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
        if (this.handlePause()) return;
        this.updateRace(dt);
        break;
      case 'finish':
        this.updateRace(dt);
        if (this.stateT > 2.4) { this.setState('end'); Sound.setSkid(0); }
        break;
      case 'end':
        Sound.setEngine(false, 0, 0, false); Sound.setRain(0.4);
        if (Input.was('confirm')) { Sound.horn(); this.startRace(); }
        else if (Input.was('back')) this.setState('title');
        break;
    }
    World.paused = this.paused;
  }

  // Na tela de título o carro "passeia" sozinho pela pista (fundo vivo)
  idleCamera(dt) {
    const p = this.player;
    p.update(dt, p.autopilot());
    this.tickWorld(dt);
  }

  handlePause() {
    if (this.paused) {
      Sound.setEngine(false, 0, 0, false); Sound.setSkid(0);
      if (Input.was('restart')) { this.startRace(); return true; }
      if (Input.was('pause') || Input.was('confirm')) this.paused = false;
      this.stateT -= 1 / 60;
      return this.paused;
    }
    if (Input.was('pause') || Input.was('autopause')) {
      this.paused = true; Sound.beep(330, 0.12, 'triangle'); return true;
    }
    return false;
  }

  updateRace(dt) {
    const p = this.player;
    let inp = Object.assign({}, Input.state);

    if (this.state === 'countdown') {
      const n = Math.floor(this.stateT);
      if (n !== this.lastCount) { this.lastCount = n; if (n < 3) Sound.beep(440, 0.2); }
      Sound.setEngine(true, inp.throttle * 0.4, inp.throttle, false);
      Sound.setRain(1);
      p.update(dt, { steer: 0, throttle: 0, brake: 1, turbo: false, drift: false });
      this.tickWorld(dt);
      if (this.stateT >= 3) { this.setState('race'); Sound.beep(880, 0.45); this.say('VAI!', 170); }
      return;
    }

    if (this.state === 'finish') {
      inp = { throttle: 0, turbo: false, drift: false, brake: 0.15, steer: Math.max(-1, Math.min(1, -p.d * 0.2)) };
    } else {
      this.raceTime += dt;
      this.lapTime += dt;
      if (Input.was('horn')) Sound.horn();
      if (window.RHR_AUTOPILOT) inp = p.autopilot();
    }

    p.update(dt, inp);
    for (const e of p.events) this.onCarEvent(e);
    Sound.setEngine(true, p.speedPct, inp.throttle, p.boosting);
    Sound.setSkid(p.drifting ? 0.6 + p.speedPct * 0.4 : 0);
    Sound.setRain(1);
    this.tickWorld(dt);
  }

  onCarEvent(e) {
    const p = this.player;
    if (e === 'turboStart') { Sound.whoosh(); this.say('TURBO!', 100, CONFIG.W / 2, CONFIG.H * 0.3); }
    else if (e === 'crash') {
      Sound.bonk(); this.later(0.06, () => Sound.boing());
      this.say(Math.random() < 0.5 ? 'BONK!' : 'CRASH!', 120);
      this.shake = 0.35;
      World.fx.stars(p.pos.clone().addScaledVector(p.up, 2.2), {});
    } else if (e === 'lap' && this.state === 'race') this.completeLap();
  }

  completeLap() {
    const t = this.lapTime;
    if (this.bestLap == null || t < this.bestLap) this.bestLap = t;
    this.lapTime = 0;
    this.lap++;
    if (this.lap > CONFIG.VOLTAS) { this.say('CHEGADA!', 150); Sound.horn(); this.setState('finish'); }
    else { this.say(this.lap === CONFIG.VOLTAS ? 'ÚLTIMA VOLTA!' : `VOLTA ${this.lap}!`, 110); Sound.beep(660, 0.25); }
  }

  // Mensagens, timers e relâmpagos
  tickWorld(dt) {
    for (const m of this.msgs) m.life -= dt;
    this.msgs = this.msgs.filter(m => m.life > 0);
    for (const t of this.timers) { t.t -= dt; if (t.t <= 0) t.fn(); }
    this.timers = this.timers.filter(t => t.t > 0);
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
          FX.iris(ctx, CONFIG.W / 2, CONFIG.H * 0.62, 1300 * (1 - k * k));
        }
        if (this.paused) Screens.pause(ctx, boil);
    }
  }
}
