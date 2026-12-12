// Parameterised kits: shots that repeat (or will) across films, so a film is a short list of kit calls.
// Every kit builds once and is driven by a pure function of time (`.userData.at(t, ...)` / `.set(...)`), like fx.js.
// First used by What if part 2 (radio waves). Do not change what an existing kit draws once a film that uses it is approved.
import { THREE, canvasTex, rng, clamp, lerp, sstep, ease } from './core.js';
import * as E from './env.js';
import * as F from './fx.js';
const T = THREE;
const add = (o = {}) => new T.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, blending: T.AdditiveBlending, ...o });
const std = (c, r = .5, m = .1, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
const mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent && parent.add(m); return m; };
const box = (w, h, d, mat, x, y, z, parent) => mesh(new T.BoxGeometry(w, h, d), mat, x, y, z, parent);

/** counter climbs: value at local time `lt`, from v0 to v1 between a and b (seconds into the shot) */
export const climb = (lt, a, b, v0, v1, e = ease.out) => lerp(v0, v1, e(clamp((lt - a) / (b - a))));
/** a number label on a billboard: `tag(S, scene, w, h, opts)` returns the label already registered to face the camera */
export const tag = (S, scene, w, h, o = {}) => { const l = F.label(w, h, o); l.renderOrder = 20; scene.add(l); S.billboards.push(l); return l; };

/* ---------- radio waves ---------- */
/** expanding ring pulses (a transmitter). `.userData.at(t, [x,y,z], on 0..1)`. `normal` = the way the rings face. */
export function waveRings({ col = 0x8fd0ff, n = 5, speed = .9, maxR = 5, w = .06, normal = [0, 0, 1] } = {}) {
  const g = new T.Group(), rs = Array.from({ length: n }, () => { const m = new T.Mesh(new T.RingGeometry(1 - w, 1, 72), add({ color: col, side: T.DoubleSide, opacity: 0 })); g.add(m); return m; });
  g.lookAt(...normal);
  g.userData.at = (t, pos = [0, 0, 0], on = 1) => { g.position.set(...pos); rs.forEach((m, i) => { const q = (t * speed + i / n) % 1; m.scale.setScalar(Math.max(.001, maxR * q)); m.material.opacity = (1 - q) * (1 - q) * on; }); };
  return g;
}

/** a wave drawn as a glowing ribbon along x. `.userData.set({lam wavelength, amp, ph phase, col, rb 0..1 rainbow along x, fade})` */
export function waveRibbon({ len = 14, seg = 320 } = {}) {
  const mk = (thick, op) => new T.Mesh(new T.PlaneGeometry(len, 1, seg, 1), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false,
    uniforms: { lam: { value: 1 }, amp: { value: .8 }, ph: { value: 0 }, th: { value: thick }, col: { value: new T.Color('#fff') }, rb: { value: 0 }, op: { value: op }, len: { value: len }, fade: { value: 1 } },
    vertexShader: 'uniform float lam,amp,ph,th,len;varying float vx;varying float vy;void main(){vx=position.x/len+.5;vy=position.y*2.;float y=amp*sin(6.2831853*position.x/lam+ph);gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x,y+position.y*th,position.z,1.);}',
    fragmentShader: `uniform vec3 col;uniform float rb,op,fade;varying float vx;varying float vy;
      vec3 hue(float h){return clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);}
      void main(){vec3 r=hue(.78-vx*.78);vec3 c=mix(col,r,rb);float a=(1.-vy*vy)*op*fade*smoothstep(0.,.08,vx)*smoothstep(1.,.92,vx);gl_FragColor=vec4(c*1.2,a);}` }));
  const g = new T.Group(), core = mk(.07, 1), halo = mk(.55, .28); g.add(halo, core); g.frustumCulled = false;
  g.userData.set = ({ lam = 1, amp = .8, ph = 0, col = '#ffffff', rb = 0, fade = 1 } = {}) => { for (const m of [core, halo]) { const u = m.material.uniforms; u.lam.value = lam; u.amp.value = amp; u.ph.value = ph; u.col.value.set(col); u.rb.value = rb; u.fade.value = fade; } };
  g.userData.set(); return g;
}

