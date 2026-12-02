// @mob: a massed crowd (up to 400) behind the stage. The layout is pure (seed + the mob's numbers), so every chunk, still
// and the final video put each person in the same place; main.js draws them as one instanced mesh from a pose atlas
// (LOOKS looks x FRAMES mood poses, drawn once per series and mood).
import { rng } from "./rng.js";

export const MOB = { looks: 12, frames: 4, cell: 256, cols: 6, spacing: 0.5, front: -2.2, rowGap: 0.5 };

/** the people of a mob: [{ x, z, look, phase, scale }] in rows from z MOB.front backward, each row staggered half a step,
 *  every spot jittered; look picks one of MOB.looks atlas looks, phase offsets its pose cycle (a crowd never moves in sync) */
export function layoutMob(seed, { count, width }) {
  const perRow = Math.max(1, Math.min(count, Math.floor(width / MOB.spacing))), step = width / perRow, out = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / perRow), c = i % perRow, R = rng(seed, "mob", i);
    out.push({ x: -width / 2 + (c + 0.5 + (r % 2 ? 0.5 : 0) + (R() - 0.5) * 0.4) * step, z: MOB.front - r * MOB.rowGap - R() * 0.15,
      look: Math.floor(R() * MOB.looks), phase: R(), scale: 0.92 + 0.16 * R() });
  }
  return out;
}
