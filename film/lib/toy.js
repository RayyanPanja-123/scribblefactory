// Toy-world kits (the "road to noodle" reference video, docs/plans/toy-world-look.md): a drawn-on ribbon road, a road roller, dust puffs, a comic
// starburst, a blue-glass skyline, cones and paint buckets. Same rules as kits.js: build once, drive per frame as a pure function of the
// arguments, seeded rng only. Catalog: film/catalog/kits.json. Do not change what a kit draws once a film that uses it is approved: add an option.
import { THREE, canvasTex, rng, clamp } from './core.js';
import * as E from './env.js';
const T = THREE;
const std = (c, r = .7, m = 0, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
const add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
const eob = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };   // ease-out-back

/** a road laid along a curve through `points` [[x, z], ...] on the ground: asphalt with white edge lines and a dashed centre line, tan shoulders.
 *  `.userData.draw(k)` lays it from the first point to k (0..1) of the way; `.userData.pointAt(k)` = [x, 0, z] on the centre line (to place a roller or a car); `.userData.length` */
export function ribbonRoad(points = [[0, 8], [1, -20], [-1, -45], [0, -70]], { width = 3.6, period = 6, asphalt = '#4a5068', shoulder = '#d2b27a', line = '#f4f4ee', samples = 240 } = {}) {
  const g = new T.Group(), curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(p[0], 0, p[p.length - 1])), false, 'centripetal'), L = curve.getLength(), N = samples;
  const sp = curve.getSpacedPoints(N), R = rng(5);
  const tex = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = asphalt; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) { c.fillStyle = `rgba(${R() > .5 ? 255 : 0},${R() > .5 ? 255 : 0},255,${R() * .07})`; c.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
    c.fillStyle = line; c.fillRect(w * .04, 0, w * .03, h); c.fillRect(w * .93, 0, w * .03, h); c.fillRect(w * .485, 0, w * .03, h * .5);
  }, { repeat: [1, 1] });
  tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.anisotropy = 8;
  const strip = (hw, y, mat) => {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const p = sp[i], t = curve.getTangentAt(i / N), nx = -t.z, nz = t.x, v = i / N * L / period;
      pos.push(p.x + nx * hw, y, p.z + nz * hw, p.x - nx * hw, y, p.z - nz * hw); uv.push(0, v, 1, v);
      if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new T.Mesh(geo, mat); m.receiveShadow = true; m.frustumCulled = false; g.add(m); return m;
  };
  const rd = strip(width / 2, .03, std('#ffffff', .85, 0, { map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const sh = strip(width / 2 * 1.4, .02, std(shoulder, 1, 0, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  g.userData.draw = (k = 1) => { const n = Math.round(clamp(k) * N) * 6; for (const m of [rd, sh]) { m.geometry.setDrawRange(0, n); m.visible = n > 0; } };
  g.userData.pointAt = k => curve.getPointAt(clamp(k)).toArray(); g.userData.length = L; g.userData.draw(1); return g;
}

/** a road roller: a body with a canopy between a small front drum and a big rear drum. Origin = on the ground under the middle, front = +z. `stripe` (a colour) puts a band round both drums (a fresh-asphalt drum with a lane line). `.userData.roll(angle)` turns the drums */
export function roadRoller(s = 1, { body = '#f5b81c', drum = '#2f55c4', stripe = null, hub: hubCol = '#dfe3ee' } = {}) {
  const g = new T.Group(), drums = [], hub = std(hubCol, .4, .5), dm = std(drum, .55, .1);
  g.scale.setScalar(s);
  for (const [r, z] of [[.5, 1.05], [.68, -.95]]) {
    const d = new T.Group(), geo = new T.CylinderGeometry(r, r, 1.5, 28); geo.rotateZ(Math.PI / 2);
    add(d, geo, [dm, hub, hub]); if (stripe) add(d, new T.CylinderGeometry(r * 1.01, r * 1.01, .14, 28).rotateZ(Math.PI / 2), std(stripe, .7));
    d.position.set(0, r, z); g.add(d); drums.push(d);
  }
  add(g, new T.BoxGeometry(1.1, .62, 1.5), std(body, .5), 0, 1.05, 0); add(g, new T.BoxGeometry(.8, .42, .7), std(body, .5), 0, 1.5, -.55);
  add(g, new T.BoxGeometry(.5, .12, .5), std('#2b2f3a', .8), 0, 1.4, .1);
  const roof = std('#ff8a1f', .5); for (const x of [-.52, .52]) for (const z of [-.15, .7]) add(g, new T.CylinderGeometry(.03, .03, 1.1, 8), roof, x, 1.95, z);
  add(g, new T.BoxGeometry(1.3, .07, 1.2), roof, 0, 2.5, .28);
  g.userData.roll = (a = 0) => { for (const d of drums) d.rotation.x = a; }; return g;
}

/** soft dust puffs billowing from `origin` from t0 for `dur` seconds, drifting by `drift`, growing and fading; `.userData.at(t, t0, origin, dur, drift)` */
export function dust(n = 36, { seed = 5, col = '#dcc89c', size = 1.6, life = 1.6, rise = .8 } = {}) {
  const R = rng(seed), g = new T.Group(), tex = E.glowTex(), ps = Array.from({ length: n }, () => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, color: col, transparent: true, depthWrite: false })); s.visible = false; g.add(s);
    return { s, j: [(R() - .5) * 1.4, R() * .5, (R() - .5) * 1.4], k: .7 + R() * .6 };
  });
  g.userData.at = (t, t0 = 0, origin = [0, 0, 0], dur = 1, drift = [1.5, 0, 0]) => {
    ps.forEach((p, i) => {
      const age = t - (t0 + i / n * dur), q = age / life; p.s.visible = age >= 0 && q <= 1; if (!p.s.visible) return;
      const sz = size * p.k * (.5 + q * 1.3);   // lifted by half its size so the sprite never sinks into the ground
      p.s.position.set(origin[0] + p.j[0] + drift[0] * age, origin[1] + p.j[1] + rise * age + drift[1] * age + sz * .5, origin[2] + p.j[2] + drift[2] * age);
      p.s.scale.setScalar(sz); p.s.material.opacity = .75 * Math.pow(1 - q, 1.5) * Math.min(1, age * 8);
    });
  };
  g.visible = true; return g;
}

