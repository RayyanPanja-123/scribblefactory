// where things stand: item and map placement, hop / go paths, shot-relative frames, head and extras boxes.
import { passBehind, actU, GIVE, STAND_UP, SIT_LAND, heldPlace } from "./actions.js";
import { all, itemDef, lookup } from "./library.js";
import { goPath, hopLine, hopBox, goPose } from "./worldlayout.js";
import { hopRibbon, hopArmy } from "./hop.js";
import { isFlight, flightU, heldFrame } from "./motion.js";
import { parallaxOf } from "./world.js";
import { stateAt, animAt, phaseOf } from "./items.js";
import { glide } from "./borrowed.js";
import { CH, skeleton, FEET_Y, HEAD_R, HAT_TOP } from "./stickman.js";
import * as THREE from "three";
import { ANGLES, CARD_H, FIG_H, FPS, H, W, camera, data, lerp, ownedProps, rad } from "./state.js";

export const growRect = (r, k) => { const mx = (r[2] - r[0]) * k, my = (r[3] - r[1]) * k; return [r[0] - mx, r[1] - my, r[2] + mx, r[3] + my]; };

/** a world's bird's-eye (t = how far the climb is, 0..1): the neighbours' sets give way to a banner at every place, which
 *  grows in as the sets drop out (t 0: all sets, no banners) */
export function placeMarkers(u, t, only = null, size = 1) {
  if (!u.flags) return;
  const g = Math.min(1, Math.max(0, (t - 0.2) / 0.3)), k = g * g * (3 - 2 * g);
  for (const w of u.places) w.visible = t < 0.3;
  u.flags.visible = k > 0.01;
  for (const f of u.flags.children) { // each banner grows from its own foot; a hop shows only its two places', sized to its own map
    f.visible = !only || only.includes(f.userData.set);
    f.scale.setScalar(Math.max(k * size, 0.01));
  }
}

/** counter the group's own move for the sky card and clouds (group.userData.far): each keeps its place and facing in the frame
 *  the camera sees. The rest position is kept in userData.rest so useSet can put it back. */
export function pinFar(group) {
  const { x, z } = group.position, r = group.rotation.y, c = Math.cos(r), s = Math.sin(r);
  for (const m of group.userData.far) {
    m.userData.rest ??= { p: m.position.clone(), r: m.rotation.y };
    const px = m.position.x - x, pz = m.position.z - z;
    m.position.x = px * c - pz * s; m.position.z = px * s + pz * c; m.rotation.y = m.userData.rest.r - r;
  }
}

export const placeAt = (a, u) => {
  const e = a.end_pos || a.start_pos, k = a.approach ? Math.min(1, u / a.approach) : u; // an approach walk ends early
  const x = lerp(a.start_pos[0], e[0], k), z = lerp(a.start_pos[1], e[1], k);
  return [x, a.behind?.length ? z + passBehind(a.behind, x) : z]; // passing behind actors in its way
};

/** screen rect [x0, y0, x1, y1] (NDC) of world points */
export function rect(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) {
    const q = p.clone().project(camera);
    x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
  }
  return [x0, y0, x1, y1];
}
export const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const hopCache = new Map(); // shot id -> the sky view of a `@go ... map` shot (null: the world or route is missing)
/** the route as a smooth red line, the box a top view must fit (stage frame), the camera distance for it, the banner size and the
 *  line itself (about 6 screen px wide at that distance) */
export function hopOf(shot) {
  if (!hopCache.has(shot.id)) {
    const world = all("worlds").find((w) => w.places.some((p) => p.set === shot.set)), path = world && goPath(world, shot.set, shot.hop.to, shot.hop.route);
    let v = null;
    if (path) {
      const line = hopLine(path), box = hopBox(line), tanH = Math.tan(rad((ANGLES[shot.camera.angle] || ANGLES.medium).fov / 2));
      const d = 1.15 * Math.max(box.hx / (tanH * (W / H)), box.hz / tanH), gap = Math.hypot(path.pts.at(-1)[0] - path.pts[0][0], path.pts.at(-1)[1] - path.pts[0][1]);
      v = { line, box, d, arrive: goPose(path, path.length), size: Math.min(0.1 * Math.max(box.hx, box.hz), 0.09 * gap), ribbon: hopRibbon(line, (6 * 2 * d * tanH) / H),
        army: shot.hop.army ? hopArmy(line, shot.hop.army, (14 * 2 * d * tanH) / H) : null }; // a squad is 14 screen px wide
    }
    hopCache.set(shot.id, v);
  }
  return hopCache.get(shot.id);
}

