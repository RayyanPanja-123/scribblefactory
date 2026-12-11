// Frame renderer. Deterministic: frame n -> time n / FPS, every random value from rng(seed, keys).
// render.mjs calls setup(data) once, then renderFrame(n) or renderCast(pose) per image (PNG data URL back).
import * as THREE from "three";
import { buildSet, addWorld, VARIANTS, setKind, setInk, setHazeAlt, scrollSet, loopExcess, SETS } from "./world.js";
import { all, setLibrary, lookup, loadImages } from "./library.js";
import { usePreset, STYLE } from "./style.js";
import { cloudWash, shakeTriggers, mouthCurve, mouthCycles, heldFrame, fovPunch, hitFov, dofBlur, moodLook, popinScale } from "./motion.js";
import { fadePlan, layersAt } from "./weather.js";
import { propsByShot, LIE, heightAt, heldPlace, SIT, poseMix, REST, CARRIED_LIFT, HELD_Z, withProp, HOLD_GAP } from "./actions.js";
import { setVariant, rng } from "./rng.js";
import { FEET_Y, CH, FIGURE_PX, smearsOf, skeleton, figurePx, drawStickman } from "./stickman.js";
import { glide } from "./borrowed.js";
import { BOIL_FRAMES, cardHalf, RIDER_ORDER, itemStats } from "./items.js";
import { measure as creatureSize } from "./creatures.js";
import { goPose } from "./worldlayout.js";
import { cameraLife, clampByShot, fastClamp, setFov, setShakes, shotCamera, targetOf } from "./camera.js";
import { applyBuilds, bodyLife, bodyOf, card, castOf, charSeed, creatureDrop, creatureOf, dirtOf, drawCard, figure, lying, mountedTop, mouth, poseOf, setMouth, sits } from "./figure.js";
import { buildDust, drawDust, drawFx, drawWater } from "./fx.js";
import { clipAt, drawAnimals, drawBackWeather, drawExtras, drawFog, drawForeground, drawItems, drawMob, drawPopups, drawWeather, extrasFor, fgByShot, fgTex, foregroundFor, skyLift } from "./layers.js";
import { MOOD_HOP, goOf, hopOf, overlap, pinFar, placeAt, placeMarkers, rect, setMapPose, shotFrame, travelOf } from "./layout.js";
import { dofPass, drawCloudWash, grade } from "./post.js";
import { drawHero, loadHeroes } from "./hero/index.js";
import { film } from "./film.js";
import { BACK_K, BODY_CARD_W, CARD_H, FIG_H, FPS, FRONT_ORDER, FRONT_Z, H, SHADOW, SUBJECT_MARGIN, W, WIPE, bcv, btex, camera, canvas, cards, cg, comp, data, extrasByShot, fadeByShot, fogTex, hiddenByShot, itemCards, lerp, rad, renderer, scene, setData, setFadeByShot, setFogTex, setH, setOwnedProps, setScene, setW, sets, shotIdx, variantByShot, wcv, wtex } from "./state.js";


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
  setScene(new THREE.Scene());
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
  setW(w); setH(h);
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  Object.assign(wcv, { width: W, height: H }); Object.assign(comp, { width: W, height: H });
  Object.assign(bcv, { width: W * BACK_K, height: H * BACK_K });
  wtex.dispose(); btex.dispose(); // re-allocated at the new size on next upload
}

window.setup = async (d) => {
  usePreset(d.series?.style?.preset); // first: a bad preset name fails the job before anything is built
  frameSize(d.story.width ?? 1080, d.story.height ?? 1920);
  setData(d); hiddenByShot.clear(); variantByShot.clear(); extrasByShot.clear(); fgByShot.clear(); clampByShot.clear(); itemCards.clear();
  for (const t of fgTex.values()) t.dispose();
  fgTex.clear();
  setShakes(shakeTriggers(d.story));
  shotIdx.clear(); (d.story.shots || []).forEach((s, i) => shotIdx.set(s.id, i));
  buildDust(d.story.seed);
  setFadeByShot(fadePlan(d.story.shots || []));
  fogTex?.dispose(); setFogTex(null);
  setLibrary(d); // library/{props,sets,creatures,actions}.json: every custom item, one registry (library.js)
  await loadImages(); // pictures of image shapes, before anything draws
  await loadHeroes(d); // @hero modules of the part (hero/index.js)
  setOwnedProps(propsByShot(d.story.shots || [], Object.fromEntries((d.series.cast || []).map((c) => [c.id, castOf(c.id).props])),
    (id, look) => castOf(id, look).props,
    (it) => lookup("objects", it.object).prop ?? null));
  setMouth(d.phrases ? mouthCurve(mouthCycles(d.phrases.words, d.phrases.phrases), d.story.duration_frames) : mouth);
  for (const k of Object.keys(sets)) delete sets[k];
  let runStart = null; // variant = hash(set, first shot id of the run): props never jump between cuts on one set
  (d.story.shots || []).forEach((s, i, all) => {
    if (i === 0 || all[i - 1].set !== s.set) runStart = s.id;
    variantByShot.set(s.id, setVariant(s.set, runStart, VARIANTS[s.set] || 1));
  });
};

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
        if (hidden.has(id) || !pc.solid) continue; // a floor decal (a dock deck, a rug) cannot block the view of anyone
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
    case "fade": // dip through black: the old shot to black at the middle, the new one from it
      cg.drawImage(e < 0.5 ? fromCv : canvas, 0, 0);
      cg.globalAlpha = 1 - Math.abs(2 * e - 1); cg.fillStyle = "#000"; cg.fillRect(0, 0, W, H);
      break;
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
    const cw = cloudWash(s, (n - s.start_frame) / (s.end_frame - s.start_frame)); // a world climb / dive passes through a cloud bank
    if (cw) {
      cg.clearRect(0, 0, W, H); cg.drawImage(canvas, 0, 0); drawCloudWash(cg, cw.k, cw.h);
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
  if (!shot.flow || !prev || prev.set !== shot.set || shot.transition || shot.camera.alone || prev.camera.alone || shot.hero || prev.hero) return null;
  const len = Math.min(FLOW_FRAMES, Math.floor((shot.end_frame - shot.start_frame) * 0.6));
  if (len < 2 || n - shot.start_frame >= len) return null;
  drawShot(prev, prev.end_frame - 1, false);
  const f = scene.fog; // the old shot's clip distance and fog come along: a glide down from a bird's-eye climb would be fogged out / clipped at once
  return { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, far: camera.far, fog: f && { color: f.color.clone(), near: f.near, far: f.far }, p: (n - shot.start_frame) / len };
}

