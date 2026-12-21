// the shot camera: framing, moves, fast clamp, shake and camera life.
import { itemDef, lookup, find } from "./library.js";
import * as THREE from "three";
import { STYLE } from "./style.js";
import { cameraProgress, pathAtT, pathAt, attentionAt, vertigoFov, onTarget, sliceFraming, trauma, noise1 } from "./motion.js";
import { rng } from "./rng.js";
import { glide, dolly } from "./borrowed.js";
import { setKind } from "./world.js";
import { drawnFit } from "./figure.js";
import { fallY, headRect, hopOf, itemPlace, placeMarkers } from "./layout.js";
import { ANGLES, BODY_CARD_W, FIG_H, FPS, H, HAT_PAD, W, WIDE, camera, data, lerp, rad, scene } from "./state.js";


/** where @cam on <id> looks at shot fraction u: { x, y (null: the angle's own height), z, k (the angle's distance scale) }, or
 *  null when the id isn't in the shot (the usual framing then): a cast member, an @item tag, or the herd / crowd extras */
export function targetOf(shot, on, u, placeAt2) {
  const a = shot.actors.find((b) => b.cast_id === on);
  if (a) { const [x, z] = placeAt2(a, u); return { x, y: null, z, k: 1 }; }
  const it = (shot.items || []).find((i) => i.id === on);
  if (it) {
    const def = itemDef(shot, it), size = def?.size || 1, [x, z] = itemPlace(it, u, 0);
    const iy = it.fall ? fallY(it.fall, shot.start_frame + u * (shot.end_frame - shot.start_frame), FPS) : it.y; // a falling item: the camera follows it down
    const fit = drawnFit(def, shot.camera.angle, shot.camera.alone ? 0.8 : 0.6); // own shapes: frame what is drawn, not the card around it
    const veh = { x, z, sgn: it.facing === "left" ? -1 : 1, size, base: iy, view: def?.view, seats: (def?.seats || []).slice(0, Math.max(1, (it.riders || []).length)) }; // @cam mount rides this
    if (fit) return { x: x + fit.dx * veh.sgn, y: iy + fit.cy, z, k: fit.k, veh };
    return { x, y: iy + 0.45 * size, z, k: Math.min(3, Math.max(0.5, size)), veh };
  }
  const group = (shot.extras || []).filter((e) => e.kind === on);
  if (!group.length) return null;
  const xs = group.map((e) => lerp(e.start_pos[0], (e.end_pos || e.start_pos)[0], u)), zs = group.map((e) => lerp(e.start_pos[1], (e.end_pos || e.start_pos)[1], u));
  const mid = (v) => (Math.min(...v) + Math.max(...v)) / 2;
  return { x: Math.max(-2.4, Math.min(2.4, mid(xs))), y: on === "herd" ? 0.7 : 1.1, z: mid(zs), // a herd running in from off stage: look at the stage's edge, never at empty field
     k: Math.min(3.5, Math.max(1.4, (Math.max(...xs) - Math.min(...xs)) / 3)) };
}

/** the fog of a bird's-eye climb: its near and far pushed out (the set's own fog counts from the camera), and its colour tinted toward the
 *  ground's (t 0..1, up to `tint`) so the far ground fades into more ground, never into the sky colour: land to the horizon, mountains
 *  standing on it (tint 1: the world climb, fully; 0.7 for a plain ascend, which keeps a hint of haze) */
function climbFog(group, near, far, t, tint = 0.7) {
  const base = group?.userData.fog;
  if (!base) return;
  const c = new THREE.Color(base.color);
  if (group.userData.ground) c.lerp(new THREE.Color(group.userData.ground), tint * Math.min(1, t));
  scene.fog = new THREE.Fog(c, base.near + near, base.far + far);
}

/** xs: x of every actor at the start and end of the shot. Wide centres on all of them and backs off until the
 *  whole cast fits for the entire shot, including where the move ends (push-in reach, truck shift). */
/** @cam on <item> mount front | behind: the camera rides the vehicle item v (x, z, facing sgn, size, base height, the riders' seats).
 *  front: just ahead of the bonnet and low, looking back at the riders, the road converging behind the car (the set's road
 *  runs along x). behind: over the rear, looking down the road ahead. Both stand off to the side (45 degrees to the road): cast
 *  are cards that face the camera, so straight on the seats line up and the near rider hides the other. The look point is the
 *  middle of the riders' seats (head height), so every rider is in frame. */
