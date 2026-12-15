// =============================================================
// post.js — Pós-processamento de filme antigo (1 passe de tela cheia).
//
// Entra: cena 3D (cor + profundidade) e a camada 2D (HUD/cartelas).
// Ordem no shader:
//   1) gate weave: o quadro inteiro (cena + HUD) balança alguns pixels
//   2) cena → preto e branco ortocromático (vermelho escuro, azul claro)
//   3) halação: luzes fortes vazam um brilho em anel sobre o escuro (ideia 316)
//   4) contornos de nanquim pela profundidade (laplaciano de 1/z)
//   5) relâmpago: clarão + céu estourado (prédios em silhueta) e
//      2 quadros em NEGATIVO no início de cada raio (ideia 321)
//   6) HUD/cartelas por cima
//   7) curva de contraste, granulado (24 fps), cintilação, riscos,
//      poeira/fiapos e vinheta — sobre TUDO, para ser um filme só.
//
// O relógio do filme é o tempo real (o granulado continua "rodando"
// mesmo com o jogo pausado, como um projetor ligado).
// Medição: RHR.post.measure = true → RHR.post.gpuMs (média, ms de GPU).
// =============================================================
import * as THREE from 'three';
import { World } from './world.js';

const VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = /* glsl */`
  precision highp float;
  uniform sampler2D tScene;
  uniform sampler2D tDepth;
  uniform sampler2D tOverlay;
  uniform vec2  uResolution;
  uniform float uFilmT;       // tempo real (s)
  uniform float uFrame;       // índice do quadro de filme (24 por segundo)
  uniform float uFlash;       // clarão do relâmpago 0..1
  uniform float uInvert;      // 1 = quadro em negativo (início do raio)
  uniform float uFlicker;     // multiplicador de brilho do projetor
  uniform vec2  uWeave;       // deslocamento do quadro (px)
  uniform float uNear, uFar;  // câmera (linearizar a profundidade)
  uniform float uInk;         // força dos contornos (0..1)
  uniform float uHalation;    // força da halação
  uniform float uDebug;       // 1 = mostra a profundidade (depuração)
  uniform vec4  uScratch[3];  // riscos: x (0..1), largura px, claro(1)/escuro(0), opacidade
  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }
  // linear → sRGB (a cena chega linear do render target)
  vec3 toSRGB(vec3 c) {
    c = max(c, 0.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }
  // luminância ortocromática: quase cego ao vermelho
  float ortho(vec3 c) { return dot(toSRGB(c), vec3(0.12, 0.50, 0.38)); }
  // profundidade bruta → 1/z (afim na tela para planos: laplaciano ~ 0)
  float invZ(float d) { return (uFar - d * (uFar - uNear)) / (uNear * uFar); }

  void main() {
    vec2 px = 1.0 / uResolution;
    vec2 uv = vUv + uWeave * px;
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);

    // ---- cena em preto e branco ----
    float g = ortho(texture2D(tScene, uv).rgb);

    // ---- halação (ideia 316): brilho em anel de luzes fortes ----
    float halo = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853982 + 0.39;
      vec2 dir = vec2(cos(a), sin(a)) * px;
      float b1 = ortho(texture2D(tScene, uv + dir * 5.0).rgb);
      float b2 = ortho(texture2D(tScene, uv + dir * 13.0).rgb);
      halo += max(b1 - 0.72, 0.0) * 0.6 + max(b2 - 0.72, 0.0) * 0.4;
    }
    halo *= 0.125 / 0.28;                   // 0..1
    g += halo * uHalation * (1.0 - g) * 0.85;   // vaza mais sobre o escuro

    // ---- contornos de nanquim pela profundidade ----
    float d0 = texture2D(tDepth, uv).r;
    float sky = step(0.99999, d0);
    if (sky < 0.5 && uInk > 0.0) {
      vec2 o = px * max(1.0, floor(uResolution.y / 540.0));   // 2 px em 1080p
      float wc = invZ(d0);
      float wl = invZ(texture2D(tDepth, uv - vec2(o.x, 0.0)).r);
      float wr = invZ(texture2D(tDepth, uv + vec2(o.x, 0.0)).r);
      float wd = invZ(texture2D(tDepth, uv - vec2(0.0, o.y)).r);
      float wu = invZ(texture2D(tDepth, uv + vec2(0.0, o.y)).r);
      // laplaciano relativo; vizinho mais distante (w menor) = borda deste lado
      float lap = max(abs(wl + wr - 2.0 * wc), abs(wd + wu - 2.0 * wc)) / wc;
      float edge = smoothstep(0.06, 0.16, lap);
      float z = 1.0 / wc;
      edge *= 1.0 - smoothstep(140.0, 320.0, z);   // some na neblina
      g = mix(g, 0.0, edge * uInk);
    }

    // ---- relâmpago (ideia 321) ----
    // céu estoura em branco, o resto clareia menos → prédios em silhueta
    float lift = mix(0.35, 1.0, sky);
    g = mix(g, 1.0, uFlash * lift * 0.85);
    g = mix(g, 1.0 - g, uInvert);

    // ---- HUD / cartelas por cima ----
    vec4 ov = texture2D(tOverlay, uv);
    g = mix(g, ortho(ov.rgb), ov.a);

    // ---- curva de filme ortocromático (pé escuro, ombro suave) ----
    g = clamp(g, 0.0, 1.0);
    g = g * g * (3.0 - 2.0 * g) * 0.55 + g * 0.45;    // S suave
    g = pow(g, 1.12) * 1.04 - 0.012;

    // ---- granulado: duas camadas, troca a 24 fps ----
    vec2 fc = gl_FragCoord.xy;
    float nf = hash12(floor(fc / 1.5) + uFrame * 37.17) - 0.5;
    float nc = hash12(floor(fc / 3.5) + uFrame * 11.31 + 91.7) - 0.5;
    float grainAmt = 0.16 * (0.35 + 1.3 * g * (1.0 - g) * 2.0);
    g += (nf * 0.75 + nc * 0.45) * grainAmt;

    // ---- cintilação do projetor ----
    g *= uFlicker;

    // ---- riscos verticais ----
    vec2 sp = vUv * uResolution;     // riscos e poeira são na película (sem weave)
    for (int i = 0; i < 3; i++) {
      vec4 s = uScratch[i];
      if (s.w <= 0.0) continue;
      float x = s.x * uResolution.x + sin(sp.y * 0.013 + s.x * 40.0) * 2.0;
      float l = 1.0 - smoothstep(s.y * 0.5, s.y * 0.5 + 1.0, abs(sp.x - x));
      l *= 0.6 + 0.4 * hash12(vec2(floor(sp.y / 9.0), s.x * 999.0 + uFrame));  // falhado
      g = mix(g, s.z, l * s.w);
    }

    // ---- poeira e fiapos (sorteados por célula a cada quadro) ----
    vec2 cell = vec2(160.0);
    vec2 ci = floor(sp / cell);
    float hp = hash12(ci + uFrame * 7.13);
    if (hp > 0.985) {
      vec2 r2 = hash22(ci * 3.1 + uFrame);
      vec2 c = (ci + 0.2 + r2 * 0.6) * cell;
      float kind = hash12(ci + uFrame * 3.7);
      float rad = 1.5 + 4.0 * hash12(ci.yx + uFrame);
      float dd = length(sp - c);
      float m;
      if (kind < 0.3) {   // fiapo: arco fino
        float R = 18.0 + 30.0 * r2.x;
        vec2 cc = c + vec2(R, 0.0);
        float ang = atan(sp.y - cc.y, sp.x - cc.x);
        m = (1.0 - smoothstep(0.6, 1.6, abs(length(sp - cc) - R))) * step(abs(ang - 3.14159 + r2.y), 1.2);
      } else m = 1.0 - smoothstep(rad - 1.0, rad, dd);
      g = mix(g, step(0.55, hp * 77.0 - floor(hp * 77.0)), m * 0.85);
    }

    // ---- vinheta forte (oval) ----
    vec2 q = vUv - 0.5;
    q.x *= uResolution.x / uResolution.y * 0.62;
    float vig = smoothstep(0.98, 0.32, length(q));
    g *= mix(0.12, 1.0, vig * vig * (3.0 - 2.0 * vig));

    if (uDebug > 0.5) g = fract(1.0 / invZ(texture2D(tDepth, vUv).r) / 20.0);   // depuração: profundidade
    g *= inside;      // fora do quadro (weave) = preto
    gl_FragColor = vec4(vec3(clamp(g, 0.0, 1.0)), 1.0);
  }`;

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.ink = 1;              // força dos contornos
    this.halation = 1;         // força da halação (ideia 316)
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        tOverlay: { value: null },
        uResolution: { value: new THREE.Vector2(CONFIG.W, CONFIG.H) },
        uFilmT: { value: 0 },
        uFrame: { value: 0 },
        uFlash: { value: 0 },
        uInvert: { value: 0 },
        uFlicker: { value: 1 },
        uWeave: { value: new THREE.Vector2() },
        uNear: { value: 0.3 },
        uFar: { value: 1600 },
        uInk: { value: 1 },
        uHalation: { value: 1 },
        uDebug: { value: 0 },
        uScratch: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);

    // Estado do "projetor" (sorteado a cada quadro de filme, 24/s)
    this.t0 = performance.now();
    this.filmFrame = -1;
    this.flicker = 1;
    this.weave = new THREE.Vector2();
    this.jolt = new THREE.Vector2();
    this.scratches = [];          // { x, w, light, life, drift }
    this.prevFlash = 0;
    this.invertFrames = 0;        // quadros de negativo pendentes (ideia 321)

    // Medição de custo na GPU (opcional)
    this.measure = false;
    this.gpuMs = 0;
    this._q = [];
  }

  // Sorteios do projetor: 24 vezes por segundo
  filmTick() {
    this.flicker = 0.94 + Math.random() * 0.06 - (Math.random() < 0.04 ? 0.06 : 0);
    if (Math.random() < 0.04) this.jolt.set((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 7);
    else this.jolt.multiplyScalar(0.5);
    if (this.scratches.length < 3 && Math.random() < 0.05) {
      this.scratches.push({
        x: Math.random(), w: 1 + Math.random() * 2, light: Math.random() < 0.6 ? 1 : 0,
        life: 0.3 + Math.random() * 2.5, drift: (Math.random() - 0.5) * 0.01,
        a: 0.25 + Math.random() * 0.35,
      });
    }
  }

  render(target, overlayTex, params = {}) {
    const u = this.material.uniforms;
    const t = (performance.now() - this.t0) / 1000;
    const frame = Math.floor(t * 24);
    const dtFilm = Math.max(0, frame - this.filmFrame) / 24;
    if (frame !== this.filmFrame) { this.filmFrame = frame; this.filmTick(); }

    // riscos: andam devagar e morrem
    for (const s of this.scratches) { s.life -= dtFilm; s.x += s.drift * dtFilm; }
    this.scratches = this.scratches.filter(s => s.life > 0);
    for (let i = 0; i < 3; i++) {
      const s = this.scratches[i], v = u.uScratch.value[i];
      if (s) v.set(s.x, s.w, s.light, s.a * Math.min(1, s.life * 4)); else v.set(0, 0, 0, 0);
    }

    // gate weave: balanço lento + solavancos raros
    this.weave.set(Math.sin(t * 1.3) * 1.1 + Math.sin(t * 7.7) * 0.3 + this.jolt.x,
                   Math.sin(t * 2.1) * 1.4 + this.jolt.y);

    // relâmpago: subida brusca do clarão → 2 quadros em negativo
    const flash = params.flash || 0;
    if (flash - this.prevFlash > 0.5) this.invertFrames = 2;
    this.prevFlash = flash;
    u.uInvert.value = this.invertFrames > 0 ? 1 : 0;
    if (this.invertFrames > 0) this.invertFrames--;

    const cam = World.camera;
    if (cam) { u.uNear.value = cam.near; u.uFar.value = cam.far; }
    u.tScene.value = target.texture;
    u.tDepth.value = target.depthTexture;
    u.tOverlay.value = overlayTex;
    u.uFilmT.value = t;
    u.uFrame.value = frame % 4096;
    u.uFlash.value = flash;
    u.uFlicker.value = this.flicker;
    u.uWeave.value.copy(this.weave);
    u.uInk.value = target.depthTexture ? this.ink : 0;
    u.uHalation.value = this.halation;
    u.uResolution.value.set(target.width, target.height);

    this.renderer.setRenderTarget(null);
    if (this.measure) this.timed(() => this.renderer.render(this.scene, this.camera));
    else this.renderer.render(this.scene, this.camera);
  }

  // Mede o passe com EXT_disjoint_timer_query_webgl2 (média móvel em gpuMs)
  timed(fn) {
    const gl = this.renderer.getContext();
    const ext = this._ext ?? (this._ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'));
    if (!ext) { fn(); return; }
    // colhe resultados prontos
    this._q = this._q.filter(q => {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        this.gpuMs = this.gpuMs ? this.gpuMs * 0.9 + ms * 0.1 : ms;
      }
      gl.deleteQuery(q);
      return false;
    });
    const q = gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    fn();
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    this._q.push(q);
  }
}
