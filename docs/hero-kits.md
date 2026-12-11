# Hero kits

Ready-made, parameterised hero modules (see [hero-shots.md](hero-shots.md)) in `engine/page/hero/kits/`. `@hero <name>` names a
file of the part (or series) `hero/` folder, so a kit is used through a one-line wrapper that fixes its params:

```js
// <part>/hero/air-wall.js        then in the script:  @hero air-wall
import { build as kit } from "/page/hero/kits/void-lattice.js";
export const build = (ctx) => kit(ctx, { region: "wall", pose: "pushing" });
```

A kit exports `name`, `PARAMS` (defaults) and `build(ctx, params)`, and obeys the hero contract (pure function of the shot
time, seeded `ctx.rng`, instanced meshes). Cast members are the engine's own stickman cards.

## void-lattice

A black void full of instanced atoms (one draw call per element). Elements are `"N:#3d7bff:78,O:#ff4a4a:21"` (symbol:colour:ratio).

| param | default | meaning |
|---|---|---|
| `variant` | `"lattice"` | `"statue-field"`: no atoms, a grey crowd under one warm light (kit file `statue-field.js` is the shortcut) |
| `elements` | N 78 / O 21 | colour legend + ratio (string, or `[{sym,color,ratio,r}]`) |
| `count` | 900 | molecules (a dumbbell is 2 atoms) |
| `region` | `"wall"` | `wall` (slab ahead of the hand) · `cloud` · `shell` (closes round the head) |
| `size` | per region | `[w,h,d]` for wall / cloud, `[inner, outer]` radius for shell |
| `shape` | `"dumbbell"` | or `"sphere"`; `atom` radius 0.07, `bond` half length 0.09 |
| `drift` | 0 | 0 = frozen (a hair of tremor), else slow thermal drift |
| `glow` | 0.8 | atom emissive + bloom lift |
| `labels` | `true` | `true` = "N2  79%" per element; `false`; or `[{text,color,at}]` |
| `bg`, `fog`, `key`, `ambient`, `floor` | dark blue void | colours and the cold point light (`key: null` = none, `floor: null` = pure void) |
| `cast`, `pose`, `height`, `at` | first cast member, `pushing`, 1.78, `[-0.4, 0]` | pose: `pushing` · `gasping` · `standing` · `none`; `expression` overrides the face |
| `rim` | `"#cfdcff"` | light halo round cast cards (their black ink vanishes in a void) |
| `ring`, `ringAt` | on | push ring at the hand (pushing only) |
| `crowd`, `crowdRadius`, `statue`, `light` | 90, `[2.2,16]`, `#8a90a0`, warm | statue-field only |
| `cam` | per region | `{ pos:[[x,y,z]..], look:[[..]..], fov:[a,b], ease, drift }` (hero `rig`) |
| `post` | bloom from `glow` | post keys or `(lt,u)=>keys`, merged over the defaults |

Examples: `kit(ctx, { region: "shell", height: 3.4, pose: "gasping", count: 300, atom: 0.1, labels: false, at: [0, 0] })` (the air closing in);
`kit(ctx, { elements: "H:#fff:2,C:#444:1", shape: "sphere", region: "cloud", pose: "none" })`;
statues: `import { build as kit } from "/page/hero/kits/statue-field.js"` then `kit(ctx, { crowd: 60 })`.

Composition: portrait is narrow; camera defaults frame the cast member at the left third with the wall on the right, and
come closer in landscape. Keep atom counts low on the iGPU (900 molecules draw in a blink; the cost is bloom + MSAA).

## wave

A giant wave over a city avenue (or open sea) with the cast member standing on the crest, and a camera that cranes from street
level up to it. Procedural surface: a profile curve (curl lerps a wall into an overhanging lip) swept along x with a noisy height,
vertex colours from deep water to foam, instanced spray. Everything scales with `height`.

