// sliceFraming (motion.js): the camera that shows a cutaway set's whole slice. No browser.
import test from "node:test";
import assert from "node:assert/strict";
import { sliceFraming } from "../page/motion.js";

const box = (at, size) => ({ shape: "box", at, size });
const spec = { cutaway: 8, pieces: [box([0, 0.012, -2], [80, 0.02, 0.2]), box([5, 2.3, -6], [4, 4.6, 2]), box([-0.2, -3.4, 0.5], [12, 0.9, 0.06]), box([5.5, -3.4, 0.5], [3.6, 2.4, 0.06])] };

test("sliceFraming: centres on the underground pieces and backs off until the slice fits a 9:16 frame", () => {
  const f = sliceFraming(spec, 50, 9 / 16);
  assert.ok(Math.abs(f.cx - 0) < 1, "x centre of tunnel + vault (the 80-wide street decal is ignored)");
  assert.ok(f.cy < 0 && f.cy > -3, "y centre between the tallest piece and the earth floor");
  const halfW = f.d * Math.tan((50 * Math.PI) / 360) * (9 / 16);
  assert.ok(halfW >= 6.9, "half the frame's width covers the underground span (-6.2..7.3)");
});
