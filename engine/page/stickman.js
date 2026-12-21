// Our stickman (docs/brief.md "Stickman style"), drawn on a 1024 x 1024 canvas (wide so held props fit; the body uses the middle 512), feet at y = FEET_Y.
// Pure function of its options: same options -> same pixels. Facing "right" is the base drawing;
// "left" is the same drawing mirrored; "camera" looks straight out.
import { Pen, ellPts } from "./borrowed.js";
import { lookup } from "./library.js";
import { rng } from "./rng.js";
import { INK, STYLE } from "./style.js";
import { BUILTIN_WARDROBE, HEAD_ANCHORS, layerFill, layerPoints, slotValue, wearing } from "./wardrobe.js";

export const CW = 1024, CH = 1024, FEET_Y = 1000;
export const BODY_W = 512; // the figure's own width on the card: framing and set-prop hiding measure this, not CW
export const HEAD_R = 150;
const HEAD_SQUASH = 0.97; // head height / width
const LEG = 220;         // leg length; hip height follows the leg angle, so feet stay planted
const FOOT_LIFT = 25;    // canvas px a foot is raised before its shoe turns fully with the shin (wardrobe feet anchor)
const IDLE_LEG = 6;      // degrees each leg splays when standing
const BODY_RX = 92, BODY_RY = 150;
const BREATH = 0.03;     // body height change at full breath
const HEAD_COUNTER = 1.5; // px the head sinks against the chest at full breath
const HIP_OVERLAP = 12;  // body blob reaches this far below the hips
const NECK_OVERLAP = 24; // head sits this far down into the body
const LUMP = 0.035, JIT = 0.012, LUMP_SUM = 1 + 0.6 + 0.4; // wobble: shape lumps (3 harmonics) + boil jitter
// face strokes: canvas px width, and the minimum width they keep ON SCREEN when the character is drawn small
// (o.px = screen px per canvas px). Thickening is capped so a tiny face doesn't turn into a blot.
const FACE = { brow: [20, 6], eye: [9, 3.5], eyeRim: [7, 3], mouth: [8, 3.5], pupil: [12, 3] };
const FACE_MAX = 2.5;
const ARM = 175;
// arms: angles in degrees from straight down (+ toward +x); bend = forearm turn relative to the upper arm
const ARM_REST = 16;      // idle and talk arms hang this far out
const TALK_SWAY = 3;      // degrees of slow arm sway while talking, at TALK_SWAY_HZ
const TALK_SWAY_HZ = 0.6;
const BOB_PX = 7;         // body lift on a stressed word (canvas px; legs stretch, feet stay planted)
const POINT_ANGLE = 96;   // point arm, fully raised
const WAVE_ARM = [100, 50, 25]; // wave: upper arm angle, forearm bend, forearm swing +- (degrees); clears the head
// gesture targets [left angle, left bend, right angle, right bend, shoulder lift px]
const GESTURES = {
  palm: [-ARM_REST, 0, 40, 60, 0],     // right forearm out, open palm toward the listener
  chin: [-ARM_REST, 0, 70, 70, 0],     // small point at chin height
  shrug: [-40, -110, 40, 110, 10],      // both forearms up and out, shoulders up
};
const TAU = Math.PI * 2;
const deg = (d) => (d * Math.PI) / 180;
// 5c-6 poses (degrees): carried arms over the holders' shoulders (upper arm, forearm bend: forearms hang down),
// a holder's inner arm at the held actor's shoulder, give / receive arm held out, knee buckle splay at full dip
const OVER_SHOULDER = [122, -77], HOLD_ARM = [68, 35], GIVE_ARM = [80, -10], BUCKLE = 16;
// crowd moods (cast members can take them too): cheer arms up in a V, angry fists up beside the head, gasp hands
// to the cheeks; o.mood { k 0..1, shake -1..1 } animates them (extras.js moodAt)
const CHEER_ARM = 138, FIST = [105, 60], SHAKE = 10; // cheer: hands stay outside the head outline
const SALUTE = [105, 115]; // salute: right upper arm, forearm bend (degrees): the hand meets the brow
const MOODS = new Set(["cheer", "angry", "gasp", "salute"]);
const GAITS = new Set(["walk", "run", "stagger", "carry", "support", "supported", "carried"]);
const LOOSE = new Set(["stagger", "supported"]); // wobbly gait, loose arms
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// headwear: the band's lower edge sits HAT_BRIM above the head centre (forehead, just over the neutral brows) and
// reaches past the head outline on both sides; nothing rises more than HAT_TOP above the head centre
export const HAT_BRIM = 88, HAT_TOP = 192;

// A humanoid creature's build (creatures.json rig "humanoid", schema HumanoidBuild): factors of the default human's
// proportions, and its head colour. {} / undefined is the default human.
const DEFAULT_BUILD = { head: 1, body_w: 1, body_h: 1, leg: 1, arm: 1, head_color: "#ffffff" };
/** canvas px sizes of a build (before fitting the card) */
export function sizes(build) {
  const b = { ...DEFAULT_BUILD, ...build };
  return { b, head: b.head, headR: HEAD_R * b.head, rx: BODY_RX * b.body_w, ry: BODY_RY * b.body_h, leg: LEG * b.leg,
    arm: ARM * b.arm, sh: 66 * b.body_w };
}
const tallest = (S) => { // feet to the highest point the head or any headwear can reach (full breath, bob, max wobble)
  const hip = FEET_Y - S.leg * Math.cos(deg(IDLE_LEG)), ry = S.ry * (1 + BREATH);
  const headCy = hip - BOB_PX + HIP_OVERLAP - 2 * ry - S.headR + NECK_OVERLAP * S.head;
  return FEET_Y - (headCy - S.head * Math.max(HEAD_R * HEAD_SQUASH * (1 + LUMP * LUMP_SUM + JIT), HAT_TOP));
};
const CARD_TOP = FEET_Y - 8; // a build taller than this is drawn smaller (scaled about the feet) to fit the card
/** scale a build is drawn at to fit the card (1 for every build up to the card height) */
export const fitOf = (build) => Math.min(1, CARD_TOP / tallest(sizes(build)));
/** Tallest standing figure of a build in canvas px, fitted to the card. main.js turns it into world units for framing. */
export const figurePx = (build) => tallest(sizes(build)) * fitOf(build);
export const FIGURE_PX = figurePx();
/** standing hip height on the card (canvas px), fitted: a vehicle item seats riders by it */
export const hipPx = (build) => FEET_Y - sizes(build).leg * Math.cos(deg(IDLE_LEG)) * fitOf(build);

// brows per expression: [outer dy, inner dy, arch] (negative = up)
export const BROWS = {
  neutral: [0, 0, 8], happy: [-6, -8, 12], cheer: [-8, -10, 14], sad: [10, -16, 4],
  angry: [-8, 16, 0], surprised: [-12, -12, 14], sleepy: [5, 5, 2],
  cheeky: [[4, 4, 3], [-12, -8, 12]], // [left brow, right brow]: one brow up
  exhausted: [16, 0, 2],                // droopy: outer ends sag
  worried: [4, -12, 5],                 // inner ends lift: anxious brow
  dead: [6, 6, 0],                      // flat, slack
  smug: [[2, 2, 4], [-14, -12, 12]], proud: [-4, -4, 10], love: [-6, -8, 12], excited: [-12, -14, 14],
  relieved: [6, -2, 6], laughing: [-8, -10, 12], wink: [[-6, -8, 12], [4, 6, 6]],
  furious: [-14, 24, -2], annoyed: [[0, 0, 6], [2, 12, 0]], disgusted: [-4, 14, 2], crying: [10, -16, 4],
  scared: [-6, -18, 8], embarrassed: [4, -8, 6], jealous: [-4, 10, 2], guilty: [8, -14, 4],
  confused: [[-14, -12, 12], [6, 8, 2]], thinking: [[-4, -6, 10], [-12, -14, 12]], suspicious: [0, 10, 0],
  shocked: [-14, -14, 14], deadpan: [0, 0, 0], bored: [6, 6, 2], facepalm_ready: [10, -6, 3],
  dizzy: [0, 0, 8], drunk: [[6, 4, 6], [-8, -6, 10]], knocked_out: [6, 6, 2], evil: [-16, 22, -4],
  crazy: [[-16, -14, 16], [8, 14, 0]], blank: [0, 0, 4], sick: [12, -6, 3], determined: [-2, 12, 2],
  // the 62-face set: grin, giggle, smirk, cool (shades hide the brows' eyes, brows ride above), cheeky_grin, smitten,
  // starstruck, content, sobbing, heartbroken, pleading, pout, nervous, terrified, shy, startled, gritted, grumpy,
  // unimpressed, sly, defeated
  grin: [-6, -8, 12], giggle: [-8, -10, 12], smirk: [[2, 2, 4], [-12, -10, 12]], cool: [-6, -4, 8],
  cheeky_grin: [[-8, -10, 12], [-14, -12, 14]], smitten: [-6, -10, 12], starstruck: [-14, -16, 14],
  content: [-2, -6, 10], sobbing: [12, -18, 4], heartbroken: [12, -20, 4], pleading: [6, -20, 6], pout: [8, 8, -2],
  nervous: [2, -14, 6], terrified: [-10, -22, 10], shy: [2, -10, 8], startled: [-14, -14, 14], gritted: [-8, 18, -2],
  grumpy: [4, 14, -2], unimpressed: [[4, 4, 2], [-8, -6, 8]], sly: [[-2, 6, 2], [-12, -6, 10]], defeated: [14, 2, 2],
};

/** closed wobbly loop: stable per-character lumps (shape) + small per-boil jitter (boil) */
export function wobble(cx, cy, rx, ry, shape, boil, lump = LUMP, jit = JIT, n = 44) {
  const ph = [shape() * TAU, shape() * TAU, shape() * TAU];
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const k = 1 + lump * (Math.cos(2 * a + ph[0]) + 0.6 * Math.cos(3 * a + ph[1]) + 0.4 * Math.cos(5 * a + ph[2]))
      + jit * (boil() * 2 - 1);
    pts.push([cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)]);
  }
  return pts;
}

