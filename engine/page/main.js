// Frame renderer. Deterministic: frame n -> time n / FPS, every random value from rng(seed, keys).
// render.mjs calls setup(data) once, then renderFrame(n) or renderCast(pose) per image (PNG data URL back).
import * as THREE from "three";
import { dolly, glide } from "./borrowed.js";
import { BODY_W, CH, CW, FEET_Y, FIGURE_PX, HAT_TOP, HEAD_R, drawStickman, figurePx, hipPx, skeleton, smearsOf } from "./stickman.js";
import { CRW, RIDE, creature, creatureAnchors, drawCreature, measure as creatureSize } from "./creatures.js";
import { all, find, lookup, setLibrary } from "./library.js";
import { BUILTIN_WARDROBE } from "./wardrobe.js";
import { DH, DOG_FEET, DW, barkAmount, drawDog, gallopPhase } from "./dog.js";
import { onTarget, pathAt, pathAtT, popinScale, vertigoFov, sliceFraming, attentionAt, flightU, isFlight, cameraProgress, isReactionClose, dofBlur, fovPunch, HIT, heldFrame, hitFov, moodLook, noise1, popAt, shakeTriggers, speechEnv, trauma, gestureAmount, idleLife, lookTarget, gesturePlan, mouthCurve, mouthCycles, pointAmount, stressBob, waveAmount } from "./motion.js";
import { BUILTIN_ACTIONS, CARRIED_LIFT, GIVE, donDef, heightAt, wearOn, HELD_Z, HOLD_GAP, ITEM_REACH, LIE, REST, SIT, SIT_LAND, STAND_UP, actU, passBehind, poseMix, collapseAt, customPose, eatAt, gaitPhase, giveAt, handOf, heldPlace, itemSide,
  propsByShot, sideToward, staggerAt, withProp, zzzAt } from "./actions.js";
import { HEAD_GROW, MOOD, MOOD_EXPRESSION, extraLook, fitCrowd, moodAt, placeExtras } from "./extras.js";
const growRect = (r, k) => { const mx = (r[2] - r[0]) * k, my = (r[3] - r[1]) * k; return [r[0] - mx, r[1] - my, r[2] + mx, r[3] + my]; };
import { rng, setVariant } from "./rng.js";
import { goPath, goPose, hopBox, hopLine } from "./worldlayout.js";
import { hopArmy, hopRibbon } from "./hop.js";
import { SETS, VARIANTS, addWorld, buildSet, loopExcess, parallaxOf, scrollSet, setInk, setKind, setLamps } from "./world.js";
import { BOIL_FRAMES, RIDER_ORDER, animAt, cardHalf, itemCard, itemStats, phaseOf, stateAt, updateCard } from "./items.js";
import { fadePlan, fogAlpha, fogCanvas, layersAt, paint, paintBack, strikeAt } from "./weather.js";
import { INK, STYLE, usePreset } from "./style.js";
import { ANCHOR_Y, emit, tailOf } from "./fx3d.js";
import { MOB, layoutMob } from "./crowd.js";
import { FG_KINDS, foregroundCanvas } from "./foreground.js";

const FPS = 30;
let W = 1080, H = 1920; // the frame: story.width x story.height (setup); cast sheets stay 1080x1920
// an actor this far forward (@at: z > FRONT_Z, past the old front lane) is in front of every World Item: it draws over all of an
// item's layers (a throne's front layer would cover it), not just the item's back one
const FRONT_Z = 0.6, FRONT_ORDER = 1.01;
const CARD_H = 1.6, CARD_W = CARD_H * (CW / CH); // the whole canvas, held props included
const BODY_CARD_W = CARD_H * (BODY_W / CH);       // just the figure: what framing and set-prop hiding measure
const FIG_H = (CARD_H * FIGURE_PX) / CH; // tallest standing figure in world units, from stickman.js
// BOIL_FRAMES (items.js): marker jitter changes every 4 frames (7.5 fps "boil")
const LID = [0.5, 1, 0.5];             // 3-frame blink: half, shut, half
const rad = (d) => (d * Math.PI) / 180;
const lerp = (a, b, u) => a + (b - a) * u;

// wide shots: fit the cast's x span + margin; never closer than maxFill (it must still read as a wide). Camera sits
// higher and tilts down so less floor/road fills the bottom and less wall/sky sits above the heads.
const WIDE = { margin: 0.8, maxFill: 0.30, camY: 2.1, lookY: 0.75 };
const HAT_PAD = 0.2; // world units a wide hat's brim reaches past the body, both sides together
const SUBJECT_MARGIN = 0.05; // props must clear the subject's on-screen card bounds grown by 5% per side
const SHADOW = { w: 0.75, d: 0.3, opacity: 0.32, bounce: 0.08, y: 0.025, pitch: 1.6 }; // y clears the room rug
const DOG_CARD_W = 1.3, DOG_CARD_H = DOG_CARD_W * (DH / DW), DOG_SHADOW = { w: 0.9, d: 0.26 };
// set change: a marker stroke sweeps left to right over the last HALF frames of the old shot and the first HALF of
// the new one, revealing the new set. band = stroke width px, tilt = how far the bottom trails the top px.
const WIPE = { half: 5, band: 110, tilt: 260, color: "#f2c14e", streak: "#d99a2b", ink: INK };

// base framing per angle, relative to the subject at (sx, 0, 0): camera offset, look point, fov, how much x follows.
// wide frames every actor on stage instead (see shotCamera).
const ANGLES = {
  wide: { pos: [0, 1.5, 6.5], look: [0, 1.35, 0], fov: 50, follow: 0.4 },
  medium: { pos: [0, 1.15, 4.0], look: [0, 0.95, 0], fov: 45, follow: 1 },
  close: { pos: [0, 1.15, 2.2], look: [0, 1.05, 0], fov: 40, follow: 1 },
  low: { pos: [0, 0.3, 3.4], look: [0, 1.0, 0], fov: 48, follow: 1 },
  high: { pos: [0, 4.0, 4.4], look: [0, 0.55, 0], fov: 46, follow: 0.8 },
  over_shoulder: { pos: [-0.9, 1.45, 2.8], look: [0.2, 1.0, 0], fov: 42, follow: 1 },
  // an insert on an object or a face: level with the target (the look height is the target's own), a little off axis, tight
  macro: { pos: [0.25, 1.2, 1.1], look: [0, 1.15, 0], fov: 32, follow: 1 },
};

const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.localClippingEnabled = true; // riders inside a World Item are cut at its rim (a material with no planes: unchanged)
renderer.setSize(W, H, false);
const camera = new THREE.PerspectiveCamera(45, W / H, 0.05, 100);
const CARD_GEO = new THREE.PlaneGeometry(CARD_W, CARD_H).translate(0, CARD_H / 2 - CARD_H * (1 - FEET_Y / CH), 0);
const DOG_GEO = new THREE.PlaneGeometry(DOG_CARD_W, DOG_CARD_H).translate(0, DOG_CARD_H / 2 - DOG_CARD_H * (1 - DOG_FEET / DH), 0);

let data = null, scene = null;
// weather (weather.js): fog bands are planes behind the cast; rain, snow, wind, tint, flashes and lightning are a 2D
// overlay drawn over the rendered frame by a second, flat pass
const wcv = Object.assign(document.createElement("canvas"), { width: W, height: H }), wg = wcv.getContext("2d");
const wtex = new THREE.CanvasTexture(wcv);
wtex.colorSpace = THREE.SRGBColorSpace;
const overlay = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
  new THREE.MeshBasicMaterial({ map: wtex, transparent: true, depthTest: false, depthWrite: false })));
const flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
// back weather layer (rain behind the cast): a half-resolution canvas on a camera-locked quad, drawn after the set and
// fog but before the cast cards (renderOrder), never depth tested, so it covers the whole frame behind the cast
const BACK_K = STYLE.rain.back.scale;
const bcv = Object.assign(document.createElement("canvas"), { width: W * BACK_K, height: H * BACK_K }), bg = bcv.getContext("2d");
const btex = new THREE.CanvasTexture(bcv);
btex.colorSpace = THREE.SRGBColorSpace;
const backMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ map: btex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
backMesh.renderOrder = 0.7; // over the set (opaque) and fog bands (0.5), under the cards (1)
backMesh.frustumCulled = false;
backMesh.position.z = -1;
camera.add(backMesh);
const FOG = { z: -1.05, y: 1.5, w: 40, h: 3.2, tile: 8 }; // behind the front row and back row (z -0.9), before the crowd
let fogTex = null, fadeByShot = new Map();
const itemCards = new Map(); // "<@item tag>:<item id>:<layer>" -> items.js card, kept for the whole part
const shotIdx = new Map(); // shot id -> index in story.shots (the previous shot's mood and poses are read by it)
const fogMeshes = [];
const sets = {}, cards = {}, hiddenByShot = new Map(), variantByShot = new Map(), extrasByShot = new Map();
let ownedProps = new Map(); // shot id -> { cast id: props held at the shot's start } (give hands props on)
const comp = Object.assign(document.createElement("canvas"), { width: W, height: H }); // wipe composite
const cg = comp.getContext("2d");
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
function grade(mood) {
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
function dofPass(group, maxPx, focus) {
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

/** soft dark ellipse texture for contact shadows (radial gradient, no randomness) */
const SHADOW_TEX = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.55, "rgba(255,255,255,0.6)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const SHADOW_GEO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
// ambient dust motes (style.js ambient.dust): one Points cloud, positions a pure function of (seed, t): each mote has a
// seeded home in the stage volume, rises DUST.rise units/s (wrapping), and sways on its own phase. Drawn over the set,
// under the cards (renderOrder 0.8), so a mote never covers a face.
const DUST_BOX = { x: [-4.5, 4.5], y: [0.05, 3.2], z: [-2, 3.5] };
const dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: SHADOW_TEX, transparent: true, depthWrite: false,
  fog: false, sizeAttenuation: true }));
dust.renderOrder = 0.8;
dust.frustumCulled = false;
let dustHome = [];
function buildDust(seed) {
  const D = STYLE.ambient?.dust, N = D?.count ?? 0, R = rng(seed, "dust"), at = ([a, b]) => a + (b - a) * R();
  dustHome = Array.from({ length: N }, () => ({ x: at(DUST_BOX.x), y: at(DUST_BOX.y), z: at(DUST_BOX.z), ph: R() * 6.2832, hz: 0.15 + R() * 0.25 }));
  dust.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  if (D) { dust.material.size = D.size; dust.material.opacity = D.alpha; dust.material.color.set(D.color); }
}
/** move the motes to time t and add them to the scene (none in rain or storm, where the weather fills the air) */
function drawDust(t, layers) {
  const D = STYLE.ambient?.dust;
  if (!D?.count || layers.length) return;
  const pos = dust.geometry.attributes.position, span = DUST_BOX.y[1] - DUST_BOX.y[0];
  dustHome.forEach((m, i) => {
    const y = DUST_BOX.y[0] + ((((m.y - DUST_BOX.y[0] + D.rise * t) % span) + span) % span);
    pos.setXYZ(i, m.x + D.sway * Math.sin(m.hz * t * 6.2832 + m.ph), y, m.z + D.sway * Math.cos(m.hz * t * 4.1 + m.ph));
  });
  pos.needsUpdate = true;
  scene.add(dust);
}

// particle effects (fx3d.js): per frame two soft-point clouds, additive (fire, sparks) and ordinary (smoke), sized in
// world units so they scale with the camera; over the cards (renderOrder 1.5), never depth-tested
const fxMat = (additive) => new THREE.ShaderMaterial({
  uniforms: { map: { value: SHADOW_TEX }, k: { value: 1 } }, transparent: true, depthWrite: false, depthTest: false,
  blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  vertexShader: "attribute float size; attribute vec4 col; varying vec4 vc; uniform float k; void main(){ vc = col; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * k / -mv.z; gl_Position = projectionMatrix * mv; }",
  fragmentShader: "uniform sampler2D map; varying vec4 vc; void main(){ float a = texture2D(map, gl_PointCoord).a * vc.a; gl_FragColor = vec4(vc.rgb * (a > 0.0 ? 1.0 : 0.0), a); }",
});
const fxClouds = [true, false].map((add) => Object.assign(new THREE.Points(new THREE.BufferGeometry(), fxMat(add)), { renderOrder: 1.5, frustumCulled: false }));
// the impact ring of @fx hit: a billboard of three arcs that grows and fades over HIT.ring seconds
let ringTex; // built on first use (canvasTex is defined further down)
const ringTexture = () => (ringTex ??= canvasTex(256, (g, s) => {
  g.strokeStyle = "#ff4f8b"; g.lineWidth = 14; g.lineCap = "round";
  for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(s / 2, s / 2, s * 0.4, i * 2.094 + 0.25, i * 2.094 + 1.6); g.stroke(); }
}));
function drawRing(at, t) {
  const k = t / HIT.ring, mat = new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, opacity: 1 - k, depthTest: false, depthWrite: false, fog: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  m.position.set(...at); m.quaternion.copy(camera.quaternion); m.scale.setScalar(0.5 + 1.3 * (1 - (1 - k) ** 2)); m.renderOrder = 1.6;
  scene.add(m);
}

/** the shot's @fx effects alive at frame n: where each sits comes from its cast member / item / spot at the moment a
 *  particle is born, so a trail stays behind what moves */
/** a light and its soft glow halo for a fire or a blast at world point `at`: fire flickers, a blast flares and dies */
const GLOW = { fire: { c: [1, 0.55, 0.18], r: 2.6, size: 1.3, a: 0.1 }, explode: { c: [1, 0.7, 0.3], r: 6, size: 4, a: 0.25 }, sparks: { c: [1, 0.7, 0.3], r: 1.6, size: 0.8, a: 0.08 } };
function glowOf(kind, seed, t, at, scale, parts, lamps) {
  const G = GLOW[kind];
  if (!G) return;
  const flare = kind === "explode" ? Math.max(0, 1 - t / 0.9) : 1, fl = kind === "fire" ? 0.82 + 0.18 * Math.sin(t * 17 + seed) * Math.sin(t * 7.3 + seed * 2) : 1;
  if (flare <= 0.01) return;
  const k = flare * fl;
  parts[0].push({ x: at[0], y: at[1] + 0.25 * scale, z: at[2] + 0.05, size: G.size * scale * (0.9 + 0.2 * k), a: G.a * k, c: G.c, add: true });
  if (lamps.length < 4) lamps.push({ x: at[0], y: at[1] + 0.3, z: at[2] + 0.4, r: G.r * scale * STYLE.shade.lamp / 3.2, c: G.c.map((v) => v * 0.55 * k) });
}
function drawFx(shot, n, place2) {
  const list = data.story.effects || [], parts = [[], []], lamps = [];
  const span = shot.end_frame - shot.start_frame, FX_WARM = 4; // a continuous emitter is already running when the shot starts
  for (const it of shot.items || []) { // World Item emitters (fire, smoke, sparks, trail), in the states they name
    const def = lookup("objects", it.object);
    if (!def.emitters?.length) continue;
    const state = stateAt(it, n).state ?? def.states?.[0] ?? null, sgn = it.facing === "left" ? -1 : 1;
    def.emitters.forEach((em, ei) => {
      if (em.when && !em.when.includes(state)) return;
      const [ex, ey] = em.at ?? [0, 0.3], at = (tb) => { // tb: seconds since the emitter's t = 0 (FX_WARM before the frame n - ...)
        const f = n - (n / FPS + FX_WARM - tb) * FPS, [x, z] = itemPlace(it, Math.min(1, Math.max(0, (f - shot.start_frame) / span)), 0);
        return [x + sgn * ex, it.y + ey, z + 0.02];
      };
      for (const q of emit(em.kind, [data.story.seed, "item", it.id, ei], n / FPS + FX_WARM, { dur: Infinity, origin: at, scale: em.scale ?? 1 })) parts[q.add ? 0 : 1].push(q);
      if (em.kind === "fire") glowOf("fire", ei + it.id.length, n / FPS, at(n / FPS + FX_WARM), em.scale ?? 1, parts, lamps);
    });
  }
  const uOf = (f) => Math.min(1, Math.max(0, (f - shot.start_frame) / span));
  for (const it of shot.items || []) { // an item sound with `every` + `burst`: the effect leaves the item on the frame each cue sounds (pipeline sfx.item_clips counts the same cues from the shot's start)
    const def = lookup("objects", it.object);
    (def.sounds || []).forEach((x, si) => {
      if (!x.every || !x.burst) return;
      const s0 = shot.start_frame / FPS, now = n / FPS, tail = tailOf(x.burst) + 0.3;
      for (let k = Math.max(0, Math.floor((now - s0 - tail) / x.every)); k <= Math.floor((now - s0) / x.every); k++) {
        const cue = s0 + k * x.every, cf = Math.round(cue * FPS);
        if (cf >= shot.end_frame || (x.when && !x.when.includes(stateAt(it, cf).state ?? def.states?.[0] ?? null))) continue;
        const t = now - cue, [px, pz] = itemPlace(it, uOf(cf), 0), origin = () => [px, it.y + ANCHOR_Y[x.burst], pz + 0.02];
        for (const q of emit(x.burst, [data.story.seed, "itemcue", it.id, si, k], t, { dur: Math.min(0.5, x.every), origin })) parts[q.add ? 0 : 1].push(q);
        if (GLOW[x.burst] && t >= 0 && t <= 0.4) glowOf(x.burst, k + si, t, origin(), 1, parts, lamps);
      }
    });
  }
  list.forEach((e, ei) => {
    const dur = e.frames / FPS, t = (n - e.frame) / FPS;
    if (t < 0 || t > dur + tailOf(e.kind)) return;
    const ay = ANCHOR_Y[e.kind] + (e.y || 0); // debris: y lifts the burst
    let origin = () => [e.at[0], ay, e.at[1]];
    const actor = e.on && shot.actors.find((a) => a.cast_id === e.on), item = e.on && (shot.items || []).find((i) => i.id === e.on);
    if (actor) origin = (tb) => { const [x, z] = place2(actor, uOf(e.frame + tb * FPS)); return [x, ay, z]; };
    else if (item) origin = (tb) => { const [x, z] = itemPlace(item, uOf(e.frame + tb * FPS), 0); return [x, item.y + ay, z]; };
    else if (!e.at) return;
    if (e.kind === "hit" && t < HIT.ring) drawRing(origin(0), t);
    for (const q of emit(e.kind, [data.story.seed, "fx", ei], t, { dur, origin, count: e.count ?? null, floor: e.kind === "debris" ? 0.04 : null })) parts[q.add ? 0 : 1].push(q);
    if (GLOW[e.kind] && t <= dur) glowOf(e.kind, ei, t, origin(Math.max(0, t)), 1, parts, lamps);
  });
  setLamps(lamps);
  const tan = Math.tan(camera.fov * Math.PI / 360);
  parts.forEach((ps, i) => {
    const cloud = fxClouds[i];
    if (!ps.length) return;
    const pos = new Float32Array(ps.length * 3), col = new Float32Array(ps.length * 4), size = new Float32Array(ps.length);
    ps.forEach((q, j) => { pos.set([q.x, q.y, q.z], j * 3); col.set([...q.c, q.a], j * 4); size[j] = q.size; });
    cloud.geometry.dispose();
    cloud.geometry = new THREE.BufferGeometry();
    cloud.geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    cloud.geometry.setAttribute("col", new THREE.BufferAttribute(col, 4));
    cloud.geometry.setAttribute("size", new THREE.BufferAttribute(size, 1));
    cloud.material.uniforms.k.value = H / (2 * tan);
    scene.add(cloud);
  });
  return parts[0].length + parts[1].length;
}

