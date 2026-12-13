// The film format, the pure half (no three.js, so Node can import it too): anchors, repeat expansion and the validator.
// Spec: docs/film-format.md. The composer (compose.js) builds shots from a spec this file has accepted.

/** anchors.json = { words: [[start, end]], sentences: [[firstWordStart, lastWordEnd]], total } on the recorded voice's timeline (written by tools/retime.py) */
export function makeAnchors(a) {
  const n = a.sentences.length;
  const gap = i => i <= 0 ? 0 : i >= n ? a.total : (a.sentences[i - 1][1] + a.sentences[i][0]) / 2;     // the middle of the silence before sentence i+1
  const RE = /^([sw])(\d+)(?:\.(start|end|last))?([+-]\d*\.?\d+)?$/;
  /** a number, or "s3" (cut point before sentence 3), "s3.end" (cut point after it), "s3.start"/"s3.last" (first/last word), "w12", "w12.end", "end", each plus "+0.2"; "+0.5" is relative to `rel` */
  return function at(x, rel) {
    if (typeof x === 'number') return x;
    if (x === 'end') return a.total;
    const r = /^\+(\d*\.?\d+)$/.exec(x);
    if (r) { if (rel == null) throw new Error(`"${x}" is relative to a shot start; only sfx may use it`); return rel + +r[1]; }
    const m = RE.exec(x); if (!m) throw new Error(`cannot read the time "${x}"`);
    const [, kind, num, suf, off] = m, i = +num; let t;
    if (kind === 's') {
      if (i < 1 || i > n) throw new Error(`sentence ${i} does not exist (the voice has ${n})`);
      t = !suf ? gap(i - 1) : suf === 'end' ? gap(i) : suf === 'start' ? a.sentences[i - 1][0] : a.sentences[i - 1][1];
    } else {
      if (i < 1 || i > a.words.length) throw new Error(`word ${i} does not exist (the voice has ${a.words.length})`);
      if (suf && suf !== 'end') throw new Error(`"${x}": words only have .end`);
      t = a.words[i - 1][suf === 'end' ? 1 : 0];
    }
    return t + (off ? +off : 0);
  };
}

/** shots with numeric t0/t1: `until` defaults to the next shot's `from`, the last to the end of the voice */
export function shotTimes(spec, at) {
  return spec.shots.map((s, i) => ({ s, t0: at(s.from), t1: at(s.until ?? spec.shots[i + 1]?.from ?? 'end') }));
}

/* ---------- repeat: n copies of a group of props with seeded variation ---------- */
const mulberry = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** replaces every { rand: [lo, hi], as? }, { pick: [...] } and { var } in `x`, in key order, drawing from `R`; vars holds the names set by `as` */
function resolve(x, R, i, vars) {
  if (Array.isArray(x)) return x.map(v => resolve(v, R, i, vars));
  if (!x || typeof x !== 'object') return typeof x === 'string' ? x.replace(/\$i/g, i) : x;
  if ('rand' in x) { const v = x.rand[0] + (x.rand[1] - x.rand[0]) * R(); if (x.as) vars[x.as] = v; return v; }
  if ('pick' in x) { const v = x.pick[i % x.pick.length]; if (x.as) vars[x.as] = v; return v; }
  if ('var' in x) { if (!(x.var in vars)) throw new Error(`{var: "${x.var}"} used before it was set`); return vars[x.var]; }
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, resolve(v, R, i, vars)]));
}
/** props with every { repeat, seed, each: [...] } group expanded into plain props */
export function expandProps(props = []) {
  return props.flatMap(p => {
    if (!p.repeat) return [p];
    const R = mulberry(p.seed ?? 1), out = [];
    for (let i = 0; i < p.repeat; i++) { const vars = {}; for (const e of p.each) out.push(resolve(e, R, i, vars)); }
    return out;
  });
}

