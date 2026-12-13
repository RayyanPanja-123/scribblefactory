// Stages: whole scenes a shot starts from (sky, light, ground, mood). Each is `stage(S, options) -> { scene, ... }`; a stage with a
// time-varying part also returns `update(...)`. Extracted unchanged from What if part 2 (and worlds.js / kits.js have more:
// stormWorld, boilingSea). Catalog: film/catalog/kits.json (kind "stage"). Do not change what one draws once a film that uses it is approved.
import { THREE, canvasTex, rng, clamp, lerp } from './core.js';
import * as E from './env.js';
import * as K from './kits.js';
import { planet } from './planet.js';
import { farmland } from './farm.js';
const T = THREE;

/** "12:00:SS" from a time in seconds (the satellite clock) */
export const clock = t => '12:00:' + String(Math.floor(t) % 60).padStart(2, '0');
const stars = (scene, n = 500, seed = 5) => { const R = rng(seed), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const th = R() * 6.28, ph = Math.acos(R() * .95), r = 150; a.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3)); scene.add(new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, fog: false, transparent: true, opacity: .85 }))); };

/** a hill at dusk or night: gradient sky, stars, cool key light, grass */
export function night(S, { top = '#070a1c', mid = '#1c2250', bot = '#4a3a6a', fog = '#1c2250', tint = 0x6a7a98, sunI = .9, hemiI = .75, fogNear = 25 } = {}) {
  const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .25; scene.fog = new T.Fog(fog, fogNear, 170);
  E.sky(scene, { top, mid, bot }); stars(scene);
  E.lights(scene, { sun: [-8, 14, 8], sunCol: 0xaab8ff, sunI, sky: 0x7a8cc0, ground: 0x20242c, hemiI, shadow: 14 });
  const tex = E.grassTex(); tex.repeat.set(60, 60); scene.add(E.ground(400, 400, tex, 0, tint)); return { scene };
}

/** a dark backdrop with one key light, for diagrams, counters and close props. `floor` {color, y, roughness, metalness} adds a glossy floor; `fog` [colour, near, far] */
export function studio(S, { bg = '#0a0820', envInt = .3, sun = [-3, 6, 8], sunCol = 0xffffff, sunI = 1, sky = 0x6a6aa8, ground = 0x10101c, hemiI = .6, shadow = 6, fog = null, floor = null } = {}) {
  const scene = new T.Scene(); scene.background = new T.Color(bg); scene.environment = S.env; scene.environmentIntensity = envInt; if (fog) scene.fog = new T.Fog(fog[0], fog[1], fog[2]);
  E.lights(scene, { sun, sunCol, sunI, sky, ground, hemiI, shadow });
  if (floor) { const f = new T.Mesh(new T.PlaneGeometry(40, 40), new T.MeshStandardMaterial({ color: floor.color || '#10142a', roughness: floor.roughness ?? .4, metalness: floor.metalness ?? .5 })); f.rotation.x = -Math.PI / 2; f.position.y = floor.y || 0; scene.add(f); }
  return { scene };
}

/** a kitchen: wall, floor and a counter at y .95 (a microwave sits on it) */
export function kitchen(S, o = {}) {
  const w = studio(S, { bg: '#2a2a36', envInt: .35, sun: [-4, 8, 8], sunCol: 0xfff1d0, sunI: 1.6, sky: 0xb8c0d8, ground: 0x4a3a30, hemiI: .8, shadow: 8, ...o }), scene = w.scene;
  const wall = new T.Mesh(new T.PlaneGeometry(30, 14), new T.MeshStandardMaterial({ color: '#e9dcc4', roughness: .9 })); wall.position.set(0, 4, -2.2); scene.add(wall);
  const fl = new T.Mesh(new T.PlaneGeometry(30, 20), new T.MeshStandardMaterial({ color: '#8a6a4a', roughness: .8 })); fl.rotation.x = -Math.PI / 2; scene.add(fl);
  const ct = new T.Mesh(new T.BoxGeometry(9, .2, 3), new T.MeshStandardMaterial({ color: '#7a5a3a', roughness: .6 })); ct.position.set(0, .95, -.7); scene.add(ct);
  const cb = new T.Mesh(new T.BoxGeometry(9, .95, 2.8), new T.MeshStandardMaterial({ color: '#c8c0b0', roughness: .7 })); cb.position.set(0, .475, -.7); scene.add(cb);
  return { scene };
}

