#!/usr/bin/env node
// Render frames of a part (or the cast sheet of a series) with headless Chromium.
//   node engine/render.mjs --part <dir> --frame N --out file.png
//   node engine/render.mjs --part <dir> --frames A-B --out-dir <dir>   -> <dir>/000042.png (A..B inclusive)
//   node engine/render.mjs --part <dir> --stills          -> <part>/frames/stills/<shot>.png + manifest.json
//   node engine/render.mjs --series <dir> --cast-sheet    -> <series>/cast-frames/<id>-<pose>.png + manifest.json
//   node engine/render.mjs --series <dir> --cast-sheet --cast <id>  -> one member: <series>/cast-frames/<id>/...
//   node engine/render.mjs --probe                        -> print the renderer it would use
//   node engine/render.mjs --loop-check                   -> JSON: every set/variant built, travel loop excess
//   node engine/render.mjs --batch jobs.json              -> [[args of one --part/--series job], ...] in one browser
//   node engine/render.mjs --part <dir> --worker --out-dir <dir>
//       long-lived worker: one browser, page built once. Prints "READY <renderer info json>", then reads
//       "A B" lines on stdin and answers "DONE A B" once frames A..B are written (plus the World Item cache counters
//       as JSON when the part has card items). Exits when stdin closes.
//       stdout carries only that protocol; logs go to stderr.
// Renderer: the GPU by default; falls back to SwiftShader (with a note) when WebGL reports a software renderer.
// --swiftshader forces software. --info-out <file> writes the renderer info as JSON (any mode).
// Serves engine/page and three from node_modules on a localhost port (no extra deps). Exit 0 ok, 1 error.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import readline from "node:readline";
import { parseArgs } from "node:util";
import { chromium } from "playwright";

const ENGINE = path.dirname(fileURLToPath(import.meta.url));
const WARDROBE_SEED = path.join(ENGINE, "..", "pipeline", "scribble", "seed", "wardrobe.json");
const SERVED = [path.join(ENGINE, "page"), path.join(ENGINE, "node_modules", "three")];
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
let imagesDir = null; // the library's images/ folder (World Item pictures), served at /lib/; set by loadLibrary
const heroDirs = new Map(); // hero job id -> [the part's hero/ folder, the series'], served at /hero/<id>/ (one id per job: the browser caches modules by URL)
const PLAYWRIGHT = JSON.parse(fs.readFileSync(path.join(ENGINE, "node_modules", "playwright", "package.json"), "utf8")).version;
export const POSES = [["idle", "idle"], ["walk", "walk"], ["talk", "talk"],
  ...["neutral", "happy", "cheer", "sad", "angry", "surprised", "sleepy", "cheeky", "exhausted"].map((e) => [e, "idle", e]),
  ...["stagger", "lie", "eat", "give", "carried"].map((a) => [a, a]),
  ["cheer", "cheer", "happy"], ["angry mood", "angry", "angry"]]; // crowd moods (label: "angry" is an expression column)