/** canvas texture from a 2D draw function (size x size) */
const canvasTex = (size, draw) => {
  const c = Object.assign(document.createElement("canvas"), { width: size, height: size });
  draw(c.getContext("2d"), size);
  return new THREE.CanvasTexture(c);
};
// water: a ripple ring (white, tinted by the material), and the reflection's fade: opaque at the feet (bottom of the
// card's uv), gone half way up the figure
const RIPPLE_TEX = canvasTex(128, (g, s) => { g.strokeStyle = "#fff"; g.lineWidth = 7; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 6, 0, Math.PI * 2); g.stroke(); });
const FADE_TEX = canvasTex(64, (g, s) => {
  const gr = g.createLinearGradient(0, s, 0, 0);
  gr.addColorStop(0, "#fff"); gr.addColorStop(0.45, "#000"); g.fillStyle = gr; g.fillRect(0, 0, s, s);
});

/** ripples (water or wet ground) and, on water, a fading mirror image under a standing card c at (x, z) */
function drawWater(c, x, z, yaw, t, key, water) {
  const Wt = STYLE.water, Rp = Wt.ripple, off = rng(key, "ripple")();
  c.ripples ??= Array.from({ length: Rp.rings }, () => Object.assign(new THREE.Mesh(SHADOW_GEO,
    new THREE.MeshBasicMaterial({ map: RIPPLE_TEX, color: Rp.color, transparent: true, depthWrite: false })), { renderOrder: 0.6 }));
  c.ripples.forEach((m, i) => {
    const ph = (((t / Rp.period + off + i / Rp.rings) % 1) + 1) % 1, w = lerp(Rp.from, Rp.to, ph);
    m.position.set(x, SHADOW.y + 0.003, z);
    m.scale.set(w, 1, w);
    m.material.opacity = Rp.alpha * (1 - ph) * (water ? 1 : Wt.wetRipple);
    scene.add(m);
  });
  if (!water) return;
  // the card's own texture, flipped about the feet; drawn over the water (no depth test: the floor would hide it)
  c.reflect ??= Object.assign(new THREE.Mesh(c.mesh.geometry, new THREE.MeshBasicMaterial({ map: c.tex, alphaMap: FADE_TEX,
    transparent: true, opacity: Wt.reflection.alpha, depthWrite: false, depthTest: false, side: THREE.DoubleSide })), { renderOrder: 0.6 });
  c.reflect.position.set(x, 0, z);
  c.reflect.rotation.set(0, yaw, 0);
  c.reflect.scale.set(1, -1, 1);
  scene.add(c.reflect);
}

function card(id, geo = CARD_GEO, w = CW, h = CH) {
  if (!cards[id]) {
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, depthWrite: false }));
    mesh.renderOrder = 1; // after its shadow
    const shadow = new THREE.Mesh(SHADOW_GEO, new THREE.MeshBasicMaterial({
      map: SHADOW_TEX, color: STYLE.light.shadow, transparent: true, opacity: SHADOW.opacity, depthWrite: false })); // cool, never black
    cards[id] = { cv, tex, mesh, shadow };
  }
  return cards[id];
}

const NO_COSTUME = { headwear: { kind: "none" }, legwear: { kind: "none" }, props: [], default_expression: "neutral" };
/** cast entry with every v3 field; older files read the same as the pipeline migrates them: a v1 entry
 *  (outfit_color) is a plain top in that colour, a v2 single prop becomes the props list */
const castOf = (id, look) => {
  const c = data.series.cast.find((c) => c.id === id) || { id, outfit_color: "#888888", eyes: "dots" };
  const props = c.props || (c.prop && c.prop.kind !== "none" ? [c.prop] : []);
  const base = { ...NO_COSTUME, top: { style: "plain", color: c.outfit_color }, ...c, props };
  // a named look (@look) replaces only the fields it sets
  const L = look && c.looks?.[look];
  return L ? { ...base, ...Object.fromEntries(Object.entries(L).filter(([, v]) => v != null)) } : base;
};
/** story expression "neutral" means the cast member's default expression (in its current look) */
const expressionOf = (id, e, look) => (!e || e === "neutral" ? castOf(id, look).default_expression : e);
/** an actor's face at frame n: its expression, or the last of its in-shot face changes (faces) reached by then */
const faceAt = (a, n) => (a.faces || []).reduce((e, f) => (f.frame <= n ? f.expression : e), a.expression);
/** drawStickman face options at shot frame kf: the expression, and while a change inside the shot eases in
 *  (style.js stickman.life.faceEase frames) the one before it and how far along (faceFrom, faceK 0..1) */
function faceOf(a, kf) {
  const E = STYLE.stickman.life.faceEase, fs = (a.faces || []).filter((f) => f.frame <= kf), ch = fs.at(-1);
  const expression = expressionOf(a.cast_id, faceAt(a, kf), a.look);
  if (!ch || !E || kf - ch.frame + 1 >= E) return { expression };
  const before = fs.length > 1 ? fs.at(-2).expression : a.expression;
  return { expression, faceFrom: expressionOf(a.cast_id, before, a.look), faceK: (kf - ch.frame + 1) / E };
}
const charSeed = (id) => `${data.series.slug}:${id}`; // same look in every part and on the cast sheet

/** eyelid 0 | 0.5 | 1 at frame f (style.js stickman.life.blink): seeded gaps per key. turn [i, N]: named cast member i
 *  of N starts blinks only in its own blink.slot-frame slots (slot index mod N = i), so no two ever blink together;
 *  extras pass none (a seeded phase is enough at their size). */
function lidAt(f, key, turn = null) {
  const B = STYLE.stickman.life.blink, R = rng(key, "blink");
  if (!B.gap[1]) return 0;
  const gap = () => Math.max(LID.length, Math.round(FPS * (B.gap[0] + R() * (B.gap[1] - B.gap[0]))));
  const align = (s) => { // the first of this member's slot starts at or after s
    if (!turn || turn[1] < 2 || !B.slot) return s;
    const q = Math.ceil(s / B.slot);
    return (q + ((((turn[0] - q) % turn[1]) + turn[1]) % turn[1])) * B.slot;
  };
  let s = align(-Math.floor(FPS * B.gap[1] * R()));
  while (s <= f) {
    if (f - s < LID.length) return LID[f - s];
    s = align(s + gap());
  }
  return 0;
}

function shotWords(shot) {
  const ph = data.phrases.phrases, [a, b] = shot.phrase_range;
  return data.phrases.words.slice(ph[a].word_start, ph[b].word_end + 1);
}

let mouth = new Float32Array(0); // per-frame mouth opening for the whole part (motion.js), built in setup

/** drawStickman options for cast member id (look from series.json), merged over the per-frame options o */
function figure(id, o) {
  const cast = castOf(id, o.look);
  const { top, headwear, legwear, props, eyes, headless = false, hair, facial_hair, footwear, back, accessory, face, flame, flame_color } = cast;
  return { seed: charSeed(id), color: top.color, top, headwear, legwear, props, eyes, headless, flame, flame_color, // flame: creatures only
    hair, facial_hair, footwear, back, accessory, face, // wardrobe slots (wardrobe.js); a look's "none" takes one off
    creature: creatureOf(id), build: bodyOf(id).build, ...o };
}

/** the cast member's body definition (creatures.js): every cast member has one, default human. A legacy "stickman"
 *  body is the human. */
const bodyOf = (id) => { const b = castOf(id).body; return creature(!b || b === "stickman" ? "human" : b); };
/** the cast member's drawn creature (creatures.js drawCreature), or null for a humanoid (drawStickman with its build) */
const creatureOf = (id) => { const d = bodyOf(id); return d.rig === "humanoid" ? null : d; };
/** a creature that sits down for lie / collapse (every rig but biped, which lies down like a stickman) */
const sits = (id) => creatureOf(id)?.rig !== undefined && creatureOf(id).rig !== "biped";
/** world units a non-wide camera comes down to frame a subject shorter than the default human at its own height */
const creatureDrop = (id) => {
  const d = creatureOf(id), top = d ? creatureSize(d).top : figurePx(bodyOf(id).build);
  return Math.max(0, (CARD_H * (FIGURE_PX - top)) / CH * 0.85);
};
const CREATURE_GEO = new THREE.PlaneGeometry(CARD_W * (CRW / CW), CARD_H).translate(0, CARD_H / 2 - CARD_H * (1 - FEET_Y / CH), 0);
// a ridden creature (@ride): the same card with RIDE.room px of headroom on top for the rider
const RIDDEN_H = CARD_H * (CH + RIDE.room) / CH;
const RIDDEN_GEO = new THREE.PlaneGeometry(CARD_W * (CRW / CW), RIDDEN_H)
  .translate(0, RIDDEN_H / 2 - RIDDEN_H * (1 - (FEET_Y + RIDE.room) / (CH + RIDE.room)), 0);
/** px from the ground to the top of a mounted pair: the mount's back plus the rider from the hip up */
const mountedTop = (mountId, riderId) => -creatureAnchors(creatureOf(mountId)).back[0][1][1] - RIDE.sink
  + figurePx(bodyOf(riderId).build) - (FEET_Y - hipPx(bodyOf(riderId).build));

/** @fx dust | debris | explode on <cast> leaves them dusty from that frame to the part's end: 0 clean .. 1 filthy (two hits).
 *  A pure function of (story, frame), so any frame renders alone. */
const DIRTIES = new Set(["dust", "debris", "explode"]);
const dirtOf = (id, n) => Math.min(1, 0.5 * (data.story.effects || []).filter((e) => e.on === id && e.frame <= n && DIRTIES.has(e.kind)).length);

/** dust on a drawn card: a tan haze up the legs and seeded smudges on the body, only where the card is already drawn
 *  (source-atop: ink and fill take the dirt, the transparent card does not) */
function dirtStains(cv, id, k) {
  const g = cv.getContext("2d"), R = rng(data.story.seed, "dirt", id), top = FEET_Y - FIGURE_PX;
  g.save();
  g.globalCompositeOperation = "source-atop";
  const haze = g.createLinearGradient(0, FEET_Y, 0, FEET_Y - 0.4 * FIGURE_PX);
  haze.addColorStop(0, `rgba(150,118,76,${0.6 * k})`); haze.addColorStop(1, "rgba(150,118,76,0)");
  g.fillStyle = haze; g.fillRect(0, FEET_Y - 0.4 * FIGURE_PX, cv.width, 0.4 * FIGURE_PX + 24);
  for (let i = 0, n = Math.round(16 * k); i < n; i++) {
    const x = cv.width / 2 + (R() - 0.5) * 0.34 * FIGURE_PX, y = top + (0.1 + 0.9 * R() ** 0.8) * FIGURE_PX, r = (0.012 + 0.03 * R()) * FIGURE_PX;
    g.globalAlpha = (0.35 + 0.4 * R()) * k; g.fillStyle = R() < 0.3 ? "#4a3a2a" : "#a88a5c";
    g.beginPath(); g.ellipse(x, y, r * (1 + R()), r, R() * 3, 0, 7); g.fill();
  }
  g.restore();
}

/** @fx build <kind>: the set's roads and scenery of that kind are hidden until the effect's frame, then come in one by one over
 *  its length (a road draws itself along its length; a prop pops up from its own spot), in the order the set lists them.
 *  A pure function of (story, frame); props are scaled about their own spot, so a travel shot (scrolling props) is left alone. */
const POP_FRAMES = 10, easeBack = (u) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;
function applyBuilds(group, shot, n) {
  const list = group.userData.buildable, builds = (data.story.builds || []).filter((b) => b.set === shot.set);
  if (!list || !builds.length || shot.travel) return;
  const pieces = group.userData.pieces, seen = {};
  for (const it of list) {
    const e = builds.find((b) => b.kind === it.kind), peers = list.filter((x) => x.kind === it.kind);
    if (!e) continue;
    const i = (seen[it.kind] = (seen[it.kind] ?? -1) + 1), N = peers.length;
    const meshes = it.piece == null ? it.meshes : pieces.get(it.piece).meshes;
    if (it.kind === "road") {
      const k = Math.min(1, Math.max(0, (n - e.frame) / e.frames)), idx = meshes[0].geometry.index.count;
      meshes[0].geometry.setDrawRange(0, Math.floor((idx / 6) * k) * 6); meshes[0].visible = k > 0;
      continue;
    }
    const start = e.frame + (i / N) * Math.max(0, e.frames - POP_FRAMES), k = n < start ? 0 : easeBack(Math.min(1, (n - start) / POP_FRAMES));
    for (const m of meshes) {
      const b0 = (m.userData.b0 ??= { p: m.position.clone(), s: m.scale.clone() });
      m.visible = m.visible && k > 0;
      m.position.set(it.at[0] + (b0.p.x - it.at[0]) * k, b0.p.y * k, it.at[1] + (b0.p.z - it.at[1]) * k);
      m.scale.copy(b0.s).multiplyScalar(Math.max(k, 0.0001));
    }
  }
}

function drawCard(id, o, rim = false) {
  const d = creatureOf(id), ridden = d && o.rider;
  const c = ridden ? card(`${id}:ridden`, RIDDEN_GEO, CRW, CH + RIDE.room) : d ? card(id, CREATURE_GEO, CRW, CH) : card(id);
  if (ridden) card(id, CREATURE_GEO, CRW, CH); // its shadow lives on the plain card
  if (d) drawCreature(c.cv, d, { ...figure(id, o), room: ridden ? RIDE.room : 0 }); else drawStickman(c.cv, figure(id, o));
  if (o.dirt) dirtStains(c.cv, id, o.dirt);
  if (rim && STYLE.light.form) rimLight(c.cv, o.px || 1, STYLE.light.form, -1); // the shaded side: a figure reads as a rounded body, not a cut-out
  if (rim && STYLE.light.rim) rimLight(c.cv, o.px || 1); // off by default (the "painted" preset turns it on)
  c.tex.needsUpdate = true;
  return c.mesh;
}

const rimCv = document.createElement("canvas"), rg = rimCv.getContext("2d");
/** warm key-light rim (style.js light.rim) on the right of a drawn card: the band of the silhouette lying between
 *  `inset` and `inset + width` (screen px) of its right edge, so the ink outline itself stays ink */
function rimLight(cv, px, R = STYLE.light.rim, side = 1) { // side -1: the same band on the left edge
  const inner = R.inset, outer = inner + R.width / px;
  rimCv.width = cv.width; rimCv.height = cv.height; // also clears it
  rg.drawImage(cv, 0, 0);
  rg.globalCompositeOperation = "destination-out"; rg.drawImage(cv, -outer * side, 0); // within `outer` of the edge
  rg.globalCompositeOperation = "destination-in"; rg.drawImage(cv, -inner * side, 0);  // ... but past the outline
  rg.globalCompositeOperation = "source-in"; rg.fillStyle = R.color; rg.fillRect(0, 0, rimCv.width, rimCv.height);
  rg.globalCompositeOperation = "source-over";
  const g = cv.getContext("2d");
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = R.alpha; g.drawImage(rimCv, 0, 0); g.restore();
}

/** a card item drawn from its own shapes (canvas px, y down, the base point at 0, 0; the card is 1024 px square and `size` world
 *  units): where the drawing's middle is (dx sideways, cy up) and the distance scale k that makes it fill `fill` of the frame's
 *  shorter side at this angle's distance and field of view. null for a built-in drawing or a 3D item (the card's own framing) */
