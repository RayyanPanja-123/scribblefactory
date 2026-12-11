// Film look over the finished frame (STYLE.film; null = off, and then nothing here runs at all, so an unconfigured series
// renders byte for byte as before): bloom (bright-pass, blurred at quarter size, screened back), chromatic aberration, grain
// seeded by the frame number, and the shot's @mood fade (to black) / flash (to white). Like grade() it works on the sRGB
// bytes of the canvas: copied off the framebuffer and drawn back through one shader. Called after grade(), per drawn shot.
import * as THREE from "three";
import { STYLE } from "./style.js";
import { H, W, flatCam, renderer } from "./state.js";

const VS = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const pass = (fs, uniforms) => {
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false });
  return { m, u: m.uniforms, scene: new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)) };
};
const bright = pass(`uniform sampler2D map; uniform float threshold; varying vec2 vUv;
  void main() { vec3 c = texture2D(map, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(threshold, threshold + 0.2, l), 1.0); }`,
  { map: { value: null }, threshold: { value: 0.8 } });
const blur = pass(`uniform sampler2D map; uniform vec2 step; varying vec2 vUv; // 9 taps of a gaussian along step
  void main() {
    vec3 s = texture2D(map, vUv).rgb * 0.227027;
    s += (texture2D(map, vUv + step * 1.3846).rgb + texture2D(map, vUv - step * 1.3846).rgb) * 0.316216;
    s += (texture2D(map, vUv + step * 3.2308).rgb + texture2D(map, vUv - step * 3.2308).rgb) * 0.070270;
    gl_FragColor = vec4(s, 1.0);
  }`, { map: { value: null }, step: { value: new THREE.Vector2() } });
const mix = pass(`uniform sampler2D map, glow; uniform float strength, ca, grain, seed, fade, flash; uniform vec2 res; varying vec2 vUv;
  float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
  void main() {
    vec2 d = vUv - 0.5;
    vec3 c = vec3(texture2D(map, vUv + d * ca).r, texture2D(map, vUv).g, texture2D(map, vUv - d * ca).b);
    c = 1.0 - (1.0 - c) * (1.0 - texture2D(glow, vUv).rgb * strength); // screen: bloom never clips past white
    c += (h(vUv * res) - 0.5) * grain;
    c = mix(c, vec3(1.0), flash) * (1.0 - fade);
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`, { map: { value: null }, glow: { value: null }, strength: { value: 0 }, ca: { value: 0 }, grain: { value: 0 }, seed: { value: 0 },
  fade: { value: 0 }, flash: { value: 0 }, res: { value: new THREE.Vector2() } });

let tex = null, a = null, b = null;
const RT = () => new THREE.WebGLRenderTarget(Math.ceil(W / 4), Math.ceil(H / 4));

/** the film look over the frame in the canvas: frame n seeds the grain; mood = motion.js moodLook (fade / flash 0..1) */
export function film(mood, n) {
  const F = STYLE.film ?? {}, bl = F.bloom, fade = mood.fade ?? 0, flash = mood.flash ?? 0;
  if (!(bl?.strength > 0) && !F.grain && !F.chromatic && !fade && !flash) return;
  if (tex?.image.width !== W || tex?.image.height !== H) {
    tex?.dispose(); a?.dispose(); b?.dispose();
    tex = new THREE.FramebufferTexture(W, H); a = RT(); b = RT();
  }
  renderer.copyFramebufferToTexture(new THREE.Vector2(0, 0), tex);
  const on = bl?.strength > 0;
  if (on) {
    bright.u.map.value = tex; bright.u.threshold.value = bl.threshold;
    renderer.setRenderTarget(a); renderer.render(bright.scene, flatCam);
    const r = bl.radius ?? 6; // px at a 1920 px tall frame, at quarter size
    for (let i = 0; i < 2; i++) { // two blur rounds: a wide, soft glow
      blur.u.map.value = a.texture; blur.u.step.value.set((r * H) / 1920 / a.width, 0);
      renderer.setRenderTarget(b); renderer.render(blur.scene, flatCam);
      blur.u.map.value = b.texture; blur.u.step.value.set(0, (r * H) / 1920 / a.height);
      renderer.setRenderTarget(a); renderer.render(blur.scene, flatCam);
    }
    renderer.setRenderTarget(null);
  }
  const u = mix.u;
  u.map.value = tex; u.glow.value = a?.texture ?? null; u.strength.value = on ? bl.strength : 0;
  u.ca.value = F.chromatic ?? 0; u.grain.value = F.grain ?? 0; u.seed.value = (n * 0.6180339887) % 97; u.fade.value = fade; u.flash.value = flash;
  u.res.value.set(W, H);
  renderer.render(mix.scene, flatCam);
}
