// What if you could control lightning: shot list. Times are word boundaries of the recorded narration (phrases.json).
import { THREE, rig, makeChar, ease, clamp, lerp, sstep, rng } from '/lib/core.js';
import * as E from '/lib/env.js';
import * as F from '/lib/fx.js';
import { stormWorld } from '/lib/worlds.js';
import * as P from '/lib/props.js';
import * as A from '/lib/atoms.js';
import { planet } from '/lib/planet.js';
import { farmland } from '/lib/farm.js';
const T = THREE;
/* the film is authored on the recorded voice's timeline (seconds below); tools/retime.py slows the voice and adds sentence pauses,
   then _work/timemap.json maps new -> old time and the stage runs the film through `warp` */
const TM = await fetch(new URL('./_work/timemap.json', import.meta.url)).then(r => r.ok ? r.json() : null).catch(() => null);
const lin = (x, xs, ys) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[ys.length - 1] + (x - xs[xs.length - 1]); };
export const warp = TM ? t => lin(t, TM.new, TM.old) : undefined;
export const DURATION = TM ? TM.duration : 34.3;

/** put a cast member into a scene and register it (auto-billboard) */
const cast = (S, scene, kind, x, z, o = {}) => { const c = makeChar(kind, o.h || 1.8); c.set(o.pose || {}); c.obj.position.set(x, o.y || 0, z); scene.add(c.obj); S.reg(c); return c; };
const breathe = (t, k = 1) => ({ bob: Math.sin(t * 2.2) * 2 * k });


/** keep a group (labels, bars) fixed in front of the camera: wraps a rig function */
const hudCam = (RG, group, d = 6) => (u, cam, t) => { RG(u, cam, t); cam.updateMatrixWorld(); group.position.copy(cam.position).addScaledVector(new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), d); group.quaternion.copy(cam.quaternion); };
/** n bolts at seeded places over `span` seconds (a storm that keeps growing) */
const swarm = (n, span, seed, { xr = 45, zr = [-25, -60], y0 = 70, d = .28, w = .16 } = {}) => { const R = rng(seed); return Array.from({ length: n }, (_, i) => { const x = (R() - .5) * xr * 2, z = zr[0] + R() * (zr[1] - zr[0]); return { t0: R() * span, from: [x + (R() - .5) * 8, y0, z], to: [x, 0, z], seed: 100 + i, w, d, fd: .2, amp: .06, branches: 3 }; }); };
/** a tall transmission tower with cross arms */
const tower = (h = 9) => { const g = new T.Group(), m = new T.MeshStandardMaterial({ color: '#55606e', roughness: .5, metalness: .7 });
  for (const [x, z] of [[-.7, -.7], [.7, -.7], [-.7, .7], [.7, .7]]) { const l = new T.Mesh(new T.CylinderGeometry(.04, .09, h, 6), m); l.position.set(x * .55, h / 2, z * .55); l.rotation.set(z * .06, 0, -x * .06); g.add(l); }
  for (const [y, w] of [[h * .55, 3.4], [h * .75, 2.8], [h * .92, 2.0]]) { const a = new T.Mesh(new T.BoxGeometry(w, .12, .12), m); a.position.y = y; g.add(a); } g.userData.tips = [[-1.7, h * .55], [1.7, h * .55], [-1.4, h * .75], [1.4, h * .75], [-1, h * .92], [1, h * .92]]; return g; };

