# Film authoring: cutting the AI dependency

Goal: a bespoke film (film engine, `film/`) should not need an AI coding assistant for every part. Today each film is a hand-written `shots.js` (the scenes and camera moves) plus `audio.py` (sound cues); the pipeline only runs and approves them. The AI work per film is: shot design, the sound cue list, the render-and-look fix loop, and new visual ideas. Only the last one has to stay code.

## Phases

| # | step | status |
|---|---|---|
| 1 | **Kit catalog**: every reusable thing in `film/lib` described as data (`film/catalog/kits.json`), checked against the real code (`node film/tools/catalog.mjs check`), published as `docs/film-kits.md` | **done** (32 entries built and driven in a real page; 16 more listed as `to-extract`; 1 helper) |
| 2 | **Format spec**: a film as `shots.json` ([film-format.md](../film-format.md)) | **spec done** (covers all 22 shots of What if part 2, sampled against part 1) |
| 3 | **Extract**: move the 8 stages, 5 props and 3 primitives that part 2 writes inline into `film/lib` as kits (catalog status `to-extract` -> `lib`) | not started |
| 4 | **Composer + validator**: `film/lib/compose.js` builds `{shots, DURATION, warp}` from `shots.json`; `audio_from_spec.py` builds the mix; a checker rejects bad files before any render (the rules in film-format.md section 8). Proof: re-express part 2's 22 shots and compare stills with the hand-written film | not started |
| 5 | **Pipeline**: when `shots.json` exists the `shots` stage writes the `shots.js` stub and runs the checker; the audio stage runs the generated mix | not started |
| 6 | **Film tab in the app**: one row per sentence, pick a kit, edit its values, "render still" via the existing stills job | not started; needs 4 proven on two films first |
| 7 | **Gemini draft**: script + catalog in, `shots.json` out, validated, then you review stills | not started; optional |

Steps 3-4 touch `film/lib`, so they make every existing film part's frames stale (the render hash covers `film/lib`): reseed the stamp of any approved part first (see film-engine.md, "In the app").

## What stays AI / developer work
- **New kits**, when a story needs a visual nobody has built. Once, then a catalog entry. The health measure: the share of a film's shots made only from existing kits (part 2: 0 of 22 needed the escape hatch, but 21 of 22 needed something extracted first).
- **Taste.** You approve stills and finals. Kit options (palette, density, framing) are the answer to "it looks templated".

## How to read the result of phase 1
`docs/film-kits.md` is the menu. A `lib` entry can be used today from a hand-written `shots.js`; a `to-extract` entry cannot yet. After `film/lib` changes, run `node film/tools/catalog.mjs check` (it fails on a kit that moved, a driver that was renamed, or a new `kits.js` export nobody catalogued) and `... doc` to regenerate the page.
