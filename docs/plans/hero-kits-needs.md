# Needs from the hero hook / post session

- **Kits cannot be named directly by `@hero`**: the validator and render.mjs look for `<part>/hero/<name>.js` or `<series>/hero/<name>.js`
  only. Kits therefore need a one-line wrapper per use (docs/hero-kits.md). If you want `@hero void-lattice` to work without a wrapper,
  render.mjs `heroOf` / the validator would also have to look in `engine/page/hero/kits/` (and then there is no way to pass params from
  the script: a `@hero void-lattice region=shell` syntax would be needed).
- **`@cam` could adopt camera-moves.js**: `named(preset, { target, size })` returns a pure `(u, camera, t)`; `@cam` would need a place to pass `target` (an actor / set point) and the engine's camera object (a THREE.PerspectiveCamera is assumed). Not touched.
- Nothing else so far.
