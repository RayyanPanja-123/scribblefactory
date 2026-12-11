// Run: npm test (in engine/). Hero kits (page/hero/kits): each kit is used through a one-line part module with params.
// One browser (render.mjs --batch), small frames. Proves: the same frame is the same bytes in any order / process, every
// param variation renders without an error, the kit's picture moves, and landscape works.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { fixturePart, frames, jobOk, png, renderNamed } from "./batch.mjs";

const temps = [];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });

/** a part whose s02 is drawn by `kit` with `params` (a 1-line wrapper module, as a story would write it) */
const kitPart = (kit, params = {}, size = [270, 480]) => {
  const part = fixturePart(temps, (s) => { s.width = size[0]; s.height = size[1]; s.shots[1].hero = "k"; return s; });
  fs.mkdirSync(path.join(part, "hero"));
  fs.writeFileSync(path.join(part, "hero", "k.js"), `import { build as kit } from "/page/hero/kits/${kit}.js";\nexport const build = (ctx) => kit(ctx, ${JSON.stringify(params)});\n`);
  return part;
};
const one = (p, n, name) => ["--part", p, "--frame", String(n), "--out", path.join(path.dirname(p), `${name}.png`)];
const read = (p, name) => fs.readFileSync(path.join(path.dirname(p), `${name}.png`));

const VARIANTS = {
  wall: ["void-lattice", { count: 150 }],
  drift: ["void-lattice", { count: 150, drift: 1, labels: false, pose: "gasping" }],
  cloud: ["void-lattice", { count: 150, region: "cloud", shape: "sphere", elements: "H:#fff:2,C:#444:1", pose: "none" }],
  shell: ["void-lattice", { count: 150, region: "shell", pose: "standing", height: 3 }],
  statues: ["statue-field", { crowd: 12 }],
  landscape: ["void-lattice", { count: 150 }, [480, 270]],
  city: ["wave", { crowd: 4, cars: 3, spray: 60 }],
  sea: ["wave", { beneath: "open-sea", curl: 0, foam: 0.5, spray: 0, cast: false, speed: 2 }],
  bullet: ["macro-catch", { bokeh: false }],
  coin: ["macro-catch", { object: "coin", fx: false }],
  mug: ["macro-catch", { object: "mug", glow: null }],
  prop: ["macro-catch", { object: "prop:stopwatch", size: 1.4 }],
  catchWide: ["macro-catch", { object: "coin" }, [480, 270]],
  waveWide: ["wave", { crowd: 2, cars: 2, spray: 30 }, [480, 270]],
};
const parts = Object.fromEntries(Object.entries(VARIANTS).map(([k, [kit, p, size]]) => [k, kitPart(kit, p, size)]));

let R;
before(async () => {
  const jobs = {};
  for (const [k, p] of Object.entries(parts)) jobs[k] = one(p, 75, k);
  jobs.run = frames(parts.drift, "70-71", "run"); jobs.cold71 = one(parts.drift, 71, "cold71");
  jobs.wallRun = frames(parts.wall, "70-71", "run"); jobs.wallCold71 = one(parts.wall, 71, "wallCold71");
  jobs.catchRun = frames(parts.coin, "100-101", "run"); jobs.catchCold = one(parts.coin, 101, "catchCold");
  jobs.seaRun = frames(parts.sea, "70-71", "run"); jobs.seaCold71 = one(parts.sea, 71, "seaCold71");
  R = await renderNamed(jobs);
});

test("every kit variation renders (void-lattice, statue-field, wave, macro-catch)", () => {
  for (const k of Object.keys(parts)) jobOk(R, k);
  const keys = Object.keys(parts).filter((k) => !/landscape|waveWide|catchWide/.test(k)), shots = keys.map((k) => read(parts[k], k));
  for (let i = 0; i < shots.length; i++) for (let j = i + 1; j < shots.length; j++) assert.notEqual(shots[i].compare(shots[j]), 0, `${keys[i]} and ${keys[j]} look alike`);
  for (const k of ["landscape", "waveWide", "catchWide"]) { const l = read(parts[k], k); assert.deepEqual([l.readUInt32BE(16), l.readUInt32BE(20)], [480, 270]); }
});

test("a kit frame is the same bytes in any order and in a separate process (frozen and drifting)", () => {
  jobOk(R, "run"); jobOk(R, "cold71"); jobOk(R, "wallRun"); jobOk(R, "wallCold71");
  assert.equal(png(path.join(parts.drift, "run"), 71).compare(read(parts.drift, "cold71")), 0, "drifting lattice: 71 after 70 differs from 71 cold");
  assert.equal(png(path.join(parts.wall, "run"), 71).compare(read(parts.wall, "wallCold71")), 0, "frozen lattice: 71 after 70 differs from 71 cold");
  jobOk(R, "catchRun"); jobOk(R, "catchCold");
  assert.equal(png(path.join(parts.coin, "run"), 101).compare(read(parts.coin, "catchCold")), 0, "macro-catch: 101 after 100 differs from 101 cold");
  jobOk(R, "seaRun"); jobOk(R, "seaCold71");
  assert.equal(png(path.join(parts.sea, "run"), 71).compare(read(parts.sea, "seaCold71")), 0, "moving wave: 71 after 70 differs from 71 cold");
  assert.notEqual(png(path.join(parts.wall, "run"), 70).compare(png(path.join(parts.wall, "run"), 71)), 0, "the shot does not move");
});
