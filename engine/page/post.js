// post-processing: the colour grade and the depth-of-field pass.
import * as THREE from "three";
import { STYLE } from "./style.js";
import { cloudCanvas } from "./borrowed.js";
import { rng } from "./rng.js";
import { H, W, camera, data, flatCam, renderer, scene } from "./state.js";

// colour grade (STYLE.grade, from the series preset): the finished frame is copied off the canvas and drawn back
// through this shader. Works on the sRGB bytes as they are (raw shader: no colour space or tone mapping step).
const gradeMat = new THREE.ShaderMaterial({
  uniforms: { map: { value: null }, contrast: { value: 1 }, saturation: { value: 1 }, warmth: { value: 0 },
    lift: { value: 0 }, vignette: { value: 0 }, soft: { value: 0.5 }, exposure: { value: 1 }, haze: { value: 0 }, tint: { value: new THREE.Vector3(1, 1, 1) } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `uniform sampler2D map; uniform float contrast, saturation, warmth, lift, vignette, soft, exposure, haze; uniform vec3 tint; varying vec2 vUv;
    void main() {
      vec3 c = (texture2D(map, vUv).rgb - 0.5) * contrast + 0.5;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation) + warmth * (l - 0.5) * vec3(1.0, 0.2, -1.0); // warm highs, cool lows
      c = lift + c * (1.0 - lift);
      c *= exposure;
      float edge = length(vUv - 0.5) * 1.41421;
      c = mix(c, tint * exposure, haze * (0.4 + 0.6 * edge)); // @mood haze: thickest at the frame edges
      c *= 1.0 - vignette * smoothstep(soft, 1.0, length(vUv - 0.5) * 1.41421);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
  depthTest: false, depthWrite: false,
});
const gradeScene = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gradeMat));
const GRADE0 = { contrast: 1, saturation: 1, warmth: 0, lift: 0, vignette: 0, soft: 0.5 }; // a key a preset leaves out
let gradeTex = null;
/** the series grade (style.js grade, else none), the ambient vignette under it, and the shot's @mood (motion.js
 *  moodLook) on top: multiplied / added / the stronger vignette. Always runs: the ambient vignette is on by default. */
export function grade(mood) {
  const g = { ...GRADE0, ...STYLE.grade }, A = STYLE.ambient;
  g.vignette = Math.max(g.vignette, A?.vignette ?? 0, mood.vignette);
  g.contrast *= mood.contrast; g.saturation *= mood.saturation; g.warmth += mood.warmth; g.lift += mood.lift;
  if (g.vignette === 0 && !STYLE.grade && mood.haze === 0 && mood.exposure === 1 && mood.contrast === 1 && mood.saturation === 1
    && mood.warmth === 0 && mood.lift === 0) return;
  if (gradeTex?.image.width !== W || gradeTex?.image.height !== H) { gradeTex?.dispose(); gradeTex = new THREE.FramebufferTexture(W, H); }
  renderer.copyFramebufferToTexture(new THREE.Vector2(0, 0), gradeTex);
  gradeMat.uniforms.map.value = gradeTex;
  for (const k in GRADE0) gradeMat.uniforms[k].value = g[k];
  gradeMat.uniforms.exposure.value = mood.exposure;
  gradeMat.uniforms.haze.value = mood.haze;
  gradeMat.uniforms.tint.value.set(...mood.tint);
  renderer.render(gradeScene, flatCam);
}

// depth of field (STYLE.camera.dof): the set alone is drawn to a half-float target with a depth texture, a full-frame quad
// blurs it by distance from the subject's plane (golden-angle disk, a sharper sample never smears onto a blurrier
// pixel), and the real render then draws that quad under the cast instead of the set. ponytail: set pieces nearer
// than the cast are blurred and drawn under it; the hidden-behind-subject rule already clears most of them.
const dofMat = new THREE.ShaderMaterial({
  uniforms: { map: { value: null }, depth: { value: null }, px: { value: new THREE.Vector2() }, maxPx: { value: 0 },
    focus: { value: 1 }, aperture: { value: 2 }, near: { value: 0.05 }, far: { value: 100 } },
  defines: { TAPS: 24 },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `uniform sampler2D map, depth; uniform vec2 px; uniform float maxPx, focus, aperture, near, far; varying vec2 vUv;
    float dist(vec2 uv) { float z = texture2D(depth, uv).x * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
    float coc(vec2 uv) { return maxPx * clamp(aperture * abs(1.0 - focus / dist(uv)), 0.0, 1.0); }
    void main() {
      float c0 = coc(vUv);
      vec4 sum = vec4(texture2D(map, vUv).rgb, 1.0);
      for (int i = 0; i < TAPS; i++) {
        float a = float(i) * 2.39996323, r = sqrt((float(i) + 0.5) / float(TAPS));
        vec2 uv = vUv + vec2(cos(a), sin(a)) * r * c0 * px;
        float w = clamp(coc(uv) / max(r * c0, 0.5), 0.0, 1.0);
        sum += vec4(texture2D(map, uv).rgb * w, w);
      }
      gl_FragColor = linearToOutputTexel(vec4(sum.rgb / sum.a, 1.0));
    }`,
  depthTest: false, depthWrite: false,
});
const dofQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dofMat);
dofQuad.frustumCulled = false; dofQuad.renderOrder = -1;
let dofRT = null;
const dofType = () => (renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float")
  ? THREE.HalfFloatType : THREE.UnsignedByteType);
/** blur the set `group` (and the items tagged dofBack) by `maxPx` around the plane `focus` world units from the camera; returns an undo for the final render */
export function dofPass(group, maxPx, focus) {
  if (dofRT?.width !== W || dofRT?.height !== H) {
    dofRT?.depthTexture.dispose(); dofRT?.dispose();
    dofRT = new THREE.WebGLRenderTarget(W, H, { type: dofType(), depthTexture: new THREE.DepthTexture(W, H) });
  }
  const keep = (c) => c === group || c.userData.dofBack; // the set and its sky / back / mid items blur; stage items and the cast stay sharp
  const others = scene.children.filter((c) => !keep(c) && c.visible);
  others.forEach((c) => { c.visible = false; });
  renderer.setRenderTarget(dofRT); renderer.render(scene, camera); renderer.setRenderTarget(null);
  others.forEach((c) => { c.visible = true; });
  const D = STYLE.camera.dof, u = dofMat.uniforms;
  if (dofMat.defines.TAPS !== D.taps) { dofMat.defines.TAPS = D.taps; dofMat.needsUpdate = true; }
  u.map.value = dofRT.texture; u.depth.value = dofRT.depthTexture;
  u.px.value.set(1 / W, 1 / H); u.maxPx.value = maxPx; u.focus.value = focus; u.aperture.value = D.aperture;
  u.near.value = camera.near; u.far.value = camera.far;
  const blurred = scene.children.filter((c) => keep(c) && c.visible);
  blurred.forEach((c) => { c.visible = false; }); scene.add(dofQuad);
  return () => blurred.forEach((c) => { c.visible = true; });
}

let puffs = null; // the painted cloud sprites, made once
/** the cloud bank a world climb / dive passes through (motion.js cloudWash), drawn over the finished frame into g: k how thick, h how
 *  high the camera is. The clouds sweep down the frame as it rises and back up as it dives; a pale haze fills the gaps at the thickest. */
export function drawCloudWash(g, k, h) {
  const C = STYLE.camera.cloud, seed = data.story.seed;
  puffs ??= Array.from({ length: C.puffs }, (_, i) => cloudCanvas(rng(seed, "cloudwash", i), STYLE.clouds));
  g.save();
  g.fillStyle = STYLE.clouds.lit; g.globalAlpha = 0.6 * k * C.alpha; g.fillRect(0, 0, W, H);
  puffs.forEach((p, i) => {
    const R = rng(seed, "cloudwash-at", i), w = W * (1.1 + 0.9 * R()), x = W * R() - w / 2, y = H * (-0.1 + 1.1 * R());
    g.globalAlpha = Math.min(1, 1.4 * k * C.alpha);
    g.drawImage(p, x, y + (h - C.at) * H * 1.6 * (0.6 + R()) - w / 4, w, w / 2);
  });
  g.restore();
}
