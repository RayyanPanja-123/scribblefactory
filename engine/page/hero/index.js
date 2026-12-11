// Hero shots (`@hero <module>`): a shot drawn by a module of the part's own, with its own scene, camera and post
// stack, instead of the engine's set + cast cards. A module (<part>/hero/<name>.js, else <series>/hero/<name>.js) exports
//   build(ctx) -> { scene, camera | cam(u, cam, t), update(lt, u, ctx), post, shadows, tone, engineGrade }
//   ctx: { THREE, renderer, W, H, fps, seed, rng(...keys), shot, start, end (frames of the whole run of consecutive
//          shots with this module), cast(id, look), casts, library { all, lookup }, story, camera, char(id, opts),
//          frame, t, boil } (frame / t / boil are the current frame's; update() sees them fresh)
//   update(lt, u): lt seconds and u 0..1 since `start`; the scene must be a pure function of them (no clock, no
//   Math.random: ctx.rng is seeded by the story seed and the shot), so any frame renders alike in any order.
//   post: an object or (lt, u) => object, keys of stage.js POST0. engineGrade: false skips the series grade / mood pass.
// The frame is drawn into the engine canvas by the shared renderer (stage.js), so captions, @transition, popups and
// speed blur work around it unchanged.
import * as THREE from "three";
import { rng } from "../rng.js";
import { all, lookup } from "../library.js";
import { BOIL_FRAMES } from "../items.js";
import { castOf } from "../figure.js";
import { FPS, H, W, data, renderer } from "../state.js";
import { heroChar } from "./char.js";

const mods = new Map(), built = new Map();
let stageMod = null, stage = null;

/** setup: import the part's hero modules (render.mjs serves them at data.hero.base) and the post stack once */
export async function loadHeroes(d) {
  mods.clear(); built.clear();
  if (!d.hero) return;
  stageMod ??= await import("./stage.js");
  for (const name of d.hero.names) {
    const m = await import(/* @vite-ignore */ d.hero.base + name + ".js");
    if (typeof m.build !== "function") throw new Error(`hero module ${name}.js must export build(ctx)`);
    mods.set(name, m);
  }
}

/** the run of consecutive shots that share this shot's module: the module sees them as one continuous shot */
function runOf(shot) {
  const sh = data.story.shots;
  let a = sh.findIndex((s) => s.id === shot.id), b = a;
  while (sh[a - 1]?.hero === shot.hero && sh[a - 1].end_frame === sh[a].start_frame) a--;
  while (sh[b + 1]?.hero === shot.hero && sh[b + 1].start_frame === sh[b].end_frame) b++;
  return { first: sh[a], start: sh[a].start_frame, end: sh[b].end_frame };
}

/** draw frame n of hero shot `shot` into the engine canvas -> { camera, grade (series grade + @mood on top?), frame (the
 *  frame it was drawn as: n held inside the shot) }. n may sit a few frames outside the shot (a transition): it holds
 *  at the shot's edge while the grain and boil keep running on n. */
export function drawHero(shot, n) {
  const mod = mods.get(shot.hero);
  if (!mod) throw new Error(`shot ${shot.id}: hero module ${shot.hero} was not loaded`);
  const run = runOf(shot), key = `${W}x${H}:${shot.hero}:${run.first.id}`;
  const cur = { frame: n, boil: Math.floor(n / BOIL_FRAMES), t: n / FPS };
  if (!built.has(key)) {
    const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 400), chars = [];
    const ctx = { THREE, renderer, W, H, fps: FPS, seed: data.story.seed, shot: run.first, start: run.start, end: run.end, camera,
      rng: (...keys) => rng(data.story.seed, "hero", shot.hero, run.first.id, ...keys),
      cast: castOf, casts: data.series.cast, library: { all, lookup }, story: data.story,
      char: (id, opts) => { const c = heroChar(id, opts, () => cur); chars.push(c); return c; },
      get frame() { return cur.frame; }, get t() { return cur.t; }, get boil() { return cur.boil; } };
    const o = mod.build(ctx);
    if (!o?.scene) throw new Error(`hero module ${shot.hero}.js: build(ctx) must return { scene, ... }`);
    built.set(key, { o, ctx, camera: o.camera ?? camera, chars });
  }
  const { o, camera, chars } = built.get(key);
  const f = Math.min(Math.max(n, shot.start_frame), shot.end_frame - 1);
  Object.assign(cur, { frame: f, t: f / FPS });
  const lt = (f - run.start) / FPS, u = (f - run.start) / (run.end - run.start);
  o.update?.(lt, u);
  if (o.cam) o.cam(u, camera, lt);
  camera.aspect = W / H; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  for (const c of chars) c.obj.rotation.y = Math.atan2(camera.position.x - c.obj.position.x, camera.position.z - c.obj.position.z);
  const post = typeof o.post === "function" ? o.post(lt, u) : o.post;
  if (!stage || stage.W !== W || stage.H !== H) stage = stageMod.createStage(renderer, W, H);
  const keep = { tone: renderer.toneMapping, shadows: renderer.shadowMap.enabled, auto: renderer.autoClear };
  try {
    renderer.toneMapping = o.tone === "none" ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = !!o.shadows;
    stage.render(o.scene, camera, post, n);
  } finally { // nothing of the hero's setup may leak into the normal shots
    renderer.toneMapping = keep.tone; renderer.shadowMap.enabled = keep.shadows; renderer.autoClear = keep.auto;
    renderer.setRenderTarget(null);
  }
  return { camera, grade: o.engineGrade !== false, frame: f };
}