/** a comic impact star (yellow, black outline) that pops in with an overshoot, holds, and shrinks away; always faces the camera. `.userData.pop(t, t0, origin, hold)` */
export function starburst(size = 1, { col = '#ffd21f', core = '#fff4a8', ink = '#1c1b2b', points = 9, seed = 3 } = {}) {
  const R = rng(seed), tex = canvasTex(256, 256, c => {
    const star = (r0, r1, fill, lw) => { c.beginPath(); for (let i = 0; i < points * 2; i++) { const a = i / (points * 2) * 6.2832, r = (i % 2 ? r0 : r1) * (.9 + R() * .2); c[i ? 'lineTo' : 'moveTo'](128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } c.closePath(); c.fillStyle = fill; c.fill(); if (lw) { c.lineWidth = lw; c.strokeStyle = ink; c.lineJoin = 'round'; c.stroke(); } };
    star(60, 118, col, 10); star(34, 70, core, 0);
  }, { srgb: true }), sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false })), g = new T.Group();
  g.add(sp); g.visible = false;
  g.userData.pop = (t, t0 = 0, origin = [0, 0, 0], hold = .35) => {
    const a = t - t0, up = .12, tot = up + hold + .12; g.visible = a >= 0 && a <= tot; if (!g.visible) return;
    const k = a < up ? eob(a / up) : a < up + hold ? 1 : 1 - (a - up - hold) / .12; sp.scale.setScalar(size * Math.max(k, 0)); sp.material.rotation = .15 * Math.sin(a * 30); g.position.set(...origin);
  };
  return g;
}