const goCache = new Map(); // shot id -> { path, speed } of a @go shot (null path: the world or route is missing)
/** the walk of an @go shot: the route in the stage's frame and the speed the walkers' legs have to match (the route's share of
 *  this shot over its length) */
export function goOf(shot) {
  if (!goCache.has(shot.id)) {
    const g = shot.travel.go, world = all("worlds").find((w) => w.places.some((p) => p.set === shot.set)), path = world && goPath(world, shot.set, g.to, g.route);
    const secs = (shot.end_frame - shot.start_frame) / FPS;
    goCache.set(shot.id, { path, speed: path ? Math.max(0.1, (path.length * (g.p1 - g.p0)) / secs) : shot.travel.speed });
  }
  return goCache.get(shot.id);
}
/** how fast the world passes the walkers of a travel shot (units/s) */
export const travelSpeed = (shot) => (shot.travel.go ? goOf(shot).speed : shot.travel.speed);

/** travel shot: the world scrolls against the driving item's (else the actors') facing at travel.speed; shift at held frame kf */
export function travelOf(shot, kf) {
  if (shot.travel?.go) return { dir: 1, shift: 0 }; // @go: the map turns and slides along a route instead (goOf)
  const dir = shot.travel ? (((shot.items || []).find((i) => i.driving) || shot.actors[0])?.facing === "left" ? -1 : 1) : 0;
  return { dir, shift: shot.travel ? -dir * shot.travel.speed * ((kf - shot.start_frame) / FPS) : 0 };
}

export let mapPose = null; // a walking @go shot: where the map sits this frame ({ x, z, rot }); null otherwise
/** a story item's [x, z] at shot fraction u (its path, plus a travel shot's scroll by its depth's parallax). In a walking
 *  @go shot the item belongs to the map: it stays where it stands on the ground while the map slides and turns past the cast
 *  (not the sky layer: the sky does not move with the ground) */
export function itemPlace(it, u, shift) {
  const e = it.end_pos || it.start_pos, k = isFlight(it) ? flightU(u) : u; // a far flight lands early (the camera follows it, then returns)
  const x = lerp(it.start_pos[0], e[0], k) + (it.driving ? 0 : shift * parallaxOf(it.start_pos[1])), z = lerp(it.start_pos[1], e[1], k);
  if (!mapPose || it.layer === "sky") return [x, z];
  const c = Math.cos(mapPose.rot), s = Math.sin(mapPose.rot);
  return [mapPose.x + x * c + z * s, mapPose.z - x * s + z * c];
}

/** height of an item at frame n while it falls (ShotItem.fall: y0 -> y1 under gravity g from frame `frame`, then
 *  three bounces keeping the share e of their speed each, none when e is 0): a pure function of the frame, so any frame renders alone */
export function fallY(f, n, fps) {
  const t = (n - f.frame) / fps, h = f.y0 - f.y1;
  if (t <= 0 || h <= 0) return t <= 0 ? f.y0 : f.y1;
  const t0 = Math.sqrt(2 * h / f.g);
  if (t < t0) return f.y0 - 0.5 * f.g * t * t;
  const e = f.e ?? 0.4;
  if (!e) return f.y1;
  let s = t - t0, v = Math.sqrt(2 * f.g * h) * e;
  for (let k = 0; k < 3; k++, v *= e) {
    const tb = 2 * v / f.g;
    if (s < tb) return f.y1 + v * s - 0.5 * f.g * s * s;
    s -= tb;
  }
  return f.y1;
}

/** who sits in or on a World Item at frame n: cast id -> { x, z, y: hip height, clip: world y below which it is
 *  hidden (inside: the item's clip_y) or null, mode "ride" | "sit" }. Riders take the item's seats in order (riders
 *  for the whole shot, then whoever enters, after the swap); exiters are inside until the swap. A seat follows its
 *  item's path and animation every frame. */
