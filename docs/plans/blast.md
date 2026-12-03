# Blast: a bigger explosion, visible damage, and shorter captions

Learned from kelano86/style-short (MIT; ideas only, no code copied): its mill explosion hits hard because of
anticipation -> hit -> decay -> reaction -> lasting damage. We already have the pieces (`@fx explode`, `@item state broken`,
trauma shake, grade exposure). This plan adds what is missing and ties it together in one directive.

Everything stays pure and stateless: each effect is a function of (seed, kind, t), so any frame renders alone.

## What exists (checked in the code)

- `engine/page/fx3d.js`: `emit()` makes soft points; `blast()` = fireball + smoke column. No debris, no shockwave, no ring.
- `engine/page/motion.js:189` `trauma()` decays **linearly**; `style.js:86` shake = max * trauma^2 * noise.
- `engine/page/main.js:257` GLOW: a fixed flare for `explode` (a light bump already exists, `flare = 1 - t/0.9`).
- `@item <tag>: state broken` swaps drawn layers (`items.js`); no soot/rubble.
- Hit-stop: 4 frames only. No slow-mo.
- Captions: `CAP_MAX_WORDS = 5` is a constant in `pipeline/scribble/stages/finish.py:47`, used at lines 110-117 and 492-497,
  and pinned in `pipeline/tests/test_finish.py:130`.

## Phases (each shippable on its own)

### Phase 0: caption word limit as a setting (small, do first)
- Replace the constant with a setting (default stays 5; series override). Try 3 on one series and compare retention.
- Keep: never split a name (a 4-word chunk is allowed then), 15-char line break, shrink past 19. Check long words at 3.
- Touch: `finish.py`, settings schema + web settings page (show tag/slug, never ids), `test_finish.py`.
- Verify: the unit test at 3 and 5; one render of a short sample part.

### Phase 1: debris + shockwave in `explode` (biggest visual gap)
- In `fx3d.js` add to `blast()`: debris pieces (dark, additive off) with random velocity 6-14 m/s, gravity, a landing time
  from `y0 + vy*t + g*t^2/2 = ground`, then a skid with `exp(-6t)`. About 30% fly toward the camera. Pieces drawn as
  small dark quads (points are fine at first; a few use a plank/brick shape later).
- A ground dust ring and a thin expanding shockwave ring (fast then braking: `1 - exp(-5.5*age)`).
- Keep particle counts inside the current budget (`n: 120` today) and check the render cost on a chunk before raising.
- Touch: `fx3d.js`, `main.js` (draw the ring), tests next to the `parse_stage_fx` tests.

### Phase 2: damage that stays
- Soot/scorch overlay on an item when it enters `broken`/`burning`: a gradient band under the broken edge plus soot streaks.
  Seeded canvas texture, colour only, no outline (outline pass first, as style-short does).
- Optional `rubble` layer for `broken`: jagged tilted tops and charred beams, drawn as library data on the item.
- Character soot: a `soot` face/body field a `@fx blast on <cast>` sets, so the cast stays dirty after the blast.
- Touch: `items.js`, `stickman.js`, item/library schema + `docs/story-writter/script.md`.

### Phase 3: timing feel (anticipation, flash, light, slow-mo)
- Anticipation: dust/glow leaking from the target for ~1 s before the boom, stress lines on nearby cast, camera settles
  on the cast ~0.2 s before.
- Impact flash: one frame of flash + exposure lift decaying `e^(-16*dt)`; exposure `1 * (1 + 0.4*e^(-5*dt))`.
  Never a full white fade. Reuse the grade pass in `main.js` (~l.100-140).
- Light: warm tint spike on the scene `130*e^(-7t) + 70*e^(-0.5t)*flicker`; fake it with the grade/rim colour (no real lights).
- Shake: switch `trauma()` decay from linear to exponential (`amp*e^(-k*dt)`); check existing shakes still look right
  (this changes every shake, so compare a few stills before and after).
- Slow-mo burst: 0.3-0.6 s of time scale ~0.35 right after the boom, with an ease back. Needs a frame-time remap that every
  stateless effect already respects (they take `t`), so remap `t` once in `main.js`; check audio sync (sfx and voice stay
  at real time, so slow-mo applies to the picture only for short beats).
- Touch: `main.js`, `motion.js`, `style.js`.

### Phase 4: `@fx blast` bundle + reaction shot
- One directive: `@fx blast [on <item|cast>] [at x z]` expands to anticipation, explode, debris, shockwave, flash, light,
  slow-mo, soot, and a reaction cut/snap zoom (fov ~53 -> 33 over 0.3 s) onto the nearest cast with shock face + lean + shake.
- Parts are individually switchable (`@fx blast no-slowmo`) so a story can tone it down.
- Touch: `schemas/story.py` (StageFx), `stages/prep.py` (FX_STAGE, parse_stage_fx), `stages/shots.py` (~l.1498), docs
  for the story AI (`docs/story-writter/script.md`), regenerate schemas/openapi/API types.
- Strict Check + AI guides must list the new directive.

## Later (already planned elsewhere)
Camera paths and `@cam handheld` (reference-parity 1c/1e), per-word visemes, real lights.

## Rules for the work
- No edits to `api`/`pipeline` while a job is running (check the job table first; dev reload kills jobs).
- Test with targeted vitest/pytest only, never the full suites.
- Verify visuals by stills/chunk renders; web UI changes are tested by the user in the browser.
- Test on a copy of the library, never delete real data.
- Do not copy style-short code; the ideas are the only thing reused (credit it in the commit message if wanted).

## Order and size
Phase 0 (small) -> 1 (medium) -> 3 (medium; do the exponential shake last, it affects every shot) -> 2 (medium) -> 4 (small, glue).
