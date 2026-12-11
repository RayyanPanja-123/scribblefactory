// The art style's tunable numbers, all in one place (docs/style.md). Pure data: page code and Node tests import it.
// Change a value here and re-render; nothing else needs touching. Colours are CSS strings.
// the one ink colour: every outline, pupil and mouth, the sets' hulls, the wipe's edge
export const INK = "#1c1a1a";

export const STYLE = {
  // rain and storm: two layers. back sits behind the cast (thin, faint, light, slow, drawn at half resolution so it
  // softens); front is drawn over everything but sparse, and skips any drop that would cross a face.
  // count: drops per intensity [light, medium, heavy]; storm multiplies both layers by storm.density.
  rain: {
    back: { count: [90, 160, 250], width: 2, alpha: 0.48, color: "#56606e", speed: 1.15, len: 0.8, scale: 0.5 },
    front: { count: [6, 10, 16], width: 4.5, alpha: 0.85, color: "#f4f7fb", edge: INK, edgeAlpha: 0.35,
      speed: [1.7, 2.6], len: [0.8, 1.9] },
    storm: { density: 1.35, slant: 0.5, len: 80, speed: 2.4 }, // speed: frame heights per second
    slant: 0.22, len: 44, lenPerLevel: 14, speed: 1.7,
    faceMargin: 0.25, // head box grown by this share per side: front drops never cross it
  },
  // set outlines: width in screen px of the final 1080x1920 frame at any distance (characters' body lines are ~4-6 px
  // in a wide), lump = +- share the width swells and thins along an edge (re-seeded every boil step, like the cast),
  // segment = world units per outline subdivision (shorter: wobblier long edges, more vertices)
  ink: { width: 6, lump: 0.6, segment: 0.35 },
  // set two-tone ramp: colour multipliers for tops (normal up), sides facing keyDir (cosine >= keyMin), the rest and undersides
  shade: { top: 1.12, side: 0.95, under: 0.76, keyDir: [0.6, 0.35, 1], keyMin: 0.35,
    // soft: how wide the lit / shade edge blends on a curved surface (cosine); ao: how much walls and props darken at the
    // floor (0 none) over `aoH` world units; rim: sky-coloured edge light; shine: glossy highlight strength (materials
    // the set marks shiny); lamp: how far a fire / lamp light reaches per unit of its size
    soft: 0.22, ao: 0.28, aoH: 0.7, rim: 0.22, shine: 0.45, lamp: 3.2 },
  // atmospheric perspective: set surfaces and outlines blend toward the set's background colour with depth behind the
  // stage (-z world units): none at near, max share at far. sky: the sky band's gradient (overhead colour = sky x top;
  // mid / low: where it reaches the sky colour and the horizon colour, 0 = top .. 1 = bottom of the band)
  depth: { near: 4, far: 45, max: 0.55, sky: { top: 0.8, mid: 0.62, low: 0.93 } },
  // water (outdoor custom sets whose floor colour is blue): detection, wave ticks on the floor texture (px of a 256 px
  // tile), foam bands around pieces standing in it (world units), and what main.js draws under the cast
  water: {
    hue: [170, 250], minSat: 0.2, light: [0.25, 0.92],
    wave: { count: 9, len: 11, width: 2, color: "#2b4a5e", alpha: 0.28 },
    foam: { width: 0.45, color: "#f6fbff", alpha: 0.9 },
    // rings on the ground expand from `from` to `to` world units across over `period` s, fading out
    ripple: { period: 1.6, rings: 2, from: 0.3, to: 1.25, alpha: 0.6, color: "#f6fbff" },
    wetRipple: 0.6, // ripples on wet ground (outdoors in rain or storm): this share of the alpha
    reflection: { alpha: 0.2 }, // the cast mirrored in the water under their feet
  },
  // lighting accent (a colour ramp, not lights). outdoor: on for outdoor sets (false: neutral greys everywhere).
  // Set tops take the warm key colour, sides sideWarm of it, faces away / undersides the cool colour. rim: a warm
  // edge inside each cast card's outline on the key side (screen right), `width` screen px wide, starting `inset`
  // card px in from the silhouette (past the ink outline). shadow: contact shadows' colour (never pure black).
  light: {
    outdoor: true, key: "#ffe8c6", sideWarm: 0.35, cool: "#b4c3e8",
    form: { color: "#27304d", alpha: 0.22, width: 16, inset: 15 }, // the shaded side of a card (null: flat)
    rim: null, // off by default: the flat look (the "painted" preset turns it on)
    shadow: "#27304d",
  },
  // camera. wide: outdoor wide shots (lower, closer: the cast fills the middle third; camY / lookY world units,
  // maxFill = never closer than a figure this share of the frame height, margin = extra x room around the cast).
  // move: world units (truck, crane), distance share (push, pull) or degrees around the subject (orbit, capped at orbitMax) a move covers at speed 1. ease: moves ease in and
  // out. reactionHold: seconds a reaction close-up holds still before its move. tilt: max seeded horizon tilt in
  // degrees per shot (0 = level; capped at 2; a twist shot's roll_deg wins).
  camera: {
    wide: { margin: 0.6, maxFill: 0.33, camY: 1.35, lookY: 0.85 },
    move: { push: 0.35, pull: 0.5, truck: 0.9, crane: 1.0, ascend: 60, orbit: 140, orbitMax: 15 }, // ascend: bird's-eye climb in world units (15 up, 10 back at the usual speed 0.25; epic x3)
    // cutaway sets (set JSON `cutaway`): a pull_out or crane_down shot there glides from its framing to the whole slice
    // (motion.js sliceFraming) over the shot. margin: world units of room left and right of the underground rooms.
    cutaway: { margin: 1.2 },
    ease: true, reactionHold: 0.4, tilt: 0,
    // ascend / descend (the Hawk Eye / Hawk Dive view): the climb takes `share` of its shot, at most `max` s, then rests at the top (after an
    // ascend, before a descend). cloud: a world climb or dive passes through a cloud bank, thickest at `at` of the climb's height over
    // `width`, `puffs` painted cloud sprites sweeping the frame, `alpha` how opaque at the thickest. null = off.
    climb: { share: 0.85, max: 2.5 }, cloud: { at: 0.45, width: 0.3, puffs: 9, alpha: 0.97 },
    // depth of field (main.js dofPass): the set is rendered to a target with a depth buffer and blurred by distance from
    // the subject's plane before the cast is drawn sharp on top. px: max blur radius at a 1920 px tall frame per angle
    // (missing or 0 = sharp, so wides stay sharp); aperture: how fast blur grows off the focus plane (|1 - focus/dist|
    // times it, clamped 0..1); taps: samples per pixel (golden-angle disk, no randomness). null = off.
    // speed blur (main.js speedBlur): a frame whose camera moves fast (@cam fast, a path, a twist, a map hop; not a @flow glide) is
    // smeared along the motion (pan / tilt / truck, and the world scrolling past in a fast travel shot) and outward from the centre (push / pull / zoom). shutter: share of the frame
    // interval the shutter is open; minPx: below this many px at 1920 tall nothing is done (no extra draw); maxPx / maxZoom cap
    // the smear; samples: ghosts averaged. null = off.
    blur: { shutter: 0.5, minPx: 8, maxPx: 40, maxZoom: 0.06, samples: 13 }, // a travel shot's scroll no longer smears (the riders sit still on screen)
    dof: { px: { close: 10, over_shoulder: 8, medium: 5, low: 5, high: 5 }, aperture: 2, taps: 24 },
    // attention (motion.js attentionAt): a stage / mid item flying >= minFlight world units (x and z) becomes the
    // Object of Attention: the camera leaves the subject over the first `lead` of the shot, rides the item from
    // `dist` away (side-on to its path, so depth reads; `trail` rad toward behind it, `height` above it, never nearer
    // the backdrop than minZ), the item lands at 1 - `back`, impact shake, and the camera eases back to the framing.
    // chase: fov while riding; lookAhead: world units the look point leads the item along its path (capped at `aheadFrac`
    // of the frame's half-width at `dist`, so a 9:16 frame never pushes the item to its edge). hold (IMPACT_HOLD): from
    // the landing, over `settle` of the shot the camera eases to a wider pose (`dist` / `height` / `fov`, same side
    // as the chase) and holds it for `time` of the shot, then eases back to the framing (time < back).
    attention: { minFlight: 2, lead: 0.2, back: 0.15, dist: 3, height: 0.9, trail: 0.5, minZ: 1.2,
      chase: { fov: 60, lookAhead: 1.2, aheadFrac: 0.6 }, hold: { dist: 4.3, height: 1.4, fov: 40, settle: 0.03, time: 0.07 } },
    // over_shoulder (main.js shotCamera): the look point leads the subject along its facing by `ahead` world units, capped
    // at `frac` of the half-width at the camera's distance (a narrow 9:16 frame leads less).
    shoulder: { ahead: 0.6, frac: 0.4 },
    // per-frame camera life (main.js cameraLife; every value a pure function of the frame, so chunks agree).
    // legacyEase: moves use the old smootherstep instead of cubic in-out / quintic out (a fast push).
    // drift: hand-held float, pos world units / rot degrees at hz, times scale[angle] (close-ups drift less).
    // shake: trauma per trigger (strength, decaying linearly over decay s), summed and clamped to 1, then
    // offset = max * trauma^2 * noise(t * hz); pos world units, rot degrees. cam: an @cam shake (at its shot's start).
    // punch: a fast push (push_in at speed >= fastSpeed, or a twist) zooms the fov by keys [shot s, degrees over the
    // angle's fov] eased cubic in-out; never on the skip angles (edges would clip).
    // foreground: an ink silhouette near the camera on `chance` of sets (seeded per set), alpha, blur px, depth = share
    // of the camera-to-subject distance, edge = outer share of the frame width it lives in, captionTop = top of the
    // caption zone (finish.py CAP_BASELINE, two lines up) as a share of frame height, by frame height.
    life: {
      legacyEase: false,
      drift: { pos: 0.02, rot: 0.3, hz: 0.3, scale: { wide: 1, medium: 0.75, low: 0.75, high: 0.75, close: 0.5, over_shoulder: 0.5 } },
      shake: { pos: 0.05, rot: 1.2, hz: 9, decay: 0.6, strength: { twist: 1.0, collapse: 0.7, lightning: 0.6, fx: 0.8, cam: 0.9, impact: 0.55 } },
      // snap: a shot whose actor does one of `actions` zooms in `zoom` degrees of fov over `dur` s (easeOutBack: it
      // overshoots, then settles); never on the skip angles (edges would clip). 0 zoom turns it off.
      snap: { actions: ["react", "gasp", "shock-jump", "double-take"], zoom: 5, dur: 0.18, skip: ["wide", "over_shoulder"] },
      punch: { fastSpeed: 0.7, keys: [[0, 0], [0.12, 11], [0.32, -3], [0.8, 0]], skip: ["wide", "over_shoulder"] },
      foreground: { chance: 0.6, alpha: 0.5, blur: 5, depth: 0.7, edge: 0.2, captionTop: { 1920: 0.6, 1080: 0.72 } },
    },
  },
  // character life for standing actors (idle, talk). bob: hip lift share with each breath; shift: degrees of slow
  // weight shift (lean about the feet) over shiftPeriod s; headTilt: degrees the head tilts toward whoever is speaking
  // or being addressed; turn / gaze: two named characters facing the camera angle their cards this many degrees toward
  // each other and glance that way (pupil shift share)
  idle: { bob: 0.35, shift: 1.3, shiftPeriod: 4.5, headTilt: 6, turn: 22, gaze: 0.8 },
  // stickman life (main.js + stickman.js + actions.js), each a pure function of the frame: a "previous frame" value
  // is the pose recomputed a frame earlier (clamped to the shot's first frame). Any knob at 0 turns its effect off.
  // Cast sheets never get any of it (no previous frame, breath 0, lid 0).
  // lean: degrees of torso lean per world unit/s of travel (own move + a travel shot's scroll), clamped to max.
  // squash: hip height (bobs and breathing left out) per frame: stretch = gain x |speed| (signed: a crouch squashes
  // unless airborne), squash = accel x upward acceleration (a landing); under `min` px/frame (speed and accel) none;
  // max: largest change of height (width is 1/height); the head never leaves the card.
  // smear: hands and feet moving more than min card px per frame (relative to the body) leave a tapered ink smear;
  // run: gaits (short, faint), gesture: everything else; max = longest smear px; width = px at the hand.
  // breath: chest rise rate (hz) and extra shoulder lift px at full breath.
  // blink: gap s between blinks [min, max]; slot: frames per blink slot (named cast take turns, so they never blink
  // together); reactionQuiet: s a reaction close-up holds its eyes open.
  // faceEase: frames a face change inside a shot eases over.
  // spring (custom actions): a pose change of `min`..`full` degrees gets 0..1 of an anticipation dip (antic share of
  // the change, over anticFrames) and an overshoot (over share, settling over `settle` frames); less room before the
  // next key shrinks it.
  stickman: {
    yawFace: 0, // 0: a camera-facing character's face stays centred; 1: it slides with their angle (@at rot, turning toward a partner)
    faceShift: 26, // card px the face slides toward the way the head is turned (the "globe" preset turns it up)
    life: {
      lean: { perSpeed: 2.5, max: 8 },
      squash: { gain: 0.006, accel: 0.012, min: 4, max: 0.1 },
      smear: { min: 48, width: 14, run: { max: 60, alpha: 0.3 }, gesture: { max: 150, alpha: 0.55 } },
      breath: { hz: 0.25, shoulder: 1.5 },
      blink: { gap: [2, 5], slot: 6, reactionQuiet: 0.5 },
      faceEase: 4,
      spring: { min: 15, full: 60, antic: 0.12, anticFrames: 4, over: 0.15, settle: 8 },
      // pop: an actor that spawns, changes pose or flips direction at a shot's start squashes then stretches back
      // over `dur` s (height share `squash`, damped). nod: px the head dips with the speech envelope (talking), 0 = off.
      pop: { dur: 0.18, squash: 0.08 },
      nod: { px: 6, span: 3 },
    },
  },
  // ambient atmosphere (main.js): dust motes drifting in the stage volume (count, size = world units at 1 unit away,
  // alpha, rise = world units/s, sway = world units; skipped in rain and storm), and a soft edge vignette under every
  // grade (the grade's own vignette wins when it is stronger). Seeded, a pure function of the frame.
  // ground cover on outdoor floors (world.js tufts): blades of grass in the rows behind the cast, swaying in the wind, so
  // the ground has depth and orbits and pushes show parallax. count 0 = none. rows: world z range, spread: x half-width
  ground: { tufts: { count: 900, rows: [-16, -1.5], spread: 14, height: [0.16, 0.42], far: 0.05, sway: 0.07, hz: 1.7 } },
  ambient: { dust: { count: 70, size: 0.04, alpha: 0.38, color: "#fff4dc", rise: 0.04, sway: 0.18 }, vignette: 0.14, soft: 0.5 },
  // @mood (shot.mood): a look shifted over the grade. contrast / saturation / exposure multiply, warmth / lift add,
  // vignette takes the larger; haze is the share of `tint` mixed in, thickest at the frame edges (a fog that leaves
  // the middle clear). blend: seconds a shot eases from the previous shot's mood. A shot with no @mood is neutral.
  mood: {
    blend: 0.3,
    tense: { contrast: 1.12, saturation: 0.82, warmth: -0.08, exposure: 0.94, vignette: 0.34, haze: 0.06, tint: "#6b1d1d" },
    dark: { contrast: 1.1, saturation: 0.7, warmth: -0.12, exposure: 0.62, vignette: 0.45, haze: 0.14, tint: "#0e1830" },
    flashback: { contrast: 0.9, saturation: 0.22, warmth: 0.2, lift: 0.06, exposure: 1.04, vignette: 0.4, haze: 0.18, tint: "#eadcbc" },
    bright: { contrast: 1.04, saturation: 1.18, warmth: 0.08, lift: 0.04, exposure: 1.1, vignette: 0.08, haze: 0.05, tint: "#fff3d0" },
    // time of day. sun: the cast's contact shadows lie along the ground away from the low sun (dx: screen side, -1 left ..
    // 1 right, as a share of the shadow's width; len: how many times longer than at noon)
    dawn: { key: "#ffc79a", keyDir: [-0.8, 0.3, 0.6], contrast: 1.02, saturation: 1.1, warmth: 0.1, lift: 0.05, exposure: 1.0, vignette: 0.16, haze: 0.14, tint: "#ffb7a0", sun: { dx: -0.45, len: 2.2 } },
    dusk: { key: "#ff9a55", keyDir: [0.8, 0.22, 0.6], contrast: 1.08, saturation: 1.05, warmth: 0.18, exposure: 0.86, vignette: 0.28, haze: 0.16, tint: "#ff8a4c", sun: { dx: 0.45, len: 2.4 } },
    night: { key: "#8497e0", keyDir: [0.3, 0.8, 0.5], contrast: 1.08, saturation: 0.8, warmth: -0.12, exposure: 0.6, vignette: 0.4, haze: 0.2, tint: "#1b2a5c", sun: { dx: 0.15, len: 1.3 } },
  },
  // painted creatures (creatures.js, not humanoids): inside every filled shape at least minSize card px wide or tall,
  // a soft lit spot toward the key light (screen right; x / y its centre as a share of the shape's box from the middle /
  // top, r radius share of the larger side) and light.shadow pooling from `shade.from` (share down the box) to the
  // bottom; eye: catchlight radius share of the eye dot (0 = none). null = flat fills.
  // off by default: the flat ink-and-fill look reads better (the "painted" preset turns it on)
  creature: null,
  // the stickman's head and body blob get the same painted volume (stickman.js paintVolume); shade.side tilts the
  // shadow toward the side away from the key light, so the head reads as a ball. null = flat fills.
  figure: null,
  // colour grade over the finished frame (weather included, captions are added later by ffmpeg); null = off.
  // contrast / saturation: 1 = unchanged; warmth: + pushes highlights warm and shadows cool; lift: shadow floor
  // (0..0.1, keeps blacks soft like ink on paper); vignette: corner darkening share, from `soft` (0 centre .. 1 corner)
  grade: null,
  // film look over the grade (film.js), null = off (then nothing runs: renders are byte for byte as without it). bloom: bright areas
  // above `threshold` (0..1 of the brightest channel) glow, `strength` how much is screened back, `radius` the blur in px of a 1920
  // px tall frame; grain: noise amount (0..0.1), a new pattern every frame; chromatic: red / blue fringe growing toward the
  // frame edges (share of the distance from the centre, 0.002 = subtle). Any of them missing / 0 = off. @mood entries may also
  // set `fade` (0..1 toward black) and `flash` (0..1 toward white); see docs/style.md.
  film: null,
  // painted surfaces (every set texture): count soft light / dark blotches per tile break up flat colour (tone drift,
  // after the reference's paint.ts), each up to `alpha` strong (floors: times `floor`), radius r0..r1 share of the tile
  blotch: { count: 9, alpha: 0.14, r0: 0.2, r1: 0.45, floor: 0 },
  // indoor sets (built in and custom): a baseboard along the wall foot (`h` units tall, the wall colour's lightness times `tone`, with a lit lip),
  // the wall darkening toward ceiling and floor (`top` / `foot` alpha of the shadow colour), and a contact shadow on
  // the floor along the wall, `depth` units deep, `alpha` strong
  room: { baseboard: { h: 0.16, tone: 0.62 }, wall: { top: 0.13, foot: 0.14 }, floor: { depth: 1.1, alpha: 0.22 } },
  // painted clouds in outdoor skies (after the reference's cloudHD): count per sky, skipped when the sky colour's
  // lightness is under minLight (night); lit / mid / shade are the three painted tones; drift: world units per
  // second they slide right (fading out at one end of their row and back in at the other)
  // World Items. skyLock: sky-layer items rise by this share of what a camera looking up takes off their screen height
  // (main.js skyLift; 0 = off), so a low angle still shows them high in the sky
  items: { skyLock: 1 },
  clouds: { count: 5, minLight: 0.45, lit: "#fbf8f1", mid: "#e1e5f3", shade: "#c3cbe9", alpha: 0.92, drift: 0.6 },
};