function drawnFit(def, angle, fill) {
  const shapes = def?.look === "card" && !def.draw ? def.shapes : null, A = ANGLES[angle];
  if (!shapes?.length || !A) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of shapes) {
    const rx = s.r || 0, ry = s.shape === "ellipse" ? s.ry : rx;
    for (const [px, py] of s.pts) { x0 = Math.min(x0, px - rx); x1 = Math.max(x1, px + rx); y0 = Math.min(y0, py - ry); y1 = Math.max(y1, py + ry); }
  }
  const unit = (def.size || 1) / 1024, bw = (x1 - x0) * unit, bh = (y1 - y0) * unit;
  const dist = Math.hypot(A.pos[0] - A.look[0], A.pos[1] - A.look[1], A.pos[2] - A.look[2]);
  const visH = 2 * dist * Math.tan((A.fov * Math.PI) / 360), visW = visH * (W / H);
  return { dx: ((x0 + x1) / 2) * unit, cy: (-(y0 + y1) / 2) * unit, k: Math.min(4, Math.max(0.15, bh / (fill * visH), bw / (fill * visW))) };
}

/** where @cam on <id> looks at shot fraction u: { x, y (null: the angle's own height), z, k (the angle's distance scale) }, or
 *  null when the id isn't in the shot (the usual framing then): a cast member, an @item tag, or the herd / crowd extras */
function targetOf(shot, on, u, placeAt2) {
  const a = shot.actors.find((b) => b.cast_id === on);
  if (a) { const [x, z] = placeAt2(a, u); return { x, y: null, z, k: 1 }; }
  const it = (shot.items || []).find((i) => i.id === on);
  if (it) {
    const def = lookup("objects", it.object), size = def?.size || 1, [x, z] = itemPlace(it, u, 0);
    const fit = drawnFit(def, shot.camera.angle, shot.camera.alone ? 0.8 : 0.6); // own shapes: frame what is drawn, not the card around it
    const veh = { x, z, sgn: it.facing === "left" ? -1 : 1, size, base: it.y, seat: def?.seats?.[0] }; // @cam mount rides this
    if (fit) return { x: x + fit.dx * veh.sgn, y: it.y + fit.cy, z, k: fit.k, veh };
    return { x, y: it.y + 0.45 * size, z, k: Math.min(3, Math.max(0.5, size)), veh };
  }
  const group = (shot.extras || []).filter((e) => e.kind === on);
  if (!group.length) return null;
  const xs = group.map((e) => lerp(e.start_pos[0], (e.end_pos || e.start_pos)[0], u)), zs = group.map((e) => lerp(e.start_pos[1], (e.end_pos || e.start_pos)[1], u));
  const mid = (v) => (Math.min(...v) + Math.max(...v)) / 2;
  return { x: Math.max(-2.4, Math.min(2.4, mid(xs))), y: on === "herd" ? 0.7 : 1.1, z: mid(zs), // a herd running in from off stage: look at the stage's edge, never at empty field
     k: Math.min(3.5, Math.max(1.4, (Math.max(...xs) - Math.min(...xs)) / 3)) };
}

/** the fog of a bird's-eye climb: its near and far pushed out (the set's own fog counts from the camera), and its colour tinted toward the
 *  ground's (t 0..1, up to `tint`) so the far ground fades into more ground, never into the sky colour: land to the horizon, mountains
 *  standing on it (tint 1: the world climb, fully; 0.7 for a plain ascend, which keeps a hint of haze) */
function climbFog(group, near, far, t, tint = 0.7) {
  const base = group?.userData.fog;
  if (!base) return;
  const c = new THREE.Color(base.color);
  if (group.userData.ground) c.lerp(new THREE.Color(group.userData.ground), tint * Math.min(1, t));
  scene.fog = new THREE.Fog(c, base.near + near, base.far + far);
}

/** xs: x of every actor at the start and end of the shot. Wide centres on all of them and backs off until the
 *  whole cast fits for the entire shot, including where the move ends (push-in reach, truck shift). */
/** @cam on <item> mount front | behind: the camera rides the vehicle item v (x, z, facing sgn, size, base height, first seat).
 *  front: just ahead of the bonnet and low, looking back at the driver, the road converging behind the car (the set's road
 *  runs along x). behind: over the rear, looking down the road ahead. The look point is the driver's head (seat) or the
 *  middle of the item. */
function mountPose(v, side) {
  const sx = v.seat ? v.sgn * v.seat[0] : 0, head = v.base + (v.seat ? v.seat[1] + 0.5 : 0.55 * v.size), d = Math.max(1.5, 1.7 * v.size);
  if (side === "front") return { pos: [v.x + v.sgn * d, v.base + 0.3 * v.size + 0.2, v.z + 0.1], look: [v.x + sx, head, v.z] };
  return { pos: [v.x + sx - v.sgn * 0.9 * d, head + 0.45 * v.size, v.z], look: [v.x + sx + v.sgn * 6, head - 0.15 * v.size, v.z] };
}

function shotCamera(shot, sx, xs, u, drop = 0, punch = 0, tgt = null, sz = 0) {
  const A = ANGLES[shot.camera.angle] || ANGLES.medium;
  let pos, look, far = 100; // far: the clip distance; a bird's-eye climb pushes it out with the fog
  const T = tgt && !shot.camera.path ? tgt(u) : null; // @cam on: the object of attention, where it is at u
  // chase (travel shot with dogs): every angle fits actors + pack like wide, at the angle's own camera height
  const wide = shot.camera.angle === "wide", chase = !!(shot.travel && shot.animals?.length);
  const C = STYLE.camera, M = C.move; // move sizes at speed 1 (style.js camera.move)
  if (T?.veh && shot.camera.mount) {
    ({ pos, look } = mountPose(T.veh, shot.camera.mount)); // @cam on <item> mount: riding the vehicle
  } else if (T) {
    ({ pos, look } = onTarget(A, T)); // the angle's framing, on the target instead of the speaker
  } else if ((wide || chase) && xs.length) {
    // outdoor wides (style.js camera.wide): lower and closer, the cast filling the middle third; indoor as before
    const Wd = setKind(shot.set) === "outdoor" ? C.wide : WIDE;
    const lo = Math.min(...xs), hi = Math.max(...xs), cx = (lo + hi) / 2;
    const end = shot.camera.speed, tan = Math.tan(rad(A.fov / 2)); // end = move size at u = 1
    // margin: never under a body's own width plus a wide hat's brim (HAT_PAD), or an actor at the edge of a
    // spread-out cast is cut
    const width = hi - lo + Math.max(Wd.margin, BODY_CARD_W + HAT_PAD) + (shot.camera.move.startsWith("truck") ? 2 * M.truck * end : 0);
    const reach = shot.camera.move === "push_in" ? 1 - M.push * end : 1;
    const fit = width / (2 * tan * (W / H)) / reach;   // whole cast inside the frame edges all shot long
    const notCloser = FIG_H / (2 * tan * Wd.maxFill); // heads and feet win over size: only ever back off
    pos = [cx, wide ? Wd.camY : A.pos[1], Math.max(fit, notCloser)]; look = [cx, wide ? Wd.lookY : A.look[1], 0];
  } else {
    const fx = sx * A.follow;
    // over the shoulder: the look point leads the subject along its facing (leading room), less in a narrow frame
    const face = { left: -1, right: 1 }[(shot.actors.find((a) => a.action !== "idle") || shot.actors[0])?.facing] || 0;
    const half = Math.abs(A.pos[2] - A.look[2]) * Math.tan(rad(A.fov / 2)) * (W / H), Sh = C.shoulder;
    const lead = shot.camera.angle === "over_shoulder" ? face * Math.min(Sh.ahead, Sh.frac * half) : 0;
    pos = [fx + A.pos[0], A.pos[1], A.pos[2]]; look = [fx + A.look[0] + lead, A.look[1], A.look[2]];
  }
  // @cam at x y z look x y z: a free camera replaces the angle's framing (the move, dutch and shake still apply)
  if (shot.camera.pos) { pos = [...shot.camera.pos]; look = [...(shot.camera.target || [pos[0], pos[1], 0])]; }
  // a lying subject: the framing comes down with it (drop: world units, 0 standing)
  if (drop && !shot.camera.pos && !T) { pos[1] = Math.max(0.3, pos[1] - drop); look[1] -= drop; }
  // the camera creeps for the whole shot (speed >= 0.05), eased in and out; a reaction close-up holds first (motion.js);
  // an @cam hold doesn't move at all
  const prog = cameraProgress(shot, u), amt = shot.camera.amount ?? 1; // @cam big / epic: the move goes amt times as far
  const k = shot.camera.speed * prog * amt, d0 = Math.hypot(pos[0] - look[0], pos[1] - look[1], pos[2] - look[2]);
  const pts = shot.camera.path; // @cam path: the camera glides through the waypoints (no preset move)
  const along = pts && (pts[0].t != null ? pathAtT(pts, prog) : pathAt(pts, prog * (pts.length - 1))); // timed points (t, ease, cut) or evenly spaced
  if (along) { pos = along.pos; look = along.look; }
  // a cutaway set: pull_out / crane_down is the reveal, from the framing to the whole slice (street, soil, tunnel, rooms)
  const cut = find("sets", shot.set)?.cutaway && (shot.camera.move === "pull_out" || shot.camera.move === "crane_down");
  if (cut) {
    const S = sliceFraming(find("sets", shot.set), A.fov, W / H), t = cameraProgress(shot, u);
    pos = pos.map((v, i) => lerp(v, [S.cx, S.cy, 0.5 + S.d][i], t)); look = look.map((v, i) => lerp(v, [S.cx, S.cy, 0.5][i], t));
  }
  else if (shot.hop && hopOf(shot) && !along) { // @go <place> map: climb to the sky over the first fifth of the trip, hold there, and over the last tenth settle into the
    // destination's own framing (the stage's framing seen from the arrival pose of the map), so `@set <to>` cuts on a matching view
    const hp = hopOf(shot), g = shot.hop.p0 + (shot.hop.p1 - shot.hop.p0) * u, sm = (x) => { const c = Math.min(1, x); return c * c * (3 - 2 * c); };
    const t = Math.min(sm(g / 0.2), sm((1 - g) / 0.1));
    if (g > 0.5) { // into the arrival frame: local = Ry(-rot) (world - T)
      const { x: tx, z: tz, rot } = hp.arrive, c = Math.cos(rot), sn = Math.sin(rot), into = ([x, y, z]) => [(x - tx) * c - (z - tz) * sn, y, (x - tx) * sn + (z - tz) * c];
      pos = into(pos); look = into(look);
    }
    const top = { pos: [hp.box.cx, hp.d * Math.sin(rad(78)), hp.box.cz + hp.d * Math.cos(rad(78))], look: [hp.box.cx, 0, hp.box.cz] };
    pos = pos.map((v, i) => lerp(v, top.pos[i], t)); look = look.map((v, i) => lerp(v, top.look[i], t));
    const gr = scene.children[0];
    climbFog(gr, hp.d * t, 2.5 * hp.d * t, t, 1);
    far += 3 * hp.d * t;
    for (const s of gr.userData.far) s.visible = pos[1] < 8;
    placeMarkers(gr.userData, t, [shot.set, shot.hop.to], hp.size / (gr.userData.flags?.children[0]?.userData.s || 1));
  }
  else if (!along) switch (shot.camera.move) {
    case "push_in": ({ pos, look } = dolly(pos, look, Math.max(0.15, 1 - M.push * k))); break;
    case "pull_out": ({ pos, look } = dolly(pos, look, 1 + M.pull * k)); break;
    case "truck_left": pos[0] -= M.truck * k; look[0] -= M.truck * k; break;
    case "truck_right": pos[0] += M.truck * k; look[0] += M.truck * k; break;
    case "crane_up": pos[1] += M.crane * k; look[1] += 0.31 * M.crane * k; break;
    case "crane_down": pos[1] = Math.max(0.2, pos[1] - M.crane * k); look[1] -= 0.25 * M.crane * k; break;
    case "ascend": case "descend": { // bird's-eye: back off and climb, the look point sinking to the ground so the camera ends looking
      // down at it; descend is the same pose run backwards (starts up there, settles into the framing), so ascend then descend with
      // the same big / epic cut together without a jump
      const wb = shot.camera.on === "world" && scene?.children[0]?.userData.worldBox; // `on world`: climb until the whole map fits
      if (wb) {
        const t = shot.camera.move === "descend" ? 1 - prog : prog, tanH = Math.tan(rad(A.fov / 2)), ph = rad(78); // 78 degrees down: the top of the frame still looks 53 down, so no sky at the top of the climb
        const d = 1.15 * Math.max(wb.hx / (tanH * (W / H)), wb.hz / tanH); // far enough for the box's width and its depth
        const top = { pos: [wb.cx, d * Math.sin(ph), wb.cz + d * Math.cos(ph)], look: [wb.cx, 0, wb.cz] };
        pos = pos.map((v, i) => lerp(v, top.pos[i], t)); look = look.map((v, i) => lerp(v, top.look[i], t));
        climbFog(scene.children[0], d * t, 2.5 * d * t, t, 1); // fog and the clip distance reach past the map from up there
        far += 3 * d * t;
        for (const s of scene.children[0].userData.far) s.visible = pos[1] < 8; // the sky card would wall off the places behind it
        placeMarkers(scene.children[0].userData, t);
        break;
      }
      const kk = shot.camera.move === "descend" ? shot.camera.speed * amt - k : k;
      pos[1] += M.ascend * kk; pos[2] += 0.67 * M.ascend * kk; look[1] *= 1 - Math.min(1, 4 * kk);
      climbFog(scene?.children[0], M.ascend * kk, 1.7 * M.ascend * kk, 4 * kk); // fog counts from the camera: push it out by the climb, or the ground hazes to nothing
      far += 2 * M.ascend * kk;
      const set = scene?.children[0]?.userData; // a world's bird's-eye: the sky card would wall off the places behind it
      if (set?.neighbours) for (const m of set.far) m.visible = M.ascend * kk < 8;
      break;
    }
    case "orbit_left": case "orbit_right": { // arc around the framed point (look), keeping distance and height; left = the camera drifts to screen left
      const a = rad(Math.min(M.orbitMax * Math.max(1, amt), M.orbit * k)) * (shot.camera.move === "orbit_left" ? 1 : -1);
      // pivot on the subject's own depth (a seated subject at a desk 2.4 back swung out of frame when it pivoted at z 0): the rig turns rigidly about it
      for (const v of [pos, look]) {
        const dx = v[0] - look[0], dz = v[2] - sz;
        v[0] = look[0] + dx * Math.cos(a) - dz * Math.sin(a); v[2] = sz + dx * Math.sin(a) + dz * Math.cos(a);
      }
      break;
    }
  }
  const att = attentionAt(shot, u, (it, uu) => itemPlace(it, uu, 0), W / H); // a far-flying item: ride it, then come back
  if (att?.w) { pos = pos.map((v, i) => lerp(v, att.pos[i], att.w)); look = look.map((v, i) => lerp(v, att.focus[i], att.w)); }
  if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
  camera.position.set(...pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(...look);
  // a twist shot's roll; else an @cam dutch angle (glides in like the roll on a twist shot, else tilted from frame 0);
  // else the optional slight seeded horizon tilt (style.js camera.tilt degrees, capped at 2)
  const tilt = Math.min(2, C.tilt) * (2 * rng(data.story.seed, shot.id, "tilt")() - 1), dutch = shot.camera.dutch_deg;
  camera.rotateZ(rad(shot.camera.roll_deg ? shot.camera.roll_deg * glide(u / 0.4)
    : dutch ? dutch * (shot.twist ? glide(u / 0.4) : 1) : tilt));
  let fov0 = along?.fov ?? shot.camera.fov ?? A.fov; // a free camera's (or a path's) own field of view
  if (shot.camera.fov_to) fov0 = lerp(fov0, shot.camera.fov_to, prog); // @cam zoom: the lens eases to it
  if (shot.camera.vertigo) fov0 = vertigoFov(fov0, d0, Math.hypot(pos[0] - look[0], pos[1] - look[1], pos[2] - look[2])); // dolly zoom
  setFov(lerp(fov0, att?.fov ?? fov0, att?.w ?? 0) + punch);
}

const clampByShot = new Map(); // shot id -> clamped speed (fastClamp), or null when the shot's own speed fits
const PLANNER_MAX_SPEED = 0.35;  // the shot planner's top move speed (pipeline shots.SPEED): keep in step

/** an @cam fast truck / crane may carry the cast out of frame: the fastest speed (up to the shot's own) at which every
 *  head on screen with the camera all but still (speed 0.05) is still wholly on screen at the move's end (headRect:
 *  a close-up never shows the feet, so heads are what a sideways or vertical move must keep), found once per shot by
 *  bisection. Sets the shot (use: (s) => reassigns drawShot's shot, so camAt sees it) and returns a log note, or
 *  null when nothing is clamped. */
function fastClamp(shot, use, camAt, spots) {
  const C = shot.camera;
  if (!C.forced || C.speed < STYLE.camera.life.punch.fastSpeed || !/^(truck|crane)_/.test(C.move)) return null;
  const at = (speed) => ({ ...shot, camera: { ...C, speed } });
  if (!clampByShot.has(shot.id)) {
    const inside = (r) => r[0] >= -1 && r[2] <= 1 && r[1] >= -1 && r[3] <= 1;
    const heads = (speed) => { use(at(speed)); camAt(1); camera.updateMatrixWorld(); return spots().map(([x, z]) => inside(headRect(x, z))); };
    const shown = heads(0.05), fits = (speed) => heads(speed).every((ok, i) => ok || !shown[i]);
    let best = null;
    if (shown.some(Boolean) && !fits(C.speed)) {
      let lo = 0.05, hi = C.speed;
      for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
      best = Math.floor(lo * 1000) / 1000;
    }
    use(shot);
    clampByShot.set(shot.id, best);
  }
  const best = clampByShot.get(shot.id);
  if (best === null) return null;
  use(at(best));
  return `${C.move} fast ${C.speed} -> ${best} (cast kept in frame)` + (best < PLANNER_MAX_SPEED
    ? `: fast has little effect on ${C.angle} ${C.move}, try push_in/pull_out or a wider angle` : "");
}

/** fov in degrees; the projection is rebuilt only when it changes (frameSize rebuilds it for a new aspect) */
function setFov(f) {
  if (camera.fov === f) return;
  camera.fov = f;
  camera.updateProjectionMatrix();
}

let shakes = []; // shake triggers of the part (motion.js shakeTriggers), built in setup
/** per-frame camera life over shotCamera's framing (style.js camera.life): drift scaled by the angle plus trauma
 *  shake, both in the camera's own axes. A pure function of frame n: every chunk, still and the final video agree.
 *  Returns the trauma 0..1. */
function cameraLife(shot, n) {
  const L = STYLE.camera.life, D = L.drift, K = L.shake, t = n / FPS, seed = data.story.seed;
  const d = D.scale[shot.camera.angle] ?? 1, tr = trauma(t, shakes, K.decay), k = tr * tr;
  const wob = (ch, unit) => d * D[unit] * noise1(t * D.hz, seed, "drift", ch) + k * K[unit] * noise1(t * K.hz, seed, "shake", ch);
  camera.translateX(wob("x", "pos"));
  camera.translateY(wob("y", "pos"));
  camera.rotateX(rad(wob("pitch", "rot")));
  camera.rotateY(rad(wob("yaw", "rot")));
  camera.rotateZ(rad(wob("roll", "rot")));
  return tr;
}

// foreground silhouette (foreground.js): one plane, placed per shot in world space, over the cast (no depth test)
const fgTex = new Map(), fgByShot = new Map();
const fgMesh = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
  transparent: true, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide })), { renderOrder: 2, frustumCulled: false });

