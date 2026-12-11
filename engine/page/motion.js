// Timing of talk gestures, the point arm and stressed-word bobs. Pure functions of (seed, shot, time):
// no three.js, no randomness outside rng(), so Node tests can import this file directly.
import { glide } from "./borrowed.js";
import { rng } from "./rng.js";
const rad = (d) => (d * Math.PI) / 180;

export const GESTURE = {
  minShot: 1.5,            // seconds: shorter talk shots never gesture
  chance: 0.35,            // share of eligible talk shots that get one gesture
  dur: [0.6, 1.0],         // seconds, gesture length incl. ease in/out
  ease: 0.2,               // seconds of ease at each end
  kinds: ["palm", "chin", "shrug"],
};
const POINT_ARM = { rise: 0.15, hold: 0.8, fall: 0.3 }; // seconds: up, held until 0.8 s, then down
export const STRESS = { minLetters: 5, dur: 0.25 };             // a word this long gets a small body bob

/** At most one gesture per talk shot: { kind, start, dur } in shot-local seconds, or null. Seeded, stable. */
export function gesturePlan(seed, shotId, castId, action, shotSeconds) {
  if (action !== "talk" || shotSeconds < GESTURE.minShot) return null;
  const R = rng(seed, shotId, castId, "gesture");
  if (R() >= GESTURE.chance) return null;
  const kind = GESTURE.kinds[Math.floor(R() * GESTURE.kinds.length)];
  const dur = GESTURE.dur[0] + R() * (GESTURE.dur[1] - GESTURE.dur[0]);
  return { kind, start: R() * (shotSeconds - dur), dur };
}

/** 0..1 how far into its pose the gesture is at shot-local time ts (eased in and out) */
export function gestureAmount(plan, ts) {
  if (!plan || ts < plan.start || ts > plan.start + plan.dur) return 0;
  return glide(Math.min(ts - plan.start, plan.start + plan.dur - ts) / GESTURE.ease);
}

/** 0..1 point arm: rises at the start of the shot, holds until POINT_ARM.hold, then lowers */
export function pointAmount(ts) {
  return Math.min(glide(ts / POINT_ARM.rise), 1 - glide((ts - POINT_ARM.hold) / POINT_ARM.fall));
}

/** 0..1 body bob for a talking actor at time t: a short lift on each stressed (long) word as it starts */
export function stressBob(t, words) {
  for (const w of words) {
    if (t >= w.start && t < w.start + STRESS.dur && w.text.replace(/[^A-Za-z]/g, "").length >= STRESS.minLetters) {
      return Math.sin((Math.PI * (t - w.start)) / STRESS.dur);
    }
  }
  return 0;
}

// Talk mouth: one open-close cycle per syllable group (merged words, about two syllables each), scheduled in frames.
export const MOUTH_MAX_HZ = 4;        // at most this many open-close cycles per second
export const MOUTH_MIN_OPEN_F = 4;    // frames a cycle stays open (at least)
export const MOUTH_MIN_CLOSED_F = 3;  // frames it then stays closed (at least)
const MOUTH_FPS = 30, SHORT_WORD = 3; // words of <= 3 letters merge into a neighbour's cycle
const MOUTH_LONG_F = 15; // a drawn-out syllable group gets one more cycle per ~15 frames instead of one long open
const MOUTH_MIN_PERIOD_F = Math.max(Math.ceil(MOUTH_FPS / MOUTH_MAX_HZ), MOUTH_MIN_OPEN_F + MOUTH_MIN_CLOSED_F);

const letters = (w) => w.text.replace(/[^A-Za-z]/g, "");
// mouth shapes (visemes): how far the mouth opens for a vowel (a / o wide, e / u half, i / y spread thin), so the
// shape changes inside a cycle from its first vowel to its last
const VOWEL_OPEN = (v) => (/[ao]/.test(v) ? 1 : /[eu]/.test(v) ? 0.75 : 0.55);
const vowelsOf = (s) => s.toLowerCase().match(/[aeiouy]+/g) || [];
/** [first, last] mouth opening of a group's text */
export const visemesOf = (text) => { const v = vowelsOf(text); return v.length ? [VOWEL_OPEN(v[0]), VOWEL_OPEN(v.at(-1))] : [0.7, 0.7]; };
const syllables = (s) => Math.max(1, (s.toLowerCase().replace(/e$/, "").match(/[aeiouy]+/g) || []).length);

