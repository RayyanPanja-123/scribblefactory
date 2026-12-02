import test from "node:test";
import assert from "node:assert/strict";
import { FX_KINDS, emit, tailOf } from "../page/fx3d.js";

test("every kind is a pure function of (seed, t)", () => {
  for (const k of FX_KINDS) {
    const a = emit(k, ["s", 1], 0.5, { dur: 2 }), b = emit(k, ["s", 1], 0.5, { dur: 2 });
    assert.deepEqual(a, b);
    assert.ok(a.length > 0, k);
    assert.notDeepEqual(a, emit(k, ["s", 2], 0.5, { dur: 2 }));
  }
});

test("a stream stops after its window plus the tail; bursts die out", () => {
  for (const k of FX_KINDS) assert.equal(emit(k, "x", 1 + tailOf(k) + 1.5, { dur: 1 }).length, 0, k);
  assert.equal(emit("fire", "x", -0.1, { dur: 1 }).length, 0);
});

test("a trail stays behind a moving origin", () => {
  const origin = (tb) => [tb * 4, 0, 0];
  const ps = emit("trail", "x", 1.5, { dur: 2, origin });
  const xs = ps.map((p) => p.x);
  assert.ok(Math.min(...xs) < 4.5 && Math.max(...xs) > 5, "spread along the path");
});