| param | default | meaning |
|---|---|---|
| `height` | 23.5 | crest height; street, crowd, camera all scale with it |
| `curl` | 1 | 0 = steep wall, 1 = the lip overhangs the street |
| `foam` | 1 | 0..1.5, how much of the face is white water |
| `speed` | 0 | metres/second the wave advances (0 = frozen) |
| `colors` | teal | `{ deep, mid, foam }` |
| `sky` | dusk teal | `{ top, mid, bot, fog }` (gradient dome) |
| `sun` | `{ at, color, glow: 0.3, power: 2.2 }` | key light + a small glow sprite behind the crest (keep `glow` small: big additive sprites blow the frame out) |
| `beneath` | `"city-avenue"` | or `"open-sea"` |
| `cars`, `crowd` | 8, 14 | street extras (the crowd are scared cast cards) |
| `spray` | 500 | instanced foam spheres along the crest, looping |
| `cast`, `pose`, `expression` | first cast, `cheer`, `happy` | the character on the crest (`false` = nobody); poses `cheer` · `standing` · `arms-out` |
| `heroHeight`, `heroGrow` | 2.6, 0.6 | height on the crest, extra scale by the end of the shot |
| `cam` | crane | `{ pos, look, fov, ease, drift }` absolute, or the default street-to-crest crane |

The wave toe ends before the street starts (no z-fighting; the toe rides 6 cm above it), and the sun is a small glow, not a
big sprite. Example: `kit(ctx, { beneath: "open-sea", curl: 0, crowd: 0, cars: 0, foam: 0.6, colors: { deep: "#0b3a5a", mid: "#2a86a8" } })`.

## macro-catch

An extreme close-up: an object flies in (speed lines, shock rings, bokeh behind), a big hand opens and closes in a pinch that
frames it (index above, thumb below, the tips resting on its surface: the card is scaled so the pinch gap is the object's own
height), then holds it while it glows and a ring pulses out. Slow orbit and push-in; the camera distance is derived from how much
of the frame width the object should take.

| param | default | meaning |
|---|---|---|
| `object` | `"bullet"` | `bullet` · `coin` · `mug` · `prop:<library prop id>` (the prop's own drawing, cropped, as a card) |
| `size` | 1 | scale of object and hand |
| `grabAt` | 0.55 | shot fraction at which the fingers close |
| `from` | `[-1.2, 0.15]` | where it flies in from (object-size units) |
| `fx` | true | speed lines, shock rings, grab pulse |
| `bokeh` | true | coloured out-of-focus lights behind |
| `glow` | `#ff9a30` | colour it glows when caught (`null` = none) |
| `hand`, `sleeve` | off-white, the cast's top colour | hand fill, cuff colour |
| `fill` | 0.62 | fraction of the frame width the object takes at the end |
| `cam`, `post` | orbit + push-in | as in the other kits |

Example: `kit(ctx, { object: "prop:stopwatch", size: 1.4, glow: "#ffd070", fx: false })`.

## Camera moves (`engine/page/camera-moves.js`)

Pure `(u, camera, t)` functions, usable by any hero module and shaped so `@cam` can adopt them later (the engine's own
`pathAt` / `pathAtT` and `@cam` are untouched). What it adds over `hero/camera.js` `rig` and `motion.js` `pathAtT`: a
*centripetal* path (no overshoot between close keys), per-segment easing on it, fov and roll *keyed* along the path, handheld drift.

```js
import { move, named } from "/page/camera-moves.js";
const cam = move({ pos: [[0, 1, 8], { p: [2, 1.4, 5], ease: "out" }, [0, 1.5, 3]], look: [[0, 1, 0]], fov: [40, 30, 26], roll: [0, 0.05, 0], drift: 0.01 });
const orbit = named("orbit-slow", { target: [0, 1, 0], size: 1.7, degrees: 70 });   // returned from build() as `cam`
```

A key is `[x,y,z]` or `{ p, t, ease }` (`t` 0..1 of the shot, default even; `ease` shapes the segment the key leaves: `lin` `io` `in` `out`
`out-quint` `in-out-sine`). Presets take `target` (what is framed), `size` (the subject's height: distances scale with it) and:

| preset | what it does | options |
|---|---|---|
| `macro-push-in` | far to tight close-up, a hair of orbit, lens narrows | `dist` (end, in sizes), `az` |
| `crane-up-reveal` | from street level up and over to reveal the subject | `dist`, `low`, `high` |
| `orbit-slow` | slow arc at constant radius | `dist`, `degrees`, `az`, `height`, `roll` |
| `whip-pull-back` | fast pull from close to wide, lateral whip, settling roll | `dist` (start), `far` |
| `dolly-along` | straight track alongside | `from`, `to` (required), `look: "target" \| "ahead"` |

Every kit's `cam` param accepts a function or `{ preset: "orbit-slow", target, size, ... }` (anything else is the kit's own
`{ pos, look, fov }`): `kit(ctx, { cam: { preset: "orbit-slow", target: [-0.4, 1.2, 0], size: 1.78 } })`.
