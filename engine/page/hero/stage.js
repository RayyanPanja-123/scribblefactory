// Hero-shot stage: the engine's shared WebGL renderer driven through an EffectComposer (MSAA half-float target, bloom,
// a grade / vignette / grain / chromatic-aberration / fade / flash pass, ACES output). One composer per frame size.
// Never creates a renderer or a canvas: the last pass draws into the engine canvas, so everything after it (grade,
// @transition, popups, speed blur) sees an ordinary frame. Framework-free: no engine state is imported here.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

/** a module's `post` keys (all optional) and what they do when left out */
export const POST0 = { bloom: 0.3, radius: 0.5, threshold: 1.05, sat: 1, tint: [1, 1, 1], vig: 0.35, grain: 0.035, ca: 0.0015, fade: 1, flash: 0 };

const GRADE = {
  uniforms: { tDiffuse: { value: null }, sat: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, vig: { value: 0 }, grain: { value: 0 },
    seed: { value: 0 }, fade: { value: 1 }, flash: { value: 0 }, ca: { value: 0 }, res: { value: new THREE.Vector2(1080, 1920) } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float sat, vig, grain, seed, fade, flash, ca; uniform vec3 tint; uniform vec2 res; varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
    void main() {
      vec2 d = vUv - 0.5;
      vec3 c = vec3(texture2D(tDiffuse, vUv + d * ca).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d * ca).b);
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, sat) * tint;
      c = (c - 0.5) * 1.07 + 0.5;
      c *= 1.0 - vig * smoothstep(0.25, 0.85, length(d * vec2(1.0, 0.8)) * 1.6);
      c += (h(vUv * res) - 0.5) * grain;
      c += flash;
      gl_FragColor = vec4(clamp(c * fade, 0.0, 1.0), 1.0);
    }`,
};

export function createStage(renderer, W, H) {
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, rt);
  const pass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.3, 0.5, 1.05);
  const grade = new ShaderPass(GRADE);
  grade.uniforms.res.value.set(W, H);
  composer.addPass(pass); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(grade);
  return {
    W, H,
    /** draw scene through camera with the `post` keys (POST0) over the canvas; `frame` seeds the grain */
    render(scene, camera, post, frame) {
      const p = { ...POST0, ...post }, g = grade.uniforms;
      pass.scene = scene; pass.camera = camera;
      bloom.enabled = p.bloom > 0; bloom.strength = p.bloom; bloom.radius = p.radius; bloom.threshold = p.threshold;
      g.sat.value = p.sat; g.tint.value.set(...p.tint); g.vig.value = p.vig; g.grain.value = p.grain; g.ca.value = p.ca;
      g.fade.value = p.fade; g.flash.value = p.flash; g.seed.value = frame % 97;
      composer.render();
    },
  };
}
