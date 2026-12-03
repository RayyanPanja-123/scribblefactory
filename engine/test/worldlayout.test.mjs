import test from "node:test";
import assert from "node:assert/strict";
import { extent, layout, routePoints, trimPath } from "../page/worldlayout.js";

// the map position of a point given in a place's own frame, as three.js would place it: child under the root group
const toStage = (L, x, z) => {
  const c = Math.cos(L.root.rot), s = Math.sin(L.root.rot);
  return [L.root.x + x * c + z * s, L.root.z - x * s + z * c];
};
const near = (got, want) => got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-9, `${got} != ${want}`));

test("the filmed place lands on the origin, whatever its position and heading", () => {
  for (const heading of [0, 90, -35, 180]) {
    const world = { places: [{ set: "a", at: [10, -4], heading }, { set: "b", at: [60, 20] }] };
    near(toStage(layout(world, "a"), 10, -4), [0, 0]);
  }
});

test("neighbours keep their distance and are every place but the filmed one", () => {
  const world = { places: [{ set: "a", at: [0, 0] }, { set: "b", at: [90, -10] }, { set: "c", at: [-40, 30] }] };
  const L = layout(world, "b");
  assert.deepEqual(L.places.map((p) => p.set), ["a", "c"]);
  const [x, z] = toStage(L, 0, 0); // a, seen from b: 90 left, 10 toward the camera
  near([x, z], [-90, 10]);
  assert.equal(layout(world, "nowhere"), null);
});

test("a place turned 90 degrees: a neighbour at map -z (behind a facing +z) is to the camera's right", () => {
  // a faces map +x; the camera filming it looks along -x, whose right-hand side is map -z, where b is
  const world = { places: [{ set: "a", at: [0, 0], heading: 90 }, { set: "b", at: [0, -50] }] };
  const L = layout(world, "a");
  const [x, z] = toStage(L, 0, -50);
  near([Math.round(x), Math.round(z)], [50, 0]);
});

test("extent: the box a bird's-eye shot has to fit, in the filmed place's frame", () => {
  const world = { places: [{ set: "a", at: [0, 0] }, { set: "b", at: [90, -20] }], landmarks: [{ shape: "mound", at: [0, 0, -150], size: [70, 0.7] }] };
  const E = extent(world, "a", 0);
  near([E.cx, E.hx], [10, 80]);          // x: places 0 and 90, the mound reaches -70..70: so -70..90
  assert.equal(E.cz, (-220 + 0) / 2);    // z: the mound spans -220..-80, the places 0 and -20: -220..0
  assert.equal(extent(world, "nowhere"), null);
  assert.equal(extent(world, "a", 30).hx, E.hx + 30);
});

test("routes: the path joins the place centres, and trimming takes the stage ends off", () => {
  const world = { places: [{ set: "a", at: [0, 0] }, { set: "b", at: [100, 0] }] };
  assert.deepEqual(routePoints(world, { start: "a", end: "b", via: [[50, 30]] }), [[0, 0], [50, 30], [100, 0]]);
  assert.equal(routePoints(world, { start: "a", end: "nowhere" }), null);
  const t = trimPath([[0, 0], [100, 0]], 14);
  near(t[0], [14, 0]); near(t[1], [86, 0]);
  assert.deepEqual(trimPath([[0, 0], [20, 0]], 14), []); // shorter than both ends together: nothing drawn
  const bent = trimPath([[0, 0], [10, 0], [10, 50]], 14); // the first stretch is shorter than the cut: it goes through the bend
  near(bent[0], [10, 4]);
});

import { goPath, goPose } from "../page/worldlayout.js";

test("goPath and goPose walk the map past the stage", () => {
  const w = { places: [{ set: "a", at: [0, 0] }, { set: "b", at: [100, 0], heading: 0 }], routes: [{ id: "r", start: "a", end: "b", via: [[50, 0]], surface: "road", width: 4 }] };
  const p = goPath(w, "a", "b", "r");
  assert.equal(Math.round(p.length), 100);
  assert.deepEqual(goPath(w, "a", "a"), null);
  assert.deepEqual(goPath(w, "a", "b", "nope"), null);
  const start = goPose(p, 0), mid = goPose(p, 50), end = goPose(p, 100);
  assert.ok(Math.abs(start.x) < 1e-9 && Math.abs(start.z) < 1e-9 && Math.abs(start.rot) < 1e-9); // the stage as ever
  assert.ok(Math.abs(mid.x + 50) < 1e-6 && Math.abs(mid.z) < 1e-6); // a straight road along +x: the map slides back by 50
  assert.ok(Math.abs(end.x + 100) < 1e-6 && Math.abs(end.rot) < 1e-9); // b's frame, b at the origin
  const back = goPath(w, "b", "a"); // the other way: reversed route; here the stage is b (map turns by its heading)
  assert.equal(Math.round(back.length), 100);
});

import { hopBox, hopLine } from "../page/worldlayout.js";

test("hopLine: a straight run zigzags, ends stay put, the box holds the line", () => {
  const w = { places: [{ set: "a", at: [0, 0] }, { set: "b", at: [100, 0] }] };
  const line = hopLine(goPath(w, "a", "b"));
  assert.deepEqual(line.pts[0], [0, 0]);
  assert.deepEqual(line.pts[line.pts.length - 1], [100, 0]);
  assert.ok(line.length > 100 && line.length < 125); // longer than the straight run, not wildly
  assert.ok(Math.max(...line.pts.map((p) => Math.abs(p[1]))) > 3); // it swings off the straight line
  const b = hopBox(line, 10);
  assert.ok(b.hx >= 60 && b.cx === 50);
});

test("armyCells: an army follows the line, front at the drawn head, nothing before the start", async () => {
  const { hopLine, armyCells } = await import("../page/worldlayout.js");
  const line = hopLine({ pts: [[0, 0], [0, -100]], cum: [0, 100], length: 100 });
  assert.equal(armyCells(line, 0, 50, 2).length, 0);
  const early = armyCells(line, 0.1, 50, 2), late = armyCells(line, 1, 50, 2);
  assert.ok(early.length > 0 && early.length < 50 && late.length === 50);
  assert.ok(Math.abs(late[0].z - -100) < 12 && late.every((c) => Number.isFinite(c.x) && Number.isFinite(c.rot)));
});
