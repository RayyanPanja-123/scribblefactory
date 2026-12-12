#!/usr/bin/env node
// Film engine CLI. node film/tools/film.mjs <cmd> <series>/<part> [...]
//   shoot  <film> <width> <t1,t2,..|range a b step> [outDir]   stills (default film/<film>/_work/stills)
//   render <film> <width> <k> <n>                              frames worker k of n (contiguous, resumable) -> _work/frames-<width>
//   sheet  <film> <width> <step>                               one still per <step> s -> contact sheet _work/sheet.png
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { open, filmDir, loadFilm, REPO } from './browser.mjs';
const [cmd, film, a, b, c, d] = process.argv.slice(2), W = +a, work = path.join(filmDir(film), '_work'), FPS = 30;
const FF = 'D:/services/ffmpeg/bin/ffmpeg.exe';
const pad = n => String(n).padStart(5, '0');
if (cmd === 'shoot' || cmd === 'sheet') {
  const { br, page } = await open(film, W, { software: process.env.FILM_SOFTWARE === '1' });
  const dur = await page.evaluate('DURATION');
  const ts = cmd === 'sheet' ? Array.from({ length: Math.floor(dur / +b) + 1 }, (_, i) => i * +b) : b === 'range' ? Array.from({ length: Math.floor((+d - +c) / +process.argv[8]) + 1 }, (_, i) => +c + i * +process.argv[8]) : b.split(',').map(Number);
  const out = cmd === 'sheet' ? path.join(work, 'sheet') : process.argv[cmd === 'shoot' && b === 'range' ? 9 : 6] || path.join(work, 'stills');
  fs.mkdirSync(out, { recursive: true }); const t0 = Date.now();
  for (const [i, t] of ts.entries()) { await page.evaluate(t => renderFrame(t), t); await page.locator('canvas').screenshot({ path: path.join(out, pad(cmd === 'sheet' ? i : Math.round(t * 100)) + '.png') }); }
  console.log('frames', ts.length, 'ms/frame', ((Date.now() - t0) / ts.length) | 0);
  await br.close();
  if (cmd === 'sheet') execFileSync(FF, ['-y', '-loglevel', 'error', '-framerate', '1', '-i', path.join(out, '%05d.png'), '-vf', `tile=6x${Math.ceil(ts.length / 6)}`, '-frames:v', '1', path.join(work, 'sheet.png')]);
  if (cmd === 'sheet' && loadFilm(film).part_dir) { fs.copyFileSync(path.join(work, 'sheet.png'), path.resolve(REPO, loadFilm(film).part_dir, 'stills-sheet.png')); console.log('copied to the part: stills-sheet.png (shown in the app)'); }
} else if (cmd === 'render') {
  const [k, n] = [+b, +c], { br, page } = await open(film, W, { software: process.env.FILM_SOFTWARE === '1' }); const dur = await page.evaluate('DURATION');
  const total = Math.round(dur * FPS), per = Math.ceil(total / n), s = k * per, e = Math.min(total, s + per), out = path.join(work, 'frames-' + W);
  fs.mkdirSync(out, { recursive: true }); let done = 0;
  for (let i = s; i < e; i++) { const f = path.join(out, pad(i) + '.png'); if (fs.existsSync(f)) continue; await page.evaluate(t => renderFrame(t), i / FPS); await page.locator('canvas').screenshot({ path: f }); done++; }
  console.log(`w${k} done ${done} frames`); await br.close();
}
