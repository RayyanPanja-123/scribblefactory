# Film engine (bespoke films)

A second engine next to the story engine, for parts that need a different 3D scene per beat (planet views, atoms, storms) instead of stickman cards on set backdrops. It lives in `film/` (outside `api/` and `pipeline/`, so the dev server never reloads for it).

- `film/lib/` core (Three.js 0.187, camera rig, paper-doll characters in the cast's outfits), `fx.js` (bolts, sparks, fire, rain, labels), `worlds.js`, `planet.js`, `farm.js`, `atoms.js`, `props.js`.
- `film/<series>/<part>/film.json` (voice wav, `phrases.json` for caption text and timing), `shots.js` (`{shots, DURATION}`, each shot `{id, t0, t1, build(S)}`, pure function of time, seeded rng), `audio.py` (cue list on library SFX ids + synth music, ducked under the voice, -14 LUFS).
- `film/stage.html` serves a film through Playwright routing (no port); headless Chromium on the iGPU (`--use-angle=d3d11 --ignore-gpu-blocklist`), about 0.5 s/frame at 540x960, 1-2 s at 1080x1920.

## Workflow
0. Optional pace fix (`film.json` `retime`: stretch + pause): `python film/tools/retime.py <series>/<part>` slows the recorded voice and gives each sentence a fixed pause. The film stays authored on the recorded timeline; `_work/timemap.json` makes the stage warp new -> old time, and `audio.py` / `captions.py` read the retimed `_work/voice.wav` / `words.json`. Run it before steps 1-3. `sheet` also copies the contact sheet to the part's `stills-sheet.png` (`part_dir` in film.json), which is what the app shows.
1. `node film/tools/film.mjs shoot <series>/<part> 540 <t1,t2,..>` for stills, `sheet <film> 540 1` for a 1 fps contact sheet (`_work/sheet.png`). Look at it.
2. `python film/<series>/<part>/audio.py` -> `_work/mix.wav`; `python film/tools/captions.py <series>/<part>` -> `_work/captions.ass`.
3. `node film/tools/film.mjs render <film> 1080 <k> 3` as three background workers (k = 0..2, resumable), then
   `MSYS_NO_PATHCONV=1 ffmpeg -framerate 30 -i _work/frames-1080/%05d.png -i _work/mix.wav -vf "subtitles=captions.ass:fontsdir='C\:/Windows/Fonts'" -c:v libx264 -pix_fmt yuv420p -crf 16 -c:a aac -b:a 192k -shortest out.mp4`.
4. Copy `out.mp4` to the part's `final.mp4` and call `POST /api/series/<slug>/parts/<part>/export` (copies to the export directory).

Characters: `python film/tools/keycast.py <series>/<part>` keys the part's approved cast frames (`cast_dir` in film.json) into `_work/cast-keyed`; the engine then draws You/Friend from those frames (body frame from the arms, face lent from the expression frames) instead of the paper-doll. Run it before shooting.

Run `npm install` in `film/` once. Do not render while an app render job is using the GPU.

## In the app (engine choice)
A part has an `engine`: `stick` (the story engine, the default and omitted from part.json) or `film`. Set it in the part header (Stick | Film), `PUT /api/series/<slug>/parts/<part>/engine`, or `set-engine <slug> <part> film`. The job steps are the same for both (`run --stage X`, `render-stills`, `render`), so "Run next" and the stage chips work unchanged; `pipeline/scribble/cli_pipeline.py: stage_of` picks the stage by engine and `pipeline/scribble/stages/film.py` holds the film ones:

| stage | stick | film |
|---|---|---|
| prep, tts, import_check, timing | story.md, voice | same (the voice is shared; `voice-tight.wav` + `phrases.json` feed the film) |
| shots | plans story.json | retime the voice, key the approved cast art; needs `film/<series>/<part>/shots.js` |
| validate | checks story.json | one smoke frame, no page errors |
| render-stills | engine stills sheet | 1 fps contact sheet -> `stills-sheet.png` (needs cast approved) |
| render | engine frames | `film.mjs render` workers -> `film/<series>/<part>/_work/frames-1080` (needs stills approved) |
| audio | engine sfx + music | the part's `audio.py` -> `audio/mix.wav` |
| finish | captions + encode + QA | film captions + encode -> `final.mp4`, `qa.json` (same checks, minus the story-engine ones) |

What you still write by hand per film: `shots.js`, `audio.py`. `film.json`'s voice/words/part_dir/cast_dir are kept in sync by the stages. Frames are kept while the film is unchanged (a hash of shots.js, film/lib, stage.html, the tools and the voice is stored next to them); change any of those and the next render deletes them and starts over. The Python tools need numpy, scipy and Pillow: the stages use the interpreter running them if it has these, else `FILM_PYTHON`, else `python` on PATH (the project venv has no scipy). Approving the final deletes the part's `frames/` and `audio/` as for any part, but not `film/.../_work`.

## Authoring without code (in progress)
The **Film** tab of a film-engine part edits `shots.json` in the app (shot list, kit forms, the checker's mistakes per shot, a still of the selected shot once the Shots step has run).
A part with `film/<series>/<part>/shots.json` is a data film: the pipeline writes the `shots.js` stub, checks the file in the `shots` stage and mixes its `audio` list in the `audio` stage (no `shots.js`/`audio.py` to write).
The kits a film can be built from are catalogued in [film-kits.md](film-kits.md) (generated from `film/catalog/kits.json`; `node film/tools/catalog.mjs check` tests the catalog against the code). A film as data, `shots.json`, is specified in [film-format.md](film-format.md); the plan and phase status are in [plans/film-authoring.md](plans/film-authoring.md).
