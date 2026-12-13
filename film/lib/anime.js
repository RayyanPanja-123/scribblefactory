// Anime and sci-fi kits (first used by What-if part 3, Lord Freeza): a hover chair, a burst of flying rock, a crowd of soldiers and an
// energy orb that grows. Same rules as kits.js: build once, drive per frame as a pure function of the arguments, seeded rng only.
// Catalog: film/catalog/kits.json. Do not change what a kit draws once a film that uses it is approved: add an option instead.
import { THREE, rng, clamp, lerp } from './core.js';
import * as E from './env.js';
const T = THREE;
const std = (c, r = .6, m = 0, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
const mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent && parent.add(m); return m; };

/** a floating chair for a standing character: a round metal seat on a coloured pad with a glow under it. Origin = the seat top (stand the cast at y = .5); drive glow 0..1 */
export function hoverChair(s = 1, { col = '#bfc6d6', pad = '#7b3fa0', glow = '#6ad4ff' } = {}) {
  const g = new T.Group(); g.scale.setScalar(s);
  mesh(new T.CylinderGeometry(.75, .7, .08, 32), std(col, .3, .6), 0, -.04, 0, g);
  mesh(new T.CylinderGeometry(.55, .5, .08, 32), std(pad, .5), 0, -.12, 0, g);
  const gl = E.sunGlow([0, -.3, 0], new T.Color(glow).getHex(), 1.5); g.add(gl);
  g.userData.set = ({ glow: k = .5 } = {}) => { gl.material.opacity = clamp(k); };
  g.userData.set(); return g;
}

/** `n` chunks of rock (some glowing hot) that fly out from `origin` from time t0, slowing as they go, tumbling; .at(t, t0, origin) */
export function debrisBurst(n = 56, { seed = 22, speed = 12, size = 1.2, hot = '#ff7a2a', rock = '#6a5a4a', spin = 2, reach = 2.5 } = {}) {
  const R = rng(seed), g = new T.Group(), ps = [];
  for (let i = 0; i < n; i++) {
    const th = R() * 6.283, ph = (R() - .5) * 2.4, v = (.5 + R() * .5) * speed, sz = size * (.4 + R() * .6), h = i % 3 === 0;
    const m = mesh(new T.BoxGeometry(sz, sz * (.6 + R() * .4), sz * .8), std(h ? hot : rock, .8, 0, h ? { emissive: new T.Color(hot), emissiveIntensity: .8 } : {}), 0, 0, 0, g);
    ps.push({ m, d: [Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.sin(th) * Math.cos(ph) * .6], v, w: [(R() - .5) * spin * 2, (R() - .5) * spin * 2] });
  }
  g.userData.at = (t, t0 = 0, origin = [0, 0, 0]) => {
    const s = t - t0; g.visible = s >= 0; if (!g.visible) return;
    const k = 1 - Math.exp(-1.6 * s);   // fast at first, then drifting
    for (const p of ps) { p.m.position.set(origin[0] + p.d[0] * p.v * reach * k, origin[1] + p.d[1] * p.v * reach * k, origin[2] + p.d[2] * p.v * reach * k); p.m.rotation.set(p.w[0] * s, p.w[1] * s, 0); }
  };
  g.visible = false; return g;
}

/** rows of simple soldiers (a block body, a round head) facing the camera, `rows` rows `dz` apart behind the origin, `perRow` each across `spread`; drive bow 0..1 tips every head and body forward */
export function soldierCrowd(rows = 3, perRow = 12, { spread = 10, dz = 3, col = '#c9602a', head = '#f0e0c8', seed = 11 } = {}) {
  const R = rng(seed), g = new T.Group(), figs = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i < perRow; i++) {
    const f = new T.Group(), shade = new T.Color(col).multiplyScalar(.75 + R() * .35);
    mesh(new T.BoxGeometry(.5, 1.0, .3), std(shade, .8), 0, .5, 0, f); mesh(new T.SphereGeometry(.2, 16, 12), std(head, .8), 0, 1.22, 0, f);
    f.position.set((i / (perRow - 1) - .5) * spread + (R() - .5) * .6, 0, -r * dz - R() * .8); g.add(f); figs.push(f);
  }
  g.userData.set = ({ bow = 0 } = {}) => { for (const f of figs) f.rotation.x = clamp(bow) * .9; };
  g.userData.set(); return g;
}

/** a glowing energy ball: layered glow sprites with a white core, rings of light. Origin = its centre; drive grow 0..1 (0 = nothing, 1 = full size `s`) */
export function energyOrb(s = 1, { col = '#d060ff', core = '#ffffff' } = {}) {
  const g = new T.Group(), c = new T.Color(col).getHex(), layers = [[.25, c, 0, .25], [.7, c, .25, .65], [1.3, new T.Color(col).lerp(new T.Color('#fff'), .35).getHex(), .6, 1], [.18, new T.Color(core).getHex(), .15, .5]];
  const sp = layers.map(([k, hex]) => { const x = E.sunGlow([0, 0, 0], hex, k * s); g.add(x); return x; });
  g.userData.set = ({ grow = 1 } = {}) => layers.forEach(([k, , a, b], i) => { const u = clamp((grow - a) / (b - a)); sp[i].material.opacity = u; sp[i].scale.setScalar(k * s * lerp(.4, 1, u)); });
  g.userData.set(); return g;
}