/** per shot, once: the foreground silhouette { kind, side, pos, quat, w, h } or null. The set decides (seeded) whether
 *  it has one and which; the shot picks the side. Placed from the mid-move camera in the outer `edge` band, top
 *  down to above the captions, `depth` of the way to the subject, so the move gives it parallax. Dropped for the shot
 *  when, at the move's start, middle or end, its inner edge would leave the band (pushed out of frame, or far into it), into the caption zone, or over the
 *  head of the subject or anyone talking. Never in travel shots (the world scrolls past). */
function foregroundFor(shot, subject, camAt, placeAt2) {
  if (fgByShot.has(shot.id)) return fgByShot.get(shot.id);
  const F = STYLE.camera.life.foreground, seed = data.story.seed, R = rng(seed, shot.set, "fg");
  const kinds = FG_KINDS[setKind(shot.set)], kind = R() < F.chance ? kinds[Math.floor(R() * kinds.length)] : null;
  let fg = null;
  if (kind && subject && !shot.travel) {
    const side = rng(seed, shot.id, "fg")() < 0.5 ? -1 : 1, capY = 1 - 2 * (F.captionTop[H] ?? 0.6); // NDC y
    camAt(1);
    const end = camera.position.clone();
    camAt(0.5); // placed from the middle of the move: the parallax drifts it half as far either way
    camera.updateMatrixWorld();
    // depth share of the way to the subject from the camera's nearest point (a push-in must not fly through it)
    const ahead = Math.max(0, end.sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3())));
    const [sx, sz] = placeAt2(subject, 0.5), far = camera.position.distanceTo(new THREE.Vector3(sx, 1, sz));
    const d = ahead + F.depth * Math.max(0.3, far - ahead);
    const hh = d * Math.tan(rad(camera.fov / 2)), hw = hh * (W / H), x0 = 1 - 2 * F.edge, x1 = 1.08, y0 = capY + 0.1, y1 = 1.08;
    const at = (x, y) => camera.localToWorld(new THREE.Vector3(side * x * hw, y * hh, -d));
    const corners = [at(x0, y0), at(x1, y0), at(x0, y1), at(x1, y1)];
    fg = { kind, side, pos: at((x0 + x1) / 2, (y0 + y1) / 2), quat: camera.quaternion.clone(), w: (x1 - x0) * hw, h: (y1 - y0) * hh };
    const heads = shot.actors.filter((a) => a === subject || a.action === "talk");
    for (const u of [0, 0.5, 1]) {
      camAt(u);
      camera.updateMatrixWorld();
      const r = rect(corners), inner = side > 0 ? r[0] : -r[2];
      const faces = heads.map((a) => growRect(headRect(...placeAt2(a, u)), 0.25));
      if (inner < 1 - 2.5 * F.edge || inner > 1 - F.edge || r[1] < capY || faces.some((f) => overlap(r, f))) { fg = null; break; }
    }
  }
  fgByShot.set(shot.id, fg);
  return fg;
}

/** add the shot's foreground silhouette to the scene (its texture drawn once per set and kind) */
function drawForeground(shot, fg) {
  if (!fg) return;
  const key = `${shot.set}:${fg.kind}`;
  if (!fgTex.has(key)) {
    const tex = new THREE.CanvasTexture(foregroundCanvas(fg.kind, rng(data.story.seed, key, "draw"), STYLE.camera.life.foreground.blur));
    tex.colorSpace = THREE.SRGBColorSpace;
    fgTex.set(key, tex);
  }
  const m = fgMesh.material;
  if (m.map !== fgTex.get(key)) { m.map = fgTex.get(key); m.needsUpdate = true; }
  m.opacity = STYLE.camera.life.foreground.alpha;
  fgMesh.position.copy(fg.pos);
  fgMesh.quaternion.copy(fg.quat);
  fgMesh.scale.set(fg.side * fg.w, fg.h, 1);
  scene.add(fgMesh);
}

/** a world's bird's-eye (t = how far the climb is, 0..1): the neighbours' sets give way to a banner at every place, which
 *  grows in as the sets drop out (t 0: all sets, no banners) */
function placeMarkers(u, t, only = null, size = 1) {
  if (!u.flags) return;
  const g = Math.min(1, Math.max(0, (t - 0.2) / 0.3)), k = g * g * (3 - 2 * g);
  for (const w of u.places) w.visible = t < 0.3;
  u.flags.visible = k > 0.01;
  for (const f of u.flags.children) { // each banner grows from its own foot; a hop shows only its two places', sized to its own map
    f.visible = !only || only.includes(f.userData.set);
    f.scale.setScalar(Math.max(k * size, 0.01));
  }
}

/** counter the group's own move for the sky card and clouds (group.userData.far): each keeps its place and facing in the frame
 *  the camera sees. The rest position is kept in userData.rest so useSet can put it back. */
function pinFar(group) {
  const { x, z } = group.position, r = group.rotation.y, c = Math.cos(r), s = Math.sin(r);
  for (const m of group.userData.far) {
    m.userData.rest ??= { p: m.position.clone(), r: m.rotation.y };
    const px = m.position.x - x, pz = m.position.z - z;
    m.position.x = px * c - pz * s; m.position.z = px * s + pz * c; m.rotation.y = m.userData.rest.r - r;
  }
}

/** the shot's set group (its prop variant is fixed for the whole run of shots on that set) in a fresh scene */
function useSet(shot) {
  const v = variantByShot.get(shot.id) ?? 0, wide = W > H, key = `${shot.set}:${v}${wide ? ":wide" : ""}`;
  if (!sets[key]) {
    sets[key] = buildSet(shot.set, data.story.seed, v, wide); // a 16:9 frame: placed items' wide spots
    const world = all("worlds").find((w) => w.places.some((p) => p.set === shot.set)); // a set in a world: the map around it
    if (world) addWorld(sets[key], world, shot.set, data.story.seed, wide);
  }
  const nb = sets[key].userData.neighbours;
  if (nb) { // travel scrolls the set in place
    nb.visible = !shot.travel || !!shot.travel.go; for (const m of sets[key].userData.far) { m.visible = true; if (m.userData.rest) { m.position.copy(m.userData.rest.p); m.rotation.y = m.userData.rest.r; } }
    placeMarkers(sets[key].userData, 0);
  }
  sets[key].visible = true; // an @cam ... alone shot hides it
  sets[key].position.set(0, 0, 0); sets[key].rotation.y = 0; // an @go shot moves the whole map: every other shot starts from the stage's own frame
  scene = new THREE.Scene();
  scene.add(sets[key]);
  scene.background = sets[key].userData.background;
  scene.fog = sets[key].userData.fog || null;
  return sets[key];
}

const png = () => renderer.domElement.toDataURL("image/png");

/** the frame size (9:16 or 16:9): the renderer, camera and every frame-sized 2D canvas. Set outlines (world.js inkH)
 *  stay in px of a 1920-tall frame, so lines keep their weight against the cast at either size. */
function frameSize(w, h) {
  if (w === W && h === H) return;
  W = w; H = h;
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  Object.assign(wcv, { width: W, height: H }); Object.assign(comp, { width: W, height: H });
  Object.assign(bcv, { width: W * BACK_K, height: H * BACK_K });
  wtex.dispose(); btex.dispose(); // re-allocated at the new size on next upload
}

window.setup = (d) => {
  usePreset(d.series?.style?.preset); // first: a bad preset name fails the job before anything is built
  frameSize(d.story.width ?? 1080, d.story.height ?? 1920);
  data = d; hiddenByShot.clear(); variantByShot.clear(); extrasByShot.clear(); fgByShot.clear(); clampByShot.clear(); itemCards.clear();
  for (const t of fgTex.values()) t.dispose();
  fgTex.clear();
  shakes = shakeTriggers(d.story);
  shotIdx.clear(); (d.story.shots || []).forEach((s, i) => shotIdx.set(s.id, i));
  buildDust(d.story.seed);
  fadeByShot = fadePlan(d.story.shots || []);
  fogTex?.dispose(); fogTex = null;
  setLibrary(d); // library/{props,sets,creatures,actions}.json: every custom item, one registry (library.js)
  ownedProps = propsByShot(d.story.shots || [], Object.fromEntries((d.series.cast || []).map((c) => [c.id, castOf(c.id).props])),
    (id, look) => castOf(id, look).props,
    (it) => lookup("objects", it.object).prop ?? null);
  mouth = d.phrases ? mouthCurve(mouthCycles(d.phrases.words, d.phrases.phrases), d.story.duration_frames) : mouth;
  for (const k of Object.keys(sets)) delete sets[k];
  let runStart = null; // variant = hash(set, first shot id of the run): props never jump between cuts on one set
  (d.story.shots || []).forEach((s, i, all) => {
    if (i === 0 || all[i - 1].set !== s.set) runStart = s.id;
    variantByShot.set(s.id, setVariant(s.set, runStart, VARIANTS[s.set] || 1));
  });
};

const placeAt = (a, u) => {
  const e = a.end_pos || a.start_pos, k = a.approach ? Math.min(1, u / a.approach) : u; // an approach walk ends early
  const x = lerp(a.start_pos[0], e[0], k), z = lerp(a.start_pos[1], e[1], k);
  return [x, a.behind?.length ? z + passBehind(a.behind, x) : z]; // passing behind actors in its way
};

/** screen rect [x0, y0, x1, y1] (NDC) of world points */
function rect(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) {
    const q = p.clone().project(camera);
    x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
  }
  return [x0, y0, x1, y1];
}
const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** prop pieces to hide for a non-wide shot: any whose screen box overlaps the subject's card (+ margin) at the
 *  shot's start, middle or end. Decided once per shot, so nothing pops in or out mid-shot. */
function hiddenFor(shot, subject, span, group) {
  if (hiddenByShot.has(shot.id)) return hiddenByShot.get(shot.id);
  const hidden = new Set(), pieces = group.userData.pieces;
  if (subject && shot.camera.angle !== "wide") {
    const bottom = -CARD_H * (1 - FEET_Y / CH);
    for (const u of [0, 0.5, 1]) {
      const [x, z] = placeAt(subject, u);
      shotCamera(shot, x, span, u);
      camera.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
      const c = new THREE.Vector3(x, 0, z), pts = [];
      for (const sx of [-1, 1]) for (const y of [bottom, bottom + CARD_H]) {
        pts.push(c.clone().addScaledVector(right, (sx * BODY_CARD_W) / 2).setY(y));
      }
      const r = rect(pts), mx = (r[2] - r[0]) * SUBJECT_MARGIN, my = (r[3] - r[1]) * SUBJECT_MARGIN;
      const card = [r[0] - mx, r[1] - my, r[2] + mx, r[3] + my];
      for (const [id, pc] of pieces) {
        if (hidden.has(id)) continue;
        const { min, max } = pc.box, corners = [];
        for (const X of [min.x, max.x]) for (const Y of [min.y, max.y]) for (const Z of [min.z, max.z]) corners.push(new THREE.Vector3(X, Y, Z));
        if (overlap(card, rect(corners))) hidden.add(id);
      }
    }
  }
  hiddenByShot.set(shot.id, hidden);
  return hidden;
}

/** the cut into shot `to`: an @transition (kind, frames), else the marker wipe where the set changes, else null (a hard cut).
 *  half: how many frames the blend reaches into each shot */
function cutInto(to, from) {
  if (to.transition) return { kind: to.transition.kind, half: Math.ceil(to.transition.frames / 2) };
  return from && from.set !== to.set ? { kind: "wipe", half: WIPE.half } : null;
}

/** transition covering frame n of shot i, or null: { from, to, p, kind } with p in (0, 1], 1 = the new shot fully shown */
function wipeAt(i, n) {
  const sh = data.story.shots, s = sh[i];
  let from, to, cut;
  if (sh[i + 1] && (cut = cutInto(sh[i + 1], s)) && s.end_frame - n <= cut.half) [from, to] = [s, sh[i + 1]];
  else if (sh[i - 1] && (cut = cutInto(s, sh[i - 1])) && n - s.start_frame < cut.half) [from, to] = [sh[i - 1], s];
  else return null;
  return { from, to, kind: cut.kind, p: (n - (to.start_frame - cut.half) + 1) / (2 * cut.half) };
}

let fromCv = null;
/** @transition looks, a pure function of (shot pair, frame): the old shot is copied aside, the new one is in the WebGL canvas */
function blend(w, n) {
  fromCv ??= Object.assign(document.createElement("canvas"), { width: W, height: H });
  const fg = fromCv.getContext("2d");
  drawShot(w.from, n);
  fg.clearRect(0, 0, W, H); fg.drawImage(canvas, 0, 0);
  const info = drawShot(w.to, n);
  const e = glide(w.p), mid = Math.sin(Math.PI * e), R = rng(data.story.seed, "trans", w.to.id, n);
  cg.save();
  cg.clearRect(0, 0, W, H);
  switch (w.kind) {
    case "dissolve": case "smear": // smear: the cross-fade through a blur (a time jump)
      if (w.kind === "smear") cg.filter = `blur(${(28 * mid).toFixed(1)}px)`;
      cg.drawImage(fromCv, 0, 0); cg.globalAlpha = e; cg.drawImage(canvas, 0, 0);
      break;
    case "flash": case "redflash": // through white (redflash: an anime-red glare): the old shot to a peak, the new one from it
      cg.drawImage(e < 0.5 ? fromCv : canvas, 0, 0);
      cg.globalAlpha = Math.min(1, 1.25 * (1 - Math.abs(2 * e - 1))); cg.fillStyle = w.kind === "redflash" ? "#e01020" : "#fff"; cg.fillRect(0, 0, W, H);
      break;
    case "zoom": { // a dive through the old shot into the new one: the old swells about the centre as it fades, the new one settles in from
      // a close framing (a push into a tabletop map that lands on the world below it)
      const at = (s) => [W / 2 - (W * s) / 2, H / 2 - (H * s) / 2, W * s, H * s];
      cg.filter = `blur(${(16 * mid).toFixed(1)}px)`;
      cg.drawImage(fromCv, ...at(1 + 1.6 * e));
      cg.globalAlpha = e; cg.drawImage(canvas, ...at(1 + 0.9 * (1 - e)));
      break;
    }
    case "whip": // both shots slide left, blurred at the middle
      cg.filter = `blur(${(36 * mid).toFixed(1)}px)`;
      cg.drawImage(fromCv, -e * W, 0); cg.drawImage(canvas, (1 - e) * W, 0);
      break;
    case "glitch": { // bands switch to the new shot one by one, torn sideways, with colour bars
      const band = Math.round(H / 48);
      for (let y = 0; y < H; y += band) {
        const src = e > 0.08 + 0.84 * R() ? canvas : fromCv, dx = (R() - 0.5) * 2 * 90 * mid;
        cg.drawImage(src, 0, y, W, band, dx, y, W, band);
      }
      for (let k = 0; k < 7; k++) {
        cg.globalAlpha = 0.35 * mid; cg.fillStyle = k % 2 ? "#ff2a6d" : "#00e5ff";
        cg.fillRect(R() * W * 0.5, R() * H, W * (0.2 + 0.6 * R()), 4 + 14 * R());
      }
      break;
    }
  }
  cg.restore();
  return info;
}

/** marker stroke edge: x per y sample for this wipe, ragged but the same shape on every frame of it */
function strokeEdge(w) {
  const R = rng(data.story.seed, "wipe", w.to.id), a = R() * 6.28, b = R() * 6.28, pts = [];
  const M = WIPE.tilt / 2 + WIPE.band / 2 + 70, lead = -M + w.p * (W + 2 * M); // p 0 / 1: stroke fully off left / right
  for (let y = -40; y <= H + 40; y += 32) {
    const v = y / H;
    pts.push([lead + WIPE.tilt * (0.5 - v) + 34 * Math.sin(6 * v + a) + 18 * Math.sin(17 * v + b) + R() * 10, y]);
  }
  return pts;
}

