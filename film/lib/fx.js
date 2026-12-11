// Effects shared by every film: lightning bolts, rain, sparks, fire, glow, storm sky, number labels.
// Everything is a pure function of time (seeded), so frames reproduce and renders can resume.
import { THREE, canvasTex, rng, clamp, lerp, sstep } from './core.js';
import * as E from './env.js';
const T = THREE;

/* ---------- lightning ---------- */
function jag(a, b, R, seg, amp) {
  const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), len = d.length();
  const n = Math.abs(d.x) > .9 * len ? new T.Vector3(0, 0, 1) : new T.Vector3(1, 0, 0);
  const u = d.clone().cross(n).normalize(), v = d.clone().cross(u).normalize();
  const pts = []; let ou = 0, ov = 0;
  for (let i = 0; i <= seg; i++) {
    const k = i / seg; ou = ou * .55 + (R() - .5) * 2 * amp * len; ov = ov * .55 + (R() - .5) * 2 * amp * len;
    const e = i === 0 || i === seg ? 0 : 1;
    pts.push(A.clone().lerp(B, k).addScaledVector(u, ou * e).addScaledVector(v, ov * e));
  }
  return pts;
}
/** a bolt from a to b: white core + additive glow + branches; `.userData.set(k)` fades it (0..1). Build once, drive with strike() */
export function bolt(a, b, { seed = 1, w = .04, branches = 5, glow = 0x9cc8ff, seg = 16, amp = .07 } = {}) {
  const R = rng(seed), g = new T.Group();
  const mC = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, depthWrite: false, fog: false });
  const mG = new T.MeshBasicMaterial({ color: glow, toneMapped: false, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false });
  const tube = (pts, ww) => { const c = new T.CatmullRomCurve3(pts); g.add(new T.Mesh(new T.TubeGeometry(c, pts.length * 3, ww, 5, false), mC), new T.Mesh(new T.TubeGeometry(c, pts.length * 3, ww * 5, 6, false), mG)); };
  const main = jag(a, b, R, seg, amp); tube(main, w);
  const len = new T.Vector3(...a).distanceTo(new T.Vector3(...b));
  for (let k = 0; k < branches; k++) {
    const s = main[2 + Math.floor(R() * (seg - 4))], dir = new T.Vector3(R() - .5, -R() * .7 - .1, R() - .5).normalize().multiplyScalar(len * (.12 + R() * .22));
    tube(jag(s.toArray(), s.clone().add(dir).toArray(), R, 6, amp * 1.4), w * .5);
  }
  g.userData.set = k => { mC.opacity = k; mG.opacity = k * .55; g.visible = k > .01; }; g.userData.set(0);
  return g;
}
/** envelope of a strike that starts at t0: sharp rise, flicker, decay (0 outside) */
export const strike = (t, t0, d = .38) => { const q = (t - t0) / d; return q < 0 || q > 1 ? 0 : Math.pow(1 - q, 1.4) * (.55 + .45 * Math.abs(Math.sin(q * 23))); };
/** a short brightness bump for lights/sky at a strike */
export const flash = (t, t0, d = .5) => { const q = (t - t0) / d; return q < 0 || q > 1 ? 0 : Math.pow(1 - q, 2); };