/** open-close cycles [{ start, open, len }] (frames) from phrases.json words/phrases. Cycles never overlap, never
 *  run faster than MOUTH_MAX_HZ and stay inside their phrase: a cycle whose open part would spill past the phrase's
 *  last word is dropped, so the mouth is shut between phrases. */
export function mouthCycles(words, phrases) {
  const cycles = [];
  let free = 0; // first frame the next cycle may start on
  for (const p of phrases) {
    const ws = words.slice(p.word_start, p.word_end + 1);
    const groups = [];
    let pend = null; // short words before the phrase's first long word wait for it
    for (const w of ws) {
      const L = letters(w), short = L.length <= SHORT_WORD;
      if (short && groups.length) { groups.at(-1).end = w.end; groups.at(-1).text += ` ${L}`; }
      else if (short) pend = { start: pend ? pend.start : w.start, end: w.end, syl: 1, text: `${pend ? `${pend.text} ` : ""}${L}` };
      else { groups.push({ start: pend ? pend.start : w.start, end: w.end, syl: syllables(L), text: `${pend ? `${pend.text} ` : ""}${L}` }); pend = null; }
    }
    if (pend) groups.push(pend); // a phrase of only short words: one cycle
    const pEnd = Math.round(ws.at(-1).end * MOUTH_FPS);
    for (const g of groups) {
      const n = Math.max(Math.ceil(g.syl / 2), Math.round(((g.end - g.start) * MOUTH_FPS) / MOUTH_LONG_F)), a = g.start * MOUTH_FPS, step = ((g.end - g.start) * MOUTH_FPS) / n;
      for (let j = 0; j < n; j++) {
        const start = Math.max(Math.round(a + j * step), free);
        const len = Math.max(MOUTH_MIN_PERIOD_F, Math.round(step));
        const open = Math.min(Math.max(Math.round(len / 2), MOUTH_MIN_OPEN_F), len - MOUTH_MIN_CLOSED_F);
        if (start + open > pEnd) break; // no room left in this phrase
        cycles.push({ start, open, len, v: visemesOf(g.text) });
        free = start + len;
      }
    }
  }
  return cycles;
}

/** per-frame mouth opening 0..1 for frames 0..total-1. A cycle's open frames ease in and out inside the open
 *  part (0.5, 1, .., 1, 0.5), so the mouth never snaps 0 <-> 1 and open/closed frame counts stay exact. */
export function mouthCurve(cycles, total) {
  const out = new Float32Array(total);
  for (const c of cycles) {
    const [a, b] = c.v || [1, 1];
    for (let k = 0; k < c.open && c.start + k < total; k++) { // eased edges, the first vowel's opening then the last one's
      const amp = k < c.open / 2 ? a : b;
      out[c.start + k] = k === 0 || k === c.open - 1 ? 0.5 * amp : amp;
    }
  }
  return out;
}

// Wave: the right arm rises, waves side to side WAVE.count times (swing eased in and out), then lowers to rest.
export const WAVE = { rise: 0.25, count: 3, hz: 2.2, ease: 0.2, fall: 0.3 }; // seconds / waves per second

/** { k: 0..1 arm raised, swing: -1..1 forearm side to side } at shot-local time ts */
export function waveAmount(ts) {
  const end = WAVE.rise + WAVE.count / WAVE.hz;
  const k = Math.min(glide(ts / WAVE.rise), 1 - glide((ts - end) / WAVE.fall));
  if (ts < WAVE.rise || ts > end) return { k, swing: 0 };
  const env = glide(Math.min(ts - WAVE.rise, end - ts) / WAVE.ease);
  return { k, swing: env * Math.sin(2 * Math.PI * WAVE.hz * (ts - WAVE.rise)) };
}

// Camera timing (style.js camera): every move eases in and out; a reaction close-up holds still first so the reaction
// lands before the camera creeps.
import { STYLE } from "./style.js";
import { COLLAPSE_S, EASES } from "./actions.js";
const REACTIONS = new Set(["react", "gasp"]);
/** true for a close-up whose shot shows a reaction (an actor reacting or gasping, or a surprised face) */
export const isReactionClose = (shot) => shot.camera.angle === "close"
  && shot.actors.some((a) => REACTIONS.has(a.action) || a.expression === "surprised");
