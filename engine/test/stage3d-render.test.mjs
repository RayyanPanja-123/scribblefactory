// 2.5D stage in a real frame (SwiftShader): an outdoor set with a road and scenery, a timed camera path with a cut,
// a scaled / turned actor, @fx popin / camshake / debris. The same frame twice is byte-identical.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { fixturePart, frames, png, renderNamed } from "./batch.mjs";

const temps = [];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });

const PARK = { id: "park", name: "Park", kind: "outdoor", floor: "#8cc084", back: "#9fd6f2",
  roads: [{ points: [[-8, -4], [-2, -6], [4, -5], [10, -8]], width: 3, color: "#727684" }],
  scenery: [{ kind: "tree", at: [-4, -3], seed: 1 }, { kind: "lamppost", at: [3.5, -3] }, { kind: "building", at: [7, -9], rot_y_deg: 20, seed: 2 },
    { kind: "barrier", at: [-6, -2.5] }] };
const bare = { ...PARK, id: "bare", roads: [], scenery: [] };

function inLibrary(sets, mutate) {
  const part = fixturePart(temps, mutate), lib = path.dirname(path.dirname(part));
  fs.writeFileSync(path.join(lib, "sets.json"), JSON.stringify({ schema_version: 1, sets }));
  return part;
}
const staged = (set, extra = {}) => (s) => {
  s.shots[0].set = set;
  s.shots[0].camera = { angle: "wide", move: "hold", speed: 0.3, path: [
    { pos: [0, 1.5, 7], look: [0, 1, 0], t: 0 }, { pos: [3, 2, 6], look: [0, 1, 0], t: 0.5, cut: true }, { pos: [3, 2, 4], look: [0, 1, 0], t: 1, ease: "in-out" }] };
  Object.assign(s.shots[0].actors[0], extra);
  return s;
};
const withFx = (set) => (s) => Object.assign(staged(set, { scale: 1.4, rot_y_deg: 25 })(s), {
  effects: [{ kind: "debris", frame: 5, frames: 20, at: [0.5, -1], count: 30 }],
  camshakes: [{ frame: 5, frames: 15, intensity: 0.7 }], popins: [{ frame: 8, frames: 10, on: "bob" }] });

const park = inLibrary([PARK, bare], withFx("park")), barePart = inLibrary([PARK, bare], withFx("bare"));
let R;
before(async () => {
  R = await renderNamed({ a: frames(park, "10-10", "a"), b: frames(park, "10-10", "b"), pre: frames(park, "6-6", "a"), cut: frames(park, "29-29", "a"), after: frames(park, "31-31", "a"),
    bare: frames(barePart, "10-10", "a") });
});

test("road, scenery, scale / turn, popin, camshake and debris render, and the same frame twice is identical", () => {
  for (const n of ["a", "b", "pre", "cut", "after", "bare"]) assert.ok(R[n].ok, `${n}: ${R[n].error}`);
  assert.ok(png(path.join(park, "a"), 10).equals(png(path.join(park, "b"), 10)), "same frame, different bytes");
});

test("roads and scenery change the frame; the camera cut jumps between frames 29 and 31", () => {
  assert.ok(!png(path.join(park, "a"), 10).equals(png(path.join(barePart, "a"), 10)), "road / scenery not drawn");
  assert.ok(!png(path.join(park, "a"), 29).equals(png(path.join(park, "a"), 31)), "no camera change across the cut");
});