/** marker wobble: the stroke drifts smoothly from one random offset at its start to another at its end */
export const jitter = (pts, boil, amp = 2.5) => {
  const d = [boil(), boil(), boil(), boil()].map((v) => amp * (v * 2 - 1)), n = Math.max(1, pts.length - 1);
  return pts.map(([x, y], i) => [x + d[0] + ((d[2] - d[0]) * i) / n, y + d[1] + ((d[3] - d[1]) * i) / n]);
};
const at = ([x, y], ang, len) => [x + Math.sin(ang) * len, y + Math.cos(ang) * len]; // ang from straight down, + toward +x
const quad = (a, c, b, n = 10) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, s = 1 - t;
  return [s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]];
});

/** Pure pose: every joint the drawing (and costumes) hang on, in unrotated canvas px (lean is applied about the
 *  feet when drawing). legs: [[hip, foot] x2], knees: [knee x2] when a custom pose bends them (else null), arms: [[shoulder, elbow, hand] left (-x), right (+x)], fore: forearm
 *  angles, head: [hx, hy]. */
// built-in knee bends (degrees): the swinging leg of a gait folds (the standing one stays straight, so the hips
// don't bob), knees give in a buckle (stagger dip, collapse), a cheer crouches between hops, a fright flinches
const GAIT_KNEE = { walk: 40, run: 85, stagger: 30, carry: 30, support: 30, supported: 25 };
const STRADDLE = { thigh: 45, knee: 50 }; // riding: degrees the thigh reaches forward, the knee folds the shin back
const BUCKLE_KNEE = 45, CHEER_CROUCH = 30, FLINCH = { react: 14, gasp: 8 }, PEDAL_KNEE = [30, 35];
function builtinKnees(o, act, s, buckle) {
  const c = Math.cos(TAU * (o.phase || 0)), k = [0, 0];
  if (act === "carried") {
    // A dead person is limp while being carried: keep the carried leg pose still instead of pedalling.
    const pedal = o.expression === "dead" ? 0 : c;
    k[0] = PEDAL_KNEE[0] + PEDAL_KNEE[1] * Math.max(0, -pedal);
    k[1] = PEDAL_KNEE[0] + PEDAL_KNEE[1] * Math.max(0, pedal);
  }
  else if (GAIT_KNEE[act] && o.facing !== "camera") { // the leg swinging forward lifts its foot
    k[0] = GAIT_KNEE[act] * Math.max(0, -c); k[1] = GAIT_KNEE[act] * Math.max(0, c);
  }
  const extra = BUCKLE_KNEE * Math.min(1, buckle) + CHEER_CROUCH * (o.mood && act === "cheer" ? o.mood.crouch || 0 : 0)
    + (FLINCH[act] || 0);
  return k.map((v) => deg(v + extra));
}

export function skeleton(o) {
  const S = sizes(o.build), LEG = S.leg, ARM = S.arm;
  const act = o.action, moving = GAITS.has(act), run = act === "run";
  const st = o.stagger || { sway: 0, buckle: 0 }; // stagger / supported: sideways sway and knee dips
  let lean = run ? deg(9) : act === "react" ? deg(-6) : act === "walk" || act === "carry" || act === "support" ? deg(3) : 0;
  if (LOOSE.has(act)) lean = deg(4) + deg(8) * st.sway;
  // legs: gait phase drives the swing; a buckle (stagger dip, collapse) splays both legs outward so the hips drop.
  // The more upright leg stands on FEET_Y. A stressed-word bob lifts the hips; the legs reach the same planted feet.
  const phase = act === "carried" && o.expression === "dead" ? 0 : (o.phase || 0);
  const s = Math.sin(TAU * phase);
  const swing = run ? 34 : act === "carried" ? 30 : LOOSE.has(act) ? 18 : 24;
  const side = act === "lie" && o.facing !== "camera"; // lying in profile (figure.js rolls the card): legs and arms stack, no front-view splay
  const A = moving ? deg(swing) * s : side ? 0 : deg(IDLE_LEG), B = deg(BUCKLE) * Math.min(1, (o.buckle || 0) + st.buckle);
  const C = o.custom; // a custom action's pose (actions.js customPose): degrees, + toward +x
  // straddle (riding a creature, creatures.js): thighs forward, shins hang back down; one leg (the far one is hidden)
  const legA = o.straddle ? [deg(STRADDLE.thigh), deg(STRADDLE.thigh)] : C ? C.legs.map(deg) : [-A - B, A + B];
  if (C) lean = deg(C.lean);
  lean += deg(o.shift || 0); // idle weight shift (main.js, style.js idle): a slow sway about the feet
  lean += deg(o.velLean || 0); // leaning into the motion (main.js, style.js stickman.life.lean)
  // knees: thigh and shin are half a leg each. Side on, the shin folds back (toward -x) by the knee bend; facing the
  // camera the knees bend outward (the thighs splay by half the bend, the shins fold back in: a front-view squat).
  // The leg that reaches lowest stands on FEET_Y (a straight leg: LEG * cos, as before).
  const kneeA = o.straddle ? [deg(STRADDLE.knee), deg(STRADDLE.knee)] : C ? (C.knees ?? [0, 0]).map(deg)
    : builtinKnees(o, act, s, B / deg(BUCKLE)), bent = kneeA.some((v) => v);
  const fold = o.facing === "camera" ? [1, -1] : [-1, -1]; // which way each shin turns from its thigh
  if (o.facing === "camera") for (const i of [0, 1]) legA[i] -= (fold[i] * kneeA[i]) / 2;
  const shinA = (i) => legA[i] + fold[i] * kneeA[i];
  const reach = (i) => (LEG / 2) * (Math.cos(legA[i]) + Math.cos(shinA(i)));
  const hipBase = FEET_Y - Math.max(reach(0), reach(1)), hipY = hipBase - BOB_PX * (o.bob || 0);
  const kneeAt = (dx, i) => { const [x, y] = at([CW / 2 + dx, hipBase], legA[i], LEG / 2); return [x, y + (hipY - hipBase) / 2]; };
  const hipDx = side ? 5 : 18, knees = bent ? [kneeAt(-hipDx, 0), kneeAt(hipDx, 1)] : null;
  // custom poses: 0 straight .. 1 from a 30 degree knee, the lean bends at the hips (built-ins lean about the feet)
  const hinge = C ? Math.min(1, Math.max(...kneeA) / deg(30)) : 0;
  const legs = [[-hipDx, 0], [hipDx, 1]].map(([dx, i]) => [[CW / 2 + dx, hipY],
    at(at([CW / 2 + dx, hipBase], legA[i], LEG / 2), shinA(i), LEG / 2)]);
  if (o.straddle) { legs[0] = legs[1]; knees[0] = knees[1]; } // the far leg is behind the mount: both draw as the near one
  // body: breathing scales its height from the hips up
  const ry = S.ry * (1 + BREATH * (o.breath || 0)), cy = hipY + HIP_OVERLAP - ry, top = cy - ry;

  // arms (screen angles from straight down, + toward +x)
  let lift = 0, aL = deg(-ARM_REST), aR = deg(ARM_REST), bendL = 0, bendR = 0;
  const arm = (side, a, bend, k = 1) => { // blend one arm (side -1 left, +1 right) toward angle a / bend (radians)
    if (side > 0) { aR += (a - aR) * k; bendR += (bend - bendR) * k; } else { aL += (a - aL) * k; bendL += (bend - bendL) * k; }
  };
  if (C) {
    [[aL, bendL], [aR, bendR]] = C.arms.map((arm) => arm.map(deg));
  } else if (LOOSE.has(act)) { // loose arms, swinging out of step with each other
    const ph = TAU * 0.5 * (o.phase || 0);
    aL = deg(-24) + deg(16) * Math.sin(ph + 1) + deg(10) * st.sway; bendL = deg(-20);
    aR = deg(24) + deg(16) * Math.sin(ph + 2.4) + deg(10) * st.sway; bendR = deg(20);
  } else if (act === "carried") {
    aL = -deg(OVER_SHOULDER[0]); bendL = -deg(OVER_SHOULDER[1]); aR = deg(OVER_SHOULDER[0]); bendR = deg(OVER_SHOULDER[1]);
  } else if (act === "collapse") { // arms fly up as the knees go
    const k = o.buckle || 0;
    aL = deg(-ARM_REST - 50 * k); aR = deg(ARM_REST + 50 * k); bendL = deg(-30 * k); bendR = deg(30 * k);
  } else if (act === "lie") {
    aL = deg(side ? 3 : -8); aR = deg(side ? 3 : 8);
  } else if (act === "cheer") {
    const k = o.mood ? o.mood.k : 1;
    aL += (-deg(CHEER_ARM) - aL) * k; aR += (deg(CHEER_ARM) - aR) * k;
  } else if (act === "salute") {
    aR = deg(SALUTE[0]); bendR = deg(SALUTE[1]);
  } else if (act === "angry") {
    const sh = deg(SHAKE) * (o.mood ? o.mood.shake : 0);
    aL = -deg(FIST[0]); bendL = -deg(FIST[1]) + sh; aR = deg(FIST[0]); bendR = deg(FIST[1]) - sh;
  } else if (moving) {
    const S = deg(run ? 16 : 13) * s; // both arms sway with the stride; small enough never to cross the body
    aL = deg(-18) + S; aR = deg(18) + S;
    if (run) { bendL = deg(70); bendR = deg(70); }
  } else if (o.action === "talk") {
    // calm by default: arms hang with a slow sway; an optional seeded gesture blends in (o.gesture)
    const sway = deg(TALK_SWAY) * Math.sin(TAU * TALK_SWAY_HZ * (o.t || 0));
    aL += sway; aR += sway;
    const G = o.gesture && GESTURES[o.gesture.kind], k = o.gesture ? o.gesture.k : 0;
    if (G && k > 0) {
      aL += (deg(G[0]) - aL) * k; bendL = deg(G[1]) * k;
      aR += (deg(G[2]) - aR) * k; bendR = deg(G[3]) * k;
      lift = G[4] * k;
    }
  } else if (o.action === "point") {
    aR += (deg(POINT_ANGLE) - aR) * (o.pointK ?? 1); // main.js lowers it again after a moment
  } else if (o.action === "wave") {
    const w = o.wave || { k: 1, swing: 0 };
    aR += (deg(WAVE_ARM[0]) - aR) * w.k;
    bendR = deg(WAVE_ARM[1] + WAVE_ARM[2] * w.swing) * w.k;
  } else if (o.action === "react") {
    aL = deg(-128); aR = deg(128); bendL = deg(-25); bendR = deg(25); // hands up beside the head
  } else if (!["carried", "collapse", "lie", "stagger", "supported", ...MOODS].includes(act)) {
    aL -= deg(2) * (o.breath || 0); aR += deg(2) * (o.breath || 0);
  }
  // one arm toward a partner: o.reach { side, k }. Holders hold the held actor's shoulder; the supported drapes
  // an arm over its supporter; give / receive hold an arm out
  if (o.reach) {
    const { side, k = 1 } = o.reach;
    if (act === "carry" || act === "support") arm(side, side * deg(HOLD_ARM[0]), side * deg(HOLD_ARM[1]), k);
    else if (act === "supported") arm(side, side * deg(OVER_SHOULDER[0] - 7), side * deg(OVER_SHOULDER[1] + 7), k);
    else arm(side, side * deg(GIVE_ARM[0]), side * deg(GIVE_ARM[1]), k);
  }
  // seated in the car (legs and low hands hidden by the side panel): each prop hand comes up to the chest,
  // unless that arm is waving
  if (o.seated) for (const pr of o.props || []) {
    if (pr.hand === "left") { aL = -HOLD[0]; bendL = -HOLD[1]; } else if (o.action !== "wave") { aR = HOLD[0]; bendR = HOLD[1]; }
  }
  const sh = top + 58 - lift - STYLE.stickman.life.breath.shoulder * (o.breath || 0); // shoulders rise with a breath
  const sx = side ? S.sh * 0.2 : S.sh; // in profile both shoulders sit on the body's near side, almost together
  const arms = [[[CW / 2 - sx, sh], aL, bendL], [[CW / 2 + sx, sh], aR, bendR]].map(([shp, a, bend]) => {
    const elbow = at(shp, a, ARM * 0.52);
    return [shp, elbow, at(elbow, a + bend, ARM * 0.48)];
  });
  // the head eases against the chest (a breath's rise sinks it by HEAD_COUNTER px) and dips with the speech (o.nod 0..1)
  const hs = S.head, head = [CW / 2 + (o.action === "react" ? -10 : 0),
    top - S.headR + NECK_OVERLAP * hs + HEAD_COUNTER * (o.breath || 0) + (o.nod || 0) * (STYLE.stickman.life.nod?.px || 0)];
  // eat: the prop hand comes up to the mouth (two-joint reach); gasp: both hands to the cheeks. Those arms are drawn
  // over the head (late).
  const late = [];
  if (act === "gasp") {
    const tremble = 4 * (o.mood ? o.mood.shake : 0);
    for (const i of [0, 1]) {
      const side = i ? 1 : -1, [up, bend] = reachFor(arms[i][0], [head[0] + side * 78 * hs, head[1] + 52 * hs + tremble], side, ARM);
      const elbow = at(arms[i][0], up, ARM * 0.52);
      arms[i] = [arms[i][0], elbow, at(elbow, up + bend, ARM * 0.48)];
      if (i) { aR = up; bendR = bend; } else { aL = up; bendL = bend; }
      late.push(i);
    }
  }
  if (act === "eat" && o.eat && o.eat.k > 0) {
    const side = o.eat.side ?? 1, i = side > 0 ? 1 : 0, look = o.facing === "camera" ? 0 : 1;
    const target = [head[0] + hs * (30 * look + (look ? 18 : 30 * side)), head[1] + 104 * hs];
    const [up, bend] = reachFor(arms[i][0], target, side, ARM);
    const a0 = i ? aR : aL, b0 = i ? bendR : bendL, ua = a0 + wrap(up - a0) * o.eat.k, ub = b0 + wrap(bend - b0) * o.eat.k;
    const elbow = at(arms[i][0], ua, ARM * 0.52);
    arms[i] = [arms[i][0], elbow, at(elbow, ua + ub, ARM * 0.48)];
    if (i) { aR = ua; bendR = ub; } else { aL = ua; bendL = ub; }
    if (o.eat.k > 0.2) late.push(i);
  }
  // reaching for a World Item (main.js: its anchor as a card point, o.reachTo { side, target, k }): two-joint reach
  if (o.reachTo && o.reachTo.k > 0) {
    const { side, target, k } = o.reachTo, i = side > 0 ? 1 : 0, [up, bend] = reachFor(arms[i][0], target, side, ARM);
    const a0 = i ? aR : aL, b0 = i ? bendR : bendL, ua = a0 + wrap(up - a0) * k, ub = b0 + wrap(bend - b0) * k;
    const elbow = at(arms[i][0], ua, ARM * 0.52);
    arms[i] = [arms[i][0], elbow, at(elbow, ua + ub, ARM * 0.48)];
    if (i) { aR = ua; bendR = ub; } else { aL = ua; bendL = ub; }
  }
  return { lean, hinge, legs, knees, hipY, cy, ry, top, arms, fore: [aL + bendL, aR + bendR], head, late, size: S };
}

