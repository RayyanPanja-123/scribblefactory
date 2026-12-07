// Particle effects (@fx fire | smoke | sparks | explode | hit | dust | debris, and a World Item's `emitters`): fire, smoke, sparks, an
// explosion's fireball and column, a trail behind a flying item. Pure and stateless like the rest of the engine: every
// particle is a function of (seed, kind, emitter time t, which particle, which cycle), so any frame renders alone and
// every chunk, still and the final video agree. No THREE here (main.js draws the list as soft points).

import { rng } from "./rng.js";

/** per kind: life (s of one particle, +- spread), n (particles per life: the emission density), burst (s over which a
 *  burst is born; 0: a steady stream), add (additive light, else ordinary alpha), reach (s a stream's last particle can
 *  still live after emission stops) */
export const FX = {
  fire: { life: 0.95, n: 38, burst: 0, add: true },
  smoke: { life: 2.4, n: 30, burst: 0, add: false },
  sparks: { life: 0.8, n: 46, burst: 0.2, add: true },
  explode: { life: 1.9, n: 120, burst: 0.1, add: true },
  hit: { life: 0.4, n: 22, burst: 0.04, add: true },
  trail: { life: 1.0, n: 48, burst: 0, add: true },
  dust: { life: 1.8, n: 34, burst: 0.15, add: false }, // a low tan cloud rolling out along the ground (impacts, collapses, landings)
  debris: { life: 1.3, n: 24, burst: 0.05, add: false }, // chunks thrown out, falling and settling on the floor
};
export const FX_KINDS = Object.keys(FX);
/** how long after its emission window a kind still has particles alive (s) */
export const tailOf = (kind) => FX[kind].life * 1.3;

/** where on its target a kind sits (world y above the target's feet / an item's base) */
export const ANCHOR_Y = { fire: 0.1, smoke: 1.5, sparks: 1.0, explode: 0.6, hit: 1.1, trail: 0.2, debris: 0.5, dust: 0.15 };

const lerp = (a, b, u) => a + (b - a) * u;
const ramp = (stops, f) => { // stops: [[f, [r, g, b]], ...] ascending
  for (let i = 1; i < stops.length; i++) if (f <= stops[i][0]) {
    const [f0, c0] = stops[i - 1], [f1, c1] = stops[i], u = (f - f0) / (f1 - f0 || 1);
    return c0.map((v, k) => lerp(v, c1[k], u));
  }
  return stops.at(-1)[1];
};
const FLAME = [[0, [1, 0.97, 0.7]], [0.25, [1, 0.72, 0.2]], [0.6, [0.95, 0.35, 0.08]], [1, [0.35, 0.1, 0.05]]];
const SMOKE = [[0, [0.28, 0.27, 0.27]], [1, [0.62, 0.62, 0.64]]];
const DIRT = [[0, [0.45, 0.36, 0.28]], [1, [0.3, 0.27, 0.25]]];
const DUST = [[0, [0.82, 0.72, 0.55]], [1, [0.72, 0.68, 0.62]]];
const SPARK = [[0, [1, 1, 0.8]], [0.5, [1, 0.75, 0.25]], [1, [0.9, 0.3, 0.1]]];
const HOT = [[0, [1, 1, 0.9]], [0.2, [1, 0.8, 0.3]], [0.55, [0.95, 0.4, 0.1]], [1, [0.3, 0.1, 0.06]]];

/** one particle of `kind` at age a (s) of life life (frac f = a / life), from its own seeded draw R: { p: offset [x, y, z]
 *  from where it was born, size (world units), a (alpha 0..1), c [r, g, b], add } */
function one(kind, R, a, life) {
  const f = a / life, sizeJ = 0.8 + 0.4 * R();
  switch (kind) {
    case "fire": {
      const vx = (R() - 0.5) * 0.35, vz = (R() - 0.5) * 0.2, vy = 0.8 + 0.9 * R();
      return { p: [vx * a + 0.06 * Math.sin(9 * a + vx * 20), vy * a, vz * a], size: 0.28 * sizeJ * (1 - 0.65 * f), a: Math.pow(1 - f, 1.1), c: ramp(FLAME, f), add: true };
    }
    case "smoke": {
      const vx = (R() - 0.5) * 0.35, vz = (R() - 0.5) * 0.25, vy = 0.45 + 0.4 * R();
      return { p: [vx * a + 0.12 * Math.sin(2 * a + vx * 9), vy * a, vz * a], size: (0.2 + 0.7 * f) * sizeJ, a: 0.5 * Math.sin(Math.PI * Math.min(1, f)) * 0.9, c: ramp(SMOKE, f), add: false };
    }
    case "sparks": {
      const th = R() * Math.PI * 2, el = 0.25 + 1.1 * R(), sp = 2 + 3.2 * R();
      const vx = Math.cos(th) * Math.cos(el) * sp, vz = Math.sin(th) * Math.cos(el) * sp * 0.5, vy = Math.sin(el) * sp;
      return { p: [vx * a, Math.max(0, vy * a - 4.9 * a * a), vz * a], size: 0.055 * sizeJ * (1 - 0.5 * f), a: Math.pow(1 - f, 0.7), c: ramp(SPARK, f), add: true };
    }
    case "hit": {
      const th = R() * Math.PI * 2, sp = 1.5 + 2.2 * R();
      return { p: [Math.cos(th) * sp * a, Math.sin(th) * sp * a * 0.8, (R() - 0.5) * 0.3 * a], size: 0.06 * sizeJ * (1 - 0.4 * f), a: 1 - f, c: ramp(SPARK, f * 0.6), add: true };
    }
    case "dust": { // puffs thrown out fast along the ground, braking as they swell, then thinning while they drift up
      const th = R() * Math.PI * 2, sp = 1.2 + 2.2 * R(), r = (sp * (1 - Math.exp(-2.5 * a))) / 2.5;
      return { p: [Math.cos(th) * r, 0.05 + 0.35 * f * (0.6 + R() * 0.8) + 0.25 * Math.sin(Math.PI * Math.min(1, f)) * R(), Math.sin(th) * r * 0.5],
        size: (0.35 + 1.0 * Math.sqrt(f)) * sizeJ, a: 0.9 * Math.min(1, 6 * f + 0.15) * Math.pow(1 - f, 1.4), c: ramp(DUST, f), add: false };
    }
    case "debris": {
      const th = R() * Math.PI * 2, el = 0.35 + 1.0 * R(), sp = 2.2 + 3.4 * R(), k = R();
      const vx = Math.cos(th) * Math.cos(el) * sp, vz = Math.sin(th) * Math.cos(el) * sp * 0.5, vy = Math.sin(el) * sp;
      return { p: [vx * a, vy * a - 4.9 * a * a, vz * a], size: (0.09 + 0.1 * R()) * sizeJ, a: Math.min(1, 3 * (1 - f)), c: ramp(DIRT, k), add: false };
    }
    case "trail": {
      const vx = (R() - 0.5) * 0.2, vy = 0.1 + 0.3 * R();
      return { p: [vx * a, vy * a, (R() - 0.5) * 0.1 * a], size: 0.3 * sizeJ * (1 - 0.5 * f), a: Math.pow(1 - f, 1.3), c: ramp(FLAME, f * 0.8), add: true };
    }
  }
}

