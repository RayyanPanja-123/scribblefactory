// the cast on stage: cards, faces, mouth and lids, body life and poses, builds and dirt.
import * as THREE from "three";
import { CRW, RIDE, creature, measure as creatureSize, creatureAnchors, drawCreature } from "./creatures.js";
import { CW, FEET_Y, CH, figurePx, FIGURE_PX, hipPx, drawStickman, skeleton } from "./stickman.js";
import { STYLE } from "./style.js";
import { rng } from "./rng.js";
import { popAt, gesturePlan, gestureAmount, isReactionClose, speechEnv, stressBob, pointAmount, waveAmount, idleLife, lookTarget } from "./motion.js";
import { gaitPhase, wearOn, actU, sideToward, collapseAt, BUILTIN_ACTIONS, customPose, donDef, staggerAt, ITEM_REACH, itemSide, giveAt, GIVE, handOf, withProp, eatAt, LIE, zzzAt } from "./actions.js";
import { BOIL_FRAMES } from "./items.js";
import { BUILTIN_WARDROBE } from "./wardrobe.js";
import { lookup } from "./library.js";
import { MOOD_EXPRESSION, moodAt } from "./extras.js";
import { SHADOW_GEO, SHADOW_TEX } from "./fx.js";
import { MOOD_HOP, itemPlace, shotFrame, travelSpeed } from "./layout.js";
import { ANGLES, CARD_GEO, CARD_H, CARD_W, FPS, H, LID, SHADOW, W, cards, data, lerp, rad, shotIdx } from "./state.js";


export function card(id, geo = CARD_GEO, w = CW, h = CH) {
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
export const castOf = (id, look) => {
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
export const charSeed = (id) => `${data.series.slug}:${id}`; // same look in every part and on the cast sheet

/** eyelid 0 | 0.5 | 1 at frame f (style.js stickman.life.blink): seeded gaps per key. turn [i, N]: named cast member i
 *  of N starts blinks only in its own blink.slot-frame slots (slot index mod N = i), so no two ever blink together;
 *  extras pass none (a seeded phase is enough at their size). */
export function lidAt(f, key, turn = null) {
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

export let mouth = new Float32Array(0); // per-frame mouth opening for the whole part (motion.js), built in setup

/** drawStickman options for cast member id (look from series.json), merged over the per-frame options o */
export function figure(id, o) {
  const cast = castOf(id, o.look);
  const { top, headwear, legwear, props, eyes, headless = false, hair, facial_hair, footwear, back, accessory, face, flame, flame_color } = cast;
  return { seed: charSeed(id), color: top.color, top, headwear, legwear, props, eyes, headless, flame, flame_color, // flame: creatures only
    hair, facial_hair, footwear, back, accessory, face, // wardrobe slots (wardrobe.js); a look's "none" takes one off
    creature: creatureOf(id), build: bodyOf(id).build, ...o };
}

/** the cast member's body definition (creatures.js): every cast member has one, default human. A legacy "stickman"
 *  body is the human. */
export const bodyOf = (id) => { const b = castOf(id).body; return creature(!b || b === "stickman" ? "human" : b); };
/** the cast member's drawn creature (creatures.js drawCreature), or null for a humanoid (drawStickman with its build) */
export const creatureOf = (id) => { const d = bodyOf(id); return d.rig === "humanoid" ? null : d; };
/** a creature that sits down for lie / collapse (every rig but biped, which lies down like a stickman) */
export const sits = (id) => creatureOf(id)?.rig !== undefined && creatureOf(id).rig !== "biped";
/** world units a non-wide camera comes down to frame a subject shorter than the default human at its own height */
export const creatureDrop = (id) => {
  const d = creatureOf(id), top = d ? creatureSize(d).top : figurePx(bodyOf(id).build);
  return Math.max(0, (CARD_H * (FIGURE_PX - top)) / CH * 0.85);
};
export const CREATURE_GEO = new THREE.PlaneGeometry(CARD_W * (CRW / CW), CARD_H).translate(0, CARD_H / 2 - CARD_H * (1 - FEET_Y / CH), 0);
// a ridden creature (@ride): the same card with RIDE.room px of headroom on top for the rider
const RIDDEN_H = CARD_H * (CH + RIDE.room) / CH;
const RIDDEN_GEO = new THREE.PlaneGeometry(CARD_W * (CRW / CW), RIDDEN_H)
  .translate(0, RIDDEN_H / 2 - RIDDEN_H * (1 - (FEET_Y + RIDE.room) / (CH + RIDE.room)), 0);
/** px from the ground to the top of a mounted pair: the mount's back plus the rider from the hip up */
export const mountedTop = (mountId, riderId) => -creatureAnchors(creatureOf(mountId)).back[0][1][1] - RIDE.sink
  + figurePx(bodyOf(riderId).build) - (FEET_Y - hipPx(bodyOf(riderId).build));

/** @fx dust | debris | explode on <cast> leaves them dusty from that frame to the part's end: 0 clean .. 1 filthy (two hits).
 *  A pure function of (story, frame), so any frame renders alone. */
const DIRTIES = new Set(["dust", "debris", "explode"]);
export const dirtOf = (id, n) => Math.min(1, 0.5 * (data.story.effects || []).filter((e) => e.on === id && e.frame <= n && DIRTIES.has(e.kind)).length);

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
export function applyBuilds(group, shot, n) {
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

export function drawCard(id, o, rim = false) {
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
export function drawnFit(def, angle, fill) {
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

const ownMove = (a) => (a.end_pos ? Math.hypot(a.end_pos[0] - a.start_pos[0], a.end_pos[1] - a.start_pos[1], (a.end_y ?? a.start_y ?? 0) - (a.start_y ?? 0)) : 0);

/** a standing stickman's motion life at frame F (shotFrame) from its poses at neighbouring frames of the same shot:
 *  { velLean degrees, squash (height share), prev: { facing, k: skeleton } for smears }. Speeds are backward
 *  differences, except on the shot's first frame (a cut: nothing before it), which looks one frame ahead; samples
 *  never leave the shot. style.js stickman.life; pure (poses recomputed, never kept from an earlier frame). */
export function bodyLife(shot, a, o, F) {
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
export function poseOf(F, a, px = 1) {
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
    away: !!a.back && !walking, // @at ... away: seen from behind (o.back is the wardrobe slot)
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

/** 0..1 how far actor a lies at frame kf of shot (lie 1, collapse its fall, else 0): framing follows it down */
export const lying = (a, kf, shot) => (a.action === "lie" ? 1 : a.action === "collapse"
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
    // drawn in profile, face up: the card rolls 90 degrees, so the facing is the one whose front ends up on top (the
    // head goes the way the actor faced; a mirrored "left" card rolled clockwise lies head right, face up)
    o.facing = roll.sign < 0 ? "left" : "right";
    o.faceHalf = true; // one eye, not two: a profile
    if (c.fall >= 1) {
      o.action = "lie";
      o.breath = Math.sin((2 * Math.PI * ts) / LIE.breath);
      if (sleepy) { o.lid = 1; o.zzz = zzzAt(charSeed(a.cast_id), n / FPS); o.zSide = (roll.sign > 0 ? 1 : -1) * (o.facing === "left" ? -1 : 1); } // a mirrored canvas flips the offset and the glyph turn
    }
  }
  return roll;
}
export function setMouth(v) { mouth = v; }
