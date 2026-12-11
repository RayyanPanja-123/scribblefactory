import { THREE, canvasTex, rng, clamp } from './core.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
const T = THREE;

/* ---------- painted textures ---------- */
const texCache = {};
const memo = (k, f) => texCache[k] || (texCache[k] = f());
const speckle = (ctx, w, h, n, r, a, seed) => { const R = rng(seed); for (let i = 0; i < n; i++) { const v = R() > .5 ? 255 : 0; ctx.fillStyle = `rgba(${v},${v},${v},${R() * a})`; ctx.fillRect(R() * w, R() * h, 1 + R() * r, 1 + R() * r); } };

export function facadeTex(seed = 1, pal = {}) {
  return memo('fac' + seed + JSON.stringify(pal), () => canvasTex(512, 512, (c, w, h) => {
    const R = rng(seed), wall = pal.wall || ['#e9d3a8', '#d9a577', '#c9b4a0', '#e4c0a0', '#b9c7a8'][seed % 5];
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, wall); g.addColorStop(1, shade(wall, -26)); c.fillStyle = g; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 2600, 3, .12, seed);
    c.strokeStyle = 'rgba(0,0,0,.05)'; for (let y = 0; y < h; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    const cols = 3, rows = 3, ww = 84, wh = 120;
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
      const x = 40 + q * 160 + 0, y = 30 + r * 160 + 6;
      c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(x + 6, y + 8, ww, wh);
      c.fillStyle = '#f3ead6'; c.fillRect(x - 8, y - 8, ww + 16, wh + 16);
      const lit = R() < .25, gg = c.createLinearGradient(x, y, x + ww, y + wh);
      if (lit) { gg.addColorStop(0, '#ffe39a'); gg.addColorStop(1, '#ffb45c'); } else { gg.addColorStop(0, '#9fd0ee'); gg.addColorStop(.5, '#4f86b4'); gg.addColorStop(1, '#2f4f78'); }
      c.fillStyle = gg; c.fillRect(x, y, ww, wh);
      c.fillStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.moveTo(x + 8, y); c.lineTo(x + 34, y); c.lineTo(x + 6, y + 70); c.fill();
      c.fillStyle = '#f3ead6'; c.fillRect(x + ww / 2 - 3, y, 6, wh); c.fillRect(x, y + wh / 2 - 3, ww, 6);
      if (R() < .5) { c.fillStyle = ['#d9534f', '#e8b73a', '#7a5cc8', '#4a90d9'][R() * 4 | 0]; c.fillRect(x - 6, y + 4, 24, wh - 8); c.fillRect(x + ww - 18, y + 4, 24, wh - 8); }
      c.fillStyle = '#b08968'; c.fillRect(x - 12, y + wh + 6, ww + 24, 12);
      if (R() < .4) { c.fillStyle = '#5b8f4a'; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(x - 4 + i * 16 + R() * 6, y + wh + 2, 8 + R() * 4, 0, 7); c.fill(); } }
    }
  }));
}
export function shade(hex, d) { const c = new T.Color(hex); const h = {}; c.getHSL(h); c.setHSL(h.h, h.s, clamp(h.l + d / 255, 0, 1)); return '#' + c.getHexString(); }
export const asphaltTex = () => memo('asph', () => canvasTex(512, 512, (c, w, h) => { c.fillStyle = '#4a4d57'; c.fillRect(0, 0, w, h); speckle(c, w, h, 9000, 3, .35, 7); }, { repeat: [55, 2] }));
export const paveTex = () => memo('pave', () => canvasTex(512, 512, (c, w, h) => { c.fillStyle = '#c9c1b4'; c.fillRect(0, 0, w, h); speckle(c, w, h, 3000, 3, .2, 5); c.strokeStyle = '#9b9486'; c.lineWidth = 4; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 128, 0); c.lineTo(i * 128, h); c.moveTo(0, i * 128); c.lineTo(w, i * 128); c.stroke(); } }, { repeat: [50, 1] }));
export const grassTex = () => memo('grass', () => canvasTex(512, 512, (c, w, h) => { c.fillStyle = '#5f9a47'; c.fillRect(0, 0, w, h); const R = rng(3); for (let i = 0; i < 2500; i++) { c.strokeStyle = `hsl(${85 + R() * 30},${45 + R() * 20}%,${28 + R() * 22}%)`; c.lineWidth = 2; const x = R() * w, y = R() * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + R() * 6 - 3, y - 8 - R() * 8); c.stroke(); } }, { repeat: [12, 12] }));
export const brickTex = (col = '#b5654a') => memo('brick' + col, () => canvasTex(512, 256, (c, w, h) => { c.fillStyle = '#d8cdb8'; c.fillRect(0, 0, w, h); const R = rng(9); for (let y = 0; y < 8; y++) for (let x = -1; x < 8; x++) { c.fillStyle = shade(col, (R() - .5) * 40); c.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28); } speckle(c, w, h, 1500, 2, .15, 2); }, { repeat: [3, 3] }));
export const cloudTex = () => memo('cloud', () => canvasTex(512, 256, (c, w, h) => { const R = rng(11); for (let i = 0; i < 26; i++) { const x = 90 + R() * 330, y = 110 + R() * 60 - Math.abs(x - 256) * .22, r = 34 + R() * 42; const g = c.createRadialGradient(x, y - r * .2, r * .1, x, y, r); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.7, 'rgba(250,246,255,.95)'); g.addColorStop(1, 'rgba(235,225,250,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } const s = c.createLinearGradient(0, 120, 0, 230); s.addColorStop(0, 'rgba(180,170,220,0)'); s.addColorStop(1, 'rgba(170,160,215,.55)'); c.globalCompositeOperation = 'source-atop'; c.fillStyle = s; c.fillRect(0, 0, w, h); }));
export const glowTex = () => memo('glow', () => canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }));
export const textSprite = (txt, { w = 512, h = 256, size = 140, fill = '#fff', stroke = '#1c1b2b', rot = 0, scale = 1 } = {}) => {
  const tex = canvasTex(w, h, (c) => { c.font = `900 ${size}px Arial Black, Impact, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = size * .16; c.strokeStyle = stroke; c.translate(w / 2, h / 2); c.rotate(rot); c.strokeText(txt, 0, 0); c.fillStyle = fill; c.fillText(txt, 0, 0); });
  const m = new T.Mesh(new T.PlaneGeometry(w / 256 * scale, h / 256 * scale), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })); m.userData.billboard = true; return m;
};

/* ---------- lights / sky ---------- */
export function lights(scene, { sun = [8, 12, 6], sunCol = 0xfff1d0, sunI = 3.2, sky = 0x9ec8ff, ground = 0x7a5f4a, hemiI = 1.1, shadow = 30, target = [0, 0, 0] } = {}) {
  const d = new T.DirectionalLight(sunCol, sunI); d.position.set(...sun); d.castShadow = true; d.shadow.mapSize.set(2048, 2048);
  Object.assign(d.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow, near: 1, far: 90 }); d.shadow.bias = -.0004; d.shadow.normalBias = .04;
  d.target.position.set(...target); scene.add(d, d.target);
  const h = new T.HemisphereLight(sky, ground, hemiI); scene.add(h); return { sun: d, hemi: h };
}
export function sky(scene, { top = '#3d7fd6', mid = '#9fd0f5', bot = '#fbe7c6', r = 200 } = {}) {
  const m = new T.Mesh(new T.SphereGeometry(r, 32, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { t: { value: new T.Color(top) }, m: { value: new T.Color(mid) }, b: { value: new T.Color(bot) } },
    vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 t,m,b;varying vec3 p;void main(){float y=normalize(p).y;vec3 c=y>0.?mix(m,t,pow(y,.6)):mix(m,b,pow(-y,.5));gl_FragColor=vec4(c,1.);}' }));
  m.renderOrder = -10; scene.add(m); return m;
}
export function cloud(x, y, z, s = 20, op = 1) { const sp = new T.Sprite(new T.SpriteMaterial({ map: cloudTex(), transparent: true, opacity: op, depthWrite: false, fog: false })); sp.position.set(x, y, z); sp.scale.set(s, s / 2, 1); return sp; }
export function sunGlow(pos, col = 0xffe2a0, s = 40) { const sp = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: col, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); sp.position.set(...pos); sp.scale.set(s, s, 1); return sp; }

/* ---------- geometry kits ---------- */
export function uvBox(w, h, d, tw = 4, th = 3.2) {
  const g = new T.BoxGeometry(w, h, d), uv = g.attributes.uv, f = [d, d, w, w, w, w], hh = [h, h, d, d, h, h];
  for (let face = 0; face < 6; face++) for (let i = 0; i < 4; i++) { const k = face * 4 + i; uv.setXY(k, uv.getX(k) * f[face] / tw, uv.getY(k) * hh[face] / th); }
  return g;
}
export function building(w, h, d, seed = 1, { roof = 'flat', pal } = {}) {
  const grp = new T.Group(), tx = facadeTex(seed, pal);
  const wallM = new T.MeshStandardMaterial({ map: tx, roughness: .9, metalness: 0 });
  const baseM = new T.MeshStandardMaterial({ color: shade(pal?.wall || ['#e9d3a8', '#d9a577', '#c9b4a0', '#e4c0a0', '#b9c7a8'][seed % 5], -20), roughness: .95 });
  const b = new T.Mesh(uvBox(w, h, d), [wallM, wallM, baseM, baseM, wallM, wallM]); b.position.y = h / 2; b.castShadow = b.receiveShadow = true; grp.add(b);
  const cor = new T.Mesh(new T.BoxGeometry(w + .5, .35, d + .5), new T.MeshStandardMaterial({ color: '#efe6d2', roughness: .8 })); cor.position.y = h + .1; cor.castShadow = true; grp.add(cor);
  const awn = new T.Mesh(new T.BoxGeometry(w * .8, .15, 1.4), new T.MeshStandardMaterial({ color: ['#d9534f', '#2fb5b0', '#e8b73a'][seed % 3], roughness: .7 })); awn.position.set(0, 3.1, d / 2 + .7); awn.rotation.x = .25; awn.castShadow = true; grp.add(awn);
  const door = new T.Mesh(new T.BoxGeometry(1.3, 2.4, .1), new T.MeshStandardMaterial({ color: '#6b4a32', roughness: .7 })); door.position.set(-w * .25, 1.2, d / 2 + .02); grp.add(door);
  if (roof === 'pitch') { const r = new T.Mesh(new T.ConeGeometry(Math.hypot(w, d) * .62, Math.min(h * .28, 4.5), 4), new T.MeshStandardMaterial({ color: '#b5533c', roughness: .8 })); r.rotation.y = Math.PI / 4; r.position.y = h + .35 + Math.min(h * .28, 4.5) / 2; r.scale.set(w / Math.hypot(w, d) * 1.42, 1, d / Math.hypot(w, d) * 1.42); r.castShadow = true; grp.add(r); }
  return grp;
}
export function ground(w, d, tex, y = 0, color = 0xffffff) { const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshStandardMaterial({ map: tex, roughness: 1, color })); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; return m; }
export function car(col = '#d9534f', { glass = 0x9fd0ee } = {}) {
  const g = new T.Group(), body = new T.MeshStandardMaterial({ color: col, roughness: .35, metalness: .15, envMapIntensity: .5 });
  const lo = new T.Mesh(new RoundedBoxGeometry(4.2, .85, 1.8, 4, .25), body); lo.position.y = .7; lo.castShadow = lo.receiveShadow = true; g.add(lo);
  const cab = new T.Mesh(new RoundedBoxGeometry(2.2, .75, 1.6, 4, .3), new T.MeshPhysicalMaterial({ color: 0x35566e, roughness: .05, metalness: .1, transparent: true, opacity: .45, clearcoat: 1, depthWrite: false })); cab.position.set(-.2, 1.4, 0); g.add(cab);
  const roof = new T.Mesh(new RoundedBoxGeometry(2.1, .12, 1.55, 3, .05), body); roof.position.set(-.2, 1.8, 0); roof.castShadow = true; g.add(roof);
  const wm = new T.MeshStandardMaterial({ color: '#1a1a20', roughness: .8 });
  [[1.4, .8], [-1.4, .8], [1.4, -.8], [-1.4, -.8]].forEach(([x, z]) => { const w = new T.Mesh(new T.CylinderGeometry(.42, .42, .3, 16), wm); w.rotation.x = Math.PI / 2; w.position.set(x, .42, z); w.castShadow = true; g.add(w); });
  [.6, -.6].forEach(z => { const l = new T.Mesh(new T.SphereGeometry(.17, 10, 8), new T.MeshStandardMaterial({ color: '#fff7c8', emissive: '#ffe9a0', emissiveIntensity: 1.5 })); l.position.set(2.08, .8, z); l.scale.set(.5, 1, 1.2); g.add(l); const t = new T.Mesh(new T.SphereGeometry(.14, 10, 8), new T.MeshStandardMaterial({ color: '#ff4d4d', emissive: '#ff2020', emissiveIntensity: .8 })); t.position.set(-2.08, .85, z); t.scale.set(.5, 1, 1.4); g.add(t); });
  return g;
}
export function tree(seed = 1, h = 4) {
  const R = rng(seed), g = new T.Group();
  const tr = new T.Mesh(new T.CylinderGeometry(.16, .26, h * .55, 8), new T.MeshStandardMaterial({ color: '#6b4a32', roughness: 1 })); tr.position.y = h * .27; tr.castShadow = true; g.add(tr);
  for (let i = 0; i < 5; i++) { let geo = new T.IcosahedronGeometry(1.1 + R() * .5, 3); geo.deleteAttribute('normal'); geo.deleteAttribute('uv'); geo = mergeVertices(geo); const p = geo.attributes.position; for (let k = 0; k < p.count; k++) { const s = 1 + (Math.sin(p.getX(k) * 3 + i) * Math.cos(p.getZ(k) * 3)) * .12; p.setXYZ(k, p.getX(k) * s, p.getY(k) * s, p.getZ(k) * s); } geo.computeVertexNormals();
    const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: new T.Color().setHSL(.25 + R() * .06, .5, .3 + R() * .12), roughness: 1, flatShading: false })); m.position.set((R() - .5) * 1.6, h * .62 + R() * 1.2, (R() - .5) * 1.6); m.castShadow = true; g.add(m); }
  return g;
}
export function lamp(h = 4.5) { const g = new T.Group(), m = new T.MeshStandardMaterial({ color: '#2d3340', roughness: .5, metalness: .6 }); const p = new T.Mesh(new T.CylinderGeometry(.06, .09, h, 8), m); p.position.y = h / 2; p.castShadow = true; const a = new T.Mesh(new T.BoxGeometry(.9, .07, .07), m); a.position.set(.4, h, 0); const l = new T.Mesh(new T.SphereGeometry(.17, 10, 8), new T.MeshStandardMaterial({ color: '#fff3c0', emissive: '#ffe9a0', emissiveIntensity: 1.2 })); l.position.set(.8, h - .1, 0); g.add(p, a, l); return g; }
/* fixed-seed floating motes (frozen in time = static) */
export function motes(n, box, seed = 4, col = 0xfff2c8, size = .05) {
  const R = rng(seed), p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = (R() - .5) * box[0]; p[i * 3 + 1] = R() * box[1]; p[i * 3 + 2] = (R() - .5) * box[2]; }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3));
  return new T.Points(g, new T.PointsMaterial({ map: glowTex(), color: col, size, transparent: true, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
}