/** two-joint reach: upper arm angle and forearm bend (radians, from straight down, + toward +x) that put the hand of
 *  an arm from shoulder s on t (or as close as the arm reaches); the elbow points out to the arm's own side */
export function reachFor(s, t, side, ARM = sizes().arm) {
  const L1 = ARM * 0.52, L2 = ARM * 0.48, dx = t[0] - s[0], dy = t[1] - s[1];
  const d = Math.max(1, Math.min(Math.hypot(dx, dy), L1 + L2 - 1)), base = Math.atan2(dx, dy);
  const al = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const up = base - side * al, e = at(s, up, L1);
  return [up, wrap(Math.atan2(t[0] - e[0], t[1] - e[1]) - up)];
}

/**
 * o: { seed, boil, color, eyes: "dots"|"half_closed", expression, action, phase (walk cycles), lid (0 | 0.5 | 1),
 *      mouth (0..1 open), breath (-1..1), facing: "left"|"right"|"camera", t (seconds),
 *      px (screen px per canvas px; face strokes keep a minimum on-screen width, default 1),
 *      bob (0..1 stressed-word lift), gesture ({ kind: palm|chin|shrug, k: 0..1 } while talking),
 *      pointK (0..1 point arm raised, default 1), wave ({ k: 0..1 raised, swing: -1..1 } for action wave),
 *      costume (series.json cast, all optional): top { style | id, color, accent_color, number }, headwear and legwear
 *      ({ kind | id, color } or an id), hair, facial_hair, footwear, back ({ id, color } or an id), accessory, face
 *      (one or a list of up to 3): wardrobe items (wardrobe.js), props [{ kind, hand }] (max one per hand),
 *      seated (in a car: the prop hand is raised into view), mirrored (the card is shown mirrored: keeps the chest
 *      number readable) }
 * action "ride" draws like idle (the car hides the legs). color is the body colour (top.color when a top is given).
 */