/** ground beams from the sky: n columns of moving light. `.userData.at(t, on 0..1)` */
export function beams(n, { col = 0xffa030, h = 60, r = .5, spread = [10, 10], seed = 5, y0 = 0, speed = 5 } = {}) {
  const R = rng(seed), g = new T.Group(), mats = [];
  for (let i = 0; i < n; i++) {
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false, fog: false,
      uniforms: { t: { value: 0 }, col: { value: new T.Color(col) }, on: { value: 0 }, ph: { value: R() * 9 } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform vec3 col;uniform float t,on,ph;varying vec2 vUv;void main(){float s=.55+.45*sin(vUv.y*46.-t*7.+ph);float a=on*s*(.12+.38*smoothstep(1.,.0,vUv.y))*smoothstep(1.,.97,vUv.y);gl_FragColor=vec4(col,a);}' });
    mats.push(m); const b = new T.Mesh(new T.CylinderGeometry(r * 1.6, r, h, 14, 1, true), m);
    b.position.set((R() - .5) * 2 * spread[0], y0 + h / 2, (R() - .5) * 2 * spread[1]); b.frustumCulled = false; g.add(b);
    const gl = F.glow(col, r * 9, [b.position.x, y0 + .2, b.position.z], .8); g.add(gl); mats[mats.length - 1].userData = { gl };
  }
  g.userData.at = (t, on = 1) => mats.forEach(m => { m.uniforms.t.value = t * speed / 5; m.uniforms.on.value = on; m.userData.gl.material.opacity = on * .8; });
  return g;
}

/** a 1 m x 1 m patch of ground with corner brackets. `.userData.set({heat 0..1, on})` shifts it from pale sun to white-hot red */
export function squareMetre(s = 1.6) {
  const g = new T.Group(), fill = new T.Mesh(new T.PlaneGeometry(s, s), add({ color: 0xffe9a8, opacity: .3 })); fill.rotation.x = -Math.PI / 2; fill.position.y = .02; g.add(fill);
  const bm = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), L = s * .28, t = .045;
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { box(L, t, t, bm, sx * (s / 2 - L / 2), .03, sz * s / 2, g); box(t, t, L, bm, sx * s / 2, .03, sz * (s / 2 - L / 2), g); }
  const gl = F.glow(0xffc060, s * 2.6, [0, .5, 0], .3); g.add(gl);
  g.userData.set = ({ heat = 0, on = 1 } = {}) => { g.visible = on > 0; fill.material.color.setRGB(1, lerp(.91, .22, heat), lerp(.66, .06, heat)); fill.material.opacity = (.3 + heat * .55) * on; gl.material.color.setRGB(1, lerp(.75, .25, heat), lerp(.38, .05, heat)); gl.material.opacity = (.3 + heat * .7) * on; gl.scale.setScalar(s * (2.4 + heat * 2)); };
  return g;
}

/** wifi symbol (three arcs + dot) that lights up level by level; billboard it. `.userData.set(level 0..3, glow)` */
export function wifi(col = 0x6ad4ff, s = 1) {
  const g = new T.Group(), arcs = [1, 2, 3].map(i => { const m = new T.Mesh(new T.RingGeometry(.22 * i + .02, .22 * i + .12, 32, 1, Math.PI / 4, Math.PI / 2), add({ color: col, side: T.DoubleSide, opacity: .15 })); m.position.y = -.35; g.add(m); return m; });
  const dot = new T.Mesh(new T.CircleGeometry(.1, 20), add({ color: col, opacity: .15 })); dot.position.y = -.35; g.add(dot); g.scale.setScalar(s);
  g.userData.set = (lv = 3, k = 1) => { arcs.forEach((m, i) => { m.material.opacity = (lv > i ? 1 : .12) * k; }); dot.material.opacity = (lv > 0 ? 1 : .12) * k; };
  return g;
}