function mountPose(v, side) {
  const n = v.seats.length || 1, sx = v.seats.reduce((s, p) => s + v.sgn * p[0], 0) / n, head = v.base + (v.seats.reduce((s, p) => s + p[1] + 0.5, 0) / n || 0.55 * v.size);
  const d = Math.max(1.5, 1.7 * v.size);
  if (v.view) { // a head-on drawing: straight along the item's axis, the riders side by side across the view
    const lo = v.base + 0.3 * v.size + 0.2, mid = v.x;
    return side === "front" ? { pos: [mid + v.sgn * d, lo, v.z], look: [mid, head, v.z] } : { pos: [mid - v.sgn * d, head + 0.3 * v.size, v.z], look: [mid + v.sgn * 3, head - 0.1 * v.size, v.z] };
  }
  if (side === "front") return { pos: [v.x + v.sgn * 0.8 * d, v.base + 0.3 * v.size + 0.2, v.z + 0.8 * d], look: [v.x + sx, head, v.z] };
  return { pos: [v.x + sx - v.sgn * 0.7 * d, head + 0.45 * v.size, v.z + 0.8 * d], look: [v.x + sx + v.sgn * 3, head - 0.1 * v.size, v.z] };
}

export function shotCamera(shot, sx, xs, u, drop = 0, punch = 0, tgt = null, sz = 0) {
  const A = ANGLES[shot.camera.angle] || ANGLES.medium;
  let pos, look, far = 100; // far: the clip distance; a bird's-eye climb pushes it out with the fog
  const T = tgt && !shot.camera.path ? tgt(u) : null; // @cam on: the object of attention, where it is at u
  // chase (travel shot with dogs): every angle fits actors + pack like wide, at the angle's own camera height
  const wide = shot.camera.angle === "wide", chase = !!(shot.travel && shot.animals?.length);
  const C = STYLE.camera, M = C.move; // move sizes at speed 1 (style.js camera.move)
  if (T?.veh && shot.camera.mount) {
    ({ pos, look } = mountPose(T.veh, shot.camera.mount)); // @cam on <item> mount: riding the vehicle
  } else if (T) {
    ({ pos, look } = onTarget(A, T)); // the angle's framing, on the target instead of the speaker
  } else if ((wide || chase) && xs.length) {
    // outdoor wides (style.js camera.wide): lower and closer, the cast filling the middle third; indoor as before
    const Wd = setKind(shot.set) === "outdoor" ? C.wide : WIDE;
    const lo = Math.min(...xs), hi = Math.max(...xs), cx = (lo + hi) / 2;
    const end = shot.camera.speed, tan = Math.tan(rad(A.fov / 2)); // end = move size at u = 1
    // margin: never under a body's own width plus a wide hat's brim (HAT_PAD), or an actor at the edge of a
    // spread-out cast is cut
    const width = hi - lo + Math.max(Wd.margin, BODY_CARD_W + HAT_PAD) + (shot.camera.move.startsWith("truck") ? 2 * M.truck * end : 0);
    const reach = shot.camera.move === "push_in" ? 1 - M.push * end : 1;
    const fit = width / (2 * tan * (W / H)) / reach;   // whole cast inside the frame edges all shot long
    const notCloser = FIG_H / (2 * tan * Wd.maxFill); // heads and feet win over size: only ever back off
    pos = [cx, wide ? Wd.camY : A.pos[1], Math.max(fit, notCloser)]; look = [cx, wide ? Wd.lookY : A.look[1], 0];
  } else {
    const fx = sx * A.follow;
    // over the shoulder: the look point leads the subject along its facing (leading room), less in a narrow frame
    const face = { left: -1, right: 1 }[(shot.actors.find((a) => a.action !== "idle") || shot.actors[0])?.facing] || 0;
    const half = Math.abs(A.pos[2] - A.look[2]) * Math.tan(rad(A.fov / 2)) * (W / H), Sh = C.shoulder;
    const lead = shot.camera.angle === "over_shoulder" ? face * Math.min(Sh.ahead, Sh.frac * half) : 0;
    pos = [fx + A.pos[0], A.pos[1], A.pos[2]]; look = [fx + A.look[0] + lead, A.look[1], A.look[2]];
  }
  // @cam at x y z look x y z: a free camera replaces the angle's framing (the move, dutch and shake still apply)
  if (shot.camera.pos) { pos = [...shot.camera.pos]; look = [...(shot.camera.target || [pos[0], pos[1], 0])]; }
  // a lying subject: the framing comes down with it (drop: world units, 0 standing)
  if (drop && !shot.camera.pos && !T) { pos[1] = Math.max(0.3, pos[1] - drop); look[1] -= drop; }
  // the camera creeps for the whole shot (speed >= 0.05), eased in and out; a reaction close-up holds first (motion.js);
  // an @cam hold doesn't move at all
  const prog = cameraProgress(shot, u), amt = shot.camera.amount ?? 1; // @cam big / epic: the move goes amt times as far
  const k = shot.camera.speed * prog * amt, d0 = Math.hypot(pos[0] - look[0], pos[1] - look[1], pos[2] - look[2]);
  const pts = shot.camera.path; // @cam path: the camera glides through the waypoints (no preset move)
  const along = pts && (pts[0].t != null ? pathAtT(pts, prog) : pathAt(pts, prog * (pts.length - 1))); // timed points (t, ease, cut) or evenly spaced
  if (along) { pos = along.pos; look = along.look; }
  // a cutaway set: pull_out / crane_down is the reveal, from the framing to the whole slice (street, soil, tunnel, rooms)
  const cut = find("sets", shot.set)?.cutaway && (shot.camera.move === "pull_out" || shot.camera.move === "crane_down");
  if (cut) {
    const S = sliceFraming(find("sets", shot.set), A.fov, W / H), t = cameraProgress(shot, u);
    pos = pos.map((v, i) => lerp(v, [S.cx, S.cy, 0.5 + S.d][i], t)); look = look.map((v, i) => lerp(v, [S.cx, S.cy, 0.5][i], t));
  }
  else if (shot.hop && hopOf(shot) && !along) { // @go <place> map: climb to the sky over the first fifth of the trip, hold there, and over the last tenth settle into the
    // destination's own framing (the stage's framing seen from the arrival pose of the map), so `@set <to>` cuts on a matching view
    const hp = hopOf(shot), g = shot.hop.p0 + (shot.hop.p1 - shot.hop.p0) * u, sm = (x) => { const c = Math.min(1, x); return c * c * (3 - 2 * c); };
    const t = Math.min(sm(g / 0.2), sm((1 - g) / 0.1));
    if (g > 0.5) { // into the arrival frame: local = Ry(-rot) (world - T)
      const { x: tx, z: tz, rot } = hp.arrive, c = Math.cos(rot), sn = Math.sin(rot), into = ([x, y, z]) => [(x - tx) * c - (z - tz) * sn, y, (x - tx) * sn + (z - tz) * c];
      pos = into(pos); look = into(look);
    }
    const top = { pos: [hp.box.cx, hp.d * Math.sin(rad(78)), hp.box.cz + hp.d * Math.cos(rad(78))], look: [hp.box.cx, 0, hp.box.cz] };
    pos = pos.map((v, i) => lerp(v, top.pos[i], t)); look = look.map((v, i) => lerp(v, top.look[i], t));
    const gr = scene.children[0];
    climbFog(gr, hp.d * t, 2.5 * hp.d * t, t, 1);
    far += 3 * hp.d * t;
    for (const s of gr.userData.far) s.visible = pos[1] < 8;
    placeMarkers(gr.userData, t, [shot.set, shot.hop.to], hp.size / (gr.userData.flags?.children[0]?.userData.s || 1));
  }
  else if (!along) switch (shot.camera.move) {
    case "push_in": ({ pos, look } = dolly(pos, look, Math.max(0.15, 1 - M.push * k))); break;
    case "pull_out": ({ pos, look } = dolly(pos, look, 1 + M.pull * k)); break;
    case "truck_left": pos[0] -= M.truck * k; look[0] -= M.truck * k; break;
    case "truck_right": pos[0] += M.truck * k; look[0] += M.truck * k; break;
    case "crane_up": pos[1] += M.crane * k; look[1] += 0.31 * M.crane * k; break;
    case "crane_down": pos[1] = Math.max(0.2, pos[1] - M.crane * k); look[1] -= 0.25 * M.crane * k; break;
    case "ascend": case "descend": { // bird's-eye: back off and climb, the look point sinking to the ground so the camera ends looking
      // down at it; descend is the same pose run backwards (starts up there, settles into the framing), so ascend then descend with
      // the same big / epic cut together without a jump
      const wb = shot.camera.on === "world" && (scene?.children[0]?.userData.worldFit ?? scene?.children[0]?.userData.worldBox); // `on world`: climb until the whole map fits
      if (wb) {
        const t = shot.camera.move === "descend" ? 1 - prog : prog, tanH = Math.tan(rad(A.fov / 2)), ph = rad(78); // 78 degrees down: the top of the frame still looks 53 down, so no sky at the top of the climb
        const d = 1.15 * Math.max(wb.hx / (tanH * (W / H)), wb.hz / tanH); // far enough for the box's width and its depth
        const top = { pos: [wb.cx, d * Math.sin(ph), wb.cz + d * Math.cos(ph)], look: [wb.cx, 0, wb.cz] };
        pos = pos.map((v, i) => lerp(v, top.pos[i], t)); look = look.map((v, i) => lerp(v, top.look[i], t));
        climbFog(scene.children[0], 1.4 * d * t, 3.5 * d * t, t, 1); // fog starts past the far edge of the frame (the far ground stays green, not a pale haze) and the clip distance reaches past it
        far += 3 * d * t;
        for (const s of scene.children[0].userData.far) s.visible = pos[1] < 8; // the sky card would wall off the places behind it
        placeMarkers(scene.children[0].userData, t);
        break;
      }
      const kk = shot.camera.move === "descend" ? shot.camera.speed * amt - k : k;
      pos[1] += M.ascend * kk; pos[2] += 0.67 * M.ascend * kk; look[1] *= 1 - Math.min(1, 4 * kk);
      climbFog(scene?.children[0], M.ascend * kk, 1.7 * M.ascend * kk, 4 * kk); // fog counts from the camera: push it out by the climb, or the ground hazes to nothing
      far += 2 * M.ascend * kk;
      const set = scene?.children[0]?.userData; // a world's bird's-eye: the sky card would wall off the places behind it
      if (set?.neighbours) for (const m of set.far) m.visible = M.ascend * kk < 8;
      break;
    }
    case "orbit_left": case "orbit_right": { // arc around the framed point (look), keeping distance and height; left = the camera drifts to screen left
      const a = rad(Math.min(M.orbitMax * Math.max(1, amt), M.orbit * k)) * (shot.camera.move === "orbit_left" ? 1 : -1);
      // pivot on the subject's own depth (a seated subject at a desk 2.4 back swung out of frame when it pivoted at z 0): the rig turns rigidly about it
      for (const v of [pos, look]) {
        const dx = v[0] - look[0], dz = v[2] - sz;
        v[0] = look[0] + dx * Math.cos(a) - dz * Math.sin(a); v[2] = sz + dx * Math.sin(a) + dz * Math.cos(a);
      }
      break;
    }
  }
  const att = attentionAt(shot, u, (it, uu) => itemPlace(it, uu, 0), W / H); // a far-flying item: ride it, then come back
  if (att?.w) { pos = pos.map((v, i) => lerp(v, att.pos[i], att.w)); look = look.map((v, i) => lerp(v, att.focus[i], att.w)); }
  if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
  for (const m of scene?.children[0]?.userData.topView ?? []) m.visible = pos[1] > 5; // a set's top_view shows only from up high
  camera.position.set(...pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(...look);
  // a twist shot's roll; else an @cam dutch angle (glides in like the roll on a twist shot, else tilted from frame 0);
  // else the optional slight seeded horizon tilt (style.js camera.tilt degrees, capped at 2)
  const tilt = Math.min(2, C.tilt) * (2 * rng(data.story.seed, shot.id, "tilt")() - 1), dutch = shot.camera.dutch_deg;
  camera.rotateZ(rad(shot.camera.roll_deg ? shot.camera.roll_deg * glide(u / 0.4)
    : dutch ? dutch * (shot.twist ? glide(u / 0.4) : 1) : tilt));
  let fov0 = along?.fov ?? shot.camera.fov ?? A.fov; // a free camera's (or a path's) own field of view
  if (shot.camera.fov_to) fov0 = lerp(fov0, shot.camera.fov_to, prog); // @cam zoom: the lens eases to it
  if (shot.camera.vertigo) fov0 = vertigoFov(fov0, d0, Math.hypot(pos[0] - look[0], pos[1] - look[1], pos[2] - look[2])); // dolly zoom
  setFov(lerp(fov0, att?.fov ?? fov0, att?.w ?? 0) + punch);
}

export const clampByShot = new Map(); // shot id -> clamped speed (fastClamp), or null when the shot's own speed fits
const PLANNER_MAX_SPEED = 0.35;  // the shot planner's top move speed (pipeline shot_base.SPEED): keep in step

/** a fast truck / crane (@cam or the planner's) may carry the cast out of frame: the fastest speed (up to the shot's own) at which every
 *  head on screen with the camera all but still (speed 0.05) is still wholly on screen at the move's end (headRect:
 *  a close-up never shows the feet, so heads are what a sideways or vertical move must keep), found once per shot by
 *  bisection. Sets the shot (use: (s) => reassigns drawShot's shot, so camAt sees it) and returns a log note, or
 *  null when nothing is clamped. */
export function fastClamp(shot, use, camAt, spots) {
  const C = shot.camera;
  if (!/^(truck|crane)_/.test(C.move)) return null; // the planner's own trucks and cranes too (speeds up to SPEED in shot_base.py)
  const at = (speed) => ({ ...shot, camera: { ...C, speed } });
  if (!clampByShot.has(shot.id)) {
    const inside = (r) => r[0] >= -1 && r[2] <= 1 && r[1] >= -1 && r[3] <= 1;
    const heads = (speed) => { use(at(speed)); camAt(1); camera.updateMatrixWorld(); return spots().map(([x, z]) => inside(headRect(x, z))); };
    const shown = heads(0.05), fits = (speed) => heads(speed).every((ok, i) => ok || !shown[i]);
    let best = null;
    if (shown.some(Boolean) && !fits(C.speed)) {
      let lo = 0.05, hi = C.speed;
      for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
      best = Math.floor(lo * 1000) / 1000;
    }
    use(shot);
    clampByShot.set(shot.id, best);
  }
  const best = clampByShot.get(shot.id);
  if (best === null) return null;
  use(at(best));
  return `${C.move} fast ${C.speed} -> ${best} (cast kept in frame)` + (best < PLANNER_MAX_SPEED
    ? `: fast has little effect on ${C.angle} ${C.move}, try push_in/pull_out or a wider angle` : "");
}

/** fov in degrees; the projection is rebuilt only when it changes (frameSize rebuilds it for a new aspect) */
export function setFov(f) {
  if (camera.fov === f) return;
  camera.fov = f;
  camera.updateProjectionMatrix();
}

export let shakes = []; // shake triggers of the part (motion.js shakeTriggers), built in setup
/** per-frame camera life over shotCamera's framing (style.js camera.life): drift scaled by the angle plus trauma
 *  shake, both in the camera's own axes. A pure function of frame n: every chunk, still and the final video agree.
 *  Returns the trauma 0..1. */
export function cameraLife(shot, n) {
  const L = STYLE.camera.life, D = L.drift, K = L.shake, t = n / FPS, seed = data.story.seed;
  const d = D.scale[shot.camera.angle] ?? 1, tr = trauma(t, shakes, K.decay), k = tr * tr;
  const wob = (ch, unit) => d * D[unit] * noise1(t * D.hz, seed, "drift", ch) + k * K[unit] * noise1(t * K.hz, seed, "shake", ch);
  camera.translateX(wob("x", "pos"));
  camera.translateY(wob("y", "pos"));
  camera.rotateX(rad(wob("pitch", "rot")));
  camera.rotateY(rad(wob("yaw", "rot")));
  camera.rotateZ(rad(wob("roll", "rot")));
  return tr;
}
export function setShakes(v) { shakes = v; }
