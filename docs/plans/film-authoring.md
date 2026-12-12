# Film authoring: cutting the AI dependency

Goal: a bespoke film (film engine, `film/`) should not need an AI coding assistant for every part. Today each film is a hand-written `shots.js` (the scenes and camera moves) plus `audio.py` (sound cues); the pipeline only runs and approves them. The AI work per film is: shot design, the sound cue list, the render-and-look fix loop, and new visual ideas. Only the last one has to stay code.

## Phases

| # | step | status |
|---|---|---|
| 1 | **Kit catalog**: every reusable thing in `film/lib` described as data (`film/catalog/kits.json`), checked against the real code (`node film/tools/catalog.mjs check`), published as `docs/film-kits.md` | **done** (32 entries built and driven in a real page; 16 more listed as `to-extract`; 1 helper) |
| 2 | **Format spec**: a film as `shots.json` ([film-format.md](../film-format.md)) | **spec done** (covers all 22 shots of What if part 2, sampled against part 1) |
| 3 | **Extract**: move the 8 stages, 5 props and 3 primitives that part 2 writes inline into `film/lib` as kits (catalog status `to-extract` -> `lib`) | **done**: `lib/stages.js` (night, studio, kitchen, dayMeadow, farmDusk, space, orbitWorld, cookingClouds), `lib/prims.js` (box, plane, disc), `kits.js` (house, spectrumBar, skyBands, runway, signalBars). Part 2's `shots.js` now uses them: 79 stills across the film are pixel-identical to before. 48 catalog entries build and drive in a real page |
| 4 | **Composer + validator**: `film/lib/compose.js` builds `{shots, DURATION, warp}` from `shots.json`; `film/tools/audio_spec.py` builds the mix; `film/lib/spec.js` + `film/tools/spec.mjs check` reject bad files before any render (the rules in film-format.md section 8). Proof: part 2 re-expressed | **done**: `film/what-if/part-02-spec/`. Mix identical to the hand-written one; 74 of 79 stills within 5/255 of the original (details: film-format.md section 12). `spec.mjs selftest`: 20 of 20 bad edits caught |
| 5 | **Pipeline**: when `shots.json` exists the `shots` stage writes the `shots.js` stub and runs the checker; the audio stage runs the generated mix | **done** (`pipeline/scribble/stages/film.py`): a part with `film/<series>/<part>/shots.json` is a data film; both `shots.json` and a hand-written `shots.js` is refused; render hash covers `shots.json` and the catalog, audio hash `shots.json` and `audio_spec.py`; `test_film_data.py`. Not yet run end to end on a real library part |
| 6 | **Film tab in the app**: a shot list, forms for stage / props / cast / camera / look / sounds built from the catalog, the checker's answer per shot, "Draw a still" | **built, not yet tried in a browser**: `api/film_routes.py` (GET/PUT `/film`, POST `/film/still`), `web/src/components/FilmEditor.vue`, `lib/filmSpec.ts` (8 vitest tests), tab shown for the film engine. Animated values, drive/pose/post and the camera points are typed as JSON/numbers, not drawn; `repeat` groups are shown but edited in the file |
| 7 | **AI draft**: script + catalog in, `shots.json` out, validated, then you review stills | **built, not yet tried with a real AI**: "Draft with AI" on the Film tab uses the app's copy/paste bridge (works with any AI, no key, no outside call from the app): `GET /film/prompt` (script with sentence lengths, cast, kit catalog, the format rules, two example shots), the reply is read and judged by `POST /film/check` (nothing saved), a bad draft comes with a ready fix request, a good one fills the editor unsaved. A direct Gemini call (like captions) is not built |

Steps 3-4 touch `film/lib`, so they make existing film parts' frames count as stale (the render hash covers `film/lib`). Parts 1 and 2 are already published, so this is accepted; do not Run next on them.

## What stays AI / developer work
- **New kits**, when a story needs a visual nobody has built. Once, then a catalog entry. The health measure: the share of a film's shots made only from existing kits (part 2: 0 of 22 needed the escape hatch, but 21 of 22 needed something extracted first).
- **Taste.** You approve stills and finals. Kit options (palette, density, framing) are the answer to "it looks templated".

## How to read the result of phase 1
`docs/film-kits.md` is the menu. A `lib` entry can be used today from a hand-written `shots.js`; a `to-extract` entry cannot yet. After `film/lib` changes, run `node film/tools/catalog.mjs check` (it fails on a kit that moved, a driver that was renamed, or a new `kits.js` export nobody catalogued) and `... doc` to regenerate the page.