export const LOOK_POSES = ["idle", "walk", "talk", "stagger"]; // cast sheet: per named look
// Software GL (SwiftShader): output does not depend on the machine's GPU or driver.
const SWIFTSHADER_ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
// Chromium's default ANGLE backend on the real GPU (D3D11 on Windows).
const GPU_ARGS = ["--use-angle=default", "--enable-gpu", "--ignore-gpu-blocklist"];
const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const lib = rel.startsWith("/lib/") && imagesDir, hero = /^\/hero\/(\d+)\/(.+)$/.exec(rel);
    const heroRoots = hero && heroDirs.get(Number(hero[1])) || [];
    const heroFile = hero && heroRoots.map((d) => path.resolve(d, hero[2])).find((f) => heroRoots.some((d) => f.startsWith(d + path.sep)) && fs.existsSync(f));
    const file = hero ? heroFile ?? "" : lib ? path.resolve(imagesDir, "." + rel.slice(4)) : path.resolve(ENGINE, "." + rel);
    if (!file || !(hero ? heroRoots : lib ? [imagesDir] : SERVED).some((d) => file.startsWith(d + path.sep)) || !fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

const readJson = (f) => {
  if (!fs.existsSync(f)) throw new Error(`${f} not found`);
  return JSON.parse(fs.readFileSync(f, "utf8"));
};
/** the library a series folder belongs to: library/database/storage/<slug> -> library; a series folder sitting
 * directly in a library (engine tests) -> its parent */
const libraryOf = (seriesDir) => {
  const up = path.resolve(seriesDir, "..");
  const inStorage = path.basename(up) === "storage" && path.basename(path.dirname(up)) === "database";
  return inStorage ? path.resolve(up, "..", "..") : up;
};
/** the library database, read-only; waits out a writer's lock like the Python side (db.py: timeout 30) instead of
 * failing at once with "database is locked" while a job step writes */
const openDb = (f) => {
  const db = new DatabaseSync(f, { readOnly: true });
  db.exec("PRAGMA busy_timeout = 30000");
  return db;
};
/** every custom item of the library (the database's catalog_item rows, pipeline/scribble/db.py; none yet: []), handed
 * to the page once (library.js). A library without a database (engine tests) still reads library/<kind>.json. */
const loadLibrary = (library) => {
  imagesDir = path.resolve(library, "images");
  const dbFile = path.join(library, "database", "scribble.db");
  const db = fs.existsSync(dbFile) ? openDb(dbFile) : null;
  const rows = db?.prepare("SELECT data FROM catalog_item WHERE kind = ? ORDER BY id");
  try {
    return Object.fromEntries(["props", "sets", "objects", "creatures", "actions", "wardrobe", "worlds"].map((k) => {
      const f = path.join(library, `${k}.json`);
      const items = rows ? rows.all(k).map((r) => JSON.parse(r.data)) : fs.existsSync(f) ? readJson(f)[k] : [];
      if (!items.length && k === "wardrobe") return [k, readJson(WARDROBE_SEED)[k]]; // the starter wardrobe (io.py)
      return [k, items];
    }));
  } finally {
    db?.close();
  }
};

/** the series of a series folder: its database rows (series + cast_member, pipeline/scribble/db.py), or its
 * series.json when there is no database row (engine tests) */
const loadSeries = (seriesDir) => {
  const dbFile = path.join(libraryOf(seriesDir), "database", "scribble.db");
  const db = fs.existsSync(dbFile) ? openDb(dbFile) : null;
  try {
    const s = db?.prepare("SELECT id, slug, title, status, created_at, data FROM series WHERE slug = ?").get(path.basename(path.resolve(seriesDir)));
    if (!s) return readJson(path.join(seriesDir, "series.json"));
    const cast = db.prepare("SELECT data FROM cast_member WHERE series_id = ? ORDER BY id").all(s.id).map((r) => JSON.parse(r.data));
    return { slug: s.slug, title: s.title, status: s.status, created_at: s.created_at, ...JSON.parse(s.data), cast };
  } finally {
    db?.close();
  }
};

function writeFileAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
const writePng = (file, dataUrl) => writeFileAtomic(file, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));

/** empty a generated frames folder so stale images never reach a sheet */
function freshDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (f.endsWith(".png") || f === "manifest.json") fs.rmSync(path.join(dir, f));
}

/** GPU driver version for the adapter WebGL names. WebGL hides it and headless Chromium blocks chrome://gpu,
 *  so on Windows ask WMI (~1 s); elsewhere null. */
function driverFor(gpuName) {
  if (process.platform !== "win32") return null;
  try {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion | ConvertTo-Json -Compress"],
    { encoding: "utf8", timeout: 15000 });
    const list = [].concat(JSON.parse(out));
    return list.find((g) => g.Name && gpuName.includes(g.Name))?.DriverVersion ?? null;
  } catch {
    return null;
  }
}

