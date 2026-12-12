// Court and Moon kits (first used by Moon Court part 1): a courtroom stage, a Moon with a face, a lunar surface stage with footprints,
// a flag, a lunar lander and a gavel. Same rules as kits.js: build once, drive per frame as a pure function of the arguments, seeded rng only.
// Catalog: film/catalog/kits.json. Do not change what a kit draws once a film that uses it is approved: add an option instead.
import { THREE, canvasTex, rng, clamp, lerp } from './core.js';
import * as E from './env.js';
import { planet } from './planet.js';
const T = THREE;
const std = (c, r = .6, m = 0, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
const mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent && parent.add(m); return m; };
const box = (w, h, d, mat, x, y, z, parent) => mesh(new T.BoxGeometry(w, h, d), mat, x, y, z, parent);
/** a cylinder from point a to point b */
const rod = (a, b, r, mat, parent) => { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), m = new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 8), mat);
  m.position.copy(A.clone().add(B).multiplyScalar(.5)); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); m.castShadow = true; parent && parent.add(m); return m; };
const starField = (scene, n = 600, seed = 5, r = 150) => { const R = rng(seed), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const th = R() * 6.28, ph = Math.acos(2 * R() - 1); a.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3));
  scene.add(new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: .9 }))); };

/* ---------- the courtroom ---------- */
const woodTex = (col, rep) => canvasTex(512, 512, (c, w, h) => { const R = rng(21); c.fillStyle = col; c.fillRect(0, 0, w, h);
  for (let x = 0; x < 8; x++) { c.fillStyle = `rgba(${R() > .5 ? '255,220,170' : '0,0,0'},${.05 + R() * .08})`; c.fillRect(x * 64, 0, 64, h); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(x * 64, 0, 2, h); }
  for (let i = 0; i < 260; i++) { c.strokeStyle = `rgba(30,12,0,${R() * .16})`; c.lineWidth = 1; const x = R() * w, y = R() * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + R() * 4 - 2, y + 20 + R() * 40); c.stroke(); } }, { repeat: rep });
const panelTex = col => canvasTex(512, 512, (c, w, h) => { c.fillStyle = col; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 2; i++) { const x = 28 + i * 250; c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x, 40, 204, 432); c.fillStyle = 'rgba(255,214,160,.12)'; c.fillRect(x + 8, 48, 188, 416); c.strokeStyle = 'rgba(20,8,0,.6)'; c.lineWidth = 4; c.strokeRect(x, 40, 204, 432); } }, { repeat: [6, 1] });
const flagTex = (kind) => canvasTex(512, 320, (c, w, h) => { if (kind === 'blue') { c.fillStyle = '#1f3a7a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#d9b04a'; c.lineWidth = 8; c.strokeRect(16, 16, w - 32, h - 32); return; }
  for (let i = 0; i < 13; i++) { c.fillStyle = i % 2 ? '#f4f4f4' : '#b22234'; c.fillRect(0, i * h / 13, w, h / 13 + 1); }
  c.fillStyle = '#3c3b6e'; c.fillRect(0, 0, w * .42, h * 7 / 13); c.fillStyle = '#fff'; for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) { c.beginPath(); c.arc(22 + x * 32 + (y % 2) * 16, 22 + y * 30, 5, 0, 7); c.fill(); } });

