# Reference parity plan: camera, depth, crowds, transitions, items, impacts

Source: frame analysis of the reference Short (2,005 frames, 30 fps, 608x1080; yt-dlp + ffmpeg + OpenCV optical flow,
kept in the session scratchpad `ref/`). The reference is a lit 3D world with 2D ink stickmen standing in it and a camera
that moves on nearly every shot. Our engine is already three.js with card figures, so this is mostly **tuning and
extending**, not a rewrite.

## What the code does today (why stills look 2D)

| Fact | Where |
|---|---|
| Planner picks speed 0.15-0.35 for every move; a move covers `speed x style.js camera.move` (push 0.35, pull 0.5, truck 0.9, crane 1.0, orbit 140 deg capped 45) => ~9 % dolly, ~35 deg orbit at most | `pipeline/scribble/stages/shots.py` SPEED; `engine/page/style.js` camera.move; `main.js` shotCamera |
| Camera frames the speaker (`follow`), or the whole cast for wide. Only far-flying items steal attention | `main.js` shotCamera, `motion.js` attentionAt |
| Free camera `@cam at .. look ..` exists but is one static framing + the same small move | `shotCamera` |
| Only 4 `@cam` in part 1; the planner fills the rest, always on a cast member | `story.md`, `shots.py` |
| Outdoor set = painted sky/ground layers + a few items; "lighting" is a colour ramp, not lights | `world.js`, `style.js` light |
| Extras: one canvas card per extra, redrawn per frame (hundreds are not possible) | `main.js` extras (~l.1198) |
| Only transition is the yellow ink wipe between *sets* | `main.js` WIPE (~l.44, 670) |
| Particles: dust `Points` + a 2D weather overlay; no fire/smoke/spark/explosion system | `main.js` dust, `weather.js` |
| Already good: DoF pass, fog bands, rain layers, foreground silhouettes, camera shake/fov punch, item states + animation layers, `@herd`, `@crowd`, blink/breath/boil | `main.js`, `items.js`, `motion.js` |

## Phase 0: measure (do first, everything else is judged by it)

1. `tools/camera_metrics.py`: the optical-flow script used on the reference (per-frame tx, ty, zoom, roll, magnitude;
   2 s window labels; cut count). Run on any `video.mp4` or frames dir. Output a small JSON + table.
2. Stills tool: for every shot with a move, save **start, mid and end** frames (`sNN-a/b/c.png`) and put the move name
   on the sheet. Without this a still can never show a camera.
3. Baseline: run it on the Emu War part 1 render and on the reference; the gap is the target.
   **Targets:** >= 80 % of shots with a visible move (flow magnitude > 0.8 px), at least 3 distinct move families per
   10 s, at least 2 non-speaker targets per 10 s, one big move (zoom/pull > 1.5 or sweep > 25 deg) every ~8 s.

## Phase 1: camera (point 1, biggest win)

**1a. Move strength.** Add `@cam ... [slow|fast|epic]` and an `amount` field (move scale). `epic` = 3x dolly/truck/crane,
orbit cap 45 -> 90 deg. Raise the planner's default `SPEED` range to (0.25, 0.6) and let `style.js` `camera.move`
scale per set kind (outdoor wants bigger). Keep `cameraProgress` easing (hold on reaction close-ups stays).
Files: `style.js`, `main.js` shotCamera, `stage.js` moved(), `shots.py`, `schemas/story.py`, `validate.py`.

**1b. Targets (object of attention).** Generalise `attentionAt` from "far-flying item" to any target:
`@cam look <cast|item-tag|herd|creature|crowd|prop>`, plus `@cam over <cast> at <target>` for over-shoulder on someone
looking at something. Planner rule: if a line names an item, herd or other cast member, that shot targets it (macro
close-up on the item, low angle up at the herd, cut to the listener on a reaction). Resolve target world position per
frame (items and walking actors move). Files: `motion.js`, `main.js`, `shots.py` (+ story parsing), storycheck.