/** 0..1 how far the camera move has gone at shot fraction u: eased in-out, after a reaction close-up's hold */
export function cameraProgress(shot, u) {
  const secs = (shot.end_frame - shot.start_frame) / 30, hold = isReactionClose(shot) ? Math.min(STYLE.camera.reactionHold, secs / 2) : 0;
  let v = hold ? Math.max(0, (u * secs - hold) / (secs - hold)) : u;
  // a bird's-eye climb or dive takes `climb.share` of its shot, at most `climb.max` s (not rushed, not dragged out); the rest of the
  // shot the camera rests up there: after an ascend, before a descend
  const cl = STYLE.camera.climb, climbS = shot.camera.move === "ascend" || shot.camera.move === "descend" ? Math.min(cl.max, cl.share * secs) : 0;
  if (climbS) v = shot.camera.move === "ascend" ? Math.min(1, v * secs / climbS) : Math.max(0, (v * secs - (secs - climbS)) / climbS);
  if (!STYLE.camera.ease) return Math.min(1, Math.max(0, v));
  if (STYLE.camera.life.legacyEase) return glide(v);
  return EASES[isFastPush(shot) ? "quintic-out" : "cubic-in-out"](Math.min(1, Math.max(0, v)));
}

/** the cloud bank a world climb or dive passes through (style.js camera.cloud), at shot fraction u: { k 0..1 how thick, h 0..1 how high
 *  up the camera is (0 on the stage, 1 over the whole map) } or null for any other shot. Thickest as it rises through the middle of the
 *  climb (`at`), clear at both ends. Pure. */
export function cloudWash(shot, u) {
  const C = STYLE.camera.cloud;
  if (!C || shot.camera.on !== "world" || (shot.camera.move !== "ascend" && shot.camera.move !== "descend")) return null;
  const p = cameraProgress(shot, u), h = shot.camera.move === "descend" ? 1 - p : p, x = (h - C.at) / C.width, k = Math.max(0, 1 - x * x);
  return k > 0 ? { k: k * k * (3 - 2 * k), h } : null;
}

/** a far-flying stage / mid item (not a drive, not sky): the camera's Object of Attention for its shot */
export const isFlight = (it) => {
  const A = STYLE.camera.attention;
  return !!it.end_pos && !it.driving && it.layer !== "sky"
    && Math.hypot(it.end_pos[0] - it.start_pos[0], it.end_pos[1] - it.start_pos[1]) >= A.minFlight;
};
/** progress 0..1 along a flight at shot fraction u: it lands at 1 - back and rests there while the camera returns */
export const flightU = (u) => Math.min(1, u / (1 - STYLE.camera.attention.back));

/** the camera rig for the shot's flying item at shot fraction u, or null: { w 0..1 blend from the framing (0) to the
 *  rig (1), focus [x, y, z] the item, pos [x, y, z] the camera, fov degrees }. Chase while it flies (look point ahead
 *  of it, fov chase.fov), then from the landing an impact hold (wider pose, hold.fov) before easing back. place(it, u)
 *  -> [x, z]; aspect = frame W / H (the look-ahead is capped to the frame's half-width). Pure. */
