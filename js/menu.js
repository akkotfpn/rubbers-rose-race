// =============================================================
// menu.js — Menus em lista (título, opções, pausa e resultado).
// ↑↓ escolhe · ←→ muda o valor · Enter/Ⓐ confirma · Esc/Ⓑ volta.
// O mouse também funciona (clique no item; roda não é usada).
// =============================================================
'use strict';

const Menu = {
  screen: 'title',
  back: null,           // tela para onde "Voltar" leva
  index: 0,
  rects: [],            // áreas clicáveis do último desenho
  click: null,

  // cada item: { t: texto, k: chave de Settings } ou { t, act(race) }
  items(race) {
    const opt = (t, k) => ({ t, k });
    switch (this.screen) {
      case 'title': return [
        { t: 'CORRER!', act: r => { Sound.horn(); r.startRace(); } },
        opt('Modo', 'modo'),
        opt('Voltas', 'voltas'),
        ...(Settings.get('modo') === 'corrida' ? [opt('Dificuldade', 'dificuldade'), opt('Rivais', 'rivais')] : []),
        { t: 'Opções', act: () => this.open('opcoes', 'title') },
      ];
      case 'opcoes': return [
        { t: 'Volume geral', vol: true },
        opt('Música', 'musica'),
        opt('Efeitos', 'efeitos'),
        opt('Sensibilidade do volante', 'sensibilidade'),
        opt('Qualidade gráfica', 'qualidade'),
        opt('Tremor da câmera', 'tremor'),
        opt('Mostrar fps', 'fps'),
        { t: 'Voltar', act: () => this.goBack() },
      ];
      case 'pause': return [
        { t: 'Continuar', act: r => { r.paused = false; } },
        { t: 'Reiniciar corrida', act: r => r.startRace() },
        { t: 'Opções', act: () => this.open('opcoes', 'pause') },
        { t: 'Sair para o título', act: r => r.toTitle() },
      ];
    }
    return [];
  },

  open(screen, back = null) { this.screen = screen; this.back = back; this.index = 0; this.rects = []; this.click = null; },
  close() { this.rects = []; this.click = null; },
  goBack() { if (this.back) this.open(this.back); },

  init(canvas) {
    const pt = e => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width * CONFIG.W, (e.clientY - r.top) / r.height * CONFIG.H];
    };
    const hit = e => { const [x, y] = pt(e); return this.rects.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h); };
    canvas.addEventListener('mousemove', e => { const r = hit(e); if (r) this.index = r.i; canvas.style.cursor = this.rects.length ? 'pointer' : 'none'; });
    canvas.addEventListener('mousedown', e => {
      const r = hit(e);
      if (r) { const [x] = pt(e); this.click = { i: r.i, dir: x < (r.mid || 0) ? -1 : 1 }; }
    });
  },

  change(it, dir) {
    if (it.vol) Sound.changeVolume(dir * 0.1); else if (it.k) Settings.cycle(it.k, dir); else return;
    Sound.beep(dir > 0 ? 620 : 520, 0.06, 'triangle');
  },

  update(race) {
    const list = this.items(race);
    const n = list.length;
    this.index = Math.min(this.index, n - 1);
    if (Input.was('up')) { this.index = (this.index + n - 1) % n; Sound.beep(440, 0.05, 'triangle'); }
    if (Input.was('down')) { this.index = (this.index + 1) % n; Sound.beep(440, 0.05, 'triangle'); }
    let ok = Input.was('confirm');
    const c = this.click; this.click = null;
    if (c && c.i < n) { this.index = c.i; if (list[c.i].act) ok = true; else this.change(list[c.i], c.dir); }
    const it = list[this.index];
    if (Input.was('left')) this.change(it, -1);
    if (Input.was('right')) this.change(it, 1);
    if (Input.was('back') || Input.was('pause')) {
      if (this.back) this.goBack();
      else if (this.screen === 'pause') race.paused = false;
      return;
    }
    if (ok && it.act) it.act(race);
    else if (ok) {                       // Enter num valor: avança e dá a volta na lista
      const L = it.k && Settings.CHOICES[it.k];
      if (L) { Settings.set(it.k, L[(L.indexOf(Settings.get(it.k)) + 1) % L.length]); Sound.beep(620, 0.06, 'triangle'); }
      else this.change(it, 1);
    }
  },

  draw(ctx, boil, race) {
    const list = this.items(race);
    const big = this.screen === 'opcoes';
    const cx = this.screen === 'title' ? 1585 : CONFIG.W / 2;
    const w = big ? 960 : this.screen === 'title' ? 530 : 700, lh = this.screen === 'pause' ? 68 : big ? 58 : 54;
    let y = this.screen === 'title' ? 645 : CONFIG.H / 2 - (big ? 170 : 40);
    if (big) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, CONFIG.W, CONFIG.H);
      Screens.card(ctx, CONFIG.W / 2 - 560, 190, 1120, 720, boil, 0.95);
      Screens.t(ctx, 'OPÇÕES', CONFIG.W / 2, 275, 84, boil, { spacing: 8, stroke: '#000', lw: 10 });
    }
    this.rects = [];
    list.forEach((it, i) => {
      const on = i === this.index, x = cx - w / 2;
      this.rects.push({ i, x, y: y - lh / 2, w, h: lh });
      if (on) { ctx.fillStyle = 'rgba(236,236,236,0.93)'; ctx.fillRect(x, y - lh / 2 + 4, w, lh - 8); }
      const fill = on ? '#111' : '#e2e2e2';
      const val = it.vol ? (Sound.muted ? 'Mudo' : Math.round(Sound.volume * 100) + '%') : it.k ? Settings.label(it.k) : null;
      if (val == null) Screens.t(ctx, it.t, cx, y + 2, i === 0 && !big ? 42 : 34, boil, { fill });
      else {
        Screens.t(ctx, it.t, x + 24, y + 2, 34, boil, { fill, align: 'left', weight: 'normal' });
        Screens.t(ctx, `◀  ${val}  ▶`, x + w - 24, y + 2, 32, boil, { fill, align: 'right' });
        // meio do valor: clique à esquerda diminui, à direita aumenta
        ctx.save(); ctx.font = 'bold 32px Georgia, serif';
        this.rects[i].mid = x + w - 24 - ctx.measureText(`◀  ${val}  ▶`).width / 2; ctx.restore();
      }
      y += lh;
    });
  },
};
