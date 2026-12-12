#!/usr/bin/env node
// Film kit catalog (film/catalog/kits.json): keep it true to the code, and publish it.
//   node film/tools/catalog.mjs check   build every `lib` entry in a real page with its documented args, call its driver, and list kits.js exports the catalog misses
//   node film/tools/catalog.mjs doc     write docs/film-kits.md from the catalog
import fs from 'node:fs'; import path from 'node:path';
import { open, ROOT, REPO } from './browser.mjs';
const cat = JSON.parse(fs.readFileSync(process.env.FILM_CATALOG || path.join(ROOT, 'catalog', 'kits.json'), 'utf8'));   // FILM_CATALOG: another file (tests)
const cmd = process.argv[2];

if (cmd === 'check') {
  const { br, page } = await open('what-if/part-02', 270);   // any film: only the page and its importmap are used
  const res = await page.evaluate(async ({ kits }) => {
    const T = (await import('/lib/core.js')).THREE, out = { fail: [], ok: [], skipped: [], missing: [] };
    const S = { env: null, billboards: [], chars: [], reg() {} };
    const mods = {}; const mod = async f => mods[f] || (mods[f] = await import('/lib/' + f));
    const val = a => a.type === 'time' ? 1.0 : a.default;
    for (const [name, k] of Object.entries(kits)) {
      if (k.status !== 'lib' || k.kind === 'helper') { out.skipped.push(name); continue; }
      try {
        const fn = (await mod(k.src))[name]; if (typeof fn !== 'function') throw new Error('no such export in lib/' + k.src);
        const ctor = k.ctor || {}, pos = (ctor.positional || []).map(val), defs = Object.fromEntries(Object.entries(ctor.options || {}).filter(([, o]) => o.default != null).map(([n, o]) => [n, o.default]));
        const needs = (ctor.needs || []).map(n => n === 'S' ? S : n === 'scene' ? new T.Scene() : null);
        let made;
        for (const opts of ctor.options ? [{}, defs] : [undefined]) made = fn(...needs, ...pos, ...(opts ? [opts] : []));
        const d = k.drive;
        if (d && d.method !== 'none' && d.method !== 'generic') {
          const target = k.returns === 'world' ? made : made.userData, f = target && target[d.method];
          if (typeof f !== 'function') throw new Error('driver ' + d.method + ' missing');
          f.apply(target, d.pass === 'object' ? [Object.fromEntries(d.args.filter(a => a.default !== undefined).map(a => [a.name, val(a)]))] : d.args.map(val));
        }
        out.ok.push(name);
      } catch (e) { out.fail.push(name + ': ' + e.message); }
    }
    const ex = Object.entries(await mod('kits.js')).filter(([, v]) => typeof v === 'function').map(([n]) => n);
    out.missing = ex.filter(n => !kits[n]);
    return out;
  }, { kits: cat.kits });
  await br.close();
  console.log(`catalog: ${res.ok.length} built and driven, ${res.skipped.length} skipped (helpers / to-extract), ${res.fail.length} failed, ${res.missing.length} kits.js exports not in the catalog`);
  res.fail.forEach(f => console.log('FAIL', f)); res.missing.forEach(m => console.log('MISSING', m));
  process.exit(res.fail.length || res.missing.length ? 1 : 0);
} else if (cmd === 'doc') {
  const arg = a => `${a.name}${a.type === 'time' ? '' : a.default !== undefined ? ` = ${JSON.stringify(a.default)}` : ''}${a.range ? ` [${a.range.join('..')}]` : ''}`;
  const sig = k => {
    const c = k.ctor || {}, p = (c.positional || []).map(arg), o = Object.entries(c.options || {}).map(([n, v]) => arg({ name: n, ...v }));
    return `${(c.needs || []).concat(p).join(', ')}${o.length ? `${p.length || c.needs?.length ? ', ' : ''}{ ${o.join(', ')} }` : ''}`;
  };
  const drv = k => !k.drive || k.drive.method === 'none' ? 'not animated (move it with at / rot / scale)' : k.drive.method === 'generic' ? `generic: ${k.drive.generic.join(', ')}` : `\`.${k.drive.method}\` ${k.drive.pass === 'object' ? '{ ' + k.drive.args.map(arg).join(', ') + ' }' : '(' + k.drive.args.map(arg).join(', ') + ')'}`;
  const groups = { prop: 'Props', stage: 'Stages', label: 'Labels', helper: 'Helpers' }; const lines = [];
  lines.push('# Film kits (generated)', '', 'Generated from `film/catalog/kits.json` by `node film/tools/catalog.mjs doc`; do not edit by hand. `node film/tools/catalog.mjs check` builds every `lib` entry in a real page, so the signatures below are tested, not copied. See [film-format.md](film-format.md) for how a film uses them.', '');
  for (const [kind, title] of Object.entries(groups)) {
    const ks = Object.entries(cat.kits).filter(([, k]) => k.kind === kind); if (!ks.length) continue;
    lines.push(`## ${title}`, '');
    for (const [n, k] of ks) {
      lines.push(`### ${n}${k.status === 'lib' ? '' : '  (to extract)'}`, k.summary, '', `- tags: ${k.tags.join(', ')}`);
      if (k.status === 'lib' && k.kind !== 'helper') lines.push(`- build: \`${n}(${sig(k)})\` from \`lib/${k.src}\`${k.returns === 'world' ? ' (returns a world: { scene, update })' : ''}`, `- drive: ${drv(k)}`);
      else if (k.status !== 'lib') lines.push(`- lives in: ${k.src}; options: \`${JSON.stringify(k.options)}\``);
      if (k.attach) lines.push(`- attach points: ${k.attach.join(', ')}`);
      if (k.billboard) lines.push('- billboard: faces the camera');
      lines.push(`- used in: ${k.used_in.join(', ')}`, '');
    }
  }
  fs.writeFileSync(path.join(REPO, 'docs', 'film-kits.md'), lines.join('\n') + '\n');
  console.log('wrote docs/film-kits.md,', Object.keys(cat.kits).length, 'entries');
} else { console.log('usage: node film/tools/catalog.mjs check | doc'); process.exit(2); }
