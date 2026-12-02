import test from "node:test";
import assert from "node:assert/strict";
import { MOB, layoutMob } from "../page/crowd.js";

test("layoutMob: pure, in rows behind the stage, inside the width", () => {
  const a = layoutMob(7, { count: 300, width: 12 }), b = layoutMob(7, { count: 300, width: 12 });
  assert.deepEqual(a, b);
  assert.equal(a.length, 300);
  assert.ok(a.every((p) => p.z <= MOB.front && p.look >= 0 && p.look < MOB.looks && p.phase >= 0 && p.phase < 1));
  assert.ok(a.every((p) => Math.abs(p.x) <= 6 + MOB.spacing));
  assert.notDeepEqual(a, layoutMob(8, { count: 300, width: 12 }));
  assert.ok(new Set(a.map((p) => p.look)).size > 6, "the looks vary");
  assert.equal(layoutMob(1, { count: 3, width: 9 }).length, 3);
});