/** open grass under a bright sky and a strong sun */
export function dayMeadow(S, { groundTint = 0xffffff } = {}) {
  const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .4; scene.fog = new T.Fog('#e8c890', 30, 160); E.sky(scene, { top: '#3a5a9c', mid: '#9ac0e8', bot: '#ffe0b0' });
  E.lights(scene, { sun: [4, 20, 6], sunCol: 0xfff0d0, sunI: 2.8, sky: 0xb8d0ff, ground: 0x7a6a4a, hemiI: .9, shadow: 14 }); const tex = E.grassTex(); tex.repeat.set(60, 60); scene.add(E.ground(300, 300, tex, 0, groundTint));
  return { scene };
}

/** the vibrant toy-world day (reference video): saturated sky gradient, mown-stripe grass, warm sun, blue shadows; pair with `"look": "toy"` */
export function toyMeadow(S, { grass = '#5cc23a', stripe = '#52b834' } = {}) {
  const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .15; scene.fog = new T.Fog('#cfe9ff', 60, 240);
  E.sky(scene, { top: '#1e8cf0', mid: '#7cc8ff', bot: '#e6f6ff' });
  E.lights(scene, { sun: [6, 18, 8], sunCol: 0xfff2d4, sunI: 1.9, sky: 0x5a8cff, ground: 0x2f7a2a, hemiI: .75, shadow: 18 });
  const tex = canvasTex(256, 256, (c, w, h) => { c.fillStyle = grass; c.fillRect(0, 0, w, h); c.fillStyle = stripe; for (let i = 0; i < 8; i += 2) c.fillRect(0, i * h / 8, w, h / 8); }, { repeat: [40, 40] });
  scene.add(E.ground(300, 300, tex));
  return { scene };
}

/** farmland seen from the air under a dusk sky and a low sun; `farm.userData.grow(k)` greens the crops */
export function farmDusk(S) {
  const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .35; scene.fog = new T.Fog('#c0804a', 40, 260); E.sky(scene, { top: '#1a1a48', mid: '#c0704a', bot: '#ffc080' }); scene.add(E.sunGlow([40, 8, -120], 0xffb060, 100));
  E.lights(scene, { sun: [30, 14, -20], sunCol: 0xffc080, sunI: 2.2, sky: 0xb8a8d8, ground: 0x6a5a4a, hemiI: .9, shadow: 50 });
  return { scene, farm: farmland(scene, { size: 160, cells: 8, grown: 1 }) };
}

/** space: a black scene with a planet, or a person in the dark with the planet behind. `pointLights` [{ col, i, dist, pos }] */
export function space(S, { bg = null, envInt = 0, fog = null, planet: p = {}, pointLights = [] } = {}) {
  const scene = new T.Scene(); if (bg) scene.background = new T.Color(bg); if (envInt) { scene.environment = S.env; scene.environmentIntensity = envInt; } if (fog) scene.fog = new T.Fog(fog[0], fog[1], fog[2]);
  const pl = planet(p.R ?? 6, { sun: p.sun, stars: p.stars }); if (p.pos) pl.position.set(...p.pos); scene.add(pl);
  for (const l of pointLights) { const L = new T.PointLight(l.col, l.i, l.dist); L.position.set(...l.pos); scene.add(L); }
  return { scene, planet: pl };
}

/** the planet with 11 satellites on orbit, each sending a time pulse down and a clock readout. update(lt, t); `off(lt)` 0..1 = signal lost */
export function orbitWorld(S, { off = () => 0, wrong = false } = {}) {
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

/** a red sky of clouds that cook from white to orange-red, beams from below. update(t, u): u = 0..1 progress through the shot */
export function cookingClouds(S) {
  const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .2; scene.fog = new T.Fog('#8a3a1a', 60, 300); E.sky(scene, { top: '#2a0a08', mid: '#a8340e', bot: '#ffa040' }); scene.add(E.sunGlow([0, 14, -150], 0xff7a20, 160));
  const R = rng(7), cl = Array.from({ length: 40 }, () => { const c = E.cloud((R() - .5) * 160, 18 + R() * 34, -R() * 120 - 15, 26 + R() * 24, .9); scene.add(c); return [c, R()]; });
  const bm = K.beams(8, { col: 0xff8a30, h: 70, r: .8, spread: [30, 30], seed: 4, y0: 0 }); bm.position.z = -30; scene.add(bm);
  return { scene, update(t, u) { bm.userData.at(t, 1); cl.forEach(([c, p]) => { const k = clamp(u * 1.3 + p * .3 - .1); c.material.color.setRGB(lerp(1, .9, k), lerp(.95, .26 + Math.sin(t * 6 + p * 9) * .06, k), lerp(.9, .05, k)); c.material.opacity = .85; }); } };
}