/** a far city (no fog, so it stays crisp like the reference): blue-and-white glass towers (taller in the middle, some with a red antenna) in a band `width` wide and `depth` deep behind the origin (-z). Place it at the horizon */
export function skyline({ n = 60, seed = 8, width = 90, depth = 12, maxH = 34, antennae = true } = {}) {
  const R = rng(seed), g = new T.Group();
  const mats = ['#f6faff', '#dcecff', '#c9e2ff'].map(w => { const map = canvasTex(64, 64, c => { c.fillStyle = w; c.fillRect(0, 0, 64, 64); c.fillStyle = '#2f8fe0'; c.fillRect(8, 9, 48, 40); c.fillStyle = '#8fd0ff'; c.fillRect(8, 9, 48, 12); }); map.wrapS = map.wrapT = T.RepeatWrapping; return std('#ffffff', .55, .05, { fog: false, map }); });
  const red = std('#ff3b3b', .4, 0, { fog: false, emissive: new T.Color('#ff3b3b'), emissiveIntensity: .6 });
  for (let i = 0; i < n; i++) {
    const x = (R() - .5) * width, z = -R() * depth, w = 3 + R() * 5, d = 3 + R() * 4, bell = Math.exp(-Math.pow(x / (width * .3), 2)) + .15, h = Math.max(4, maxH * (.2 + .8 * Math.pow(R(), 1.5)) * Math.min(1, bell));
    const b = new T.Mesh(E.uvBox(w, h, d, 2.2, 2.4), mats[i % 3]); b.position.set(x, h / 2, z); g.add(b);
    if (antennae && R() < .2) { const a = new T.Mesh(new T.CylinderGeometry(.07, .07, 3, 6), red); a.position.set(x, h + 1.5, z); g.add(a); }
  }
  return g;
}

/** `n` orange traffic cones with a white band, scattered over a [w, d] area around the origin */
export function trafficCones(n = 6, { seed = 4, spread = [5, 4], size = 1 } = {}) {
  const R = rng(seed), g = new T.Group(), o = std('#ff6a13', .6), w = std('#ffffff', .6), b = std('#2b2f3a', .8);
  for (let i = 0; i < n; i++) {
    const c = new T.Group(); add(c, new T.BoxGeometry(.5, .04, .5), b, 0, .02, 0); add(c, new T.ConeGeometry(.19, .55, 14), o, 0, .3, 0); add(c, new T.CylinderGeometry(.115, .14, .1, 14), w, 0, .3, 0);
    c.scale.setScalar(size); c.position.set((R() - .5) * spread[0], 0, (R() - .5) * spread[1]); c.rotation.y = R() * 6.28; g.add(c);
  }
  return g;
}

/** `n` open paint buckets (blue, with yellow or white paint inside and a handle), scattered over a [w, d] area around the origin */
export function paintBuckets(n = 2, { seed = 6, spread = [1.5, 1], size = 1, col = '#1f4fc4' } = {}) {
  const R = rng(seed), g = new T.Group(), bm = std(col, .5, .1), hm = std('#2b2f3a', .6, .5);
  for (let i = 0; i < n; i++) {
    const b = new T.Group(); add(b, new T.CylinderGeometry(.2, .17, .32, 18), bm, 0, .16, 0);
    add(b, new T.CylinderGeometry(.18, .18, .01, 18), std(i % 2 ? '#ffffff' : '#f5c518', .4), 0, .3, 0);
    const h = add(b, new T.TorusGeometry(.2, .012, 6, 18, Math.PI), hm, 0, .32, 0); h.rotation.set(0, 0, 0);
    b.scale.setScalar(size); b.position.set((R() - .5) * spread[0], 0, (R() - .5) * spread[1]); g.add(b);
  }
  return g;
}

/* ---------- second batch: the town, the highway and what drives on it ---------- */