**1c. Camera paths.** `@cam path a -> b -> c [ease]` with 2-4 waypoints (pos/look/fov), Catmull-Rom spline.
Gives the aerial pull-back following rockets, the fly down the arrow bundle, crane-then-push. Free `@cam at` stays the
1-waypoint case. Files: `shotCamera`, `schemas/story.py` (`camera.path`), `validate.py` (no clipping through set
geometry: reuse stage-clearance).

**1d. Lens.** `fov` animation inside a shot (already `fovPunch`; add ramp), dolly-zoom (`@cam vertigo`), macro (`@cam
macro <target>`: near 0.05, fov 28, DoF focus on target), wide-fisheye for crowd faces (fov 85 + slight barrel in the
final pass). DoF `focus` follows the target.

**1e. Rhythm in the planner.** Per part: no two consecutive shots with the same move family; every 3rd shot is a
non-speaker target; a big (`epic`) beat on each `@mood` turn; handheld drift option (`@cam handheld`, backlog item).
Update `docs/story-writter/stage.md` + `script.md` + `STORY_GUIDE.md`: raise the "3-4 `@cam` per part" rule to
"a `@cam` or target on roughly every other line" once the planner can honour it; add the new keywords to
`docs/missing-fragments/capabilities.json` and the AI guides (stage guide, Check strictness).

## Phase 2: depth, light, atmosphere (point 2)

1. **Audit** `world.js` outdoor builders (wheat-farm, etc.): list flat layers vs real geometry.
2. **Layered ground**: relief (gentle hills), instanced grass/wheat tufts with wind sway (shader, no per-blade CPU),
   scatter rocks/trees/fence posts at several depths so parallax and orbits read.
3. **Real lighting**: one directional "sun" + hemisphere light for set meshes, soft cast shadows on the ground for
   cards (extend the existing blob shadow with direction/length from the sun), warm key / cool fill from `@mood`.
   Lit set + unlit ink cards keeps the look (cards stay `MeshBasic`, set uses `MeshLambert`).
4. **Time of day** via `@mood` presets: dawn, day, dusk, night (+ lantern/point glows), rain-at-night; mapped from
   `style.js` light, with matching sky gradients and fog colours.
5. **Post**: bloom on emissive (fire/lanterns), vignette, mild grade, light shafts (sprites) at low sun.
6. Cutaway/cityscape sets: keep as is.
Files: `world.js`, `weather.js`, `style.js`, `main.js` (one extra post pass next to the DoF one). Budget check: stays
real-time on the Intel UHD 620 used for stills (see manifest renderer); each feature behind a style flag.

## Phase 3: particles + object states (point 5, effects)

1. New `engine/page/fx3d.js`: GPU-friendly emitter (instanced quads, additive/alpha) for fire, smoke, sparks, dust
   bursts, explosion (fireball + mushroom cloud sprite stack + ring), rocket trails; deterministic by frame (seeded).
2. Item schema: `emitters: [{ kind, anchor, rate, when_state }]` so a rocket has a trail while `flying`, a fuse burns
   while `lit`. `items.js` already switches layers per state; add the emitter hook next to it.
3. Directives: `@fx fire|smoke|sparks|explode [at <item|cast|x y z>] [dur]` (next line only, max per part like
   lightning), and `@item tag: state burning` already works.
4. Built from AI-generated items: a "World Item with emitters" prompt in the generator (data-driven, no engine edit per
   story: fits the engine-independence goal).

## Phase 4: crowds at scale (point 3)

1. Replace per-extra canvas cards with **atlas + `InstancedMesh`**: render N looks x M poses into one atlas once per
   part, instance by (look, pose, phase, position). Mood timing stays seeded per instance.