/** launch Chromium, load the engine page. GPU unless forced or unavailable. Returns { browser, page, info }. */
async function openPage(port, swiftshader) {
  const launch = async (soft) => {
    const browser = await chromium.launch({ args: soft ? SWIFTSHADER_ARGS : GPU_ARGS });
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    let pageError = null;
    page.on("console", (m) => {
      // a lost context draws nothing but black: fail instead of writing black frames
      if (!pageError && m.text().includes("CONTEXT_LOST")) pageError = new Error("WebGL context lost (GPU reset or out of memory)");
      if (["warning", "error"].includes(m.type()) && !m.text().includes("GL Driver Message")) {
        console.error(`[page ${m.type()}] ${m.text()}`); // SwiftShader perf notes are noise
      }
    });
    page.on("pageerror", (e) => { pageError = e; });
    await page.goto(`http://127.0.0.1:${port}/page/index.html`);
    await page.waitForFunction(() => window.engineReady === true, null, { timeout: 30000 });
    if (pageError) throw pageError;
    const gl = await page.evaluate(() => window.glInfo());
    const info = { renderer: soft ? "swiftshader" : "gpu", gpu_name: gl.renderer, gl_vendor: gl.vendor,
      gl_version: gl.version, driver: null, chromium: browser.version(), playwright: PLAYWRIGHT };
    return { browser, page, info, getError: () => pageError, clearError: () => { pageError = null; } };
  };
  if (swiftshader) return launch(true);
  const gpu = await launch(false);
  if (!SOFTWARE_GL.test(gpu.info.gpu_name)) {
    gpu.info.driver = driverFor(gpu.info.gpu_name);
    return gpu;
  }
  console.log(`note: no hardware WebGL (got "${gpu.info.gpu_name}"), using SwiftShader`);
  await gpu.browser.close();
  return launch(true);
}

let heroJobs = 0;
/** the @hero modules of a story: { base: URL prefix the page imports them from, names }, or null. Each must exist in the part's
 *  hero/ folder or the series' (a missing one fails the job before a browser starts). */
function heroOf(part, story) {
  const names = [...new Set(story.shots.map((s) => s.hero).filter(Boolean))];
  if (!names.length) return null;
  const dirs = [path.join(part, "hero"), path.join(part, "..", "hero")].map((d) => path.resolve(d));
  for (const n of names) {
    if (!dirs.some((d) => fs.existsSync(path.join(d, `${n}.js`)))) throw new Error(`@hero ${n}: no ${n}.js in ${dirs.join(" or ")}`);
  }
  heroDirs.set(++heroJobs, dirs);
  return { base: `/hero/${heroJobs}/`, names };
}

function frameJobs(a) {
  const part = path.resolve(a.part);
  const data = { story: readJson(path.join(part, "story.json")), phrases: readJson(path.join(part, "phrases.json")),
    series: loadSeries(path.join(part, "..")), ...loadLibrary(libraryOf(path.join(part, ".."))) };
  const hero = heroOf(part, data.story);
  if (hero) data.hero = hero;
  if (a.stills) {
    const dir = path.join(part, "frames", "stills");
    // one mid frame per shot (sNN.png); a shot whose camera moves also gets its first and last frame (sNN-a / sNN-c) so a
    // contact sheet shows the move, not just one framing of it
    const jobs = data.story.shots.flatMap((s) => {
      const moving = (s.camera.move !== "hold" || s.camera.path) && s.end_frame - s.start_frame >= 6;
      const one = (label, suffix, frame) => ({ label, file: path.join(dir, `${s.id}${suffix}.png`), call: ["renderFrame", frame] });
      return [...(moving ? [one(`${s.id} start`, "-a", s.start_frame)] : []),
        one(s.id, "", Math.floor((s.start_frame + s.end_frame) / 2)),
        ...(moving ? [one(`${s.id} end`, "-c", s.end_frame - 1)] : [])];
    });
    return { data, manifestDir: dir, jobs };
  }
  if (a.frames && a["out-dir"]) {
    const m = /^(\d+)-(\d+)$/.exec(a.frames);
    if (!m || Number(m[1]) > Number(m[2])) throw new Error(`--frames wants A-B with A <= B, got ${a.frames}`);
    const jobs = [];
    for (let n = Number(m[1]); n <= Number(m[2]); n++) {
      jobs.push({ label: `frame ${n}`, file: framePng(path.resolve(a["out-dir"]), n), call: ["renderFrame", n] });
    }
    return { data, jobs };
  }
  if (a.frame !== undefined && a.out) {
    return { data, jobs: [{ label: `frame ${a.frame}`, file: path.resolve(a.out), call: ["renderFrame", Number(a.frame)] }] };
  }
  return { data, jobs: [] };
}

