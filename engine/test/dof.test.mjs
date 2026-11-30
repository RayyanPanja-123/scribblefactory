// Depth of field (motion.js dofBlur): per angle, scaled by frame height, off for wides. Run: node --test test/dof.test.mjs (in engine/).
import assert from "node:assert/strict";
import { test } from "node:test";
import { dofBlur } from "../page/motion.js";

test("dofBlur: wides and empty stages stay sharp, closer angles blur, 1080 p scales with the frame", () => {
  const shot = (angle, n = 1) => ({ camera: { angle }, actors: Array(n).fill({}) });
  assert.equal(dofBlur(shot("wide"), 1920), 0);
  assert.equal(dofBlur(shot("close", 0), 1920), 0);
  assert.ok(dofBlur(shot("close"), 1920) > dofBlur(shot("medium"), 1920) && dofBlur(shot("medium"), 1920) > 0);
  assert.equal(dofBlur(shot("close"), 1080), +(dofBlur(shot("close"), 1920) * 1080 / 1920).toFixed(1));
});
