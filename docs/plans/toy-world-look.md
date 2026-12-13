# Toy-world look (reference: video.mp4, "Road to Noodle")

Goal: make films that look like `video.mp4` (stickman cast in a vibrant, toy-like 3D world, ~1 cut/second, whip-pan cuts, motion blur). Frames and analysis: `reference/video-frames/` (`sheet_*.png` 1 fps, `first10s/` 6 fps).

Rules for every step: no render of an approved part in the same step as an engine change; a film/lib change stales old frame hashes (accepted, parts 1+2 are published). Verify each step with `node film/tools/catalog.mjs check` and 1-2 stills, never a full render until step 8. No edits to film/ or api while a job is running.

## What the reference does (the target)
- Cast = flat 2D stickman billboards, black outline, in a real 3D world with blue shadows.
- Palette: only ~6 saturated hues (sky blue, grass green, wheat yellow, bluish asphalt, safety orange, royal blue), shadows saturated blue, clouds pure white, no vignette, no grain.
- Camera always moving; cuts are whip-pans (directional blur) or a ghost crossfade with a giant face.
- Road is drawn on by a roller (dust, starburst), camera cranes up to reveal an S-curve ribbon road.
- Captions: one bold white word, black outline, ~70% down.

## Steps

### 1. Vibrant look preset (DONE 2026-12-13: LOOKS.toy, `look` key, toyMeadow stage)
- Add a `look: "toy"` preset: sat ~1.35, tint slightly cool in shadows, vig 0, grain 0, ca ~0, bloom 0.2, sunlight warm + hemisphere sky fill with blue-tinted shadow colour.
- Where: `film/lib/core.js` (`createStage` grade defaults), `film/lib/worlds.js` (world light rigs), allow `post` keys already in `spec.js` POST list.
- Done when: a still of the existing `dayMeadow` matches the reference saturation side by side with `first10s/f_040.png`.

### 2. Motion blur pass (DONE 2026-12-13: `blurField` + `mblur` pass in core.js, `post.blur`, stage.html computes the previous-camera at t-1/60; whip streak = blur 5-10)
- New directional-blur `ShaderPass` in `core.js`, after bloom: uniforms `blurDir` (vec2) and `blurAmt`. Render N=8-12 taps along the direction (cheap, iGPU friendly).
- Drive it automatically from camera velocity (difference of camera position/yaw between frame t and t-1 in `renderFrame(t)`), plus a manual `post.blur` key so a shot can force it.
- Add `blur` (and `blurDir`) to POST in `spec.js` and to `docs/film-writer/shots.md` rules block.
- Done when: a fast dolly still shows blur, a static shot shows none.

### 3. Transitions: whip-pan + ghost crossfade (DONE 2026-12-13: shot `cut` {whip|ghost}, stage.html draw/ghostTex, grade gTex/gA/gZ, validator in spec.js)
- First read how `compose.js` joins shots (cut/fade/flash today) and where shot A ends / B starts.
- Whip: last ~0.15 s of A ramps `blur` to max along the pan direction, first ~0.15 s of B ramps down from max (same direction). Spec: `"cut": {"type":"whip","dir":"right"}` on a shot.
- Ghost: render A and B into two targets for ~0.4 s and mix; overlay layer = a cast face frame scaled huge at 35% alpha. Spec: `"cut": {"type":"ghost","face":"mayor"}`.
- Done when: a 3-shot test shows both cuts with correct timing and no hash/anchor drift (audio sync unchanged).

### 4. Depth of field (optional polish, do after 2-3)
- `BokehPass` is heavy on the iGPU; instead fake it with a 2-tap blur on a depth-mask from the camera focus distance. Only if stills look too sharp. Skip if the toy look already reads.