export function attentionAt(shot, u, place, aspect = 9 / 16) {
  const it = !shot.travel && (shot.items || []).find(isFlight);
  if (!it) return null;
  const A = STYLE.camera.attention, C = A.chase, H = A.hold;
  const land = 1 - A.back, out = land + Math.min(H.time, A.back - 0.02); // the camera leaves the hold at `out`
  const w = glide(u / A.lead) * (1 - glide((u - out) / (1 - out)));
  const m = glide((u - land) / H.settle); // 0 chasing .. 1 impact hold
  const [x, z] = place(it, u);
  const dx = it.end_pos[0] - it.start_pos[0], dz = it.end_pos[1] - it.start_pos[1], len = Math.hypot(dx, dz);
  const vx = dx / len, vz = dz / len;
  const s = vx >= 0 ? 1 : -1, nx = -vz * s, nz = vx * s; // side-on, the side nearer the viewer (z+)
  const c = Math.cos(A.trail), sn = Math.sin(A.trail), ox = nx * c - vx * sn, oz = nz * c - vz * sn, ol = Math.hypot(ox, oz);
  const y = it.y + 0.3, half = A.dist * Math.tan(rad(C.fov / 2)) * aspect;
  const la = Math.min(C.lookAhead, C.aheadFrac * half) * (1 - m); // the item stopped: nothing to lead
  const lerpv = (p, q) => p.map((v, i) => v + (q[i] - v) * m);
  const chase = [x + (ox / ol) * A.dist, y + A.height, z + (oz / ol) * A.dist];
  const hold = [x + (ox / ol) * H.dist, y + H.height, z + (oz / ol) * H.dist];
  const pos = lerpv(chase, hold); pos[2] = Math.max(A.minZ, pos[2]);
  return { w, focus: [x + vx * la, y, z + vz * la], pos, fov: C.fov + (H.fov - C.fov) * m };
}

/** a push-in fast enough to punch: speed >= life.punch.fastSpeed, or the twist's push */
export const isFastPush = (shot) => shot.camera.move === "push_in"
  && (!!shot.twist || shot.camera.speed >= STYLE.camera.life.punch.fastSpeed);

/** smooth 1D value noise, -1..1: seeded values on the integers (rng over keys + i), smoothstep between. Pure in x. */
export function noise1(x, ...keys) {
  const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
  const a = 2 * rng(...keys, i)() - 1, b = 2 * rng(...keys, i + 1)() - 1;
  return a + (b - a) * s;
}

/** 0..1 camera trauma at t s: each trigger { t0, strength } falls off linearly over decay s; summed, then clamped */
export function trauma(t, triggers, decay) {
  let s = 0;
  for (const g of triggers) if (t >= g.t0) s += g.strength * Math.max(0, 1 - (t - g.t0) / (g.decay ?? decay)); // g.decay: an @fx camshake's own length
  return Math.min(1, s);
}

/** shake triggers of a story.json: [{ t0 s, strength, kind }]. twist: its low_hit cue (finish shakes the captions
 *  there too); impact: every other low_hit cue (a loud hit lands: the camera only); collapse: the moment the body lands; lightning: each strike; fx: story.shakes (@fx shake); cam: a
 *  shot's camera.shake (@cam shake: the camera only, captions stay still). */
/** @fx hit: the frames motion freezes for (hit-pause), the camera's fov punch (degrees in, s to settle) and the impact ring's life (s) */
export const HIT = { freeze: 4, fov: 4, punch: 0.25, ring: 0.3 };
const hits = (story) => (story.effects || []).filter((e) => e.kind === "hit");
/** frame n with every hit of the shot paused HIT.freeze frames: the shot's motion reads this, never the raw frame (boil, breath and the mouth keep n) */
export function heldFrame(story, shot, n) {
  let k = n;
  for (const e of hits(story)) if (e.frame >= shot.start_frame && e.frame < shot.end_frame) k -= Math.min(Math.max(n - e.frame, 0), HIT.freeze);
  return k;
}
/** fov degrees the hits punch in at frame n (negative: zooms in, eases back) */
export function hitFov(story, n) {
  let s = 0;
  for (const e of hits(story)) { const d = (n - e.frame) / 30; if (d >= 0 && d < HIT.punch) s -= HIT.fov * (1 - d / HIT.punch) ** 2; }
  return s;
}

