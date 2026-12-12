# Film format (draft 1): a film as data

Status: **spec only, nothing implements it yet.** It exists so a film can be written, edited, checked and generated without writing Three.js: one `shots.json` per film instead of a hand-written `shots.js` + `audio.py`. Plan and phases: [plans/film-authoring.md](plans/film-authoring.md). The things a film is built from: [film-kits.md](film-kits.md) (generated from `film/catalog/kits.json`). The engine: [film-engine.md](film-engine.md).

It was designed against the 22 shots of What if part 2 (all read, see "Coverage") and sampled against part 1. It is honest about its cost: a film in this format is **not shorter** than the JS (about 20-30 lines of JSON per shot). What it buys is that a person who cannot write Three.js can edit it, a program can check it, and Gemini can draft it.

## 1. Files

```
film/<series>/<part>/
  film.json     paths and retime (kept in sync by the pipeline; unchanged)
  shots.json    THIS FORMAT: shots + audio
  shots.js      a 3-line stub that calls the composer on shots.json (written by the pipeline when shots.json exists)
  custom/*.js   optional: hand-written shots for the rare thing no kit does (section 9)
```
A part with `shots.json` needs no `audio.py` (the composer builds the mix from the `audio` section). A part may still have a hand-written `shots.js` + `audio.py` (parts 1 and 2 do); the pipeline does not care which it is.

## 2. Top level

```json
{ "format": 1, "cast": ["you", "friend"], "shots": [ ... ], "audio": [ ... ] }
```
Everything is authored on the **recorded voice's timeline** (the same as today); retime + `warp` still make it follow the slowed voice, so none of this changes.

## 3. Time: anchors, not seconds

A time is a number of seconds on the recorded timeline, or an **anchor** string resolved from `phrases.json`:

| anchor | means |
|---|---|
| `"s3"` | start of sentence 3 (1-based; a sentence ends at a word ending `.` `?` `!`, the same rule retime uses) |
| `"s3.end"` | end of sentence 3's last word |
| `"w12"`, `"w12.end"` | start / end of word 12 (1-based) |
| `"end"` | end of the voice |
| `"s3+0.2"`, `"w12-0.1"` | an anchor plus or minus seconds |
| `"+0.5"` | (inside a shot's `sfx` only) 0.5 s after the shot starts |

Why: re-recording the voice, or fixing a word, moves the anchors; a film written in seconds would break. A shot lasts from its `from` to its `until`; `until` defaults to the next shot's `from` (the last: `"end"`). Shots must be in order, must not overlap, and together must cover the voice.

## 4. Values (anything that can change over a shot)

Wherever the spec says *Value*, write a constant or one of these. `t` below is seconds since the shot started.

```
Value := constant                                  number | [numbers] | "text" | true/false
       | { "keys": [[t, v], ...], "ease": "io" }   hold the first value before the first key, the last after it
       | { "osc": { "base": n, "amp": n, "hz": n, "phase": n } }     base + amp * sin(2*pi*hz*T + phase)     (T = film time)
       | { "lin": { "base": n, "rate": n } }                          base + rate * T                        (spin, travelling phase)
       | { "env": "strike" | "flash", "t0": n, "d": n }               lightning envelopes (sharp rise, flicker, decay)
```
`ease` is `lin` (default), `io`, `out`, `in` or `step` (hold the previous key's value; the only one allowed for text, booleans and enums). Array values (positions, colours) interpolate per component.

**Text** (labels, counters, displays) is a Value of text, or:
```
{ "steps": [[t, "FREE WIFI", "#ffe14a"], [1.4, "CONNECTED", "#46e07a"]] }        the text (and optional colour) from time t
{ "count": { "a": 0.4, "b": 1.9, "from": 0, "to": 1000, "ease": "out", "fmt": "group", "suffix": " W" } }
{ "count": { "from": 43201, "rate": 3, "fmt": "hms" } }                           from + rate * t instead of a to-value
```
`fmt`: `int`, `group` (1,000,000), `mss` (4:59 from seconds), `hms` (12:00:01 from seconds).

Randomness is always **seeded** (the shot id and the `seed` field). The composer must never call `Math.random` or read the clock: a frame must be a pure function of time, or resumed renders disagree.

## 5. A shot

```json
{ "id": "wifi", "from": "s2", "until": "s3",
  "stage":  { "use": "night", "top": "#0c0e28" },
  "props":  [ ... ],
  "cast":   [ ... ],
  "camera": { ... },
  "post":   { ... },
  "sfx":    [ ... ] }
```

**stage**: `{ "use": <stage name>, ...options, "drive": { ... } }`. Stages are the catalog entries of kind `stage` (`night`, `studio`, `kitchen`, `dayMeadow`, `farmDusk`, `space`, `stormWorld`, `orbitWorld`, `boilingSea`, `cookingClouds`). `drive` binds Values to the stage's driver arguments (`boilingSea`: `heat`; `orbitWorld`: `off`; `stormWorld`: strikes are a list in the options, `[{ "t0": 0.85, "from": [..], "to": [..], "seed": 4, "w": 0.06 }]`).

**props**: each is
```json
{ "id": "ring", "kit": "waveRings", "args": { "col": "#6ad4ff", "maxR": 3.2 },
  "at": [2.7, 1.4, -1.4], "rot": [0, 0, 0], "scale": 1, "billboard": false, "visible": true,
  "parent": "mw.plate", "drive": { "on": { "keys": [[0, 0], [0.5, 1]] } } }
```
`kit` is a catalog name; `args` must be the catalog's `ctor` positional names and options (checked); `drive` keys must be the kit's `drive` argument names (checked), each a Value (`type: time` arguments are filled in by the composer). `at`, `rot`, `scale` and `visible` are Values too (a plane that flies, a label that appears). `parent` attaches to another prop or one of its attach points (`mw.plate` = the microwave's turntable). `billboard` faces the camera. `box`, `plane`, `disc` are built-in primitives.

A `tag` prop (a label) takes `drive: { "text": Text, "color": Value }`.

**repeat**: many of the same thing with seeded variation.
```json
{ "repeat": 9, "seed": 14, "id": "mast$i",
  "kit": "mast", "args": { "h": { "rand": [8, 13] } },
  "at": [{ "rand": [-30, 30] }, 0, { "rand": [-40, -14] }],
  "drive": { "pos": ... } }
```
Any constant may be `{ "rand": [lo, hi] }` (uniform, seeded) or `{ "pick": [a, b, c] }` (cycles by index); `$i` in an id is the index.

**cast**: `{ "id": "you", "who": "you", "at": [x, y, z], "h": 1.8, "breathe": true, "pose": { "mouth": "grin", "brow": -1, "armR": 1.3 } }`. `who` is a series cast id (approved art). `pose` keys (each a Value; enums need `step`): `mouth` (smile, grin, open, o, sad, scream), `eyes` (wide, half), `brow` (-1 .. 1), `armR`, `armL`, `lean`, `bob`, `sweat`, `blush`. Cast-art limits the format must respect (the validator warns): one raised arm needs `armR` between 0.9 and 1.8 (`give` frame; the hand sits near hip height), more than 1.8 on either arm shows both arms up (`cheer`), and there is no frame with one arm raised high.

**camera**: the existing rig, as is: `{ "pos": [[x,y,z], ...], "look": [[x,y,z], ...], "fov": [a, b], "ease": "io", "drift": 0.02, "roll": 0 }` (two or more points; Catmull-Rom through them). A narrow 9:16 frame sees half-width = distance * tan(fov/2) * 0.5625: the validator can warn when a prop sits outside it.

**post**: `{ "bloom", "sat", "tint": [r,g,b], "vig", "flash", "fade", "grain", "ca" }`, each a Value (the grading pass; defaults as in stage.html).

**sfx**: `{ "id": "click", "at": "+0.5", "gain": 0.6, "dur": 1.2, "fo": 0.3, "rate": 1 }`: a library sound (`library/sfx/sfx.json` id) as a cue, shorthand for an `audio` cue relative to the shot start.

## 6. Audio

`audio` is a list of operations that map one to one onto `film/tools/audio_lib.py` (`Mix`), so the composer needs no new sound code. Times are anchors or seconds (recorded timeline; the mixer maps them to the retimed voice).
```json
{ "op": "loop",  "id": "crickets_night", "from": "s1", "until": "s3", "gain": 0.25, "fi": 0.3, "fo": 0.6 }
{ "op": "cue",   "id": "thunder_strike", "at": "s1+0.9", "gain": 0.9, "dur": 1.8, "fo": 0.5 }
{ "op": "pad",   "notes": [38, 45, 50], "at": "s4", "dur": 3.2, "gain": 0.12 }
{ "op": "pluck", "note": 72, "at": "s2+0.4", "gain": 0.2 }
{ "op": "kick",  "at": "s9", "gain": 0.45 }
```
The library gain (`SFX_GAIN` 0.4) and ducking under the voice stay in `audio_lib.py`.

## 7. What the composer does with a shot

Builds the stage, then each prop through the catalog (positional args, then options), parents and places it, makes the cast, wraps the camera in `rig`, and returns exactly the object the engine already takes, `{ id, t0, t1, build(S) -> { scene, cam, update(lt, u, t), post } }`. `update` evaluates every Value at the current time and calls each kit's driver with the catalog's argument order. Nothing in `stage.html`, `core.js` or the pipeline changes.

## 8. What the checker rejects (before any render)

Unknown kit, stage or pose key; `args` or `drive` names the catalog does not have; a Value of the wrong type; `ease` other than `step` on text or an enum; an anchor that does not resolve; shots out of order, overlapping or not covering the voice; a `parent` that does not exist; a cast `who` that is not approved in the series; an sfx id not in the library; a kit whose catalog status is not `lib`. Warnings: a prop outside the 9:16 view for the whole shot, an arm pose the cast art cannot draw, a label near the caption band (about 42-60% of the height), a shot shorter than 0.5 s.

## 9. Escape hatch

`{ "id": "s22", "from": "s22", "custom": "custom/s22.js" }`: the module exports the same `build(S)` a hand-written shot has. Anything the kits cannot do stays possible, and a film is not forced back to a whole `shots.js`. The measure of the catalog is how rarely this is needed.

## 10. A shot in both forms

What if part 2, shot 2 ("You can steal your neighbour's wifi.") today is 10 lines of JS (shots.js `s02`). In the format:

```json
{ "id": "wifi", "from": "s2", "until": "s3",
  "stage": { "use": "night", "top": "#0c0e28", "mid": "#26306a", "bot": "#5a4a7a" },
  "props": [
    { "id": "h1", "kit": "house", "args": { "col": "#8a9ac0", "w": 2.4, "h": 2.0, "d": 2.4 }, "at": [-2.7, 0, -3] },
    { "id": "h2", "kit": "house", "args": { "col": "#c9704a", "w": 2.4, "h": 2.0, "d": 2.4 }, "at": [2.7, 0, -3] },
    { "id": "fence", "kit": "box", "args": { "size": [5.5, 0.5, 0.08], "color": "#8a6a4a" }, "at": [0, 0.3, -0.4] },
    { "id": "ring", "kit": "waveRings", "args": { "col": "#6ad4ff", "maxR": 3.2, "n": 4 }, "drive": { "pos": [2.7, 1.4, -1.4] } },
    { "id": "w1", "kit": "wifi", "args": { "col": "#6ad4ff", "s": 1.3 }, "at": [2.7, 3.7, -1], "billboard": true, "drive": { "level": 3, "glow": 0.9 } },
    { "id": "w2", "kit": "wifi", "args": { "col": "#6ad4ff", "s": 1.3 }, "at": [-0.2, 3.4, 0], "billboard": true,
      "drive": { "level": { "keys": [[0.5, 0], [0.8, 1], [1.1, 2], [1.4, 3]], "ease": "step" }, "glow": { "keys": [[0.5, 0], [1.1, 1]] } } },
    { "id": "name", "kit": "tag", "args": { "w": 3.6, "h": 0.6, "size": 80, "fill": "#ffe14a" }, "at": [0, 5, 0],
      "visible": { "keys": [[0, 0], [0.5, 1]], "ease": "step" },
      "drive": { "text": { "steps": [[0, "FREE WIFI", "#ffe14a"], [1.4, "CONNECTED", "#46e07a"]] } } }
  ],
  "cast": [ { "id": "you", "who": "you", "at": [-0.2, 0, 0], "breathe": true, "pose": { "mouth": "smile", "brow": -1, "eyes": "half", "armR": 1.3 } } ],
  "camera": { "pos": [[0, 2.6, 13], [-0.2, 2.4, 10]], "look": [[0, 2.6, 0], [-0.2, 2.6, 0]], "fov": [50, 46], "ease": "io", "drift": 0.02 },
  "post": { "bloom": 0.45, "sat": 1.05, "vig": 0.5 },
  "sfx": [ { "id": "click", "at": "+0.5", "gain": 0.6 }, { "id": "pop", "at": "+1.2", "gain": 0.5 }, { "id": "magic_sparkle", "at": "+1.4", "gain": 0.5 } ] }
```
(Time since shot start in the keys is what the hand-written `update(lt, ...)` used; 30 lines instead of 10, all of it data.)

And shot 12 (the microwave) shows `parent` and a counter: `{ "id": "pizza", "kit": "pizza", "args": { "r": 0.5 }, "parent": "mw.plate" }`, `{ "id": "watts", "kit": "tag", ..., "drive": { "text": { "count": { "a": 0.4, "b": 1.9, "from": 0, "to": 1000, "fmt": "group", "suffix": " W" } } } }`, and the microwave's `drive` `{ "glow": ..., "spin": { "lin": { "base": 0, "rate": 1.3 } }, "text": { "count": { "from": 300, "rate": -90, "fmt": "mss" } } }`.

## 11. Coverage: can the format say all of What if part 2?

Checked shot by shot against `film/what-if/part-02/shots.js`. "New" = does not exist in `film/lib` yet.

| shot | stage | props (kits) | needs that is new |
|---|---|---|---|
| s01 hill + mast, rings | night | mast, waveRings x2 | stage `night` |
| s02 wifi | night | house x2, box, waveRings, wifi x2, tag | `night`, `house`, `box` |
| s03 car radio | night + road | car, notes, waveRings | `night`; a ground plane with a texture (`plane`) |
| s04 crane up | night | mast x9, waveRings x9 (`repeat`) | `night` |
| s05 radio is light | studio | waveRibbon, tag | stage `studio` |
| s06 stretching | studio | waveRibbon, tag, spectrum ruler | `studio`, **`spectrumBar`** |
| s07 sky glowing | night | 12 ribbons swinging to a point, waveRings | **`skyBands`** |
| s08 satellites | orbitWorld | (the stage) | **`orbitWorld`** |
| s09a-d three quick cuts | night | bank, pylon, mast, satellite, waveRings, tag (visible per cut) | `night` |
| s10a satellites go dark | orbitWorld (`off` ramp) | | `orbitWorld` |
| s10b planes cannot land | night | airliner moving on `osc`/`lin`, tag, blinking dots | **`runway`** |
| s10c payments freeze | studio | tickerBoard (`frozen` step), cast | `studio` |
| s11 giant dish | night | dish, waveRings | `night` |
| s12 microwave | kitchen | microwave, pizza (parent), waveRings, tag counter | **`kitchen`** |
| s13 aim the sky | farmDusk | beams | **`farmDusk`** (farmland exists) |
| s14, s15 square metre | dayMeadow | squareMetre, glow, beams, tag x3 | **`dayMeadow`** |
| s16 water heats | studio | disc, waterGlass, waveRings, glow, tag counter | `studio`, `disc` |
| s17 71% water | space | planet, tag, glow | **`space`** |
| s18 the sea boils | boilingSea | (the stage, `heat` ramp) | none |
| s19 the clouds cook | cookingClouds | (the stage, plus beams) | **`cookingClouds`** |
| s20 Earth is a microwave | kitchen/studio | microwave, planet (parent), waveRings | `studio` |
| s21 the planet is dead | space | planet (`burn` 1) | `space` |
| s22 full signal | space | planet, 5 bars, tag, waveRings | **`signalBars`** |

All 22 are expressible. Nothing needs the escape hatch. What had to be written, once (done in phase 3, catalog status `lib`; part 2 now uses them with identical output): **8 stages** (`night`, `studio`, `kitchen`, `dayMeadow`, `farmDusk`, `space`, `orbitWorld`, `cookingClouds`), **5 props** (`house`, `spectrumBar`, `skyBands`, `runway`, `signalBars`) and **3 primitives** in the composer (`box`, `plane` (textured when a texture is named), `disc`). They used to live inside part 2's `shots.js`; they are now in `lib/stages.js`, `lib/prims.js` and `lib/kits.js`.

Part 1 (sampled: s01, s07, s09, s10, s11, s16): stormWorld strikes, the sun-vs-bolt bars, antimatter, the air kit, farmland and the phone scene are the same shape. Its one-offs (the descent with the voltage counter, the boiling ocean, the antimatter spiral, the bars comparison) would become kits when a second film needs them.

## 12. What is not decided

1. **JSON or YAML.** JSON now: strict, validates, Gemini and the UI emit it. YAML is easier to hand-edit; the Film tab (step 3) makes that moot.
2. **Camera presets** (`push-in`, `crane-up`, `orbit`): a shorthand over `pos`/`look`, once enough films show which ones repeat.
3. **Looks.** A kit-built film may look templated. The answer is options on the kits (palette, density, framing), not a new layer in the format.
4. **Per-shot cost.** A shot should stay under about 1 s of build time; the checker will time the smoke frame per shot.
