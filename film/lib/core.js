import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
export { THREE };

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const ease = {
  lin: t => t,
  io: t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: t => 1 - Math.pow(1 - t, 3),
  in: t => t * t * t,
};
export const rng = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function canvasTex(w, h, draw, { repeat, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

/* ---------- stage: renderer + post ---------- */
export function createStage(W, H) {
  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, rt);
  const pass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.3, 0.5, 1.05);
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, sat: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, vig: { value: 0.35 }, grain: { value: 0.035 }, seed: { value: 0 }, fade: { value: 1 }, flash: { value: 0 }, ca: { value: 0.0015 }, gTex: { value: null }, gA: { value: 0 }, gZ: { value: 1 } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D tDiffuse,gTex;uniform float sat,vig,grain,seed,fade,flash,ca,gA,gZ;uniform vec3 tint;varying vec2 vUv;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+seed)*43758.5453);}
    void main(){vec2 d=vUv-.5;vec3 c=vec3(texture2D(tDiffuse,vUv+d*ca).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-d*ca).b);
    float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,sat)*tint;c=(c-.5)*1.07+.5;
    c*=1.-vig*smoothstep(.25,.85,length(d*vec2(1.,.8))*1.6);
    c+=(h(vUv*vec2(1920.,1080.))-.5)*grain;if(gA>0.)c=mix(c,texture2D(gTex,(vUv-.5)/gZ+.5).rgb,gA);c+=flash;gl_FragColor=vec4(c*fade,1.);}`,
  });
  // motion blur (24 taps): smears along the screen-space velocity field v(ndc) = v0 + mx*ndc.x + my*ndc.y (set per frame by blurField); off (and skipped) when amt = 0
  const mblur = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, v0: { value: new THREE.Vector2() }, mx: { value: new THREE.Vector2() }, my: { value: new THREE.Vector2() }, amt: { value: 0 } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D tDiffuse;uniform vec2 v0,mx,my;uniform float amt;varying vec2 vUv;
    void main(){vec2 d=(vUv-.5)*2.;vec2 v=(v0+mx*d.x+my*d.y)*.5*amt;vec4 c=vec4(0.);
    for(int i=0;i<24;i++){float k=(float(i)+.5)/24.-.5;c+=texture2D(tDiffuse,vUv+v*k);}gl_FragColor=c/24.;}`,
  });
  mblur.enabled = false;
  composer.addPass(pass); composer.addPass(mblur); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(grade);
  return { renderer, composer, pass, bloom, grade, mblur, env, W, H };
}

/** named grading presets a film opts into with `"look": "<name>"` in shots.json (a shot's own `post` still wins). toy = the vibrant toy-world reference (docs/plans/toy-world-look.md) */
export const LOOKS = { toy: { blur: 1, bloom: .2, sat: 1.35, tint: [1, 1, 1.03], vig: 0, grain: 0, ca: 0 } };

/** sets the motion-blur field from how the camera moved between `prev` and `cam` (both PerspectiveCamera, matrices current): three probe points D ahead of the camera, so pans, dollies and zooms all smear right. `amt` multiplies the shutter (1 = the move over one 1/60 s, a 180-degree shutter at 30 fps); `add` = an extra smear [x, y] in screen units (a whip streak; -1..1 spans the frame); amt 0 and no add turns the pass off. */
export function blurField(S, cam, prev, amt, D = 10, add = [0, 0]) {
  const on = amt > 0 || add[0] || add[1]; S.mblur.enabled = !!on; if (!on) return;
  const f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(); cam.getWorldDirection(f); r.setFromMatrixColumn(cam.matrixWorld, 0); u.setFromMatrixColumn(cam.matrixWorld, 1);
  const P0 = f.multiplyScalar(D).add(cam.position), PR = P0.clone().addScaledVector(r, D * .5), PU = P0.clone().addScaledVector(u, D * .5);
  const ndc = (P, c) => P.clone().project(c), vel = P => { const a = ndc(P, cam), b = ndc(P, prev); return [a, new THREE.Vector2(b.x - a.x, b.y - a.y)]; };
  const [a0, v0] = vel(P0), [aR, vR] = vel(PR), [aU, vU] = vel(PU), un = S.mblur.uniforms;
  un.mx.value.copy(vR).sub(v0).divideScalar(aR.x - a0.x || 1).multiplyScalar(amt); un.my.value.copy(vU).sub(v0).divideScalar(aU.y - a0.y || 1).multiplyScalar(amt); un.v0.value.copy(v0).multiplyScalar(amt).add({ x: add[0], y: add[1] }); un.amt.value = 1;
}