export function drawStickman(canvas, o) {
  const g = canvas.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, CW, CH);
  if (o.facing === "left") g.setTransform(-1, 0, 0, 1, CW, 0);
  const p = new Pen(g, INK);
  const boil = rng(o.seed, "boil", o.boil);
  const cos = rng(o.seed, "costume", o.boil); // costume jitter: its own stream, so a plain figure draws as before
  const look = o.facing === "camera" ? (o.yawLook || 0) : 1, back = !!o.away; // away: seen from behind (@at ... away): no face, no front details (o.back is the wardrobe slot)
  const k = skeleton(o), S = k.size, fit = fitOf(o.build);
  const [hx, hy] = k.head;
  // custom wardrobe items (library/wardrobe.json): their own jitter stream, so built-in costumes draw as before
  const W = wearing(o), A = W.length ? anchors(k, look) : null, wcos = rng(o.seed, "wardrobe", o.boil);
  const expr = o.expression || "neutral";
  const wear = (pick) => { // every layer of the worn custom items that pick(slot, layer) accepts, in draw order
    for (const w of W) for (const L of w.item.layers) {
      if (!pick(w.slot, L) || (L.when && !L.when.includes(expr))) continue;
      const half = o.faceHalf && L.anchor === "eyes"; // lying in profile: only the near lens, on the one eye (the rest hangs off a face-on pair)
      if (half && !(L.shape !== "line" && L.pts[0][0] > 0)) continue;
      for (const fr0 of A[L.anchor]) {
        const fr = half ? { ...fr0, at: [fr0.at[0] + 12, fr0.at[1]] } : fr0;
        const pts = jitter(layerPoints(L, fr), wcos, 1.2), fill = layerFill(L, w.color, w.accent);
        if (L.shape === "line") p.stroke(pts, L.width ?? OL, fill || INK); else p.poly(pts, fill, L.width ?? OL);
      }
    }
  };
  const head = (L) => HEAD_ANCHORS.has(L.anchor), lower = (slot) => slot === "legwear" || slot === "footwear";

  // a build taller than the card shrinks to fit; whole-figure lean, both about the feet
  // with bent knees (a kneel, a squat) the lean bends at the hips instead (hinge 0..1 blends it in as the knees
  // bend): the legs tip about the feet by the rest, the upper body by the hinge share about the hips
  // squash and stretch (o.squash: height share, main.js): height about the feet along the leaning body; the width
  // (1 / height, same volume) leaves the legs out, so the feet never slide
  const hipBend = k.lean * (k.hinge || 0), sq = o.squash && o.squash !== 1 ? o.squash : 0;
  g.translate(CW / 2, FEET_Y); if (fit !== 1) g.scale(fit, fit); g.rotate(k.lean - hipBend); if (sq) g.scale(1, sq);
  g.translate(-CW / 2, -FEET_Y);
  const legSpace = sq && g.getTransform();
  if (hipBend) { g.translate(CW / 2, k.hipY); g.rotate(hipBend); g.translate(-CW / 2, -k.hipY); }
  if (sq) { g.translate(CW / 2, 0); g.scale(1 / sq, 1); g.translate(-CW / 2, 0); }
  const planted = (draw) => { // draw the legs (and what is worn on them) without the hip bend (or the squash's width)
    if (legSpace) { g.save(); g.setTransform(legSpace); draw(); g.restore(); return; }
    if (!hipBend) return draw();
    g.save(); g.translate(CW / 2, k.hipY); g.rotate(-hipBend); g.translate(-CW / 2, -k.hipY); draw(); g.restore();
  };
  const smears = o.prev && o.prev.facing === o.facing ? smearsOf(k, o.prev.k, o) : [];

  if (W.length) { // "behind" layers (long hair, capes, the back of a hood) go under everything
    wear((_, L) => L.behind && !head(L));
    g.save(); headSpace(g, hx, hy, S.head, o.tilt);
    wear((_, L) => L.behind && head(L));
    g.restore();
  }
  const lw = builtin("legwear", o.legwear);
  planted(() => {
    for (const sm of smears) if (sm.foot) drawSmear(p, g, sm, boil);
    k.legs.forEach(([hip, foot], i) => p.stroke(jitter(k.knees ? [hip, k.knees[i], foot] : [hip, foot], boil), 10));
    if (lw) legwear(p, cos, lw, k.legs, k.knees);
    if (W.length) wear((slot, L) => !L.behind && !head(L) && lower(slot));
  });

  // body: outfit-colour blob (covers the top of the legwear), painted volume (STYLE.figure) over its details
  const body = wobble(CW / 2, k.cy, S.rx, k.ry, rng(o.seed, "body"), boil), bw = 12 + boil();
  const top = o.top ? { ...o.top, style: o.top.style ?? o.top.id ?? "plain" } : { style: "plain" };
  const light = (o.facing === "left") !== !!o.mirrored ? -1 : 1; // key light stays on screen right
  p.poly(body, top.color || o.color, 0);
  if (!back && ((BUILTIN_WARDROBE[top.style] === "top" && top.style !== "plain") || top.number)) {
    g.save(); p.path(body, true); g.clip();
    topDetails(p, cos, top, k);
    if (top.number) chestNumber(p, cos, top.number, k, (o.facing === "left") !== !!o.mirrored);
    g.restore();
  }
  p.path(body, true); paintVolume(g, body, light, STYLE.figure);
  p.poly(body, null, bw);
  if (top.style === "dress") skirt(p, cos, top.color || o.color, k, o);
  if (W.length) wear((slot, L) => !L.behind && !head(L) && !lower(slot));

  // arms and dot hands over the body. A held prop sits in its hand, under the hand dot, and in front of everything
  // else (head, hair, beard): drawn after the head (held), so a tall staff never vanishes behind the figure
  const held = [];
  // a prop with hand_under (a paper, a notice) is drawn over the hand dot: the hand grips it from behind
  const hold = (pr, hand, i) => {
    const under = lookup("props", pr.kind)?.hand_under;
    if (under) p.dot(hand[0], hand[1], 15);
    drawProp(p, cos, pr, hand, k.fore[i], i ? 1 : -1);
    if (!under) p.dot(hand[0], hand[1], 15);
  };
  const drawArm = ([shp, elbow, hand], i, later = false) => {
    p.stroke(jitter([shp, elbow, hand], boil), 9);
    const pr = (o.props || []).find((x) => (x.hand === "left" ? 0 : 1) === i);
    if (pr && later) return held.push([pr, hand, i]);
    if (pr) return hold(pr, hand, i);
    p.dot(hand[0], hand[1], 15);
  };
  for (const sm of smears) if (!sm.foot) drawSmear(p, g, sm, boil);
  const lieSide = o.action === "lie" && o.facing !== "camera"; // profile: the far arm is behind the body, one arm shows
  k.arms.forEach((a, i) => { if (!k.late.includes(i) && !(lieSide && i === 0)) drawArm(a, i, true); });

  // head last: wobbly white circle, thick outline, sits on the body (raised arms go behind it)
  // the head, face and headwear are drawn at the default size, scaled about the head centre by the build (only when
  // it differs: the extra translate pair alone shifts a leaning figure by float rounding)
  g.save();
  headSpace(g, hx, hy, S.head, o.tilt);
  const headPts = wobble(hx, hy, HEAD_R, HEAD_R * HEAD_SQUASH, rng(o.seed, "head"), boil);
  const headW = 14 + boil() * 1.5;
  p.poly(headPts, o.expression === "sick" ? "#b8dca0" : S.b.head_color, 0); // sick: green tint
  p.path(headPts, true); paintVolume(g, headPts, light, STYLE.figure, true);
  p.poly(headPts, null, headW);
  if (!back) face(p, boil, o, hx + STYLE.stickman.faceShift * look, hy, look);
  if (W.length) wear((slot, L) => !L.behind && head(L) && slot !== "headwear" && !(back && (slot === "face" || slot === "facial_hair"))); // face, facial hair, hair
  const hw = builtin("headwear", o.headwear);
  if (hw) headwear(p, cos, hw, headPts, hx, hy, look, top.accent_color);
  if (W.length) wear((slot, L) => !L.behind && head(L) && slot === "headwear");
  g.restore();
  for (const [pr, hand, i] of held) hold(pr, hand, i);
  for (const i of k.late) drawArm(k.arms[i], i); // eating / gasping: the hands come up in front of the face
  if (o.zzz != null) zzz(p, g, boil, o, hx, hy);
}

/** smears (style.js stickman.life.smear) for hands and feet that moved more than `min` card px since the previous
 *  frame's skeleton pk (both relative to the body: same canvas space). The path runs along the arc about the shoulder
 *  / hip from the old spot to the new one, cut to the newest `max` px. Gaits (run, walk) use the short faint caps. */
/** just a prop on an empty card, no figure (the web library's previews): drawn as if held at the card centre, upright.
 *  o: { kind, seed }. The caller crops to the ink. Nothing in a render calls this. */
export function drawPropOnly(canvas, o) {
  const g = canvas.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, CW, CH);
  drawProp(new Pen(g, INK), rng(o.seed, "costume", 0), { kind: o.kind }, [CW / 2, CH / 2], 0, 1);
}

export function smearsOf(k, pk, o) {
  const M = STYLE.stickman.life.smear, C = GAITS.has(o.action) ? M.run : M.gesture, out = [];
  if (!M.min || !C.max || !C.alpha) return out;
  const ends = [...k.arms.map((a, i) => [a[0], pk.arms[i][0], a[2], pk.arms[i][2], false]),
    ...k.legs.map((l, i) => [l[0], pk.legs[i][0], l[1], pk.legs[i][1], true])];
  for (const [piv, ppiv, cur, old, foot] of ends) {
    if (Math.hypot(cur[0] - old[0], cur[1] - old[1]) < M.min) continue;
    const a0 = Math.atan2(old[1] - ppiv[1], old[0] - ppiv[0]), a1 = Math.atan2(cur[1] - piv[1], cur[0] - piv[0]);
    const r0 = Math.hypot(old[0] - ppiv[0], old[1] - ppiv[1]), r1 = Math.hypot(cur[0] - piv[0], cur[1] - piv[1]);
    const da = wrap(a1 - a0), pts = [];
    for (let i = 0; i <= 12; i++) { // old -> new along the arc
      const f = i / 12, a = a0 + da * f, r = r0 + (r1 - r0) * f, c = [ppiv[0] + (piv[0] - ppiv[0]) * f, ppiv[1] + (piv[1] - ppiv[1]) * f];
      pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
    }
    let len = 0, from = pts.length - 1; // keep only the newest C.max px
    while (from > 0 && len + Math.hypot(pts[from][0] - pts[from - 1][0], pts[from][1] - pts[from - 1][1]) <= C.max) {
      len += Math.hypot(pts[from][0] - pts[from - 1][0], pts[from][1] - pts[from - 1][1]); from--;
    }
    if (from < pts.length - 1) out.push({ pts: pts.slice(from), alpha: C.alpha, width: M.width, foot });
  }
  return out;
}

/** a smear: an ink wedge, thin at the old end, `width` px at the hand / foot, boiling like the limbs */
function drawSmear(p, g, sm, boil) {
  const pts = jitter(sm.pts, boil, 1.5), n = pts.length - 1, L = [], R = [];
  pts.forEach(([x, y], i) => {
    const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(n, i + 1)], len = Math.hypot(bx - ax, by - ay) || 1;
    const w = (sm.width * i) / n, nx = -(by - ay) / len * w, ny = (bx - ax) / len * w;
    L.push([x + nx, y + ny]); R.push([x - nx, y - ny]);
  });
  g.save(); g.globalAlpha = sm.alpha;
  p.poly([...L, ...R.reverse()], INK, 0);
  g.restore();
}

/** painted volume inside the closed shape `pts` whose path is current (S: STYLE.figure / STYLE.creature, null = flat):
 *  the light's shadow colour pooling from `shade.from` down the box toward the bottom, tilted toward the side away
 *  from the light by `shade.side` (0 = straight down), and a soft lit spot toward the key light (`light` = its side in
 *  card x, -1 or 1). Clipped to the shape; the caller draws the outline after. */
