// The composer: turns a film as data (shots.json, docs/film-format.md) into the { shots, DURATION, warp } the stage expects.
// A film's shots.js is the 3-line stub:  import { loadFilm } from '/lib/compose.js'; export const { shots, DURATION, warp } = await loadFilm(import.meta.url);
import { THREE, LOOKS, rig, makeChar, ease as EASE, clamp, lerp, sstep } from './core.js';
import * as F from './fx.js';
import { makeAnchors, shotTimes, expandProps, validate } from './spec.js';
import * as kits from './kits.js'; import * as fx from './fx.js'; import * as planet from './planet.js'; import * as farm from './farm.js'; import * as worlds from './worlds.js';
import * as stages from './stages.js'; import * as prims from './prims.js'; import * as env from './env.js'; import * as atoms from './atoms.js'; import * as props from './props.js'; import * as court from './court.js'; import * as anime from './anime.js'; import * as toy from './toy.js';
const MODS = { 'kits.js': kits, 'fx.js': fx, 'planet.js': planet, 'farm.js': farm, 'worlds.js': worlds, 'stages.js': stages, 'prims.js': prims, 'env.js': env, 'atoms.js': atoms, 'props.js': props, 'court.js': court, 'anime.js': anime, 'toy.js': toy };
const T = THREE;

/* ---------- values: compile once, evaluate per frame with c = { lt (since the shot started), t (film time), u (0..1 through the shot) } ---------- */
const E = { ...EASE, smooth: x => sstep(0, 1, x) };
const lerpAny = (a, b, k) => Array.isArray(a) ? a.map((x, i) => lerp(x, b[i], k)) : typeof a === 'number' ? lerp(a, b, k) : a;
const pad = n => String(n).padStart(2, '0');
const FMT = {
  int: v => String(Math.round(v)), group: v => F.fmt(v), ss: v => pad(Math.floor(v) % 60),
  mss: (v, down) => { const s = Math.max(0, down ? Math.ceil(v) : Math.floor(v)); return Math.floor(s / 60) + ':' + pad(s % 60); },
  hms: v => { const s = Math.floor(v); return pad(Math.floor(s / 3600) % 24) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); },
};
export function compile(v) {
  if (Array.isArray(v)) { const fs = v.map(compile); return c => fs.map(f => f(c)); }
  if (!v || typeof v !== 'object') return () => v;
  if (v.keys) {
    const ks = [...v.keys].sort((a, b) => a[0] - b[0]), e = E[v.ease || 'lin'], step = v.ease === 'step';
    return ({ lt }) => {
      if (lt <= ks[0][0]) return ks[0][1]; const n = ks.length; if (lt >= ks[n - 1][0]) return ks[n - 1][1];
      let i = 1; while (lt > ks[i][0]) i++;
      return step ? ks[i - 1][1] : lerpAny(ks[i - 1][1], ks[i][1], e((lt - ks[i - 1][0]) / (ks[i][0] - ks[i - 1][0])));
    };
  }
  if (v.osc) { const { base = 0, amp = 1, hz, phase = 0 } = v.osc; return ({ t }) => base + amp * Math.sin(2 * Math.PI * hz * t + phase); }
  if (v.lin) { const { base = 0, rate } = v.lin; return ({ t }) => base + rate * t; }
  if (v.steps) { const ss = [...v.steps].sort((a, b) => a[0] - b[0]); return ({ lt }) => { let r = ss[0]; for (const s of ss) if (lt >= s[0]) r = s; return r; }; }
  if (v.count) {
    const { a = 0, b = 1, from = 0, to = 0, rate, ease: en = 'out', fmt = 'int', prefix = '', suffix = '', global = false } = v.count, e = E[en];
    return ({ lt, t }) => { const x = rate != null ? from + rate * (global ? t : lt) : lerp(from, to, e(clamp((lt - a) / (b - a)))); return prefix + FMT[fmt](x, rate < 0) + suffix; };
  }
  throw new Error('unknown value form ' + JSON.stringify(v));
}
/** { along: "<ribbonRoad id>", k: Value, y, off: [dx, dz] } -> a position function: the spot k (0..1) of the way along that road, lifted by y, shifted by off */
function along(byId, a) {
  const kf = compile(a.k), y = a.y || 0, off = a.off || [0, 0];
  const f = c => { const p = byId[a.along].obj.userData.pointAt(kf(c)); return [p[0] + off[0], y, p[2] + off[1]]; };
  f.k = kf; return f;
}
/** the road's direction [dx, dz] where a prop is (from two spots a hair apart along the road) */
function headingAt(road, atFn, c) {
  const k = atFn.k(c), p = road.userData.pointAt(Math.min(k, .995)), q = road.userData.pointAt(Math.min(k, .995) + .004); return [q[0] - p[0], q[2] - p[2]];
}
/** text values return [text, colour?] when they are steps; everything else a plain value */
const textOf = f => c => { const r = f(c); return Array.isArray(r) && typeof r[0] === 'number' ? [r[1], r[2]] : [r]; };