/* ---------- camera rig: Catmull-Rom through keys, eased, handheld drift ---------- */
export function rig({ pos, look, fov = [40, 40], ease: e = 'io', drift = 0.015, roll = 0 }) {
  const P = new THREE.CatmullRomCurve3(pos.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const L = new THREE.CatmullRomCurve3(look.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  if (pos.length === 1) { P.points.push(P.points[0].clone().add(new THREE.Vector3(1e-4, 0, 0))); }
  if (look.length === 1) { L.points.push(L.points[0].clone().add(new THREE.Vector3(1e-4, 0, 0))); }
  return (u, cam, t) => {
    const k = ease[e](clamp(u));
    cam.position.copy(P.getPoint(k)); const l = L.getPoint(k);
    cam.position.x += Math.sin(t * 1.7) * drift; cam.position.y += Math.sin(t * 2.3 + 1) * drift * .7;
    cam.lookAt(l); cam.rotateZ(roll + Math.sin(t * 1.3) * drift * .12);
    cam.fov = lerp(fov[0], fov[1], k); cam.updateProjectionMatrix();
  };
}

/* ---------- 2D paper-doll characters in 3D ---------- */
const INK = '#1c1b2b';
const SKIN = '#fbf9f2';
function drawChar(ctx, o, p) {
  ctx.clearRect(0, 0, 540, 720); ctx.save(); ctx.translate(90, 0);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = INK;
  const ph = p.walk || 0, sw = p.walk != null ? Math.sin(ph) : 0;
  const lean = (p.lean || 0), sq = p.squash || 1;
  ctx.save(); ctx.translate(180, 700); ctx.scale(1 / sq, sq); ctx.rotate(lean * .15); ctx.translate(-180, -700);
  const hipY = 440, hipX = [166, 194];
  // legs
  for (let i = 0; i < 2; i++) {
    const a = (p.legs != null ? (i ? -p.legs : p.legs) : (i ? -sw : sw) * .55) * (p.sit ? 0 : 1);
    const fx = hipX[i] + Math.sin(a) * 250, fy = hipY + Math.cos(a) * 250 - (p.sit ? 100 : 0);
    ctx.strokeStyle = INK; ctx.lineWidth = 26; ctx.beginPath(); ctx.moveTo(hipX[i], hipY); ctx.lineTo(p.sit ? hipX[i] + (i ? 80 : 110) : fx, p.sit ? hipY + 60 : fy); ctx.stroke();
    ctx.strokeStyle = o.shorts ? SKIN : o.pants; ctx.lineWidth = 16; ctx.stroke();
    if (o.shorts) { const k = .42, ex = hipX[i] + (p.sit ? (i ? 80 : 110) : Math.sin(a) * 250) * k, ey = hipY + (p.sit ? 60 : Math.cos(a) * 250) * k; ctx.strokeStyle = INK; ctx.lineWidth = 30; ctx.beginPath(); ctx.moveTo(hipX[i], hipY); ctx.lineTo(ex, ey); ctx.stroke(); ctx.strokeStyle = o.pants; ctx.lineWidth = 22; ctx.stroke(); }
    ctx.fillStyle = o.shoe; ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.beginPath();
    const sx = p.sit ? hipX[i] + (i ? 80 : 110) : fx, sy = p.sit ? hipY + 60 : fy;
    ctx.ellipse(sx + 10, sy, 28, 15, 0, 0, 7); ctx.fill(); ctx.stroke();
    if (o.boots) { ctx.fillRect(sx - 12, sy - 44, 30, 44); ctx.strokeRect(sx - 12, sy - 44, 30, 44); }
  }
  // arms (behind torso for back arm)
  const arm = (side) => {
    const sxp = side ? 238 : 122, syp = 268; const a = side ? (p.armR ?? -sw * .6) : (p.armL ?? sw * .6);
    const len = 175, ang = a + (side ? 0.12 : -0.12);
    const ex = sxp + Math.sin(ang) * (side ? 1 : 1) * len * (side ? 1 : 1) * (side ? 1 : 1), ey = syp + Math.cos(ang) * len;
    const exx = side ? sxp + Math.sin(ang) * len : sxp - Math.sin(-ang) * len * -1;
    const X = side ? sxp + Math.sin(a) * len + 18 : sxp + Math.sin(a) * len - 18, Y = syp + Math.cos(a) * len;
    ctx.strokeStyle = INK; ctx.lineWidth = 20; ctx.beginPath(); ctx.moveTo(sxp, syp); ctx.lineTo(X, Y); ctx.stroke();
    ctx.strokeStyle = o.sleeve || o.top; ctx.lineWidth = 11; ctx.stroke();
    ctx.fillStyle = SKIN; ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(X, Y + 6, 17, 0, 7); ctx.fill(); ctx.stroke();
  };
  arm(0);
  // torso (rounded trapezoid)
  const g = ctx.createLinearGradient(110, 230, 250, 450); g.addColorStop(0, o.top); g.addColorStop(1, o.topDark || o.top);
  ctx.fillStyle = g; ctx.strokeStyle = INK; ctx.lineWidth = 10; ctx.beginPath();
  ctx.moveTo(122, 236); ctx.quadraticCurveTo(180, 222, 238, 236); ctx.quadraticCurveTo(252, 340, 244, 452); ctx.lineTo(116, 452); ctx.quadraticCurveTo(108, 340, 122, 236); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (o.belt) { ctx.fillStyle = o.belt; ctx.fillRect(117, 410, 126, 22); ctx.strokeRect(117, 410, 126, 22); }
  if (o.buttons) { ctx.fillStyle = '#f4ecd2'; ctx.strokeStyle = INK; ctx.lineWidth = 3; for (let y = 262; y < 400; y += 34) { ctx.beginPath(); ctx.arc(180, y, 6, 0, 7); ctx.fill(); ctx.stroke(); } if (o.collar) { ctx.fillStyle = o.collar; ctx.strokeStyle = INK; ctx.lineWidth = 6; [[-1], [1]].forEach(([s]) => { ctx.beginPath(); ctx.moveTo(180, 238); ctx.lineTo(180 + s * 52, 232); ctx.lineTo(180 + s * 8, 286); ctx.closePath(); ctx.fill(); ctx.stroke(); }); } }
  if (o.tank) { ctx.fillStyle = SKIN; ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(146, 236); ctx.quadraticCurveTo(180, 300, 214, 236); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  if (o.zip) { ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(180, 240); ctx.lineTo(180, 408); ctx.stroke(); }
  arm(1);
  // head
  const hx = 180 + (p.look || 0) * 12, hy = 150 + (p.bob || 0);
  ctx.strokeStyle = INK; ctx.lineWidth = 10;
  const hg = ctx.createRadialGradient(hx - 25, hy - 30, 10, hx, hy, 95); hg.addColorStop(0, p.face || '#ffffff'); hg.addColorStop(.7, p.face2 || SKIN); hg.addColorStop(1, p.face3 || '#e4e0d2');
  // hair back / bun
  if (o.hair) { ctx.fillStyle = o.hair; if (o.bun) { ctx.beginPath(); ctx.arc(hx, hy - 90, 28, 0, 7); ctx.fill(); ctx.stroke(); } }
  ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(hx, hy, 88, 84, 0, 0, 7); ctx.fill(); ctx.stroke();
  if (o.hair && !o.spiky) { ctx.fillStyle = o.hair; ctx.beginPath(); ctx.moveTo(hx - 86, hy - 30); ctx.bezierCurveTo(hx - 94, hy - 104, hx + 84, hy - 116, hx + 86, hy - 30); ctx.bezierCurveTo(hx + 50, hy - 62, hx - 20, hy - 50, hx - 86, hy - 30); ctx.fill(); ctx.stroke(); }
  if (o.spiky) { ctx.fillStyle = o.hair; ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.lineJoin = 'round'; const n = 9; for (let i = 0; i < n; i++) { const a = Math.PI * (1.05 + .9 * i / (n - 1)), b = 8 + (i % 2) * 34 + (i === 4 ? 24 : 0); ctx.beginPath(); ctx.moveTo(hx + Math.cos(a - .17) * 84, hy + Math.sin(a - .17) * 80); ctx.lineTo(hx + Math.cos(a) * (96 + b + 28), hy + Math.sin(a) * (92 + b + 28)); ctx.lineTo(hx + Math.cos(a + .17) * 84, hy + Math.sin(a + .17) * 80); ctx.closePath(); ctx.fill(); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(hx - 84, hy - 24); ctx.quadraticCurveTo(hx, hy - 78, hx + 84, hy - 24); ctx.quadraticCurveTo(hx, hy - 58, hx - 84, hy - 24); ctx.fill(); }
  if (o.beanie) { ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.fillStyle = o.beanie; ctx.beginPath(); ctx.moveTo(hx - 84, hy - 34); ctx.bezierCurveTo(hx - 92, hy - 118, hx + 92, hy - 118, hx + 84, hy - 34); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = o.cuff || '#e8e0d0'; ctx.fillRect(hx - 88, hy - 56, 176, 30); ctx.strokeRect(hx - 88, hy - 56, 176, 30); ctx.beginPath(); ctx.arc(hx, hy - 104, 17, 0, 7); ctx.fill(); ctx.stroke(); }
  // eyes
  const ex = [hx - 32 + (p.look || 0) * 9, hx + 32 + (p.look || 0) * 9], ey = hy + 6, bl = p.blink || 0, es = p.eyes || 'dot';
  ctx.fillStyle = INK; ctx.lineWidth = 6;
  ex.forEach(x => {
    if (es === 'closed' || bl > .6) { ctx.beginPath(); ctx.arc(x, ey, 12, .15 * Math.PI, .85 * Math.PI); ctx.stroke(); }
    else if (es === 'wide') { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, ey, 21, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x + (p.look || 0) * 6, ey, 7, 0, 7); ctx.fill(); }
    else if (es === 'spiral') { ctx.beginPath(); for (let a = 0; a < 12; a += .3) ctx.lineTo(x + Math.cos(a) * a * 1.6, ey + Math.sin(a) * a * 1.6); ctx.stroke(); }
    else { ctx.beginPath(); ctx.ellipse(x, ey, 7, 9 * (1 - bl * .8), 0, 0, 7); ctx.fill(); }
  });
  // brows
  const br = p.brow || 0; ctx.lineWidth = 8;
  [[-1, ex[0]], [1, ex[1]]].forEach(([s, x]) => { ctx.beginPath(); ctx.moveTo(x - 20, ey - 28 + (s < 0 ? -br : br) * 10 * -1); ctx.lineTo(x + 20, ey - 28 + (s < 0 ? br : -br) * 10 * -1); ctx.stroke(); });
  if (o.glasses) { ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.fillStyle = 'rgba(190,225,250,.28)'; ex.forEach(x => { ctx.beginPath(); ctx.arc(x, ey, 31, 0, 7); ctx.fill(); ctx.stroke(); }); ctx.beginPath(); ctx.moveTo(ex[0] + 31, ey); ctx.lineTo(ex[1] - 31, ey); ctx.moveTo(ex[0] - 31, ey); ctx.lineTo(hx - 84, ey - 6); ctx.moveTo(ex[1] + 31, ey); ctx.lineTo(hx + 84, ey - 6); ctx.stroke(); }
  // mouth
  const my = hy + 50, m = p.mouth || 'smile'; ctx.lineWidth = 7;
  ctx.beginPath();
  if (m === 'smile') ctx.arc(hx, my - 12, 26, .2 * Math.PI, .8 * Math.PI);
  else if (m === 'grin') { ctx.arc(hx, my - 16, 34, .05 * Math.PI, .95 * Math.PI); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); }
  else if (m === 'open') { ctx.ellipse(hx, my, 16, 22, 0, 0, 7); ctx.fillStyle = '#5a1c28'; ctx.fill(); }
  else if (m === 'o') { ctx.ellipse(hx, my, 11, 13, 0, 0, 7); ctx.fillStyle = '#5a1c28'; ctx.fill(); }
  else if (m === 'scream') { ctx.ellipse(hx, my + 4, 26, 34, 0, 0, 7); ctx.fillStyle = '#5a1c28'; ctx.fill(); }
  else if (m === 'sad') ctx.arc(hx, my + 22, 24, 1.2 * Math.PI, 1.8 * Math.PI);
  else { ctx.moveTo(hx - 20, my); ctx.lineTo(hx + 20, my); }
  ctx.stroke();
  if (p.sweat) { ctx.fillStyle = '#8fd3ff'; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(hx + 78, hy - 40); ctx.quadraticCurveTo(hx + 100, hy - 6, hx + 78, hy + 6); ctx.quadraticCurveTo(hx + 56, hy - 6, hx + 78, hy - 40); ctx.fill(); ctx.stroke(); }
  if (p.blush) { ctx.fillStyle = 'rgba(255,120,120,.35)'; [hx - 58, hx + 58].forEach(x => { ctx.beginPath(); ctx.ellipse(x, hy + 30, 16, 9, 0, 0, 7); ctx.fill(); }); }
  ctx.restore(); ctx.restore();
}

export const OUTFITS = {
  hero: { top: '#2fb5b0', topDark: '#1d7f86', pants: '#2b3050', shoe: '#ff8a3d', hair: '#1a1a22', zip: true },
  a: { top: '#d9534f', topDark: '#9c2f33', pants: '#3a3550', shoe: '#eee', hair: '#3b2418' },
  b: { top: '#e8b73a', topDark: '#b07f1e', pants: '#35405a', shoe: '#222', hair: '#111', bun: true },
  c: { top: '#7a5cc8', topDark: '#4d3a96', pants: '#222', shoe: '#ddd', hair: '#8a5a2b' },
  d: { top: '#4a90d9', topDark: '#2d5e99', pants: '#4a3b2a', shoe: '#512', hair: '#222' },
  e: { top: '#8fbf5a', topDark: '#5a8a35', pants: '#554', shoe: '#fff', hair: '#c9c2b0' },
  f: { top: '#f08cb0', topDark: '#c05780', pants: '#2a2a3a', shoe: '#eee', hair: '#1a1a22', bun: true },
  you: { top: '#2a8fd0', topDark: '#1f6aa3', pants: '#3a3a3a', shoe: '#8a5a33', boots: true, hair: '#3a2a1a', spiky: true, buttons: true, collar: '#3d6b34', belt: '#5a3a1e' },
  friend: { top: '#d0702a', topDark: '#9a4f1c', sleeve: '#fbf9f2', tank: true, pants: '#3a3a3a', shorts: true, shoe: '#c08a4a', beanie: '#5d6f90', cuff: '#e8e0d0', glasses: true },
  g: { top: '#9aa0a8', topDark: '#6d747c', pants: '#777c84', shoe: '#888', hair: '#888' }, // statue
};

/* ---- approved cast art: tools/keycast.py writes transparent cast frames; the film draws those instead of the paper-doll ---- */
import { loadRig, hasRig, drawRig, figurePx, CW as RCW, FEET_Y as RFEET } from './rig.js';
const CAST = { meta: {}, img: {} };
/** the approved cast frame `pose` of `kind` plus its face box [x0, y0, x1, y1] in that image's pixels (for the ghost-cut face), or null */
export const castFace = (kind, pose = 'neutral') => { const img = CAST.img[kind]?.[pose] || CAST.img[kind]?.idle; return img ? { img, box: CAST.meta[kind].face } : null; };
export async function loadCast(base = '/cast') {
  try {
    const m = await (await fetch(base + '/meta.json')).json(); CAST.meta = m.meta;
    for (const kind of Object.keys(m.meta)) { CAST.img[kind] = {}; await Promise.all(m.poses.map(async p => { const im = new Image(); im.src = `${base}/${kind}/${p}.png`; try { await im.decode(); CAST.img[kind][p] = im; } catch (e) {} })); }
  } catch (e) { /* no cast frames for this film: the paper-doll is used */ }
  await loadRig(base);
}
/** pose parameters (arms / mouth / brow) -> which approved frame is the body and which one lends the face */
function castPick(p) {
  const r = p.armR || 0, l = -(p.armL || 0);
  let body = 'idle', mirror = false;
  if (p.walk != null) { body = 'walk'; mirror = Math.sin(p.walk) > 0; }
  else if (r > 1.8 || l > 1.8) body = 'cheer';
  else if (r > .9) body = 'give';
  else if (l > .9) { body = 'give'; mirror = true; }
  let face = 'neutral'; const m = p.mouth, br = p.brow || 0;
  if (m === 'scream') face = br < 0 ? 'angry' : 'surprised';
  else if (m === 'o' || p.eyes === 'spiral') face = 'surprised';
  else if (m === 'open') face = 'talk';
  else if (m === 'sad' || br > .5) face = 'sad';
  else if (m === 'grin') face = br < 0 ? 'cheeky' : 'happy';
  else if (m === 'smile') face = br < 0 || p.eyes === 'half' ? 'cheeky' : 'happy';
  else if (br < 0) face = 'angry';
  return { body, mirror, face };
}
function makeCastChar(kind, h, pose) {
  const imgs = CAST.img[kind], meta = CAST.meta[kind], W = Math.round(720 * meta.aspect);
  const c = document.createElement('canvas'); c.width = W; c.height = 720; const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: .03, side: THREE.DoubleSide, toneMapped: true });
  const root = new THREE.Group(), body = new THREE.Mesh(new THREE.PlaneGeometry(h * meta.aspect, h), mat); body.position.y = h / 2; root.add(body);
  const sh = new THREE.Mesh(new THREE.CircleGeometry(h * .32, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .28, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = .012; sh.scale.set(1, .55, 1); root.add(sh); root.userData.shadow = sh;
  const [fx0, fy0, fx1, fy1] = meta.face;
  const draw = p => {
    const k = castPick(p); ctx.clearRect(0, 0, W, 720); ctx.save();
    if (k.mirror !== !!p.flip) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    ctx.drawImage(imgs[k.body] || imgs.idle, 0, 0);
    if (k.body !== 'walk' && k.face !== 'neutral' && imgs[k.face]) { ctx.save(); ctx.beginPath(); ctx.ellipse((fx0 + fx1) / 2, (fy0 + fy1) / 2, (fx1 - fx0) / 2 + 3, (fy1 - fy0) / 2 + 3, 0, 0, 7); ctx.clip(); ctx.clearRect(0, 0, W, 720); ctx.drawImage(imgs[k.face], 0, 0); ctx.restore(); }
    ctx.restore();
    // life: walk = a step bounce and sway, hop (fraction of height), tilt (deg), squash (y scale, x keeps the volume)
    const st = p.walk != null ? Math.abs(Math.sin(p.walk)) : 0, sq = p.squash || 1, hop = Math.max(0, (p.hop || 0) + st * .05), tl = (p.tilt || 0) + (p.walk != null ? Math.sin(p.walk) * 2.5 : 0);
    body.scale.set(1 / Math.sqrt(sq), sq, 1); body.rotation.z = -tl * Math.PI / 180;
    body.position.y = h / 2 * sq - (p.bob || 0) / 720 * h * .5 + hop * h; root.userData.shadow.scale.set(1 - hop * 1.1, .55 * (1 - hop * 1.1), 1);
    tex.needsUpdate = true;
  };
  const api = { obj: root, body, mat, p: { ...pose }, set(np) { Object.assign(api.p, np); draw(api.p); }, tint(col) { mat.color.set(col); }, billboard: true };
  api.set({}); return api;
}
/** a cast member drawn live from the story engine's rig (film/lib/rig.js): square card, feet on the ground */
function makeRigChar(kind, h, pose) {
  const S = h * RCW / figurePx(kind), c = document.createElement('canvas'); c.width = c.height = RCW;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: .03, side: THREE.DoubleSide, toneMapped: true });
  const root = new THREE.Group(), body = new THREE.Mesh(new THREE.PlaneGeometry(S, S), mat), y0 = S / 2 - S * (RCW - RFEET) / RCW; body.position.y = y0; root.add(body);
  const sh = new THREE.Mesh(new THREE.CircleGeometry(h * .32, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .28, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = .012; sh.scale.set(1, .55, 1); root.add(sh); root.userData.shadow = sh;
  const api = { obj: root, body, mat, p: { ...pose }, set(np) {
    Object.assign(api.p, np); const p = api.p; drawRig(c, kind, p); tex.needsUpdate = true;
    const hop = Math.max(0, p.hop || 0); body.position.y = y0 + hop * h; sh.scale.set(1 - hop * 1.1, .55 * (1 - hop * 1.1), 1);
  }, tint(col) { mat.color.set(col); }, billboard: true };
  api.set({}); return api;
}
export function makeChar(kind = 'hero', h = 1.8, pose = {}) {
  if (hasRig(kind)) return makeRigChar(kind, h, pose);
  if (CAST.img[kind] && CAST.img[kind].idle) return makeCastChar(kind, h, pose);
  const o = OUTFITS[kind] || OUTFITS.a;
  const c = document.createElement('canvas'); c.width = 540; c.height = 720;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: .03, side: THREE.DoubleSide, toneMapped: true });
  const w = h * .75, root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); body.position.y = h / 2 * (700 / 720) - h * (10 / 720) * 0 + h * (10 / 720); root.add(body);
  const sh = new THREE.Mesh(new THREE.CircleGeometry(h * .32, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .28, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = .012; sh.scale.set(1, .55, 1); root.add(sh); root.userData.shadow = sh;
  const api = { obj: root, body, mat, p: { ...pose }, set(np) { Object.assign(api.p, np); drawChar(ctx, o, api.p); tex.needsUpdate = true; }, tint(col) { mat.color.set(col); }, billboard: true };
  api.set({}); return api;
}
/* cached static extras (frozen people): share textures by variant */
const cache = {};
export function frozenPerson(kind, pose, h = 1.75) {
  const k = kind + JSON.stringify(pose);
  const c = makeChar(kind, h, pose); c.set(pose); return c;
}

/* ---- helpers every film shares ---- */
export const lin = (x, xs, ys) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[ys.length - 1] + (x - xs[xs.length - 1]); };
/** the film's time map (_work/timemap.json, written by tools/retime.py) -> { warp: new -> authored time, DURATION }; `fallback` seconds when there is none (the film is authored on the recorded voice's timeline) */
export async function filmTime(url, fallback) {
  const TM = await fetch(new URL('./_work/timemap.json', url)).then(r => r.ok ? r.json() : null).catch(() => null);
  return { TM, warp: TM ? t => lin(t, TM.new, TM.old) : undefined, DURATION: TM ? TM.duration : fallback };
}
/** put a cast member into a scene and register it (auto-billboard) */
export const castAt = (S, scene, kind, x, z, o = {}) => { const c = makeChar(kind, o.h || 1.8); c.set(o.pose || {}); c.obj.position.set(x, o.y || 0, z); scene.add(c.obj); S.reg(c); return c; };
export const breathe = (t, k = 1) => ({ bob: Math.sin(t * 2.2) * 2 * k });