// series.json style.preset -> overrides per STYLE section (a section is replaced key by key, not deep-merged)
export const PRESETS = {
  default: {},
  cinematic: { grade: { contrast: 1.08, saturation: 1.12, warmth: 0.05, lift: 0.03, vignette: 0.28, soft: 0.45 } },
  // glossy, rounded cast (the look before flat became the default): the lit spot and shade inside heads, bodies and
  // creature shapes, the eyes' catchlight, and the warm rim on the key side of outdoor cards
  painted: {
    light: { rim: { color: "#ffd28a", alpha: 0.75, width: 5, inset: 15 } },
    creature: { minSize: 30, lit: { color: "#fff4dc", alpha: 0.32, x: 0.18, y: 0.28, r: 0.55 }, shade: { from: 0.4, alpha: 0.3 }, eye: 0.35 },
    figure: { minSize: 30, lit: { color: "#fff4dc", alpha: 0.35, x: 0.2, y: 0.25, r: 0.6 }, shade: { from: 0.3, alpha: 0.26, side: 0.7 } },
  },
  // the bright world look of the viral road explainer: saturated sky blue, wheat yellow and grass green (the grade pushes
  // colour and contrast, a light warm cast, a thin vignette), big white clouds, softly blotched surfaces, a little haze
  // for depth; the cast stays flat thick ink. Keep one accent colour (red) in the set and props for the look to land.
  vivid: {
    grade: { contrast: 1.1, saturation: 1.32, warmth: 0.04, lift: 0.02, vignette: 0.1, soft: 0.5 },
    clouds: { count: 7, minLight: 0.45, lit: "#ffffff", mid: "#e8eefb", shade: "#c6d4f2", alpha: 1, drift: 0.8 },
    blotch: { count: 7, alpha: 0.1, r0: 0.25, r1: 0.5, floor: 0 },
  },
  // round, globe-like heads and a real three-quarter turn: the head is lit like a ball (bright spot toward the key light,
  // the far edge falling away into shadow), and the face slides further across it when a character stands at an angle
  // (@at ... rot, or turned toward the one they talk to). Everything else stays flat ink.
  globe: {
    figure: { minSize: 30, lit: { color: "#ffffff", alpha: 0.3, x: 0.2, y: 0.28, r: 0.55 }, shade: { from: 0.4, alpha: 0.1, side: 0.7 }, globe: 0.27 },
    stickman: { faceShift: 46, yawFace: 1 },
  },
  storybook: { grade: { contrast: 0.95, saturation: 0.9, warmth: 0.08, lift: 0.06, vignette: 0.18, soft: 0.55 } },
};