let pose = null; // the camera's pose after the last drawShot (position, rotation, fov)
const poseNow = () => ({ pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov });

/** frames whose camera may move fast enough to smear (a probe draw of the frame before is only paid for these) */
function blurCandidate(shot, n) {
  const B = STYLE.camera.blur, C = shot.camera;
  if (!B || C.alone) return false;
  return shot.twist || !!C.path || !!shot.hop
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

/** @hero shot: the module's own scene through the hero stage (hero/index.js) into the canvas, then the series grade and the
 *  shot's @mood over it like any shot; the hero camera is the pose the speed blur reads */
function drawHeroShot(shot, n) {
  const h = drawHero(shot, n);
  pose = { pos: h.camera.position.clone(), quat: h.camera.quaternion.clone(), fov: h.camera.fov };
  if (h.grade) grade(moodLook(data.story.shots, shotIdx.get(shot.id), h.frame));
  return { hero: shot.hero, angle: "hero", fov: +h.camera.fov.toFixed(3) };
}

function drawShot(shot, n, flow = true) {
  if (shot.hero) return drawHeroShot(shot, n);
  const from = flow ? flowFrom(shot, n) : null; // the old pose first: the scene is then drawn afresh for this shot
  const alone = !!shot.camera.alone;
  if (alone) shot = aloneOf(shot);
  const kf = Math.min(Math.max(heldFrame(data.story, shot, n), shot.start_frame), shot.end_frame - 1); // held frame for shot motion (paused on a hit)
  const u = (kf - shot.start_frame) / (shot.end_frame - shot.start_frame), t = n / FPS;
  const group = useSet(shot);
  if (alone) { group.visible = false; scene.background = new THREE.Color("#f4f1ea"); scene.fog = null; } // the plain sheet background
  setMapPose(null);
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
    setMapPose(pose); // the shot's @items stand on the map, not beside the walkers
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
    const far = lerp(from.far, camera.far, e), f = scene.fog;
    if (far !== camera.far) { camera.far = far; camera.updateProjectionMatrix(); }
    if (f && from.fog) scene.fog = new THREE.Fog(from.fog.color.clone().lerp(f.color, e), lerp(from.fog.near, f.near, e), lerp(from.fog.far, f.far, e));
  }
  pose = poseNow();
  setHazeAlt(camera.position.y);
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
    o.yawLook = o.facing === "camera" ? Math.max(-1, Math.min(1, Math.sin(turn + rad(a.rot_y_deg || 0))) * STYLE.stickman.yawFace) : 0; // a character at an angle: the face slides across the head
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
  const look = moodLook(data.story.shots, shotIdx.get(shot.id), kf);
  grade(look);
  film(look, n); // STYLE.film (film.js); nothing at all while it is null and the mood has no fade / flash
  const travel = shot.travel ? { travel: `${shot.travel.speed} u/s ${dir < 0 ? "left" : "right"}, shift ${shift.toFixed(2)}`
    + `, loop excess ${(({ excess, row }) => `${excess.toFixed(3)} (row z ${row})`)(loopExcess(group, shift))}` } : {};
  return { ...(clamp ? { camClamp: clamp } : {}), life: lives, angle: shot.camera.angle, trauma: +shake.toFixed(4), fov: +camera.fov.toFixed(3), fg: fg?.kind ?? null, hidden: hidden.size, gestures, dogs: animals.length, ...(fxCount ? { fx: fxCount } : {}), ...mobInfo, ...extras, ...items, ...travel, ...weather,
    ...measure(shot.actors.map(place)) };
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
  setScene(new THREE.Scene());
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
