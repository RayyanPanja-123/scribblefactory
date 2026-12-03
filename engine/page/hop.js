// The red navigation line of `@go <place> map`: a flat ribbon along the route (stage frame, just above the ground) with a round
// disc at the start and at the drawn end, like a map app's route. Drawn progressively (set(share)).
import * as THREE from "three";
import { armyCells } from "./worldlayout.js";

const RED = "#e8372c", LIFT = 0.25;

const BLUE = "#1f3f7a", SQUADS = 400; // a long army is drawn as at most SQUADS squads

/** the army of `@go ... map army N`: instanced flat squares marching along the line (worldlayout.armyCells); cell: one square's
 *  width in world units. set(share) places them for the drawn share of the line. */
export function hopArmy(line, count, cell) {
  const n = Math.min(count, SQUADS), mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: BLUE, fog: false, polygonOffset: true, polygonOffsetFactor: -3 }), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  mesh.frustumCulled = false;
  return {
    mesh,
    set(share) {
      const cells = armyCells(line, share, n, cell);
      cells.forEach((c, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(c.x, LIFT + 0.05, c.z), q.setFromAxisAngle(up, c.rot), new THREE.Vector3(cell, 1, cell))));
      mesh.count = cells.length; mesh.instanceMatrix.needsUpdate = true; mesh.visible = cells.length > 0;
    },
  };
}

/** line: worldlayout.hopLine; width: world units across (about 4 screen px at the top view) */
export function hopRibbon(line, width) {
  const n = line.pts.length, h = width / 2, pos = new Float32Array(n * 6), idx = [];
  for (let i = 0; i < n; i++) {
    const a = line.pts[Math.max(0, i - 1)], b = line.pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
    const [x, z] = line.pts[i];
    pos.set([x - dz * h, LIFT, z + dx * h, x + dz * h, LIFT, z - dx * h], i * 6);
    if (i + 1 < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color: RED, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const group = new THREE.Group(), mesh = new THREE.Mesh(geo, mat);
  const disc = () => { const m = new THREE.Mesh(new THREE.CircleGeometry(h, 20).rotateX(-Math.PI / 2), mat); m.position.y = LIFT; group.add(m); return m; };
  const first = disc(), head = disc();
  mesh.frustumCulled = false; group.add(mesh);
  first.position.set(line.pts[0][0], LIFT, line.pts[0][1]);
  return {
    group,
    /** share: 0..1 of the line drawn */
    set(share) {
      const k = Math.min(1, Math.max(0, share)), i = Math.max(1, Math.ceil(k * (n - 1))); // drawn up to vertex i (many short pieces)
      geo.setDrawRange(0, i * 6);
      head.position.set(line.pts[i][0], LIFT, line.pts[i][1]);
      group.visible = k > 0;
    },
  };
}