// the cinematic grade plus the film look (cinematic itself stays grade-only: its renders do not change)
PRESETS.filmic = { ...PRESETS.cinematic, film: { bloom: { threshold: 0.72, strength: 0.5, radius: 7 }, grain: 0.035, chromatic: 0.002 } };

const BASE = structuredClone(STYLE);
/** reset STYLE to the defaults, then apply preset `name` (an unknown name throws: a typo must not render plain) */
export function usePreset(name = "default") {
  const p = PRESETS[name];
  if (!p) throw new Error(`unknown style preset "${name}" (known: ${Object.keys(PRESETS).join(", ")})`);
  const obj = (x) => x !== null && typeof x === "object";
  for (const k of Object.keys(BASE)) {
    const v = structuredClone(k in p && obj(BASE[k]) ? { ...BASE[k], ...p[k] } : k in p ? p[k] : BASE[k]);
    // in place when both are objects: modules that keep `const W = STYLE.water` see the preset too
    // ponytail: in place per section only; a module aliasing a nested object (STYLE.rain.back) keeps the default
    if (obj(STYLE[k]) && obj(v)) { for (const x of Object.keys(STYLE[k])) delete STYLE[k][x]; Object.assign(STYLE[k], v); }
    else STYLE[k] = v;
  }
}