/* ---------- building ---------- */
function construct(entry, name, S, scene, o) {
  const c = entry.ctor || {}, M = MODS[entry.src], fn = M?.[name]; if (!fn) throw new Error(`no ${name} in lib/${entry.src}`);
  const args = o.args || {}, needs = (c.needs || []).map(n => n === 'S' ? S : n === 'scene' ? scene : null);
  const pos = (c.positional || []).map(a => args[a.name] !== undefined ? args[a.name] : a.default);
  while (pos.length && pos[pos.length - 1] === undefined) pos.pop();
  let opts; if (c.options) { opts = {}; for (const k of Object.keys(c.options)) if (args[k] !== undefined) opts[k] = args[k]; }
  return fn(...needs, ...pos, ...(opts ? [opts] : []));
}
/** calls a driver with the catalog's argument order; `vals` are the compiled spec values by name */
function drive(entry, target, vals, c) {
  const d = entry.drive; if (!d || d.method === 'none' || !target) return;
  if (d.method === 'generic') { if (vals.opacity && target.material) target.material.opacity = vals.opacity(c); return; }
  const f = target[d.method]; if (typeof f !== 'function') return;
  const val = a => a.type === 'time' ? (a.name === 'lt' ? c.lt : c.t) : a.type === 'progress' ? c.u : vals[a.name] ? (a.type === 'text' ? textOf(vals[a.name])(c) : vals[a.name](c)) : a.type === 'text' ? [a.default] : a.default;
  if (d.pass === 'object') f.call(target, Object.fromEntries(d.args.filter(a => vals[a.name] || a.default !== undefined).map(a => [a.name, a.type === 'text' ? val(a)[0] : val(a)])));
  else { let n = d.args.length; while (n > 0 && !vals[d.args[n - 1].name] && d.args[n - 1].type !== 'time' && d.args[n - 1].type !== 'progress') n--;   // trailing arguments the film does not drive keep the kit's own default
    f.apply(target, d.args.slice(0, n).flatMap(a => a.type === 'text' ? val(a) : [val(a)])); }
}
const compileAll = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, compile(v)]));