/** an explosion is two things at once: a fireball (additive, flying out with drag) and a smoke column that rises and
 *  swells (ordinary alpha). `which` picks the particle's part from its index so the two thin out together. */
function blast(R, a, life, i) {
  if (i % 3 === 0) { // smoke column: slower, rises, grows
    const vx = (R() - 0.5) * 1.2, vz = (R() - 0.5) * 0.8, vy = 1.1 + 1.0 * R(), f = a / life;
    return { p: [vx * a, vy * a + 0.3, vz * a], size: (0.3 + 0.9 * f) * (0.8 + 0.4 * R()), a: 0.55 * Math.sin(Math.PI * Math.min(1, f)), c: ramp(SMOKE, f * 0.7), add: false };
  }
  const th = R() * Math.PI * 2, el = (R() - 0.35) * 1.6, sp = 1.8 + 2.6 * R(), f = a / (life * 0.7);
  const r = sp * (1 - Math.exp(-3 * a)) / 3 * 1.4;
  return { p: [Math.cos(th) * Math.cos(el) * r, Math.max(0, Math.sin(el) * r * 0.9 + 0.2 * a), Math.sin(th) * Math.cos(el) * r * 0.6],
    size: (0.22 + 0.5 * Math.sin(Math.PI * Math.min(1, f) * 0.8)) * (0.8 + 0.4 * R()), a: Math.pow(Math.max(0, 1 - f), 0.9), c: ramp(HOT, Math.min(1, f)), add: true };
}

/** the particles of one effect at emitter time t (s since it started):
 *   kind        a key of FX
 *   seed        string/number keys the effect's randomness derives from
 *   dur         seconds of emission (Infinity: a continuous emitter, e.g. an item's fire); a stream starts empty at t = 0
 *   origin(tb)  [x, y, z] where the emitter is at time tb (a particle is born there and drifts from it: a trail stays
 *               behind a moving emitter)
 *   scale       size multiplier
 *   count       particles per life (default: the kind's own); floor: a world y nothing falls below (debris settles on it)
 *  Returns [{ x, y, z, size, a, c: [r, g, b], add }] for the particles alive at t. Pure. */
export function emit(kind, seed, t, { dur = 1, origin, scale = 1, count = null, floor = null } = {}) {
  const K = FX[kind], out = [];
  if (!K || t < 0) return out;
  const stream = K.burst === 0, life = K.life;
  const n = count ?? K.n;
  // stream: particle i is reborn every `life`, staggered, as long as its birth falls inside the emission window;
  // burst: one cycle, born over K.burst seconds
  const cycles = stream ? (Number.isFinite(dur) ? Math.ceil(dur / life) + 1 : Math.floor(t / life) + 2) : 1;
  const first = stream ? Math.max(0, Math.floor((t - life * 1.3) / life) - 1) : 0;
  for (let c = first; c < cycles; c++) {
    for (let i = 0; i < n; i++) {
      const tb = stream ? c * life + (i / n) * life : (i / n) * K.burst;
      if (tb > t || (Number.isFinite(dur) && tb >= dur)) continue;
      const R = rng(...[].concat(seed), kind, i, c), jl = life * (0.75 + 0.5 * R());
      const age = t - tb;
      if (age >= jl) continue;
      const q = kind === "explode" ? blast(R, age, jl, i) : one(kind, R, age, jl);
      if (!q || q.a <= 0.003) continue;
      const o = origin ? origin(tb) : [0, 0, 0];
      const y = o[1] + q.p[1] * scale;
      out.push({ x: o[0] + q.p[0] * scale, y: floor == null ? y : Math.max(floor, y), z: o[2] + q.p[2] * scale, size: q.size * scale, a: Math.min(1, q.a) * (q.add ? 0.3 : 0.8), c: q.c, add: q.add });
    }
  }
  return out;
}