function castJobs(a) {
  const dir = path.resolve(a.series);
  const data = { series: loadSeries(dir), story: { seed: 0 }, ...loadLibrary(libraryOf(dir)) };
  if (!data.series.cast.length) throw new Error("the series has no cast");
  const cast = a.cast ? data.series.cast.filter((c) => c.id === a.cast) : data.series.cast;
  if (!cast.length) throw new Error(`cast id ${a.cast} not in the series`);
  const manifestDir = path.join(dir, "cast-frames", ...(a.cast ? [a.cast] : [])), jobs = [];
  for (const c of cast) for (const [label, pose, expression] of POSES) {
    jobs.push({ label: `${c.id} ${label}`, file: path.join(manifestDir, `${c.id}-${label}.png`),
      call: ["renderCast", { castId: c.id, pose, expression }] });
  }
  // named looks (@look) after everyone's full rows, so those rows stay aligned: a few poses each
  for (const c of cast) for (const look of Object.keys(c.looks || {})) for (const pose of LOOK_POSES) {
    jobs.push({ label: `${c.id} ${look} ${pose}`, file: path.join(manifestDir, `${c.id}-${look}-${pose}.png`),
      call: ["renderCast", { castId: c.id, pose, look }] });
  }
  return { data, jobs, manifestDir };
}

const framePng = (dir, n) => path.join(dir, `${String(n).padStart(6, "0")}.png`);