/** both sets: old shot in the WebGL canvas -> composite, then the new shot revealed left of the stroke */
function composite(w, n) {
  if (w.kind !== "wipe") return blend(w, n);
  drawShot(w.from, n);
  cg.drawImage(canvas, 0, 0);
  const info = drawShot(w.to, n);
  const pts = strokeEdge(w), line = (dx) => { cg.beginPath(); pts.forEach(([x, y], k) => (k ? cg.lineTo(x + dx, y) : cg.moveTo(x + dx, y))); };
  cg.save();
  line(0); cg.lineTo(-10, H + 50); cg.lineTo(-10, -50); cg.closePath(); cg.clip();
  cg.drawImage(canvas, 0, 0);
  cg.restore();
  cg.lineCap = cg.lineJoin = "round";
  line(0); cg.strokeStyle = WIPE.color; cg.lineWidth = WIPE.band; cg.stroke();
  for (const [dx, lw] of [[-38, 7], [-14, 4], [12, 6], [33, 3]]) { line(dx); cg.strokeStyle = WIPE.streak; cg.lineWidth = lw; cg.stroke(); }
  for (const dx of [-WIPE.band / 2, WIPE.band / 2]) { line(dx); cg.strokeStyle = WIPE.ink; cg.lineWidth = 6; cg.stroke(); }
  return info;
}

