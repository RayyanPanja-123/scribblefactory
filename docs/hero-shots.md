# Hero shots (`@hero`)

A hero shot is drawn by a Three.js module of your own instead of the engine's set + cast cards: a custom 3D spectacle
(frozen rain, a pocket watch, a street at dusk) with real lights, its own camera and a cinematic post stack. Everything
around it still works: captions, `@transition`, popups, the series grade, `@mood` and speed blur.

    @hero frozen-rain
    The rain stopped. Not slowed. Stopped.

`@hero <module>` applies to the whole next narration line (every shot the planner cuts it into; consecutive shots with
the same module are one continuous shot to the module). The module is `<part>/hero/<module>.js`, else
`<series>/hero/<module>.js`. Story Validator and the validate stage fail when the file is missing.

## A module

```js
import { rig } from "/page/hero/camera.js";

export function build(ctx) {
  const T = ctx.THREE, R = ctx.rng("drops");          // seeded: the story seed + the shot + your keys
  const scene = new T.Scene();
  const me = ctx.char("bob", { height: 1.7 });          // a cast member, drawn by the engine's own stickman drawer
  scene.add(me.obj);
  return {
    scene,
    cam: rig({ pos: [[2, 1.5, 6], [0.5, 1.3, 4]], look: [[0, 1, 0]], fov: [40, 32] }),   // or: camera (your own PerspectiveCamera)
    post: (lt, u) => ({ bloom: 0.3, vig: 0.4 }),         // an object or a function; keys below
    update(lt, u) { me.set({ expression: "surprised" }); },
    // shadows: true, tone: "none", engineGrade: false     // optional
  };
}
```

`ctx`: `THREE`, `renderer` (the engine's shared one: never make another), `W`, `H`, `fps`, `seed`, `rng(...keys)`,
`shot` (first shot of the run), `start` / `end` (frames of the whole run), `cast(id, look)`, `casts` (the series cast),
`library { all, lookup }`, `story`, `camera`, `char(id, { height, look })`, and `frame` / `t` / `boil` for the current frame.
A character is turned to the camera for you; `set(o)` redraws it with drawStickman options (`expression`, `action`, `facing`...).

**Pure function of the frame.** `update(lt, u)` gets seconds and progress since `start` and must set everything from them
(no `Date`, `performance.now`, `Math.random`, no state that grows per call). The engine calls shots in any order (chunks,
resumes, stills, transitions draw the shot outside its range: `lt` holds at the shot's edge), and a test
(`engine/test/hero.test.mjs`) renders the same frame in different orders and processes and expects identical bytes.

**Post keys** (`engine/page/hero/stage.js` POST0): `bloom` (strength, 0 = off), `radius`, `threshold`, `sat`, `tint [r,g,b]`,
`vig`, `grain` (seeded by the frame), `ca` (chromatic aberration), `fade` (1 = none, 0 = black), `flash` (add white).

**What the engine restores for you:** tone mapping, shadow map switch and auto clear are set for the hero frame only. A
module may import any three addon through the page's import map (`three/addons/...`) and the helpers in `/page/hero/`
(`camera.js`: `rig`, `ease`, `clamp`, `lerp`, `sstep`, `canvasTex`).

## Known limits

- Characters are flat cards (a stickman is a drawing): lit by nothing, they take ACES with the rest unless `tone: "none"`.
- A hero shot has no cast shadows, set pieces, weather or DOF of the engine; build what you need in the module.
- Software WebGL (tests) is slow with MSAA + bloom at 1080x1920: keep scenes light (no shadow maps unless needed).
- Sibling files a module imports (`./helper.js`) are served from the same hero/ folder; shared engine helpers by `/page/hero/...`.

Example: `engine/page/hero/examples/frozen-rain.js` (copy it into a part's hero/ folder).
