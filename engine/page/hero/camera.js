// Hero-shot helpers: easing, a keyed camera rig (Catmull-Rom path + eased progress + handheld drift) and a painted
// canvas texture. Pure functions of their inputs, so a module that uses them stays a pure function of the frame.
import * as THREE from "three";

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const ease = {
  lin: (t) => t,
  io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t * t,
};

/** rig({ pos: [[x,y,z]...], look: [[x,y,z]...], fov: [from, to], ease: "io", drift, roll }) -> (u, cam, t): puts `cam` at progress u
 *  (0..1) of the shot, t seconds in (drift is a slow sine sway, so it needs t, never a clock) */
export function rig({ pos, look, fov = [40, 40], ease: e = "io", drift = 0.015, roll = 0 }) {
  const path = (pts) => {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "centripetal");
    if (pts.length === 1) c.points.push(c.points[0].clone().add(new THREE.Vector3(1e-4, 0, 0))); // a curve needs two points
    return c;
  };
  const P = path(pos), L = path(look);
  return (u, cam, t) => {
    const k = ease[e](clamp(u));
    cam.position.copy(P.getPoint(k));
    cam.position.x += Math.sin(t * 1.7) * drift; cam.position.y += Math.sin(t * 2.3 + 1) * drift * 0.7;
    cam.lookAt(L.getPoint(k)); cam.rotateZ(roll + Math.sin(t * 1.3) * drift * 0.12);
    cam.fov = lerp(fov[0], fov[1], k); cam.updateProjectionMatrix();
  };
}

/** a CanvasTexture painted once by draw(ctx2d, w, h) */
export function canvasTex(w, h, draw, { repeat, srgb = true } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
