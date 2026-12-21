// =============================================================
// settings.js — Opções do jogador, salvas no navegador (localStorage).
// Lidas pelo menu de opções, pela corrida, pelo áudio e pela entrada.
// =============================================================
'use strict';

const Settings = {
  KEY: 'rhr.settings.v1',
  // valores padrão (primeira vez que o jogo abre)
  DEFAULTS: {
    modo: 'corrida',        // 'corrida' (contra rivais) | 'relogio' (contra o relógio + fantasma)
    voltas: 3,
    dificuldade: 'facil',   // 'facil' | 'normal' | 'dificil'
    rivais: 4,              // 0..4
    sensibilidade: 1,       // volante: 0.6 .. 1.4
    musica: 0.5,            // 0..1 (relativo ao volume geral)
    efeitos: 1,             // 0..1 (relativo ao volume geral)
    qualidade: 'alta',      // 'baixa' | 'media' | 'alta'
    fps: false,             // mostrar o medidor de fps
    tremor: true,           // tremor de câmera nas batidas
  },
  // opções de cada item (para o menu "◀ valor ▶")
  CHOICES: {
    modo: ['corrida', 'relogio'],
    voltas: [1, 2, 3, 5],
    dificuldade: ['facil', 'normal', 'dificil'],
    rivais: [1, 2, 3, 4],
    sensibilidade: [0.6, 0.8, 1, 1.2, 1.4],
    musica: [0, 0.25, 0.5, 0.75, 1],
    efeitos: [0, 0.25, 0.5, 0.75, 1],
    qualidade: ['baixa', 'media', 'alta'],
    fps: [false, true],
    tremor: [true, false],
  },
  v: null,

  load() {
    this.v = Object.assign({}, this.DEFAULTS);
    try { Object.assign(this.v, JSON.parse(localStorage.getItem(this.KEY) || '{}')); } catch (e) { /* sem storage */ }
    // valores antigos/inválidos voltam ao padrão
    for (const k in this.CHOICES) if (!this.CHOICES[k].includes(this.v[k])) this.v[k] = this.DEFAULTS[k];
    return this;
  },
  get(k) { if (!this.v) this.load(); return this.v[k]; },
  set(k, val) {
    if (!this.v) this.load();
    this.v[k] = val;
    try { localStorage.setItem(this.KEY, JSON.stringify(this.v)); } catch (e) { /* sem storage */ }
    for (const fn of this.listeners) fn(k, val);
  },
  // avança/recua na lista de opções (dir = ±1)
  cycle(k, dir) {
    const list = this.CHOICES[k];
    let i = list.indexOf(this.get(k));
    i = Math.max(0, Math.min(list.length - 1, i + dir));
    this.set(k, list[i]);
    return list[i];
  },
  listeners: [],
  onChange(fn) { this.listeners.push(fn); },

  // texto para mostrar no menu
  label(k, val = this.get(k)) {
    const pct = x => Math.round(x * 100) + '%';
    switch (k) {
      case 'modo': return val === 'corrida' ? 'Corrida' : 'Contra o relógio';
      case 'dificuldade': return { facil: 'Fácil', normal: 'Normal', dificil: 'Difícil' }[val];
      case 'qualidade': return { baixa: 'Baixa', media: 'Média', alta: 'Alta' }[val];
      case 'sensibilidade': return pct(val);
      case 'musica': case 'efeitos': return val === 0 ? 'Desligado' : pct(val);
      case 'fps': case 'tremor': return val ? 'Sim' : 'Não';
      default: return String(val);
    }
  },
};
Settings.load();
window.Settings = Settings;