/** music notes rising from a point. `.userData.at(t, [x,y,z], on)`. Billboard-free sprites. */
export function notes(n = 14, { col = '#ffe14a', rise = 3, spread = .9, seed = 3, size = .5 } = {}) {
  const R = rng(seed), g = new T.Group(), tex = ['♪', '♫'].map(ch => canvasTex(128, 128, (c, w, h) => { c.font = '900 110px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 12; c.strokeStyle = '#1c1b2b'; c.fillStyle = col; c.strokeText(ch, w / 2, h / 2); c.fillText(ch, w / 2, h / 2); }));
  const ns = Array.from({ length: n }, (_, i) => { const s = new T.Sprite(new T.SpriteMaterial({ map: tex[i % 2], transparent: true, depthWrite: false, toneMapped: false })); g.add(s); return { s, ph: R(), dx: (R() - .5) * spread, sp: .7 + R() * .6, sw: R() * 6 }; });
  g.userData.at = (t, o = [0, 0, 0], on = 1) => ns.forEach(a => { const q = (t * a.sp * .6 + a.ph) % 1; a.s.position.set(o[0] + a.dx * q * 2 + Math.sin(q * 7 + a.sw) * .25, o[1] + q * rise, o[2]); a.s.scale.setScalar(size * (.5 + .5 * Math.min(1, q * 4))); a.s.material.opacity = on * Math.min(1, q * 5) * (1 - q * q); });
  return g;
}

/* ---------- things that send, receive and depend on time ---------- */
/** a satellite: gold body, two solar wings, a little dish */
export function satellite(s = 1) {
  const g = new T.Group(), gold = std('#d8b24a', .35, .8), blue = std('#2a4a9a', .3, .6, { emissive: new T.Color('#10204a'), emissiveIntensity: .5 });
  box(.5, .5, .7, gold, 0, 0, 0, g); for (const x of [-1, 1]) { box(1.3, .03, .62, blue, x * 1.05, 0, 0, g); box(.35, .04, .05, std('#888', .5, .8), x * .42, 0, 0, g); }
  const d = mesh(new T.LatheGeometry(Array.from({ length: 9 }, (_, i) => new T.Vector2(i / 8 * .26, i * i / 64 * .12)), 20), std('#e8e8ee', .4, .3, { side: T.DoubleSide }), 0, .42, 0, g); d.rotation.x = Math.PI;
  g.scale.setScalar(s); return g;
}

/** a parabolic dish on a pole. `.userData.aim(pitch, yaw)`: pitch 0 = opening faces up, PI/2 = faces +z (the camera side) */
export function dish(r = 2) {
  const g = new T.Group(), pivot = new T.Group(); pivot.rotation.order = 'YXZ'; pivot.position.y = r * 1.3;
  box(.25 * r, r * 1.3, .25 * r, std('#9aa3ad', .5, .6), 0, r * .65, 0, g); g.add(pivot);
  mesh(new T.LatheGeometry(Array.from({ length: 17 }, (_, i) => new T.Vector2(i / 16 * r, i * i / 256 * r * .42)), 48), std('#eef1f5', .35, .35, { side: T.DoubleSide }), 0, 0, 0, pivot);
  mesh(new T.CylinderGeometry(.03 * r, .03 * r, r * .55, 6), std('#555', .5, .6), 0, r * .42 + r * .12, 0, pivot);
  mesh(new T.SphereGeometry(.07 * r, 12, 8), std('#ffb040', .3, .2, { emissive: new T.Color('#ff8a20'), emissiveIntensity: 1 }), 0, r * .42 + r * .4, 0, pivot);
  g.userData.aim = (pitch, yaw = 0) => { pivot.rotation.set(pitch, yaw, 0); };
  return g;
}

/** a cell tower: tapered mast, three sector panels, a blinking light. `.userData.blink(t)` */
export function mast(h = 10) {
  const g = new T.Group(), m = std('#9aa3ad', .5, .6);
  mesh(new T.CylinderGeometry(.05 * h / 10 + .02, .16 * h / 10, h, 8), m, 0, h / 2, 0, g);
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3, p = box(.5, 1.4, .14, std('#e6e8ec', .5, .2), Math.sin(a) * .38, h * .93, Math.cos(a) * .38, g); p.rotation.y = a; }
  const led = mesh(new T.SphereGeometry(.12, 10, 8), new T.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }), 0, h + .15, 0, g);
  g.userData.blink = t => { led.material.color.setRGB(1, .1, .1).multiplyScalar(Math.sin(t * 5) > 0 ? 1 : .15); };
  return g;
}

