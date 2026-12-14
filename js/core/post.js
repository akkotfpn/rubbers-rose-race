// =============================================================
// post.js — Pós-processamento final (VERSÃO INICIAL do núcleo).
// Recebe a cena 3D renderizada (cor + profundidade) e a camada 2D
// (HUD/cartelas) e compõe tudo num quad de tela inteira.
// O agente de pós-processamento vai acrescentar: granulado,
// cintilação, riscos, poeira, vinheta, gate weave, contornos por
// profundidade, clarão de relâmpago.
// =============================================================
import * as THREE from 'three';

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        tOverlay: { value: null },
        uTime: { value: 0 },
        uFlash: { value: 0 },
        uResolution: { value: new THREE.Vector2(CONFIG.W, CONFIG.H) },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tScene; uniform sampler2D tOverlay;
        uniform float uFlash;
        varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tScene, vUv).rgb;
          float g = dot(c, vec3(0.299, 0.587, 0.114));   // preto e branco
          g = mix(g, 1.0, uFlash * 0.6);
          vec4 o = texture2D(tOverlay, vUv);
          vec3 col = mix(vec3(g), o.rgb, o.a);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.scene.add(this.quad);
  }

  render(target, overlayTex, params) {
    const u = this.material.uniforms;
    u.tScene.value = target.texture;
    u.tDepth.value = target.depthTexture;
    u.tOverlay.value = overlayTex;
    u.uTime.value = params.time;
    u.uFlash.value = params.flash || 0;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
  }
}
