// What if you could control radio waves: shot list. Times are sentence boundaries of the recorded narration (phrases.json).
import { THREE, rig, makeChar, ease, clamp, lerp, sstep, rng, canvasTex } from '/lib/core.js';
import * as E from '/lib/env.js';
import * as F from '/lib/fx.js';
import * as K from '/lib/kits.js';
import { planet } from '/lib/planet.js';
import { farmland } from '/lib/farm.js';
const T = THREE;
/* authored on the recorded voice's timeline; tools/retime.py slows the voice and adds pauses, _work/timemap.json maps new -> old time */
const TM = await fetch(new URL('./_work/timemap.json', import.meta.url)).then(r => r.ok ? r.json() : null).catch(() => null);
const lin = (x, xs, ys) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[ys.length - 1] + (x - xs[xs.length - 1]); };
export const warp = TM ? t => lin(t, TM.new, TM.old) : undefined;
export const DURATION = TM ? TM.duration : 59.2;

const cast = (S, scene, kind, x, z, o = {}) => { const c = makeChar(kind, o.h || 1.8); c.set(o.pose || {}); c.obj.position.set(x, o.y || 0, z); scene.add(c.obj); S.reg(c); return c; };
const breathe = (t, k = 1) => ({ bob: Math.sin(t * 2.2) * 2 * k });
const clock = t => '12:00:' + String(Math.floor(t) % 60).padStart(2, '0');
const stars = (scene, n = 500, seed = 5) => { const R = rng(seed), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const th = R() * 6.28, ph = Math.acos(R() * .95), r = 150; a.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3)); scene.add(new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, fog: false, transparent: true, opacity: .85 }))); };
/** a hill at dusk/night: sky, stars, lights, grass */
function night(S, { top = '#070a1c', mid = '#1c2250', bot = '#4a3a6a', fog = '#1c2250', tint = 0x6a7a98, sunI = .9, hemiI = .75, fogNear = 25 } = {}) {
  const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .25; scene.fog = new T.Fog(fog, fogNear, 170);
  E.sky(scene, { top, mid, bot }); stars(scene);
  E.lights(scene, { sun: [-8, 14, 8], sunCol: 0xaab8ff, sunI, sky: 0x7a8cc0, ground: 0x20242c, hemiI, shadow: 14 });
  const tex = E.grassTex(); tex.repeat.set(60, 60); scene.add(E.ground(400, 400, tex, 0, tint)); return scene;
}
const house = (col = '#c9704a', w = 3, h = 2.2, d = 2.6) => { const g = new T.Group(), m = new T.MeshStandardMaterial({ color: col, roughness: .8 });
  const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.y = h / 2; b.castShadow = b.receiveShadow = true; g.add(b);
  const r = new T.Mesh(new T.ConeGeometry(w * .78, 1.1, 4), new T.MeshStandardMaterial({ color: '#4a3a3a', roughness: .8 })); r.rotation.y = Math.PI / 4; r.scale.z = d / w; r.position.y = h + .55; r.castShadow = true; g.add(r);
  const win = new T.Mesh(new T.PlaneGeometry(.9, .8), new T.MeshBasicMaterial({ color: 0xffd98a, toneMapped: false })); win.position.set(-.55, h * .55, d / 2 + .01); g.add(win);
  const dr = new T.Mesh(new T.PlaneGeometry(.7, 1.3), new T.MeshStandardMaterial({ color: '#3a2a22' })); dr.position.set(.7, .65, d / 2 + .01); g.add(dr); g.userData.win = win; return g; };
/** the planet with satellites on orbit, each sending a time pulse down. off(lt) 0..1 = signal lost */
function orbitWorld(S, { off = () => 0, wrong = false } = {}) {
  const scene = new T.Scene(), pl = planet(6, { sun: [-1, .35, .5] }); scene.add(pl);
  const R = rng(21), sats = Array.from({ length: 11 }, (_, i) => { const s = K.satellite(.42), rg = K.waveRings({ col: 0x6ad4ff, n: 3, maxR: 1.5, speed: .9 }); scene.add(s, rg); return { s, rg, inc: (R() - .5) * 2.4, ph: R() * 6.28, rad: 8.2 + R() * 1.6, sp: .25 + R() * .25, off: R() * .5 }; });
  const lb = K.tag(S, scene, 3.2, .75, { size: 92, fill: '#6ad4ff' }); lb.position.set(0, -10.5, 4); lb.scale.setScalar(1.6);
  return { scene, update(lt, t) {
    const o = off(lt); pl.userData.set({ burn: 0, lights: 1.3 * (1 - o * .75), spin: .5 + t * .05 });
    sats.forEach(a => { const ang = a.ph + t * a.sp, p = [Math.cos(ang) * a.rad, Math.sin(ang) * a.rad * Math.sin(a.inc), Math.sin(ang) * a.rad * Math.cos(a.inc) * .55 + 2]; a.s.position.set(...p); a.s.rotation.y = ang;
      const dead = clamp((o - a.off) * 4); a.rg.userData.at(t, p, 1 - dead); a.s.visible = dead < 1 || Math.sin(t * 20 + a.ph * 9) > 0; });
    lb.scale.setScalar(o > .5 ? 2.5 : 1.6); lb.userData.set(o > .5 ? (wrong ? '--:--:--' : 'NO SIGNAL') : clock(lt * 3 + 1), o > .5 ? '#ff5a5a' : '#6ad4ff');
  } };
}

