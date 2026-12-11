// Run: npm test (in engine/). @hero shots (page/hero): a story whose s02 is drawn by a part's own module (the shipped
// example page/hero/examples/frozen-rain.js), with a @transition into it and one out of it. One browser (render.mjs --batch).
// Proves: the same frame is the same bytes in any order and in a separate process, a normal frame after a hero shot is
// untouched (nothing leaks out of the hero renderer), and a missing module fails before a browser starts.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { fixturePart, frames, jobOk, png, renderNamed } from "./batch.mjs";
import { clamp, ease, rig } from "../page/hero/camera.js";

const temps = [];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const EXAMPLE = new URL("../page/hero/examples/frozen-rain.js", import.meta.url);
// s01 0-59 normal, s02 60-119 hero, s03 120-179 normal; glitch into s02 (frames 55-64), flash into s03 (115-124)
const heroPart = (mutate = (s) => s) => {
  const part = fixturePart(temps, (s) => {
    Object.assign(s.shots[1], { hero: "frozen-rain" });
    s.shots[1].transition = { kind: "glitch", frames: 10 };
    s.shots[2].transition = { kind: "flash", frames: 10 };
    return mutate(s);
  });
  fs.mkdirSync(path.join(part, "hero"));
  fs.copyFileSync(EXAMPLE, path.join(part, "hero", "frozen-rain.js"));
  return part;
};
const part = heroPart();
const plain = fixturePart(temps, (s) => { s.shots[2].transition = { kind: "flash", frames: 10 }; return s; }); // the same story without the hero
const missing = fixturePart(temps, (s) => { s.shots[1].hero = "nope"; return s; });
const one = (p, n, name) => ["--part", p, "--frame", String(n), "--out", path.join(path.dirname(p), `${name}.png`)];
const read = (p, name) => fs.readFileSync(path.join(path.dirname(p), `${name}.png`));

let R;
before(async () => {
  R = await renderNamed({
    run: frames(part, "70-71", "run"),       // 70 then 71 in one page
    cold71: one(part, 71, "cold71"),         // 71 alone, a fresh page
    cold70: one(part, 70, "cold70"),
    out: frames(part, "120-125", "out"),     // hero -> flash -> a normal shot (125 is clean)
    plain125: one(plain, 125, "plain125"),   // the same normal frame, no hero anywhere before it
    plain70: one(plain, 70, "plain70"),
    missing: one(missing, 70, "missing"),
  });
});

test("a hero frame is the same bytes in any order and in a separate process", () => {
  for (const k of ["run", "cold71", "cold70"]) jobOk(R, k);
  assert.ok(R.run.out.includes("[hero frozen-rain]") || R.cold70.out.includes("[hero frozen-rain]"), R.run.out);
  assert.equal(png(path.join(part, "run"), 71).compare(read(part, "cold71")), 0, "71 after 70 differs from 71 cold");
  assert.equal(png(path.join(part, "run"), 70).compare(read(part, "cold70")), 0, "70 differs between processes");
});

test("a hero shot renders end to end: its own picture, at the story's size, moving over time", () => {
  const a = png(path.join(part, "run"), 70), b = png(path.join(part, "run"), 71);
  assert.deepEqual([a.readUInt32BE(16), a.readUInt32BE(20)], [1080, 1920]);
  assert.notEqual(a.compare(b), 0, "the hero shot does not move");
  jobOk(R, "plain70");
  assert.notEqual(a.compare(read(plain, "plain70")), 0, "frame 70 is the engine's ordinary shot, not the module's");
});

test("a normal frame after a hero shot and a transition out of it is untouched", () => {
  jobOk(R, "out"); jobOk(R, "plain125");
  assert.equal(png(path.join(part, "out"), 125).compare(read(plain, "plain125")), 0, "state leaked out of the hero renderer");
  assert.notEqual(png(path.join(part, "out"), 120).compare(png(path.join(part, "out"), 125)), 0); // the flash blend itself drew something else
});

test("@hero with no module file fails before rendering", () => {
  assert.equal(R.missing.ok, false);
  assert.match(R.missing.error, /@hero nope/);
});

test("rig is a pure function of progress and time", () => {
  const cam = { position: { x: 0, y: 0, z: 0, copy(v) { Object.assign(this, { x: v.x, y: v.y, z: v.z }); } }, lookAt() {}, rotateZ() {}, updateProjectionMatrix() {}, fov: 0 };
  const go = rig({ pos: [[0, 1, 5], [1, 1, 3]], look: [[0, 1, 0]], fov: [40, 30] });
  go(0.4, cam, 1.2); const first = { ...cam.position, fov: cam.fov };
  go(0.9, cam, 3); go(0.4, cam, 1.2);
  assert.deepEqual({ ...cam.position, fov: cam.fov }, first);
  assert.equal(clamp(2), 1); assert.equal(ease.io(1), 1);
});