const POPUP = { red: "#d6322c", green: "#2e9e4f", yellow: "#e0a800", blue: "#2f6fd6", white: "#444444" };
/** @fx popup: UI windows (title bar + text) over the finished frame, bouncing in; drawn with the frame, so cuts and wipes carry them */
function drawPopups(n, ctx) {
  const live = (data.story.popups || []).filter((p) => n >= p.frame && n < p.frame + p.frames);
  live.forEach((p, i) => {
    const k = n - p.frame, s = k < 8 ? 1 + 0.25 * Math.sin((Math.PI * k) / 8) * (1 - k / 8) + (k / 8 - 1) * 0.6 : 1, R = rng(data.story.seed, "popup", p.frame, p.text);
    const fs = Math.round(W * 0.062), w = Math.min(W * 0.92, Math.max(W * 0.5, p.text.length * fs * 0.62 + 90)), h = fs * 2.5;
    const cx = W / 2 + (R() - 0.5) * W * 0.12, base = { top: 0.2, middle: 0.46, bottom: 0.56 }[p.pos] * H, cy = base + i * h * 0.4, col = POPUP[p.color];
    ctx.save(); ctx.translate(cx, cy); ctx.rotate((R() - 0.5) * 0.08); ctx.scale(Math.max(s, 0.05), Math.max(s, 0.05));
    ctx.fillStyle = "#fffdf6"; ctx.strokeStyle = "#111"; ctx.lineWidth = 7; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.fillRect(-w / 2, -h / 2, w, h * 0.3); ctx.strokeRect(-w / 2, -h / 2, w, h * 0.3);
    ctx.fillStyle = "#fff"; for (let d = 0; d < 3; d++) { ctx.beginPath(); ctx.arc(w / 2 - h * 0.15 - d * h * 0.14, -h / 2 + h * 0.15, h * 0.04, 0, 7); ctx.fill(); }
    ctx.fillStyle = col === POPUP.white ? "#111" : col; ctx.font = `bold ${fs}px "Arial Black", Arial, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(p.text, 0, h * 0.18, w - 40);
    ctx.restore();
  });
  return live.length > 0;
}

window.renderFrame = (n) => {
  const { story } = data;
  if (!(n >= 0 && n < story.duration_frames)) throw new Error(`frame ${n} outside 0..${story.duration_frames - 1}`);
  const i = story.shots.findIndex((s) => n >= s.start_frame && n < s.end_frame), w = wipeAt(i, n);
  if (!w) {
    const s = story.shots[i];
    let v = null;
    if (blurCandidate(s, n)) { // the frame before (after it on a shot's first frame) gives the camera's speed
      drawShot(s, n > s.start_frame ? n - 1 : Math.min(n + 1, s.end_frame - 1));
      const a = pose;
      window.lastInfo = drawShot(s, n);
      const { shift } = travelOf(s, n), { shift: before } = travelOf(s, n > s.start_frame ? n - 1 : n + 1);
      v = camVelocity(a, pose, s.travel && !s.travel.go ? shift - before : null); // the scroll between the two frames
    } else window.lastInfo = drawShot(s, n);
    if (v) {
      speedBlur(v);
      if ((story.popups || []).some((p) => n >= p.frame && n < p.frame + p.frames)) drawPopups(n, cg);
      return comp.toDataURL("image/png");
    }
    if (!(story.popups || []).some((p) => n >= p.frame && n < p.frame + p.frames)) return png();
    cg.drawImage(canvas, 0, 0); drawPopups(n, cg);
    return comp.toDataURL("image/png");
  }
  const info = composite(w, n);
  window.lastInfo = { ...info, wipe: `${w.kind === "wipe" ? "" : w.kind + " "}${w.from.set}->${w.to.set} ${Math.round(w.p * 100)}%` };
  drawPopups(n, cg);
  return comp.toDataURL("image/png");
};

/** render shot at frame n into the WebGL canvas. n may sit up to WIPE.half frames outside the shot (wipe): shot
 *  motion (actors, camera) holds at the shot's edge, while boil, blink and breath keep running on n. */
/** @cam on <item> alone: the shot with only that item in it (no cast, animals, extras, weather, crowd, map line or travel; the item
 *  sharp on the stage layer, nobody riding it) */
const aloneOf = (s) => ({ ...s, actors: [], animals: [], extras: [], travel: null, weather: null, mob: null, hop: null,
  items: (s.items || []).filter((i) => i.id === s.camera.on).map((i) => ({ ...i, layer: "stage", riders: [], driving: false })) });

/** @flow on: the previous shot's last camera pose, when frame n is in the first FLOW_FRAMES of a shot that continues it
 *  (same set, no @transition, neither a lone item); else null. Drawn here, so the caller's own draw must come after. */
const FLOW_FRAMES = 12;
function flowFrom(shot, n) {
  const sh = data.story.shots, i = sh.findIndex((s) => s.id === shot.id), prev = sh[i - 1];
  if (!shot.flow || !prev || prev.set !== shot.set || shot.transition || shot.camera.alone || prev.camera.alone) return null;
  const len = Math.min(FLOW_FRAMES, Math.floor((shot.end_frame - shot.start_frame) * 0.6));
  if (len < 2 || n - shot.start_frame >= len) return null;
  drawShot(prev, prev.end_frame - 1, false);
  return { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, p: (n - shot.start_frame) / len };
}

let pose = null; // the camera's pose after the last drawShot (position, rotation, fov)
const poseNow = () => ({ pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov });

/** frames whose camera may move fast enough to smear (a probe draw of the frame before is only paid for these) */
function blurCandidate(shot, n) {
  const B = STYLE.camera.blur, C = shot.camera;
  if (!B || C.alone) return false;
  return (shot.flow && n - shot.start_frame < FLOW_FRAMES) || shot.twist || !!C.path || !!shot.hop
    || (!!shot.travel && !shot.travel.go && shot.travel.speed >= B.travelSpeed)
    || (C.forced && C.speed * (C.amount ?? 1) >= STYLE.camera.life.punch.fastSpeed);
}

/** camera motion between pose a (frame before) and b (this frame) as screen px per frame at the frame's height:
 *  { x, y, z }: pan / tilt / truck in px, z the zoom (dolly or fov) as a scale change; null when under minPx */
function camVelocity(a, b, scroll = null) { // scroll: world units per frame the set slides along x (a travel shot): the same as the camera moving the other way
  const B = STYLE.camera.blur, f = H / (2 * Math.tan(rad(b.fov / 2))); // px per unit at distance 1
  const q = a.quat.clone().invert().multiply(b.quat), e = new THREE.Euler().setFromQuaternion(q, "YXZ");
  const d = b.pos.clone().sub(a.pos).add(new THREE.Vector3(-(scroll ?? 0), 0, 0)).applyQuaternion(b.quat.clone().invert()), D = Math.max(2, Math.abs(b.pos.z));
  const x = -f * Math.tan(e.y) - (f * d.x) / D, y = f * Math.tan(e.x) + (f * d.y) / D;
  const z = (Math.tan(rad(a.fov / 2)) / Math.tan(rad(b.fov / 2))) * (1 - d.z / D) - 1; // forward = -z in camera space
  const k = H / 1920, m = Math.hypot(x, y) * B.shutter, zs = z * B.shutter;
  if (m / k < B.minPx && (Math.abs(zs) * H) / 2 / k < B.minPx) return null;
  const c = Math.min(1, (B.maxPx * k) / Math.max(m, 1e-6));
  return { x: x * B.shutter * c, y: y * B.shutter * c, z: Math.max(-B.maxZoom, Math.min(B.maxZoom, zs)) };
}

/** the WebGL frame averaged over `samples` ghosts spread along the motion (and about the centre for zoom), into cg */
function speedBlur(v) {
  const N = STYLE.camera.blur.samples;
  cg.save();
  cg.clearRect(0, 0, W, H);
  cg.drawImage(canvas, 0, 0); // the unmoved frame underneath: ghosts that slide off an edge leave it, not a hole
  for (let k = 1; k < N; k++) {
    const t = k / (N - 1) - 0.5, sc = 1 + v.z * t;
    cg.globalAlpha = 1 / (k + 1);
    cg.drawImage(canvas, W / 2 + v.x * t - (W / 2) * sc, H / 2 + v.y * t - (H / 2) * sc, W * sc, H * sc);
  }
  cg.restore();
}

function drawShot(shot, n, flow = true) {
  const from = flow ? flowFrom(shot, n) : null; // the old pose first: the scene is then drawn afresh for this shot
  const alone = !!shot.camera.alone;
  if (alone) shot = aloneOf(shot);
  const kf = Math.min(Math.max(heldFrame(data.story, shot, n), shot.start_frame), shot.end_frame - 1); // held frame for shot motion (paused on a hit)
  const u = (kf - shot.start_frame) / (shot.end_frame - shot.start_frame), t = n / FPS;
  const group = useSet(shot);
  if (alone) { group.visible = false; scene.background = new THREE.Color("#f4f1ea"); scene.fog = null; } // the plain sheet background
  mapPose = null;
  const outdoor = setKind(shot.set) === "outdoor";
  setInk(Math.floor(n / BOIL_FRAMES), group.userData.background, outdoor, shot.mood); // set outlines boil with the cast's lines
  // standing in water (a water set), or on wet ground (outdoors in rain or a storm): ripples under the cast
  const water = !!group.userData.water;
  const wet = outdoor && ["rain", "storm"].includes(shot.weather?.kind);
  const animals = shot.animals || [];
  const F = shotFrame(shot, n), { place } = F, wide = shot.camera.angle === "wide";
  const subject = shot.actors.find((a) => a.action !== "idle") || shot.actors[0];
  // a body wider than the stickman (a horse) widens the span by the extra on each side, so wides fit all of it
  const extra = (a) => (d => (d ? Math.max(0, (CARD_H * creatureSize(d).half) / CH - BODY_CARD_W / 2) : 0))(a.cast_id && creatureOf(a.cast_id));
  const span = [...shot.actors, ...animals]
    .flatMap((a) => [a.start_pos[0], (a.end_pos || a.start_pos)[0]].flatMap((x) => (e => (e ? [x - e, x + e] : [x]))(extra(a))));
  for (const it of shot.items || []) { // stage items (a pod, a bench) are framed with the cast, all of them
    if (it.layer !== "stage" || it.end_pos) continue; // a flying one leaves: the camera never backs off to follow it
    const h = cardHalf(lookup("objects", it.object));
    span.push(it.start_pos[0] - h, it.start_pos[0] + h);
  }
  // travel shot: the world scrolls against the driving item's (else the actors') facing at travel.speed; props wrap around
  // the band and the near ones are hidden (not hidden-behind-subject: everything moves, so that choice would be stale)
  const { dir, shift } = travelOf(shot, kf);
  const hop = shot.hop && hopOf(shot);
  if (hop) { // the red line, drawn from the start banner to the destination's over the rest of the trip
    const g = shot.hop.p0 + (shot.hop.p1 - shot.hop.p0) * u;
    hop.ribbon.set((g - 0.2) / 0.7);
    scene.add(hop.ribbon.group);
    if (hop.army) { hop.army.set((g - 0.2) / 0.7); scene.add(hop.army.mesh); }
  }
  const go = shot.travel?.go && goOf(shot).path;
  const travelHidden = scrollSet(group, shift, !!shot.travel && !go);
  if (go) { // @go: the map slides and turns so the walkers (standing still, facing right) move along the route
    const g = shot.travel.go, pose = goPose(go, (g.p0 + (g.p1 - g.p0) * u) * go.length);
    group.position.set(pose.x, 0, pose.z); group.rotation.y = pose.rot;
    mapPose = pose; // the shot's @items stand on the map, not beside the walkers
  }
  for (const f of group.userData.anims) f(t, n); // ambient life (world.js Builder.anim): smoke, pennants, birds, clouds, set items
  if (go) pinFar(group); // after the anims: the sky card and clouds stay put while the map turns under them
  // a give / receive is framed on the pair's midpoint, so neither the giver nor the receiver is cut off
  const pair = subject && (subject.action === "give" || subject.action === "receive")
    ? shot.actors.find((b) => b.cast_id === subject.target) : null;
  const focusX = (pl) => (pair ? (pl(subject)[0] + pl(pair)[0]) / 2 : pl(subject)[0]);
  // a mounted subject (@ride: the rider or its mount): the framing goes up by the pair's extra height instead
  const pairOf = (a) => (a.mount ? [a.mount, a.cast_id] : (r => r && [a.cast_id, r.cast_id])(shot.actors.find((b) => b.mount === a.cast_id)));
  const mounted = subject && pairOf(subject), lift = mounted && !wide
    ? Math.max(0, (CARD_H * (mountedTop(...mounted) - FIGURE_PX)) / CH * 0.85) : 0;
  const drop = (kk) => (subject ? (lift ? -lift : Math.max(LIE.drop * lying(subject, kk, shot), wide ? 0 : creatureDrop(subject.cast_id))) : 0);
  const rise = (uu) => (subject ? heightAt(subject, uu) : 0); // the framing climbs with a climbing subject
  const camAt = (uu) => shotCamera(shot, subject ? focusX((a) => placeAt2(a, uu)) : 0, span, uu,
    drop(shot.start_frame + uu * (shot.end_frame - shot.start_frame - 1)) - rise(uu), 0, targetAt, subject ? placeAt2(subject, uu)[1] : 0);
  const placeAt2 = (a, uu) => heldPlace(a, shot.actors, placeAt, uu) || placeAt(a, uu);
  const targetAt = shot.camera.on ? (uu) => targetOf(shot, shot.camera.on, uu, placeAt2) : null;
  const clamp = fastClamp(shot, (s) => { shot = s; }, camAt, () => shot.actors.map((a) => placeAt2(a, 1)));
  const sky = group.userData.sky?.length || shot.items?.some((it) => it.layer === "sky") ? skyLift(camAt) : null;
  const hidden = shot.travel && !go ? travelHidden : hiddenFor(shot, subject, span, group);
  for (const [id, pc] of group.userData.pieces) for (const m of pc.meshes) m.visible = !hidden.has(id);
  applyBuilds(group, shot, n);
  const extraShift = extrasFor(shot, camAt, placeAt2);
  const fg = foregroundFor(shot, subject, camAt, placeAt2);
  // the frame's camera: framing, fov punch, then drift and shake (the probes above use the framing alone)
  shotCamera(shot, subject ? focusX(place) : 0, span, u, drop(kf) - rise(u), fovPunch(shot, (kf - shot.start_frame) / FPS) + hitFov(data.story, n), targetAt, subject ? place(subject)[1] : 0);
  const shake = cameraLife(shot, n);
  if (from) { // glide from the previous shot's end pose, so the camera never jumps at the boundary
    const e = glide(from.p);
    camera.position.lerpVectors(from.pos, camera.position, e); camera.quaternion.slerpQuaternions(from.quat, camera.quaternion, e);
    setFov(lerp(from.fov, camera.fov, e));
  }
  pose = poseNow();
  if (sky) for (const c of group.userData.sky || []) c.root.position.y += sky(c.root.position.z); // anims set y afresh
  const lives = [];
  const gestures = [];
  const ridden = new Map(); // @ride: mount cast id -> its rider's drawStickman options, drawn on the mount's card
  const camPitch = Math.asin(-camera.getWorldDirection(new THREE.Vector3()).y); // how far down the camera looks
  for (const a of [...shot.actors].sort((p, q) => F.onMount(q) - F.onMount(p))) { // riders first: their mounts carry them
    const [x, z] = place(a), key = charSeed(a.cast_id);
    camera.updateMatrixWorld();
    const feet = new THREE.Vector3(x, 0, z).project(camera), head = new THREE.Vector3(x, FIG_H, z).project(camera);
    const { o, roll, turn, phase, gesture } = poseOf(F, a, (((head.y - feet.y) / 2) * H) / FIGURE_PX); // px: screen px per card px
    if (gesture?.k > 0) gestures.push(`${a.cast_id} ${gesture.kind}`);
    if (F.onMount(a)) { ridden.set(a.mount, figure(a.cast_id, o)); continue; }
    if (ridden.has(a.cast_id)) o.rider = ridden.get(a.cast_id);
    const perch = F.perched.get(a.cast_id);
    if (perch?.mode === "ride") o.seated = true; // inside a World Item: a held prop comes up into view
    if (perch?.mode === "sit") o.custom = perch.k == null ? SIT : poseMix(REST, SIT, perch.k); // part way down / up
    if (!creatureOf(a.cast_id) && !roll.k && !o.rider && a.action !== "carried" && !perch) {
      Object.assign(o, bodyLife(shot, a, o, F));
      lives.push(`${a.cast_id} lean ${o.velLean.toFixed(2)} squash ${o.squash.toFixed(3)} lid ${o.lid}`
        + `${o.faceK ? ` face ${o.faceFrom}->${o.expression} ${o.faceK}` : ""}${o.prev ? ` smears ${smearsOf(skeleton(figure(a.cast_id, o)), o.prev.k, o).length}` : ""}`);
    }
    o.dirt = dirtOf(a.cast_id, n);
    const mesh = drawCard(a.cast_id, o, outdoor && STYLE.light.outdoor), yaw = Math.atan2(camera.position.x - x, camera.position.z - z) + turn + rad(a.rot_y_deg || 0); // @at ... rot
    // lying (lie, the end of a collapse): the card rolls 90 degrees about the feet in its own plane and lifts so the
    // body rests on the floor; carried: lifted clear of the ground
    // the lying body is centred on the actor's spot (feet half a figure one way, head the other), so it stays in
    // frame and clear of its neighbours as far as it can
    const reach = roll.k * (FIG_H / 2), hx = -roll.sign * reach * Math.cos(yaw), hz = roll.sign * reach * Math.sin(yaw);
    const hop = o.mood ? MOOD_HOP * o.mood.bounce : 0; // cheering bounces
    const up = heightAt(a, u); // climbing a trail: the card (and its shadow) ride up it
    mesh.position.set(x - hx, (a.action === "carried" ? CARRIED_LIFT : LIE.lift * roll.k + hop) + up, z - hz);
    mesh.rotation.set(0, yaw, roll.sign * roll.k * Math.PI / 2);
    const sc = (a.scale ?? 1) * popinScale(data.story, shot, a.cast_id, n); // @at ... scale, @fx popin
    mesh.scale.setScalar(sc);
    // on a World Item's seat: the hips on the seat point, cut at its rim when inside, drawn between its layers
    if (perch) { const y = perch.y - (CARD_H * (FEET_Y - skeleton(figure(a.cast_id, o)).hipY)) / CH; mesh.position.y = perch.k == null ? y : y * perch.k; }
    if (perch?.clip != null) clipAt(mesh.material, perch.clip);
    else if (mesh.material.clippingPlanes) mesh.material.clippingPlanes = null;
    mesh.renderOrder = perch?.mode === "ride" ? RIDER_ORDER : z > FRONT_Z ? FRONT_ORDER : 1;
    // contact shadow: follows the feet, a little wider when the stride lowers the body; under a lying body it
    // stretches along it
    const { shadow } = cards[a.cast_id], k = 1 + SHADOW.bounce * Math.abs(Math.sin(2 * Math.PI * phase));
    const sw = SHADOW.w * k * (1 + 1.3 * roll.k) * (a.action === "carried" ? 0.7 : 1) * sc, sun = STYLE.mood[shot.mood]?.sun; // a low sun (dawn, dusk) stretches it away from the light
    shadow.position.set(x + (sun ? sun.dx * sw : 0), SHADOW.y + up, z);
    shadow.scale.set(sw * (sun ? sun.len : 1), 1, SHADOW.d * k * sc * (1 + SHADOW.pitch * Math.max(0, Math.sin(camPitch)))); // seen from above the ground shadow opens up
    scene.add(mesh);
    if (perch?.mode !== "ride") scene.add(shadow); // inside: the item's own shadow
    if ((water || wet) && !roll.k && a.action !== "carried" && !perch) drawWater(cards[a.cast_id], x, z, yaw, t, key, water);
  }
  drawAnimals(shot, animals, n, kf, u);
  const extras = drawExtras(shot, n, kf, u, extraShift);
  const items = drawItems(shot, n, u, shift, sky);
  drawForeground(shot, fg);
  const mobInfo = drawMob(shot, t);
  const fxCount = drawFx(shot, n, placeAt2);
  const layers = layersAt(shot, fadeByShot.get(shot.id), n);
  drawFog(layers, t, shift);
  drawDust(t, layers);
  drawBackWeather(layers, t);
  const blur = dofBlur(shot, H);
  let undoDof = null;
  if (blur) {
    camera.updateMatrixWorld();
    const [sx, sz] = place(subject), ahead = camera.getWorldDirection(new THREE.Vector3());
    undoDof = dofPass(group, blur, new THREE.Vector3(sx, FIG_H * 0.6, sz).sub(camera.position).dot(ahead));
  }
  renderer.render(scene, camera);
  undoDof?.(); // the set group is cached across frames: show it again (the item cards are rebuilt each frame)
  const weather = drawWeather(shot, layers, n, t, place);
  grade(moodLook(data.story.shots, shotIdx.get(shot.id), kf));
  const travel = shot.travel ? { travel: `${shot.travel.speed} u/s ${dir < 0 ? "left" : "right"}, shift ${shift.toFixed(2)}`
    + `, loop excess ${(({ excess, row }) => `${excess.toFixed(3)} (row z ${row})`)(loopExcess(group, shift))}` } : {};
  return { ...(clamp ? { camClamp: clamp } : {}), life: lives, angle: shot.camera.angle, trauma: +shake.toFixed(4), fov: +camera.fov.toFixed(3), fg: fg?.kind ?? null, hidden: hidden.size, gestures, dogs: animals.length, ...(fxCount ? { fx: fxCount } : {}), ...mobInfo, ...extras, ...items, ...travel, ...weather,
    ...measure(shot.actors.map(place)) };
}

const hopCache = new Map(); // shot id -> the sky view of a `@go ... map` shot (null: the world or route is missing)
/** the route as a smooth red line, the box a top view must fit (stage frame), the camera distance for it, the banner size and the
 *  line itself (about 6 screen px wide at that distance) */
function hopOf(shot) {
  if (!hopCache.has(shot.id)) {
    const world = all("worlds").find((w) => w.places.some((p) => p.set === shot.set)), path = world && goPath(world, shot.set, shot.hop.to, shot.hop.route);
    let v = null;
    if (path) {
      const line = hopLine(path), box = hopBox(line), tanH = Math.tan(rad((ANGLES[shot.camera.angle] || ANGLES.medium).fov / 2));
      const d = 1.15 * Math.max(box.hx / (tanH * (W / H)), box.hz / tanH), gap = Math.hypot(path.pts.at(-1)[0] - path.pts[0][0], path.pts.at(-1)[1] - path.pts[0][1]);
      v = { line, box, d, arrive: goPose(path, path.length), size: Math.min(0.1 * Math.max(box.hx, box.hz), 0.09 * gap), ribbon: hopRibbon(line, (6 * 2 * d * tanH) / H),
        army: shot.hop.army ? hopArmy(line, shot.hop.army, (14 * 2 * d * tanH) / H) : null }; // a squad is 14 screen px wide
    }
    hopCache.set(shot.id, v);
  }
  return hopCache.get(shot.id);
}

const goCache = new Map(); // shot id -> { path, speed } of a @go shot (null path: the world or route is missing)
/** the walk of an @go shot: the route in the stage's frame and the speed the walkers' legs have to match (the route's share of
 *  this shot over its length) */
function goOf(shot) {
  if (!goCache.has(shot.id)) {
    const g = shot.travel.go, world = all("worlds").find((w) => w.places.some((p) => p.set === shot.set)), path = world && goPath(world, shot.set, g.to, g.route);
    const secs = (shot.end_frame - shot.start_frame) / FPS;
    goCache.set(shot.id, { path, speed: path ? Math.max(0.1, (path.length * (g.p1 - g.p0)) / secs) : shot.travel.speed });
  }
  return goCache.get(shot.id);
}
/** how fast the world passes the walkers of a travel shot (units/s) */
const travelSpeed = (shot) => (shot.travel.go ? goOf(shot).speed : shot.travel.speed);

/** travel shot: the world scrolls against the driving item's (else the actors') facing at travel.speed; shift at held frame kf */
function travelOf(shot, kf) {
  if (shot.travel?.go) return { dir: 1, shift: 0 }; // @go: the map turns and slides along a route instead (goOf)
  const dir = shot.travel ? (((shot.items || []).find((i) => i.driving) || shot.actors[0])?.facing === "left" ? -1 : 1) : 0;
  return { dir, shift: shot.travel ? -dir * shot.travel.speed * ((kf - shot.start_frame) / FPS) : 0 };
}

let mapPose = null; // a walking @go shot: where the map sits this frame ({ x, z, rot }); null otherwise
/** a story item's [x, z] at shot fraction u (its path, plus a travel shot's scroll by its depth's parallax). In a walking
 *  @go shot the item belongs to the map: it stays where it stands on the ground while the map slides and turns past the cast
 *  (not the sky layer: the sky does not move with the ground) */
function itemPlace(it, u, shift) {
  const e = it.end_pos || it.start_pos, k = isFlight(it) ? flightU(u) : u; // a far flight lands early (the camera follows it, then returns)
  const x = lerp(it.start_pos[0], e[0], k) + (it.driving ? 0 : shift * parallaxOf(it.start_pos[1])), z = lerp(it.start_pos[1], e[1], k);
  if (!mapPose || it.layer === "sky") return [x, z];
  const c = Math.cos(mapPose.rot), s = Math.sin(mapPose.rot);
  return [mapPose.x + x * c + z * s, mapPose.z - x * s + z * c];
}

/** who sits in or on a World Item at frame n: cast id -> { x, z, y: hip height, clip: world y below which it is
 *  hidden (inside: the item's clip_y) or null, mode "ride" | "sit" }. Riders take the item's seats in order (riders
 *  for the whole shot, then whoever enters, after the swap); exiters are inside until the swap. A seat follows its
 *  item's path and animation every frame. */
function perchedAt(shot, u, n, shift) {
  const out = new Map(), t = n / FPS;
  for (const it of shot.items || []) {
    const def = lookup("objects", it.object), [ix, iz] = itemPlace(it, u, shift), sgn = it.facing === "left" ? -1 : 1;
    const { state } = stateAt(it, n), A = animAt(def.anims, state ?? def.states?.[0] ?? null, t, phaseOf(data.story.seed, it.id));
    const at = ([sx, sy]) => [ix + A.dx + sgn * sx, iz + 0.002, it.y + A.dy + sy];
    const of = (act, when) => shot.actors.filter((a) => a.action === act && a.item === it.id && when(a)).map((a) => a.cast_id);
    const inside = [...(it.riders || []), ...of("enter", (a) => actU(a, u) >= GIVE.swap), ...of("exit", (a) => actU(a, u) < GIVE.swap)];
    inside.forEach((c, i) => {
      const seat = (def.seats || [])[i];
      if (!seat) return;
      const [x, z, y] = at(seat);
      out.set(c, { x, z, y, clip: def.clip_y != null ? it.y + A.dy + def.clip_y : null, mode: "ride" });
    });
    // sit / stand: k 1 seated .. 0 standing at its own spot; sitting down after an approach walk eases in over
    // SIT_LAND of the rest of the shot, getting up (stand) over STAND_UP of it
    for (const a of shot.actors.filter((b) => (b.action === "sit" || b.action === "stand") && b.item === it.id)) {
      if (!def.anchors?.seat || (a.action === "sit" && a.approach && u < a.approach)) continue;
      const [x, z, y] = at(def.anchors.seat), [ox, oz] = placeAt(a, u);
      const k = a.action === "stand" ? 1 - glide(u / STAND_UP) : a.approach ? glide(actU(a, u) / SIT_LAND) : 1;
      out.set(a.cast_id, k >= 1 ? { x, z, y, clip: null, mode: "sit" } : { x: lerp(ox, x, k), z: lerp(oz, z, k), y, clip: null, mode: "sit", k });
    }
  }
  return out;
}

/** per-frame context of a shot at frame n (shot motion held at its edges, like drawShot): what every actor's pose
 *  reads. Pure: no drawing, no camera. */
function shotFrame(shot, n) {
  const kf = Math.min(Math.max(heldFrame(data.story, shot, n), shot.start_frame), shot.end_frame - 1);
  const u = (kf - shot.start_frame) / (shot.end_frame - shot.start_frame);
  const perched = shot.items?.length ? perchedAt(shot, u, n, travelOf(shot, kf).shift) : new Map();
  const perch = (a) => (p => p && [p.x, p.z])(perched.get(a.cast_id));
  const place = (a) => perch(a) || heldPlace(a, shot.actors, placeAt, u) || placeAt(a, u);
  return { shot, n, kf, u, t: n / FPS, perched, place, owned: ownedProps.get(shot.id) || {},
    standing: shot.actors.filter((b) => !["lie", "collapse", "carried"].includes(b.action)),
    onMount: (a) => a.mount && shot.actors.some((b) => b.cast_id === a.mount) }; // falsy, not false: the riders-first sort relies on it
}

const ownMove = (a) => (a.end_pos ? Math.hypot(a.end_pos[0] - a.start_pos[0], a.end_pos[1] - a.start_pos[1], (a.end_y ?? a.start_y ?? 0) - (a.start_y ?? 0)) : 0);

/** a standing stickman's motion life at frame F (shotFrame) from its poses at neighbouring frames of the same shot:
 *  { velLean degrees, squash (height share), prev: { facing, k: skeleton } for smears }. Speeds are backward
 *  differences, except on the shot's first frame (a cut: nothing before it), which looks one frame ahead; samples
 *  never leave the shot. style.js stickman.life; pure (poses recomputed, never kept from an earlier frame). */
function bodyLife(shot, a, o, F) {
  const L = STYLE.stickman.life, id = a.cast_id, sgn = a.facing === "left" ? -1 : 1;
  const s0 = shot.start_frame, s1 = shot.end_frame - 1, m = F.kf, cache = new Map([[m, { F, o }]]);
  const at = (f) => { // the pose and frame context at shot frame f
    f = Math.min(Math.max(f, s0), s1);
    if (!cache.has(f)) { const Ff = shotFrame(shot, f); cache.set(f, { F: Ff, o: poseOf(Ff, a).o }); }
    return cache.get(f);
  };
  const [p, q] = m > s0 ? [m - 1, m] : [m, m + 1]; // the speed's two frames
  // lean: world speed (own move; a travel shot's scroll is a steady speed)
  const v = (at(q).F.place(a)[0] - at(p).F.place(a)[0]) * FPS + (shot.travel && !F.perched.has(id) ? sgn * travelSpeed(shot) : 0); // a rider sits: no run lean
  const velLean = Math.min(L.lean.max, Math.max(-L.lean.max, L.lean.perSpeed * v * sgn));
  // squash: hip height px plus a cheer's hop; stress bobs, breathing and a gait's stride bounce (phase 0) left out:
  // only real rises, falls and landings count. Acceleration over three frames ending at m, or the shot's first three.
  const hop = (pp) => (pp.mood ? MOOD_HOP * pp.mood.bounce : 0) * (CH / CARD_H);
  const h = (f) => { const pp = at(f).o; return FEET_Y - skeleton(figure(id, { ...pp, bob: 0, breath: 0, phase: 0 })).hipY + hop(pp); };
  const lo = Math.max(s0, m - 2), v0 = h(q) - h(p), acc = h(lo + 2) - 2 * h(lo + 1) + h(lo), Q = L.squash;
  const room = (FEET_Y - 8) / figurePx(bodyOf(id).build) - 1; // the head stays on the card
  let squash = 1;
  if (Q.max && Math.max(Math.abs(v0), Math.abs(acc)) >= Q.min) {
    const stretch = Q.gain * (hop(o) > 0 ? Math.abs(v0) : v0), squeeze = Q.accel * Math.max(0, acc);
    squash = 1 + Math.min(Math.min(Q.max, room), Math.max(-Q.max, stretch - squeeze));
  }
  // pop: a spawn, pose change or flip at the shot's first frames squashes and stretches back (motion.js popAt)
  const si = shotIdx.get(shot.id), ps = si > 0 ? data.story.shots[si - 1] : null;
  const pop = popAt(ps && ps.set === shot.set ? ps.actors.find((b) => b.cast_id === id) : null, a, (m - s0) / FPS);
  if (pop) squash = Math.min(1 + room, squash * (1 + pop));
  // smears trail where a hand / foot came from: none on the shot's first frame
  const prev = m > s0 ? at(m - 1).o : null;
  return { velLean, squash, prev: prev ? { facing: prev.facing, k: skeleton(figure(id, prev)) } : null };
}

/** actor a's drawStickman options at shot frame F (shotFrame): { o, roll, turn (card yaw extra), phase, gesture }.
 *  Pure function of the frame: the same F and actor give the same pose, so a pose a frame earlier is poseOf at n - 1.
 *  px: screen px per card canvas px (face stroke widths only). */
function poseOf(F, a, px = 1) {
  const { shot, n, kf, u, t, place, owned, standing } = F, x = place(a)[0], key = charSeed(a.cast_id);
  // carried / supported move with their holders: their stride distance is the holders' move
  const holder = shot.actors.find((h) => h.target === a.cast_id && (h.action === "carry" || h.action === "support"));
  const own = holder && (a.action === "carried" || a.action === "supported") ? ownMove(holder) : ownMove(a);
  const shotLen = (shot.end_frame - shot.start_frame) / FPS;
  // an approach walk to a World Item (actor.approach): walks until then, then acts on its own timeline (actU)
  const walking = a.approach && u < a.approach, uMove = a.approach ? Math.min(1, u / a.approach) : u;
  const travelled = ((shot.travel ? travelSpeed(shot) * shotLen : 0) + own) * uMove; // effective stride distance
  const ts = (kf - shot.start_frame) / FPS, shotSecs = (shot.end_frame - shot.start_frame) / FPS;
  const phase = gaitPhase(walking ? "walk" : a.action, travelled, ts);
  const plan = gesturePlan(data.story.seed, shot.id, a.cast_id, a.action, shotSecs);
  const gesture = plan ? { kind: plan.kind, k: gestureAmount(plan, ts) } : null;
  const o = {
    boil: Math.floor(n / BOIL_FRAMES), action: walking ? "walk" : a.action, t, phase, px, look: a.look,
    facing: walking ? ((a.end_pos || a.start_pos)[0] < a.start_pos[0] ? "left" : "right") : a.facing, // its way, then the item
    back: !!a.back && !walking, // @at ... away: seen from behind
    ...faceOf(a, kf),
    // a reaction close-up holds its eyes open while the reaction lands
    lid: isReactionClose(shot) && ts < STYLE.stickman.life.blink.reactionQuiet ? 0
      : lidAt(n, key, [data.series.cast.findIndex((c) => c.id === a.cast_id), data.series.cast.length]),
    breath: (Hz => (Hz ? Math.sin(2 * Math.PI * Hz * t + 2 * Math.PI * rng(key, "breath")()) : 0))(STYLE.stickman.life.breath.hz),
    mouth: a.action === "talk" && n === kf ? mouth[n] : 0, // shut while drawn outside its shot (wipe)
    nod: a.action === "talk" && n === kf ? speechEnv(mouth, n) : 0, // head dips with the voice
    bob: a.action === "talk" ? stressBob(t, shotWords(shot)) : 0,
    gesture, pointK: a.action === "point" ? pointAmount(ts) : 1,
    wave: a.action === "wave" ? waveAmount(ts) : null,
    props: owned[a.cast_id] || castOf(a.cast_id, a.look).props,
  };
  if (wearOn(a, u)) { // a worn item (@do don) replaces what the look has in its slot
    const slot = BUILTIN_WARDROBE[a.wear] ?? lookup("wardrobe", a.wear).slot;
    o[slot] = slot === "headwear" ? { kind: a.wear } : a.wear;
  }
  const roll = walking ? { k: 0, sign: a.facing === "left" ? 1 : -1 } : actionPose(shot, a, o, x, actU(a, u), ts, n);
  let turn = 0;
  if (F.onMount(a) || F.perched.has(a.cast_id)) return { o, roll, turn, phase, gesture }; // no idle life in a seat / saddle
  // idle life (motion.js idleLife): breathing bob and weight shift; the head tilts toward whoever it looks at, and a
  // camera-facing two-hander angles toward the other one (card turn + a glance)
  const life = !roll.k && idleLife(key, t, o.action, o.breath);
  if (life) {
    o.bob = Math.max(o.bob, life.bob); o.shift = life.shift;
    const other = lookTarget(a, standing);
    if (other) {
      const toward = place(other)[0] >= x ? 1 : -1;
      o.tilt = sideToward(x, place(other)[0], o.facing) * rad(STYLE.idle.headTilt);
      if (standing.length === 2 && o.facing === "camera") { turn = toward * rad(STYLE.idle.turn); o.gaze = toward * STYLE.idle.gaze; }
    }
  }
  return { o, roll, turn, phase, gesture };
}

/** fog layers: a soft drift plane per layer, behind the cast, drifting slowly (and with a travel shot's scroll) */
function drawFog(layers, t, shift) {
  layers.filter((l) => fogAlpha(l.weather)).forEach((l, i) => {
    if (!fogTex) {
      fogTex = new THREE.CanvasTexture(fogCanvas(data.story.seed));
      fogTex.colorSpace = THREE.SRGBColorSpace;
      fogTex.wrapS = THREE.RepeatWrapping;
      fogTex.repeat.set(FOG.w / FOG.tile / 2, 1); // one canvas tile is two FOG.tile wide
    }
    fogMeshes[i] ??= new THREE.Mesh(new THREE.PlaneGeometry(FOG.w, FOG.h),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    const m = fogMeshes[i];
    m.material.map = fogTex; m.material.opacity = fogAlpha(l.weather, l.amount) * (1 - Math.min(1, Math.max(0, (camera.position.y - 6) / 14))); m.material.needsUpdate = true; // the drift plane is a wall: from the sky (6..20 up) it fades out and the scene fog's haze is the weather
    fogTex.offset.x = t * 0.012 - shift / (2 * FOG.tile);
    m.position.set(camera.position.x, FOG.y, FOG.z);
    m.renderOrder = 0.5; // over the set, under the cards
    scene.add(m);
  });
}

/** back weather layer: painted, and the quad sized to fill the view at its distance (1 unit) for this shot's fov */
function drawBackWeather(layers, t) {
  backMesh.visible = paintBack(bg, { layers, seed: data.story.seed, t, w: W, h: H, scale: BACK_K });
  if (!backMesh.visible) return;
  btex.needsUpdate = true;
  const hh = 2 * Math.tan(rad(camera.fov / 2));
  backMesh.scale.set(hh * (W / H), hh, 1);
  scene.add(camera); // renders the camera's child quad
}

/** screen rects (px) of the cast's heads, grown by STYLE.rain.faceMargin: front rain never crosses them */
function faceRects(shot, place) {
  return shot.actors.filter((a) => a.action !== "lie").map((a) => {
    const [x, z] = place(a), r = growRect(headRect(x, z, a.action === "carried" ? CARRIED_LIFT : 0), STYLE.rain.faceMargin);
    return [((r[0] + 1) / 2) * W, ((1 - r[3]) / 2) * H, ((r[2] + 1) / 2) * W, ((1 - r[1]) / 2) * H];
  });
}

/** the 2D weather overlay over the frame just rendered; a strike lands beside its target (else behind the stage) */
function drawWeather(shot, layers, n, t, place) {
  const strikes = data.story.lightning || [];
  const live = strikeAt(strikes, n)?.strike;
  if (!layers.length && !live) return { weather: "clear" };
  let target = null;
  if (live) {
    const a = live.target && shot.actors.find((x) => x.cast_id === live.target);
    const [x, z] = a ? place(a) : [(rng(data.story.seed, "strike", live.frame)() - 0.5) * 3.2, -2.4];
    const side = a && a.facing === "left" ? -0.35 : 0.35; // beside the target, not on its head
    camera.updateMatrixWorld();
    const v = new THREE.Vector3(x + side, 0, z - 0.25).project(camera);
    target = [Math.min(W - 80, Math.max(80, ((v.x + 1) / 2) * W)), Math.min(H, ((1 - v.y) / 2) * H)]; // kept in frame
  }
  const info = paint(wg, { layers, seed: data.story.seed, t, n, w: W, h: H, strikes, target, avoid: faceRects(shot, place) });
  wtex.needsUpdate = true;
  renderer.autoClear = false;
  renderer.render(overlay, flatCam);
  renderer.autoClear = true;
  const w = layers[0]?.weather;
  return { weather: w ? `${w.kind} ${w.intensity}${layers.length > 1 ? " (fading)" : ""}` : "clear",
    ...(info.flash ? { flash: +info.flash.toFixed(2) } : {}), ...(info.strike !== null ? { strike: info.strike } : {}) };
}

/** 0..1 how far actor a lies at frame kf of shot (lie 1, collapse its fall, else 0): framing follows it down */
const lying = (a, kf, shot) => (a.action === "lie" ? 1 : a.action === "collapse"
  ? collapseAt((kf - shot.start_frame) / FPS).fall : 0);

/** per-action drawing options for actor a (mutates o); returns the card roll { k 0..1 of 90 degrees, sign } */
function actionPose(shot, a, o, x, u, ts, n) {
  const key = `${charSeed(a.cast_id)}:${shot.id}`, other = shot.actors.find((b) => b.cast_id === a.target);
  const partnerX = (b) => (b ? (b.end_pos ? lerp(b.start_pos[0], b.end_pos[0], u) : b.start_pos[0]) : x);
  const sleepy = o.expression === "sleepy";
  let roll = { k: 0, sign: a.facing === "left" ? 1 : -1 }; // head toward the way it faced
  // a custom action (library/actions.json): its keyframed pose; humanoids play it, other creatures stand idle
  if (!BUILTIN_ACTIONS.has(a.action)) {
    o.custom = customPose(lookup("actions", a.action), ts);
    const { turn, shift } = o.custom; // a spun / moved prop (ActionKey.prop_turn, prop_move)
    if (turn || shift[0] || shift[1]) o.props = (o.props || []).map((p) => ({ ...p, turn, shift }));
  }
  if (a.action === "don") o.custom = customPose(donDef((shot.end_frame - shot.start_frame) / FPS), ts);
  if (a.action === "stagger" || a.action === "supported") o.stagger = staggerAt(key, o.phase);
  if (MOOD_EXPRESSION[a.action]) o.mood = moodAt(a.action, n / FPS, charSeed(a.cast_id));
  if (a.action === "carry" || a.action === "support") o.reach = { side: sideToward(x, partnerX(other), a.facing), k: 1 };
  if (a.action === "supported") {
    const h = shot.actors.find((b) => b.action === "support" && b.target === a.cast_id);
    if (h) o.reach = { side: sideToward(x, partnerX(h), a.facing), k: 1 };
  }
  const it = a.item && ITEM_REACH[a.action] && (shot.items || []).find((i) => i.id === a.item);
  if (it) { // reach for the item's anchor; pickup / drop swap its prop at giveAt's swap
    const def = lookup("objects", it.object), [ix] = itemPlace(it, u, 0), sgn = it.facing === "left" ? -1 : 1;
    const [ax, ay] = def.anchors?.[ITEM_REACH[a.action]] ?? [0, (def.size || 1) * 0.5];
    const side = itemSide(a, it), g = giveAt(u), px = CH / CARD_H, dx = Math.abs(ix + sgn * ax - x);
    const reach = a.action === "exit" ? 1 - g.reach : a.action === "enter" ? Math.min(g.reach, u < GIVE.swap ? 1 : 0) : g.reach;
    o.reachTo = { side, target: [CW / 2 + side * dx * px, FEET_Y - (it.y + ay) * px], k: reach };
    const kind = def.prop, hand = handOf(side), after = u >= GIVE.swap;
    if (kind && a.action === "pickup" && after) o.props = withProp(o.props, kind, hand);
    if (kind && a.action === "drop") o.props = after ? o.props.filter((p) => p.kind !== kind) : withProp(o.props, kind, hand);
  }
  if (a.action === "eat") {
    const props = o.props.some((p) => p.kind === a.prop) ? o.props : withProp(o.props, a.prop || "apple", "right");
    const e = eatAt(ts), hand = props.find((p) => p.kind === (a.prop || "apple")).hand;
    Object.assign(o, { props, eat: { ...e, side: hand === "left" ? -1 : 1 }, mouth: e.k > 0.8 ? 0.35 * e.chew : 0 });
  }
  if (a.action === "give" || a.action === "receive") {
    const g = giveAt(u), side = sideToward(x, partnerX(other), a.facing);
    o.reach = { side, k: g.reach };
    const mine = (a.action === "give") === (g.held === "giver"), kind = a.action === "give" ? a.prop : other?.prop;
    if (kind) o.props = mine ? withProp(o.props, kind, handOf(side)) : o.props.filter((p) => p.kind !== kind);
  }
  if ((a.action === "collapse" || a.action === "lie") && sits(a.cast_id)) {
    o.buckle = a.action === "collapse" ? collapseAt(ts).fall : 1; // sinks onto its belly, no roll
  } else if (a.action === "collapse" || a.action === "lie") {
    const c = a.action === "collapse" ? collapseAt(ts) : { buckle: 0, fall: 1 };
    roll = { ...roll, k: c.fall };
    o.buckle = c.fall < 1 ? c.buckle : 0;
    o.facing = "camera"; // drawn face-on: the card itself lies down
    if (c.fall >= 1) {
      o.action = "lie";
      o.breath = Math.sin((2 * Math.PI * ts) / LIE.breath);
      if (sleepy) { o.lid = 1; o.zzz = zzzAt(charSeed(a.cast_id), n / FPS); o.zSide = roll.sign > 0 ? 1 : -1; }
    }
  }
  return roll;
}

/** dog cards: gallop phase from distance travelled (scroll + own move), barks start at the shot's bark cue */
function drawAnimals(shot, animals, n, kf, u) {
  const t = n / FPS, secs = (shot.end_frame - shot.start_frame) / FPS;
  const cue = (data.story.cues || []).find((c) => c.kind === "bark" && c.frame >= shot.start_frame && c.frame < shot.end_frame);
  const barkers = animals.filter((d) => d.action === "bark");
  for (const d of animals) {
    const [x, z] = placeAt(d, u), key = charSeed(`dog:${d.id}`), id = `animal:${d.id}`;
    const own = d.end_pos ? Math.hypot(d.end_pos[0] - d.start_pos[0], d.end_pos[1] - d.start_pos[1]) : 0;
    const phase = d.action === "run" ? gallopPhase(((shot.travel ? travelSpeed(shot) * secs : 0) + own) * u) : 0;
    const c = card(id, DOG_GEO, DW, DH);
    drawDog(c.cv, {
      seed: key, variant: d.variant, facing: d.facing, action: d.action, phase, t,
      boil: Math.floor(n / BOIL_FRAMES), lid: lidAt(n, key),
      breath: Math.sin((2 * Math.PI * t) / 1.1 + 2 * Math.PI * rng(key, "breath")()), // dogs pant faster
      yap: d.action === "bark" && n === kf ? barkAmount(n, cue ? cue.frame : shot.start_frame, barkers.indexOf(d)) : 0,
    });
    c.tex.needsUpdate = true;
    c.mesh.position.set(x, 0, z);
    c.mesh.rotation.set(0, Math.atan2(camera.position.x - x, camera.position.z - z), 0);
    const k = 1 + SHADOW.bounce * Math.abs(Math.sin(2 * Math.PI * phase));
    c.shadow.position.set(x, SHADOW.y, z);
    c.shadow.scale.set(DOG_SHADOW.w * k, 1, DOG_SHADOW.d * k);
    scene.add(c.mesh, c.shadow);
  }
}

const MOOD_HOP = 0.06; // world units a cheering figure bounces
// head box on a card (world units over the feet): head outline plus the tallest hat and a brim's reach
const HEAD_BOX = (() => {
  const s = CARD_H / CH, [, hy] = skeleton({ action: "idle" }).head;
  return { lo: (FEET_Y - hy - HEAD_R) * s, hi: (FEET_Y - hy + HAT_TOP) * s, hw: (HEAD_R + 40) * s };
})();

/** screen rect (NDC) of a head box at world (x, z) for the current camera, lifted by y */
function headRect(x, z, y = 0) {
  camera.updateMatrixWorld();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize(), pts = [];
  for (const sx of [-1, 1]) for (const h of [HEAD_BOX.lo, HEAD_BOX.hi]) {
    pts.push(new THREE.Vector3(x, y + h, z).addScaledVector(right, sx * HEAD_BOX.hw));
  }
  return rect(pts);
}

const INDOOR_BACK = -2.5; // the back wall stands at -2.6

/** x range at depth z where a figure's feet and head both stay in frame, for the whole shot (camera at u 0, .5, 1) */
function visibleRange(z, camAt) {
  let lo = -Infinity, hi = Infinity;
  const ndcX = (x, y) => new THREE.Vector3(x, y, z).project(camera).x;
  const solve = (y, target) => { // projected x rises with world x: bisect for ndc x = target
    let a = -30, b = 30;
    for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (ndcX(m, y) < target) a = m; else b = m; }
    return (a + b) / 2;
  };
  for (const u of [0, 0.5, 1]) {
    camAt(u);
    camera.updateMatrixWorld();
    for (const y of [0.05, FIG_H]) { lo = Math.max(lo, solve(y, -1)); hi = Math.min(hi, solve(y, 1)); }
  }
  return [lo, hi];
}

/** per shot, once: Map extra id -> { start, dx } (where it stands, or its run's shift) or null (dropped for this
 *  shot), plus .dropped. The crowd is first re-laid across the visible width (extras.js fitCrowd); then no extra's
 *  head may overlap a cast member's head or hat on screen (cast box + 6%): see extras.js placeExtras. */
function extrasFor(shot, camAt, placeAt2) {
  if (extrasByShot.has(shot.id)) return extrasByShot.get(shot.id);
  const list = shot.extras || [], heads = shot.actors.filter((a) => a.action !== "lie" && a.action !== "collapse");
  const castRects = (uu) => heads.map((a) => { const [x, z] = placeAt2(a, uu); return headRect(x, z, a.action === "carried" ? CARRIED_LIFT : 0); });
  const castAt = new Map([0, 0.5, 1].map((uu) => { camAt(uu); return [uu, castRects(uu).map((r) => growRect(r, HEAD_GROW))]; }));
  // @cam on herd / crowd: that kind is what the shot is about, so it stands where planned instead of being dropped for
  // overlapping a cast member's head (it is behind the cast in depth anyway)
  const aim = shot.camera.on === "herd" || shot.camera.on === "crowd" ? shot.camera.on : null;
  const free = (x, z) => aim === "crowd" || [0, 0.5, 1].every((uu) => { camAt(uu); const r = headRect(x, z); return !castAt.get(uu).some((c) => overlap(r, c)); });
  const fit = fitCrowd(list.filter((e) => e.kind === "crowd"), (z) => visibleRange(z, camAt),
    { zBack: setKind(shot.set) === "indoor" ? INDOOR_BACK : -2.8, free });
  const laid = list.filter((e) => e.kind !== "crowd" || fit.get(e.id))
    .map((e) => (e.kind === "crowd" ? { ...e, start_pos: fit.get(e.id).pos } : e));
  const place = (items, rects) => placeExtras(items, {
    setCamera: camAt,
    castRects: rects,
    headRect: (e, dx, uu) => { const [x, z] = placeAt(e, uu); return headRect(x + dx, z); },
    bounds: (e) => (e.kind === "crowd" ? fit.get(e.id).bounds : null),
  });
  const res = aim ? new Map([...place(laid.filter((e) => e.kind !== aim), castRects), ...place(laid.filter((e) => e.kind === aim), () => [])])
    : place(laid, castRects);
  const out = new Map();
  for (const e of list) {
    const l = laid.find((x) => x.id === e.id), dx = l ? res.get(e.id) : null;
    out.set(e.id, dx == null ? null : { start: l.start_pos, dx });
  }
  out.dropped = [...out.values()].filter((v) => v === null).length;
  extrasByShot.set(shot.id, out);
  return out;
}

/** extras: crowd rows in a mood (each with its own timing offset) and background runners (gait from distance:
 *  scroll + own move, like the cast). Looks are seeded per series and extra variant (extras.js). */
function drawExtras(shot, n, kf, u, shift) {
  const t = n / FPS, secs = (shot.end_frame - shot.start_frame) / FPS;
  const list = (shot.extras || []).filter((e) => shift.get(e.id)).map((e) => ({ ...e, start_pos: shift.get(e.id).start, dx: shift.get(e.id).dx }));
  let out = 0; // drawn extras whose feet or head fall outside the frame
  for (const e of list) {
    const herd = e.kind === "herd" ? creature(e.body) : null; // @herd: a creature of a library body, not a stickman
    const [x0, z] = placeAt(e, u), x = x0 + e.dx, key = `${data.series.slug}:extra:${e.kind}:${e.variant}`, look = herd ? null : extraLook(data.series.slug, e);
    const own = e.end_pos ? Math.hypot(e.end_pos[0] - e.start_pos[0], e.end_pos[1] - e.start_pos[1]) : 0;
    const phase = e.action === "run" || e.action === "walk" ? gaitPhase(e.action, ((shot.travel ? travelSpeed(shot) * secs : 0) + own) * u, 0) : 0;
    const mood = e.kind === "crowd" ? moodAt(e.action, t, key) : null;
    camera.updateMatrixWorld();
    const feet = new THREE.Vector3(x, 0, z).project(camera), head = new THREE.Vector3(x, FIG_H, z).project(camera);
    if (e.kind === "crowd" && [feet, head].some((p) => Math.abs(p.x) > 1 || Math.abs(p.y) > 1)) out++;
    const c = herd ? card(`extra:${e.id}`, CREATURE_GEO, CRW, CH) : card(`extra:${e.id}`);
    if (herd) drawCreature(c.cv, herd, { seed: key, top: e.top, color: e.top?.color, eyes: "dots", boil: Math.floor(n / BOIL_FRAMES), lid: lidAt(n, key),
      breath: Math.sin((2 * Math.PI * t) / 3.4 + 2 * Math.PI * rng(key, "breath")()), mouth: 0, t, phase, action: e.action, facing: e.facing, expression: "neutral" });
    else drawStickman(c.cv, { seed: key, ...look, color: look.top.color, boil: Math.floor(n / BOIL_FRAMES), lid: lidAt(n, key),
      breath: Math.sin((2 * Math.PI * t) / 3.4 + 2 * Math.PI * rng(key, "breath")()), mouth: 0, t, phase, mood,
      px: (((head.y - feet.y) / 2) * H) / FIGURE_PX, action: e.action === "neutral" ? "idle" : e.action === "fight" ? "angry" : e.action, facing: e.facing,
      expression: e.action === "fight" ? "angry" : MOOD_EXPRESSION[e.action] || "neutral" });
    c.tex.needsUpdate = true;
    c.mesh.position.set(x, mood ? MOOD_HOP * mood.bounce : 0, z);
    c.mesh.rotation.set(0, Math.atan2(camera.position.x - x, camera.position.z - z), 0);
    const k = 1 + SHADOW.bounce * Math.abs(Math.sin(2 * Math.PI * phase));
    c.shadow.position.set(x, SHADOW.y, z);
    c.shadow.scale.set(SHADOW.w * k * (herd ? CRW / CW : 1), 1, SHADOW.d * k);
    scene.add(c.mesh, c.shadow);
  }
  return (shot.extras || []).length ? { extrasDropped: shift.dropped, extrasOut: out } : {};
}

// @mob (crowd.js): one InstancedMesh for the whole crowd. The atlas holds MOB.looks looks x MOB.frames mood poses (drawn once
// per series and mood, from the same stickman drawer as every extra); each person picks its frame from the time and its own
// phase in the vertex shader, so the whole crowd is one draw call and still a pure function of the frame's time.
const mobAtlas = new Map(), mobGeo = new Map();
function atlasFor(action) {
  const key = `${data.series.slug}:${action}`;
  if (mobAtlas.has(key)) return mobAtlas.get(key);
  const { looks, frames, cell, cols } = MOB, rows = Math.ceil((looks * frames) / cols), hz = action === "cheer" ? MOOD.cheerHz : action === "angry" ? MOOD.shakeHz : 0;
  const atlas = Object.assign(document.createElement("canvas"), { width: cols * cell, height: rows * cell }), g = atlas.getContext("2d");
  const tmp = Object.assign(document.createElement("canvas"), { width: CW, height: CH });
  for (let l = 0; l < looks; l++) {
    const e = { kind: "crowd", variant: `mob${l}` }, look = extraLook(data.series.slug, e), id = `${key}:${l}`;
    for (let j = 0; j < frames; j++) {
      const mood = moodAt(action, hz ? j / (frames * hz) : 0, id);
      drawStickman(tmp, { seed: id, ...look, color: look.top.color, boil: 0, lid: 0, breath: 0, mouth: 0, t: 0, phase: 0, mood, px: 0.3, action: action === "neutral" ? "idle" : action, facing: "camera",
        expression: action === "angry" ? "angry" : MOOD_EXPRESSION[action] || "neutral" });
      const k = l * frames + j;
      g.drawImage(tmp, 0, 0, CW, CH, (k % cols) * cell, Math.floor(k / cols) * cell, cell, cell);
    }
  }
  const tex = new THREE.CanvasTexture(atlas);
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, uT: { value: 0 }, uHz: { value: hz }, uHop: { value: action === "cheer" ? MOOD_HOP : 0 }, uRight: { value: new THREE.Vector3(1, 0, 0) } },
    alphaTest: 0.3, depthWrite: true, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 iPos; attribute vec3 iVar; varying vec2 vUv; uniform float uT, uHz, uHop; uniform vec3 uRight;
      void main() {
        float f = uHz > 0.0 ? floor(fract(uT * uHz + iVar.y) * ${frames}.0) : 0.0;
        float cell = iVar.x * ${frames}.0 + f, col = mod(cell, ${cols}.0), row = floor(cell / ${cols}.0);
        vUv = vec2((col + uv.x) / ${cols}.0, 1.0 - (row + 1.0 - uv.y) / ${rows}.0);
        float hop = uHop * max(0.0, sin(6.2831853 * f / ${frames}.0));
        vec3 p = iPos + uRight * position.x * iVar.z + vec3(0.0, position.y * iVar.z + hop, 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: "uniform sampler2D map; varying vec2 vUv; void main() { vec4 c = texture2D(map, vUv); if (c.a < 0.3) discard; gl_FragColor = vec4(c.rgb, 1.0); }" });
  const out = { mat };
  mobAtlas.set(key, out);
  return out;
}
/** the shot's @mob, added to the scene; returns { mob: count } or {} */
function drawMob(shot, t) {
  const m = shot.mob;
  if (!m) return {};
  const { mat } = atlasFor(m.action), gkey = `${data.story.seed}:${m.count}:${m.width}`;
  if (!mobGeo.has(gkey)) {
    const people = layoutMob(data.story.seed, m), geo = new THREE.InstancedBufferGeometry();
    geo.index = CARD_GEO.index; geo.setAttribute("position", CARD_GEO.attributes.position); geo.setAttribute("uv", CARD_GEO.attributes.uv);
    geo.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(people.flatMap((p) => [p.x, 0, p.z])), 3));
    geo.setAttribute("iVar", new THREE.InstancedBufferAttribute(new Float32Array(people.flatMap((p) => [p.look, p.phase, p.scale])), 3));
    geo.instanceCount = people.length;
    mobGeo.set(gkey, geo);
  }
  camera.updateMatrixWorld();
  mat.uniforms.uT.value = t;
  mat.uniforms.uRight.value.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
  const mesh = new THREE.Mesh(mobGeo.get(gkey), mat);
  mesh.frustumCulled = false; mesh.renderOrder = 0.9; mesh.userData.dofBack = true;
  scene.add(mesh);
  return { mob: m.count };
}

/** sky lock: a camera looking up (a low angle) brings sky items down toward the middle of the frame. Returns
 *  z -> how far to raise a sky item at depth z so it keeps the height it shows a level camera (times
 *  STYLE.items.skyLock), or null (off, or the camera looks level / down). From the shot's opening framing
 *  (camAt(0)): a pure function of the shot, so every frame and chunk agrees, and camera moves still move the sky. */
function skyLift(camAt) {
  const k = STYLE.items?.skyLock || 0;
  if (!k) return null;
  camAt(0);
  camera.updateMatrixWorld();
  const d = camera.getWorldDirection(new THREE.Vector3()), tan = d.y / Math.hypot(d.x, d.z), z0 = camera.position.z;
  return tan > 0 ? (z) => k * tan * Math.max(0, z0 - z) : null;
}

/** @item World Items (shot.items): each card at its path's place for shot fraction u (a travel shot's scroll moves it
 *  by its depth's parallax), turned to the camera, then animated (items.js updateCard) */
function drawItems(shot, n, u, shift, sky = null) {
  const info = [];
  for (const it of shot.items || []) {
    const key = `${it.id}:${it.object}:${it.layer}`;
    if (!itemCards.has(key)) itemCards.set(key, itemCard(lookup("objects", it.object), { tag: it.id, seed: data.story.seed, layer: it.layer }));
    const c = itemCards.get(key), [x, z] = itemPlace(it, u, shift);
    c.y = it.y;
    c.root.position.set(x, it.y, z);
    c.root.rotation.set(0, Math.atan2(camera.position.x - x, camera.position.z - z), 0);
    const st = updateCard(c, { t: n / FPS, boil: Math.floor(n / BOIL_FRAMES), ...stateAt(it, n), facing: it.facing });
    if (sky && it.layer === "sky") c.root.position.y += sky(z);
    // picked up: gone from the swap on; dropped: there from the swap on
    const by = shot.actors.find((a) => a.item === it.id && (a.action === "pickup" || a.action === "drop"));
    c.root.visible = !by || (by.action === "pickup" ? actU(by, u) < GIVE.swap : actU(by, u) >= GIVE.swap);
    c.root.userData.dofBack = it.layer !== "stage"; // dofPass: scenery blurs with the set
    scene.add(c.root);
    info.push(`${it.id} ${it.object}${st ? ` ${st}` : ""} x ${c.root.position.x.toFixed(2)}`);
  }
  return info.length ? { items: info.join("; ") } : {};
}

/** cut material m below world height y (a rider inside an item); the plane is reused frame to frame */
function clipAt(m, y) {
  m.clippingPlanes ??= [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];
  m.clippingPlanes[0].constant = -y;
}

/** World Item texture cache counters (items.js itemStats); reset: start counting again (render.mjs, per chunk) */
window.itemStats = (reset = false) => itemStats(reset);

/** smallest figure height as a fraction of frame height, and whether every head, foot and card edge is in frame */
function measure(spots) {
  camera.updateMatrixWorld();
  let figure = 1, inFrame = true;
  for (const [x, z] of spots) {
    const feet = new THREE.Vector3(x, 0, z).project(camera), head = new THREE.Vector3(x, FIG_H, z).project(camera);
    figure = Math.min(figure, (head.y - feet.y) / 2);
    const half = (BODY_CARD_W / 2) * (head.y - feet.y) / FIG_H; // figure half-width in NDC-ish units at that depth
    inFrame &&= feet.y >= -1 && head.y <= 1 && Math.abs(feet.x) + half * (H / W) <= 1;
  }
  return { figure, inFrame };
}

const EXTRA = { color: "#8a8a8a", eyes: "dots" }; // generic grey extras (cast sheet carriers), not cast

/** cast sheet image: one character on a plain background. pose: idle | walk | talk | stagger | lie | eat | give |
 *  carried (between two grey extras); expression for the face (none given: the cast member's default) */
window.renderCast = ({ castId, pose, look: castLook = null, expression = castOf(castId, castLook).default_expression }) => {
  scene = new THREE.Scene();
  scene.background = new THREE.Color("#f4f1ea");
  const props = castOf(castId, castLook).props;
  const o = { boil: 0, lid: 0, breath: 0, mouth: 0, t: 0.3, phase: 0, action: "idle", facing: "camera", expression, props, look: castLook };
  let cam = [0, 0.82, 2.6], look = [0, 0.8, 0], y = 0, roll = 0;
  if (pose === "walk") Object.assign(o, { action: "walk", facing: "right", phase: 0.25 });
  if (pose === "talk") Object.assign(o, { action: "talk", mouth: 0.8 });
  if (pose === "cheer") Object.assign(o, { action: "cheer", mood: { k: 1, bounce: 0, shake: 0 } });
  if (pose === "angry") Object.assign(o, { action: "angry", mood: { k: 1, bounce: 0, shake: 0.5 } });
  if (pose === "stagger") Object.assign(o, { action: "stagger", facing: "right", phase: 0.3, stagger: { sway: 0.7, buckle: 0.6 } });
  if (pose === "lie" && sits(castId)) Object.assign(o, { action: "lie" });
  else if (pose === "lie") { Object.assign(o, { action: "lie" }); roll = -Math.PI / 2; y = LIE.lift; cam = [0, 0.62, 2.9]; look = [0, 0.3, 0]; }
  // eat / give: with what the character holds (no built-in prop exists any more to borrow: an apple or a medal may not
  // be in the library), else with empty hands: the arm still comes up to the mouth / out to the partner
  if (pose === "eat") {
    const side = props[0]?.hand === "left" ? -1 : 1;
    Object.assign(o, { action: "eat", facing: "right", props, eat: { k: 1, chew: 0.6, side }, mouth: 0.25 });
  }
  if (pose === "give") {
    Object.assign(o, { action: "give", facing: "right", props: props[0] ? withProp(props, props[0].kind, "right") : props, reach: { side: 1, k: 1 } });
  }
  if (pose === "carried") {
    Object.assign(o, { action: "carried", phase: 0.2 });
    y = CARRIED_LIFT; cam = [0, 1.0, 3.3]; look = [0, 0.95, 0];
    for (const [id, x] of [["extra:left", -HOLD_GAP], ["extra:right", HOLD_GAP]]) {
      const c = card(id), side = x < 0 ? 1 : -1;
      drawStickman(c.cv, { seed: `${data.series.slug}:${id}`, ...EXTRA, boil: 0, lid: 0, breath: 0, mouth: 0, t: 0.3,
        phase: 0, action: "carry", facing: "camera", expression: "neutral", reach: { side, k: 1 } });
      c.tex.needsUpdate = true;
      c.mesh.position.set(x, 0, 0); c.mesh.rotation.set(0, 0, 0);
      scene.add(c.mesh);
    }
  }
  const cd = creatureOf(castId);
  if (cd && pose !== "carried") { // frame the creature at its own size: centred on it, backed off for a big one
    const m = creatureSize(cd), h = (CARD_H * m.top) / CH, w = (CARD_H * m.half) / CH, z = Math.max(1, w / 0.42, h / 1.3);
    cam = [0, h * 0.5 + 0.02, 2.6 * z]; look = [0, h * 0.5, 0];
  }
  scene.add(drawCard(castId, o));
  const tall = (CARD_H * (cd ? creatureSize(cd).top : figurePx(bodyOf(castId).build))) / CH;
  cards[castId].mesh.position.set(pose === "lie" && !sits(castId) ? -tall / 2 : 0, y, pose === "carried" ? HELD_Z : 0);
  cards[castId].mesh.rotation.set(0, 0, roll);
  camera.fov = 45;
  camera.position.set(...cam);
  camera.up.set(0, 1, 0);
  camera.lookAt(...look);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  return png();
};

/** which WebGL implementation is drawing (SwiftShader vs the real GPU): vendor, renderer, GL version strings */
window.glInfo = () => {
  const gl = renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
  return {
    vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    version: gl.getParameter(gl.VERSION),
  };
};

/** geometry-only check, no rendering: build every set and variant (buildSet throws on a stage-clearance break) and
 *  sweep the world shift across the whole band; per set/variant/seed the worst loop excess (see world.loopExcess) */
window.loopCheck = ({ seeds = [0, 687360865], steps = 120 } = {}) => {
  const out = [];
  for (const seed of seeds) for (const set of SETS) for (let variant = 0; variant < (VARIANTS[set] || 1); variant++) {
    const g = buildSet(set, seed, variant), named = [];
    g.traverse((m) => { if (m.name && !named.includes(m.name)) named.push(m.name); });
    let worst = { excess: -Infinity, row: "none" };
    for (let k = 0; k < steps; k++) { // 0.237-unit steps: no layout period divides them, ~1.0 band sweep
      const r = loopExcess(g, 0.01 + k * 0.237);
      if (r.excess > worst.excess) worst = r;
    }
    out.push({ set, variant, seed, ...worst, named });
  }
  return out;
};

window.engineReady = true;