/** a row of colourful pitched-roof houses along x (faces +z) with a clock tower and two teal domes, no fog (it stays crisp on the horizon). `width` = how wide the row is */
export function townRow({ n = 18, seed = 12, width = 40 } = {}) {
  const R = rng(seed), g = new T.Group(), cols = ['#f08a8a', '#f4b6a0', '#e8d2b0', '#e86a6a', '#f2c46d', '#d98ab0', '#f6e0c8'], roofs = ['#c8453b', '#b0392f', '#d9693a'];
  const tile = canvasTex(64, 64, c => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#5a6a8a'; c.fillRect(10, 12, 18, 22); c.fillRect(36, 12, 18, 22); c.fillStyle = '#ffffff'; c.fillRect(18, 12, 2, 22); c.fillRect(44, 12, 2, 22); c.fillRect(10, 22, 18, 2); c.fillRect(36, 22, 18, 2); c.fillStyle = '#e9dfd0'; c.fillRect(0, 56, 64, 8); });
  tile.wrapS = tile.wrapT = T.RepeatWrapping;
  const wall = c => std(c, .8, 0, { map: tile, fog: false }), roofM = c => std(c, .75, 0, { fog: false }), teal = std('#2fb5b0', .4, .2, { fog: false });
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1) - .5) * width + (R() - .5) * .6, w = width / n * (1.05 + R() * .3), h = 3 + R() * 2.2, d = 2.4;
    const b = new T.Mesh(E.uvBox(w, h, d, 1.6, 1.8), wall(cols[Math.floor(R() * cols.length)])); b.position.set(x, h / 2, 0); g.add(b);
    const r = new T.Mesh(new T.ConeGeometry(Math.hypot(w, d) * .62, 1.4 + R() * .8, 4), roofM(roofs[Math.floor(R() * roofs.length)])); r.rotation.y = Math.PI / 4; r.position.set(x, h + .8, 0); r.scale.set(1, 1, d / w * 1.1); g.add(r);
  }
  const tw = new T.Mesh(E.uvBox(1.8, 9, 1.8, 1.6, 2.2), wall('#d96a78')); tw.position.set(width * .08, 4.5, 0); g.add(tw);
  const tr = new T.Mesh(new T.ConeGeometry(1.5, 3, 4), teal); tr.rotation.y = Math.PI / 4; tr.position.set(width * .08, 10.5, 0); g.add(tr);
  const clk = new T.Mesh(new T.CircleGeometry(.6, 24), std('#ffffff', .5, 0, { fog: false })); clk.position.set(width * .08, 7.6, .92); g.add(clk);
  for (const [dx, hs] of [[-.22, 4.6], [.3, 4.2]]) { const dm = new T.Mesh(new T.SphereGeometry(1.5, 18, 10, 0, 6.3, 0, 1.57), teal); dm.position.set(width * dx, hs + 1, -.3); g.add(dm); }
  return g;
}

