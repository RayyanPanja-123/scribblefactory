// Set presets built from primitives: flat materials with a two-tone ramp from each surface's facing (tops light, sides
// and undersides darker; style.js shade), seeded canvas-painted textures, and inverted-hull ink outlines on props that
// keep a constant on-screen width and wobble and boil like the characters' lines (style.js ink). Stage: actors stand on z = 0, x in -2..2; back wall at z = -2.6.
// Stage clearance (enforced in Builder.add): a prop that reaches into |x| < STAGE.x must sit behind z STAGE.behind,
// and no prop may come forward of z STAGE.front, so nothing stands on or in front of the actors.



export { SETS, VARIANTS } from './setlist.js';
export { setInk, setHazeAlt, toneColors, setLamps, hullGeometry } from './materials.js';
export { setKind, isWater, waterline, labelFit, shaftQuad } from './custom.js';
export { buildSet, addWorld } from './build.js';
export { parallaxOf, scrollSet, loopExcess } from './travel.js';
