// Where the places of a world sit when one of them is being filmed. Pure (no imports): engine/test/worldlayout.test.mjs.
const rad = (d) => (d * Math.PI) / 180;

/** The place being filmed (`cur`, a set id) keeps the origin and faces the camera as every set does; the rest of the map is
 *  moved and turned around it. { root: { x, z, rot }, places: [{ set, x, z, rot }] }: a group carrying `root` holds the
 *  places (every one but `cur`) as children at their map x, z and heading (rot, radians about y), and the landmarks in map
 *  coordinates. null: `cur` is no place of the world. */
export function layout(world, cur) {
  const here = world.places.find((p) => p.set === cur);
  if (!here) return null;
  const a = -rad(here.heading ?? 0), c = Math.cos(a), s = Math.sin(a), ox = -here.at[0], oz = -here.at[1];
  return {
    root: { x: ox * c + oz * s, z: -ox * s + oz * c, rot: a }, // about y: x' = x cos + z sin, z' = -x sin + z cos
    places: world.places.filter((p) => p !== here).map((p) => ({ set: p.set, x: p.at[0], z: p.at[1], rot: rad(p.heading ?? 0) })),
  };
}

/** The part of the map a bird's-eye shot over the filmed place (`cur`) has to fit, in the stage's own frame: the middle
 *  { cx, cz } and the half-widths { hx, hz } of the box around every place centre and landmark (a landmark with its own
 *  radius), plus `margin` units all round (a place is a stage and some scenery, not a point). null: no such place. */
export function extent(world, cur, margin = 30, landmarks = true) {
  const L = layout(world, cur);
  if (!L) return null;
  const c = Math.cos(L.root.rot), s = Math.sin(L.root.rot), at = (x, z) => [L.root.x + x * c + z * s, L.root.z - x * s + z * c];
  const radius = (l) => (l.shape === "box" ? Math.max(l.size[0], l.size[2]) / 2 : l.shape === "cyl" ? Math.max(l.size[0], l.size[1]) : l.size[0]);
  const pts = [[0, 0, 0], ...L.places.map((p) => [...at(p.x, p.z), 0]),
    ...(landmarks ? world.landmarks ?? [] : []).map((l) => [...at(l.at[0], l.at[2]), radius(l)])];
  const lo = (i) => Math.min(...pts.map((p) => p[i] - p[2])), hi = (i) => Math.max(...pts.map((p) => p[i] + p[2]));
  return { cx: (lo(0) + hi(0)) / 2, cz: (lo(1) + hi(1)) / 2, hx: (hi(0) - lo(0)) / 2 + margin, hz: (hi(1) - lo(1)) / 2 + margin };
}

/** the full path of a route in map coordinates: the start place's centre, the bends, the end place's centre. null: the world
 *  lacks one of its places. */
export function routePoints(world, route) {
  const at = (set) => world.places.find((p) => p.set === set)?.at;
  const a = at(route.start), b = at(route.end);
  return a && b ? [a, ...(route.via ?? []), b] : null;
}

/** `points` with `d` units cut off both ends (along the first and last stretch, through shorter ones); [] when nothing is left.
 *  Routes are drawn this way so the ground next to a stage is left to the stage's own floor. */
export function trimPath(points, d) {
  const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const cut = (pts, dist) => { // drop `dist` units from the start
    let rest = dist;
    for (let i = 0; i + 1 < pts.length; i++) {
      const l = len(pts[i], pts[i + 1]);
      if (rest < l) { const t = rest / l; return [[pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t], ...pts.slice(i + 1)]; }
      rest -= l;
    }
    return [];
  };
  const a = cut(points, d);
  return a.length < 2 ? [] : cut([...a].reverse(), d).reverse();
}

const SETTLE = 3; // units over which a walk eases to a stop at the other place
const TURN = 25; // units over which the map turns from the stage's frame to the route's heading (and back at the far end)
const smooth = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k; // along the shorter way round

/** The walk of `@go <to> [via <route>]` from the filmed place (`cur`): the route (or the one joining the two places, else a straight
 *  line) as a polyline in the stage's frame, starting at the stage's centre and ending at the other place's centre, with its
 *  cumulative lengths. `rotEnd`: the map's turn at the end, so the arrival is the other place's own frame (what `@set <to>` shows).
 *  null: `cur` or `to` is no place of the world, or the route names none. */
