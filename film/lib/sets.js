import { THREE, canvasTex, rng } from './core.js';
import * as E from './env.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const T = THREE, TAU = Math.PI * 2;
const memo = {}, m = (k, f) => memo[k] || (memo[k] = f());
export const woodTex = () => m('wood', () => canvasTex(512, 512, (c, w, h) => { const R = rng(4); for (let i = 0; i < 8; i++) { c.fillStyle = `hsl(${28 + R() * 8},${42 + R() * 10}%,${42 + R() * 12}%)`; c.fillRect(0, i * 64, w, 64); for (let k = 0; k < 14; k++) { c.strokeStyle = `rgba(60,30,10,${R() * .18})`; c.beginPath(); const y = i * 64 + R() * 64; c.moveTo(0, y); c.bezierCurveTo(150, y + R() * 6 - 3, 350, y + R() * 6 - 3, w, y); c.stroke(); } c.fillStyle = 'rgba(40,20,5,.5)'; c.fillRect(0, i * 64, w, 2); } }, { repeat: [3, 3] }));
export const paperTex = (a = '#f0d9b5', b = '#e6c99a') => m('paper' + a, () => canvasTex(256, 256, (c, w, h) => { c.fillStyle = a; c.fillRect(0, 0, w, h); c.fillStyle = b; for (let x = 0; x < w; x += 64) c.fillRect(x, 0, 32, h); c.fillStyle = 'rgba(160,100,60,.25)'; for (let y = 16; y < h; y += 48) for (let x = 16; x < w; x += 64) { c.beginPath(); c.arc(x + 16, y, 5, 0, TAU); c.fill(); } }, { repeat: [3, 1.5] }));
export const tileTex = (a = '#f4f1ea', b = '#6fb6c4') => m('tile' + a + b, () => canvasTex(256, 256, (c, w, h) => { c.fillStyle = a; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 3; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, h); c.moveTo(0, i * 64); c.lineTo(w, i * 64); c.stroke(); } c.fillStyle = b; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2 === 0) { c.beginPath(); c.arc(x * 64 + 32, y * 64 + 32, 12, 0, TAU); c.fill(); } }, { repeat: [6, 3] }));
const std = (col, r = .8, mt = 0) => new T.MeshStandardMaterial({ color: col, roughness: r, metalness: mt });
export const box = (w, h, d, mat, x = 0, y = 0, z = 0, parent) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; parent && parent.add(b); return b; };