function perchedAt(shot, u, n, shift) {
  const out = new Map(), t = n / FPS;
  for (const it of shot.items || []) {
    const def = itemDef(shot, it), [ix, iz] = itemPlace(it, u, shift), sgn = it.facing === "left" ? -1 : 1;
    const { state } = stateAt(it, n), A = animAt(def.anims, state ?? def.states?.[0] ?? null, t, phaseOf(data.story.seed, it.id));
    // a head-on view (front / back): the seats sit across the view, along the item's z (screen right is -z seen from the front of a car facing +x)
    const at = ([sx, sy]) => (def.view ? [ix + A.dx, iz + 0.002 + (def.view === "front" ? -sgn : sgn) * sx, it.y + A.dy + sy] : [ix + A.dx + sgn * sx, iz + 0.002, it.y + A.dy + sy]);
    const of = (act, when) => shot.actors.filter((a) => a.action === act && a.item === it.id && when(a)).map((a) => a.cast_id);
    const inside = [...(it.riders || []), ...of("enter", (a) => actU(a, u) >= GIVE.swap), ...of("exit", (a) => actU(a, u) < GIVE.swap)];
    inside.forEach((c, i) => {
      const seat = (def.seats || [])[i];
      if (!seat) return;
      const [x, z, y] = at(seat);
      out.set(c, { x, z, y, clip: def.clip_y != null ? it.y + A.dy + def.clip_y : null, mode: "ride" });
    });
    // sit / stand: k 1 seated .. 0 standing at its own spot; sitting down after an approach walk eases in over
    // SIT_LAND of the rest of the shot, getting up (stand) over STAND_UP of it
    for (const a of shot.actors.filter((b) => (b.action === "sit" || b.action === "stand") && b.item === it.id)) {
      if (!def.anchors?.seat || (a.action === "sit" && a.approach && u < a.approach)) continue;
      const [x, z, y] = at(def.anchors.seat), [ox, oz] = placeAt(a, u);
      const k = a.action === "stand" ? 1 - glide(u / STAND_UP) : a.approach ? glide(actU(a, u) / SIT_LAND) : 1;
      out.set(a.cast_id, k >= 1 ? { x, z, y, clip: null, mode: "sit" } : { x: lerp(ox, x, k), z: lerp(oz, z, k), y, clip: null, mode: "sit", k });
    }
  }
  return out;
}

/** per-frame context of a shot at frame n (shot motion held at its edges, like drawShot): what every actor's pose
 *  reads. Pure: no drawing, no camera. */
export function shotFrame(shot, n) {
  const kf = Math.min(Math.max(heldFrame(data.story, shot, n), shot.start_frame), shot.end_frame - 1);
  const u = (kf - shot.start_frame) / (shot.end_frame - shot.start_frame);
  const perched = shot.items?.length ? perchedAt(shot, u, n, travelOf(shot, kf).shift) : new Map();
  const perch = (a) => (p => p && [p.x, p.z])(perched.get(a.cast_id));
  const place = (a) => perch(a) || heldPlace(a, shot.actors, placeAt, u) || placeAt(a, u);
  return { shot, n, kf, u, t: n / FPS, perched, place, owned: ownedProps.get(shot.id) || {},
    standing: shot.actors.filter((b) => !["lie", "collapse", "carried"].includes(b.action)),
    onMount: (a) => a.mount && shot.actors.some((b) => b.cast_id === a.mount) }; // falsy, not false: the riders-first sort relies on it
}

export const MOOD_HOP = 0.06; // world units a cheering figure bounces
// head box on a card (world units over the feet): head outline plus the tallest hat and a brim's reach
const HEAD_BOX = (() => {
  const s = CARD_H / CH, [, hy] = skeleton({ action: "idle" }).head;
  return { lo: (FEET_Y - hy - HEAD_R) * s, hi: (FEET_Y - hy + HAT_TOP) * s, hw: (HEAD_R + 40) * s };
})();

/** screen rect (NDC) of a head box at world (x, z) for the current camera, lifted by y */
export function headRect(x, z, y = 0) {
  camera.updateMatrixWorld();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize(), pts = [];
  for (const sx of [-1, 1]) for (const h of [HEAD_BOX.lo, HEAD_BOX.hi]) {
    pts.push(new THREE.Vector3(x, y + h, z).addScaledVector(right, sx * HEAD_BOX.hw));
  }
  return rect(pts);
}

export const INDOOR_BACK = -2.5; // the back wall stands at -2.6

/** x range at depth z where a figure's feet and head both stay in frame, for the whole shot (camera at u 0, .5, 1) */
export function visibleRange(z, camAt) {
  let lo = -Infinity, hi = Infinity;
  const ndcX = (x, y) => new THREE.Vector3(x, y, z).project(camera).x;
  const solve = (y, target) => { // projected x rises with world x: bisect for ndc x = target
    let a = -30, b = 30;
    for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (ndcX(m, y) < target) a = m; else b = m; }
    return (a + b) / 2;
  };
  for (const u of [0, 0.5, 1]) {
    camAt(u);
    camera.updateMatrixWorld();
    for (const y of [0.05, FIG_H]) { lo = Math.max(lo, solve(y, -1)); hi = Math.min(hi, solve(y, 1)); }
  }
  return [lo, hi];
}
export function setMapPose(v) { mapPose = v; }