/** a transmission pylon with cross arms; `.userData.tips` lists the wire attachment points [x, y] */
export function pylon(h = 9) {
  const g = new T.Group(), m = std('#55606e', .5, .7);
  for (const [x, z] of [[-.7, -.7], [.7, -.7], [-.7, .7], [.7, .7]]) { const l = mesh(new T.CylinderGeometry(.04, .09, h, 6), m, x * .55, h / 2, z * .55, g); l.rotation.set(z * .06, 0, -x * .06); }
  for (const [y, w] of [[h * .55, 3.4], [h * .75, 2.8], [h * .92, 2.0]]) box(w, .12, .12, m, 0, y, 0, g);
  g.userData.tips = [[-1.7, h * .55], [1.7, h * .55], [-1.4, h * .75], [1.4, h * .75], [-1, h * .92], [1, h * .92]]; return g;
}

/** a bank: steps, six columns, a pediment and a BANK sign */
export function bank() {
  const g = new T.Group(), stone = std('#e2d9c4', .8, .05), dark = std('#bdb39b', .8, .05);
  box(5.2, .25, 3.4, dark, 0, .125, 0, g); box(4.8, .2, 3.0, dark, 0, .35, 0, g); box(4.4, 2.3, 2.5, stone, 0, 1.6, -.1, g);
  for (let i = 0; i < 6; i++) mesh(new T.CylinderGeometry(.17, .19, 2.3, 14), stone, -2.0 + i * .8, 1.6, 1.2, g);
  box(4.8, .3, 3.0, dark, 0, 2.9, .1, g);
  const sh = new T.Shape(); sh.moveTo(-2.5, 0); sh.lineTo(2.5, 0); sh.lineTo(0, 1.0); sh.closePath();
  const ped = mesh(new T.ExtrudeGeometry(sh, { depth: 3.0, bevelEnabled: false }), stone, 0, 3.05, -1.4, g);
  const sign = F.label(2.2, .5, { size: 120, fill: '#3a3320', stroke: '#e2d9c4' }); sign.position.set(0, 2.88, 1.62); g.add(sign); sign.userData.set('BANK');
  return g;
}

/** a simple airliner pointing along +x */
export function airliner(s = 1) {
  const g = new T.Group(), w = std('#f2f4f8', .4, .2), r = std('#d9434a', .5, .2);
  const f = mesh(new T.CapsuleGeometry(.28, 2.6, 6, 14), w, 0, 0, 0, g); f.rotation.z = Math.PI / 2;
  const wing = box(.9, .06, 3.6, w, -.1, -.05, 0, g); wing.geometry = new T.BoxGeometry(.9, .06, 3.6);
  box(.5, .05, 1.3, w, -1.45, .1, 0, g); box(.5, .6, .05, r, -1.45, .4, 0, g);
  for (const z of [-.9, .9]) mesh(new T.CylinderGeometry(.13, .13, .55, 10), std('#9aa3ad', .4, .6), .15, -.25, z, g).rotation.z = Math.PI / 2;
  g.scale.setScalar(s); return g;
}

/** a stock/payment board: rows of flickering numbers that stop. `.userData.set(t, frozen 0..1)` (no bar chart) */
export function tickerBoard(w = 5, h = 3, seed = 4) {
  const c = document.createElement('canvas'); c.width = 768; c.height = Math.round(768 * h / w); const x = c.getContext('2d');
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; const R = rng(seed), names = ['USD', 'EUR', 'GBP', 'JPY', 'BTC', 'GOLD', 'OIL', 'CHF'], base = names.map(() => 50 + R() * 900), ph = names.map(() => R() * 9);
  const g = new T.Group(); g.add(new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, toneMapped: false })));
  g.userData.set = (t, frozen = 0) => {
    x.fillStyle = frozen > .5 ? '#1a0d10' : '#070d18'; x.fillRect(0, 0, c.width, c.height); x.font = '700 54px "Courier New", monospace'; x.textBaseline = 'middle';
    const rh = c.height / names.length;
    names.forEach((n, i) => { const tt = frozen > .5 ? 0 : t, v = base[i] + Math.sin(tt * 3 + ph[i]) * 20 + Math.sin(tt * 11 + ph[i]) * 4, up = Math.cos(tt * 3 + ph[i]) > 0;
      x.fillStyle = frozen > .5 ? '#7a6468' : up ? '#46e07a' : '#ff5a5a'; x.textAlign = 'left'; x.fillText(n, 28, rh * i + rh / 2); x.textAlign = 'right'; x.fillText(v.toFixed(2) + (up ? ' ▲' : ' ▼'), c.width - 28, rh * i + rh / 2); });
    if (frozen > .5) { x.fillStyle = 'rgba(180,20,30,.88)'; x.fillRect(0, c.height * .38, c.width, c.height * .24); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '900 56px "Arial Black", Arial'; x.fillText('NO TIME SIGNAL', c.width / 2, c.height * .5); }
    tex.needsUpdate = true;
  };
  g.userData.set(0); return g;
}