/** a straight highway running away along -z from the origin: lanes with dashed lines, tan shoulders, white guard rails with gold posts, tulip borders and gold street lamps */
export function highway({ length = 120, width = 7, lampEvery = 12, seed = 7 } = {}) {
  const R = rng(seed), g = new T.Group(), hw = width / 2, per = 6;
  const tex = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#4a5068'; c.fillRect(0, 0, w, h); c.fillStyle = '#f4f4ee'; c.fillRect(w * .02, 0, w * .025, h); c.fillRect(w * .955, 0, w * .025, h); for (const u of [.335, .665]) c.fillRect(w * u - 2, 0, 4, h * .5); });
  tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(1, length / per);
  const flat = (w, y, mat, z0 = 0) => { const m = new T.Mesh(new T.PlaneGeometry(w, length), mat); m.rotation.x = -Math.PI / 2; m.position.set(0, y, z0 - length / 2); m.receiveShadow = true; g.add(m); return m; };
  flat(width, .03, std('#ffffff', .85, 0, { map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); flat(width + 3.2, .02, std('#d2b27a', 1, 0, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  const rail = std('#f2f4f8', .5, .2), gold = std('#f2b61c', .35, .6), lampM = std('#f2b61c', .4, .5), glow = std('#fff3c0', .5, 0, { emissive: new T.Color('#ffe9a0'), emissiveIntensity: 1 });
  const fl = new T.InstancedMesh(new T.SphereGeometry(.16, 6, 5), std('#ffffff', .7), Math.round(length * 5 * 2)), tmp = new T.Object3D(), cols = ['#e8333a', '#f5c518', '#ff7ab0', '#ffffff', '#b04ae0'].map(c => new T.Color(c)); let k = 0;
  for (const s of [-1, 1]) {
    const x = s * (hw + 1.2); add(g, new T.BoxGeometry(.12, .3, length), rail, x, .65, -length / 2);
    for (let z = 0; z > -length; z -= 4) { add(g, new T.CylinderGeometry(.05, .05, .7, 8), rail, x, .35, z); add(g, new T.SphereGeometry(.09, 8, 6), gold, x, .75, z); }
    add(g, new T.BoxGeometry(2.4, .04, length), std('#4fae3a', 1), s * (hw + 3.3), .01, -length / 2).receiveShadow = true;
    for (let i = 0; i < length * 5; i++, k++) { tmp.position.set(s * (hw + 2.3 + R() * 2), .14 + R() * .08, -R() * length); tmp.scale.setScalar(.8 + R() * .6); tmp.updateMatrix(); fl.setMatrixAt(k, tmp.matrix); fl.setColorAt(k, cols[Math.floor(R() * cols.length)]); }
    for (let z = -2; z > -length; z -= lampEvery) {
      const l = new T.Group(); add(l, new T.CylinderGeometry(.07, .1, 6.5, 8), lampM, 0, 3.25, 0); const a = add(l, new T.BoxGeometry(1.6, .1, .1), lampM, -s * .8, 6.5, 0); add(l, new T.SphereGeometry(.2, 10, 8), glow, -s * 1.5, 6.4, 0); l.position.set(s * (hw + 1.9), 0, z); g.add(l);
    }
  }
  fl.instanceMatrix.needsUpdate = true; fl.instanceColor.needsUpdate = true; g.add(fl); return g;
}

/** a golden cartoon statue of a stout, moustached man with one arm raised and a medal, on a pale plinth with an orange plaque. `h` = height of the figure; hide it with `visible` when it breaks */
export function statue(h = 4, { col = '#ffc233', base = '#e6e9f2' } = {}) {
  const g = new T.Group(), gold = std(col, .3, .6, { emissive: new T.Color('#7a5200'), emissiveIntensity: .35 }), u = h / 4;
  add(g, new T.BoxGeometry(2.6, 1, 2.6), std(base, .6), 0, .5, 0); add(g, new T.BoxGeometry(1.7, .6, .1), std('#ffa51f', .5), 0, .5, 1.32);
  const f = new T.Group(); f.position.y = 1; f.scale.setScalar(u); g.add(f);
  const body = add(f, new T.SphereGeometry(.9, 24, 16), gold, 0, 1.5, 0); body.scale.set(1, 1.1, .85);
  for (const x of [-.35, .35]) add(f, new T.CylinderGeometry(.22, .26, 1, 12), gold, x, .5, 0);
  add(f, new T.SphereGeometry(.55, 20, 14), gold, 0, 2.85, 0); for (const x of [-.18, .18]) add(f, new T.SphereGeometry(.2, 10, 8), gold, x, 2.72, .5).scale.set(1, .6, .6);
  add(f, new T.CylinderGeometry(.11, .11, 1.15, 8), gold, -1.02, 2.5, 0).rotation.z = .5; add(f, new T.SphereGeometry(.19, 10, 8), gold, -1.3, 3.02, 0);
  add(f, new T.CylinderGeometry(.11, .11, .95, 8), gold, .9, 1.6, 0).rotation.z = .35; add(f, new T.CircleGeometry(.2, 16), std('#fff2a0', .3, .8, { emissive: new T.Color('#ffd21f'), emissiveIntensity: .5 }), .3, 1.9, .78);
  return g;
}

/* ---------- vehicles: front = +x, origin on the ground, `.userData.seat` = where a seated cast member goes, `.userData.roll(angle)` spins the wheels ---------- */
const wheel = (r, wd, mat) => { const w = new T.Group(), geo = new T.CylinderGeometry(r, r, wd, 16); geo.rotateX(Math.PI / 2); add(w, geo, mat); add(w, new T.CylinderGeometry(r * .5, r * .5, wd + .02, 10).rotateX(Math.PI / 2), std('#c8ccd6', .4, .6)); return w; };

/** a box truck: a red cab with a windscreen and a white box body with a blue stripe, six wheels. `seat` = the driver's seat */
export function truck(s = 1, { cab = '#d9302c', box = '#eef2f7', stripe = '#4aa0d8' } = {}) {
  const g = new T.Group(), body = std(cab, .4, .1), tyre = std('#1a1a20', .85), ws = [];
  g.scale.setScalar(s);
  add(g, new T.BoxGeometry(2, .5, 2), std('#2b2f3a', .7), 0, .6, 0).scale.set(3.4, 1, 1);
  add(g, new T.BoxGeometry(1.9, 1.3, 2.1), body, 2.4, 1.55, 0); add(g, new T.BoxGeometry(1.2, .5, 2.1), body, 3.5, 1.05, 0);
  add(g, new T.BoxGeometry(.05, .75, 1.7), new T.MeshStandardMaterial({ color: '#6fa8d0', roughness: .05, transparent: true, opacity: .45, depthWrite: false }), 3.36, 1.85, 0);
  add(g, new T.BoxGeometry(4.6, 2.4, 2.2), std(box, .6), -1.2, 2.1, 0); add(g, new T.BoxGeometry(4.62, .3, 2.22), std(stripe, .5), -1.2, 1.5, 0);
  for (const [x, z] of [[3.3, 1.05], [3.3, -1.05], [-.2, 1.05], [-.2, -1.05], [-2, 1.05], [-2, -1.05]]) { const w = wheel(.5, .4, tyre); w.position.set(x, .5, z); g.add(w); ws.push(w); }
  for (const z of [.7, -.7]) add(g, new T.SphereGeometry(.17, 10, 8), std('#fff7c8', .3, 0, { emissive: new T.Color('#ffe9a0'), emissiveIntensity: 1.2 }), 4.1, 1.05, z).scale.set(.5, 1, 1.2);
  g.userData.seat = [2.6, 1.7, 0]; g.userData.roll = (a = 0) => { for (const w of ws) w.rotation.z = -a; }; return g;
}

/** an open classic convertible (gold trim, red seats, a little flag on the bonnet): the driver sits high so a cast member shows from the chest up. `seat` = the driver's seat */
export function carOpen(s = 1, { col = '#1f3fa0', trim = '#f2b61c' } = {}) {
  const g = new T.Group(), body = std(col, .3, .2), gold = std(trim, .35, .6), tyre = std('#1a1a20', .85), ws = [];
  g.scale.setScalar(s);
  add(g, new T.BoxGeometry(4.4, .8, 1.9), body, 0, .75, 0); add(g, new T.BoxGeometry(1.5, .5, 1.8), body, 1.7, 1.15, 0);
  for (const z of [-.95, .95]) add(g, new T.BoxGeometry(4.4, .06, .05), gold, 0, 1.12, z * 1.0);
  add(g, new T.BoxGeometry(.9, .55, 1.5), std('#b4262e', .7), -.9, 1.3, 0); add(g, new T.BoxGeometry(.4, .7, 1.5), std('#b4262e', .7), -1.45, 1.55, 0);
  add(g, new T.BoxGeometry(.08, .45, 1.7), new T.MeshStandardMaterial({ color: '#9fd0ee', roughness: .05, transparent: true, opacity: .4, depthWrite: false }), .55, 1.6, 0).rotation.z = -.3;
  add(g, new T.TorusGeometry(.28, .03, 6, 16), std('#2b2f3a', .6), .25, 1.5, 0).rotation.y = Math.PI / 2 - .35;
  add(g, new T.BoxGeometry(.1, .5, 1.2), gold, 2.45, .95, 0); add(g, new T.CylinderGeometry(.015, .015, .9, 6), gold, 1.9, 1.7, .55); add(g, new T.BoxGeometry(.02, .22, .35), std('#e8333a', .6), 1.9, 2, .72);
  for (const [x, z] of [[1.4, .95], [1.4, -.95], [-1.4, .95], [-1.4, -.95]]) { const w = wheel(.42, .3, tyre); w.position.set(x, .42, z); g.add(w); ws.push(w); }
  for (const z of [.6, -.6]) add(g, new T.SphereGeometry(.17, 10, 8), std('#fff7c8', .3, 0, { emissive: new T.Color('#ffe9a0'), emissiveIntensity: 1.2 }), 2.35, .9, z).scale.set(.5, 1, 1.2);
  g.userData.seat = [-.1, 1.5, 0]; g.userData.roll = (a = 0) => { for (const w of ws) w.rotation.z = -a; }; return g;
}

/** a wooden table (top at y = .9, width x depth, origin on the floor under its middle) with a patchwork map of green and yellow fields, a cluster of blue towers and a cluster of red roofs. `.userData.line(k)` draws a straight red line between the two cities, 0..1 */
export function tabletopMap({ w = 6, d = 3.4, seed = 9 } = {}) {
  const R = rng(seed), g = new T.Group(), wood = std('#7a4a2a', .7), ty = .94;
  add(g, new T.BoxGeometry(w + .5, .12, d + .5), wood, 0, .84, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) add(g, new T.BoxGeometry(.25, .8, .25), wood, x * (w / 2 - .1), .4, z * (d / 2 - .1));
  add(g, new T.BoxGeometry(w + .3, .04, d + .3), std('#d8a21c', .4, .5), 0, .9, 0);
  const map = canvasTex(256, 128, (c, cw, ch) => { const pal = ['#5cc23a', '#6fd04a', '#f5c518', '#e8b814', '#b4dc5a', '#4aae32']; for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) { c.fillStyle = pal[Math.floor(R() * pal.length)]; c.fillRect(x * 16, y * 16, 16, 16); } });
  add(g, new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2), std('#ffffff', .9, 0, { map }), 0, ty, 0).castShadow = false;
  const A = [-w * .25, d * .3], B = [w * .12, -d * .32];
  const mats = ['#eaf2ff', '#bcd8f7', '#8fc4f0'].map(c => std(c, .5, .1));
  for (let i = 0; i < 26; i++) add(g, new T.BoxGeometry(.14 + R() * .1, .15 + R() * .5, .14 + R() * .1), mats[i % 3], A[0] + (R() - .5) * 1.2, ty + .1 + R() * .15, A[1] + (R() - .5) * .8);
  for (let i = 0; i < 30; i++) { const x = B[0] + (R() - .5) * 1.1, z = B[1] + (R() - .5) * .6; add(g, new T.BoxGeometry(.14, .1, .14), std('#f2d2b8', .8), x, ty + .05, z); add(g, new T.ConeGeometry(.12, .1, 4), std('#c8453b', .7), x, ty + .15, z).rotation.y = Math.PI / 4; }
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), ln = new T.Mesh(new T.BoxGeometry(1, .02, .04), std('#e8333a', .5)); ln.position.set(A[0], ty + .02, A[1]); ln.rotation.y = -Math.atan2(B[1] - A[1], B[0] - A[0]); g.add(ln);
  g.userData.line = (k = 1) => { const q = clamp(k); ln.visible = q > 0; ln.scale.x = Math.max(q * len, 1e-4); ln.position.set(A[0] + (B[0] - A[0]) * q / 2, ty + .02, A[1] + (B[1] - A[1]) * q / 2); }; g.userData.line(1); return g;
}

/** big white cumulus clouds (clusters of squashed spheres with a flat blue-tinted underside), no fog: scattered over `spread` [width, height of the band] at depth z, y from `y`. Real 3D, so the camera moves past them */
export function puffyClouds(n = 6, { seed = 9, spread = [140, 24], y = 30, z = -120, size = 14 } = {}) {
  const R = rng(seed), g = new T.Group(), m = std('#ffffff', 1, 0, { emissive: new T.Color('#cfe6ff'), emissiveIntensity: .45, fog: false });
  for (let i = 0; i < n; i++) {
    const c = new T.Group(), s = size * (.7 + R() * .6), k = 6 + Math.floor(R() * 4);
    for (let j = 0; j < k; j++) { const r = s * (.35 + R() * .4), b = new T.Mesh(new T.SphereGeometry(r, 14, 10), m); b.position.set((j / (k - 1) - .5) * s * 2.2, r * .5 * (j % 2 ? 1 : .6), (R() - .5) * s * .5); b.scale.y = .8; c.add(b); }
    c.position.set((R() - .5) * spread[0], y + R() * spread[1], z - R() * 40); g.add(c);
  }
  return g;
}