/* ---------- glow / sparks / fire ---------- */
export function glow(col = 0xfff0b0, s = 2, pos = [0, 0, 0], op = 1) {
  const sp = new T.Sprite(new T.SpriteMaterial({ map: E.glowTex(), color: col, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  sp.position.set(...pos); sp.scale.set(s, s, 1); return sp;
}
/** a spark burst from `origin`: .at(t, t0) places it (n particles fly out, gravity, fade) */
export function sparks(n = 120, { col = 0xffd36a, size = .06, speed = 4, gravity = 6, seed = 7, life = 1.1 } = {}) {
  const R = rng(seed), dirs = [], pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, e = (R() * .9 + .05) * Math.PI / 2, v = speed * (.3 + R() * .7); dirs.push([Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(a) * Math.cos(e) * v]); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
  const m = new T.PointsMaterial({ map: E.glowTex(), color: col, size, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, sizeAttenuation: true });
  const p = new T.Points(g, m); p.frustumCulled = false;
  p.userData.at = (t, t0, origin = [0, 0, 0]) => {
    const s = t - t0; p.visible = s > 0 && s < life; if (!p.visible) return;
    const a = g.attributes.position; for (let i = 0; i < n; i++) { const d = dirs[i], k = 1 - Math.exp(-3 * s); a.setXYZ(i, origin[0] + d[0] * k, origin[1] + d[1] * k - gravity * s * s * .25, origin[2] + d[2] * k); } a.needsUpdate = true; m.opacity = 1 - s / life;
  };
  p.visible = false; return p;
}
/** a flame: `n` additive sprites rising and shrinking; .at(t, intensity 0..1) */
export function fire(n = 22, { w = .5, h = 1.2, seed = 3, hot = 0xffd070, cool = 0xff4a10, smoke = true } = {}) {
  const R = rng(seed), g = new T.Group(), ps = [];
  for (let i = 0; i < n; i++) {
    const s = glow(i % 3 ? cool : hot, 1, [0, 0, 0], 1); g.add(s); ps.push({ s, ph: R(), x: (R() - .5) * w, z: (R() - .5) * w * .5, sp: .8 + R() * .7 });
  }
  const sm = []; if (smoke) for (let i = 0; i < 10; i++) { const s = glow(0x2a2a30, 1, [0, 0, 0], .3); s.material.blending = T.NormalBlending; g.add(s); sm.push({ s, ph: R(), x: (R() - .5) * w }); }
  g.userData.at = (t, k = 1) => {
    g.visible = k > .01;
    for (const p of ps) { const q = (t * p.sp * .9 + p.ph) % 1; p.s.position.set(p.x * (1 - q * .6), q * h * k, p.z); const sz = (1 - q) * w * 1.7 * k + .02; p.s.scale.set(sz, sz, 1); p.s.material.opacity = (1 - q) * .9; }
    for (const p of sm) { const q = (t * .35 + p.ph) % 1; p.s.position.set(p.x + Math.sin(q * 6 + p.ph * 9) * .15, h * k * (.8 + q * 1.8), 0); const sz = (.3 + q) * w * 2.2 * k; p.s.scale.set(sz, sz, 1); p.s.material.opacity = (1 - q) * .28 * k; }
  };
  return g;
}

/* ---------- rain ---------- */
export function rain(n = 700, box = [30, 18, 20], { speed = 22, col = 0xbfd8ff, op = .5, slant = .15 } = {}) {
  const R = rng(11), ph = Array.from({ length: n }, () => [R(), R(), R()]), a = new Float32Array(n * 6);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3));
  const l = new T.LineSegments(g, new T.LineBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, fog: false })); l.frustumCulled = false;
  l.userData.at = (t, center = [0, 0, 0]) => {
    for (let i = 0; i < n; i++) { const [px, py, pz] = ph[i], y = ((py - t * speed / box[1] * (.8 + px * .4)) % 1 + 1) % 1, x = (px - .5) * box[0] + center[0] + y * box[1] * slant, yy = y * box[1] + center[1], z = (pz - .5) * box[2] + center[2];
      a.set([x, yy, z, x - slant * .8, yy + .8, z], i * 6); }
    g.attributes.position.needsUpdate = true;
  };
  return l;
}

/* ---------- storm sky ---------- */
/** dark sky dome + layered clouds; `.flash(k)` lights the whole sky white for a strike */
export function stormSky(scene, { top = '#0d1220', mid = '#2b3447', bot = '#5a5f6e', clouds = 26, seed = 5, spread = 160, height = 38 } = {}) {
  const dome = E.sky(scene, { top, mid, bot });
  const R = rng(seed), cs = [];
  for (let i = 0; i < clouds; i++) { const c = E.cloud((R() - .5) * spread, height + R() * 18, -40 - R() * spread * .7, 60 + R() * 70, .85); c.material.color.set(i % 3 ? 0x1f2535 : 0x3a4157); c.position.z = -30 - R() * spread * .8; scene.add(c); cs.push(c); }
  return { dome, clouds: cs, flash(k) { cs.forEach((c, i) => c.material.color.setRGB(.12 + k * .75, .14 + k * .78, .2 + k * .8)); dome.material.uniforms.m.value.set(mid).lerp(new T.Color('#c8dcff'), k * .8); } };
}

/* ---------- number / text labels ---------- */
/** a canvas label whose text you change per frame: `.set('1,000,000')`; billboard it (S.billboards.push) */
export function label(w = 3, h = .8, { size = 96, fill = '#fff', stroke = '#10131c', bg = null, font = '900 {s}px "Arial Black", Impact, sans-serif' } = {}) {
  const c = document.createElement('canvas'); c.width = 768; c.height = Math.round(768 * h / w); const x = c.getContext('2d');
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; let last = null;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  m.userData.set = (txt, col = fill) => { if (txt === last + col) return; last = txt + col; x.clearRect(0, 0, c.width, c.height);
    if (bg) { x.fillStyle = bg; x.beginPath(); x.roundRect(8, 8, c.width - 16, c.height - 16, 40); x.fill(); }
    x.font = font.replace('{s}', size); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = size * .14; x.strokeStyle = stroke; x.strokeText(txt, c.width / 2, c.height / 2); x.fillStyle = col; x.fillText(txt, c.width / 2, c.height / 2); tex.needsUpdate = true; };
  return m;
}
export const fmt = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export { clamp, lerp, sstep, rng };