export function shakeTriggers(story) {
  const S = STYLE.camera.life.shake.strength, out = [], at = (frame, kind) => out.push({ t0: frame / 30, strength: S[kind], kind });
  for (const sh of story.shots || []) {
    if (sh.twist) at((story.cues || []).find((c) => c.kind === "low_hit" && c.frame >= sh.start_frame && c.frame < sh.end_frame)?.frame ?? sh.start_frame, "twist");
    if (sh.actors?.some((a) => a.action === "collapse")) at(sh.start_frame + COLLAPSE_S * 30, "collapse");
    if (sh.camera?.shake) at(sh.start_frame, "cam"); // @cam shake: the line's first word
    if (!sh.travel && sh.items?.some(isFlight)) at(Math.round(sh.start_frame + (1 - STYLE.camera.attention.back) *(sh.end_frame - sh.start_frame)), "impact"); // a flying item lands
  }
  const inTwist = (f) => (story.shots || []).some((sh) => sh.twist && f >= sh.start_frame && f < sh.end_frame);
  for (const c of story.cues || []) if (c.kind === "low_hit" && !inTwist(c.frame)) at(c.frame, "impact");
  for (const l of story.lightning || []) at(l.frame, "lightning");
  for (const f of story.shakes || []) at(f, "fx");
  for (const c of story.camshakes || []) out.push({ t0: c.frame / 30, strength: c.intensity, kind: "camshake", decay: c.frames / 30 }); // @fx camshake <intensity> for <s>
  for (const e of story.effects || []) if (e.kind === "hit" || e.kind === "explode") at(e.frame, "impact");
  return out;
}

/** fov degrees over the angle's own at shot-local ts: the punch keys of a fast push (cubic in-out between), plus a
 *  reaction's snap-zoom (snapZoom), else 0 */
export function fovPunch(shot, ts) {
  return pushPunch(shot, ts) + snapZoom(shot, ts);
}

/** depth-of-field blur radius in px for a shot of frame height h (style.js camera.dof): 0 = sharp (wides, no subject) */
export function dofBlur(shot, h) {
  const D = STYLE.camera.dof;
  return D && shot.actors.length ? Math.round((D.px[shot.camera.angle] ?? 0) * (h / 1920) * 10) / 10 : 0;
}

/** snap-zoom of a reaction shot (style.js camera.life.snap): -zoom degrees of fov, reached over `dur` s on easeOutBack
 *  (overshoots, settles), when an actor does one of the snap actions; 0 otherwise */
export function snapZoom(shot, ts) {
  const Z = STYLE.camera.life.snap;
  if (!Z?.zoom || Z.skip.includes(shot.camera.angle) || !shot.actors.some((a) => Z.actions.includes(a.action))) return 0;
  return -Z.zoom * EASES["back-out"](Math.min(1, Math.max(0, ts / Z.dur)));
}

function pushPunch(shot, ts) {
  const P = STYLE.camera.life.punch, k = P.keys;
  if (!isFastPush(shot) || P.skip.includes(shot.camera.angle)) return 0;
  const i = k.findIndex(([t]) => t > ts);
  if (i <= 0) return i === 0 ? k[0][1] : k.at(-1)[1];
  const [t0, a] = k[i - 1], [t1, b] = k[i];
  return a + (b - a) * EASES["cubic-in-out"]((ts - t0) / (t1 - t0));
}

// Idle life (style.js idle): standing actors (idle, talk) breathe with a small bob and shift their weight slowly; each
// actor's phase is seeded, so two characters never sway in step.
const LIFE_ACTIONS = new Set(["idle", "talk"]);
/** { bob 0..1 (hip lift share, on top of a stressed-word bob), shift degrees (lean about the feet) } at time t for a
 *  standing actor, or null for any other action. key: the character's seed key. */
export function idleLife(key, t, action, breath) {
  if (!LIFE_ACTIONS.has(action)) return null;
  const I = STYLE.idle, ph = 2 * Math.PI * rng(key, "shift")();
  return { bob: I.bob * (0.5 + 0.5 * breath), shift: I.shift * Math.sin((2 * Math.PI * t) / I.shiftPeriod + ph) };
}
/** who actor a looks toward in its shot: whom it addresses (target), else the speaker, else (two-handers) the other
 *  one; null when nobody. actors: the shot's standing actors. */
export function lookTarget(a, actors) {
  const others = actors.filter((b) => b.cast_id !== a.cast_id);
  return others.find((b) => b.cast_id === a.target) || others.find((b) => b.action === "talk")
    || (actors.length === 2 ? others[0] : null);
}

// Pose pop (style.js stickman.life.pop): an actor that spawns (not in the previous shot, or on another set), changes
// pose or flips direction squashes then stretches back over `dur` s. idle <-> talk is the same standing pose.
const STANDING = new Set(["idle", "talk"]);
const samePose = (p, a) => p.facing === a.facing && (p.action === a.action || (STANDING.has(p.action) && STANDING.has(a.action)));
/** height share added to the squash `ts` s into actor a's shot; prev: the same cast member in the previous shot of
 *  the same set (or null / undefined: it spawns). Starts at 0, dips (squash), then stretches, damped. */