/* room: floor + back wall (with window hole) + left wall; camera sits in the open front/right */
export function room(scene, { w = 9, d = 8, h = 3.4, wall = paperTex(), floor = woodTex(), win = { x: 1.2, y: 1.9, w: 2.2, h: 1.7 }, sky = ['#8fd0ff', '#ffe9b8'] } = {}) {
  const g = new T.Group(); scene.add(g);
  const fl = E.ground(w, d, floor, 0); g.add(fl);
  const wm = new T.MeshStandardMaterial({ map: wall, roughness: .95 });
  const bz = -d / 2, ww = win;
  if (ww) { // wall with window hole: 4 slabs
    const L = ww.x - ww.w / 2 + w / 2, Rr = w - L - ww.w;
    box(L, h, .2, wm, -w / 2 + L / 2, h / 2, bz, g); box(Rr, h, .2, wm, w / 2 - Rr / 2, h / 2, bz, g);
    box(ww.w, h - ww.y - ww.h / 2, .2, wm, ww.x, h - (h - ww.y - ww.h / 2) / 2, bz, g); box(ww.w, ww.y - ww.h / 2, .2, wm, ww.x, (ww.y - ww.h / 2) / 2, bz, g);
    const pane = new T.Mesh(new T.PlaneGeometry(ww.w, ww.h), new T.MeshBasicMaterial({ map: canvasTex(64, 128, (c, W, H) => { const q = c.createLinearGradient(0, 0, 0, H); q.addColorStop(0, sky[0]); q.addColorStop(1, sky[1]); c.fillStyle = q; c.fillRect(0, 0, W, H); }), toneMapped: false })); pane.position.set(ww.x, ww.y, bz - .6); g.add(pane); g.userData.pane = pane;
    const fm = std('#f6efe0', .6); box(ww.w + .2, .1, .3, fm, ww.x, ww.y + ww.h / 2, bz + .02, g); box(ww.w + .2, .1, .3, fm, ww.x, ww.y - ww.h / 2, bz + .02, g); box(.1, ww.h, .3, fm, ww.x - ww.w / 2, ww.y, bz + .02, g); box(.1, ww.h, .3, fm, ww.x + ww.w / 2, ww.y, bz + .02, g); box(.07, ww.h, .1, fm, ww.x, ww.y, bz + .02, g); box(ww.w, .07, .1, fm, ww.x, ww.y, bz + .02, g);
    const cm = std('#e8836a', .95); [-1, 1].forEach(s => { const c = box(.32, ww.h + .6, .1, cm, ww.x + s * (ww.w / 2 + .3), ww.y, bz + .22, g); c.rotation.z = s * .04; });
  } else box(w, h, .2, wm, 0, h / 2, bz, g);
  box(.2, h, d, wm, -w / 2, h / 2, 0, g);
  box(w, .22, .12, std('#fff4de', .7), 0, .11, bz + .12, g); box(.12, .22, d, std('#fff4de', .7), -w / 2 + .12, .11, 0, g);
  return g;
}
const rbox = (w, h, d, mat, r = .1) => { const b = new T.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat); b.castShadow = b.receiveShadow = true; return b; };
export function bed(col = '#4a90d9') {
  const g = new T.Group(), wood = std('#7a4e2d', .6);
  box(2.2, .35, 3.0, wood, 0, .3, 0, g); box(2.2, 1.4, .15, wood, 0, .95, -1.5, g);
  const mat = rbox(2.0, .4, 2.8, std('#f4efe4', .9)); mat.position.y = .6; g.add(mat);
  const bl = rbox(2.05, .28, 1.9, std(col, .95), .12); bl.position.set(0, .86, .45); g.add(bl);
  const pl = rbox(.9, .22, .55, std('#fffaf0', .9), .1); pl.position.set(0, .88, -1.1); g.add(pl);
  return g;
}
export function alarmClock(S) {
  const g = new T.Group(), red = std('#d9534f', .35, .3), gold = std('#e8b73a', .3, .8);
  const body = new T.Mesh(new T.CylinderGeometry(.32, .32, .22, 32), red); body.rotation.x = Math.PI / 2; body.castShadow = true; g.add(body);
  const face = new T.Mesh(new T.CircleGeometry(.27, 32), new T.MeshBasicMaterial({ map: canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#fffaf0'; c.fillRect(0, 0, w, h); c.translate(128, 128); c.fillStyle = '#222'; c.strokeStyle = '#222'; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; c.lineWidth = i % 3 ? 5 : 10; c.beginPath(); c.moveTo(Math.cos(a) * 100, Math.sin(a) * 100); c.lineTo(Math.cos(a) * 118, Math.sin(a) * 118); c.stroke(); } c.lineWidth = 12; c.beginPath(); c.moveTo(0, 0); c.lineTo(-30, -62); c.stroke(); c.lineWidth = 8; c.beginPath(); c.moveTo(0, 0); c.lineTo(8, -96); c.stroke(); }) })); face.position.z = .115; g.add(face);
  [-1, 1].forEach(s => { const b = new T.Mesh(new T.SphereGeometry(.15, 16, 8, 0, TAU, 0, Math.PI / 2), gold); b.position.set(s * .2, .3, 0); b.rotation.z = -s * .5; b.castShadow = true; g.add(b); });
  [-1, 1].forEach(s => { const f = box(.05, .12, .05, gold, s * .22, -.36, 0, g); });
  return g;
}
export function kettle() { // lathe body + spout + handle
  const g = new T.Group(), met = new T.MeshStandardMaterial({ color: '#c9ced6', metalness: 1, roughness: .22, envMapIntensity: 1.2 });
  const pts = [[0, 0], [.34, 0], [.42, .12], [.43, .3], [.36, .5], [.2, .62], [.12, .68], [0, .7]].map(p => new T.Vector2(p[0], p[1]));
  const b = new T.Mesh(new T.LatheGeometry(pts, 40), met); b.castShadow = true; g.add(b);
  const sp = new T.Mesh(new T.CylinderGeometry(.05, .1, .45, 12), met); sp.position.set(.46, .42, 0); sp.rotation.z = -1.0; g.add(sp);
  const hd = new T.Mesh(new T.TorusGeometry(.3, .045, 10, 28, Math.PI), std('#222', .6)); hd.position.set(-.05, .6, 0); hd.rotation.z = 0; g.add(hd);
  const kn = new T.Mesh(new T.SphereGeometry(.07, 12, 8), std('#d9534f', .5)); kn.position.y = .74; g.add(kn); return g;
}
export function mug(col = '#f4f0e6') { const g = new T.Group(), mt = std(col, .35, .05); const b = new T.Mesh(new T.CylinderGeometry(.16, .14, .3, 28, 1, true), mt); b.material.side = T.DoubleSide; b.castShadow = true; const bt = new T.Mesh(new T.CircleGeometry(.14, 24), mt); bt.rotation.x = -Math.PI / 2; bt.position.y = -.15; const h = new T.Mesh(new T.TorusGeometry(.09, .025, 8, 16, Math.PI), mt); h.position.set(.17, 0, 0); h.rotation.z = -Math.PI / 2; const cf = new T.Mesh(new T.CircleGeometry(.145, 24), std('#4a2a18', .3)); cf.rotation.x = -Math.PI / 2; cf.position.y = .1; g.add(b, bt, h, cf); return g; }
/* glass-like liquid arc: tube along a parabola */
export function stream(p0, p1, lift, r = .035, col = 0x9fdcff) { const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new T.Vector3(p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t + lift * 4 * t * (1 - t) - 0, p0[2] + (p1[2] - p0[2]) * t)); }
  const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 40, r, 10, false), new T.MeshPhysicalMaterial({ color: col, roughness: .05, transmission: 0, transparent: true, opacity: .75, clearcoat: 1, envMapIntensity: 1.6 })); return m; }
export function droplets(n, c, spread, r = .03, col = 0x9fdcff, seed = 3) { const R = rng(seed), g = new T.Group(), mt = new T.MeshPhysicalMaterial({ color: col, roughness: .05, transparent: true, opacity: .8, clearcoat: 1 }); for (let i = 0; i < n; i++) { const d = new T.Mesh(new T.SphereGeometry(r * (.5 + R()), 10, 8), mt); d.position.set(c[0] + (R() - .5) * spread[0], c[1] + (R() - .5) * spread[1], c[2] + (R() - .5) * spread[2]); g.add(d); } return g; }
export function bench() { const g = new T.Group(), w = std('#8a5a33', .7), mt = std('#2d3340', .5, .7); for (let i = 0; i < 4; i++) box(2.0, .06, .13, w, 0, .5, -.2 + i * .14, g); for (let i = 0; i < 3; i++) { const b = box(2.0, .06, .13, w, 0, .9 + i * .14, -.38, g); b.rotation.x = -.15; } [-.9, .9].forEach(x => { box(.06, .5, .6, mt, x, .25, 0, g); box(.06, .8, .06, mt, x, .65, -.4, g); }); return g; }