### 5. Kits (each gets a catalog entry + `catalog.mjs check` drive test)
**First batch DONE 2026-12-13** in `film/lib/toy.js`: ribbonRoad (draw 0..1, pointAt), roadRoller (roll, stripe), dust, starburst (pop), skyline, trafficCones, paintBuckets. **Second batch DONE 2026-12-13** (same file): townRow, highway, statue, truck, carOpen (front = +x, `userData.seat`, `roll`), tabletopMap (`line`), puffyClouds. Step 5 complete.
| Kit | Needed for | Notes |
|---|---|---|
| `ribbonRoad` | S-curve road, lane dashes, edge lines, optional `draw` 0..1 reveal | curve from control points (CatmullRom), extruded strip + dash decal; `draw` drives a clip along the curve |
| `roadRoller` | asphalt roller | blue drum, yellow body; `roll` position drive; used giant in shot 1 |
| `dust` | dust cloud behind roller | puffs of tan sprites, `emit` rate drive |
| `starburst` | comic impact pop | yellow/white 2D star billboard, `pop` drive |
| `skyline` | blue glass city on horizon | instanced boxes, blue/white windows, red antennae |
| `townRow` | red/pink houses + clock tower + domes | instanced, one shared palette |
| `trafficCones`, `paintBuckets` | road props | scatter helpers |
| `highway` | guard rail, tulip border, street lamps | repeat along `ribbonRoad` curve |
| `statue` | golden mayor statue | lathe/sphere + arm; `shatter` reuses `debrisBurst` |
| `truck`, `carOpen` | vehicles with a cast member seated | `car` kit exists: extend, do not duplicate |
| `tabletopMap` | patchwork-field map on a desk | patchwork ground tiles + tiny buildings; reuse `farmland` |
| `puffyClouds` | big white cumulus | clustered spheres, already near `dayMeadow` sky: add as option |
Order: ribbonRoad, roadRoller, dust, starburst, skyline (first 10 s), then townRow, highway, statue, vehicles, tabletopMap.

### 6. Cast squash-and-stretch + poses
- Add `squash` drive on cast billboards (scale y/x around feet), check against `compose.js` cast keying.
- List needed approved cast frames for this story (builder: hands on hips, kicking; mayor: arms out angry, driving, shocked) and add missing ones via the normal cast flow. Nothing new in engine.

### 7. Rebuild the first 10 s as a data film (the test)
**DONE 2026-12-13.** Spec kept as `docs/plans/toy-first-10s.shots.json` (4 shots: giant roller sweep, crane-up road reveal, low two-shot, whip out to the town; needs a throwaway `film/<series>/<part>` with film.json, `_work/anchors.json` {words:[],sentences:[[0,10]],total:10}, `_work/timemap.json` identity, cast frames). Side-by-side stills: `reference/video-frames/ours-first10s/` vs `first10s/`. 60 stills at 360 px = 161 ms/frame, so blur + cuts are not a speed problem.
Friction found (items 1 and 2 FIXED 2026-12-13: `at: {along, k, face}` in compose.js/spec.js, cast-outside-frame warning in spec.js; the rest to accept or fix):
1. A moving prop cannot follow a ribbonRoad: `at` needs three separate Values, so the roller's path was hand-typed from the control points and cuts corners. Fix: `"at": {"along": "road", "k": Value}` using `userData.pointAt` (compose.js).
2. No warning when a cast member is outside the 9:16 frame (they sat at the edges at x = +-1.4 with the camera 6.6 away). Fix: a spec.js check, half-width = dist * tan(fov/2) * 0.5625.
3. Fixed in kits: skyline towers were needle-thin (now wider), roadRoller drum ends were white (new `hub` option).
4. The cast is stand-ins (`you`, `friend` from What-if): the engineer + mayor need their own approved cast frames for a real film.
5. Blur: dolly + `post.blur` 4 + whip is a smear (banding). Keep `blur` 1-1.5 with a whip cut.
6. Not tested: voice/anchors (identity timemap used), captions, audio, vehicles with a seated cast member, squash pose, statue break.
- Throwaway series/part (`film/test-toy/part-01/shots.json`), voice = narration of the first 10 s. Shots roughly matching sheets 1-4 of `first10s/` (roller sweep, crane-up reveal, characters, whip-pan out).
- Run `node film/tools/spec.mjs check`, then `film.mjs sheet` (contact sheet), compare to `reference/video-frames/first10s/` frame by frame, note friction in authoring (what needed hand JSON).
- Delete only the exact test dirs afterwards.

### 8. Finish + docs (DONE 2026-12-13: film-format.md, film-writer/kits.md + shots.md, film-kits.md regenerated, web Film tab has `cut` and `look` fields + blur hint, memory note; the full 55 s was NOT rendered, wait for the user's approval of a real film)
- Update `docs/film-kits.md` (generated: `catalog.mjs doc`), `docs/film-writer/` guides (`kits.md`, `shots.md`, FILM_GUIDE) with the toy look, blur, transitions.
- Render the full 55 s only when the user approves the 10 s still sheet.
- Save a memory note: toy-world look preset + transition names.

## Risks
- iGPU speed: motion blur taps and two-target ghost may slow renders (30 min per film at 1080x1920 today). Measure per-frame time after steps 2-3.
- Draw-on road reveal needs deterministic `renderFrame(t)`: drive everything from t, no accumulated state.
- Hash staleness: every lib change stales approved frames; fine for published parts 1+2, check Moon Court / What-if part 3 before step 1 lands.