2. LOD: > ~25 units away = 2-pose billboard; near = full card. Cap 400+ instances/frame.
3. `@crowd <group> <N> [idle|cheer|charge|march]` and `@herd` share the path; ranks/formations (line, wedge, wave)
   with front rows near camera so the low-angle "wall of faces" shot works.
4. Check frame time on the laptop before raising limits (`MAX_RUNNERS`, crowd caps in `shots.py`/validator).

## Phase 5: transitions (point 4)

1. Generalise the existing from/to blend in `main.js` (~l.670, used by the wipe for set changes) to any shot pair:
   `@transition dissolve|glitch|flash|smear|whip [frames]` (on the first line of the next shot, like `@cam`).
2. Implement as a final-pass shader over two rendered targets: cross-dissolve; glitch (block displacement + RGB split,
   the 770-786 look); flash (white-in); whip (directional blur); smear/dissolve for time jumps.
3. Auto rule in the planner: set change keeps the ink wipe or dissolve by `@mood` change (night/dawn = dissolve).
4. Pair with existing sfx ids `camera_flash`, `glitch`.
Files: `main.js` render loop, `shots.py` (new `transition` on shot), `schemas/story.py`, `finish.py` if the mix needs it.

## Phase 6: impacts and micro-animation (point 6 + the rest)

1. `@fx hit [cast]`: freeze 3-5 frames of animation time (camera and cast hold, particles continue), impact ring
   sprite (the pink arc at 779-781), `fovPunch` and shake. Pure function of frame like everything else.
2. Knock-off: `@do <cast>: hat-off` detaches a worn wardrobe layer as a flying prop with spin (needs the wardrobe layer
   to be addressable as a prop; see `wardrobe.js`).
3. **Lip-sync check**: reference changes mouth shape every 1-2 frames at 30 fps (~3-4 frames hold per viseme). Compare
   with our mouth timing (`stickman.js` mouth value, phrases.json word timings); raise to per-word visemes if ours is
   open/close only.
4. Verify breath, blink (`lid`), idle weight shift and eyebrow changes per `@face` exist at the same rates; tune
   `style.js` life values, no new feature expected.
5. Captions: word-by-word burn-in already there (`@fx drop|pop`); match outline weight if different.

## Wardrobe, characters (no engine work)

Distinct role outfits (robe, plumed helmet, scale armour, yellow vest, beard, bandana) are **library data**: author
via the Wardrobe/Creature AI generators; check `wardrobe_builtin` coverage. Only the hat-off flight (6.2) needs code.

## Order, size, risk

| Phase | Size | Depends on | Risk |
|---|---|---|---|
| 0 metrics + stills a/b/c | S | none | low |
| 1 camera (a, b first) | M-L | 0 | medium: planner rules must not break the validator's gliding/clearance checks |
| 5 transitions | M | 0 | low (blend path exists) |
| 3 particles + states | M-L | 0 | medium: frame time |
| 6 impacts/lip-sync | M | 3 for ring particles | low |
| 2 depth + light | L | 0 | highest: touches every set; keep behind style flags, golden stills before/after |
| 4 crowds | L | 2 for lighting parity | medium: atlas memory + determinism |

Suggested sequence: 0 -> 1a/1b -> 5 -> 1c/1d -> 3 -> 6 -> 2 -> 4 -> 1e + all docs/guide/capabilities updates.

## Per-phase checklist (repo rules)

- Update: `schemas/story.py` + `docs/schemas/story.schema.json`, `validate.py`, `storycheck.py`, `capabilities.json`,
  STORY_GUIDE / stage.md / script.md, Help.vue directive list, AI prompts (`stagePrompt.ts`), CHANGELOG.
- Tests: targeted pytest/vitest only for the touched modules (no full suites: laptop). Browser check is the owner's.
- Do not edit api/pipeline while a job is running (dev reload kills it).
- Re-render Emu War part 1 stills after each phase; compare against `camera_metrics` targets, not by eye alone.
- Determinism: every new effect is a pure function of (seed, shot, frame).
