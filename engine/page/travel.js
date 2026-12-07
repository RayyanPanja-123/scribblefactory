// split from world.js
import * as THREE from "three";
import { BAND } from "./builtin.js";
import { STAGE } from "./materials.js";


// --- travel shots: the world scrolls along x past actors running in place.
// Each mover is a prop piece or a floor/backdrop mesh, shifted by f * shift:
//   period: wide floors and long backdrops (>= 50 units) move by the shift modulo one texture tile, so they never
//           run out and look unchanged
//   band:   props and near backdrop inside BAND wrap around it (leave one end, come back at the other)
//   shift:  everything else just moves (far layers, out-of-band items; f < 1 there, so the shift stays small)
// Parallax: floors, props and backdrop nearer than z -12 move at full speed, mid backdrop (fields, farmhouse)
// at 0.35, far hills and sky at 0.1. Props reaching forward of z STAGE.behind are hidden in travel shots: wrapping
// past the actors they would break stage clearance.
const PARALLAX = [[-12, 1], [-40, 0.35], [-Infinity, 0.1]]; // [z centre above, factor]
/** the share of a travel shot's world shift something at depth z moves by (story items: main.js drawItems) */
export const parallaxOf = (z) => PARALLAX.find(([above]) => z > above)[1];
const BAND_W = BAND.hi - BAND.lo;
const mod = (a, n) => ((a % n) + n) % n;
const inBand = (x) => x >= BAND.lo && x < BAND.hi;

export function movers(group) {
  const list = [];
  for (const [id, pc] of group.userData.pieces) {
    const cx = pc.box.getCenter(new THREE.Vector3()).x;
    list.push({ meshes: pc.meshes, cx, f: 1, mode: inBand(cx) ? "band" : "shift", piece: id, box: pc.box.clone(),
      near: pc.box.max.z > STAGE.behind });
  }
  for (const m of group.children) {
    const kind = m.userData.kind;
    if (kind !== "floor" && kind !== "backdrop") continue;
    const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), w = box.max.x - box.min.x;
    const f = kind === "floor" ? 1 : PARALLAX.find(([z]) => c.z > z)[1];
    const mode = w >= 50 ? "period" : f === 1 && inBand(c.x) ? "band" : "shift";
    const period = w / (m.material?.map ? m.material.map.repeat.x : 1);
    list.push({ meshes: [m, ...(m.userData.hull ? [m.userData.hull] : [])], cx: c.x, f, mode, period, box,
      hide: m.userData.travelHide });
  }
  for (const mv of list) mv.base = mv.meshes.map((m) => m.position.x);
  return list;
}

/** x offset of one mover for a world shift (shift 0: exactly 0, so static shots are untouched) */
function moverDx(mv, shift) {
  if (!shift) return 0;
  const d = mv.f * shift;
  if (mv.mode === "band") return BAND.lo + mod(mv.cx + d - BAND.lo, BAND_W) - mv.cx;
  if (mv.mode === "period") return mod(d + mv.period / 2, mv.period) - mv.period / 2;
  return d;
}

/** place the set for a world shift (units, + = world moves right). Returns the prop pieces to hide (travel). */
export function scrollSet(group, shift, travel) {
  const hidden = new Set();
  for (const mv of group.userData.movers) {
    const dx = moverDx(mv, shift);
    mv.meshes.forEach((m, i) => { m.position.x = mv.base[i] + dx; });
    if (mv.hide) for (const m of mv.meshes) m.visible = !travel;
    if (travel && mv.near) hidden.add(mv.piece);
  }
  return hidden;
}

/** seam check for a world shift: rows of band-looping items (same depth, >= 3 items), the widest empty x stretch
 *  around the band now minus the widest one inside the static layout, and that row's z. Excess <= 0 in every row:
 *  the loop adds no gap. */
export function loopExcess(group, shift) {
  const rows = new Map();
  for (const mv of group.userData.movers) {
    if (mv.mode !== "band" || mv.near || mv.hide) continue;
    const z = Math.round(mv.box.getCenter(new THREE.Vector3()).z);
    if (!rows.has(z)) rows.set(z, []);
    rows.get(z).push(mv);
  }
  let worst = -Infinity, at = null;
  for (const [z, items] of rows) {
    if (items.length < 3) continue;
    const merge = (iv) => { // sorted [a, b] intervals -> widest gap between their union's pieces
      iv.sort((p, q) => p[0] - q[0]);
      let end = iv[0][1], gap = 0;
      for (const [a, b] of iv.slice(1)) { gap = Math.max(gap, a - end); end = Math.max(end, b); }
      return { gap, first: iv[0][0], end };
    };
    const inside = merge(items.map((mv) => [mv.box.min.x, mv.box.max.x])).gap;
    const circ = [];
    for (const mv of items) {
      const dx = moverDx(mv, shift), a = BAND.lo + mod(mv.box.min.x + dx - BAND.lo, BAND_W), b = a + mv.box.max.x - mv.box.min.x;
      if (b > BAND.hi) circ.push([a, BAND.hi], [BAND.lo, b - BAND_W]); else circ.push([a, b]);
    }
    const m = merge(circ), around = Math.max(m.gap, m.first + BAND_W - m.end); // incl. the gap across the seam
    if (around - inside > worst) [worst, at] = [around - inside, z];
  }
  return { excess: at === null ? 0 : worst, row: at ?? "none" };  // no rows: nothing loops in a line
}
