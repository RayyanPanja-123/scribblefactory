// the layers around the cast: foreground, fog, weather, animals, extras, mobs, items, popups.
import * as THREE from "three";
import { STYLE } from "./style.js";
import { rng } from "./rng.js";
import { FG_KINDS, foregroundCanvas } from "./foreground.js";
import { setKind } from "./world.js";
import { fogAlpha, fogCanvas, paintBack, strikeAt, paint } from "./weather.js";
import { CARRIED_LIFT, gaitPhase, actU, GIVE } from "./actions.js";
import { gallopPhase, DW, DH, drawDog, barkAmount } from "./dog.js";
import { BOIL_FRAMES, itemCard, updateCard, stateAt } from "./items.js";
import { fitCrowd, HEAD_GROW, placeExtras, extraLook, moodAt, MOOD_EXPRESSION, MOOD } from "./extras.js";
import { creature, CRW, drawCreature } from "./creatures.js";
import { CH, drawStickman, FIGURE_PX, CW } from "./stickman.js";
import { MOB, layoutMob } from "./crowd.js";
import { itemDef, lookup } from "./library.js";
import { CREATURE_GEO, card, charSeed, lidAt } from "./figure.js";
import { INDOOR_BACK, MOOD_HOP, fallY, growRect, headRect, itemPlace, overlap, placeAt, rect, travelSpeed, visibleRange } from "./layout.js";
import { BACK_K, CARD_GEO, DOG_GEO, DOG_SHADOW, FIG_H, FOG, FPS, H, SHADOW, W, backMesh, bg, btex, camera, data, extrasByShot, flatCam, fogMeshes, fogTex, itemCards, overlay, rad, renderer, scene, setFogTex, wg, wtex } from "./state.js";


// foreground silhouette (foreground.js): one plane, placed per shot in world space, over the cast (no depth test)
export const fgTex = new Map(), fgByShot = new Map();
const fgMesh = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
  transparent: true, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide })), { renderOrder: 2, frustumCulled: false });

/** per shot, once: the foreground silhouette { kind, side, pos, quat, w, h } or null. The set decides (seeded) whether
 *  it has one and which; the shot picks the side. Placed from the mid-move camera in the outer `edge` band, top
 *  down to above the captions, `depth` of the way to the subject, so the move gives it parallax. Dropped for the shot
 *  when, at the move's start, middle or end, its inner edge would leave the band (pushed out of frame, or far into it), into the caption zone, or over the
 *  head of the subject or anyone talking. Never in travel shots (the world scrolls past). */
export function foregroundFor(shot, subject, camAt, placeAt2) {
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
export function drawForeground(shot, fg) {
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

const POPUP = { red: "#d6322c", green: "#2e9e4f", yellow: "#e0a800", blue: "#2f6fd6", white: "#444444" };
/** @fx popup: UI windows (title bar + text) over the finished frame, bouncing in; drawn with the frame, so cuts and wipes carry them */
export function drawPopups(n, ctx) {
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

/** fog layers: a soft drift plane per layer, behind the cast, drifting slowly (and with a travel shot's scroll) */
export function drawFog(layers, t, shift) {
  layers.filter((l) => fogAlpha(l.weather)).forEach((l, i) => {
    if (!fogTex) {
      setFogTex(new THREE.CanvasTexture(fogCanvas(data.story.seed)));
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
export function drawBackWeather(layers, t) {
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
export function drawWeather(shot, layers, n, t, place) {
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

/** dog cards: gallop phase from distance travelled (scroll + own move), barks start at the shot's bark cue */
export function drawAnimals(shot, animals, n, kf, u) {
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

/** per shot, once: Map extra id -> { start, dx } (where it stands, or its run's shift) or null (dropped for this
 *  shot), plus .dropped. The crowd is first re-laid across the visible width (extras.js fitCrowd); then no extra's
 *  head may overlap a cast member's head or hat on screen (cast box + 6%): see extras.js placeExtras. */
export function extrasFor(shot, camAt, placeAt2) {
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
export function drawExtras(shot, n, kf, u, shift) {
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
export function drawMob(shot, t) {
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
export function skyLift(camAt) {
  const k = STYLE.items?.skyLock || 0;
  if (!k) return null;
  camAt(0);
  camera.updateMatrixWorld();
  const d = camera.getWorldDirection(new THREE.Vector3()), tan = d.y / Math.hypot(d.x, d.z), z0 = camera.position.z;
  return tan > 0 ? (z) => k * tan * Math.max(0, z0 - z) : null;
}

/** @item World Items (shot.items): each card at its path's place for shot fraction u (a travel shot's scroll moves it
 *  by its depth's parallax), turned to the camera, then animated (items.js updateCard) */
export function drawItems(shot, n, u, shift, sky = null) {
  const info = [];
  for (const it of shot.items || []) {
    const def = itemDef(shot, it), key = `${it.id}:${it.object}:${def.view ?? ""}:${it.layer}`;
    if (!itemCards.has(key)) itemCards.set(key, itemCard(def, { tag: it.id, seed: data.story.seed, layer: it.layer }));
    const c = itemCards.get(key), [x, z] = itemPlace(it, u, shift);
    const y = it.fall ? fallY(it.fall, n, FPS) : it.y;
    c.y = y;
    c.root.position.set(x, y, z);
    c.root.rotation.set(0, Math.atan2(camera.position.x - x, camera.position.z - z), 0);
    const st = updateCard(c, { t: n / FPS, boil: Math.floor(n / BOIL_FRAMES), ...stateAt(it, n), facing: def.view ? "right" : it.facing }); // a head-on view is not mirrored
    if (sky && it.layer === "sky") c.root.position.y += sky(z);
    // picked up: gone from the swap on; dropped: there from the swap on
    const by = shot.actors.find((a) => a.item === it.id && (a.action === "pickup" || a.action === "drop"));
    c.root.visible = !by || (by.action === "pickup" ? actU(by, u) < GIVE.swap : actU(by, u) >= GIVE.swap);
    c.root.userData.dofBack = it.layer !== "stage" && it.layer !== "front"; // dofPass: scenery blurs with the set
    scene.add(c.root);
    info.push(`${it.id} ${it.object}${st ? ` ${st}` : ""} x ${c.root.position.x.toFixed(2)}`);
  }
  return info.length ? { items: info.join("; ") } : {};
}

/** cut material m below world height y (a rider inside an item); the plane is reused frame to frame */
export function clipAt(m, y) {
  m.clippingPlanes ??= [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];
  m.clippingPlanes[0].constant = -y;
}
