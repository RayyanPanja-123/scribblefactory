// 2.5D stage additions: timed camera paths (t / ease / cut), @fx camshake / popin / debris, road ribbons. All pure
// (page/motion.js, fx3d.js, roads.js import without a browser), so frames stay a function of (seed, t).
import assert from "node:assert/strict";
import test from "node:test";
import { emit } from "../page/fx3d.js";
import { pathAt, pathAtT, popinScale, shakeTriggers, trauma } from "../page/motion.js";
import { roadStrip } from "../page/roads.js";

const P = (x, t, extra = {}) => ({ pos: [x, 1, 5], look: [x, 1, 0], fov: null, t, ...extra });

test("a timed path with even t and no ease is the same spline as pathAt", () => {
  const pts = [P(0, 0), P(2, 0.5), P(6, 1)];
  for (const u of [0, 0.1, 0.25, 0.5, 0.8, 1]) {
    const timed = pathAtT(pts, u), plain = pathAt(pts, u * 2);
    timed.pos.forEach((v, i) => assert.ok(Math.abs(v - plain.pos[i]) < 1e-9, `u ${u}`));
  }
});

test("pathAtT clamps u, and an unknown ease falls back to linear", () => {
  const pts = [P(0, 0, { ease: "nope" }), P(4, 1)];
  assert.deepEqual(pathAtT(pts, -5).pos, [0, 1, 5]);
  assert.deepEqual(pathAtT(pts, 9).pos, [4, 1, 5]);
  assert.ok(Math.abs(pathAtT(pts, 0.5).pos[0] - 2) < 1e-9);
});

test("a cut holds the point before until its t, then jumps; nothing blends across it", () => {
  const pts = [P(0, 0), P(1, 0.4), P(10, 0.5, { cut: true }), P(11, 1)];
  assert.deepEqual(pathAtT(pts, 0.49).pos, pathAtT(pts, 0.49).pos);
  assert.equal(pathAtT(pts, 0.499).pos[0], 1); // held on the point before the cut
  assert.equal(pathAtT(pts, 0.5).pos[0], 10); // jumped
  const after = pathAtT(pts, 0.75).pos[0];
  assert.ok(after > 10 && after < 11, `${after}: only the two points after the cut shape the glide`);
});

test("an ease shapes the glide inside its segment", () => {
  const pts = [P(0, 0, { ease: "quintic-out" }), P(10, 1)];
  assert.ok(pathAtT(pts, 0.25).pos[0] > 2.5 * 2, "quintic-out is far ahead of linear early on");
});

test("@fx camshake keeps its own intensity and length; the global decay is untouched", () => {
  const story = { shots: [], camshakes: [{ frame: 30, frames: 15, intensity: 0.8 }] };
  const trig = shakeTriggers(story), g = trig.find((x) => x.kind === "camshake");
  assert.equal(g.t0, 1);
  assert.equal(trauma(1, trig, 99), 0.8);
  assert.ok(Math.abs(trauma(1.25, trig, 99) - 0.4) < 1e-9); // half way through its 0.5 s
  assert.equal(trauma(1.5, trig, 99), 0);
  assert.equal(trauma(1, [{ t0: 1, strength: 0.5 }], 2), 0.5); // no decay on the trigger: the caller's
  assert.equal(shakeTriggers({ shots: [] }).length, 0);
});

test("@fx popin: hidden before the frame, bounces in, then 1; other shots and cast untouched", () => {
  const story = { popins: [{ frame: 40, frames: 10, on: "bob" }] }, shot = { start_frame: 30, end_frame: 90 };
  assert.ok(popinScale(story, shot, "bob", 35) < 0.01);
  const mid = Array.from({ length: 10 }, (_, k) => popinScale(story, shot, "bob", 40 + k));
  assert.ok(mid[0] < 0.01 && Math.max(...mid) > 1, "overshoots like easeOutBack");
  assert.equal(popinScale(story, shot, "bob", 50), 1);
  assert.equal(popinScale(story, shot, "kai", 35), 1);
  assert.equal(popinScale(story, { start_frame: 90, end_frame: 120 }, "bob", 95), 1);
  assert.equal(popinScale({}, shot, "bob", 35), 1);
});

test("debris: pure, honours count, settles on the floor", () => {
  const o = { dur: 0.05, origin: () => [0, 0.5, 0], floor: 0.04 };
  assert.deepEqual(emit("debris", ["s", 1], 0.6, o), emit("debris", ["s", 1], 0.6, o));
  assert.equal(emit("debris", ["s", 1], 0.3, { ...o, count: 7 }).length, 7);
  assert.ok(emit("debris", ["s", 1], 0.3, { ...o, count: 40 }).length > emit("debris", ["s", 1], 0.3, { ...o, count: 7 }).length);
  assert.ok(emit("debris", ["s", 1], 1.0, o).every((q) => q.y >= 0.04));
});

test("a road ribbon is a flat strip of the given width, just above the floor", () => {
  const g = roadStrip({ points: [[-6, -4], [0, -6], [6, -4]], width: 3, closed: false });
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) assert.ok(Math.abs(pos.getY(i) - 0.014) < 1e-9);
  assert.ok(g.index.count > 0 && g.index.count % 3 === 0);
  for (let i = 0; i + 1 < pos.count; i += 2) { // each pair of vertices is one cross-section, `width` apart
    const d = Math.hypot(pos.getX(i) - pos.getX(i + 1), pos.getZ(i) - pos.getZ(i + 1));
    assert.ok(Math.abs(d - 3) < 1e-6, `${d}`);
  }
});

test("dust is a low non-additive cloud that spreads, then is gone by its tail", () => {
  const at = (t) => emit("dust", ["s"], t, { dur: 1.5, origin: () => [0, 0.15, 0] });
  assert.ok(at(0.5).length > 10 && at(0.5).every((q) => !q.add && q.y < 1.5));
  assert.ok(Math.max(...at(1.2).map((q) => Math.abs(q.x))) > Math.max(...at(0.2).map((q) => Math.abs(q.x))));
  assert.equal(at(1.5 + 1.8 * 1.3 + 0.1).length, 0);
});