/* ---------- microwave oven ---------- */
/** a microwave oven you can look into. `.userData.set({glow 0..1, spin angle, text})`, `.userData.plate` = a Group on the turntable for food */
export function microwave(s = 1) {
  const W = 2.2, H = 1.4, D = 1.5, g = new T.Group(), sh = std('#c4c8ce', .65, .15), dk = std('#2a2d33', .5, .4);
  box(W, H, .06, sh, 0, 0, -D / 2, g); box(W, .06, D, sh, 0, H / 2, 0, g); box(W, .06, D, sh, 0, -H / 2, 0, g); box(.06, H, D, sh, -W / 2, 0, 0, g); box(.06, H, D, sh, W / 2, 0, 0, g);
  const fz = D / 2; box(W / 2 - .55, H, .08, dk, (.55 + W / 2) / 2, 0, fz, g); box(.55 + W / 2, H / 2 - .55, .08, sh, (.55 - W / 2) / 2, (.55 + H / 2) / 2, fz, g); box(.55 + W / 2, H / 2 - .55, .08, sh, (.55 - W / 2) / 2, -(.55 + H / 2) / 2, fz, g); box(W / 2 - 1.0, 1.1, .08, sh, (-1.0 - W / 2) / 2, 0, fz, g);
  const back = new T.Mesh(new T.PlaneGeometry(W - .1, H - .1), new T.MeshBasicMaterial({ color: 0x3a1a08, toneMapped: false })); back.position.set(0, 0, -D / 2 + .04); g.add(back);
  const plate = new T.Group(); plate.position.set(-.22, -H / 2 + .12, .05); g.add(plate); mesh(new T.CylinderGeometry(.62, .62, .03, 40), std('#cfe6f0', .1, .1, { transparent: true, opacity: .55 }), 0, 0, 0, plate);
  const lamp = new T.PointLight(0xffa040, 0, 2.4); lamp.position.set(-.2, .3, .2); g.add(lamp);
  const dots = canvasTex(256, 256, (c, w, h) => { c.fillStyle = 'rgba(10,10,14,.18)'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(150,160,170,.3)'; for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) { c.beginPath(); c.arc(i * 11 + 5, j * 11 + 5, 2.6, 0, 7); c.fill(); } });
  const glass = new T.Mesh(new T.PlaneGeometry(1.55, 1.1), new T.MeshBasicMaterial({ map: dots, transparent: true, depthWrite: false, toneMapped: false })); glass.position.set((-1.0 + .55) / 2, 0, fz + .05); g.add(glass);
  const disp = F.label(.5, .2, { size: 90, fill: '#46e07a', bg: '#0a1a10', stroke: '#0a1a10' }); disp.position.set(.8, .4, fz + .05); g.add(disp); disp.userData.set('0:00');
  for (let i = 0; i < 3; i++) mesh(new T.CylinderGeometry(.09, .09, .06, 16), std('#d7dbe0', .3, .8), .8, .02 - i * .22, fz + .06, g).rotation.x = Math.PI / 2;
  const hot = new T.Mesh(new T.PlaneGeometry(1.5, 1.04), add({ color: 0xff8a20, opacity: 0 })); hot.position.set((-1.0 + .55) / 2, 0, fz + .02); g.add(hot);
  g.userData.plate = plate;
  g.userData.set = ({ glow = 0, spin = 0, text = '0:00' } = {}) => { lamp.intensity = glow * 2.2; back.material.color.setRGB(.23 + glow * .77, .1 + glow * .38, .03 + glow * .08); hot.material.opacity = glow * .22; plate.rotation.y = spin; disp.userData.set(text); };
  g.scale.setScalar(s); return g;
}
/** a plate with a pizza on it (food for the microwave) */
export function pizza(r = .5) {
  const g = new T.Group(), tex = canvasTex(256, 256, (c, w, h) => { const R = rng(9); c.fillStyle = '#e8b45a'; c.beginPath(); c.arc(128, 128, 128, 0, 7); c.fill(); c.fillStyle = '#f4d27a'; c.beginPath(); c.arc(128, 128, 112, 0, 7); c.fill();
    for (let i = 0; i < 9; i++) { const a = R() * 6.28, d = 20 + R() * 80; c.fillStyle = '#c93a2a'; c.beginPath(); c.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 13, 0, 7); c.fill(); } });
  const p = new T.Mesh(new T.CircleGeometry(r, 36), new T.MeshStandardMaterial({ map: tex, roughness: .7 })); p.rotation.x = -Math.PI / 2; p.position.y = .04; g.add(p);
  mesh(new T.CylinderGeometry(r * 1.15, r * 1.05, .03, 36), std('#f4f4f4', .4, .1), 0, .015, 0, g); return g;
}

/** a glass of water that heats: bubbles, steam, tint. `.userData.at(t, heat 0..1)` */
export function waterGlass(h = 1.1, r = .45) {
  const g = new T.Group(), R = rng(11);
  const wat = mesh(new T.CylinderGeometry(r * .94, r * .88, h * .78, 36), new T.MeshPhysicalMaterial({ color: '#5aaaf0', roughness: .05, transparent: true, opacity: .75, emissive: new T.Color('#ff4a10'), emissiveIntensity: 0 }), 0, h * .39, 0, g);
  mesh(new T.CylinderGeometry(r, r * .92, h, 36, 1, true), new T.MeshPhysicalMaterial({ color: '#dff2ff', roughness: .03, transparent: true, opacity: .22, side: T.DoubleSide, clearcoat: 1 }), 0, h / 2, 0, g);
  const bub = Array.from({ length: 60 }, () => ({ a: R() * 6.28, d: R() * r * .8, ph: R(), sp: .5 + R() * 1.4 })), inst = new T.InstancedMesh(new T.SphereGeometry(.028, 8, 6), new T.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: .8 }), bub.length), m4 = new T.Matrix4(); g.add(inst);
  const steam = Array.from({ length: 9 }, (_, i) => { const c = E.cloud(0, 0, 0, .8, 0); g.add(c); return { c, ph: i / 9, dx: (R() - .5) * .5 }; });
  g.userData.at = (t, heat = 0) => { wat.material.color.setRGB(lerp(.35, .95, heat), lerp(.67, .4, heat * heat), lerp(.94, .3, heat)); wat.material.emissiveIntensity = heat * .6;
    bub.forEach((b, i) => { const q = (t * b.sp * (.3 + heat * 1.2) + b.ph) % 1; m4.compose(new T.Vector3(Math.cos(b.a) * b.d, .06 + q * h * .72, Math.sin(b.a) * b.d), new T.Quaternion(), new T.Vector3().setScalar(heat > .05 ? 1 : .001)); inst.setMatrixAt(i, m4); }); inst.instanceMatrix.needsUpdate = true;
    steam.forEach(s => { const q = (t * .45 + s.ph) % 1; s.c.position.set(s.dx * q, h * .8 + q * 1.2, 0); s.c.scale.set(.35 + q * .8, (.35 + q * .8) / 2, 1); s.c.material.opacity = heat * .5 * Math.sin(q * Math.PI); }); };
  return g;
}

