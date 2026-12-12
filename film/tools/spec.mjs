// Checks a film's shots.json before any render: node film/tools/spec.mjs check <series>/<part>
// Rules: docs/film-format.md section 8. Uses _work/anchors.json (tools/retime.py writes it), else works it out from the part's phrases.json
// (so a film can be checked before the voice is retimed). Exit code 1 on any error.
//   node film/tools/spec.mjs check <series>/<part> [file.json]   check another file (a draft) in place of the film's shots.json
//   node film/tools/spec.mjs at <series>/<part> <shot id> [mid]   the time on the retimed film where that shot starts (or its middle), for a still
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
/** anchors.json, or the same thing worked out from film.json's phrases (a sentence ends at a word ending . ? !) */
function anchorsOf(dir) {
  const f = path.join(dir, '_work', 'anchors.json'); if (fs.existsSync(f)) return rd(f);
  const words = rd(path.resolve(ROOT, '..', rd(path.join(dir, 'film.json')).words)).words, sentences = []; let first = null;
  words.forEach((w, i) => { first ??= w.start; if (/[.?!]["')]*$/.test(w.text) || i === words.length - 1) { sentences.push([first, w.end]); first = null; } });
  return { words: words.map(w => [w.start, w.end]), sentences, total: words[words.length - 1].end };
}
if (cmd === 'at') {
  const dir = path.join(ROOT, film), spec = rd(path.join(dir, 'shots.json')), at = makeAnchors(anchorsOf(dir)), tm = rd(path.join(dir, '_work', 'timemap.json'));
  const sh = shotTimes(spec, at).find(x => x.s.id === process.argv[4]); if (!sh) { console.error('no such shot'); process.exit(1); }
  const old = process.argv[5] === 'mid' ? (sh.t0 + Math.min(sh.t1, tm.old[tm.old.length - 1]) ) / 2 : sh.t0 + .05;
  let k = 1; while (k < tm.old.length - 1 && old > tm.old[k]) k++;
  console.log((tm.new[k - 1] + (tm.new[k] - tm.new[k - 1]) * (old - tm.old[k - 1]) / (tm.old[k] - tm.old[k - 1])).toFixed(3)); process.exit(0);
}
if (cmd !== 'check' || !film) { console.log('usage: node film/tools/spec.mjs check <series>/<part> | selftest'); process.exit(2); }
const dir = path.join(ROOT, film || '.');
const spec = rd(process.argv[4] ? path.resolve(process.argv[4]) : path.join(dir, 'shots.json')), catalog = rd(path.join(ROOT, 'catalog', 'kits.json')), an = anchorsOf(dir);
const lib = rd(path.join(ROOT, '..', 'library', 'sfx', 'sfx.json')), sfx = new Set((lib.sfx || lib).map(s => s.id));
const at = makeAnchors(an), { errors, warnings } = validate(spec, { catalog, at, sfx, total: an.total });
warnings.forEach(w => console.log('warn ', w)); errors.forEach(e => console.log('ERROR', e));
if (!errors.length) { const t = shotTimes(spec, at); console.log(`${t.length} shots cover 0 - ${t[t.length - 1].t1.toFixed(2)} s of ${an.total} s; ${(spec.audio || []).length} audio ops`); }
console.log(errors.length ? `${errors.length} error(s)` : 'ok'); process.exit(errors.length ? 1 : 0);
