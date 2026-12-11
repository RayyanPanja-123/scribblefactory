// Run: npm test (in engine/). Camera moves (page/camera-moves.js): pure maths, no browser. Proves every preset is a finite, pure
// function of (u, t), keys land on their points, per-segment easing and keyed fov / roll work, and each preset does what its name says.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { EASE, PRESETS, move, named, resolveCam } from "../page/camera-moves.js";

const at = (f, u, t = 0) => { const c = new THREE.PerspectiveCamera(); f(u, c, t); return { p: c.position.clone(), fov: c.fov, q: c.quaternion.clone(), c }; };
const near = (a, b, eps = 1e-6) => assert.ok(a.distanceTo(b) <= eps, `${a.toArray()} vs ${b.toArray()}`);
const T0 = [0, 1, 0];

test("a move is a pure function of (u, t): any order, any number of calls", () => {
  const f = named("orbit-slow", { target: T0, size: 1.7, roll: [0, 0.1] });
  const a = at(f, 0.37, 1.2); at(f, 0.9, 5); at(f, 0.1, 0.3);
  const b = at(f, 0.37, 1.2);
  near(a.p, b.p, 0); assert.equal(a.fov, b.fov); assert.ok(a.q.equals(b.q));
});

test("every preset is finite along the whole shot", () => {
  const opts = { target: T0, size: 1.7, from: [-4, 1.5, 6], to: [4, 1.5, 6] };
  for (const name of Object.keys(PRESETS)) {
    const f = named(name, opts);
    for (let u = 0; u <= 1.0001; u += 0.05) { const r = at(f, u, u * 3); assert.ok([...r.p.toArray(), r.fov, ...r.q.toArray()].every(Number.isFinite), `${name} at ${u}`); }
  }
  assert.throws(() => named("nope"), /unknown/); assert.throws(() => named("dolly-along", {}), /needs/);
});

test("keys land on their points; a key's ease shapes the segment it leaves; fov and roll are keyed", () => {
  const spec = { pos: [[0, 0, 10], { p: [10, 0, 10], ease: "in" }, [10, 0, 0]], look: [[0, 0, 0]], fov: [20, 40, 60], roll: [0, 0.5, 0], drift: 0 };
  const f = move(spec);
  near(at(f, 0).p, new THREE.Vector3(0, 0, 10)); near(at(f, 1).p, new THREE.Vector3(10, 0, 0));
  near(at(f, 0.5).p, new THREE.Vector3(10, 0, 10)); assert.equal(at(f, 0).fov, 20); assert.equal(at(f, 0.5).fov, 40); assert.equal(at(f, 1).fov, 60);
  const slow = move({ ...spec, pos: [{ p: [0, 0, 10], ease: "in" }, [10, 0, 10], [10, 0, 0]] }), fast = move({ ...spec, pos: [{ p: [0, 0, 10], ease: "out" }, [10, 0, 10], [10, 0, 0]] });
  assert.ok(at(slow, 0.25).p.x < at(fast, 0.25).p.x, "an `in` segment starts slower than an `out` one");
  assert.ok(Math.abs(at(f, 0.5).c.rotation.z) > 0.2 || Math.abs(new THREE.Euler().setFromQuaternion(at(f, 0.5).q, "YXZ").z) > 0.2, "roll applied at the middle key");
  assert.ok(EASE.io(0.5) === 0.5 && EASE.out(0) === 0 && EASE.in(1) === 1);
});

test("a centripetal path does not overshoot between close keys", () => {
  const spec = { pos: [[0, 0, 5], [0.1, 0, 5], [10, 0, 5], [10.1, 0, 5]], look: [[0, 0, 0]], drift: 0, ease: "lin" };
  const c = move(spec), u = move({ ...spec, centripetal: false });
  let over = 0, overU = 0;
  for (let k = 0; k <= 60; k++) { const x = at(c, k / 60).p.x, y = at(u, k / 60).p.x; over = Math.max(over, -x, x - 10.1); overU = Math.max(overU, -y, y - 10.1); }
  assert.ok(over < 0.05, `centripetal overshoots by ${over}`); assert.ok(over <= overU + 1e-9);
});

test("presets do what their name says", () => {
  const D = (f, u) => at(f, u).p.distanceTo(new THREE.Vector3(...T0));
  const push = named("macro-push-in", { target: T0, size: 1 }), pull = named("whip-pull-back", { target: T0, size: 1 }), orbit = named("orbit-slow", { target: T0, size: 1, dist: 3, height: 0 });
  assert.ok(D(push, 0) > D(push, 0.5) && D(push, 0.5) > D(push, 1), "push-in closes");
  assert.ok(at(push, 1).fov < at(push, 0).fov, "push-in narrows the lens");
  assert.ok(D(pull, 0) < D(pull, 0.5) && D(pull, 0.5) < D(pull, 1), "pull-back opens");
  assert.ok(at(pull, 0.1).p.distanceTo(at(pull, 0).p) > at(pull, 1).p.distanceTo(at(pull, 0.9).p), "pull-back is fast first");
  for (const u of [0, 0.3, 0.7, 1]) assert.ok(Math.abs(D(orbit, u) - 3) < 0.15, `orbit radius at ${u}`);
  assert.ok(at(orbit, 1).p.x > at(orbit, 0).p.x, "orbit sweeps round");
  const crane = named("crane-up-reveal", { target: T0, size: 1.7 });
  assert.ok(at(crane, 0).p.y < at(crane, 0.5).p.y && at(crane, 0.5).p.y < at(crane, 1).p.y, "crane rises");
  const dolly = named("dolly-along", { target: T0, from: [-4, 1.5, 6], to: [4, 1.5, 6] });
  assert.ok(at(dolly, 0.25).p.x < at(dolly, 0.75).p.x && at(dolly, 0.5).p.z === 6, "dolly tracks sideways");
});

test("resolveCam: a function, a preset spec, or null for the kit's own rig", () => {
  const fn = () => {};
  assert.equal(resolveCam(fn), fn); assert.equal(resolveCam(null), null); assert.equal(resolveCam({ pos: [[0, 0, 1]], look: [[0, 0, 0]] }), null);
  assert.equal(typeof resolveCam({ preset: "orbit-slow", target: T0 }), "function");
});