/* ---------- planet fates ---------- */
/** a boiling sea seen from just above the water, under a red sky. Returns {scene, update(t, heat 0..1)}. */
export function boilingSea(S, { size = 320 } = {}) {
  const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .12; scene.fog = new T.Fog('#7a2a10', 260, 900);
  E.sky(scene, { top: '#240804', mid: '#b03a10', bot: '#ffb050' }); scene.add(E.sunGlow([0, 8, -150], 0xff8030, 120));
  E.lights(scene, { sun: [-20, 24, 20], sunCol: 0xff9050, sunI: 1.6, sky: 0xff8a50, ground: 0x30100a, hemiI: .8, shadow: 30 });
  const geo = new T.PlaneGeometry(size, size, 90, 90); geo.rotateX(-Math.PI / 2); geo.setAttribute('color', new T.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
  const sea = new T.Mesh(geo, new T.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: .2, metalness: .4, emissive: new T.Color('#ff3a08'), emissiveIntensity: 0 })); scene.add(sea);
  const base = geo.attributes.position.array.slice(), R = rng(3), bub = Array.from({ length: 300 }, () => ({ x: (R() - .5) * 90, z: -R() * 70 + 22, ph: R(), sp: .7 + R() * 1.2 }));
  const inst = new T.InstancedMesh(new T.SphereGeometry(.34, 10, 8), new T.MeshBasicMaterial({ color: 0xfff6f0, transparent: true, opacity: .75 }), bub.length); scene.add(inst); const m4 = new T.Matrix4();
  const steam = []; for (let i = 0; i < 14; i++) { const c = E.cloud((R() - .5) * 120, 6 + R() * 6, -R() * 90 - 20, 18 + R() * 16, .2); c.material.color.set(0xffd8c0); scene.add(c); steam.push([c, R()]); }
  const update = (t, heat) => {
    const a = geo.attributes.position, ca = geo.attributes.color;
    for (let i = 0; i < a.count; i++) { const x = base[i * 3], z = base[i * 3 + 2]; a.setY(i, Math.sin(x * .25 + t * 3) * .5 + Math.sin(z * .3 - t * 2.4) * .4 + Math.sin((x + z) * .6 + t * 5) * .15); }
    for (let i = 0; i < a.count; i++) { const hh = clamp((a.getY(i) + .9) / 1.8), x = a.getX(i), z = a.getZ(i), hot = clamp(heat * 1.2 - Math.abs(Math.sin(x * .09 + z * .07 + t * .4)) * .5); ca.setXYZ(i, lerp(.02, .3, hh ** 3) + hot * .55, lerp(.14, .38, hh ** 3) + hot * .08, lerp(.2, .4, hh ** 3) - hot * .1); }
    ca.needsUpdate = true; a.needsUpdate = true; geo.computeVertexNormals(); sea.material.emissiveIntensity = heat * .35;
    bub.forEach((b, i) => { const q = (t * b.sp * .8 + b.ph) % 1, k = 1.2 - q * .6; m4.compose(new T.Vector3(b.x, .2 + q * 1.2, b.z), new T.Quaternion(), new T.Vector3(k, k, k)); inst.setMatrixAt(i, m4); }); inst.instanceMatrix.needsUpdate = true;
    steam.forEach(([c, p]) => { c.position.y = 4 + ((t * 2 + p * 9) % 9) + p * 4; c.material.opacity = .22 * (1 - ((t * 2 + p * 9) % 9) / 9); });
  };
  return { scene, update };
}