/* ---------- the validator ---------- */
const EASE = ['lin', 'io', 'out', 'in', 'smooth', 'step'];
const POSE = ['mouth', 'eyes', 'brow', 'armR', 'armL', 'lean', 'bob', 'sweat', 'blush', 'walk', 'squash', 'legs', 'sit', 'roll', 'hop', 'tilt', 'flip', 'talk', 'facing'];
const LOOK_NAMES = ['toy'];                                                     // keep in step with LOOKS in core.js (spec.js stays free of three.js so node can check films)
const POST = ['blur', 'bloom', 'sat', 'tint', 'vig', 'flash', 'fade', 'grain', 'ca'];
const AUDIO = { cue: ['id', 'at', 'gain', 'dur', 'skip', 'fo', 'fi', 'rate', 'until'], loop: ['id', 'from', 'until', 'gain', 'fi', 'fo', 'skip'], pad: ['notes', 'at', 'dur', 'gain', 'fi', 'fo'], pluck: ['note', 'at', 'gain', 'dur'], kick: ['at', 'gain'] };
const MOUTH = ['smile', 'grin', 'open', 'o', 'sad', 'scream'], EYES = ['dot', 'wide', 'half', 'spiral'];

/** Checks `spec` against the catalog (film/catalog/kits.json), the voice anchors and the sfx library. Returns { errors: [], warnings: [] } (strings with a path). */
export function validate(spec, { catalog, at, sfx = null, total = null }) {
  const errors = [], warnings = [], K = catalog.kits, err = (p, m) => errors.push(`${p}: ${m}`), warn = (p, m) => warnings.push(`${p}: ${m}`);
  const time = (p, x, rel) => { try { return at(x, rel); } catch (e) { err(p, e.message); return NaN; } };

  /** a Value: constant, keys, osc, lin, steps, count (a repeat helper is already expanded) */
  const value = (p, v, { text = false } = {}) => {
    if (Array.isArray(v)) return v.forEach((x, i) => value(`${p}[${i}]`, x));
    if (!v || typeof v !== 'object') return;
    if (v.keys) {
      if (!Array.isArray(v.keys) || v.keys.length < 1 || !v.keys.every(k => Array.isArray(k) && k.length === 2 && typeof k[0] === 'number')) return err(p, 'keys must be [[t, value], ...] with numeric t');
      if (v.ease && !EASE.includes(v.ease)) err(p, `ease "${v.ease}" is not one of ${EASE.join(', ')}`);
      const ts = v.keys.map(k => k[0]); if (ts.some((t, i) => i && t < ts[i - 1])) err(p, 'key times must not go backwards');
      if (v.keys.some(k => typeof k[1] === 'string' || typeof k[1] === 'boolean') && v.ease !== 'step') err(p, 'text and boolean keys need "ease": "step"');
    } else if (v.osc) { if (typeof v.osc.hz !== 'number') err(p, 'osc needs hz'); }
    else if (v.lin) { if (typeof v.lin.rate !== 'number') err(p, 'lin needs rate'); }
    else if (v.steps) { if (!text) err(p, 'steps only works for text'); else if (!Array.isArray(v.steps) || !v.steps.every(s => typeof s[0] === 'number' && typeof s[1] === 'string')) err(p, 'steps must be [[t, "text", "#colour"?], ...]'); }
    else if (v.count) { if (!text) err(p, 'count only works for text'); else if (!['int', 'group', 'mss', 'hms', 'ss', undefined].includes(v.count.fmt)) err(p, `count fmt "${v.count.fmt}" is not int, group, mss, hms or ss`); }
    else if (v.env) err(p, 'env is reserved and not implemented yet');
    else if ('rand' in v || 'pick' in v || 'var' in v) err(p, 'rand / pick / var only work inside a repeat group');
    else err(p, `unknown value form {${Object.keys(v).join(', ')}}`);
  };
  const vec = (p, v, n = 3) => { if (!(Array.isArray(v) && v.length === n)) err(p, `must be [${n} numbers]`); else value(p, v); };

  if (spec.format !== 1) err('format', 'must be 1');
  if (spec.look !== undefined && !LOOK_NAMES.includes(spec.look)) err('look', `"${spec.look}" is not a look (${LOOK_NAMES.join(', ')})`);
  if (!Array.isArray(spec.shots) || !spec.shots.length) { err('shots', 'needs at least one shot'); return { errors, warnings }; }
  const cast = new Set(spec.cast || []), ids = new Set();

  spec.shots.forEach((s, i) => {
    const P = `shots[${i}]${s.id ? ' ' + s.id : ''}`;
    if (!s.id) err(P, 'needs an id'); else if (ids.has(s.id)) err(P, 'duplicate id'); else ids.add(s.id);
    const t0 = time(`${P}.from`, s.from), nxt = s.until ?? spec.shots[i + 1]?.from ?? 'end', t1 = time(`${P}.until`, nxt);
    if (i === 0 && t0 !== 0) err(`${P}.from`, 'the first shot must start at 0');
    if (t1 <= t0) err(P, `ends (${t1.toFixed(2)}) before it starts (${t0.toFixed(2)})`);
    else if (t1 - t0 < .5) warn(P, `only ${(t1 - t0).toFixed(2)} s long`);
    if (i && s.from != null && spec.shots[i - 1] && t0 < time('', spec.shots[i - 1].from)) err(`${P}.from`, 'shots must be in time order');
    if (s.until != null && spec.shots[i + 1]) { const n0 = time('', spec.shots[i + 1].from); if (Math.abs(n0 - t1) > .01) err(P, `ends at ${t1.toFixed(2)} but the next shot starts at ${n0.toFixed(2)} (shots may not leave a gap or overlap)`); }
    if (i === spec.shots.length - 1 && total != null && t1 < total - .05) err(P, `the last shot ends at ${t1.toFixed(2)} but the voice runs to ${total.toFixed(2)}`);
    if (s.cut !== undefined) {
      const c = s.cut, CP = `${P}.cut`;
      if (i === 0) err(CP, 'the first shot has no cut into it');
      else if (!c || !['whip', 'ghost'].includes(c.type)) err(CP, 'needs "type": "whip" or "ghost"');
      else {
        if (c.dur !== undefined && !(typeof c.dur === 'number' && c.dur >= .1 && c.dur <= 1.5)) err(CP, '"dur" must be 0.1 to 1.5 seconds');
        if (c.type === 'whip') { if (c.dir !== undefined && !['left', 'right', 'up', 'down'].includes(c.dir)) err(CP, '"dir" must be left, right, up or down'); if (c.power !== undefined && !(typeof c.power === 'number' && c.power > 0 && c.power <= 3)) err(CP, '"power" must be a number above 0, up to 3'); }
        else if (c.face !== undefined && !cast.has(c.face)) err(CP, `"face" "${c.face}" is not in the film's cast`);
      }
    }
    if (s.custom) return;                                                       // a hand-written module: nothing more to check

    const st = s.stage?.use && K[s.stage.use];
    if (!s.stage) err(P, 'needs a stage');
    else if (!st || st.kind !== 'stage' || st.status !== 'lib') err(`${P}.stage`, `"${s.stage.use}" is not a stage in the catalog`);
    else {
      const known = new Set([...Object.keys(st.ctor?.options || {}), 'use', 'drive', 'phase']);
      Object.entries(s.stage).forEach(([k, v]) => { if (!known.has(k)) err(`${P}.stage`, `"${k}" is not an option of ${s.stage.use} (${[...known].join(', ')})`); else if (k !== 'drive' && k !== 'use' && st.ctor.options[k]?.type === 'function') value(`${P}.stage.${k}`, v); });
      const da = new Set((st.drive?.args || []).map(a => a.name));
      Object.entries(s.stage.drive || {}).forEach(([k, v]) => { if (!da.has(k)) err(`${P}.stage.drive`, `"${k}" is not a driver argument of ${s.stage.use} (${[...da].join(', ') || 'none'})`); else value(`${P}.stage.drive.${k}`, v); });
    }

    const pids = new Map();                                                     // prop id -> catalog entry
    expandPropsSafe(s.props, err, P).forEach((p, j) => {
      const Q = `${P}.props[${j}]${p.id ? ' ' + p.id : ''}`;
      if (!p.id) err(Q, 'needs an id'); else if (pids.has(p.id)) err(Q, 'duplicate prop id');
      let k = null;
      if (p.ref) { const h = st?.handles?.[p.ref]; if (!h) err(Q, `the stage has no "${p.ref}" to drive (it offers: ${Object.keys(st?.handles || {}).join(', ') || 'nothing'})`); else k = K[h]; }
      else { k = K[p.kit]; if (!k || k.status !== 'lib' || k.kind === 'stage' || k.kind === 'helper') err(Q, `"${p.kit}" is not a prop kit in the catalog`); else k = k; }
      if (p.id) pids.set(p.id, k);
      if (!k || (k.kind === 'stage')) return;
      const kn = new Set([...(k.ctor?.positional || []).map(a => a.name), ...Object.keys(k.ctor?.options || {})]);
      Object.entries(p.args || {}).forEach(([a, v]) => { if (!kn.has(a)) err(Q, `"${a}" is not an argument of ${p.kit} (${[...kn].join(', ') || 'none'})`); });
      const dn = k.drive?.method === 'generic' ? new Set(['opacity']) : new Set((k.drive?.args || []).map(a => a.name));
      Object.entries(p.drive || {}).forEach(([a, v]) => {
        if (!dn.has(a)) return err(Q, `"${a}" is not a driver argument of ${p.kit} (${[...dn].join(', ') || 'none'})`);
        const ty = k.drive?.args?.find(x => x.name === a)?.type; if (ty === 'time' || ty === 'progress') return err(Q, `"${a}" is filled in by the composer, do not drive it`);
        value(`${Q}.drive.${a}`, v, { text: ty === 'text' });
      });
      if (p.at && !Array.isArray(p.at) && typeof p.at === 'object') {            // { "along": "<ribbonRoad prop id>", "k": Value, "y": 0, "off": [dx, dz], "face": "+z"|"+x" }
        const a = p.at, AQ = `${Q}.at`;
        if (!a.along) err(AQ, 'an object here must be { "along": "<road prop id>", "k": Value } (or use [x, y, z])');
        else if (!pids.has(a.along) || pids.get(a.along) !== K.ribbonRoad) err(AQ, `along "${a.along}" must be an earlier prop of this shot built from ribbonRoad`);
        if (a.k === undefined) err(AQ, '"k" (how far along the road, 0..1; a Value) is needed'); else value(`${AQ}.k`, a.k);
        if (a.y !== undefined && typeof a.y !== 'number') err(AQ, '"y" must be a number'); if (a.off !== undefined && !(Array.isArray(a.off) && a.off.length === 2)) err(AQ, '"off" must be [dx, dz]');
        if (a.face !== undefined && !['+z', '+x', 'none'].includes(a.face)) err(AQ, '"face" must be "+z" (roller), "+x" (cars, trucks) or "none"');
        if (p.rot !== undefined && a.face !== 'none' && a.face !== undefined) err(AQ, 'rot and face both set the heading: use one');
      } else if (p.at !== undefined) vec(`${Q}.at`, p.at);
      if (p.rot !== undefined) vec(`${Q}.rot`, p.rot);
      if (p.scale !== undefined) value(`${Q}.scale`, p.scale);
      if (p.visible !== undefined) value(`${Q}.visible`, p.visible);
      if (p.parent) { const [base, att] = String(p.parent).split('.'), pk = pids.get(base); if (!pids.has(base)) err(Q, `parent "${base}" is not an earlier prop of this shot`); else if (att && !(pk?.attach || []).includes(att)) err(Q, `${base} has no attach point "${att}" (${(pk?.attach || []).join(', ') || 'none'})`); }
    });

    (s.cast || []).forEach((c, j) => {
      const Q = `${P}.cast[${j}]${c.id ? ' ' + c.id : ''}`;
      if (!c.who) err(Q, 'needs who'); else if (!cast.has(c.who)) err(Q, `"${c.who}" is not in the film's cast list (${[...cast].join(', ') || 'empty'})`);
      if (c.at !== undefined) vec(`${Q}.at`, c.at);
      Object.entries(c.pose || {}).forEach(([k, v]) => {
        if (!POSE.includes(k)) return err(Q, `"${k}" is not a pose key (${POSE.join(', ')})`);
        value(`${Q}.pose.${k}`, v);
        if (k === 'mouth' && typeof v === 'string' && !MOUTH.includes(v)) err(Q, `mouth "${v}" is not one of ${MOUTH.join(', ')}`);
        if (k === 'eyes' && typeof v === 'string' && !EYES.includes(v)) err(Q, `eyes "${v}" is not one of ${EYES.join(', ')}`);
        if ((k === 'armR' || k === 'armL') && typeof v === 'number' && v > .9 && v <= 1.8 && c.pose.armL !== undefined && c.pose.armR !== undefined && Math.abs(c.pose.armL) > .9) warn(Q, 'both arms raised in the cast art shows as a cheer');
      });
    });

    const cm = s.camera;
    if (!cm) err(P, 'needs a camera');
    else { ['pos', 'look'].forEach(f => { if (!(Array.isArray(cm[f]) && cm[f].length >= 1 && cm[f].every(p => Array.isArray(p) && p.length === 3))) err(`${P}.camera.${f}`, 'must be a list of [x, y, z] points'); }); if (cm.ease && !EASE.slice(0, 4).includes(cm.ease)) err(`${P}.camera`, `ease "${cm.ease}" is not lin, io, out or in`); }
    if (cm && Array.isArray(cm.pos) && Array.isArray(cm.look) && cm.pos.length && cm.look.length) (s.cast || []).forEach(c => {   // a person who stands outside the 9:16 frame at the start or end of the shot
      if (!(Array.isArray(c.at) && c.at.length === 3 && c.at.every(n => typeof n === 'number'))) return;
      const fov = [].concat(cm.fov ?? 40), ends = [[cm.pos[0], cm.look[0], fov[0]], [cm.pos[cm.pos.length - 1], cm.look[cm.look.length - 1], fov[fov.length - 1]]];
      for (const [i, [ps, lk, f]] of ends.entries()) {
        const fx = lk[0] - ps[0], fz = lk[2] - ps[2], fl = Math.hypot(fx, fz) || 1, dx = c.at[0] - ps[0], dz = c.at[2] - ps[2], d = (dx * fx + dz * fz) / fl, lat = (dx * -fz + dz * fx) / fl, half = d * Math.tan(f * Math.PI / 360) * .5625;
        if (d > .3 && Math.abs(lat) + .35 > half) { warn(`${P}.cast ${c.id || c.who}`, `at the camera's ${i ? 'end' : 'start'} it stands ${Math.abs(lat).toFixed(1)} to the ${lat < 0 ? 'left' : 'right'} of the view axis but the frame only reaches +-${half.toFixed(1)} there (partly or fully out of frame)`); break; }
      }
    });
    Object.entries(s.post || {}).forEach(([k, v]) => { if (!POST.includes(k)) err(`${P}.post`, `"${k}" is not a post key (${POST.join(', ')})`); else value(`${P}.post.${k}`, v); });
    (s.sfx || []).forEach((x, j) => { const Q = `${P}.sfx[${j}]`; if (sfx && !sfx.has(x.id)) err(Q, `"${x.id}" is not in the sfx library`); time(`${Q}.at`, x.at, t0); });
  });

  (spec.audio || []).forEach((a, i) => {
    const Q = `audio[${i}]`, keys = AUDIO[a.op];
    if (!keys) return err(Q, `op "${a.op}" is not one of ${Object.keys(AUDIO).join(', ')}`);
    Object.keys(a).forEach(k => { if (k !== 'op' && !keys.includes(k) && !['count', 'step', 'note'].includes(k)) err(Q, `"${k}" is not a ${a.op} field (${keys.join(', ')})`); });
    if ((a.op === 'cue' || a.op === 'loop') && sfx && !sfx.has(a.id)) err(Q, `"${a.id}" is not in the sfx library`);
    for (const f of ['at', 'from', 'until']) [].concat(a[f] ?? []).forEach(x => time(`${Q}.${f}`, x));
  });
  return { errors, warnings };
}

function expandPropsSafe(props, err, P) { try { return expandProps(props); } catch (e) { err(P, e.message); return []; } }