export const shots = [
  /* 1: What if you could control lightning. (0 - 1.93) tilt down from the storm onto You, a bolt answers the raised hand */
  { id: 's01', t0: 0, t1: 1.93, build(S) {
    const w = stormWorld(S, { strikes: [{ t0: .85, from: [.3, 40, -4], to: [.36, 1.95, 0], seed: 4, w: .06 }] });
    const you = cast(S, w.scene, 'you', 0, 0, { pose: { mouth: 'o', eyes: 'wide', brow: -1, armR: 2.7, armL: -.3 } });
    const sp = F.sparks(140, { speed: 3.5, size: .07 }); w.scene.add(sp);
    const gl = F.glow(0xbfe0ff, 3, [.36, 1.85, .1], 0); w.scene.add(gl);
    return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[1.6, 1.0, 7.2], [.7, 1.5, 4.4]], look: [[0, 10, -8], [.1, 1.55, 0]], fov: [58, 38], ease: 'io', drift: .02 }),
      update(lt, u, t) { w.update(lt, [0, 0, 0]); sp.userData.at(lt, .85, [.36, 1.9, 0]); gl.material.opacity = F.strike(lt, .85) * 1.2;
        you.set({ mouth: lt > .85 ? 'grin' : 'o', eyes: 'wide', brow: -1, armR: 2.7 + Math.sin(lt * 9) * .05, armL: -.3, ...breathe(t) }); this.post = { bloom: .45 + w.f * .6, flash: w.f * .1, sat: .85, tint: [.9, .95, 1.1], vig: .5 }; } };
  } },

  /* 2: You would charge your phone in a storm. (1.93 - 3.43) macro: the bolt hits the phone, the battery fills */
  { id: 's02', t0: 1.93, t1: 3.43, build(S) {
    const w = stormWorld(S, { strikes: [{ t0: .3, from: [1.2, 30, -3], to: [.15, 1.78, .55], seed: 9, w: .035, d: .5 }] });
    const ph = P.phone(.8); ph.position.set(.15, 1.4, .5); ph.rotation.set(.1, -.35, .12); w.scene.add(ph);
    const you = cast(S, w.scene, 'you', -.9, -1.4, { h: 2.4, pose: { mouth: 'grin', eyes: 'wide', armR: 2.7 } });
    const sp = F.sparks(90, { speed: 2.2, size: .045, col: 0xfff08a }); w.scene.add(sp); const gl = F.glow(0xa8d4ff, 2.6, [.15, 1.5, .6], 0); w.scene.add(gl);
    return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[1.5, 1.35, 3.4], [.55, 1.5, 2.2]], look: [[.1, 1.5, .5], [.15, 1.45, .5]], fov: [42, 32], ease: 'out', drift: .012 }),
      update(lt, u, t) { w.update(lt); const pct = lt < .35 ? 12 : lerp(12, 100, ease.out(clamp((lt - .35) / .9))); ph.userData.set(pct, lt > .3 && pct < 100);
        ph.position.y = 1.4 + Math.sin(t * 3) * .01; sp.userData.at(lt, .3, [.15, 1.78, .55]); gl.material.opacity = F.strike(lt, .3, .7) * 1.3;
        you.set({ mouth: 'grin', eyes: 'wide', armR: 2.7, ...breathe(t) }); this.post = { bloom: .4 + w.f * .6, flash: w.f * .08, sat: .9, tint: [.95, .97, 1.05], vig: .5 }; } };
  } },

  /* 3: You would zap your friend and laugh. (3.43 - 4.87) */
  { id: 's03', t0: 3.43, t1: 4.87, build(S) {
    const w = stormWorld(S, { ground: 'road', strikes: [{ t0: .5, from: [.9, 36, -3], to: [.55, 1.9, 0], seed: 13, w: .06 }] });
    const fr = cast(S, w.scene, 'friend', .55, 0, { pose: { mouth: 'smile', armL: .3, armR: -.3 } });
    const you = cast(S, w.scene, 'you', -1.0, .3, { pose: { mouth: 'grin', armL: -2.0, armR: 1.1 } });
    const sp = F.sparks(160, { speed: 4, size: .06 }); w.scene.add(sp); const sm = F.fire(10, { w: .5, h: 1.6, hot: 0x555555, cool: 0x333333 }); sm.position.set(.55, 1.6, 0); w.scene.add(sm);
    return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[0, 1.8, 9.5], [.3, 1.5, 5.2]], look: [[0, 1.2, 0], [-.2, 1.2, 0]], fov: [56, 36], ease: 'out', drift: .02 }),
      update(lt, u, t) { w.update(lt); const h = lt > .5, q = lt - .5;
        fr.set(h ? { mouth: 'scream', eyes: 'wide', brow: 1, armL: 2.7 + Math.sin(q * 40) * .3, armR: -2.7 + Math.sin(q * 40) * .3, sweat: true, lean: Math.sin(q * 38) * .5, face: '#aaa', face2: '#888', face3: '#666' } : { mouth: 'smile', armL: .3, armR: -.3, ...breathe(t) });
        fr.mat.color.set(h ? (q < .12 ? 0xffffff : 0x4a4a4a) : 0xffffff); fr.obj.position.y = h ? Math.max(0, Math.sin(Math.min(q * 5, Math.PI)) * .5) : 0; sm.userData.at(t, h ? clamp(q * 2) : 0);
        you.set({ mouth: 'grin', armL: -2.0 + Math.sin(t * 14) * .08, armR: 1.1, bob: Math.sin(t * 18) * 3 }); sp.userData.at(lt, .5, [.55, 1.8, 0]); this.post = { bloom: .4 + w.f * .6, flash: w.f * .12, sat: .85, vig: .5 }; } };
  } },

  /* 4: You would light the grill without matches. (4.87 - 6.47) */
  { id: 's04', t0: 4.87, t1: 6.47, build(S) {
    const w = stormWorld(S, { strikes: [{ t0: .35, from: [.4, 34, -2], to: [0, 1.05, 0], seed: 21, w: .05 }] });
    const gr = P.grill(1); w.scene.add(gr); const fi = F.fire(20, { w: .55, h: 1.1 }); fi.position.set(0, .8, 0); w.scene.add(fi);
    const you = cast(S, w.scene, 'you', -1.4, -.6, { pose: { mouth: 'grin', armR: 1.3, armL: -.4 } });
    const sp = F.sparks(160, { speed: 4.5, size: .06 }); w.scene.add(sp); const fl = new T.PointLight(0xff7a20, 0, 14); fl.position.set(0, 1.2, .8); w.scene.add(fl);
    return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[3.4, 1.2, 3.8], [.4, 1.7, 4.6], [-3.2, 1.3, 3.6]], look: [[0, 1.0, 0], [0, 1.1, 0], [0, 1.1, 0]], fov: [42, 36], ease: 'io', drift: .02 }),
      update(lt, u, t) { w.update(lt); const k = clamp((lt - .35) / .5); gr.userData.coals(ease.out(k)); fi.userData.at(t, ease.out(k)); fl.intensity = k * 14 * (.85 + Math.sin(t * 17) * .15);
        sp.userData.at(lt, .35, [0, 1.05, 0]); you.set({ mouth: lt > .4 ? 'grin' : 'smile', armR: 1.3 + Math.sin(t * 8) * .1, armL: -.4, ...breathe(t) }); this.post = { bloom: .35 + w.f * .5 + k * .05, flash: w.f * .1, sat: .9, vig: .5 }; } };
  } },

  /* 5: You are thinking so low. (6.47 - 8.22) crane up: tiny You under towering clouds */
  { id: 's05', t0: 6.47, t1: 8.22, build(S) {
    const w = stormWorld(S, { strikes: [{ t0: 1.2, from: [-14, 60, -50], to: [-10, 2, -42], seed: 33, w: .5, d: .6, amp: .06, branches: 7 }] });
    const you = cast(S, w.scene, 'you', 0, 0, { pose: { mouth: 'sad', brow: 1, eyes: 'dot', lean: .5, armL: .05, armR: -.05 } });
    return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[.3, 1.4, 2.6], [.6, 3, 6.5], [1.5, 14, 22]], look: [[0, 1.4, 0], [0, 2.3, 0], [0, 17, -30]], fov: [40, 48], ease: 'io', drift: .015 }),
      update(lt, u, t) { w.update(lt, [0, 0, 0]); you.set({ mouth: 'sad', brow: 1, lean: .5, bob: Math.sin(t * 1.4) * 2 }); this.post = { bloom: .4 + w.f * .6, flash: w.f * .1, sat: .8, tint: [.9, .95, 1.08], vig: .55 }; } };
  } },