/* ---------- scenery props (extracted from What if part 2) ---------- */
/** a small house with a lit window and a door; `.userData.win` is the window */
export function house(col = '#c9704a', w = 3, h = 2.2, d = 2.6) {
  const g = new T.Group(), m = new T.MeshStandardMaterial({ color: col, roughness: .8 });
  const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.y = h / 2; b.castShadow = b.receiveShadow = true; g.add(b);
  const r = new T.Mesh(new T.ConeGeometry(w * .78, 1.1, 4), new T.MeshStandardMaterial({ color: '#4a3a3a', roughness: .8 })); r.rotation.y = Math.PI / 4; r.scale.z = d / w; r.position.y = h + .55; r.castShadow = true; g.add(r);
  const win = new T.Mesh(new T.PlaneGeometry(.9, .8), new T.MeshBasicMaterial({ color: 0xffd98a, toneMapped: false })); win.position.set(-.55, h * .55, d / 2 + .01); g.add(win);
  const dr = new T.Mesh(new T.PlaneGeometry(.7, 1.3), new T.MeshStandardMaterial({ color: '#3a2a22' })); dr.position.set(.7, .65, d / 2 + .01); g.add(dr); g.userData.win = win; return g;
}

/** a ruler of the electromagnetic spectrum (light ... radio) with a marker. `.userData.set(k 0..1)` slides the marker along it */
export function spectrumBar() {
  const g = new T.Group(), bar = canvasTex(1536, 150, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#1a1a2a'); gr.addColorStop(.36, '#2a2a4a'); [['#7a2aff', .4], ['#2a6aff', .43], ['#2aff6a', .46], ['#ffe02a', .49], ['#ff2a2a', .52]].forEach(([cl, p]) => gr.addColorStop(p, cl)); gr.addColorStop(.56, '#3a2a3a'); gr.addColorStop(1, '#2a3a5a'); c.fillStyle = gr; c.beginPath(); c.roundRect(0, 20, w, 80, 24); c.fill();
    c.fillStyle = '#fff'; c.font = '700 60px Arial'; c.textAlign = 'center'; [['LIGHT', .44], ['RADIO', .88]].forEach(([s, p]) => c.fillText(s, p * w, 138)); });
  const rb = new T.Mesh(new T.PlaneGeometry(4.3, .42), new T.MeshBasicMaterial({ map: bar, transparent: true, toneMapped: false })); rb.position.set(0, -.15, 0); g.add(rb);
  const mk = new T.Mesh(new T.ConeGeometry(.2, .4, 3), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); mk.rotation.z = Math.PI; g.add(mk);
  g.userData.set = (k = 0) => { mk.position.set(lerp(.1, 1.9, k), .22, .1); }; g.userData.set(0); return g;
}

