// A road ribbon (set JSON `roads`): pure THREE geometry, no DOM, so node tests can build it.
import * as THREE from "three";

export const ROAD_Y = 0.014; // lift over the floor (the material adds a polygon offset on top)

export function roadStrip(road) {
  const curve = new THREE.CatmullRomCurve3(road.points.map(([x, z]) => new THREE.Vector3(x, 0, z)), !!road.closed, "catmullrom", 0.5);
  const n = Math.max(8, Math.ceil(curve.getLength() * 2)), pos = [], uv = [], idx = [], half = road.width / 2;
  const pts = curve.getSpacedPoints(n);
  let len = 0;
  pts.forEach((p, i) => {
    const t = curve.getTangentAt(i / n), nx = -t.z, nz = t.x; // the ground-plane normal of the tangent
    if (i) len += p.distanceTo(pts[i - 1]);
    pos.push(p.x + nx * half, ROAD_Y, p.z + nz * half, p.x - nx * half, ROAD_Y, p.z - nz * half);
    uv.push(0, len / road.width, 1, len / road.width);
    if (i) { const a = 2 * (i - 1); idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