export function popAt(prev, a, ts) {
  const P = STYLE.stickman.life.pop;
  if (!P?.dur || !P.squash || ts >= P.dur || (prev && samePose(prev, a))) return 0;
  const u = ts / P.dur;
  return -P.squash * Math.sin(2 * Math.PI * u) * (1 - u);
}

/** 0..1 speech envelope at frame n: the mouth curve averaged over +- `span` frames (a smooth head-nod driver) */
export function speechEnv(mouth, n, span = STYLE.stickman.life.nod?.span ?? 3) {
  let s = 0, c = 0;
  for (let f = Math.max(0, n - span); f <= Math.min(mouth.length - 1, n + span); f++) { s += mouth[f]; c++; }
  return c ? s / c : 0;
}

// @mood (style.js mood): the grade shift of a shot. Parameters are the grade shader's (main.js grade): multiplicative
// contrast / saturation / exposure, additive warmth / lift, vignette, and haze of a tint colour.
const MOOD0 = { contrast: 1, saturation: 1, warmth: 0, lift: 0, exposure: 1, vignette: 0, haze: 0, fade: 0, flash: 0, tint: [1, 1, 1] }; // fade / flash: film.js
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** the grade parameters of mood `name` (none / unknown: neutral) */
export function moodParams(name) {
  const m = name && STYLE.mood[name];
  return m && typeof m === "object" ? { ...MOOD0, ...m, tint: rgb(m.tint ?? "#ffffff") } : { ...MOOD0 };
}
/** mood parameters at held frame kf of shots[i]: its own, eased in from the previous shot's over mood.blend s */
export function moodLook(shots, i, kf) {
  const cur = moodParams(shots[i].mood), prev = i > 0 ? shots[i - 1].mood : null;
  if (prev === shots[i].mood) return cur;
  const k = glide(Math.min(1, (kf - shots[i].start_frame) / Math.max(1, STYLE.mood.blend * 30))), from = moodParams(prev);
  const out = {};
  for (const key of Object.keys(MOOD0)) out[key] = key === "tint" ? cur.tint.map((v, j) => from.tint[j] + (v - from.tint[j]) * k) : from[key] + (cur[key] - from[key]) * k;
  return out;
}

/** a cutaway set's slice (set JSON `cutaway` = earth depth): the camera that frames it whole in one shot: street above,
 *  soil, the tunnel and the rooms at its ends. x span = everything wholly underground (boxes) plus a margin; y span = the
 *  earth's floor to the tallest piece. Returns { cx, cy, d }: centre x / y and the distance in front of the slice. Pure. */
export function sliceFraming(spec, fovDeg, aspect) {
  const C = STYLE.camera.cutaway;
  let lo = Infinity, hi = -Infinity, top = 0;
  for (const p of spec.pieces || []) {
    const [w, h] = p.shape === "box" ? [p.size[0] / 2, p.size[1] / 2] : p.shape === "cyl" ? [p.size[1], p.size[2] / 2] : [p.size[0], p.size[0]];
    top = Math.max(top, p.at[1] + h);
    if (p.shape === "box" && p.at[1] + h < -0.05) { lo = Math.min(lo, p.at[0] - w); hi = Math.max(hi, p.at[0] + w); }
  }
  if (lo > hi) { lo = -3; hi = 3; }
  const tan = Math.tan((fovDeg * Math.PI) / 360), tall = top + spec.cutaway;
  return { cx: (lo + hi) / 2, cy: (top - spec.cutaway) / 2,
    d: Math.max((hi - lo + 2 * C.margin) / (2 * tan * aspect), (tall * (1 + C.margin / 10)) / (2 * tan)) };
}

// --- Camera direction beyond the angle presets (@cam on / path / zoom / vertigo / big / epic). Pure, tested in motion.test.mjs.

/** Catmull-Rom through the waypoints [{ pos, look, fov? }] at s in 0..n-1 (the ends are held): { pos, look, fov } (fov null
 *  while no waypoint gives one). A waypoint without a fov keeps the one before it. */
