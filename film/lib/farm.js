// Farmland seen from the air: a patchwork of crop fields (with row texture), roads, barns, silos, trees. `.grow(k)` greens the crops.
import { THREE, canvasTex, rng, clamp, lerp } from './core.js';
import * as E from './env.js';
const T = THREE;
const rowTex = (a, b) => canvasTex(256, 256, (c, w, h) => { c.fillStyle = a; c.fillRect(0, 0, w, h); c.fillStyle = b; for (let x = 0; x < w; x += 16) c.fillRect(x, 0, 8, h); }, { repeat: [3, 3] });
export function farmland(scene, { seed = 4, size = 120, cells = 7, grown = 1 } = {}) {
  const R = rng(seed), g = new T.Group(), fields = [], cell = size / cells;
  const base = new T.Mesh(new T.PlaneGeometry(size * 3, size * 3), new T.MeshStandardMaterial({ map: E.grassTex(), color: 0xb9d99a, roughness: 1 })); base.rotation.x = -Math.PI / 2; base.position.y = -.02; base.material.map.repeat.set(70, 70); g.add(base);
  const pal = [['#8a6a3a', '#6a4e28', '#4f9a3a', '#3f8530'], ['#8a6a3a', '#6a4e28', '#c9b24a', '#b59a36'], ['#8a6a3a', '#6a4e28', '#6aa84f', '#52913c'], ['#8a6a3a', '#6a4e28', '#98b54a', '#7e9c38']];
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
    const x = (i - cells / 2 + .5) * cell, z = (j - cells / 2 + .5) * cell, p = pal[Math.floor(R() * pal.length)], dirt = rowTex(p[0], p[1]), crop = rowTex(p[2], p[3]);
    const m = new T.MeshStandardMaterial({ map: dirt, roughness: 1 }); const f = new T.Mesh(new T.PlaneGeometry(cell * .86, cell * .86), m); f.rotation.x = -Math.PI / 2; f.rotation.z = R() < .5 ? 0 : Math.PI / 2; f.position.set(x, .01, z); f.receiveShadow = true; g.add(f);
    fields.push({ m, dirt, crop, ph: R() * .4 });
  }
  // roads
  const road = new T.MeshStandardMaterial({ map: E.asphaltTex(), roughness: 1 });
  for (let i = 0; i <= cells; i++) { const a = (i - cells / 2) * cell; const rx = new T.Mesh(new T.PlaneGeometry(size * 1.1, 2), road); rx.rotation.x = -Math.PI / 2; rx.position.set(0, .02, a); g.add(rx); const rz = new T.Mesh(new T.PlaneGeometry(2, size * 1.1), road); rz.rotation.x = -Math.PI / 2; rz.position.set(a, .02, 0); g.add(rz); }
  // barns, silos, trees
  const barnM = new T.MeshStandardMaterial({ color: '#a8382e', roughness: .8 }), roofM = new T.MeshStandardMaterial({ color: '#3a3a40', roughness: .7 }), siloM = new T.MeshStandardMaterial({ color: '#c9ccd2', roughness: .5, metalness: .3 });
  for (let k = 0; k < cells * 2; k++) { const x = (R() - .5) * size * .9, z = (R() - .5) * size * .9;
    const b = new T.Mesh(new T.BoxGeometry(5, 3, 7), barnM); b.position.set(x, 1.5, z); b.castShadow = true; g.add(b);
    const r = new T.Mesh(new T.CylinderGeometry(0, 4.3, 2, 4, 1), roofM); r.rotation.y = Math.PI / 4; r.scale.set(1, 1, 1.4); r.position.set(x, 4, z); g.add(r);
    const s = new T.Mesh(new T.CylinderGeometry(1, 1, 6, 14), siloM); s.position.set(x + 4, 3, z); g.add(s); const sc = new T.Mesh(new T.SphereGeometry(1, 14, 8, 0, 6.3, 0, 1.57), siloM); sc.position.set(x + 4, 6, z); g.add(sc); }
  for (let k = 0; k < 90; k++) { const t = E.tree((R() * 1e4) | 0, 3 + R() * 3); t.position.set((R() - .5) * size * 1.05, 0, (R() - .5) * size * 1.05); g.add(t); }
  const set = k => fields.forEach(f => { const q = clamp((k - f.ph) / .6); f.m.map = q > .5 ? f.crop : f.dirt; f.m.color.setRGB(lerp(.9, 1, q), lerp(.9, 1.04, q), lerp(.9, .95, q)); f.m.needsUpdate = true; f._q = q > .5; });
  set(grown); g.userData.grow = k => fields.forEach(f => { const q = k >= f.ph + .3; if (f._q !== q) { f.m.map = q ? f.crop : f.dirt; f.m.needsUpdate = true; f._q = q; } });
  scene.add(g); return g;
}