/* ---------------- the science ---------------- */
  /* 6: One bolt is three hundred million volts. (8.22 - 10.19) descend along a giant bolt through the cloud deck */
  { id: 's06', t0: 8.22, t1: 10.19, build(S) {
    const w = stormWorld(S, { strikes: [{ t0: .1, d: 1.9, fd: 1.9, from: [0, 90, -8], to: [0, 0, -8], seed: 41, w: .22, amp: .05, branches: 9 }] });
    const R = rng(8); for (let i = 0; i < 30; i++) { const c = E.cloud((R() - .5) * 40, 6 + R() * 60, -2 + R() * 12, 14 + R() * 18, .55); c.material.color.set(0x242b3d); w.scene.add(c); }
    const lb = F.label(2.5, .62, { size: 74, fill: '#ffe14a' }); w.scene.add(lb);
    const rg = rig({ pos: [[4, 62, 7], [3, 30, 7], [3.2, 8, 7]], look: [[0, 56, -8], [0, 24, -8], [0, 6, -8]], fov: [52, 46], ease: 'io', drift: .03 });
    return { scene: w.scene, post: {}, chars: [], cam: (u, cam, t) => { rg(u, cam, t); cam.updateMatrixWorld(); const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), r = new T.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new T.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); lb.position.copy(cam.position).addScaledVector(f, 5).addScaledVector(r, 0).addScaledVector(up, -1.9); lb.quaternion.copy(cam.quaternion); },
      update(lt, u, t) { w.update(lt, [0, 0, 0]); const v = Math.round(300e6 * ease.out(clamp(lt / 1.4))); lb.userData.set(F.fmt(v) + ' V'); this.post = { bloom: .6 + w.f * .5, flash: w.f * .05, sat: .9, tint: [.9, .95, 1.1], vig: .55, ca: .004 }; } };
  } },

  /* 7: thirty thousand degrees, five times hotter than the sun's surface (10.19 - 14.28) two bars climb: sun 5,500 vs bolt 30,000 */
  { id: 's07', t0: 10.19, t1: 14.28, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#080b16'); scene.environment = S.env; scene.environmentIntensity = .3; scene.fog = new T.Fog('#080b16', 25, 70);
    E.lights(scene, { sun: [-6, 14, 10], sunCol: 0xcfd8ff, sunI: 1.4, sky: 0x4a5b88, ground: 0x10131c, hemiI: .5, shadow: 14 });
    const fl = new T.Mesh(new T.PlaneGeometry(80, 80), new T.MeshStandardMaterial({ color: '#10141f', roughness: .35, metalness: .4 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
    const mkBar = (x, col, em) => { const b = new T.Mesh(new T.BoxGeometry(1.5, 1, 1.5), new T.MeshStandardMaterial({ color: col, emissive: new T.Color(col), emissiveIntensity: em, roughness: .4 })); b.position.x = x; scene.add(b); return b; };
    const sunBar = mkBar(-2.2, '#ff8a2a', .6), boltBar = mkBar(2.2, '#5a9ad8', .5);
    const sunBall = new T.Mesh(new T.SphereGeometry(1.0, 32, 20), new T.MeshBasicMaterial({ color: 0xffb040, toneMapped: false })); scene.add(sunBall); const sg = F.glow(0xff9a30, 3.4, [0, 0, 0], .6); scene.add(sg);
    const bl = F.bolt([2.2, 12, 0], [2.2, 0, 0], { seed: 5, w: .05 }); scene.add(bl); const bg = F.glow(0x9cc8ff, 2, [2.2, 0, 0], .6); scene.add(bg);
    const l1 = F.label(2.6, .7, { size: 86, fill: '#ffb040' }), l2 = F.label(2.8, .7, { size: 86, fill: '#9cd0ff' }), l3 = F.label(3.4, .9, { size: 110, fill: '#fff' }); scene.add(l1, l2, l3);
    const you = cast(S, scene, 'you', -3.6, 2.2, { pose: { mouth: 'o', eyes: 'wide', brow: 1 } });
    const lab = [l1, l2, l3], RG = rig({ pos: [[0, 2.2, 21], [.2, 5, 19], [.2, 8, 17]], look: [[0, 2, 0], [0, 4, 0], [0, 6.5, 0]], fov: [46, 52], ease: 'io', drift: .02 });
    return { scene, post: {}, chars: [], cam: (u, cam, t) => { RG(u, cam, t); cam.updateMatrixWorld(); lab.forEach(l => l.quaternion.copy(cam.quaternion)); },
      update(lt, u, t) { const q = ease.out(clamp(lt / 1.5)), q2 = ease.out(clamp((lt - .5) / 2.2)), hs = 1 + 5.5 * q * (5500 / 30000) * 5.45, hb = 1 + 5.5 * q2 * 5.45;
        // the sun bar tops out at 5,500 (its share of the 30,000 bar)
        const hS = Math.max(.05, 5.8 * q * (5500 / 30000)), hB = Math.max(.05, 5.8 * q2 * 1.0 * 1.0); sunBar.scale.y = hS; sunBar.position.y = hS / 2; boltBar.scale.y = hB; boltBar.position.y = hB / 2;
        sunBall.position.set(-2.2, hS + 1.3, 0); sg.position.copy(sunBall.position); bl.userData.set(.6 + .4 * Math.abs(Math.sin(t * 30))); bl.position.y = hB; bg.position.set(2.2, hB + .2, 0);
        l1.position.set(-2.2, hS + 2.6, .8); l1.userData.set(F.fmt(5500 * q) + '°C'); l2.position.set(2.2, Math.max(.9, hB * .5), 1.0); l2.userData.set(F.fmt(30000 * q2) + '°C');
        l3.position.set(-.6, 7.8, 1); l3.scale.setScalar(lt > 2.5 ? .6 + .4 * ease.out(clamp((lt - 2.5) / .25)) : 0.001); l3.userData.set('5× HOTTER', '#ffe14a');
        you.set({ mouth: lt > 2.4 ? 'scream' : 'o', eyes: 'wide', brow: 1, sweat: lt > 2.4, ...breathe(t) }); this.post = { bloom: .32, sat: 1.05, vig: .5, flash: lt > 2.5 && lt < 2.62 ? .12 : 0 }; } };
  } },

  /* 8a: It melts sand into glass. (14.28 - 14.78) a bolt hits the dunes */
  { id: 's08a', t0: 14.28, t1: 14.78, build(S) {
    const w = stormWorld(S, { ground: 'sand', groundTint: 0x8a6c40, strikes: [{ t0: .12, from: [.5, 40, -4], to: [0, 0, 0], seed: 52, w: .07, d: .4 }], fog: '#4a4036' });
    const sp = F.sparks(220, { speed: 5, size: .07, col: 0xffc060 }); w.scene.add(sp); const gl = F.glow(0xffc070, 4, [0, .3, 0], 0); w.scene.add(gl);
    return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[4, 1.2, 6], [2.2, .9, 3.6]], look: [[0, .8, 0], [0, .3, 0]], fov: [50, 40], ease: 'out', drift: .02 }),
      update(lt, u, t) { w.update(lt); sp.userData.at(lt, .12, [0, .1, 0]); gl.material.opacity = F.strike(lt, .12, .5) * .6; this.post = { bloom: .35 + w.f * .4, flash: w.f * .1, sat: .95, tint: [1.05, 1, .92], vig: .5 }; } };
  } },
  /* 8b: ...into glass: cross-section, a glassy root grows under the sand */
  { id: 's08b', t0: 14.78, t1: 15.52, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#2a1c12'); scene.fog = new T.Fog('#2a1c12', 8, 30); scene.environment = S.env;
    E.lights(scene, { sun: [4, 8, 8], sunCol: 0xffd0a0, sunI: 1.2, sky: 0xc09060, ground: 0x30200f, hemiI: .6, shadow: 8 });
    const R = rng(3), grains = new T.InstancedMesh(new T.SphereGeometry(.028, 6, 5), new T.MeshStandardMaterial({ color: '#8a6c40', roughness: 1 }), 2500), m4 = new T.Matrix4();
    for (let i = 0; i < 2500; i++) { m4.compose(new T.Vector3((R() - .5) * 9, 1.2 - R() * 7, -1 - R() * 3), new T.Quaternion(), new T.Vector3(.6 + R(), .6 + R(), .6 + R())); grains.setMatrixAt(i, m4); } scene.add(grains);
    const pts = []; let x = 0, z = 0; for (let i = 0; i <= 30; i++) { x += (R() - .5) * .18; z += (R() - .5) * .08; pts.push(new T.Vector3(x, 1.1 - i * .17, z - .2)); }
    const tubes = [pts], mk = (p0, dir, len) => { const q = [p0.clone()]; let cur = p0.clone(); for (let i = 0; i < 9; i++) { cur = cur.clone().add(new T.Vector3(dir * (.14 + R() * .1), -.05 - R() * .12, (R() - .5) * .04)); q.push(cur); } return q; };
    for (let b = 0; b < 5; b++) tubes.push(mk(pts[4 + b * 5], b % 2 ? 1 : -1));
    const gm = new T.MeshPhysicalMaterial({ color: '#7fd0a8', roughness: .1, transmission: 0, transparent: true, opacity: .92, emissive: new T.Color('#ff5a10'), emissiveIntensity: .9, clearcoat: 1 });
    const meshes = tubes.map((q, i) => { const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(q), 60, i ? .035 : .07, 8), gm); scene.add(m); return m; });
    const gl = F.glow(0xff8a2a, 2.4, [0, 1.1, 0], .35); scene.add(gl);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[2.6, -.8, 8.5], [.8, -2.0, 6]], look: [[0, -1.6, 0], [0, -2.3, 0]], fov: [44, 36], ease: 'out', drift: .015 }),
      update(lt, u, t) { const k = ease.out(clamp(lt / .5)); meshes.forEach(m => { const n = m.geometry.index.count; m.geometry.setDrawRange(0, Math.floor(n * k / 3) * 3); }); gm.emissiveIntensity = lerp(1.0, .1, sstep(.2, .75, lt)); gm.color.set(lerp(0, 1, 1) ? '#cfeee0' : '#cfeee0'); gl.material.opacity = (1 - u) * .35; this.post = { bloom: .3, sat: 1, vig: .5 }; } };
  } },

  /* 9: It makes antimatter. (15.52 - 16.36) a flash in the void, an electron and a positron spiral away */
  { id: 's09', t0: 15.52, t1: 16.36, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#03040a'); scene.environment = S.env; scene.environmentIntensity = .1;
    const track = (sg, col) => { const pts = []; for (let i = 0; i <= 90; i++) { const a = i / 90, r = .2 + a * 1.6, ang = a * 14 * sg; pts.push(new T.Vector3(Math.sin(ang) * r * .55, a * 3.4 * sg, Math.cos(ang) * r * .55)); }
      const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 200, .045, 8), new T.MeshBasicMaterial({ color: col, toneMapped: false })); scene.add(m); const h = F.glow(col, 1.3, [0, 0, 0], 1); scene.add(h); return { m, h, pts }; };
    const ele = track(-1, 0x4a8bff), pos = track(1, 0xff4a4a), fl = F.glow(0xffffff, 6, [0, 0, 0], 1); scene.add(fl);
    const l = F.label(3.0, .7, { size: 80, fill: '#ff7a7a' }); l.position.set(0, 4.6, 0); scene.add(l); l.userData.set('ANTIMATTER'); const lp = F.label(1.4, .5, { size: 70, fill: '#ff7a7a' }), le = F.label(1.4, .5, { size: 70, fill: '#7aa8ff' }); scene.add(lp, le); lp.userData.set('positron'); le.userData.set('electron');
    const RG = rig({ pos: [[-1.6, 0, 9.5], [1.4, 0, 8]], look: [[0, .4, 0], [0, .2, 0]], fov: [52, 46], ease: 'io', drift: .02 });
    return { scene, post: {}, chars: [], cam: (u, cam, t) => { RG(u, cam, t); cam.updateMatrixWorld(); [l, lp, le].forEach(x => x.quaternion.copy(cam.quaternion)); },
      update(lt, u, t) { const k = ease.out(clamp(lt / .55)); for (const tr of [ele, pos]) { const n = tr.m.geometry.index.count; tr.m.geometry.setDrawRange(0, Math.floor(n * k / 3) * 3); tr.h.position.copy(tr.pts[Math.min(90, Math.floor(k * 90))]); }
        fl.material.opacity = Math.max(0, 1 - lt / .22); fl.scale.setScalar(2 + lt * 14); lp.position.copy(pos.h.position).add(new T.Vector3(.2, .8, 0)); le.position.copy(ele.h.position).add(new T.Vector3(-.2, .8, 0)); lp.visible = le.visible = k > .6; this.post = { bloom: .9, flash: Math.max(0, .25 - lt), sat: 1.1, vig: .6, ca: .006 }; } };
  } },

  /* 10: It rips the air apart, and the nitrogen becomes plant food. (16.36 - 18.82) fly through the air; the bolt splits N2 and the atoms bond to oxygen */
  { id: 's10', t0: 16.36, t1: 18.82, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#050912'); scene.fog = new T.Fog('#050912', 8, 24); scene.environment = S.env; scene.environmentIntensity = .5;
    E.lights(scene, { sun: [3, 8, 6], sunCol: 0xcfe0ff, sunI: 1.6, sky: 0x6a88c8, ground: 0x101828, hemiI: .8, shadow: 8 });
    const air = A.air(260, [11, 7.5, 9]); scene.add(air);
    const bl = F.bolt([.4, 7, -.5], [-.2, -7, .5], { seed: 14, w: .09, amp: .05, branches: 4 }); scene.add(bl); const gl = F.glow(0xaad0ff, 10, [0, 0, 0], 0); scene.add(gl);
    const lg = [F.label(1.35, .5, { size: 74, fill: '#7aa8ff' }), F.label(1.35, .5, { size: 74, fill: '#ff8a8a' }), F.label(2.7, .6, { size: 74, fill: '#9cff8a' })]; scene.add(...lg);
    lg[0].userData.set('N₂  78%'); lg[1].userData.set('O₂  21%'); lg[2].userData.set('NO → PLANT FOOD');
    const RG = rig({ pos: [[-2.6, 1.2, 8.5], [-.8, .4, 5.2], [1.2, -.2, 3.8]], look: [[0, 0, 0], [0, 0, 0], [0, 0, -1]], fov: [48, 44], ease: 'io', drift: .03 });
    return { scene, post: {}, chars: [], cam: (u, cam, t) => { RG(u, cam, t); cam.updateMatrixWorld(); const r = new T.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new T.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
        lg.forEach((l, i) => { l.position.copy(cam.position).addScaledVector(f, 6).addScaledVector(r, i === 0 ? -.75 : i === 1 ? .75 : 0).addScaledVector(up, i < 2 ? 2.55 : -2.6); l.quaternion.copy(cam.quaternion); }); },
      update(lt, u, t) { const sp = clamp((lt - .5) / 1.3); air.userData.at(t, sp); bl.userData.set(F.strike(lt, .5, .5)); gl.material.opacity = F.strike(lt, .5, .45) * .9; lg[2].visible = lt > 1.5; this.post = { bloom: .55 + F.flash(lt, .5, .6) * .8, flash: F.flash(lt, .5, .3) * .12, sat: 1.1, vig: .55, ca: .003 }; } };
  } },

  /* 11: You could make fertilizer from nothing but sky. (18.82 - 20.54) dive from the clouds down onto the farms as the crops green */
  { id: 's11', t0: 18.82, t1: 20.54, build(S) {
    const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .5; scene.fog = new T.Fog('#e9c9a0', 40, 260);
    E.sky(scene, { top: '#35508c', mid: '#e0a878', bot: '#ffd9a0' }); scene.add(E.sunGlow([-120, 30, -80], 0xffd890, 90));
    E.lights(scene, { sun: [-30, 22, -20], sunCol: 0xffd9a0, sunI: 2.6, sky: 0xb8c8ff, ground: 0x7a6a4a, hemiI: .9, shadow: 60 });
    const R = rng(2); for (let i = 0; i < 34; i++) { const c = E.cloud((R() - .5) * 220, 44 + R() * 10, (R() - .5) * 200, 50 + R() * 40, .9); scene.add(c); }
    const farm = farmland(scene, { size: 150, cells: 8, grown: 0 }); const gr = F.rain(900, [60, 70, 60], { speed: 26, col: 0x9cff8a, op: .6, slant: .02 }); scene.add(gr);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 62, 40], [8, 20, 26], [14, 5.5, 14]], look: [[0, 30, 0], [4, 4, 0], [0, 4.5, -10]], fov: [62, 50], ease: 'io', drift: .03 }),
      update(lt, u, t) { gr.userData.at(t, [0, 0, 0]); farm.userData.grow(u * 1.1 - .05); this.post = { bloom: .45, sat: 1.15, tint: [1.03, 1, .95], vig: .45 }; } };
  } },