export function pathAt(points, s) {
  const n = points.length, c = Math.min(n - 1, Math.max(0, s)), i = Math.min(n - 2, Math.floor(c)), f = c - i;
  const P = (k) => points[Math.min(n - 1, Math.max(0, k))];
  const cr = (a, b, c2, d, t) => 0.5 * ((2 * b) + (-a + c2) * t + (2 * a - 5 * b + 4 * c2 - d) * t * t + (-a + 3 * b - 3 * c2 + d) * t * t * t);
  const v3 = (key) => [0, 1, 2].map((j) => cr(P(i - 1)[key][j], P(i)[key][j], P(i + 1)[key][j], P(i + 2)[key][j], f));
  let last = null;
  const fovs = points.map((p) => (last = p.fov ?? last)); // carry forward
  const first = fovs.find((v) => v != null) ?? null;
  const fv = (k) => fovs[k] ?? first;
  const fov = first == null ? null : fv(i) + (fv(i + 1) - fv(i)) * f;
  return { pos: v3("pos"), look: v3("look"), fov };
}

/** pathAt for a timed path (every point has t, 0..1 of the shot, rising): the camera at progress u. The segment's own ease
 *  (the point it leaves; unknown name: linear) shapes the glide; a point flagged cut is jumped to at its t, holding the
 *  point before until then, and the spline never blends across a cut. Pure: u in, camera out. */
export function pathAtT(points, u) {
  const n = points.length, x = Math.min(1, Math.max(0, u));
  let last = null;
  const pts = points.map((p) => ({ ...p, fov: (last = p.fov ?? last) })); // fov carried forward, as pathAt does
  let i = 0;
  while (i < n - 2 && x >= pts[i + 1].t) i++;
  const a = pts[i], b = pts[i + 1], span = b.t - a.t || 1;
  if (b.cut && x < b.t) return pathAt([a, a], 0); // before the jump: held
  const f = (EASES[a.ease] || EASES.linear)(Math.min(1, Math.max(0, (x - a.t) / span)));
  const before = a.cut || !pts[i - 1] ? a : pts[i - 1], after = pts[i + 2] && !pts[i + 2].cut ? pts[i + 2] : b;
  return pathAt([before, a, b, after], 1 + f);
}

/** scale factor of cast member `id` at frame n from the @fx popin of this shot (story.popins): hidden until the frame, then
 *  a bounce in (easeOutBack, overshoots and settles) over its frames; 1 when none applies. Pure. */
export function popinScale(story, shot, id, n) {
  let s = 1;
  for (const p of story.popins || []) {
    if (p.on !== id || p.frame < shot.start_frame || p.frame >= shot.end_frame) continue;
    s = n < p.frame ? 0.001 : n >= p.frame + p.frames ? 1 : Math.max(0.001, EASES["back-out"]((n - p.frame) / p.frames));
  }
  return s;
}

/** the field of view that keeps a subject the same size while the camera-to-subject distance goes d0 -> d1 (a dolly
 *  zoom: the subject holds still on screen and the world behind stretches or squeezes), clamped to a usable lens */
export function vertigoFov(fov0, d0, d1) {
  const t = Math.tan((fov0 * Math.PI) / 360) * (d0 / Math.max(d1, 1e-6));
  return Math.min(100, Math.max(12, (2 * Math.atan(t) * 180) / Math.PI));
}

/** the angle's framing A ({ pos, look } relative to the subject at the origin) moved onto target T = { x, y, z, k }:
 *  the look point is the target (y: the target's own centre height, else the angle's), the camera keeps the angle's
 *  offset from it, scaled by T.k (the target's size: a barrel is close, a herd is far; the height scales at most 1.3x so a
 *  low angle on a big target stays above the ground) */
export function onTarget(A, T) {
  const look = [T.x + A.look[0], T.y ?? A.look[1], T.z + A.look[2]];
  const off = (i) => (A.pos[i] - A.look[i]) * (i === 1 ? Math.min(T.k, 1.3) : T.k); // height grows little with distance
  return { look, pos: [look[0] + off(0), Math.max(0.25, look[1] + off(1)), look[2] + off(2)] }; // never under the ground
}