export const shots = [
  /* 1: What if you could control radio waves. (0 - 1.9) dusk hill, a mast behind, rings answer You's raised hand */
  { id: 's01', t0: 0, t1: 1.9, build(S) {
    const scene = night(S, { top: '#1a1740', mid: '#7a3a6a', bot: '#ffa070', fog: '#6a3a5a', sunI: 1.3 });
    const ms = K.mast(9); ms.position.set(-3.2, 0, -8); scene.add(ms); const r1 = K.waveRings({ col: 0x7ad0ff, maxR: 6 }), r2 = K.waveRings({ col: 0x7ad0ff, maxR: 1.8, speed: 1.3, n: 4 }); scene.add(r1, r2);
    const you = cast(S, scene, 'you', 0, 0, { pose: { mouth: 'grin', brow: -1, armR: 1.3 } }); return { scene, post: {}, chars: [], cam: rig({ pos: [[2.2, 1.2, 12], [.9, 1.6, 8.4]], look: [[-1.6, 4.4, -6], [-.3, 2.6, 0]], fov: [56, 46], ease: 'io', drift: .02 }),
      update(lt, u, t) { ms.userData.blink(t); r1.userData.at(t, [-3.2, 9.2, -8], 1); r2.userData.at(t, [.5, .95, .1], clamp(lt / .5)); you.set({ mouth: 'grin', brow: -1, armR: 1.3, ...breathe(t) }); this.post = { bloom: .45, sat: 1.05, vig: .5 }; } };
  } },

  /* 2: You can steal your neighbour's wifi. (1.9 - 4.0) */
  { id: 's02', t0: 1.9, t1: 4.0, build(S) {
    const scene = night(S, { top: '#0c0e28', mid: '#26306a', bot: '#5a4a7a' });
    const h1 = house('#8a9ac0', 2.4, 2.0, 2.4), h2 = house('#c9704a', 2.4, 2.0, 2.4); h1.position.set(-2.7, 0, -3); h2.position.set(2.7, 0, -3); scene.add(h1, h2);
    const fe = new T.Mesh(new T.BoxGeometry(5.5, .5, .08), new T.MeshStandardMaterial({ color: '#8a6a4a' })); fe.position.set(0, .3, -.4); scene.add(fe);
    const rg = K.waveRings({ col: 0x6ad4ff, maxR: 3.2, n: 4, speed: .9 }); scene.add(rg); const w1 = K.wifi(0x6ad4ff, 1.3), w2 = K.wifi(0x6ad4ff, 1.3); scene.add(w1, w2); S.billboards.push(w1, w2);
    const lb = K.tag(S, scene, 3.6, .6, { size: 80, fill: '#ffe14a' }); lb.position.set(0, 5.0, 0); const you = cast(S, scene, 'you', -.2, 0, { pose: { mouth: 'smile', brow: -1, eyes: 'half', armR: 1.3 } });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 2.6, 13], [-.2, 2.4, 10]], look: [[0, 2.6, 0], [-.2, 2.6, 0]], fov: [50, 46], ease: 'io', drift: .02 }),
      update(lt, u, t) { const k = clamp((lt - .5) / 1.2); w1.position.set(2.7, 3.7, -1); w1.userData.set(3, .9); w2.position.set(-.2, 3.4, 0); w2.userData.set(Math.min(3, Math.floor(k * 4)), Math.min(1, k * 2));
        rg.userData.at(t, [2.7, 1.4, -1.4], 1); lb.userData.set(k > .75 ? 'CONNECTED' : 'FREE WIFI', k > .75 ? '#46e07a' : '#ffe14a'); lb.visible = lt > .5; you.set({ mouth: 'smile', brow: -1, eyes: 'half', armR: 1.3, ...breathe(t) }); this.post = { bloom: .45, sat: 1.05, vig: .5 }; } };
  } },

  /* 3: You can play your song on your friend's car radio, and laugh. (4.0 - 7.17) */
  { id: 's03', t0: 4.0, t1: 7.17, build(S) {
    const scene = night(S, { top: '#0e1030', mid: '#3a2a6a', bot: '#9a5a7a', fog: '#3a2a5a' }); const tex = E.asphaltTex(); const rd = E.ground(40, 9, tex, .01); rd.position.set(0, .01, 1); scene.add(rd);
    const car = E.car('#d9534f'); car.position.set(0, 0, -2.4); car.rotation.y = -.45; car.scale.setScalar(.62); scene.add(car);
    const nt = K.notes(14, { rise: 3.2, spread: 1.4 }); scene.add(nt); const rg = K.waveRings({ col: 0xffe14a, maxR: 3, n: 3, speed: 1 }); scene.add(rg);
    const fr = cast(S, scene, 'friend', 1.15, .6, { pose: { mouth: 'smile' } }), you = cast(S, scene, 'you', -1.25, .9, { pose: { mouth: 'grin', armR: 1.3 } });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 2.0, 11], [0, 1.7, 8.6]], look: [[0, 1.2, 0], [0, 1.3, 0]], fov: [52, 46], ease: 'out', drift: .02 }),
      update(lt, u, t) { const on = lt > .9 ? 1 : 0, q = lt - .9; nt.userData.at(t, [0, 1.3, -2.4], on); rg.userData.at(t, [-.8, .95, .9], on);
        fr.set(on ? { mouth: q < .5 ? 'scream' : 'open', eyes: 'wide', brow: q < .5 ? 1 : 0, ...(q > .5 ? { mouth: 'grin' } : {}), bob: Math.abs(Math.sin(t * 9)) * 5 } : { mouth: 'smile', ...breathe(t) }); fr.obj.position.y = on ? Math.abs(Math.sin(t * 9)) * .1 : 0;
        you.set({ mouth: 'grin', armR: 1.3, bob: Math.sin(t * 15) * 3 }); this.post = { bloom: .45, sat: 1.05, vig: .5 }; } };
  } },

  /* 4: But you are only scratching the surface of your power. (7.17 - 9.5) crane up from You as the horizon fills with unseen signals */
  { id: 's04', t0: 7.17, t1: 9.5, build(S) {
    const scene = night(S, { top: '#070a1c', mid: '#1c2250', bot: '#4a3a6a' }); const R = rng(14), cols = [0x6ad4ff, 0xff7ad0, 0x9cff8a, 0xffe14a], rs = [];
    for (let i = 0; i < 9; i++) { const x = (R() - .5) * 60, z = -14 - R() * 26, ms = K.mast(8 + R() * 5); ms.position.set(x, 0, z); scene.add(ms); const r = K.waveRings({ col: cols[i % 4], maxR: 9 + R() * 6, n: 5, speed: .5 + R() * .3 }); scene.add(r); rs.push([r, [x, 11, z], ms, R()]); }
    const you = cast(S, scene, 'you', 0, 0, { pose: { mouth: 'sad', brow: .8, lean: .4 } });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[.2, 1.2, 3.2], [.4, 4, 9], [.6, 14, 22]], look: [[0, 1.3, 0], [0, 6, -10], [0, 12, -30]], fov: [44, 56], ease: 'io', drift: .015 }),
      update(lt, u, t) { rs.forEach(([r, p, ms, o]) => { r.userData.at(t + o * 3, p, sstep(0, .5, u)); ms.userData.blink(t); }); you.set({ mouth: 'sad', brow: .8, lean: .4, ...breathe(t) }); this.post = { bloom: .5, sat: 1.05, vig: .5 }; } };
  } },

  /* 5: You see, radio is light. (9.5 - 11.25) */
  { id: 's05', t0: 9.5, t1: 11.25, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#0a0820'); scene.environment = S.env; scene.environmentIntensity = .3; E.lights(scene, { sun: [-3, 6, 8], sunCol: 0xffffff, sunI: 1, sky: 0x6a6aa8, ground: 0x10101c, hemiI: .6, shadow: 6 });
    const wv = K.waveRibbon({ len: 18 }); wv.position.set(0, 2.3, -1); scene.add(wv); const lb = K.tag(S, scene, 3.4, .8, { size: 100, fill: '#ffffff' }); lb.position.set(0, 4.2, 0); lb.userData.set('LIGHT');
    const fl = new T.Mesh(new T.PlaneGeometry(40, 40), new T.MeshStandardMaterial({ color: '#10142a', roughness: .4, metalness: .5 })); fl.rotation.x = -Math.PI / 2; scene.add(fl); const you = cast(S, scene, 'you', -1.0, .2, { h: 1.6, pose: { mouth: 'open', brow: -.3 } });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 2.4, 9], [0, 2.4, 7.6]], look: [[0, 2.3, 0], [0, 2.3, 0]], fov: [46, 42], ease: 'io', drift: .015 }),
      update(lt, u, t) { wv.userData.set({ lam: .62, amp: .7, ph: -t * 9, rb: 1 }); you.set({ mouth: 'open', brow: -.3, ...breathe(t) }); this.post = { bloom: .7, sat: 1.1, vig: .5 }; } };
  } },

  /* 6: It is the same light your eyes see, just stretched too long to see. (11.25 - 14.8) the wave stretches, fades; a spectrum ruler shows where it went */
  { id: 's06', t0: 11.25, t1: 14.8, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#0a0820'); scene.environment = S.env; scene.environmentIntensity = .3; E.lights(scene, { sun: [-3, 6, 8], sunCol: 0xffffff, sunI: 1, sky: 0x6a6aa8, ground: 0x10101c, hemiI: .6, shadow: 6 });
    const wv = K.waveRibbon({ len: 18 }); wv.position.set(0, 2.3, -1); scene.add(wv); const lb = K.tag(S, scene, 3.6, .7, { size: 90, fill: '#ffffff' }); lb.position.set(0, 4.3, 0);
    const bar = canvasTex(1536, 150, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#1a1a2a'); g.addColorStop(.36, '#2a2a4a'); [['#7a2aff', .4], ['#2a6aff', .43], ['#2aff6a', .46], ['#ffe02a', .49], ['#ff2a2a', .52]].forEach(([cl, p]) => g.addColorStop(p, cl)); g.addColorStop(.56, '#3a2a3a'); g.addColorStop(1, '#2a3a5a'); c.fillStyle = g; c.beginPath(); c.roundRect(0, 20, w, 80, 24); c.fill();
      c.fillStyle = '#fff'; c.font = '700 60px Arial'; c.textAlign = 'center'; [['LIGHT', .44], ['RADIO', .88]].forEach(([s, p]) => c.fillText(s, p * w, 138)); });
    const rb = new T.Mesh(new T.PlaneGeometry(4.3, .42), new T.MeshBasicMaterial({ map: bar, transparent: true, toneMapped: false })); rb.position.set(0, -.15, 0); scene.add(rb);
    const mk = new T.Mesh(new T.ConeGeometry(.2, .4, 3), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); mk.rotation.z = Math.PI; scene.add(mk);
    const fl = new T.Mesh(new T.PlaneGeometry(40, 40), new T.MeshStandardMaterial({ color: '#10142a', roughness: .4, metalness: .5 })); fl.rotation.x = -Math.PI / 2; fl.position.y = -1.2; scene.add(fl); const you = cast(S, scene, 'you', -1.1, .2, { h: 1.5, y: -1.2, pose: { mouth: 'o', eyes: 'wide' } });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 2, 9.4], [0, 2, 8.6]], look: [[0, 1.8, 0], [0, 1.8, 0]], fov: [48, 46], ease: 'io', drift: .012 }),
      update(lt, u, t) { const k = ease.io(clamp((lt - .5) / 2.2)), lam = lerp(.62, 11, k * k); wv.userData.set({ lam, amp: lerp(.7, 1.0, k), ph: -t * 9 * (lam > 2 ? .3 : 1), rb: 1 - clamp(k * 3), col: '#8fb0ff', fade: lerp(1, .55, sstep(.3, 1, k)) });
        lb.userData.set(k < .3 ? 'VISIBLE LIGHT' : k < .95 ? 'STRETCHING' : 'RADIO WAVE', k < .95 ? '#ffffff' : '#8fb0ff'); mk.position.set(lerp(.1, 1.9, k), .22, .1); you.set({ mouth: k > .3 ? 'scream' : 'o', eyes: 'wide', ...breathe(t) }); this.post = { bloom: .7, sat: 1.1, vig: .5 }; } };
  } },

  /* 7: The whole sky is glowing, and you could steer all of it. (14.8 - 17.43) */
  { id: 's07', t0: 14.8, t1: 17.43, build(S) {
    const scene = night(S, { top: '#04061a', mid: '#141a48', bot: '#2a2a5a' }); const R = rng(8), cols = ['#6ad4ff', '#ff7ad0', '#9cff8a', '#ffe14a', '#a07aff'], hand = new T.Vector3(.5, .95, .1);
    const bands = Array.from({ length: 12 }, (_, i) => { const w = K.waveRibbon({ len: 22 }); const p = new T.Vector3((R() - .5) * 20, 5 + R() * 9, -6 - R() * 14); w.position.copy(p); scene.add(w); const base = new T.Quaternion().setFromEuler(new T.Euler((R() - .5) * .3, (R() - .5) * 1.6, (R() - .5) * .5));
      const d = new T.Object3D(); d.position.copy(p); d.lookAt(hand); d.rotateY(-Math.PI / 2); return { w, p, base, aim: d.quaternion.clone(), col: cols[i % 5], lam: .8 + R() * 1.6, ph: R() * 9 }; });
    const you = cast(S, scene, 'you', 0, 0, { pose: { mouth: 'grin', brow: -1, armR: 1.3 } }); const rg = K.waveRings({ col: 0x9ae0ff, maxR: 1.6, n: 4 }); scene.add(rg);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[.8, 1.1, 6.5], [.2, 1.8, 5]], look: [[0, 8, -10], [0, 4, -6]], fov: [62, 56], ease: 'io', drift: .02 }),
      update(lt, u, t) { const k = ease.io(clamp((lt - 1.0) / 1.3)); bands.forEach(b => { b.w.quaternion.slerpQuaternions(b.base, b.aim, k); b.w.userData.set({ lam: lerp(b.lam, .9, k), amp: lerp(.9, .35, k), ph: t * 3 + b.ph, col: b.col, fade: .8 }); });
        rg.userData.at(t, [.5, .95, .1], k); you.set({ mouth: 'grin', brow: -1, armR: 1.3, ...breathe(t) }); this.post = { bloom: .85, sat: 1.1, vig: .55 }; } };
  } },

  /* 8: Every satellite in orbit sends a time signal. (17.43 - 19.8) */
  { id: 's08', t0: 17.43, t1: 19.8, build(S) {
    const w = orbitWorld(S); return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[-3, 3, 34], [-1, 2, 30]], look: [[0, 0, 0], [0, -1, 0]], fov: [46, 46], ease: 'io', drift: .01 }),
      update(lt, u, t) { w.update(lt, t); this.post = { bloom: .55, sat: 1.05, vig: .5 }; } };
  } },

  /* 9a-d: Banks, power grids and phone towers all keep their clocks by it. (19.8 - 22.9) three quick cuts, then all three on the same clock */
  ...[
    { id: 's09a', t0: 19.8, t1: 20.45, at: 0 },
    { id: 's09b', t0: 20.45, t1: 20.94, at: 1 },
    { id: 's09c', t0: 20.94, t1: 21.5, at: 2 },
    { id: 's09d', t0: 21.5, t1: 22.9, at: -1 },
  ].map(c => ({ id: c.id, t0: c.t0, t1: c.t1, build(S) {
    const X = [-6.5, 0, 6.5], scene = night(S, { top: '#070a1c', mid: '#1c2250', bot: '#3a3a6a' }); const bk = K.bank(); bk.position.set(-6.5, 0, 0); const py = K.pylon(9); const ms = K.mast(10); ms.position.set(6.5, 0, 0); scene.add(bk, py, ms);
    const wide = c.at < 0, items = [[-6.5, 'BANK'], [0, 'POWER GRID'], [6.5, 'PHONE TOWER']].map(([x, nm], i) => { const s = K.satellite(wide ? 1.1 : .5); s.position.set(x + (wide ? 0 : 1.5), wide ? 14 : 10.5, -2); scene.add(s); const rg = K.waveRings({ col: 0x6ad4ff, maxR: wide ? 4 : 2.2, n: 3, speed: .9 }); scene.add(rg);
      const cl = K.tag(S, scene, wide ? 4.4 : 2.6, wide ? 1 : .6, { size: 86, fill: '#6ad4ff' }); cl.position.set(x, wide ? 8 : 6.2, 1); const n = K.tag(S, scene, wide ? 5 : 3, wide ? .8 : .5, { size: 62, fill: '#ffe14a' }); n.position.set(x, wide ? -1.2 : -.8, 3); n.userData.set(nm); return { s, rg, cl, x, i }; });
    return { scene, post: {}, chars: [], cam: rig(wide ? { pos: [[0, 5, 46], [0, 4.6, 38]], look: [[0, 6, 0], [0, 6, 0]], fov: [50, 50], ease: 'out', drift: .02 } : { pos: [[X[c.at] - .4, 4.2, 12.5], [X[c.at] + .4, 4.4, 10.6]], look: [[X[c.at], 5.5, 0], [X[c.at], 5.6, 0]], fov: [58, 56], ease: 'out', drift: .02 }),
      update(lt, u, t) { items.forEach(a => { const yy = wide ? 14 : 10.5; a.rg.userData.at(t, [a.x + (wide ? 0 : 1.5), yy, -2], 1); a.cl.userData.set(clock(t * 3 + 1)); a.cl.visible = wide || a.i === c.at; a.rg.visible = wide || a.i === c.at; a.s.visible = wide || a.i === c.at; }); ms.userData.blink(t); this.post = { bloom: .5, sat: 1.05, vig: .5 }; } };
  } })),

  /* 10a: Turn it off, (22.9 - 24.5) the satellites go dark one by one */
  { id: 's10a', t0: 22.9, t1: 24.5, build(S) {
    const w = orbitWorld(S, { off: lt => clamp((lt - .3) / .5), wrong: true }); const you = cast(S, w.scene, 'you', -5.6, 16.5, { h: 3.2, y: -4, pose: { mouth: 'grin', brow: -1, armR: 1.3 } }); you.obj.visible = false;
    return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[2, 2, 34], [3, 1, 31]], look: [[0, 0, 0], [0, -.4, 0]], fov: [46, 44], ease: 'out', drift: .01 }),
      update(lt, u, t) { w.update(lt, t + 3); this.post = { bloom: .55, sat: 1.05 - lt * .1, vig: .55, flash: lt > .3 && lt < .38 ? .08 : 0 }; } };
  } },

  /* 10b: and planes cannot land, (24.5 - 25.9) */
  { id: 's10b', t0: 24.5, t1: 25.9, build(S) {
    const scene = night(S, { top: '#0a0a24', mid: '#3a2a5a', bot: '#c07a6a', fog: '#4a3a5a', fogNear: 40 }); const rw = new T.Mesh(new T.PlaneGeometry(10, 120), new T.MeshStandardMaterial({ color: '#2a2c34', roughness: .9 })); rw.rotation.x = -Math.PI / 2; rw.position.set(0, .02, -40); scene.add(rw);
    for (let i = 0; i < 20; i++) { const d = new T.Mesh(new T.PlaneGeometry(.35, 2.6), new T.MeshBasicMaterial({ color: 0xf0f0f0 })); d.rotation.x = -Math.PI / 2; d.position.set(0, .03, 8 - i * 6); scene.add(d); }
    const pl = K.airliner(2); scene.add(pl); const lb = K.tag(S, scene, 6, 1.2, { size: 104, fill: '#ff5a5a' }); const dots = Array.from({ length: 8 }, (_, i) => { const m = new T.Mesh(new T.SphereGeometry(.12, 8, 6), new T.MeshBasicMaterial({ color: 0x46e07a, toneMapped: false })); m.position.set(0, 2.4 + i * .5, -9 - i * 8.5); scene.add(m); return m; });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[2, 1.4, 12], [1, 1.2, 9]], look: [[0, 5.5, -10], [0, 5.5, -10]], fov: [58, 54], ease: 'io', drift: .03 }),
      update(lt, u, t) { const a = -1.6 + t * .9; pl.position.set(Math.sin(a) * 2.6 - .3, 5.2 + Math.sin(t * 1.3) * .25, -12 + Math.cos(a) * 2.5); pl.rotation.y = a + 0; pl.rotation.z = Math.sin(t * 1.3) * .15; lb.position.set(pl.position.x, pl.position.y + 3.3, pl.position.z + 1); lb.userData.set('NO SIGNAL');
        dots.forEach((d, i) => { d.visible = Math.sin(t * 9 + i * 1.7) > 0 && i < 3; }); this.post = { bloom: .5, sat: 1, vig: .55 }; } };
  } },

  /* 10c: and trades and payments freeze. (25.9 - 27.44) */
  { id: 's10c', t0: 25.9, t1: 27.44, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#05060c'); scene.environment = S.env; scene.environmentIntensity = .15; E.lights(scene, { sun: [2, 6, 8], sunCol: 0xaabbff, sunI: .8, sky: 0x4a5a88, ground: 0x10101c, hemiI: .5, shadow: 6 });
    const bd = K.tickerBoard(4.2, 2.8); bd.position.set(0, 2.2, 0); scene.add(bd); const fl = new T.Mesh(new T.PlaneGeometry(40, 40), new T.MeshStandardMaterial({ color: '#10141f', roughness: .35, metalness: .4 })); fl.rotation.x = -Math.PI / 2; scene.add(fl);
    const fr = cast(S, scene, 'friend', -.95, 3.8, { h: 1.5, pose: { mouth: 'sad', brow: .8 } });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 2.0, 11.5], [0, 2.0, 9.8]], look: [[0, 1.8, 0], [0, 1.8, 0]], fov: [46, 46], ease: 'out', drift: .015 }),
      update(lt, u, t) { const fz = lt > .75 ? 1 : 0; bd.userData.set(t, fz); fr.set({ mouth: 'sad', brow: .8, ...breathe(t) }); this.post = { bloom: .55 + (fz ? .0 : .2), sat: fz ? .7 : 1.1, tint: fz ? [1, .85, .9] : [1, 1, 1], vig: .55, flash: lt > .75 && lt < .82 ? .15 : 0 }; } };
  } },

  /* 11: Now you want power. (27.44 - 28.8) a giant dish, aimed at the sky */
  { id: 's11', t0: 27.44, t1: 28.8, build(S) {
    const scene = night(S, { top: '#060818', mid: '#2a1a48', bot: '#7a3a5a', fog: '#2a1a40' }); const d = K.dish(2.2); d.position.set(-1.7, 0, -3); scene.add(d); d.userData.aim(.45, .5); const rg = K.waveRings({ col: 0xff9a3a, maxR: 6, n: 5, speed: .8 }); scene.add(rg);
    const you = cast(S, scene, 'you', .9, 1.2, { pose: { mouth: 'grin', brow: -1, eyes: 'half' } });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[2.4, 1.2, 11], [.6, 1.8, 9]], look: [[-1, 2.6, -2], [-.3, 2.4, -1]], fov: [58, 52], ease: 'io', drift: .02 }),
      update(lt, u, t) { rg.userData.at(t, [-1.7, 3.8, -2.6], sstep(0, .5, lt)); you.set({ mouth: 'grin', brow: -1, eyes: 'half', ...breathe(t) }); this.post = { bloom: .6, sat: 1.05, vig: .55 }; } };
  } },

  /* 12: A microwave oven is only one thousand watts of radio waves, and it cooks your dinner in minutes. (28.8 - 33.45) */
  { id: 's12', t0: 28.8, t1: 33.45, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#2a2a36'); scene.environment = S.env; scene.environmentIntensity = .35; E.lights(scene, { sun: [-4, 8, 8], sunCol: 0xfff1d0, sunI: 1.6, sky: 0xb8c0d8, ground: 0x4a3a30, hemiI: .8, shadow: 8 });
    const wall = new T.Mesh(new T.PlaneGeometry(30, 14), new T.MeshStandardMaterial({ color: '#e9dcc4', roughness: .9 })); wall.position.set(0, 4, -2.2); scene.add(wall); const fl = new T.Mesh(new T.PlaneGeometry(30, 20), new T.MeshStandardMaterial({ color: '#8a6a4a', roughness: .8 })); fl.rotation.x = -Math.PI / 2; scene.add(fl);
    const ct = new T.Mesh(new T.BoxGeometry(9, .2, 3), new T.MeshStandardMaterial({ color: '#7a5a3a', roughness: .6 })); ct.position.set(0, .95, -.7); scene.add(ct); const cb = new T.Mesh(new T.BoxGeometry(9, .95, 2.8), new T.MeshStandardMaterial({ color: '#c8c0b0', roughness: .7 })); cb.position.set(0, .475, -.7); scene.add(cb);
    const mw = K.microwave(1.15); mw.position.set(-.5, 1.05 + .7 * 1.15, -.7); scene.add(mw); const pz = K.pizza(.5); mw.userData.plate.add(pz); const rg = K.waveRings({ col: 0xff9a3a, maxR: .75, n: 3, speed: 1.4 }); scene.add(rg);
    const lb = K.tag(S, scene, 2.6, .62, { size: 84, fill: '#ffe14a' }); lb.position.set(-.3, 3.05, 0);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[1.2, 2.6, 9], [-.2, 2.1, 6.6], [-.5, 1.95, 4.4]], look: [[0, 1.9, 0], [-.5, 1.95, 0], [-.7, 1.9, 0]], fov: [52, 42, 36], ease: 'io', drift: .012 }),
      update(lt, u, t) { const k = clamp((lt - .4) / .8), on = lt > .4 ? 1 : 0, sec = Math.max(0, 300 - Math.floor(lt * 90)); mw.userData.set({ glow: on * (.85 + Math.sin(t * 11) * .1) * k, spin: t * 1.3, text: Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') });
        rg.userData.at(t, [-.95, 1.95, -.1], on); lb.userData.set(F.fmt(K.climb(lt, .4, 1.9, 0, 1000)) + ' W');  this.post = { bloom: .4 + on * .1, sat: 1, vig: .5 }; } };
  } },

  /* 13: So you aim the sky at the ground. (33.45 - 35.26) */
  { id: 's13', t0: 33.45, t1: 35.26, build(S) {
    const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .35; scene.fog = new T.Fog('#c0804a', 40, 260); E.sky(scene, { top: '#1a1a48', mid: '#c0704a', bot: '#ffc080' }); scene.add(E.sunGlow([40, 8, -120], 0xffb060, 100));
    E.lights(scene, { sun: [30, 14, -20], sunCol: 0xffc080, sunI: 2.2, sky: 0xb8a8d8, ground: 0x6a5a4a, hemiI: .9, shadow: 50 }); farmland(scene, { size: 160, cells: 8, grown: 1 });
    const bm = K.beams(9, { col: 0xffa030, h: 90, r: .4, spread: [18, 12], seed: 3, y0: 0 }); bm.position.z = -14; scene.add(bm); const you = cast(S, scene, 'you', .8, 4, { pose: { mouth: 'grin', brow: -1, armR: 1.2 } });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[-2, 1.2, 11], [0, 2.6, 14]], look: [[0, 4, -12], [0, 8, -14]], fov: [62, 62], ease: 'io', drift: .02 }),
      update(lt, u, t) { bm.userData.at(t, sstep(0, .5, lt)); you.set({ mouth: 'grin', brow: -1, armR: 1.2, ...breathe(t) }); this.post = { bloom: .5, sat: 1.1, tint: [1.03, 1, .97], vig: .5 }; } };
  } },

  /* 14 + 15: one square metre: sunlight 1,000 W, then a thousand times more. kit: squareMetre + climb */
  ...[
    { id: 's14', t0: 35.26, t1: 37.97, mul: false },
    { id: 's15', t0: 37.97, t1: 39.9, mul: true },
  ].map(({ id, t0, t1, mul }) => ({ id, t0, t1, build(S) {
    const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .4; scene.fog = new T.Fog('#e8c890', 30, 160); E.sky(scene, { top: '#3a5a9c', mid: '#9ac0e8', bot: '#ffe0b0' });
    E.lights(scene, { sun: [4, 20, 6], sunCol: 0xfff0d0, sunI: 2.8, sky: 0xb8d0ff, ground: 0x7a6a4a, hemiI: .9, shadow: 14 }); const tex = E.grassTex(); tex.repeat.set(60, 60); const gr = E.ground(300, 300, tex, 0, mul ? 0xcca880 : 0xffffff); scene.add(gr);
    const sq = K.squareMetre(1.6); scene.add(sq); const sun = F.glow(0xfff0b0, mul ? 5 : 10, [3, 14, -10], 1); scene.add(sun); const bm = K.beams(3, { col: 0xff8a30, h: 30, r: .16, spread: [.5, .5], seed: 9, speed: 8 }); scene.add(bm);
    const lb = K.tag(S, scene, 3.0, .7, { size: 104, fill: mul ? '#ffffff' : '#ffe14a' }); lb.position.set(.2, 2.3, 1.2); const m2 = K.tag(S, scene, 1.5, .4, { size: 70, fill: '#ffffff' }); m2.position.set(-.9, .15, 1.2); m2.userData.set('1 m²'); const tm = K.tag(S, scene, 2.6, 1, { size: 130, fill: '#ffe14a' }); tm.position.set(.2, 3.2, 1.2); tm.userData.set('×1000'); tm.visible = false;
    const you = cast(S, scene, 'you', 1.05, -1.0, { pose: mul ? { mouth: 'scream', eyes: 'wide', brow: 1, sweat: true } : { mouth: 'grin', brow: -1, eyes: 'half' } });
    return { scene, post: {}, chars: [], cam: rig({ pos: mul ? [[-1.2, 2.8, 7.4], [-.4, 3.8, 9.6]] : [[-1.0, 3.0, 7.0], [-.5, 2.4, 5.8]], look: [[.1, .8, -.4], [.1, 1.0, -.4]], fov: [50, mul ? 56 : 48], ease: 'io', drift: .015 }),
      update(lt, u, t) { const heat = mul ? sstep(0, 1.2, lt) : .05; sq.userData.set({ heat }); bm.userData.at(t, mul ? sstep(0, .4, lt) : 0); const v = mul ? K.climb(lt, .1, 1.5, 1000, 1e6) : K.climb(lt, .3, 1.7, 0, 1000); lb.userData.set(F.fmt(v) + ' W', mul ? '#ffffff' : '#ffe14a'); tm.visible = mul && lt > .5; tm.scale.setScalar(.4 + .6 * ease.out(clamp((lt - .5) / .25)));
        you.set(mul ? { mouth: 'scream', eyes: 'wide', brow: 1, sweat: true, lean: Math.sin(t * 30) * .2 } : { mouth: 'grin', brow: -1, eyes: 'half', ...breathe(t) }); sun.material.opacity = mul ? 1 - heat * .5 : 1; this.post = { bloom: .4 + heat * .2, sat: 1.05, tint: [1 + heat * .06, 1 - heat * .04, 1 - heat * .1], vig: .5, flash: mul && lt > .5 && lt < .6 ? .2 : 0 }; } };
  } })),

  /* 16: Water soaks up microwaves and heats. (39.9 - 42.05) */
  { id: 's16', t0: 39.9, t1: 42.05, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#1a1018'); scene.environment = S.env; scene.environmentIntensity = .3; scene.fog = new T.Fog('#1a1018', 8, 30); E.lights(scene, { sun: [-3, 6, 8], sunCol: 0xffd0a0, sunI: 1.4, sky: 0xc08a70, ground: 0x2a1a14, hemiI: .6, shadow: 6 });
    const tb = new T.Mesh(new T.CircleGeometry(9, 40), new T.MeshStandardMaterial({ color: '#2a2a32', roughness: .3, metalness: .5 })); tb.rotation.x = -Math.PI / 2; scene.add(tb); const wg = K.waterGlass(1.5, .6); scene.add(wg); const rg = K.waveRings({ col: 0xff9a3a, maxR: 2.2, n: 4, speed: .9 }); scene.add(rg); const bk = F.glow(0xff7a30, 9, [0, 1.2, -2.5], .4); scene.add(bk);
    const lb = K.tag(S, scene, 3.4, .8, { size: 100, fill: '#ffe14a' }); lb.position.set(0, 3.5, 0); const you = cast(S, scene, 'you', -1.15, 2.4, { h: 1.3, pose: { mouth: 'o', eyes: 'wide' } });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 2.0, 10], [0, 1.8, 8.6]], look: [[0, 1.5, 0], [0, 1.5, 0]], fov: [46, 42], ease: 'io', drift: .015 }),
      update(lt, u, t) { const heat = sstep(.2, 1.9, lt); wg.userData.at(t, heat); rg.userData.at(t, [0, .8, -1.5], 1); lb.userData.set(Math.round(lerp(20, 100, heat)) + ' °C', heat > .85 ? '#ff5a2a' : '#ffe14a'); bk.material.opacity = .3 + heat * .6; you.set({ mouth: heat > .5 ? 'scream' : 'o', eyes: 'wide', brow: 1, sweat: heat > .6, ...breathe(t) }); this.post = { bloom: .5 + heat * .4, sat: 1.05, vig: .55 }; } };
  } },

  /* 17: The oceans are mostly water. (42.05 - 43.75) */
  { id: 's17', t0: 42.05, t1: 43.75, build(S) {
    const scene = new T.Scene(); const pl = planet(6, { sun: [.7, .3, 1] }); scene.add(pl); const lb = K.tag(S, scene, 4.2, .9, { size: 110, fill: '#6ad4ff' }); lb.position.set(0, -8.2, 6); lb.scale.setScalar(1.3); lb.userData.set('71% WATER'); const gl = F.glow(0xff8a30, 16, [0, 0, 8], 0); scene.add(gl);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[3, 3, 38], [-1, 1.5, 30]], look: [[0, 0, 0], [0, -.2, 0]], fov: [42, 42], ease: 'io', drift: .01 }),
      update(lt, u, t) { pl.userData.set({ burn: 0, glow: 0, spin: 2.4 + t * .12 }); gl.material.opacity = u * .25; this.post = { bloom: .45, sat: 1.1, vig: .5 }; } };
  } },

  /* 18: The sea boils. (43.75 - 44.8) */
  { id: 's18', t0: 43.75, t1: 44.8, build(S) {
    const w = K.boilingSea(S); return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[0, 3, 30], [0, 8, 44]], look: [[0, 3, -10], [0, 4, -20]], fov: [60, 64], ease: 'io', drift: .06 }),
      update(lt, u, t) { w.update(t, .35 + u * .65); this.post = { bloom: .6, sat: 1.05, tint: [1.08, .96, .86], vig: .5 }; } };
  } },

  /* 19: The clouds cook. (44.8 - 45.97) */
  { id: 's19', t0: 44.8, t1: 45.97, build(S) {
    const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .2; scene.fog = new T.Fog('#8a3a1a', 60, 300); E.sky(scene, { top: '#2a0a08', mid: '#a8340e', bot: '#ffa040' }); scene.add(E.sunGlow([0, 14, -150], 0xff7a20, 160));
    const R = rng(7), cl = Array.from({ length: 40 }, () => { const c = E.cloud((R() - .5) * 160, 18 + R() * 34, -R() * 120 - 15, 26 + R() * 24, .9); scene.add(c); return [c, R()]; }); const bm = K.beams(8, { col: 0xff8a30, h: 70, r: .8, spread: [30, 30], seed: 4, y0: 0 }); bm.position.z = -30; scene.add(bm);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 4, 30], [0, 20, 14]], look: [[0, 30, -40], [0, 34, -60]], fov: [64, 70], ease: 'io', drift: .05 }),
      update(lt, u, t) { bm.userData.at(t, 1); cl.forEach(([c, p]) => { const k = clamp(u * 1.3 + p * .3 - .1); c.material.color.setRGB(lerp(1, .9, k), lerp(.95, .26 + Math.sin(t * 6 + p * 9) * .06, k), lerp(.9, .05, k)); c.material.opacity = .85; }); this.post = { bloom: .4, sat: 1.1, tint: [1.05, .97, .9], vig: .55, ca: .004 }; } };
  } },

  /* 20: Earth becomes one big microwave oven. (45.97 - 47.93) the planet turns on the plate; the timer runs out */
  { id: 's20', t0: 45.97, t1: 47.93, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#2a2a36'); scene.environment = S.env; scene.environmentIntensity = .35; E.lights(scene, { sun: [-4, 8, 8], sunCol: 0xfff1d0, sunI: 1.4, sky: 0xb8c0d8, ground: 0x4a3a30, hemiI: .8, shadow: 8 });
    const mw = K.microwave(1.25); mw.position.set(0, 1, 0); scene.add(mw); const pl = planet(.52, { stars: false }); pl.position.y = .55; mw.userData.plate.add(pl); const rg = K.waveRings({ col: 0xff9a3a, maxR: .8, n: 3, speed: 1.5 }); scene.add(rg);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 1.3, 8.2], [0, 1.2, 6.4]], look: [[0, 1.0, 0], [-.3, 1, 0]], fov: [44, 40], ease: 'io', drift: .012 }),
      update(lt, u, t) { const sec = Math.max(0, 5 - Math.floor(lt * 2.6)); mw.userData.set({ glow: .95, spin: t * 1.6, text: '0:0' + sec }); pl.userData.set({ burn: sstep(.2, 1.9, lt), glow: sstep(.3, 1.9, lt) * 1.1, spin: t * 1.2, halo: 0 }); rg.userData.at(t, [-.28, 1.25, 0], 1); this.post = { bloom: .6, sat: 1.05, vig: .5 }; } };
  } },

  /* 21: The planet is dead. (47.93 - 49.6) */
  { id: 's21', t0: 47.93, t1: 49.6, build(S) {
    const scene = new T.Scene(); const pl = planet(6, { sun: [.9, .35, .8] }); scene.add(pl);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[2, 1.2, 24], [0, .4, 30]], look: [[0, 0, 0], [0, 0, 0]], fov: [42, 38], ease: 'out', drift: .01 }),
      update(lt, u, t) { pl.userData.set({ burn: 1, glow: lerp(1.2, .22, ease.out(u)), spin: 1.4 + t * .04, halo: lerp(.9, .15, u) }); this.post = { bloom: .5, sat: .9, vig: .6 }; } };
  } },

  /* 22: But your phone has full signal. (49.6 - end) You in the dark, signal bars light up beside you; no phone floating */
  { id: 's22', t0: 49.6, t1: 70, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#020306'); scene.environment = S.env; scene.environmentIntensity = .08; scene.fog = new T.Fog('#020306', 14, 60);
    const pl = planet(4, { sun: [-.4, .1, 1], stars: true }); pl.position.set(-12, 8, -34); scene.add(pl); pl.userData.set({ burn: 1, glow: .15, spin: .8, halo: .1 });
    const bars = [1, 2, 3, 4, 5].map(i => { const m = new T.Mesh(new T.BoxGeometry(.3, .3 + i * .24, .12), new T.MeshBasicMaterial({ color: 0x46e07a, toneMapped: false })); m.position.set(-1.35 + i * .45, 3.3 + (.3 + i * .24) / 2, -.6); scene.add(m); return m; });
    const lb = K.tag(S, scene, 4.2, .8, { size: 96, fill: '#46e07a' }); lb.position.set(0, 5.5, -.6); lb.userData.set('FULL SIGNAL'); const rg = K.waveRings({ col: 0x46e07a, maxR: 2.6, n: 4, speed: .8 }); scene.add(rg);
    const pt = new T.PointLight(0x46e07a, 5, 10); pt.position.set(1.8, 2.5, 1); scene.add(pt); const rim = new T.PointLight(0x4a6aa8, 3, 14); rim.position.set(-3, 3, -2); scene.add(rim);
    const you = cast(S, scene, 'you', 0, 0, { pose: { mouth: 'grin', brow: -1, eyes: 'half', armL: -.3, armR: 2.7 } });
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 1.8, 8.6], [0, 2.1, 7.4]], look: [[0, 2.8, 0], [0, 3.0, 0]], fov: [52, 50], ease: 'io', drift: .012 }),
      update(lt, u, t) { bars.forEach((b, i) => { b.material.color.setRGB(.27, .88, .48).multiplyScalar(lt > .15 * i + .1 ? .55 : .05); }); rg.userData.at(t, [0, 1.2, .2], sstep(.1, .8, lt)); you.set({ mouth: 'grin', brow: -1, eyes: 'half', armR: 2.7, armL: -.3, ...breathe(t, .6) }); this.post = { bloom: .6, sat: 1, vig: .65 }; } };
  } },
];
