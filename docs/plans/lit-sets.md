# Lit sets: a `lit` style preset (investigation, no code yet)

Goal: an alternative to the flat inked ramp where set pieces are `MeshStandardMaterial` with real lights, shadow maps, an
environment map, ACES tone mapping and MSAA. Findings from reading `engine/page/{materials,builder,world,post,main,state}.js`
and the `@hero` stage (`engine/page/hero/stage.js`), which already does the lit half of this for hero shots.

## How a set is lit today

- Every set surface is a `MeshBasicMaterial` (`materials.js setMaterial`) patched with `onBeforeCompile` (`shadeShader`): the painted
  map times a two-tone ramp by world normal (`shadeTop/Side/Under`, `shadeKey`), contact AO by height, a sky rim, a toon highlight
  (`INK_SHINY`), up to 4 fake point lamps (`lampPos/lampCol`, fire / blasts), and distance haze (`hazeColor`, `haze`). No `Light`
  objects, no shadows (cast shadows are 2D blobs under the cards, `SHADOW` in state.js).
- Outlines: every piece gets a second mesh (`builder.js place`), the inverted hull of `hullGeometry` drawn with `HULL` (a `MeshBasicMaterial`
  BackSide) whose vertex shader (`outlineShader`) pushes it out along `inkNormal` by a constant number of screen px with a seeded wobble.
- Per frame state is global uniforms (`U` in materials.js) set by `setInk(boil, hazeColor, outdoor, mood)` and `setLamps`.
- Colour management: the renderer draws straight to the canvas (no tone mapping, sRGB output); `post.js grade()` then copies the frame and
  re-draws it through the grade shader on the sRGB bytes. The cast are `MeshBasicMaterial` cards (canvas textures) and weather / fog / dust are
  2D canvases or flat quads: all of it assumes "what the material says is what the pixel is".

## What a `lit` preset would need

1. **Materials.** A `litMaterial(map, kind)` next to `setMaterial` returning `MeshStandardMaterial({ map, roughness, metalness })`, chosen by
   `STYLE.lit` (null = today's path, so nothing else changes). `Builder.mat` is the single construction point for set pieces (builder.js:19),
   but builtin.js / custom.js / build.js / items.js also construct `MeshBasicMaterial` directly for decals, signs, banners, item cards, roads:
   those can stay basic (unlit decals on lit walls look wrong at night, see risks).
2. **Lights.** Per set (indoor: a hemisphere + 1-2 point lights from the set's own `lights` list; outdoor: a directional sun + hemisphere), driven
   by the same `@mood` data (`STYLE.mood[m].key / keyDir / exposure`) so dawn / dusk / night keep working, and by `setLamps` (fire, blasts) as
   real `PointLight`s (cap at the same 4 so program variants stay few: three recompiles when the light count changes).
3. **Shadows.** `renderer.shadowMap.enabled` + `castShadow` on set pieces and the cast cards (alpha-tested cards cast a card-shaped shadow; a
   `customDepthMaterial` with `alphaTest` would be needed so the stickman silhouette, not the whole card, shadows). The existing 2D
   contact shadows must then be turned off (`cards[id].shadow`), or doubled.
4. **Environment + tone mapping + MSAA.** A PMREM `RoomEnvironment` (as the hero example) for ambient reflections; `ACESFilmicToneMapping`
   needs a linear half-float pipeline: render through an `EffectComposer` + `OutputPass` (hero/stage.js), not straight to the canvas. MSAA
   comes with the composer's `samples: 4` target; the canvas' own `antialias: true` is irrelevant once the frame is rendered to a target.
5. **Pipeline integration.** Hero's `drawHero` shows the safe pattern: set tone mapping / shadow flags only for the lit render and restore
   them in `finally`, draw into the shared canvas, then run `grade()` on the result so captions, transitions and speed blur are untouched.

## Risks

- **Ink outlines (high).** `HULL` is unlit and screen-space; it survives unchanged in a lit scene as long as it renders into the same target,
  but it would then be tone-mapped by ACES (ink "#1c1a1a" lifts and shifts) unless the hull material is excluded (`toneMapped: false` only
  helps for direct-to-screen; inside a composer everything goes through `OutputPass`). Fix: render the hulls in a second pass after the tone map,
  or write ink as a pre-compensated colour. Outline width depends on `projectionMatrix[1][1]` and `inkH` (1920): composer targets at another
  size would change line weight, so the composer must run at the frame size.
- **`setInk` uniforms (medium).** Shared uniforms `U` are bound only to patched `MeshBasicMaterial`s. `MeshStandardMaterial` would need the
  same `onBeforeCompile` hook (haze, contact AO, `keyTint`) re-expressed against the Standard shader chunks; `shadeShader` replaces
  `<map_fragment>` and edits `diffuseColor`, which exists in Standard too, but lighting happens after it, so the "tone" ramp would multiply
  albedo and then be lit again (double shading). The lit look should drop the ramp and keep only haze + AO-by-height.
- **DOF depth pass (medium).** `post.js dofPass` renders the set group into a `HalfFloatType` target with a depth texture, then the blurred quad
  is drawn under the cast (`linearToOutputTexel`). With lit materials that pass would also need lights and shadows (cost doubles, SwiftShader
  badly) and tone mapping must be applied once, in one place. Cheapest: keep DOF for the flat look only; in `lit`, use a Bokeh/own pass on
  the composer's depth.
- **Colour space (medium).** Cast cards, fog planes, weather, dust and item cards are basic, sRGB-in/sRGB-out materials. In a linear pipeline
  with ACES they get tonemapped too (whites go grey, see hero's `ctx.char` note), so `lit` needs cards with `toneMapped: false` composited after
  the `OutputPass`, or a tone curve that leaves 0..0.8 nearly identity.
- **Determinism (low).** Shadow maps and MSAA are deterministic per renderer but not across GPUs: the tests render with SwiftShader only, so the
  `lit` tests would pin SwiftShader bytes; the GPU and SwiftShader will visibly differ (as they already do for hero shots).
- **Cost (high on the iGPU).** MSAA 4x at 1080x1920 half-float + one shadow map + bloom measured 2.3-2.9 s per frame for the hero example on the
  UHD 620 (the flat path is far cheaper); a whole video of lit shots is ~10x slower. A `lit` preset should be opt-in per series and hero-like
  scenes (few lights, 1024 shadow maps).
- **Stage clearance / hiding logic (low).** `hiddenFor` and `measure` are geometry only: unaffected.

## Suggested order if it is built

1. `STYLE.lit` (null) + `litMaterial` + `useSet` branch behind it, one indoor set, no shadows, no tone mapping: check the ramp is replaced, not doubled.
2. Composer render path shared with `hero/stage.js` (extract `createStage` render into a function the main draw can call), ACES + MSAA.
3. Directional / point lights from `@mood`; shadow maps on pieces; turn off 2D contact shadows when on.
4. Outline pass after tone mapping; DOF replacement. Only then the `lit` preset entry in `PRESETS`.
Each step ships behind `STYLE.lit === null` so existing series keep their bytes (check with the baseline frames used for `@hero` and `film`).
