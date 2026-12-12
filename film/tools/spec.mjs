// Checks a film's shots.json before any render: node film/tools/spec.mjs check <series>/<part>
// Rules: docs/film-format.md section 8. Needs _work/anchors.json (tools/retime.py writes it). Exit code 1 on any error.
import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeAnchors, shotTimes, validate } from '../lib/spec.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), [cmd, film] = process.argv.slice(2), rd = p => JSON.parse(fs.readFileSync(p, 'utf8'));
if (cmd === 'selftest') {      // every bad edit of a known-good spec must be reported (so a silent validator cannot pass)
  const base = rd(path.join(ROOT, 'what-if', 'part-02-spec', 'shots.json')), catalog = rd(path.join(ROOT, 'catalog', 'kits.json')), an = rd(path.join(ROOT, 'what-if', 'part-02-spec', '_work', 'anchors.json'));
  const lib = rd(path.join(ROOT, '..', 'library', 'sfx', 'sfx.json')), sfx = new Set((lib.sfx || lib).map(s => s.id)), at = makeAnchors(an);
  const bad = {
    'unknown kit': s => { s.shots[1].props[0].kit = 'houze'; }, 'unknown stage': s => { s.shots[0].stage.use = 'moon'; }, 'bad stage option': s => { s.shots[0].stage.colour = 1; },
    'bad prop arg': s => { s.shots[1].props[0].args.width = 3; }, 'bad drive name': s => { s.shots[0].props[1].drive.size = 1; }, 'driving a time arg': s => { s.shots[0].props[1].drive.t = 1; },
    'bad anchor': s => { s.shots[1].from = 's99'; }, 'out of order': s => { s.shots[2].from = 1; }, 'gap between shots': s => { s.shots[5].until = 's6-0.5'; }, 'last shot ends early': s => { s.shots[26].until = 's22+0.5'; }, 'first shot not at 0': s => { s.shots[0].from = 1; },
    'unknown pose key': s => { s.shots[0].cast[0].pose.grin = 1; }, 'cast not declared': s => { s.cast = ['friend']; }, 'bad ease': s => { s.shots[1].props[5].drive.glow.ease = 'bouncy'; },
    'text keys without step': s => { s.shots[1].props[6].drive.text = { keys: [[0, 'a'], [1, 'b']] }; }, 'unknown sfx': s => { s.audio[1].id = 'no_such_sound'; }, 'unknown value form': s => { s.shots[1].props[0].at = { wiggle: 1 }; },
    'bad parent': s => { s.shots[11].props[1].parent = 'mw.tray'; }, 'duplicate id': s => { s.shots[1].id = 's01'; }, 'rand outside repeat': s => { s.shots[1].props[0].at = [{ rand: [0, 1] }, 0, 0]; },
  };
  let miss = 0;
  for (const [name, f] of Object.entries(bad)) { const s = structuredClone(base); f(s); const r = validate(s, { catalog, at, sfx, total: an.total }); if (!r.errors.length) { miss++; console.log('NOT CAUGHT', name); } }
  const good = validate(structuredClone(base), { catalog, at, sfx, total: an.total });
  console.log(`${Object.keys(bad).length - miss}/${Object.keys(bad).length} bad edits caught; the good spec has ${good.errors.length} errors`); process.exit(miss || good.errors.length ? 1 : 0);
}
if (cmd !== 'check' || !film) { console.log('usage: node film/tools/spec.mjs check <series>/<part> | selftest'); process.exit(2); }
const dir = path.join(ROOT, film || '.');
const spec = rd(path.join(dir, 'shots.json')), catalog = rd(path.join(ROOT, 'catalog', 'kits.json')), an = rd(path.join(dir, '_work', 'anchors.json'));
const lib = rd(path.join(ROOT, '..', 'library', 'sfx', 'sfx.json')), sfx = new Set((lib.sfx || lib).map(s => s.id));
const at = makeAnchors(an), { errors, warnings } = validate(spec, { catalog, at, sfx, total: an.total });
warnings.forEach(w => console.log('warn ', w)); errors.forEach(e => console.log('ERROR', e));
if (!errors.length) { const t = shotTimes(spec, at); console.log(`${t.length} shots cover 0 - ${t[t.length - 1].t1.toFixed(2)} s of ${an.total} s; ${(spec.audio || []).length} audio ops`); }
console.log(errors.length ? `${errors.length} error(s)` : 'ok'); process.exit(errors.length ? 1 : 0);
