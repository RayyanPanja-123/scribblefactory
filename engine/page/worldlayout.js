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