export function paintVolume(g, pts, light, S, ball = false) {
  if (!S) return;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0, h = y1 - y0;
  if (w < S.minSize && h < S.minSize) return; // eyes, nostrils, spots: flat
  g.save(); g.clip();
  const tip = light * (S.shade.side || 0) * w / 2, mx = x0 + w / 2;
  const sh = g.createLinearGradient(mx + tip, y0 + h * S.shade.from, mx - tip, y1);
  sh.addColorStop(0, rgba(STYLE.light.shadow, 0)); sh.addColorStop(1, rgba(STYLE.light.shadow, S.shade.alpha));
  g.fillStyle = sh; g.fillRect(x0, y0, w, h);
  const cx = x0 + w * (0.5 + light * S.lit.x), cy = y0 + h * S.lit.y, r = Math.max(w, h) * S.lit.r;
  const lt = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  lt.addColorStop(0, rgba(S.lit.color, S.lit.alpha)); lt.addColorStop(1, rgba(S.lit.color, 0));
  g.fillStyle = lt; g.fillRect(x0, y0, w, h);
  if (S.globe && ball) { // a ball (heads only): clear toward the lit spot, falling into the shadow colour at the far edge
    const gr = g.createRadialGradient(cx, cy, Math.min(w, h) * 0.15, x0 + w / 2, y0 + h / 2, Math.max(w, h) * 0.62);
    gr.addColorStop(0, rgba(STYLE.light.shadow, 0)); gr.addColorStop(1, rgba(STYLE.light.shadow, S.globe));
    g.fillStyle = gr; g.fillRect(x0, y0, w, h);
  }
  g.restore();
}
const rgba = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join()},${a})`;

/** the head's own space: scaled by the build and tilted (o.tilt radians, + = top toward canvas +x) about its centre;
 *  nothing at all when neither applies (a lone translate pair shifts a leaning figure by float rounding) */
function headSpace(g, hx, hy, scale, tilt) {
  if (scale === 1 && !tilt) return;
  g.translate(hx, hy); if (tilt) g.rotate(tilt); if (scale !== 1) g.scale(scale, scale); g.translate(-hx, -hy);
}

/** a built-in headwear / legwear value as the drawing code takes it ({ kind, color }), or null (none or custom) */
function builtin(slot, v) {
  const s = slotValue(v);
  return s && BUILTIN_WARDROBE[s.id] === slot ? { kind: s.id, color: s.color } : null;
}

/** where wardrobe layers hang, per anchor: frames { at, sx, sy, ang, m } (wardrobe.js layerPoints). Body anchors scale
 *  with the build (torso: body_w x body_h; arms, hands: arm; legs: along the leg; feet: leg); paired ones are [left
 *  (mirrored), right]; head anchors are in head space (drawn inside the head's own scale). Unrotated canvas px. */
export function anchors(k, look = 1) {
  const S = k.size, b = S.b, x = CW / 2, [hx, hy] = k.head, fx = hx + STYLE.stickman.faceShift * look;
  const F = (at, sx = 1, sy = 1, ang = 0, m = 1) => ({ at, sx, sy, ang, m });
  const torso = (y) => [F([x, y], b.body_w, b.body_h)];
  const pair = (f) => [f(0, -1), f(1, 1)];
  const angle = (a, c) => Math.atan2(c[0] - a[0], c[1] - a[1]);
  return {
    head: [F([hx, hy])], head_top: [F([hx, hy - HEAD_R * HEAD_SQUASH])], face: [F([fx, hy])],
    eyes: [F([fx, hy - 8])], mouth: [F([fx + 4 * look, hy + 74])],
    neck: torso(k.top), chest: torso(k.top + 0.73 * k.ry), waist: torso(k.cy + 0.25 * k.ry), hips: torso(k.hipY),
    back: torso(k.top + 0.4 * k.ry),
    shoulders: pair((i, m) => F(k.arms[i][0], b.body_w, b.body_h, 0, m)),
    arms: pair((i, m) => F(k.arms[i][0], 1, b.arm, angle(k.arms[i][0], k.arms[i][1]), m)),
    hands: pair((i, m) => F(k.arms[i][2], b.arm, b.arm, angle(k.arms[i][1], k.arms[i][2]), m)), // a glove / cuff follows the forearm
    legs: pair((i, m) => F(k.legs[i][0], 1, b.leg, angle(k.legs[i][0], k.legs[i][1]), m)),
    // a planted foot stays flat; a lifted one (a step, a kick, a sit) turns with its shin (knee -> foot, else hip -> foot)
    feet: pair((i, m) => {
      const [hip, foot] = k.legs[i], lift = Math.min(1, Math.max(0, (FEET_Y - foot[1]) / FOOT_LIFT));
      return F(foot, b.leg, b.leg, angle(k.knees ? k.knees[i] : hip, foot) * lift, m);
    }),
  };
}

/** sleeping: three marker "Z"s rising away from the head. The card lies rolled 90 degrees (o.zSide: the canvas side
 *  that is "up" on screen), so each glyph is counter-rotated to read upright. o.zzz 0..1: how far the trail rose. */
function zzz(p, g, boil, o, hx, hy) {
  const side = o.zSide || 1, rise = o.zzz;
  [0, 1, 2].forEach((j) => {
    const show = rise * 3 - j; // the glyphs appear one after another
    if (show <= 0) return;
    const size = 26 + 9 * j, cx = hx + side * (168 + 30 * j + 18 * rise), cy = hy - 70 - 40 * j;
    g.save();
    g.translate(cx, cy); g.rotate(-side * Math.PI / 2);
    g.globalAlpha = Math.min(1, show) * (1 - Math.max(0, rise - 0.8) / 0.2);
    p.stroke(jitter([[-size / 2, -size / 2], [size / 2, -size / 2], [-size / 2, size / 2], [size / 2, size / 2]], boil, 1.5), 7);
    g.restore();
  });
}

// --- costumes (flat colour, thick outline, marker jitter; all in unrotated canvas px) ---
const OL = 8;                                   // costume outline width
const HOLD = [deg(22), deg(108)];               // seated prop arm: upper arm angle, forearm bend (right arm)
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** tube along a leg from fraction f0 to f1 of hip -> foot, half-width w0 -> w1; ragged: zigzag hem */
function legTube([hip, foot], f0, f1, w0, w1, ragged = false) {
  const dx = foot[0] - hip[0], dy = foot[1] - hip[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
  const P = (f, w) => [hip[0] + dx * f - uy * w, hip[1] + dy * f + ux * w]; // w > 0: one side, < 0: the other
  const teeth = ragged ? 5 : 1, hem = [];
  for (let i = 0; i <= teeth * 2; i++) { // hem from +w1 to -w1; ragged teeth point down the leg
    const w = w1 - (2 * w1 * i) / (teeth * 2), f = f1 + (ragged && i % 2 ? 14 / L : 0);
    if (ragged || i === 0 || i === teeth * 2) hem.push(P(f, w));
  }
  return [P(f0, w0), ...hem, P(f0, -w0)];
}

function legwear(p, cos, lw, legs, knees) {
  const tubes = knees ? legs.flatMap(([hip, foot], i) => { // bent knees: a tube per segment (fractions doubled), a round knee
    const kn = knees[i], short = lw.kind !== "trousers";
    return [legTube([hip, kn], -0.16, short ? 0.84 : 1, short ? 31 : 30, short ? 27 : 23.5, short && lw.kind === "ragged_shorts"),
      ...(short ? [] : [ellPts(kn[0], kn[1], 23.5, 23.5, 0, 360, 0, 16), legTube([kn, foot], 0, 0.92, 23.5, 17)])];
  }).map((t) => jitter(t, cos, 1.5)) : legs.map((leg) => jitter(lw.kind === "trousers" ? legTube(leg, -0.08, 0.96, 30, 17)
    : legTube(leg, -0.08, 0.42, 31, 27, lw.kind === "ragged_shorts"), cos, 1.5));
  // outlines first, then fills: the two tubes merge into one garment with a single outer outline
  for (const t of tubes) p.poly(t, null, OL * 2);
  for (const t of tubes) p.poly(t, lw.color, 0);
}

function topDetails(p, cos, top, k) {
  const x = CW / 2, t = k.top, J = (pts, a = 1.5) => jitter(pts, cos, a);
  if (top.style === "suit") {
    p.poly(J([[x - 40, t + 10], [x + 40, t + 10], [x, t + 132]]), "#ffffff", 6);           // shirt V
    if (top.accent_color) {                                                                 // tie: knot, blade
      p.poly(J([[x - 11, t + 30], [x + 11, t + 30], [x + 8, t + 48], [x - 8, t + 48]], 1), top.accent_color, 5);
      p.poly(J([[x - 8, t + 48], [x + 8, t + 48], [x + 15, t + 108], [x, t + 126], [x - 15, t + 108]], 1),
        top.accent_color, 5);
    }
    for (const s of [-1, 1]) {                                                              // lapels
      p.poly(J([[x + s * 40, t + 8], [x + s * 70, t + 62], [x + s * 50, t + 74], [x + s * 2, t + 134]]), top.color, 7);
    }
    for (const y of [t + 170, t + 215]) p.dot(x, y, 8);                                     // buttons
  } else if (top.style === "tank") {
    p.poly(J(ellPts(x, t + 6, 50, 64, 0, 360, 0, 24)), "#ffffff", 7);                       // scoop neck
    for (const s of [-1, 1]) p.poly(J(ellPts(x + s * 96, t + 74, 30, 60, 0, 360, 0, 24)), "#ffffff", 7); // armholes
  } else if (top.style === "shirt") {
    p.stroke(J([[x, t + 34], [x, k.cy + k.ry - 16]]), 5);                                   // button line
    for (const f of [0.3, 0.5, 0.7]) p.dot(x + 9, t + 34 + (k.cy + k.ry - 50 - t) * f, 6);
    for (const s of [-1, 1]) p.poly(J([[x + s * 3, t + 24], [x + s * 48, t + 14], [x + s * 30, t + 62]]), top.color, 7);
  }
}

/** dress: a flared skirt from the waist (over the fitted top's lower half: the seam reads as a waistline) to the
 *  knee, scalloped hem; stick legs show below it. Walking swings the hem with the stride. */
export function skirt(p, cos, color, k, o) {
  const S = k.size || sizes(), x = CW / 2, waist = k.cy + k.ry * 0.25, hem = k.hipY + S.leg * 0.5, wx = S.rx * 0.86, hw = S.rx * 1.45;
  const sway = GAITS.has(o.action) && o.action !== "carried" ? 14 * Math.sin(TAU * (o.phase || 0)) : 3 * (o.breath || 0);
  const pts = [[x - wx, waist], [x + wx, waist]];
  for (let j = 0; j <= 6; j++) pts.push([x + hw + sway - (j * 2 * hw) / 6, hem + (j % 2 ? 12 : 0)]);
  p.poly(jitter(pts, cos, 1.5), color, OL + 2);
}

// bold rounded digits: polylines in a 0..1 box (x right, y down)
const ring = (cx, cy, rx, ry) => ellPts(cx, cy, rx, ry, 0, 360, 0, 16);
const SIX = [[[0.8, 0.05], [0.42, 0.1], [0.14, 0.45], [0.12, 0.78], [0.35, 1], [0.68, 1], [0.9, 0.78], [0.86, 0.56],
  [0.58, 0.44], [0.28, 0.48], [0.13, 0.64]]];
const DIGITS = {
  0: [ring(0.5, 0.5, 0.42, 0.5)],
  1: [[[0.28, 0.2], [0.56, 0], [0.56, 1]]],
  2: [[[0.12, 0.25], [0.3, 0.04], [0.6, 0], [0.86, 0.16], [0.85, 0.38], [0.1, 1], [0.92, 1]]],
  3: [[[0.1, 0.06], [0.86, 0.04], [0.45, 0.42], [0.8, 0.54], [0.9, 0.78], [0.66, 0.98], [0.3, 1], [0.08, 0.86]]],
  4: [[[0.7, 1], [0.7, 0], [0.06, 0.7], [0.95, 0.7]]],
  5: [[[0.88, 0], [0.2, 0], [0.13, 0.42], [0.5, 0.36], [0.85, 0.5], [0.9, 0.75], [0.66, 0.98], [0.3, 1], [0.08, 0.86]]],
  6: SIX,
  7: [[[0.08, 0], [0.92, 0], [0.4, 1]]],
  8: [ring(0.5, 0.24, 0.32, 0.24), ring(0.5, 0.73, 0.4, 0.27)],
  9: SIX.map((s) => s.map(([x, y]) => [1 - x, 1 - y])),
};

/** chest number: black hand-lettered digits on a small white bib; flip: drawn mirrored so it reads on screen */
function chestNumber(p, cos, num, k, flip) {
  const GW = 30, GH = 46, GAP = 10, n = num.length, w = n * GW + (n - 1) * GAP;
  const cx = CW / 2, cy = k.top + 128;
  p.poly(jitter(rect(cx - w / 2 - 18, cy - GH / 2 - 15, cx + w / 2 + 18, cy + GH / 2 + 15), cos, 2), "#ffffff", 6);
  [...num].forEach((d, i) => {
    const x0 = cx - w / 2 + i * (GW + GAP);
    for (const s of DIGITS[d]) {
      const pts = s.map(([u, v]) => [x0 + u * GW, cy - GH / 2 + v * GH]).map(([x, y]) => [flip ? 2 * cx - x : x, y]);
      p.stroke(jitter(pts, cos, 1), 9);
    }
  });
}

// custom props: library/props.json (schema CustomProp: shapes in hand space) through library.js

/** the held prop's angle in degrees, like a clock hand with the top tipped away from the body (0 upright, 90 level,
 *  75 = 2:30 in the right hand): the cast's own { angle } wins over the prop's (library/props.json) */
const propAngle = (pr) => pr.angle ?? lookup("props", pr.kind).angle ?? 0;

/** prop in a hand: local shapes (hand at 0,0, y down, x away from the body) turned partly with the forearm, plus its
 *  angle (propAngle); a custom prop's grip is the point of it the hand holds (default 0,0). pr: { kind, angle? } */
export function drawProp(p, cos, pr, hand, fore, side) {
  const kind = pr.kind, th = -fore * 0.35 + side * (propAngle(pr) + (pr.turn || 0)) * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
  const [gx, gy] = lookup("props", kind).grip || [0, 0];
  const T = (pts) => jitter(pts.map(([x0, y0]) => [x0 - gx, y0 - gy]).map(([x, y]) =>
    [hand[0] + x * side * c - y * s, hand[1] + x * side * s + y * c]), cos, 1.2);
  const poly = (pts, fill, w = OL) => p.poly(T(pts), fill, w), line = (pts, w) => p.stroke(T(pts), w);
  const circ = (x, y, r) => ellPts(x, y, r, r, 0, 360, 0, 20);
  for (const s of lookup("props", kind).shapes) {
    if (s.shape === "line") { line(s.pts, s.width ?? OL); continue; }
    const [[x0, y0], [x1, y1] = [0, 0]] = s.pts;
    const pts = s.shape === "rect" ? rect(x0, y0, x1, y1) : s.shape === "circle" ? circ(x0, y0, s.r) : s.pts;
    poly(pts, s.fill ?? null, s.width ?? OL);
  }
}

const HAT_GRIP = 8; // px the band reaches past the head outline per side

/** where a hat sits on this (wobbly, boiling) head outline: brim y and the outline's x extent at that height */
export function hatFit(headPts, hy) {
  const brim = hy - HAT_BRIM, xs = [];
  headPts.forEach(([x0, y0], i) => {
    const [x1, y1] = headPts[(i + 1) % headPts.length];
    if ((y0 - brim) * (y1 - brim) <= 0 && y0 !== y1) xs.push(x0 + ((brim - y0) / (y1 - y0)) * (x1 - x0));
  });
  return { brim, xl: Math.min(...xs), xr: Math.max(...xs) };
}

/** headwear pulled down onto the wobbly head: sized from the head's own boiling outline, so it bobs and boils with
 *  it. Peaks point the way the figure faces (look 1) or show from the front (look 0). */
function headwear(p, cos, hw, headPts, hx, hy, look, accent) {
  const J = (pts, a = 1.5) => jitter(pts, cos, a), col = hw.color;
  const { brim, xl: hl, xr: hr } = hatFit(headPts, hy), xl = hl - HAT_GRIP, xr = hr + HAT_GRIP;
  const mid = (xl + xr) / 2, half = (xr - xl) / 2;
  if (hw.kind === "flat_cap") {
    // crown hugs the head's top outline, pushed out a little; the band edge closes it below the outline
    const crown = headPts.map(([x, y]) => [hx + (x - hx) * 1.07, hy + (y - hy) * 1.07]).filter(([, y]) => y < brim - 4);
    p.poly([[xl, brim + 2], ...crown, [xr, brim + 2]], col, OL + 2);
    if (look) p.poly(J([[xr - 24, brim - 8], [xr + 70, brim + 2], [xr + 62, brim + 12], [xr - 30, brim + 4]]), col, OL);
    else p.poly(J(ellPts(mid, brim - 2, half + 4, 10, 0, 180, 0, 14)), col, OL);
  } else if (hw.kind === "postman_cap") {
    const f = 6 * look;
    p.poly(J([[xl, brim + 2], [xr, brim + 2], [xr + 10 + f, hy - 178], [xl - 10 + f, hy - 176]]), col, OL + 2);
    p.stroke(J([[xl + 2, brim - 26], [xr - 2, brim - 26]]), 6);                            // band
    p.dot(mid + 60 * look, brim - 50, 11, "#c9a227");                                      // badge
    if (look) p.poly(J([[xr - 24, brim - 6], [xr + 66, brim + 4], [xr + 58, brim + 14], [xr - 30, brim + 6]]), INK, 6);
    else p.poly(J(ellPts(mid, brim - 2, half, 10, 0, 180, 0, 14)), INK, 6);                // visor
  } else if (hw.kind === "bowler") {
    p.poly(J(ellPts(mid, brim, half + 34, 14, 0, 360, 0, 24)), col, OL);
    p.poly(J(ellPts(mid, brim - 2, half + 2, 90, 180, 360, 0, 20)), col, OL + 2);
    p.stroke(J([[mid - half + 4, brim - 16], [mid + half - 4, brim - 16]]), 6);
  } else if (hw.kind === "wide_hat") {
    // wide brim, low crown, a ribbon band and a five-petal flower in the accent colour on the side it faces
    const acc = accent || "#c2185b";
    p.poly(J(ellPts(mid, brim + 4, half + 80, 22, 0, 360, 0, 28)), col, OL);
    p.poly(J([[xl + 4, brim], [xl + 18, hy - 158], [xr - 18, hy - 158], [xr - 4, brim]]), col, OL + 2);
    p.poly(J([[xl + 6, brim - 4], [xl + 9, brim - 30], [xr - 9, brim - 30], [xr - 6, brim - 4]]), acc, 5);
    const fx = look ? xr - 10 : xr - 24, fy = brim - 20;
    for (let a = 0; a < 5; a++) {
      const t = (a * TAU) / 5;
      p.poly(J(ellPts(fx + 13 * Math.cos(t), fy + 13 * Math.sin(t), 11, 11, 0, 360, 0, 12), 1), acc, 4);
    }
    p.dot(fx, fy, 12, "#ffd54a");
  } else if (hw.kind === "straw_hat") {
    p.poly(J(ellPts(mid, brim, half + 96, 26, 0, 360, 0, 28)), col, OL);
    p.poly(J([[xl, brim - 2], [xl + 8, hy - 168], [xr - 8, hy - 168], [xr, brim - 2]]), col, OL + 2);
    p.poly(J([[xl + 1, brim - 4], [xl + 3, brim - 30], [xr - 3, brim - 30], [xr - 1, brim - 4]]), "#3b2a1a", 5);
  }
}

// eye kind per expression, one for both eyes or [left, right]; the rest use the cast's own eye style
const EYES = {
  dead: "x", surprised: "wide", sleepy: "half", exhausted: "heavy",
  smug: "half", proud: "half", love: "heart", excited: "huge", relieved: "closed", laughing: "squeeze",
  wink: ["round", "closed"], furious: "small", annoyed: "half", disgusted: "squint", crying: "round", scared: "tiny",
  embarrassed: "away", jealous: "side", guilty: "down", thinking: "up", suspicious: "squint", shocked: "tiny",
  deadpan: "dot", bored: "half", facepalm_ready: "closed", dizzy: "spiral", drunk: ["half", "drunk"],
  knocked_out: "squeeze", evil: "small", crazy: ["pin", "bulge"], blank: "empty", sick: "heavy",
  grin: "round", giggle: "squeeze", smirk: "round", cool: "shades", cheeky_grin: "arc", smitten: "shiny", starstruck: "star",
  content: "arc", sobbing: "squeeze", heartbroken: "shiny", pleading: "shiny", pout: "away", nervous: "away",
  terrified: "tiny", shy: "down", startled: "wide", gritted: "small", grumpy: "half", unimpressed: "half", sly: "squint",
  defeated: "down",
};
// open eyes: [radius, pupil scale, pupil dx, pupil dy] (dx is toward the way the face looks)
const ROUND = { round: [30, 1, 0, 0], wide: [36, 0.75, 0, 0], huge: [42, 1.25, 0, 4], tiny: [38, 0.35, 0, 0],
  small: [28, 0.8, 0, 2], away: [30, 1, -14, 10], down: [30, 1, 0, 14], up: [30, 1, 8, -16], empty: [32, 0, 0, 0],
  pin: [34, 0.35, 0, 0], bulge: [38, 1.5, 0, 0], drunk: [30, 1, -10, 10], shiny: [34, 1.3, 0, 2] };
const NO_BLINK = new Set(["x", "heart", "spiral", "squeeze", "dot", "closed", "shades", "star"]);
const BIG_BROWS = new Set(["surprised", "excited", "scared", "shocked", "crazy", "startled", "terrified", "starstruck"]);
const LOW_BROWS = new Set(["sleepy", "exhausted", "bored", "sick", "drunk", "annoyed", "deadpan", "knocked_out", "grumpy", "unimpressed", "defeated"]);
const BLUSH = new Set(["embarrassed", "shy", "smitten"]);
const wave = (cx, cy, half, amp, waves = 2, n = 16) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n; return [cx - half + 2 * half * t, cy + amp * Math.sin(t * waves * TAU)];
});
const heart = (x, y, s) => Array.from({ length: 33 }, (_, i) => {
  const t = (i / 32) * TAU;
  return [x + (s * Math.sin(t) ** 3), y - (s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))) / 16];
});

const star = (x, y, R, r) => Array.from({ length: 8 }, (_, i) => { // four-point sparkle
  const a = (i * TAU) / 8 - TAU / 4, k = i % 2 ? r : R; return [x + k * Math.cos(a), y + k * Math.sin(a)];
});
const BLUE = "#5aa9e6", VEIN = "#d6322c";

function face(p, boil, o, fx, hy, look) {
  const w = (k) => Math.min(FACE[k][0] * FACE_MAX, Math.max(FACE[k][0], FACE[k][1] / (o.px || 1)));
  const half = !!o.faceHalf; // a lying profile (figure.js): only the near eye, brow and mouth, toward the front edge of the head
  const ex = [fx - 50, fx + (half ? 62 : 50)], ey = hy - 8, exs = half ? [ex[1]] : ex;
  // a face change easing in (o.faceFrom -> o.expression, o.faceK 0..1, main.js): brows and open eyes blend, other
  // eyes swap behind a half lid, the mouth switches half way
  const to = o.expression || "neutral", from = o.faceK < 1 && o.faceFrom ? o.faceFrom : to, fk = from === to ? 1 : o.faceK;
  const expr = fk < 0.5 ? from : to;
  const bigOf = (e) => BIG_BROWS.has(e) || o.action === "react" || (o.action === "collapse" && (o.buckle || 0) > 0.3);
  const big = bigOf(expr);
  const wantOf = (e, i) => {
    const E = EYES[e], base = (e === "happy" || e === "cheer") && o.eyes === "half_closed" ? "arc" // soft upward arcs
      : o.eyes === "half_closed" ? "half" : bigOf(e) ? "wide" : "round";
    return (Array.isArray(E) ? E[i] : E) || base;
  };
  ex.forEach((x, i) => {
    if (half && !i) return;
    const wa = wantOf(from, i), wb = wantOf(to, i), blend = fk < 1 && wa !== wb;
    const round = blend && ROUND[wa] && ROUND[wb], swap = blend && !round;
    let want = fk < 0.5 ? wa : wb;
    if (swap && fk > 0.2 && fk < 0.8 && !NO_BLINK.has(wa) && !NO_BLINK.has(wb)) want = "half"; // the swap hides here
    // blinks win, except on drawn-shut or symbol eyes (a dead face never blinks)
    const kind = NO_BLINK.has(want) ? want : o.lid >= 1 ? "closed" : o.lid === 0.5 ? "half" : want;
    const side = i ? 1 : -1;
    if (kind === "x") {                                                                  // dead: a cross per eye
      for (const s of [-1, 1]) p.stroke(jitter([[x - 24, ey - 24 * s], [x + 24, ey + 24 * s]], boil, 1.5), w("eye") * 1.4);
    } else if (kind === "closed") {
      p.stroke(jitter(ellPts(x, ey - 6, 26, 10, 20, 160, 0, 12), boil, 1.5), w("eye"));  // closed: a lid curve
    } else if (kind === "arc") {
      p.stroke(jitter(ellPts(x, ey + 10, 26, 18, 200, 340, 0, 12), boil, 1.5), w("eye")); // happy: upward arc
    } else if (kind === "squeeze") {                                                     // > <, pointing in
      p.stroke(jitter([[x + side * 20, ey - 18], [x - side * 16, ey], [x + side * 20, ey + 18]], boil, 1.5), w("eye"));
    } else if (kind === "shades") {                                                      // sunglasses: dark lenses, a glint, arms
      p.poly(ellPts(x, ey, 38, 27, 0, 360, 0, 24), INK, 0);
      p.stroke([[x - 18, ey - 14], [x - 4, ey - 18]], w("eye") * 0.7, "#ffffff");
      p.stroke([[x + side * 38, ey - 6], [x + side * 76, ey - 14]], w("eye") * 0.9);
      if (!i) p.stroke([[x + 36, ey - 6], [ex[1] - 36, ey - 6]], w("eye") * 0.9);          // the bridge, drawn once
    } else if (kind === "star") {                                                        // starstruck: a gold sparkle each
      p.poly(star(x, ey, 44, 14), "#ffd54a", w("eyeRim"));
    } else if (kind === "heart") {
      p.poly(heart(x, ey + 2, 34), "#e0245e", w("eyeRim"));
    } else if (kind === "spiral") {
      p.stroke(Array.from({ length: 40 }, (_, k) => {
        const a = (k / 39) * 3 * TAU * side, r = 4 + 24 * (k / 39);
        return [x + r * Math.cos(a), ey + r * Math.sin(a)];
      }), w("eye") * 0.8);
    } else if (kind === "dot") {
      p.dot(x, ey, w("pupil") * 0.8);
    } else if (kind === "squint") {                                                      // narrow slit, pupil between
      p.dot(x + 6 * look, ey, w("pupil") * 0.7);
      p.stroke(jitter([[x - 28, ey - 8], [x + 28, ey - 10]], boil, 1.5), w("eye"));
      p.stroke(jitter([[x - 24, ey + 10], [x + 24, ey + 8]], boil, 1.5), w("eye") * 0.8);
    } else if (kind === "heavy") {
      p.poly(ellPts(x, ey, 29, 27, -8, 188, 0, 16), "#ffffff", w("eyeRim"));        // lower half of the eye
      p.dot(x + 6 * look, ey + 12, w("pupil") * 0.85);                                  // pupil under the lid
      p.stroke(jitter([[x - 32, ey - 2], [x, ey + 1], [x + 32, ey + 4]], boil, 1.5), w("eye") * 1.6); // heavy lid
    } else if (kind === "half" || kind === "side") {
      const dx = kind === "side" ? 16 * (look || 1) : 4 * look;                         // side-eye: hard to one side
      p.poly(ellPts(x + dx, ey, 15, 13, 0, 180, 0, 12), INK, 0);                 // pupil under the lid
      p.stroke(jitter([[x - 28, ey], [x + 28, ey]], boil, 1.5), w("eye"));             // lid line
    } else {
      const [r, ps, dx, dy] = round && kind !== "half" ? ROUND[wa].map((v, j) => v + (ROUND[wb][j] - v) * fk) : ROUND[kind] || ROUND.round, dir = look || 1;
      p.poly(ellPts(x, ey, r, r, 0, 360, 0, 28), "#ffffff", w("eyeRim"));
      if (ps) p.dot(x + 8 * look + dx * dir + 10 * (o.gaze || 0), ey + 2 + dy, w("pupil") * ps); // gaze: a glance
      if (kind === "shiny") p.dot(x + 8 * look + dx * dir - 7, ey - 8, 7, "#ffffff");   // wet eyes: a catch-light
    }
  });
  // bold curved brows (none on a blank face)
  const browsOf = (e) => { const B = BROWS[e] || BROWS.neutral; return Array.isArray(B[0]) ? B : [B, B]; };
  const byOf = (e) => ey - (bigOf(e) ? 64 : LOW_BROWS.has(e) ? 44 : 54);
  const [ba, bb] = [browsOf(from), browsOf(to)], sides = fk < 1 ? ba.map((s, j) => s.map((v, q) => v + (bb[j][q] - v) * fk)) : bb;
  const by = fk < 1 ? byOf(from) + (byOf(to) - byOf(from)) * fk : byOf(to);
  if (expr !== "blank") for (const [x, side, [outer, inner, arch]] of [[ex[0], -1, sides[0]], [ex[1], 1, sides[1]]]) {
    if (half && side < 0) continue;
    const o0 = [x + side * 34, by + outer], i0 = [x - side * 30, by + inner];
    const c = [(o0[0] + i0[0]) / 2, Math.min(o0[1], i0[1]) - arch * 2];
    p.stroke(jitter(quad(o0, c, i0), boil, 1.2), w("brow"));
  }
  // extras: tear drops, blush lines, a scrunched nose
  if (expr === "crying") for (const x of exs) p.poly([[x, ey + 36], ...ellPts(x, ey + 58, 10, 10, -20, 200, 0, 12)], "#5aa9e6", 3);
  if (BLUSH.has(expr)) for (const x of exs) for (const d of [-14, 0, 14]) p.stroke([[x + d - 6, ey + 48], [x + d + 6, ey + 36]], 5, "#e0607e");
  const drop = (x, y, s = 1) => p.poly([[x, y], ...ellPts(x, y + 22 * s, 10 * s, 10 * s, -20, 200, 0, 12)], BLUE, 3);
  if (expr === "nervous" || expr === "gritted") drop(fx + 74, hy - 116);                       // a sweat drop on the temple
  if (expr === "terrified") { drop(fx + 74, hy - 116); drop(fx - 80, hy - 104, 0.8); }
  if (expr === "heartbroken") drop(ex[1] + 4, ey + 36);
  if (expr === "sobbing") for (const x of exs) p.stroke([[x, ey + 34], [x + (x < fx ? -6 : 6), ey + 96]], 9, BLUE);
  if (expr === "furious" || expr === "grumpy") {                                                // a manga anger vein
    const vx = fx - 72, vy = hy - 116;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const c = (Math.atan2(-sy, -sx) * 180) / Math.PI;
      p.stroke(ellPts(vx + sx * 13, vy + sy * 13, 13, 13, c - 50, c + 50, 0, 6), 6, VEIN);
    }
  }
  if (expr === "disgusted") for (const d of [-10, 10]) p.stroke(jitter([[fx + d - 8, ey + 32], [fx + d, ey + 24], [fx + d + 8, ey + 32]], boil, 1), w("mouth") * 0.6);
  if (expr === "blank") return;
  // small mouth line; talking opens it
  const mx = fx + (half ? 62 : 4 * look), my = hy + 74;
  if ((o.mouth || 0) > 0.05) {
    p.poly(ellPts(mx, my, 20, 4 + 18 * o.mouth, 0, 360, 0, 20), INK, 0);
    return;
  }
  const soft = ellPts(mx, my - 10, 22, 12, 25, 155, 0, 12);
  const M = {
    neutral: [[mx - 22, my], [mx + 22, my]],
    happy: ellPts(mx, my - 14, 28, 18, 25, 155, 0, 12),
    cheer: ellPts(mx, my - 18, 32, 22, 20, 160, 0, 12),
    sad: ellPts(mx, my + 14, 26, 12, 205, 335, 0, 12),
    angry: [[mx - 20, my + 5], [mx, my - 1], [mx + 20, my + 5]],
    sleepy: [[mx - 12, my], [mx + 12, my]],
    cheeky: quad([mx - 22, my + 2], [mx + 2, my + 14], [mx + 28, my - 12]), // lopsided grin
    dead: [[mx - 24, my + 2], [mx - 12, my - 4], [mx, my + 2], [mx + 12, my - 4], [mx + 24, my + 2]], // slack wavy line
    worried: [[mx - 22, my + 5], [mx, my - 4], [mx + 22, my + 5]],
    smug: quad([mx - 20, my + 2], [mx + 4, my + 6], [mx + 24, my - 10]),                // closed-lip smirk
    proud: soft, love: soft, wink: soft,
    annoyed: [[mx - 20, my + 2], [mx + 20, my - 2]], suspicious: [[mx - 16, my], [mx + 16, my]],
    determined: [[mx - 24, my + 1], [mx + 24, my + 1]],                                 // firm, set mouth
    deadpan: [[mx - 26, my], [mx + 26, my]], bored: [[mx - 18, my + 2], [mx + 18, my + 2]],
    knocked_out: [[mx - 22, my], [mx + 22, my]],
    disgusted: wave(mx, my, 24, 4), crying: wave(mx, my + 4, 22, 5), sick: wave(mx, my, 22, 4),
    embarrassed: wave(mx, my, 14, 3, 1.5), confused: wave(mx, my, 22, 6, 1.5),
    scared: [[mx - 24, my + 4], [mx - 12, my - 6], [mx, my + 4], [mx + 12, my - 6], [mx + 24, my + 4]], // jagged
    jealous: ellPts(mx, my + 10, 14, 8, 205, 335, 0, 10), guilty: ellPts(mx, my + 10, 16, 7, 205, 335, 0, 10),
    facepalm_ready: ellPts(mx, my + 12, 22, 10, 205, 335, 0, 12),                       // tired frown
    thinking: [[mx + 6, my + 2], [mx + 26, my - 4]],                                     // pushed to one side
    drunk: ellPts(mx + 4, my - 16, 34, 22, 20, 160, 10, 12),                             // tilted goofy grin
    smirk: quad([mx - 20, my + 2], [mx + 4, my + 4], [mx + 26, my - 14]),
    sly: quad([mx - 24, my + 4], [mx, my + 10], [mx + 28, my - 12]),
    content: ellPts(mx, my - 10, 20, 10, 25, 155, 0, 12), smitten: ellPts(mx, my - 8, 16, 9, 25, 155, 0, 12),
    shy: ellPts(mx - 4, my - 4, 12, 7, 25, 155, 0, 10),
    unimpressed: [[mx - 18, my + 4], [mx + 16, my - 2]],
    grumpy: ellPts(mx, my + 18, 30, 15, 205, 335, 0, 12), defeated: ellPts(mx, my + 20, 22, 9, 205, 335, 0, 12),
    pout: ellPts(mx + 6, my + 10, 11, 6, 205, 335, 0, 10),
    pleading: wave(mx, my + 4, 14, 4, 2), heartbroken: wave(mx, my + 6, 20, 6, 1.5), nervous: wave(mx, my, 20, 5, 2.5),
  };
  const thin = w("mouth") * 0.4;
  const grin = (hw, top, bot, cols, rows) => {                                           // white grin, tooth grid
    p.poly(ellPts(mx, top, hw, bot - top, 0, 180, 0, 16), "#ffffff", w("mouth") * 0.8);
    for (let c = 1; c < cols; c++) { const x = mx - hw + (2 * hw * c) / cols; p.stroke([[x, top], [x, top + (bot - top) * 0.7]], thin); }
    if (rows > 1) p.stroke([[mx - hw * 0.8, top + (bot - top) * 0.4], [mx + hw * 0.8, top + (bot - top) * 0.4]], thin);
  };
  if (expr === "exhausted") p.poly(ellPts(mx, my + 2, 11, 9, 0, 360, 0, 16), INK, 0); // small open mouth
  else if (expr === "surprised") p.poly(ellPts(mx, my, 12, 15, 0, 360, 0, 20), null, w("mouth") * 0.9);
  else if (expr === "relieved") p.poly(ellPts(mx, my, 7, 7, 0, 360, 0, 12), null, w("mouth") * 0.8);  // small exhale
  else if (expr === "shocked") p.poly(ellPts(mx, my + 6, 18, 28, 0, 360, 0, 20), INK, 0);             // huge open mouth
  else if (expr === "startled") p.poly(ellPts(mx, my + 2, 9, 12, 0, 360, 0, 16), INK, 0);          // a small round gasp
  else if (expr === "terrified") p.poly(ellPts(mx, my + 6, 22, 26, 0, 360, 0, 20), INK, 0);          // trembling wide mouth
  else if (expr === "sobbing") p.poly(ellPts(mx, my + 14, 28, 20, 180, 360, 0, 16), INK, 0);        // open, turned down
  else if (expr === "grin" || expr === "cool" || expr === "cheeky_grin") grin(expr === "cool" ? 32 : 34, my - 18, my + 8, 4, 1); // toothy grin
  else if (expr === "excited" || expr === "laughing" || expr === "giggle" || expr === "starstruck" || expr === "cheer") { // wide open grin
    const r = { laughing: 44, excited: 38, starstruck: 34, giggle: 28, cheer: 32 }[expr];
    p.poly(ellPts(mx, my - 14, r, r * 0.9, 0, 180, 0, 16), INK, 0);
    p.poly(ellPts(mx, my - 14 + r * 0.85, r * 0.45, r * 0.3, 180, 360, 0, 10), "#e05a6a", 0);        // tongue
  } else if (expr === "furious" || expr === "gritted") {                                           // gritted teeth
    p.poly([[mx - 26, my - 10], [mx + 26, my - 10], [mx + 26, my + 10], [mx - 26, my + 10]], "#ffffff", w("mouth") * 0.8);
    p.stroke([[mx - 24, my], [mx + 24, my]], thin);
    for (const d of [-13, 0, 13]) p.stroke([[mx + d, my - 10], [mx + d, my + 10]], thin);
  } else if (expr === "evil") grin(38, my - 18, my + 10, 6, 1);                                     // wide grin
  else if (expr === "crazy") grin(34, my - 16, my + 16, 5, 2);                                      // big teeth
  else {
    p.stroke(jitter(M[expr] || M.neutral, boil, 1.2), w("mouth"));
    if (expr === "knocked_out") p.poly(ellPts(mx + 8, my + 2, 10, 14, 0, 180, 0, 10), "#e05a6a", w("mouth") * 0.6); // tongue out
  }
}
