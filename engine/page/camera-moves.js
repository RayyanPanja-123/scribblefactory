// Cinematic camera moves for hero shots (and, later, @cam): a keyed rig and named presets. Every move is a pure function of
// (u, camera, t): u = 0..1 of the shot, t = seconds in (drift needs it, never a clock), so any frame renders alike in any order.
// What the engine already has (motion.js pathAt / pathAtT: engine-cam keyframes with per-segment ease and fov; hero/camera.js `rig`:
// one centripetal path, one ease, a constant roll) is left alone. This adds: per-segment easing on a CENTRIPETAL path (no
// overshoot or loops between close points), fov and roll KEYED along the path, handheld drift, and presets built on subject + size.
//
//   move({ pos: [[x,y,z] | { p: [x,y,z], t?, ease? }, ...], look: [...same], fov: 40 | [a, b, ...], roll: 0 | [..] (radians),
//          drift: 0.015 (metres), ease: "io" (default of a segment with no ease of its own), centripetal: true }) -> (u, cam, t) => void
//   named("orbit-slow", { target: [0, 1, 0], size: 1.7, ...preset options }) -> the same kind of function; PRESETS lists the names.
//   resolveCam(spec) -> a function for a kit's `cam` param: a function as is, { preset, ...opts } through named(), else null.
import * as THREE from "three";

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
/** segment easings by name (a key's `ease` is the easing of the segment it leaves) */
export const EASE = {
  lin: (t) => t, linear: (t) => t,
  io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  in: (t) => t * t * t, out: (t) => 1 - Math.pow(1 - t, 3),
  "out-quint": (t) => 1 - Math.pow(1 - t, 5), "in-out-sine": (t) => -(Math.cos(Math.PI * t) - 1) / 2,
};

/** the keys of a path: points or { p, t, ease }; t defaults to even spacing */
function keys(list, base) {
  const ks = list.map((k, i) => (Array.isArray(k) ? { p: k } : { ...k }));
  ks.forEach((k, i) => { k.t ??= ks.length > 1 ? i / (ks.length - 1) : 0; k.ease ??= base; });
  return ks;
}

/** a path through the keys: u -> { point, s } where s is the eased progress 0..1 along the keys (fov / roll ride it) */
function path(list, base, centripetal) {
  const ks = keys(list, base), pts = ks.map((k) => new THREE.Vector3(...k.p));
  if (pts.length === 1) pts.push(pts[0].clone().add(new THREE.Vector3(1e-4, 0, 0)));
  const curve = new THREE.CatmullRomCurve3(pts, false, centripetal ? "centripetal" : "catmullrom");
  const n = pts.length;
  return (u) => {
    const x = clamp(u);
    let i = 0;
    while (i < ks.length - 2 && x >= ks[i + 1].t) i++;
    const a = ks[i], b = ks[Math.min(i + 1, ks.length - 1)], span = b.t - a.t || 1;
    const f = (EASE[a.ease] ?? EASE.io)(clamp((x - a.t) / span)), s = ks.length > 1 ? (i + f) / (ks.length - 1) : 0;
    return { point: curve.getPoint(clamp(s)), s };
  };
}

/** a value keyed evenly along the eased progress s: a number, or a list lerped */
const keyed = (v, s) => {
  if (!Array.isArray(v)) return v;
  const x = clamp(s) * (v.length - 1), i = Math.min(v.length - 2, Math.floor(x));
  return v.length === 1 ? v[0] : lerp(v[i], v[i + 1], x - i);
};

export function move({ pos, look, fov = 40, roll = 0, drift = 0.015, ease = "io", centripetal = true }) {
  const P = path(pos, ease, centripetal), L = path(look, ease, centripetal);
  return (u, cam, t = 0) => {
    const { point, s } = P(u), at = L(u).point;
    cam.position.copy(point);
    // handheld: slow incommensurate sines (a breath, a drift), never random; scaled by `drift` metres
    cam.position.x += (Math.sin(t * 1.7) + 0.5 * Math.sin(t * 3.1 + 2)) * drift * 0.7;
    cam.position.y += (Math.sin(t * 2.3 + 1) + 0.4 * Math.sin(t * 4.3)) * drift * 0.5;
    cam.lookAt(at);
    cam.rotateZ(keyed(roll, s) + Math.sin(t * 1.3) * drift * 0.12);
    cam.fov = keyed(fov, s); cam.updateProjectionMatrix();
  };
}

const V = (a) => new THREE.Vector3(...a);
const polar = (target, az, el, r) => [target[0] + Math.sin(az) * Math.cos(el) * r, target[1] + Math.sin(el) * r, target[2] + Math.cos(az) * Math.cos(el) * r];
const DEG = Math.PI / 180;