function buildShot(spec, cat, shot) {
  const K = cat.kits;
  return S => {
    const sg = shot.s, st = K[sg.stage.use], { drive: sd = {}, use, phase: sph = 0, ...sopts } = sg.stage;
    for (const [k, def] of Object.entries(st.ctor?.options || {})) if (def.type === 'function' && sopts[k] !== undefined) { const f = compile(sopts[k]); sopts[k] = lt => f({ lt, t: lt, u: 0 }); }
    const world = MODS[st.src][use](S, sopts), scene = world.scene, stageVals = compileAll(sd);
    const live = [], byId = {};                                                       // live: things to update each frame
    for (const p of expandProps(sg.props)) {
      const k = p.ref ? K[st.handles[p.ref]] : K[p.kit], obj = p.ref ? world[p.ref] : construct(k, p.kit, S, scene, p);
      byId[p.id] = { obj, k };
      if (!p.ref && !obj.parent) scene.add(obj);
      if (p.parent) { const [b, att] = p.parent.split('.'); (att ? byId[b].obj.userData[att] : byId[b].obj).add(obj); }
      if (p.billboard || (k.billboard && !p.ref)) { if (!S.billboards.includes(obj)) S.billboards.push(obj); }
      live.push({ obj, k, phase: p.phase || 0, at: p.at && (Array.isArray(p.at) ? compile(p.at) : along(byId, p.at)), rot: p.rot && compile(p.rot), face: p.at && !Array.isArray(p.at) && p.at.face !== 'none' ? p.at.face || '+z' : null, road: p.at && p.at.along, scale: p.scale !== undefined && compile(p.scale), visible: p.visible !== undefined && compile(p.visible), vals: compileAll(p.drive) });
    }
    const chars = (sg.cast || []).map(c => {
      const ch = makeChar(c.who, c.h || 1.8), pose = compileAll(c.pose), at = compile(c.at || [0, 0, 0]), br = c.breathe === true ? 1 : c.breathe || 0;
      scene.add(ch.obj); S.reg(ch); return { ch, pose, at, br, auto: Array.isArray(c.at) && c.at.some(v => typeof v !== 'number') && !(c.pose && c.pose.walk !== undefined) };   // moving cast walk by themselves (feet follow the distance covered)
    });
    const cm = sg.camera, cam = rig({ pos: cm.pos, look: cm.look, fov: typeof cm.fov === 'number' ? [cm.fov, cm.fov] : cm.fov, ease: cm.ease || 'io', drift: cm.drift ?? .015, roll: cm.roll || 0 });
    const post = compileAll({ ...LOOKS[spec.look], ...sg.post }), out = { scene, post: {}, chars: [], cam,
      update(lt, u, t) {
        const c = { lt, u, t };
        if (st.drive && st.drive.method !== 'none') drive(st, world, stageVals, sph ? { ...c, t: t + sph } : c);
        for (const l of live) {
          if (l.at) l.obj.position.set(...l.at(c)); if (l.face) { const d = headingAt(byId[l.road].obj, l.at, c); l.obj.rotation.y = l.face === '+x' ? Math.atan2(-d[1], d[0]) : Math.atan2(d[0], d[1]); } if (l.rot) l.obj.rotation.set(...l.rot(c));
          if (l.scale) { const s = l.scale(c); Array.isArray(s) ? l.obj.scale.set(...s) : l.obj.scale.setScalar(s); }
          if (l.visible) l.obj.visible = !!l.visible(c);
          drive(l.k, l.k.returns === 'world' || l.k.drive?.method === 'generic' ? l.obj : l.obj.userData, l.vals, l.phase ? { ...c, t: t + l.phase } : c);
        }
        for (const x of chars) { const p = Object.fromEntries(Object.entries(x.pose).map(([k, f]) => [k, f(c)]));
          if (x.auto) { const a = x.at({ ...c, lt: c.lt - .03 }), b = x.at(c), dx = b[0] - a[0], dz = b[2] - a[2], d = Math.hypot(dx, dz); if (d / .03 > .25) { p.walk = (b[0] * dx + b[2] * dz) / d * 2 * Math.PI / .75; p.facing = dx < 0 ? 'left' : 'right'; } }
          p.t = lt;
          if (p.talk) { const q = lt * (p.talk === true ? 1 : p.talk); p.mouth = Math.sin(q * 19) * Math.sin(q * 7.3 + 1) > -.15 ? 'open' : (p.mouth || 'smile'); p.hop = (p.hop || 0) + Math.max(0, Math.sin(q * 11)) * .025; p.tilt = (p.tilt || 0) + Math.sin(q * 5) * 2; } if (x.br) p.bob = Math.sin(t * 2.2) * 2 * x.br; x.ch.set(p); x.ch.obj.position.set(...x.at(c)); }
        out.post = Object.fromEntries(Object.entries(post).map(([k, f]) => [k, f(c)]));
      } };
    return out;
  };
}

/** fetches shots.json, the catalog and the voice anchors next to the film, checks them and returns what stage.html wants */
export async function loadFilm(url) {
  const get = async (p, what) => { const r = await fetch(new URL(p, url)); if (!r.ok) throw new Error(`${what} not found (${p}); run tools/retime.py first`); return r.json(); };
  const [spec, cat, anchors, TM] = await Promise.all([get('./shots.json', 'shots.json'), get('/catalog/kits.json', 'the kit catalog'), get('./_work/anchors.json', 'anchors.json'), get('./_work/timemap.json', 'timemap.json')]);
  const at = makeAnchors(anchors), { errors, warnings } = validate(spec, { catalog: cat, at, total: anchors.total });
  warnings.forEach(w => console.warn('film spec: ' + w));
  if (errors.length) throw new Error('shots.json is not valid:\n' + errors.join('\n'));
  const custom = {};
  for (const s of spec.shots) if (s.custom) custom[s.id] = (await import(new URL(s.custom, url).href)).build;
  const shots = shotTimes(spec, at).map(x => ({ id: x.s.id, t0: x.t0, t1: x.t1, build: x.s.custom ? custom[x.s.id] : buildShot(spec, cat, x), cut: x.s.cut && { dur: x.s.cut.type === 'ghost' ? .5 : .3, power: 1, dir: 'right', ...x.s.cut } }));
  const lin = (x, xs, ys) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[ys.length - 1] + (x - xs[xs.length - 1]); };
  return { shots, DURATION: TM.duration, warp: t => lin(t, TM.new, TM.old) };
}
