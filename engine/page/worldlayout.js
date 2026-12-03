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
export function extent(world, cur, margin = 30) {
  const L = layout(world, cur);
  if (!L) return null;
  const c = Math.cos(L.root.rot), s = Math.sin(L.root.rot), at = (x, z) => [L.root.x + x * c + z * s, L.root.z - x * s + z * c];
  const radius = (l) => (l.shape === "box" ? Math.max(l.size[0], l.size[2]) / 2 : l.shape === "cyl" ? Math.max(l.size[0], l.size[1]) : l.size[0]);
  const pts = [[0, 0, 0], ...L.places.map((p) => [...at(p.x, p.z), 0]),
    ...(world.landmarks ?? []).map((l) => [...at(l.at[0], l.at[2]), radius(l)])];
  const lo = (i) => Math.min(...pts.map((p) => p[i] - p[2])), hi = (i) => Math.max(...pts.map((p) => p[i] + p[2]));
  return { cx: (lo(0) + hi(0)) / 2, cz: (lo(1) + hi(1)) / 2, hx: (hi(0) - lo(0)) / 2 + margin, hz: (hi(1) - lo(1)) / 2 + margin };
}
