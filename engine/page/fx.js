// particles and water: dust, rings, glows, @fx hit / fire / smoke / sparks / explode, ripples.
import * as THREE from "three";
import { STYLE } from "./style.js";
import { rng } from "./rng.js";
import { HIT } from "./motion.js";
import { setLamps } from "./world.js";
import { lookup } from "./library.js";
import { stateAt } from "./items.js";
import { emit, tailOf, ANCHOR_Y } from "./fx3d.js";
import { itemPlace } from "./layout.js";
import { FPS, H, SHADOW, camera, data, lerp, scene } from "./state.js";


/** soft dark ellipse texture for contact shadows (radial gradient, no randomness) */
export const SHADOW_TEX = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.55, "rgba(255,255,255,0.6)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
export const SHADOW_GEO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
// ambient dust motes (style.js ambient.dust): one Points cloud, positions a pure function of (seed, t): each mote has a
// seeded home in the stage volume, rises DUST.rise units/s (wrapping), and sways on its own phase. Drawn over the set,
// under the cards (renderOrder 0.8), so a mote never covers a face.
const DUST_BOX = { x: [-4.5, 4.5], y: [0.05, 3.2], z: [-2, 3.5] };
const dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: SHADOW_TEX, transparent: true, depthWrite: false,
  fog: false, sizeAttenuation: true }));
dust.renderOrder = 0.8;
dust.frustumCulled = false;
let dustHome = [];
export function buildDust(seed) {
  const D = STYLE.ambient?.dust, N = D?.count ?? 0, R = rng(seed, "dust"), at = ([a, b]) => a + (b - a) * R();
  dustHome = Array.from({ length: N }, () => ({ x: at(DUST_BOX.x), y: at(DUST_BOX.y), z: at(DUST_BOX.z), ph: R() * 6.2832, hz: 0.15 + R() * 0.25 }));
  dust.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  if (D) { dust.material.size = D.size; dust.material.opacity = D.alpha; dust.material.color.set(D.color); }
}
/** move the motes to time t and add them to the scene (none in rain or storm, where the weather fills the air) */
export function drawDust(t, layers) {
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
// the impact ring of @fx hit: a billboard of five stars that spin, grow and fade over HIT.ring seconds
let ringTex; // built on first use (canvasTex is defined further down)
const ringTexture = () => (ringTex ??= canvasTex(256, (g, s) => {
  g.fillStyle = "#ffd93b"; g.strokeStyle = "#3a2a10"; g.lineWidth = 6; g.lineJoin = "round";
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5 - Math.PI / 2, cx = s / 2 + Math.cos(a) * s * 0.33, cy = s / 2 + Math.sin(a) * s * 0.33;
    g.beginPath();
    for (let j = 0; j < 10; j++) { const r = j % 2 ? s * 0.045 : s * 0.1, t = (j * Math.PI) / 5 - Math.PI / 2; g[j ? "lineTo" : "moveTo"](cx + Math.cos(t) * r, cy + Math.sin(t) * r); }
    g.closePath(); g.fill(); g.stroke();
  }
}));
function drawRing(at, t) {
  const k = t / HIT.ring, mat = new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, opacity: 1 - k, depthTest: false, depthWrite: false, fog: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  m.position.set(...at); m.quaternion.copy(camera.quaternion); m.rotateZ(2.5 * k); m.scale.setScalar(0.5 + 1.3 * (1 - (1 - k) ** 2)); m.renderOrder = 1.6;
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
export function drawFx(shot, n, place2) {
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
export function drawWater(c, x, z, yaw, t, key, water) {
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
