/* The live rig: the story engine's parametric stickman (engine/page/stickman.js) drawn per frame from a cast member's pose,
   instead of swapping a handful of approved still frames. Arms, legs, knees, lean, head tilt, 60 expressions, an open mouth,
   blinks and the cast's wardrobe and held props all come from the same code that draws the cast sheet. */
let SK = null, RIG = {};
export const CW = 1024, FEET_Y = 1000;
/** loads rig.json (written by tools/keycast.py) and the engine modules; RIG is empty when there is none (frames are used) */
export async function loadRig(base = '/cast') {
  try {
    const r = await fetch(base + '/rig.json'); if (!r.ok) return;
    const j = await r.json();
    const [sk, lib] = await Promise.all([import('/engine/stickman.js'), import('/engine/library.js')]);
    lib.setLibrary(j.library); SK = sk;
    for (const c of j.cast) if (!c.body || c.body === 'human' || c.body === 'stickman') RIG[c.id] = { ...c, seed: `${j.slug}:${c.id}` };
  } catch (e) { console.warn('rig: ' + e.message); }
}
export const hasRig = kind => !!(SK && RIG[kind]);
export const figurePx = kind => SK.FIGURE_PX;
const deg = r => r * 180 / Math.PI, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** the expression name for a pose (mouth / eyes / brow words of the film format) */
function expressionOf(p, base) {
  const m = p.mouth, br = p.brow || 0, e = p.eyes;
  if (m === 'scream') return br < 0 ? 'furious' : 'terrified';
  if (m === 'o') return e === 'wide' ? 'startled' : 'surprised';
  if (m === 'sad') return br > .5 ? 'worried' : 'sad';
  if (m === 'grin') return br < 0 ? 'cheeky_grin' : 'grin';
  if (m === 'smile') return br < -.2 || e === 'half' ? 'smirk' : 'happy';
  if (e === 'wide') return br < 0 ? 'shocked' : 'startled';
  if (e === 'half') return br > .3 ? 'bored' : 'unimpressed';
  if (br < -.6) return 'angry';
  if (br < -.2) return 'determined';
  if (br > .6) return 'worried';
  if (br > .2) return 'sad';
  return base || 'neutral';
}
/** drawStickman options for cast member `kind` in pose p (p.t = seconds in the shot) */
export function rigOpts(kind, p) {
  const c = RIG[kind], t = p.t || 0, walking = p.walk != null;
  const talk = p.talk ? (p.talk === true ? 1 : p.talk) : 0;
  const mouth = p.mouth === 'open' ? clamp(.35 + .45 * Math.abs(Math.sin(t * 22) * Math.sin(t * 9 + 1)) + .2 * Math.sin(t * 13), .08, 1) : p.mouth === 'scream' ? .9 : p.mouth === 'o' ? .4 : 0;
  const o = { seed: c.seed, color: c.top?.color, top: c.top, headwear: c.headwear, legwear: c.legwear, props: c.props || [], eyes: c.eyes, headless: !!c.headless,
    hair: c.hair, facial_hair: c.facial_hair, footwear: c.footwear, back: c.back, accessory: c.accessory, face: c.face, boil: 0, px: 1, t,
    expression: expressionOf(p, c.default_expression), mouth, breath: Math.sin(t * 2.1), bob: p.bob ? clamp(p.bob / 6, -1, 1) : 0,
    squash: p.squash && p.squash !== 1 ? p.squash : undefined, tilt: (p.tilt || 0) * Math.PI / 180 * .5, facing: p.facing || 'camera' };
  // blink: a half-shut, shut, half-shut triple every ~3.2 s, each character on its own beat
  const b = (t + (c.id.length * .37)) % 3.2; o.lid = b < .05 ? .5 : b < .1 ? 1 : b < .15 ? .5 : 0;
  if (p.flip) o.facing = o.facing === 'left' ? 'right' : o.facing === 'right' ? 'left' : o.facing;
  if (walking) { o.action = 'walk'; o.phase = p.walk / (2 * Math.PI); o.facing = p.facing === 'left' ? 'left' : 'right'; return o; }
  // any other pose is a custom pose: angles in degrees, + toward +x; arms [angle from straight down, forearm bend]
  const R = p.armR || 0, Lf = p.armL || 0, sway = talk ? Math.sin(t * 5.3) * 10 + Math.sin(t * 8.1 + 1) * 5 : Math.sin(t * 1.3) * 2;
  const gest = talk ? Math.max(0, Math.sin(t * 4.1)) : 0;
  const aR = 16 + R * 57 + sway + gest * 28, aL = -(16 + Lf * 57) + (talk ? -Math.sin(t * 4.7 + 2) * 8 : 0);
  const hop = clamp(p.hop || 0, 0, 1) + (p.hopLift || 0), knee = hop * 90;
  o.action = 'idle';
  o.custom = { legs: [-6, 6], knees: [knee, knee], lean: (p.lean || 0) * 20 + (p.tilt || 0) * .6, arms: [[aL, Lf > 1.2 ? 25 : 0], [aR, R > 1.2 ? 25 : R > .5 ? 14 : 0]] };
  o.nod = talk ? .5 + .5 * Math.sin(t * 9) : 0;
  return o;
}
export function drawRig(canvas, kind, p) { SK.drawStickman(canvas, rigOpts(kind, p)); }
