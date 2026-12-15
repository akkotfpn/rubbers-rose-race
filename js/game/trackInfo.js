// =============================================================
// trackInfo.js — Dados pré-calculados da pista para a física e
// para o piloto automático (feitos UMA vez por pista):
//   Ksm   curvatura suavizada (±8 m) — a "curva que o carro sente"
//   line  linha ideal (d em metros): abre antes, tangencia o ápice,
//         abre na saída
//   vmax  velocidade-alvo do piloto automático (já com a frenagem
//         antecipada antes das curvas)
// E o índice de obstáculos ordenado por s (busca binária).
// =============================================================
import { World } from '../core/world.js';

export const GRAV = 9.8;

// ---- Parâmetros de aderência (m/s²) — usados pelo carro E pelo perfil ----
export const GRIP = {
  road: 16,          // aderência dos pneus no asfalto molhado (μ ≈ 1,6, arcade-sim)
  curb: 10,          // na calçada
  driftMul: 1.3,     // o drift segura mais a curva (mas gasta velocidade)
};

const cache = new WeakMap();

// Amostra linear de um array por s (com volta)
function at(info, arr, s) {
  const x = info.wrap(s) / info.ds;
  const i = Math.floor(x) % info.N, j = (i + 1) % info.N, t = x - Math.floor(x);
  return arr[i] + (arr[j] - arr[i]) * t;
}

export function getTrackInfo(path) {
  let info = cache.get(path);
  if (info) return info;
  const N = path.N, ds = path.ds, L = path.L;
  const K = path.K, B = path.B, W = path.W;
  const idx = i => ((i % N) + N) % N;

  // ---- Curvatura suavizada (média móvel de ±8 m) ----
  const box = (src, h) => {
    const out = new Float32Array(N);
    const n = Math.max(1, Math.round(h / ds));
    let acc = 0;
    for (let k = -n; k <= n; k++) acc += src[idx(k)];
    for (let i = 0; i < N; i++) {
      out[i] = acc / (2 * n + 1);
      acc += src[idx(i + n + 1)] - src[idx(i - n)];
    }
    return out;
  };
  const Ksm = box(K, 8);

  // ---- Linha ideal ----
  // Ideia: perto do ápice vai para DENTRO (sinal da curvatura) e, 40 m antes
  // e depois, para FORA. d positivo = direita = dentro de curva à direita.
  const Kwide = box(K, 15);
  const raw = new Float32Array(N);
  const off = Math.round(40 / ds);
  for (let i = 0; i < N; i++) {
    const v = 900 * (Kwide[i] - 0.5 * Kwide[idx(i + off)] - 0.5 * Kwide[idx(i - off)]);
    const lim = W[i] / 2 - 2.0;                    // fica no asfalto, com folga
    raw[i] = Math.max(-lim, Math.min(lim, v));
  }
  let line = box(raw, 14);
  line = box(line, 10);                            // duas passadas = curva suave

  // ---- Perfil de velocidade do piloto automático ----
  const vmax = new Float32Array(N);
  const margin = 0.55;                             // usa só 55% da aderência na linha (folga p/ correções)
  for (let i = 0; i < N; i++) {
    const k = Ksm[i];
    const kd = k / Math.max(0.4, 1 - k * line[i]);  // curvatura na linha escolhida
    const ak = Math.abs(kd);
    // banking a favor da curva ajuda; contra, atrapalha
    const bankHelp = GRAV * Math.sin(B[i]) * Math.sign(k || 1);
    const g = Math.max(2, GRIP.road * margin + bankHelp);
    vmax[i] = ak < 1e-5 ? 99 : Math.min(99, Math.sqrt(g / ak));
  }
  // Frenagem antecipada: anda para trás limitando v² ≤ v_próx² + 2·a·ds
  const brakeA = 11;                               // m/s² (o carro freia ~15 com ABS; folga)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = N - 1; i >= 0; i--) {
      const nx = vmax[idx(i + 1)];
      const lim = Math.sqrt(nx * nx + 2 * brakeA * ds);
      if (vmax[i] > lim) vmax[i] = lim;
    }
  }

  info = {
    N, ds, L, Ksm, line, vmax,
    wrap: s => path.wrap(s),
    k(s) { return at(this, Ksm, s); },
    lineAt(s) { return at(this, line, s); },
    vAt(s) { return at(this, vmax, s); },
  };
  cache.set(path, info);
  return info;
}

// =============================================================
// Índice de obstáculos: cópia de World.obstacles ordenada por s.
// Refeito só quando a lista muda de tamanho (os módulos de cenário
// registram obstáculos no build, depois que a corrida já existe).
// A consulta é O(log n + k) em vez de percorrer todos a cada passo.
// =============================================================
export class ObstacleIndex {
  constructor(path) {
    this.path = path;
    this.count = -1;
    this.list = [];
    this.keys = new Float64Array(0);
    this.maxR = 0;
  }

  refresh() {
    const src = World.obstacles;
    if (src.length === this.count) return;
    this.count = src.length;
    this.list = src.map(o => ({ o, s: this.path.wrap(o.s) })).sort((a, b) => a.s - b.s);
    this.keys = Float64Array.from(this.list, e => e.s);
    this.maxR = src.reduce((m, o) => Math.max(m, o.r || 0), 0);
  }

  // primeiro índice com chave >= x
  lower(x) {
    let lo = 0, hi = this.keys.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.keys[m] < x) lo = m + 1; else hi = m; }
    return lo;
  }

  // Chama fn(obstáculo, ds) para todo obstáculo com |ds| <= range de s.
  // ds = s_obstáculo - s (com volta). Se fn retornar true, para.
  query(s, range, fn) {
    this.refresh();
    const n = this.list.length;
    if (!n) return;
    const L = this.path.L;
    s = this.path.wrap(s);
    range = Math.min(range, L / 2 - 1);
    const scan = (a, b, shift) => {        // intervalo [a, b] já dentro de 0..L
      for (let i = this.lower(a); i < n && this.keys[i] <= b; i++) {
        if (fn(this.list[i].o, this.keys[i] + shift - s)) return true;
      }
      return false;
    };
    const a = s - range, b = s + range;
    if (a < 0) { if (scan(a + L, L, -L)) return; return void scan(0, b, 0); }
    if (b > L) { if (scan(a, L, 0)) return; return void scan(0, b - L, L); }
    scan(a, b, 0);
  }
}
