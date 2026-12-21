// =============================================================
// input.js — Teclado + controle de Xbox (Gamepad API).
//
// Teclado: setas/WASD dirigir/acelerar/frear, Espaço turbo,
//          Shift drift, Enter confirmar (Espaço só nas cartelas),
//          Esc/P pausa, F tela cheia, M som, R reiniciar.
// Controle: RT ou A acelera, LT ou X freia, B turbo, LB/RB drift,
//           analógico esquerdo/direcional dirige, Start pausa.
// =============================================================
'use strict';

const Input = {
  down: new Set(),        // teclas pressionadas agora
  pending: new Set(),     // ações disparadas desde o último passo
  pressed: new Set(),     // ações disponíveis neste passo de lógica
  padPrev: [],
  usingPad: false,
  steerVal: 0,

  // Estado "analógico" lido pelo jogo
  state: { steer: 0, throttle: 0, brake: 0, turbo: false, drift: false },

  // Teclas que não devem rolar a página / acionar o navegador
  GAME_KEYS: new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'Tab']),

  init() {
    addEventListener('keydown', e => {
      if (this.GAME_KEYS.has(e.code)) e.preventDefault();
      Sound.init();
      this.usingPad = false;
      if (!e.repeat) {
        switch (e.code) {
          case 'Enter': case 'NumpadEnter': this.pending.add('confirm'); break;
          // Espaço também é o TURBO: só vale como "confirmar" nas cartelas
          // (abertura, título, THE END). Na pausa/corrida ele não despausa.
          case 'Space': if (this.onCard()) this.pending.add('confirm'); break;
          case 'Escape': this.pending.add('pause'); this.pending.add('back'); break;
          case 'KeyP': this.pending.add('pause'); break;
          case 'KeyF': this.pending.add('fullscreen'); break;
          case 'KeyM': this.pending.add('mute'); break;
          case 'Minus': case 'NumpadSubtract': this.pending.add('volDown'); break;
          case 'Equal': case 'NumpadAdd': this.pending.add('volUp'); break;
          case 'KeyR': this.pending.add('restart'); this.pending.add('recover'); break;
          case 'ArrowUp': case 'KeyW': this.pending.add('up'); break;
          case 'ArrowDown': case 'KeyS': this.pending.add('down'); break;
          case 'ArrowLeft': case 'KeyA': this.pending.add('left'); break;
          case 'ArrowRight': case 'KeyD': this.pending.add('right'); break;
          case 'KeyH': this.pending.add('horn'); break;
          case 'F3': e.preventDefault(); this.pending.add('fps'); break;
        }
      }
      this.down.add(e.code);
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    // Ao perder o foco, solta tudo e pede pausa
    addEventListener('blur', () => { this.down.clear(); this.pending.add('autopause'); });
    addEventListener('mousedown', () => Sound.init());
  },

  // Chamado uma vez por passo de lógica (60x por segundo)
  update(dt) {
    this.pressed = this.pending;
    this.pending = new Set();

    const k = c => this.down.has(c);
    let steer = (k('ArrowRight') || k('KeyD') ? 1 : 0) - (k('ArrowLeft') || k('KeyA') ? 1 : 0);
    let throttle = k('ArrowUp') || k('KeyW') ? 1 : 0;
    let brake = k('ArrowDown') || k('KeyS') ? 1 : 0;
    let drift = k('Space');                               // freio de mão (drift)
    let turbo = k('ShiftLeft') || k('ShiftRight');
    let analog = false;

    // ---- Controle (primeiro gamepad conectado) ----
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (gp) {
      const btn = i => (gp.buttons[i] ? gp.buttons[i].value : 0);
      const pressedNow = i => (gp.buttons[i] ? gp.buttons[i].pressed : false);
      const ax = gp.axes[0] || 0;
      const dz = 0.18;
      if (Math.abs(ax) > dz) { steer = Math.sign(ax) * (Math.abs(ax) - dz) / (1 - dz); analog = true; }
      if (pressedNow(14)) steer = -1;
      if (pressedNow(15)) steer = 1;
      throttle = Math.max(throttle, btn(7), btn(0));
      brake = Math.max(brake, btn(6), btn(2));
      turbo = turbo || pressedNow(1);
      drift = drift || pressedNow(4) || pressedNow(5);

      // Bordas (apertou agora) dos botões
      const edge = i => pressedNow(i) && !this.padPrev[i];
      if (edge(0) || edge(9)) { this.pressed.add('confirm'); }
      if (edge(9)) this.pressed.add('pause');
      if (edge(1)) this.pressed.add('back');
      if (edge(3)) this.pressed.add('horn');
      if (edge(8)) { this.pressed.add('recover'); }          // Select/View: volta à pista
      if (edge(12)) this.pressed.add('up');
      if (edge(13)) this.pressed.add('down');
      if (edge(14)) this.pressed.add('left');
      if (edge(15)) this.pressed.add('right');
      // menus com o analógico (bordas)
      const ay = gp.axes[1] || 0, axn = gp.axes[0] || 0;
      const st = ay < -0.6 ? 'up' : ay > 0.6 ? 'down' : axn < -0.6 ? 'left' : axn > 0.6 ? 'right' : null;
      if (st && st !== this.stickPrev) this.pressed.add(st);
      this.stickPrev = st;
      if (gp.buttons.some(b => b.pressed)) { Sound.init(); this.usingPad = true; }
      this.padPrev = gp.buttons.map(b => b.pressed);
    }

    // Teclado digital: o volante gira suave e VOLTA mais rápido ao centro
    // (sair da curva é instantâneo; virar é progressivo). Em alta velocidade
    // ele gira um pouco mais devagar: correções finas sem "chicotear".
    // Analógico: curva de resposta (mais precisão perto do centro).
    const sens = (window.Settings && Settings.get('sensibilidade')) || 1;
    if (analog) this.steerVal = Math.sign(steer) * Math.pow(Math.abs(steer), 1.4 - 0.3 * sens) ;
    else {
      const spd = (window.RHR && RHR.race && RHR.race.player) ? RHR.race.player.speedPct : 0;
      const turnIn = (4.2 + 3.5 * sens) * (1 - 0.35 * Math.min(1, spd));
      const back = 9 + 3 * sens;
      const toward = steer !== 0 && Math.sign(steer) === Math.sign(this.steerVal || steer);
      const rate = steer === 0 ? back : toward ? turnIn : back + turnIn;   // trocar de lado = rápido
      this.steerVal += Util.clamp(steer - this.steerVal, -dt * rate, dt * rate);
    }

    const s = this.state;
    s.steer = this.steerVal;
    s.throttle = throttle;
    s.brake = brake;
    s.turbo = turbo;
    s.drift = drift;
  },

  was(action) { return this.pressed.has(action); },

  // Estamos numa cartela de tela cheia (fora da corrida e da pausa)?
  onCard() {
    const r = window.RHR && window.RHR.race;
    return !r || r.state === 'intro' || r.state === 'title' || r.state === 'end';
  },
};
