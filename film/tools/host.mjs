// Serves the film pages through Playwright request routing (no local port): / -> film/, /node_modules -> film/node_modules,
// /data/<name> -> any extra folder given in `mounts` (e.g. the app part's cast frames).
import fs from 'node:fs'; import path from 'node:path';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const DATA_FILM = "import { loadFilm } from '/lib/compose.js';\nexport const { shots, DURATION, warp } = await loadFilm(import.meta.url);\n";
export async function mount(page, root, mounts = {}) {
  await page.route('http://app.local/**', r => {
    const p = decodeURIComponent(new URL(r.request().url()).pathname);
    const hit = Object.entries(mounts).find(([k]) => p.startsWith(k + '/'));
    const f = hit ? path.join(hit[1], p.slice(hit[0].length)) : path.join(root, p);
    if (path.basename(f) === 'shots.js' && !fs.existsSync(f) && fs.existsSync(path.join(path.dirname(f), 'shots.json'))) return r.fulfill({ body: DATA_FILM, contentType: T['.js'] });   // a data film has no shots.js of its own
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: T[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404, body: 'nf ' + p });
  });
}