export function goPath(world, cur, to, routeId = null) {
  const L = layout(world, cur), dest = world.places.find((p) => p.set === to), here = world.places.find((p) => p.set === cur);
  if (!L || !dest || to === cur) return null;
  const route = routeId ? world.routes?.find((r) => r.id === routeId) : world.routes?.find((r) => (r.start === cur && r.end === to) || (r.start === to && r.end === cur));
  if (routeId && !route) return null;
  let map = route ? routePoints(world, route) : [here.at, dest.at];
  if (route && route.start !== cur) map = [...map].reverse();
  const c = Math.cos(L.root.rot), s = Math.sin(L.root.rot);
  const pts = map.map(([x, z]) => [L.root.x + x * c + z * s, L.root.z - x * s + z * c]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, length: cum[cum.length - 1], rotEnd: -(L.root.rot + rad(dest.heading ?? 0)) };
}

/** the point `s` units along the walk */
function along(path, s) {
  const d = Math.min(path.length, Math.max(0, s));
  let i = 1;
  while (i < path.cum.length - 1 && path.cum[i] < d) i++;
  const seg = path.cum[i] - path.cum[i - 1] || 1, k = (d - path.cum[i - 1]) / seg, a = path.pts[i - 1], b = path.pts[i];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

/** How the whole map (the filmed place's group) sits `s` units along the walk so the walkers, standing at the origin facing +x,
 *  are at that point of the route heading along +x: { x, z, rot } for group.position / rotation.y. The map starts in the stage's
 *  own frame (rot 0), turns to the route's heading over the first TURN units, and to the other place's frame over the last. */
export function goPose(path, s) {
  const d = path.length - s; // arrival settle: over the last SETTLE units the walk eases to a stop (2r^2 - r^3: speed 1 at the start, 0 at the end)
  if (d > 0 && d < SETTLE) { const r = d / SETTLE; s = path.length - SETTLE * (2 * r * r - r * r * r); }
  const [px, pz] = along(path, s), [ax, az] = along(path, s - 2), [bx, bz] = along(path, s + 18); // the heading looks ahead: the map turns into a bend before the walkers reach it
  const heading = Math.atan2(bz - az, bx - ax) || 0;
  const rot = turn(path.rotEnd, turn(0, heading, smooth(s / TURN)), smooth((path.length - s) / TURN));
  const c = Math.cos(rot), sn = Math.sin(rot);
  return { x: -(px * c + pz * sn), z: -(-px * sn + pz * c), rot };
}

/** The red navigation line of `@go <to> map`: the walk's polyline (stage frame), given a zigzag when it is a straight run (two
 *  swings to either side, a fifth of its length at most 14 units) and rounded by corner cutting, like a map app's route. Same shape
 *  as goPath: { pts, cum, length }. */
export function hopLine(path) {
  let pts = path.pts.map((p) => [...p]);
  if (pts.length === 2) {
    const [a, b] = pts, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1, nx = -dz / len, nz = dx / len, w = Math.min(14, 0.18 * len);
    pts = [a, [a[0] + dx / 3 + nx * w, a[1] + dz / 3 + nz * w], [a[0] + (2 * dx) / 3 - nx * w, a[1] + (2 * dz) / 3 - nz * w], b];
  }
  for (let round = 0; round < 4; round++) { // corner cutting keeps both ends
    const next = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1];
      next.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]], [0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, length: cum[cum.length - 1] };
}

/** The army of `@go <to> map army N`: n squads (squares, `cell` units wide) in a column of rows that follows the red line, its front
 *  at the line's drawn head (`share` of the line, by vertex like the ribbon). Rows that would hang back before the line's start
 *  are left out, so the army walks out of the first place. [{ x, z, rot }] */
export function armyCells(line, share, n, cell) {
  const m = line.pts.length, i = share > 0 ? Math.max(1, Math.ceil(Math.min(1, share) * (m - 1))) : 0, out = [];
  if (!i) return out;
  const cols = Math.ceil(Math.sqrt(n / 2)), step = cell * 1.4, head = line.cum[i];
  for (let j = 0; j < n; j++) {
    const d = head - Math.floor(j / cols) * step;
    if (d < 0) break;
    const [x, z] = along(line, d), [ax, az] = along(line, d - 1), [bx, bz] = along(line, d + 1), len = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / len, tz = (bz - az) / len;
    const off = ((j % cols) - (cols - 1) / 2) * step;
    out.push({ x: x - tz * off, z: z + tx * off, rot: -Math.atan2(tz, tx) });
  }
  return out;
}

/** the box (stage frame) a bird's-eye shot of a hop has to fit: the line and `margin` units all round */
export function hopBox(line, margin = 40) {
  const xs = line.pts.map((p) => p[0]), zs = line.pts.map((p) => p[1]);
  const lo = [Math.min(...xs), Math.min(...zs)], hi = [Math.max(...xs), Math.max(...zs)];
  return { cx: (lo[0] + hi[0]) / 2, cz: (lo[1] + hi[1]) / 2, hx: (hi[0] - lo[0]) / 2 + margin, hz: (hi[1] - lo[1]) / 2 + margin };
}
