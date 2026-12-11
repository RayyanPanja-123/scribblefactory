// Instanced atoms/molecules: N (blue) and O (red) as in the reference legend. Deterministic: positions are functions of time.
import { THREE, rng, clamp, lerp, ease } from './core.js';
const T = THREE;
export const COL = { N: '#3d7bff', O: '#ff4a4a', glow: '#ffd36a' };

/** air: `n` N2 and `n` O2 molecules in a box; `.at(t, split)` drifts them; split 0..1 breaks every N2 and bonds each N to an O (NO) */
export function air(n = 220, box = [10, 7, 8], { seed = 3, r = .13, bond = .17 } = {}) {
  const R = rng(seed), g = new T.Group(), sph = new T.SphereGeometry(r, 14, 10);
  const mk = c => new T.InstancedMesh(sph, new T.MeshStandardMaterial({ color: c, roughness: .3, metalness: .1, emissive: c, emissiveIntensity: .35 }), n * 2);
  const N = mk(COL.N), O = mk(COL.O); g.add(N, O);
  const mol = Array.from({ length: n }, () => ({ nc: [(R() - .5) * box[0], (R() - .5) * box[1], (R() - .5) * box[2]], oc: [(R() - .5) * box[0], (R() - .5) * box[1], (R() - .5) * box[2]], ax: [R() - .5, R() - .5, R() - .5].map((v, i, a) => v / Math.hypot(...a)), v: [R() - .5, R() - .5, R() - .5], ph: R() * 6.28, sp: .5 + R() }));
  const m4 = new T.Matrix4(), q = new T.Quaternion(), s1 = new T.Vector3(1, 1, 1);
  g.userData.at = (t, split = 0) => {
    const k = ease.io(clamp(split));
    mol.forEach((m, i) => {
      const dn = [Math.sin(t * .6 * m.sp + m.ph) * .35, Math.cos(t * .5 * m.sp + m.ph) * .35, Math.sin(t * .4 * m.sp) * .3];
      const nc = [m.nc[0] + dn[0], m.nc[1] + dn[1], m.nc[2] + dn[2]], oc = [m.oc[0] + dn[1], m.oc[1] + dn[2], m.oc[2] + dn[0]];
      for (let a = 0; a < 2; a++) {
        const sg = a ? 1 : -1, np = [nc[0] + m.ax[0] * bond * sg, nc[1] + m.ax[1] * bond * sg, nc[2] + m.ax[2] * bond * sg];
        const op = [oc[0] + m.ax[1] * bond * sg, oc[1] + m.ax[2] * bond * sg, oc[2] + m.ax[0] * bond * sg];
        // after the split each N flies to its O: the pair bonds at the O's spot
        const tg = [op[0] + m.ax[0] * bond * .9, op[1] + m.ax[1] * bond * .9, op[2] + m.ax[2] * bond * .9];
        m4.compose(new T.Vector3(lerp(np[0], tg[0], k), lerp(np[1], tg[1], k), lerp(np[2], tg[2], k)), q, s1); N.setMatrixAt(i * 2 + a, m4);
        m4.compose(new T.Vector3(...op), q, s1); O.setMatrixAt(i * 2 + a, m4);
      }
    });
    N.instanceMatrix.needsUpdate = O.instanceMatrix.needsUpdate = true;
  };
  return g;
}