/* ---------------- power ---------------- */
  /* 12a: Now you want power. (20.54 - 21.36) a bolt hits a power line, You looks up smug */
  { id: 's12a', t0: 20.54, t1: 21.36, build(S) {
    const w = stormWorld(S, { strikes: [{ t0: .22, from: [-2, 46, -9], to: [-1.7, 5.4, -8], seed: 61, w: .08, d: .45 }] });
    const tw = [-9, 0, 9].map(x => { const g = tower(9); g.position.set(x, 0, -8); w.scene.add(g); return g; });
    const wm = new T.LineBasicMaterial({ color: 0x20242c }); for (let i = 0; i < 2; i++) for (const [a, b] of [[0, 1], [1, 2]]) for (const k of tw[a].userData.tips.keys()) { const p = tw[a].userData.tips[k], q = tw[b].userData.tips[k], pts = []; for (let s = 0; s <= 20; s++) { const f = s / 20; pts.push(new T.Vector3(lerp(tw[a].position.x + p[0], tw[b].position.x + q[0], f), lerp(p[1], q[1], f) - Math.sin(f * Math.PI) * .9, -8)); } w.scene.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), wm)); break; }
    const you = cast(S, w.scene, 'you', 1.2, 0, { pose: { mouth: 'smile', brow: -1 } }); const sp = F.sparks(120, { speed: 4, size: .06 }); w.scene.add(sp);
    return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[3.5, 1.1, 6.8], [.6, 1.7, 3.8]], look: [[0, 6, -8], [0, 2.3, 0]], fov: [56, 40], ease: 'io', drift: .02 }),
      update(lt, u, t) { w.update(lt); sp.userData.at(lt, .22, [-1.7, 5.3, -8]); you.set({ mouth: 'smile', brow: -1, eyes: 'half', armL: -.3, armR: .3, ...breathe(t) }); this.post = { bloom: .45 + w.f * .5, flash: w.f * .08, sat: .9, vig: .5 }; } };
  } },
  /* 12b: But every bolt on Earth makes less than two percent of the world's electricity. (21.36 - 24.34) night Earth, a thin bar */
  { id: 's12b', t0: 21.36, t1: 24.34, build(S) {
    const scene = new T.Scene(); const pl = planet(6, { sun: [-1, .3, -.2] }); scene.add(pl);
    const R = rng(12), flashes = Array.from({ length: 16 }, () => { const la = (R() - .5) * 2.2, lo = R() * 6.28; return { p: new T.Vector3(Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)).multiplyScalar(6.05), g: F.glow(0xaad0ff, .7, [0, 0, 0], 0), per: .5 + R() * .9, ph: R() }; }); flashes.forEach(f => scene.add(f.g));
    const hud = new T.Group(); scene.add(hud);
    const l1 = F.label(2.7, .55, { size: 56, fill: '#ffffff' }), l2 = F.label(1.4, .4, { size: 80, fill: '#ffe14a' }); l1.position.set(0, -2.15, 0); l2.position.set(1.0, -2.95, 0); l1.userData.set('WORLD ELECTRICITY'); l2.userData.set('< 2%'); hud.add(l1, l2);
    const trk = new T.Mesh(new T.PlaneGeometry(2.6, .22), new T.MeshBasicMaterial({ color: 0x2c3a52 })); trk.position.set(0, -2.6, 0); hud.add(trk);
    const full = new T.Mesh(new T.PlaneGeometry(2.6, .22), new T.MeshBasicMaterial({ color: 0x46e07a })); full.position.set(0, -2.6, .001); hud.add(full);
    const fl = new T.Mesh(new T.PlaneGeometry(2.6 * .02, .3), new T.MeshBasicMaterial({ color: 0xffe14a })); fl.position.set(-1.3 + 2.6 * .01, -2.6, .002); hud.add(fl);
    return { scene, post: {}, chars: [], cam: hudCam(rig({ pos: [[2, 3, 17], [.5, 1.4, 21]], look: [[0, 0, 0], [0, 0, 0]], fov: [44, 40], ease: 'io', drift: .015 }), hud, 7),
      update(lt, u, t) { pl.userData.set({ burn: 0, lights: 1.3, spin: .5 + t * .06 }); flashes.forEach(f => { const q = ((t / f.per) + f.ph) % 1; f.g.position.copy(f.p); f.g.material.opacity = q < .1 ? 1 : 0; f.g.scale.setScalar(.5 + (q < .1 ? q * 6 : 0)); });
        const k = sstep(.5, 1.1, lt); full.scale.x = 1 - ease.out(clamp((lt - 1.1) / .5)) * .98; full.position.x = -1.3 + 1.3 * full.scale.x; hud.visible = lt > .4; l2.visible = lt > 1.7; hud.scale.setScalar(.5 + .5 * k); this.post = { bloom: .5, sat: 1.1, vig: .5 }; } };
  } },

  /* ---------------- escalation ---------------- */
  /* 13a: Not enough. (24.34 - 24.82) */
  { id: 's13a', t0: 24.34, t1: 24.82, build(S) {
    const w = stormWorld(S, { strikes: [{ t0: .1, from: [2, 40, -6], to: [1.2, 0, -5], seed: 71, w: .12, d: .3 }, { t0: .28, from: [-3, 40, -7], to: [-2.4, 0, -6], seed: 72, w: .12, d: .3 }] });
    const you = cast(S, w.scene, 'you', 0, 0, { pose: { mouth: 'scream', brow: -1, armL: -2.7, armR: 2.7 } });
    return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[.3, 1.3, 3.4], [.1, 1.5, 2.6]], look: [[0, 1.4, 0], [0, 1.5, 0]], fov: [46, 40], ease: 'out', drift: .08 }),
      update(lt, u, t) { w.update(lt); const s = Math.sin(lt * 34); you.set({ mouth: 'scream', brow: -1, armL: -2.5 + s * .4, armR: 2.5 - s * .4, legs: s * .35, bob: Math.abs(s) * 6 }); you.obj.position.y = Math.abs(s) * .08; this.post = { bloom: .5 + w.f * .6, flash: w.f * .15, sat: .9, vig: .55 }; } };
  } },
  /* 13b: So you make more bolts. (24.82 - 25.58) */
  { id: 's13b', t0: 24.82, t1: 25.58, build(S) {
    const w = stormWorld(S, { strikes: swarm(7, .6, 81) }); const you = cast(S, w.scene, 'you', 0, 0, { pose: { mouth: 'grin', brow: -1, armL: -2.7, armR: 2.7 } });
    return { scene: w.scene, post: {}, chars: [], cam: rig({ pos: [[0, 1.2, 6], [0, 3.4, 15]], look: [[0, 6, -30], [0, 9, -30]], fov: [58, 62], ease: 'io', drift: .03 }),
      update(lt, u, t) { w.update(lt); you.set({ mouth: 'grin', brow: -1, armL: -2.7, armR: 2.7, ...breathe(t) }); this.post = { bloom: .55 + w.f * .6, flash: w.f * .12, sat: .9, vig: .55 }; } };
  } },
  /* 13c: A thousand a second. (25.58 - 26.96) */
  { id: 's13c', t0: 25.58, t1: 26.96, build(S) {
    const w = stormWorld(S, { strikes: swarm(22, 1.25, 91) }); const hud = new T.Group(); w.scene.add(hud); const lb = F.label(2.6, .6, { size: 66, fill: '#ffe14a' }); hud.add(lb);
    return { scene: w.scene, post: {}, chars: [], cam: hudCam(rig({ pos: [[0, 4, 10], [0, 22, 30]], look: [[0, 9, -30], [0, 18, -40]], fov: [60, 68], ease: 'io', drift: .05 }), hud, 6),
      update(lt, u, t) { w.update(lt); lb.position.set(0, -2.2, 0); lb.userData.set(F.fmt(1000 * ease.out(clamp(lt / 1.1))) + ' / SECOND'); this.post = { bloom: .6 + w.f * .6, flash: w.f * .05, sat: .9, vig: .55, ca: .004 }; } };
  } },
  /* 14d (13d): A million. (26.96 - 27.40) */
  { id: 's13d', t0: 26.96, t1: 27.40, build(S) {
    const w = stormWorld(S, { strikes: swarm(26, .35, 101, { xr: 60, d: .2, w: .2 }), rainN: 1200 }); const hud = new T.Group(); w.scene.add(hud); const lb = F.label(2.8, .6, { size: 62, fill: '#ffb040' }); hud.add(lb);
    return { scene: w.scene, post: {}, chars: [], cam: hudCam(rig({ pos: [[0, 20, 28], [0, 28, 40]], look: [[0, 14, -40], [0, 16, -40]], fov: [70, 78], ease: 'out', drift: .1 }), hud, 6),
      update(lt, u, t) { w.update(lt); lb.position.set(0, -2.2, 0); lb.userData.set(F.fmt(1e6 * ease.out(clamp(lt / .4))) + ' / SECOND'); this.post = { bloom: .55 + w.f * .4, flash: w.f * .08, sat: .85, vig: .5, ca: .01 }; } };
  } },
  /* 13e: A billion. (27.40 - 27.90) the whole sky is lightning */
  { id: 's13e', t0: 27.40, t1: 27.90, build(S) {
    const w = stormWorld(S, { strikes: swarm(30, .45, 111, { xr: 70, d: .25, w: .28 }), rainN: 1200 }); const hud = new T.Group(); w.scene.add(hud); const lb = F.label(3.0, .6, { size: 58, fill: '#fff' }); hud.add(lb);
    return { scene: w.scene, post: {}, chars: [], cam: hudCam(rig({ pos: [[0, 30, 40], [0, 40, 56]], look: [[0, 18, -40], [0, 20, -40]], fov: [78, 90], ease: 'in', drift: .15 }), hud, 6),
      update(lt, u, t) { w.update(lt); lb.position.set(0, -2.2, 0); lb.userData.set(F.fmt(1e9 * ease.out(clamp(lt / .4))) + ' / SECOND'); this.post = { bloom: .8 + w.f * .5, flash: .05 + u * u * .7, sat: .8, vig: .4, ca: .02 }; } };
  } },

  /* ---------------- the end of the world ---------------- */
  /* 14a: The air turns to fire. (27.90 - 29.02) the farms burn, the camera climbs away */
  { id: 's14a', t0: 27.90, t1: 29.02, build(S) {
    const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .35; scene.fog = new T.Fog('#7a2a10', 30, 220);
    E.sky(scene, { top: '#240804', mid: '#a8340e', bot: '#ffa040' }); scene.add(E.sunGlow([0, 6, -150], 0xff7a20, 160));
    E.lights(scene, { sun: [-10, 20, 20], sunCol: 0xff8a40, sunI: 1.4, sky: 0xff7a3a, ground: 0x401408, hemiI: .8, shadow: 50 });
    const fm = farmland(scene, { size: 150, cells: 8, grown: 1 }); fm.updateMatrixWorld(true); fm.traverse(o => { if (o.material && o.material.color) o.material.color.multiply(new T.Color(1, .72, .55)); if (o.isMesh && o.getWorldPosition(new T.Vector3()).y > .5 && o.getWorldPosition(new T.Vector3()).z > 8) o.visible = false; });
    const R = rng(6), fires = Array.from({ length: 14 }, () => { const f = F.fire(22, { w: 4, h: 9, seed: (R() * 99) | 0 }); f.position.set((R() - .5) * 90, 0, (R() - .5) * 70 - 5); scene.add(f); return f; });
    const em = F.rain(800, [70, 50, 70], { speed: 9, col: 0xff9a3a, op: .8, slant: -.2 }); scene.add(em); const lt = new T.PointLight(0xff6a20, 600, 160); lt.position.set(0, 20, 0); scene.add(lt);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 5, 36], [0, 34, 70]], look: [[0, 6, 0], [0, 0, -10]], fov: [58, 66], ease: 'io', drift: .05 }),
      update(lt2, u, t) { fires.forEach(f => f.userData.at(t, 1)); em.userData.at(t, [0, 0, 0]); this.post = { bloom: .8, sat: 1.1, tint: [1.08, .96, .86], vig: .5, ca: .004 }; } };
  } },
  /* 14b: The oceans boil. (29.02 - 29.80) */
  { id: 's14b', t0: 29.02, t1: 29.80, build(S) {
    const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .12; scene.fog = new T.Fog('#7a2a10', 260, 900);
    E.sky(scene, { top: '#240804', mid: '#b03a10', bot: '#ffb050' }); scene.add(E.sunGlow([0, 8, -150], 0xff8030, 120));
    E.lights(scene, { sun: [-20, 24, 20], sunCol: 0xff9050, sunI: 1.6, sky: 0xff8a50, ground: 0x30100a, hemiI: .8, shadow: 30 });
    const geo = new T.PlaneGeometry(320, 320, 90, 90); geo.rotateX(-Math.PI / 2); geo.setAttribute('color', new T.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    const sea = new T.Mesh(geo, new T.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: .2, metalness: .4, emissive: new T.Color('#ff3a08'), emissiveIntensity: 0 })); scene.add(sea);
    const base = geo.attributes.position.array.slice(); const R = rng(3), bub = Array.from({ length: 300 }, () => ({ x: (R() - .5) * 90, z: -R() * 70 + 22, ph: R(), sp: .7 + R() * 1.2 }));
    const inst = new T.InstancedMesh(new T.SphereGeometry(.34, 10, 8), new T.MeshBasicMaterial({ color: 0xfff6f0, transparent: true, opacity: .75 }), bub.length); scene.add(inst); const m4 = new T.Matrix4();
    const steam = []; for (let i = 0; i < 14; i++) { const c = E.cloud((R() - .5) * 120, 6 + R() * 6, -R() * 90 - 20, 18 + R() * 16, .2); c.material.color.set(0xffd8c0); scene.add(c); steam.push([c, R()]); }
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 3, 30], [0, 24, 64]], look: [[0, 3, -10], [0, 4, -20]], fov: [60, 70], ease: 'io', drift: .06 }),
      update(lt, u, t) { const a = geo.attributes.position; for (let i = 0; i < a.count; i++) { const x = base[i * 3], z = base[i * 3 + 2]; a.setY(i, Math.sin(x * .25 + t * 3) * .5 + Math.sin(z * .3 - t * 2.4) * .4 + Math.sin((x + z) * .6 + t * 5) * .15); } const ca = geo.attributes.color; for (let i = 0; i < a.count; i++) { const h = clamp((a.getY(i) + .9) / 1.8), x = a.getX(i), z = a.getZ(i), hot = clamp(u * 1.2 - Math.abs(Math.sin(x * .09 + z * .07 + t * .4)) * .5); ca.setXYZ(i, lerp(.02, .3, h * h * h) + hot * .55, lerp(.14, .38, h * h * h) + hot * .08, lerp(.2, .4, h * h * h) - hot * .1); } ca.needsUpdate = true; a.needsUpdate = true; geo.computeVertexNormals(); sea.material.emissiveIntensity = u * .35;
        bub.forEach((b, i) => { const q = (t * b.sp * .8 + b.ph) % 1; m4.compose(new T.Vector3(b.x, .2 + q * 1.2, b.z), new T.Quaternion(), new T.Vector3(1 - q * .6 + .2, 1 - q * .6 + .2, 1 - q * .6 + .2)); inst.setMatrixAt(i, m4); }); inst.instanceMatrix.needsUpdate = true; steam.forEach(([c, p]) => { c.position.y = 4 + ((t * 2 + p * 9) % 9) + p * 4; c.material.opacity = .22 * (1 - ((t * 2 + p * 9) % 9) / 9); });
        this.post = { bloom: .6, sat: 1.05, tint: [1.08, .96, .86], vig: .5 }; } };
  } },
  /* 14c: Earth glows like a coal. (29.80 - 31.36) pull out from the surface to the whole planet, charring and glowing */
  { id: 's14c', t0: 29.80, t1: 31.36, build(S) {
    const scene = new T.Scene(); const pl = planet(6, { sun: [.9, .35, .8] }); scene.add(pl);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 2.2, 10.2], [0, 1.2, 15], [0, .5, 26]], look: [[0, 1.6, 4], [0, .4, 0], [0, 0, 0]], fov: [62, 46], ease: 'io', drift: .02 }),
      update(lt, u, t) { const k = ease.io(u); pl.userData.set({ burn: lerp(.25, 1, k), glow: lerp(.15, 1.25, k), spin: 1.2 + t * .1 }); this.post = { bloom: .7 + k * .5, sat: 1.05, vig: .5 }; } };
  } },
  /* 15: The planet is dead. (31.36 - 32.34) */
  { id: 's15', t0: 31.36, t1: 32.34, build(S) {
    const scene = new T.Scene(); const pl = planet(6, { sun: [.9, .35, .8] }); scene.add(pl);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[2, 1.2, 24], [0, .4, 30]], look: [[0, 0, 0], [0, 0, 0]], fov: [42, 38], ease: 'out', drift: .01 }),
      update(lt, u, t) { pl.userData.set({ burn: 1, glow: lerp(1.2, .22, ease.out(u)), spin: 1.4 + t * .04, halo: lerp(.9, .15, u) }); this.post = { bloom: .5, sat: .9, vig: .6, fade: 1 - sstep(.9, 1, u) * .0 }; } };
  } },
  /* 16: But your phone is fully charged. (32.34 - 34.3) You alone in the dark, the screen reads 100% */
  { id: 's16', t0: 32.34, t1: 34.3, build(S) {
    const scene = new T.Scene(); scene.background = new T.Color('#020306'); scene.environment = S.env; scene.environmentIntensity = .08; scene.fog = new T.Fog('#020306', 14, 60);
    const pl = planet(4, { sun: [-.4, .1, 1] }); pl.position.set(-8, 5, -34); scene.add(pl); pl.userData.set({ burn: 1, glow: .15, spin: .8, halo: .1 });
    const fl = new T.Mesh(new T.CircleGeometry(7, 48), new T.MeshStandardMaterial({ color: '#12141a', roughness: .8 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
    const ph = P.phone(.55); ph.position.set(.55, 1.45, .7); ph.rotation.set(.05, -.3, .05); ph.userData.set(100, false); scene.add(ph);
    const pt = new T.PointLight(0x46e07a, 6, 9); pt.position.set(.5, 1.5, 1.2); scene.add(pt); const rim = new T.PointLight(0x4a6aa8, 3, 14); rim.position.set(-3, 3, -2); scene.add(rim);
    const you = cast(S, scene, 'you', 0, 0, { pose: { mouth: 'grin', brow: -1, eyes: 'half', armR: 1.5, armL: .3 } }); const gl = F.glow(0x46e07a, 1.6, [.55, 1.45, .8], .6); scene.add(gl);
    return { scene, post: {}, chars: [], cam: rig({ pos: [[0, 1.4, 6.2], [.15, 1.45, 3.6]], look: [[0, 1.3, 0], [.25, 1.45, 0]], fov: [40, 32], ease: 'io', drift: .012 }),
      update(lt, u, t) { you.set({ mouth: lt > .7 ? 'grin' : 'smile', brow: -1, eyes: 'half', armR: 1.5, armL: .3, ...breathe(t, .6) }); ph.position.y = 1.45 + Math.sin(t * 2) * .015; gl.material.opacity = .45 + Math.sin(t * 3) * .1; this.post = { bloom: .5, sat: 1, vig: .65 }; } };
  } },
];