/** long-lived worker: see the header. One browser + one page build for every chunk it is given. */
async function runWorker(a) {
  if (!a.part || !a["out-dir"]) throw new Error("--worker needs --part <dir> --out-dir <dir>");
  const { data } = frameJobs({ part: a.part });
  const outDir = path.resolve(a["out-dir"]);
  const server = await serve();
  let browser = null;
  try {
    const opened = await openPage(server.address().port, a.swiftshader);
    browser = opened.browser;
    await opened.page.evaluate((d) => window.setup(d), data);
    process.stdout.write(`READY ${JSON.stringify(opened.info)}\n`);
    for await (const line of readline.createInterface({ input: process.stdin })) {
      if (!line.trim()) continue;
      const [first, last] = line.trim().split(/\s+/).map(Number);
      if (!Number.isInteger(first) || !Number.isInteger(last) || first > last) throw new Error(`bad job line: ${line}`);
      const t0 = performance.now();
      for (let n = first; n <= last; n++) {
        const url = await opened.page.evaluate((f) => window.renderFrame(f), n);
        if (opened.getError()) throw opened.getError(); // before writing: a bad frame never lands on disk
        writePng(framePng(outDir, n), url);
      }
      if (opened.getError()) throw opened.getError();
      // World Item texture cache over this chunk (main.js itemStats): only when the part has card items
      const items = await opened.page.evaluate(() => window.itemStats(true));
      const lookups = items.hits + items.misses, note = lookups
        ? `, items cache ${((100 * items.hits) / lookups).toFixed(1)}% hits, peak ${items.peakMb} MB, ${items.evicted} evicted` : "";
      console.error(`frames ${first}-${last}: ${((performance.now() - t0) / (last - first + 1)).toFixed(0)} ms per frame${note}`);
      process.stdout.write(`DONE ${first} ${last}${lookups ? ` ${JSON.stringify(items)}` : ""}\n`);
    }
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

const OPTIONS = {
  part: { type: "string" }, series: { type: "string" }, frame: { type: "string" }, out: { type: "string" },
  stills: { type: "boolean" }, "cast-sheet": { type: "boolean" }, cast: { type: "string" },
  frames: { type: "string" }, "out-dir": { type: "string" },
  swiftshader: { type: "boolean" }, probe: { type: "boolean" }, "info-out": { type: "string" },
  worker: { type: "boolean" }, "loop-check": { type: "boolean" }, batch: { type: "string" },
};
const USAGE = "usage: --part <dir> (--frame N --out file.png | --frames A-B --out-dir <dir> | --stills) "
  + "| --series <dir> --cast-sheet [--cast <id>] | --probe | --loop-check | --batch jobs.json   [--swiftshader] [--info-out file.json]";

/** one render job (--part ... or --series ... --cast-sheet) on an open page: setup, frames, manifest */
async function renderJobs(opened, a) {
  const { data, jobs, manifestDir = null } = a.part ? frameJobs(a) : a.series && a["cast-sheet"] ? castJobs(a) : { jobs: [] };
  if (!jobs.length) throw new Error(USAGE);
  if (manifestDir) freshDir(manifestDir);
  const { page, info } = opened;
  await page.evaluate((d) => window.setup(d), data);
  const times = [];
  for (const j of jobs) {
    const t0 = performance.now();
    const url = await page.evaluate(([fn, arg]) => window[fn](arg), j.call);
    writePng(j.file, url);
    times.push(performance.now() - t0);
    const fi = j.call[0] === "renderFrame" ? await page.evaluate(() => window.lastInfo) : null;
    const note = fi?.angle === "wide"
      ? ` [wide: figure ${(fi.figure * 100).toFixed(1)}% of frame height, ${fi.inFrame ? "all in frame" : "CUT OFF"}]`
      : fi?.hidden ? ` [${fi.hidden} prop(s) hidden behind the subject]` : "";
    const gest = fi?.gestures?.length ? ` [gesture: ${fi.gestures.join(", ")}]` : "";
    const wipe = (fi?.wipe ? ` [wipe ${fi.wipe}]` : "") + (fi?.travel ? ` [travel ${fi.travel}]` : "")
      + (fi?.dogs ? ` [dogs ${fi.dogs}]` : "") + (fi?.hero ? ` [hero ${fi.hero}]` : "")
      + (fi?.extrasDropped != null ? ` [extras dropped: ${fi.extrasDropped}]` : "")
      + (fi?.extrasOut ? ` [extras OUT OF FRAME: ${fi.extrasOut}]` : "")
      + (fi?.weather && fi.weather !== "clear" ? ` [weather ${fi.weather}]` : "")
      + (fi?.strike != null ? ` [lightning ${fi.strike}]` : "") + (fi?.flash ? ` [flash ${fi.flash}]` : "")
      + (fi?.trauma ? ` [shake ${fi.trauma} fov ${fi.fov}]` : "") + (fi?.fg ? ` [foreground ${fi.fg}]` : "")
      + (fi?.life?.length ? ` [life ${fi.life.join("; ")}]` : "") + (fi?.camClamp ? ` [cam clamp: ${fi.camClamp}]` : "");
    console.log(`${j.label}: ${times.at(-1).toFixed(0)} ms -> ${j.file}${note}${gest}${wipe}`);
  }
  if (opened.getError()) throw opened.getError();
  if (manifestDir) {
    const frames = jobs.map((j) => ({ label: j.label, file: path.basename(j.file) }));
    writeFileAtomic(path.join(manifestDir, "manifest.json"), JSON.stringify({ renderer: info, frames }, null, 2) + "\n");
  }
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const warm = times.length > 1 ? `, ${mean(times.slice(1)).toFixed(0)} ms without the first (warm)` : "";
  console.log(`rendered ${times.length} image(s), avg ${mean(times).toFixed(0)} ms per frame${warm}`);
}

async function main() {
  const { values: a } = parseArgs({ options: OPTIONS });
  if (a.worker) return runWorker(a);
  // --batch jobs.json: [[...args], ...] -- every job in one browser. Each job's output starts with "== job N" and
  // ends with "== job N ok" or "== job N error: <message>"; exit 1 if any job failed.
  const batch = a.batch ? readJson(path.resolve(a.batch)) : null;
  const check = a.probe || a["loop-check"];
  if (!batch && !check && !a.part && !(a.series && a["cast-sheet"])) throw new Error(USAGE);
  if (a.part && !batch) frameJobs(a); // bad paths fail before a browser starts

  const server = await serve();
  let browser = null;
  try {
    const opened = await openPage(server.address().port, a.swiftshader);
    browser = opened.browser;
    const { page, info } = opened;
    console.log(`webgl: ${info.renderer} (${info.gpu_name})`);
    if (a["info-out"]) writeFileAtomic(path.resolve(a["info-out"]), JSON.stringify(info, null, 2) + "\n");
    if (a.probe) return;
    if (a["loop-check"]) {
      const res = await page.evaluate(() => window.loopCheck());
      if (opened.getError()) throw opened.getError();
      console.log(JSON.stringify(res));
      return;
    }
    if (!batch) return await renderJobs(opened, a);
    let failed = 0;
    for (const [i, args] of batch.entries()) {
      console.log(`== job ${i}`);
      try {
        await renderJobs(opened, parseArgs({ args, options: OPTIONS }).values);
        console.log(`== job ${i} ok`);
      } catch (e) {
        failed++;
        opened.clearError();
        console.log(`== job ${i} error: ${e.message}`);
      }
    }
    if (failed) process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error(`error: ${e.message}`); process.exit(1); });
