// Opens the film stage in headless Chromium on the iGPU (hardware WebGL via ANGLE d3d11; see docs/film-engine.md).
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { mount } from './host.mjs';
export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = path.join(ROOT, '..');
const CHROME = [process.env.FILM_CHROME, 'C:/Users/rayya/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe'].find(p => p && fs.existsSync(p));
export const filmDir = film => path.join(ROOT, film);
export const loadFilm = film => JSON.parse(fs.readFileSync(path.join(filmDir(film), 'film.json'), 'utf8'));
export async function open(film, width, { software = false } = {}) {
  const cfg = loadFilm(film);
  const br = await chromium.launch({ executablePath: CHROME, headless: true, args: software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
  const page = await br.newPage({ viewport: { width, height: Math.round(width * 16 / 9) } });
  await mount(page, ROOT, { '/cast': path.join(filmDir(film), '_work', 'cast-keyed'), '/engine': path.join(ROOT, '..', 'engine', 'page') });
  page.on('pageerror', e => console.log('PAGEERR', e.message)); page.on('console', m => { if (m.type() === 'error') console.log('console.error', m.text()); });
  await page.goto(`http://app.local/stage.html?film=${film}&w=${width}`); await page.waitForFunction('window.ready', null, { timeout: 120000 });
  return { br, page, cfg };
}