/** presets: factories of (opts) -> move. Common opts: target [x,y,z] (what the camera frames), size (the subject's height in world
 *  units: distances scale with it), drift, and each preset's own below. */
export const PRESETS = {
  /** push in from a distance to a tight close-up, a hair of orbit. opts: dist (end distance, default 2.2 sizes), az (deg) */
  "macro-push-in": ({ target = [0, 1, 0], size = 1, dist = 2.2, az = -25, fov = [36, 26], ...o } = {}) => {
    const r = dist * size;
    return move({ pos: [polar(target, az * DEG, 0.12, r * 2.1), polar(target, az * 0.4 * DEG, 0.07, r * 1.35), polar(target, az * 0.1 * DEG, 0.03, r)],
      look: [target], fov, ease: "out", drift: 0.008 * size, ...o });
  },
  /** from street level, craning up and over to reveal the subject. opts: dist, low (m above the ground at the start), high (m at the end) */
  "crane-up-reveal": ({ target = [0, 1, 0], size = 1, dist = 4, low = 0.15, high = 1.8, fov = [44, 32], az = -12, ...o } = {}) => {
    const r = dist * size, lo = target[1] - size * (1 - low) * 0.5, hi = target[1] + high * size;
    return move({ pos: [[...polar(target, az * DEG, 0, r * 1.15).map((v, i) => (i === 1 ? lo : v))], [...polar(target, az * 0.5 * DEG, 0, r).map((v, i) => (i === 1 ? lerp(lo, hi, 0.55) : v))],
      [...polar(target, 0, 0, r * 0.8).map((v, i) => (i === 1 ? hi : v))]],
      look: [[target[0], target[1] - size * 0.2, target[2]], [target[0], target[1], target[2]]], fov, ease: "io", drift: 0.012 * size, ...o });
  },
  /** a slow arc round the subject at constant radius. opts: dist, degrees (swept), az (start, deg), height (m above the target), roll */
  "orbit-slow": ({ target = [0, 1, 0], size = 1, dist = 3, degrees = 50, az = -25, height = 0.3, fov = 34, roll = 0, ...o } = {}) => {
    const r = dist * size, n = Math.max(3, Math.ceil(degrees / 15) + 1);
    const pos = Array.from({ length: n }, (_, i) => { const p = polar(target, (az + (degrees * i) / (n - 1)) * DEG, 0, r); p[1] = target[1] + height * size; return p; });
    return move({ pos, look: [target], fov, roll, ease: "in-out-sine", drift: 0.006 * size, ...o });
  },
  /** a fast pull-back from close to wide with a lateral whip and a settling roll. opts: dist (start), far (end, in sizes) */
  "whip-pull-back": ({ target = [0, 1, 0], size = 1, dist = 0.9, far = 5, fov = [26, 50], ...o } = {}) => {
    const a = dist * size, b = far * size;
    return move({ pos: [polar(target, -0.15, 0.05, a), polar(target, 0.12, 0.1, lerp(a, b, 0.55)), polar(target, 0.02, 0.12, b)],
      look: [target], fov, roll: [0.09, -0.03, 0], ease: "out-quint", drift: 0.01 * size, ...o });
  },
  /** a straight track alongside a moving or still subject. opts: from, to ([x,y,z], required), look ("target" fixed point, or "ahead": a point ahead along the track) */
  "dolly-along": ({ target = [0, 1, 0], size = 1, from, to, look = "target", ahead = 0.3, fov = 36, ...o } = {}) => {
    if (!from || !to) throw new Error('dolly-along needs { from: [x,y,z], to: [x,y,z] }');
    const a = V(from), b = V(to), at = (k) => a.clone().lerp(b, k).toArray();
    return move({ pos: [from, at(0.5), to], look: look === "ahead" ? [0, 0.5, 1].map((k) => a.clone().lerp(b, clamp(k + ahead)).setY(target[1]).toArray()) : [target],
      fov, ease: "lin", drift: 0.01 * size, ...o });
  },
};

/** a preset by name: named("orbit-slow", { target, size, ... }) -> (u, cam, t) => void */
export function named(name, opts) {
  const f = PRESETS[name];
  if (!f) throw new Error(`camera move "${name}": unknown (${Object.keys(PRESETS).join(" | ")})`);
  return f(opts);
}

/** a hero kit's `cam` param: a function is used as is; { preset: "orbit-slow", ...opts } becomes that move; anything else (null or a
 *  kit's own { pos, look, fov } spec) returns null so the kit keeps its own rig */
export const resolveCam = (spec) => (typeof spec === "function" ? spec : spec?.preset ? named(spec.preset, spec) : null);