/** a field of wave ribbons across the sky that swing to point at one spot. `.userData.set(k 0..1, t)`: k = how much they have turned to `target` */
export function skyBands({ n = 12, seed = 8, target = [.5, .95, .1], len = 22 } = {}) {
  const R = rng(seed), cols = ['#6ad4ff', '#ff7ad0', '#9cff8a', '#ffe14a', '#a07aff'], hand = new T.Vector3(...target), g = new T.Group();
  const bands = Array.from({ length: n }, (_, i) => { const w = waveRibbon({ len }); const p = new T.Vector3((R() - .5) * 20, 5 + R() * 9, -6 - R() * 14); w.position.copy(p); g.add(w); const base = new T.Quaternion().setFromEuler(new T.Euler((R() - .5) * .3, (R() - .5) * 1.6, (R() - .5) * .5));
    const d = new T.Object3D(); d.position.copy(p); d.lookAt(hand); d.rotateY(-Math.PI / 2); return { w, p, base, aim: d.quaternion.clone(), col: cols[i % 5], lam: .8 + R() * 1.6, ph: R() * 9 }; });
  g.userData.set = (k = 0, t = 0) => bands.forEach(b => { b.w.quaternion.slerpQuaternions(b.base, b.aim, k); b.w.userData.set({ lam: lerp(b.lam, .9, k), amp: lerp(.9, .35, k), ph: t * 3 + b.ph, col: b.col, fade: .8 }); });
  g.userData.set(0, 0); return g;
}

/** a long runway with centre dashes and a line of approach lights. `.userData.set(t, lights)` blinks the first `lights` of them (0 = all dark) */
export function runway() {
  const g = new T.Group(), rw = new T.Mesh(new T.PlaneGeometry(10, 120), new T.MeshStandardMaterial({ color: '#2a2c34', roughness: .9 })); rw.rotation.x = -Math.PI / 2; rw.position.set(0, .02, -40); g.add(rw);
  for (let i = 0; i < 20; i++) { const d = new T.Mesh(new T.PlaneGeometry(.35, 2.6), new T.MeshBasicMaterial({ color: 0xf0f0f0 })); d.rotation.x = -Math.PI / 2; d.position.set(0, .03, 8 - i * 6); g.add(d); }
  const dots = Array.from({ length: 8 }, (_, i) => { const m = new T.Mesh(new T.SphereGeometry(.12, 8, 6), new T.MeshBasicMaterial({ color: 0x46e07a, toneMapped: false })); m.position.set(0, 2.4 + i * .5, -9 - i * 8.5); g.add(m); return m; });
  g.userData.set = (t = 0, lights = 3) => dots.forEach((d, i) => { d.visible = Math.sin(t * 9 + i * 1.7) > 0 && i < lights; }); return g;
}

/** five mobile signal bars. `.userData.set(level 0..5)` lights the first `level` */
export function signalBars() {
  const g = new T.Group(), bars = [1, 2, 3, 4, 5].map(i => { const m = new T.Mesh(new T.BoxGeometry(.3, .3 + i * .24, .12), new T.MeshBasicMaterial({ color: 0x46e07a, toneMapped: false })); m.position.set(-1.35 + i * .45, 3.3 + (.3 + i * .24) / 2, -.6); g.add(m); return m; });
  g.userData.set = (level = 5) => bars.forEach((b, i) => { b.material.color.setRGB(.27, .88, .48).multiplyScalar(i + 1 <= level ? .55 : .05); }); g.userData.set(0); return g;
}
