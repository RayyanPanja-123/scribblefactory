# Adding a kit to the film engine (for a developer or coding AI)

A film is data; the engine only draws what the kits can draw. When a story needs a visual no kit offers, add **one kit**, once, and then every future film can use it by name. This guide is for whoever edits the repo. You are not drawing a film here, you are extending the library.

## Where things live
- `film/lib/kits.js`: props (`waveRings`, `house`, `microwave`, ...), `film/lib/stages.js`: stages (`night`, `studio`, ...), `film/lib/prims.js`: plain primitives, also `fx.js`, `planet.js`, `farm.js`, `worlds.js`, `env.js`, `atoms.js`, `props.js`.
- `film/catalog/kits.json`: the description of every kit as data. **A kit without a catalog entry is invisible to films and the checker fails on it.**
- `film/tools/catalog.mjs`: `check` builds every catalog entry in a real browser page and drives it; `doc` writes `docs/film-kits.md`.

## Rules for a kit's code
1. **Build once, drive per frame.** The constructor creates the meshes and returns a `THREE.Object3D` (a Group); `obj.userData.set(...)` / `.at(t, ...)` changes it for the current time. Never create objects inside the driver.
2. **A frame is a pure function of time.** No `Math.random()`, no `Date.now()`, no `requestAnimationFrame`. Use `rng(seed)` from `core.js` for any randomness, with a `seed` option.
3. **Time is passed in** (`t` = film time in seconds). Do not keep state between calls that depends on the call order (a render can start at any frame, workers run in parallel).
4. **Do not change what an existing kit draws** once a film that uses it is finished: add an option instead.
5. Colours as CSS strings or hex numbers; vectors as plain arrays; materials with `toneMapped: false` for glows; avoid additive sprites near the camera (they wash out the frame).
6. A stage is a function `(S, options) -> { scene, ...handles, update?(...) }`; it sets `scene.background` or `E.sky`, fog, lights (`E.lights`), ground. A stage may return handles (like `planet`) that films drive with `ref`.
7. Text labels use the `tag` kit; do not draw text yourself.

## The catalog entry
```json
"myKit": {
  "src": "kits.js",                       // the file in film/lib the export is in
  "status": "lib",
  "kind": "prop",                          // prop | stage | label | helper
  "tags": ["signal", "radio"],
  "summary": "One sentence: what it is and when to use it.",
  "ctor": {
    "needs": ["S", "scene"],               // only if the constructor takes the shot state / scene first (tag, farmland, stages)
    "positional": [{ "name": "h", "type": "number", "default": 1.1 }],
    "options": { "col": { "type": "color", "default": "#ffffff", "doc": "the glow colour" } }
  },
  "drive": { "method": "set", "pass": "positional",    // positional | object
             "args": [{ "name": "t", "type": "time" }, { "name": "on", "type": "number", "default": 1, "range": [0, 1] }] },
  "attach": ["plate"],                     // optional: parts other props can be parented to (obj.userData.plate)
  "handles": { "planet": "planet" },       // stages only: parts a film may drive (stage[handle] -> that kit's driver)
  "returns": "world",                      // stages: the constructor returns { scene, ... } and the driver lives on it
  "billboard": true                        // faces the camera
}
```
Types: number, int, bool, string, color, vec2, vec3, list, object, text, time (the composer passes film time; a driver arg named `lt` gets time since the shot started), progress (0..1 through the shot). The constructor is called as `fn(...needs, ...positionalValues, optionsObject)`; every option must be optional.

## Steps
1. Write the kit in the right `film/lib` file and export it.
2. Add its catalog entry. Add a `used_in` when a film uses it.
3. `node film/tools/catalog.mjs check`: it must report 0 failed and 0 exports missing from the catalog.
4. `node film/tools/catalog.mjs doc`: regenerates `docs/film-kits.md`.
5. Add the kit to the need-table in `docs/film-writer/kits.md` (a test fails if that table names a kit that does not exist).
6. Use it in a shot of a test film, draw a still (`node film/tools/film.mjs shoot <film> 540 <time>`), look at it.
7. Remember: any change under `film/lib` changes the render hash of every film part, so frames of unfinished parts are drawn again; published parts are unaffected.
