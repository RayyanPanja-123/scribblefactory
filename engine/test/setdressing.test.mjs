// Set dressing's pure parts (world.js): label fitting and the light shaft's quad. Drawing is exercised by the set preview.
import assert from "node:assert/strict";
import { test } from "node:test";
import { labelFit, shaftQuad } from "../page/world.js";

test("labelFit: height is size x margin, shrunk to fit the face, ratio kept", () => {
  const [w, h] = labelFit({ size: 0.3 }, 5, 4, 1);
  assert.ok(Math.abs(h - 0.42) < 1e-9 && Math.abs(w - 2.1) < 1e-9, "fits: unchanged");
  const [w2, h2] = labelFit({ size: 0.3 }, 5, 1, 1); // 2.1 wide on a 1 wide face
  assert.ok(w2 <= 0.94 + 1e-9 && Math.abs(w2 / h2 - 5) < 1e-9);
  const [, h3] = labelFit({ size: 1 }, 1, 9, 0.5); // too tall for a flat strip
  assert.ok(h3 <= 0.47 + 1e-9);
});

test("shaftQuad: top at the window, bottom on the floor, leaning with the angle and widening", () => {
  const q = shaftQuad({ at: [1, 3, -2.5], width: 1, angle: 0 });
  assert.deepEqual(q.slice(0, 6), [0.5, 3, -2.5, 1.5, 3, -2.5]);
  assert.ok(q[7] < 0.05 && q[10] < 0.05, "bottom on the floor");
  assert.ok(q[9] - q[6] > q[3] - q[0], "flares");
  const lean = shaftQuad({ at: [0, 3, 0], width: 1, angle: 45 });
  assert.ok(Math.abs((lean[6] + lean[9]) / 2 - 3) < 1e-9, "45 degrees over 3 units lands 3 along x");
});

// buildSet with a stub canvas (no browser): runs the stage clearance check and the label / shaft / cutaway code paths
const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === "measureText" ? () => ({ width: 200 }) : () => ({ addColorStop() {} })), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };

test("buildSet: labels, shafts and a cutaway ground build; underground pieces skip the stage clearance", async () => {
  const { setLibrary } = await import("../page/library.js");
  const { buildSet } = await import("../page/world.js");
  const sign = { shape: "box", at: [0, 2, -2.5], size: [2, 0.5, 0.05], color: "#2b3f55", label: { text: "CELL 24", plate: "#f4efe4" } };
  const floorMark = { shape: "box", at: [0, 0.012, 0.2], size: [1, 0.02, 0.8], color: "#7d3a4a", label: { text: "24" } };
  const base = { id: "t", name: "T", kind: "outdoor", floor: "#888888", back: "#9fd0f2", pieces: [sign, floorMark] };
  const tunnel = { shape: "box", at: [0, -3, 0.53], size: [12, 0.9, 0.06], color: "#2a1d16" };
  const sets = [
    { ...base, id: "plain", shafts: [{ at: [2, 3, -2.4], angle: -30 }] },
    { ...base, id: "cut", kind: "indoor", cutaway: 8, pieces: [...base.pieces, tunnel] },
    { ...base, id: "bad", pieces: [tunnel, { ...sign, at: [0, 2, 0.5] }] },
  ];
  setLibrary({ sets, objects: [] });
  const plain = buildSet("plain", 1), cut = buildSet("cut", 1);
  assert.ok(plain.children.some((m) => m.isMesh && m.material.blending === 2), "the shaft is an additive mesh");
  assert.ok(cut.children.length > plain.children.length - 3, "the cutaway adds its earth block");
  assert.throws(() => buildSet("bad", 1), /stage clearance/, "a sign in front of the actors is still refused");
});

test("buildSet: a piece made only of floor decals is not solid, so a shot never hides the dock deck under the cast", async () => {
  const { setLibrary } = await import("../page/library.js");
  const { buildSet } = await import("../page/world.js");
  const deck = { shape: "box", at: [0, 0.02, 0.5], size: [44, 0.04, 5], color: "#9a968c" };
  const crate = { shape: "box", at: [-4, 0.3, -1.6], size: [0.6, 0.6, 0.6], color: "#b98a52" };
  setLibrary({ sets: [{ id: "dock", name: "Dock", kind: "outdoor", floor: "#2f6f8f", back: "#c6dcec", water: true, pieces: [deck, crate] }], objects: [] });
  const [flat, solid] = [...buildSet("dock", 1).userData.pieces.values()];
  assert.equal(flat.solid, false, "the deck");
  assert.equal(solid.solid, true, "the crate");
});

test("buildSet: tufts follow the floor colour unless the set says otherwise", async () => {
  const { setLibrary } = await import("../page/library.js");
  const { buildSet } = await import("../page/world.js");
  const sand = { id: "sand", name: "Sand", kind: "outdoor", floor: "#ecd8a0", back: "#bfe6f7", pieces: [] };
  setLibrary({ sets: [sand, { ...sand, id: "bare", tufts: false }, { ...sand, id: "grey", floor: "#888888", tufts: true }, { ...sand, id: "grey0", floor: "#888888" }], objects: [] });
  const n = (id) => buildSet(id, 1).children.length;
  assert.ok(n("sand") > n("bare"), "sand coloured floor: tufts by default, none when tufts is false");
  assert.ok(n("grey") > n("grey0"), "a grey floor gets them when asked");
});