/** a wood-panelled courtroom: raised judge's bench with a front panel, a gold seal and two flags on the back wall (the judge stands at [0, .5, -5.2]; the ledge is at y 1.36, put a gavel at y 1.43) */
export function courtroom(S, { wall = '#6b4a30', floor = '#4a3222', gold = '#d9b04a', flags = true, lamp = 1 } = {}) {
  const scene = new T.Scene(); scene.background = new T.Color('#150e09'); scene.environment = S.env; scene.environmentIntensity = .25;
  E.lights(scene, { sun: [-4, 9, 7], sunCol: 0xffe9c8, sunI: 1.5 * lamp, sky: 0xd9bf98, ground: 0x3a2618, hemiI: .8, shadow: 12, target: [0, 1, -3] });
  const fl = new T.Mesh(new T.PlaneGeometry(40, 40), new T.MeshStandardMaterial({ map: woodTex(floor, [6, 6]), roughness: .45, metalness: .05 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
  box(40, 9, .4, new T.MeshStandardMaterial({ map: panelTex(wall), roughness: .7 }), 0, 4.5, -8.2, scene);
  box(40, 1.2, .5, std('#3a2416', .6), 0, .6, -8, scene);
  const wood = std(wall, .55, .05), dark = std('#4a301d', .5, .05), g = std(gold, .5, .35);
  box(6.4, .5, 3.4, dark, 0, .25, -5.3, scene);                                    // the platform
  box(5.6, .8, .5, wood, 0, .9, -3.75, scene);                                  // the bench front
  box(5.9, .12, 1.3, dark, 0, 1.36, -4.05, scene);                                 // the top ledge
  for (const x of [-1.8, 0, 1.8]) box(1.5, .55, .08, std('#58391f', .6), x, .9, -3.47, scene);   // front panels
  const seal = mesh(new T.CylinderGeometry(.95, .95, .12, 40), g, 0, 6, -7.9, scene); seal.rotation.x = Math.PI / 2;
  const ring = mesh(new T.CylinderGeometry(.7, .7, .14, 40), std('#8a6a22', .55, .3), 0, 6, -7.88, scene); ring.rotation.x = Math.PI / 2;
  if (flags) for (const [x, k] of [[-4.4, 'us'], [4.4, 'blue']]) {
    rod([x, 0, -7.2], [x, 6.4, -7.2], .06, std('#c9a24a', .3, .8), scene);
    const cl = new T.Mesh(new T.PlaneGeometry(1.7, 1.1), new T.MeshStandardMaterial({ map: flagTex(k), roughness: .8, side: T.DoubleSide })); cl.position.set(x + .9, 5.7, -7.2); scene.add(cl); }
  for (const x of [-7, 7]) { const gl = E.sunGlow([x, 4.4, -7.6], 0xffd49a, 5); gl.material.opacity = .7 * lamp; scene.add(gl); }
  return { scene };
}

/* ---------- the Moon, with a face ---------- */
const MOODS = ['neutral', 'glare', 'smile', 'smug', 'sad', 'surprised'];
const moonTex = seed => canvasTex(1024, 512, (c, w, h) => { const R = rng(seed); c.fillStyle = '#cfcfd6'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(120,120,135,${.05 + R() * .12})`; c.beginPath(); c.arc(R() * w, R() * h, 30 + R() * 90, 0, 7); c.fill(); }
  for (let i = 0; i < 160; i++) { const x = R() * w, y = R() * h, r = 5 + R() * 28; c.fillStyle = 'rgba(95,95,108,.55)'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.fillStyle = 'rgba(232,232,240,.6)'; c.beginPath(); c.arc(x - r * .12, y - r * .12, r * .86, 0, 7); c.fill(); } });
/** draws a face centred at (cx, cy) of an equirectangular canvas (about 5.7 px per degree) */
function drawFace(c, cx, cy, mood, look, talk) {
  const ink = '#2a2430', ex = 150, ey = cy - 55, lw = 15; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = ink; c.fillStyle = ink; c.lineWidth = lw;
  const eye = (x, wide, lid) => { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(x, ey, wide ? 64 : 54, wide ? 70 : 58, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = ink; c.beginPath(); c.arc(x + look * 20, ey + 4, wide ? 18 : 26, 0, 7); c.fill();
    if (lid) { c.fillStyle = '#cfcfd6'; c.beginPath(); c.rect(x - 70, ey - 74, 140, 74 * lid + 8); c.fill(); c.beginPath(); c.moveTo(x - 58, ey + 74 * lid - 66); c.lineTo(x + 58, ey + 74 * lid - 66); c.stroke(); } };
  const brow = (x, s, y, ang) => { c.beginPath(); c.moveTo(x - 58 * s, y + ang); c.lineTo(x + 58 * s, y - ang); c.stroke(); };
  const blush = () => { c.fillStyle = 'rgba(255,120,130,.45)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(cx + s * 215, cy + 45, 42, 26, 0, 0, 7); c.fill(); } };
  const mouth = (kind) => { const y = cy + 120; c.fillStyle = '#6a2030'; c.beginPath();
    if (kind === 'smile') { c.moveTo(cx - 120, y - 24); c.quadraticCurveTo(cx, y + 140, cx + 120, y - 24); c.closePath(); c.fill(); c.stroke(); }
    else if (kind === 'smug') { c.moveTo(cx - 90, y + 14); c.quadraticCurveTo(cx + 20, y + 40, cx + 120, y - 28); c.stroke(); }
    else if (kind === 'sad') { c.moveTo(cx - 90, y + 40); c.quadraticCurveTo(cx, y - 30, cx + 90, y + 40); c.stroke(); }
    else if (kind === 'o') { c.ellipse(cx, y + 12, 44, 58, 0, 0, 7); c.fill(); c.stroke(); }
    else if (talk > .05) { c.ellipse(cx, y + 6, 70, 14 + 50 * talk, 0, 0, 7); c.fill(); c.stroke(); }
    else { c.moveTo(cx - 80, y + 6); c.lineTo(cx + 80, y + 6); c.stroke(); } };
  if (mood === 'smile') { for (const s of [-1, 1]) { c.beginPath(); c.arc(cx + s * ex, ey + 20, 50, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); } blush(); mouth('smile'); }
  else if (mood === 'glare') { eye(cx - ex, 0, .4); eye(cx + ex, 0, .4); brow(cx - ex, 1.1, ey - 72, -34); brow(cx + ex, 1.1, ey - 72, 34); mouth(); }
  else if (mood === 'smug') { eye(cx - ex, 0, .35); eye(cx + ex, 0, .35); brow(cx - ex, 1, ey - 78, 6); brow(cx + ex, 1, ey - 92, 22); blush(); mouth('smug'); }
  else if (mood === 'sad') { eye(cx - ex, 0, 0); eye(cx + ex, 0, 0); brow(cx - ex, 1, ey - 80, 28); brow(cx + ex, 1, ey - 80, -28); mouth('sad'); }
  else if (mood === 'surprised') { eye(cx - ex, 1, 0); eye(cx + ex, 1, 0); brow(cx - ex, .9, ey - 104, 0); brow(cx + ex, .9, ey - 104, 0); mouth('o'); }
  else { eye(cx - ex, 0, 0); eye(cx + ex, 0, 0); brow(cx - ex, 1, ey - 82, 8); brow(cx + ex, 1, ey - 82, -8); mouth(); }
}
/** a cartoon Moon of radius R with a face (it faces +z). `.userData.set({ mood, look, talk })`: mood neutral | glare | smile | smug | sad | surprised (word values need "ease": "step"), look -1..1 (the way the eyes point), talk 0..1 (mouth open, neutral/glare) */
export function moonFace(R = 3, { seed = 4, glow = .5 } = {}) {
  const g = new T.Group(), body = mesh(new T.SphereGeometry(R, 64, 48), new T.MeshStandardMaterial({ map: moonTex(seed), roughness: 1 }), 0, 0, 0, g); body.castShadow = false;
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024; const cx = cv.getContext('2d'), tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const shell = new T.Mesh(new T.SphereGeometry(R * 1.004, 64, 48), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); shell.renderOrder = 2; g.add(shell);
  const halo = E.sunGlow([0, 0, -R * .2], 0xcfe0ff, R * 3.2); halo.material.opacity = glow; g.add(halo);
  let key = null;
  g.userData.set = ({ mood = 'neutral', look = 0, talk = 0 } = {}) => { if (!MOODS.includes(mood)) mood = 'neutral'; look = clamp(look, -1, 1); talk = clamp(talk, 0, 1);
    const k = mood + '|' + look.toFixed(2) + '|' + talk.toFixed(2); if (k === key) return; key = k;
    cx.clearRect(0, 0, 2048, 1024); drawFace(cx, 512, 512, mood, look, talk); tex.needsUpdate = true; };
  g.userData.set(); g.userData.R = R; return g;
}

/* ---------- the lunar surface ---------- */
const soleTex = () => canvasTex(128, 256, (c, w, h) => { c.fillStyle = 'rgba(0,0,0,0)'; c.clearRect(0, 0, w, h); c.fillStyle = 'rgba(40,40,48,.85)';
  c.beginPath(); c.ellipse(64, 70, 38, 58, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(64, 182, 30, 62, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(190,190,200,.55)';
  for (let y = 24; y < 240; y += 16) c.fillRect(34, y, 60, 5); }, { srgb: true });
const regolith = seed => canvasTex(512, 512, (c, w, h) => { const R = rng(seed); c.fillStyle = '#8c8c92'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 4000; i++) { const v = 90 + R() * 90; c.fillStyle = `rgba(${v},${v},${v + 6},${.1 + R() * .25})`; c.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); }
  for (let i = 0; i < 26; i++) { const x = R() * w, y = R() * h, r = 8 + R() * 30; c.fillStyle = 'rgba(70,70,78,.3)'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.fillStyle = 'rgba(160,160,168,.35)'; c.beginPath(); c.arc(x - 2, y - 2, r * .85, 0, 7); c.fill(); } }, { repeat: [28, 28] });
/** the Moon's surface: grey dust, black sky with stars, Earth hanging low, hard sun, hills at the horizon. `prints` { n, from: [x, z], to: [x, z], scale } lays bootprints (two feet) along a line; `rocks` = how many; `earth` { R, pos } or false */
export function lunar(S, { ground = '#ffffff', sunI = 3, earth = {}, prints = null, rocks = 24, hills = true, seed = 6 } = {}) {
  const scene = new T.Scene(); scene.background = new T.Color('#000004'); scene.environment = S.env; scene.environmentIntensity = .08;
  E.lights(scene, { sun: [-9, 7, 9], sunCol: 0xfff6ea, sunI, sky: 0x39394a, ground: 0x18181c, hemiI: .35, shadow: 16 });
  starField(scene, 700, 5, 170);
  const gm = new T.Mesh(new T.PlaneGeometry(500, 500), new T.MeshStandardMaterial({ map: regolith(seed), color: ground, roughness: 1 })); gm.rotation.x = -Math.PI / 2; gm.receiveShadow = true; scene.add(gm);
  let ep = null; if (earth) { ep = planet(earth.R ?? 4, { stars: false, sun: [.6, .2, .7] }); ep.position.set(...(earth.pos || [-26, 15, -70])); scene.add(ep); }
  const R = rng(seed + 1), rk = std('#7e7e86', 1);
  for (let i = 0; i < rocks; i++) { const s = .12 + R() * .5, m = mesh(new T.IcosahedronGeometry(s, 0), rk, -9 + R() * 18, s * .35, -14 + R() * 18, scene); m.rotation.set(R() * 6, R() * 6, R() * 6); m.scale.y = .55; }
  if (hills) for (let i = 0; i < 9; i++) { const s = 18 + R() * 30, m = mesh(new T.SphereGeometry(s, 24, 12), std('#74747c', 1), -120 + i * 30 + R() * 14, -s * .78, -95 - R() * 30, scene); m.scale.y = .5; m.castShadow = false; }
  if (prints) { const n = prints.n ?? 10, [x0, z0] = prints.from || [0, 4], [x1, z1] = prints.to || [0, -2], sc = prints.scale ?? 2.4, tex = soleTex(), pr = rng((prints.seed ?? 3));
    const mat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false });
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1, yaw = Math.atan2(dx, dz);
    for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0, side = i % 2 ? 1 : -1, p = new T.Mesh(new T.PlaneGeometry(.17 * sc, .34 * sc), mat);
      p.rotation.order = 'YXZ'; p.rotation.x = -Math.PI / 2; p.rotation.y = yaw + Math.PI + (pr() - .5) * .12;   // lying flat, toe along the walk
      p.position.set(x0 + dx * t - dz / len * side * .16 * sc, .012, z0 + dz * t + dx / len * side * .16 * sc); scene.add(p); } }
  return { scene, earth: ep };
}

/* ---------- a flag ---------- */
/** a flag on a pole with a top bar (so it stays out on the Moon), base at the origin. `.userData.set({ fall 0..1, shake })`: fall tips it over towards +x, shake wobbles it */
export function flag(h = 2.4, { w = 1.6 } = {}) {
  const g = new T.Group(), pv = new T.Group(), metal = std('#c9c9d0', .4, .8); g.add(pv);
  rod([0, 0, 0], [0, h, 0], .035, metal, pv); rod([-.02, h - .04, 0], [w + .02, h - .04, 0], .03, metal, pv);
  const cl = new T.Mesh(new T.PlaneGeometry(w, w * .62), new T.MeshStandardMaterial({ map: flagTex('us'), roughness: .85, side: T.DoubleSide })); cl.position.set(w / 2, h - .04 - w * .31, 0); cl.castShadow = true; pv.add(cl);
  g.userData.set = ({ fall = 0, shake = 0 } = {}) => { pv.rotation.z = -clamp(fall) * (Math.PI / 2 - .05) + Math.sin(fall * 40) * .02 * shake * (1 - fall); pv.position.y = fall > .98 ? .04 : 0; };
  g.userData.set(); return g;
}

/* ---------- a lunar lander ---------- */
/** a gold-foil lander with four legs, a ladder and an ascent stage that can lift off. `.userData.set({ lift, flame })`: lift = metres the top half has risen, flame 0..1 the engine plume */
export function lander(s = 1) {
  const root = new T.Group(), g = new T.Group(); g.scale.setScalar(s); root.add(g);
  const gold = std('#c8962a', .35, .7), foil = std('#e0b04c', .4, .6), white = std('#e6e6ec', .5, .2), dk = std('#2a2a32', .6, .3);
  mesh(new T.CylinderGeometry(1.5, 1.5, 1.1, 8), gold, 0, 1.55, 0, g);
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { rod([sx * .95, 1.15, sz * .95], [sx * 2.1, .08, sz * 2.1], .06, white, g); rod([sx * 1.4, 1.5, sz * 1.4], [sx * 2.0, .5, sz * 2.0], .04, white, g); mesh(new T.CylinderGeometry(.34, .34, .06, 16), foil, sx * 2.1, .05, sz * 2.1, g); }
  rod([1.05, 1.0, 1.5], [1.05, .06, 2.1], .035, white, g); rod([1.5, 1.0, 1.5], [1.5, .06, 2.1], .035, white, g);   // the ladder: two rails and rungs
  for (let i = 0; i < 5; i++) { const k = (i + .5) / 5; box(.5, .035, .05, white, 1.275, 1.0 - .94 * k, 1.5 + .6 * k, g); }
  const asc = new T.Group(); asc.position.y = 2.1; g.add(asc);
  mesh(new T.CylinderGeometry(1.1, 1.25, 1.5, 8), white, 0, .75, 0, asc); mesh(new T.CylinderGeometry(.7, 1.1, .5, 8), foil, 0, 1.75, 0, asc);
  for (const sx of [-1, 1]) { const w = box(.5, .55, .05, dk, sx * .38, .95, 1.1, asc); w.rotation.z = sx * .35; w.rotation.y = sx * -.2; }
  mesh(new T.SphereGeometry(.42, 16, 10, 0, 6.3, 0, 1.2), white, -.2, 2.0, -.2, asc); rod([.5, 1.8, .2], [.9, 2.9, .2], .02, white, asc); mesh(new T.CylinderGeometry(.04, .04, .02, 8), dk, .9, 2.92, .2, asc);
  const fl = new T.Mesh(new T.ConeGeometry(.65, 3.2, 20, 1, true), new T.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, side: T.DoubleSide }));
  fl.rotation.x = Math.PI; fl.position.y = -1.7; asc.add(fl);
  root.userData.set = ({ lift = 0, flame = 0 } = {}) => { asc.position.y = 2.1 + Math.max(0, lift) / s; fl.material.opacity = clamp(flame) * .9; fl.scale.set(1, .6 + clamp(flame) * .6, 1); fl.visible = flame > .01; };
  root.userData.set(); return root;
}

/* ---------- a gavel ---------- */
/** a judge's gavel on its sound block, block at the origin (block top at y .15). `.userData.set({ lift, hit })`: lift 0..1 raises the hammer, hit 0..1 a flash on the block */
export function gavel(s = 1) {
  const g = new T.Group(), pv = new T.Group(); g.scale.setScalar(s); g.add(pv); pv.position.set(1.0, .35, 0);
  const wood = std('#6a3e1e', .45, .05), band = std('#c9a24a', .3, .8);
  mesh(new T.CylinderGeometry(.34, .4, .15, 24), wood, 0, .075, 0, g);
  const h = mesh(new T.CylinderGeometry(.045, .05, 1.0, 12), wood, -.5, 0, 0, pv); h.rotation.z = Math.PI / 2;
  const hd = mesh(new T.CylinderGeometry(.2, .2, .62, 24), wood, -1.0, 0, 0, pv); hd.rotation.x = Math.PI / 2;
  for (const z of [-.24, .24]) { const b = mesh(new T.CylinderGeometry(.205, .205, .05, 24), band, -1.0, 0, z, pv); b.rotation.x = Math.PI / 2; }
  const fl = E.sunGlow([0, .25, 0], 0xfff0c0, 2.4); fl.material.opacity = 0; g.add(fl);
  g.userData.set = ({ lift = 0, hit = 0 } = {}) => { pv.rotation.z = -clamp(lift) * 1.15; fl.material.opacity = clamp(hit); };
  g.userData.set(); return g;
}
