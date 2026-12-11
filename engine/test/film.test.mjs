// Run: npm test (in engine/). The film look (page/film.js, STYLE.film): off by default; the `filmic` preset turns bloom, grain
// and chromatic aberration on; `@transition fade` dips through black. Frames are decoded here to compare brightness.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { after, before, test } from "node:test";
import { FIX, fixturePart, frames, jobOk, png, renderNamed } from "./batch.mjs";
import { PRESETS, STYLE, usePreset } from "../page/style.js";
import { moodParams } from "../page/motion.js";

const temps = [];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const series = (preset) => ({ ...JSON.parse(fs.readFileSync(path.join(FIX, "series.json"), "utf8")), style: { preset } });

/** mean of every R, G and B byte of an 8-bit RGB(A) PNG (no interlace): a brightness to compare, not a colour */
function mean(buf) {
  const w = buf.readUInt32BE(16), ch = buf[25] === 6 ? 4 : 3;
  let p = 8, idat = [];
  while (p < buf.length) { const n = buf.readUInt32BE(p); if (buf.toString("latin1", p + 4, p + 8) === "IDAT") idat.push(buf.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const raw = inflateSync(Buffer.concat(idat)), stride = w * ch, rows = raw.length / (stride + 1);
  let prev = Buffer.alloc(stride), sum = 0;
  for (let y = 0; y < rows; y++) {
    const f = raw[y * (stride + 1)], row = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? row[x - ch] : 0, b = prev[x], c = x >= ch ? prev[x - ch] : 0;
      const pr = f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? ((pa, pb, pc) => (pa <= pb && pa <= pc ? a : pb <= pc ? b : c))(Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)) : 0;
      row[x] = (row[x] + pr) & 255;
      if (x % ch < 3) sum += row[x];
    }
    prev = row;
  }
  return sum / (rows * w * 3);
}

const off = fixturePart(temps), on = fixturePart(temps, (s) => s, series("filmic"));
const fade = fixturePart(temps, (s) => { s.shots[1].transition = { kind: "fade", frames: 12 }; return s; }); // blend over frames 54-65, black at 59
let R;
before(async () => {
  R = await renderNamed({ off: frames(off, "10-10", "o"), on: frames(on, "10-10", "o"), on2: frames(on, "10-10", "o2"),
    fade: frames(fade, "50-50", "a"), fadeMid: frames(fade, "59-59", "b"), fadeEnd: frames(fade, "70-70", "c") });
});

test("film is off by default and `filmic` turns bloom, grain and chromatic aberration on; presets reset", () => {
  assert.equal(STYLE.film, null);
  usePreset("filmic");
  assert.ok(STYLE.film.bloom.strength > 0 && STYLE.film.grain > 0 && STYLE.film.chromatic > 0);
  assert.deepEqual(STYLE.grade, PRESETS.cinematic.grade, "filmic keeps the cinematic grade");
  usePreset();
  assert.equal(STYLE.film, null);
  assert.deepEqual([moodParams("dark").fade, moodParams("dark").flash], [0, 0], "mood fade / flash default to none");
});

test("the filmic preset changes the picture, and the same frame is the same bytes in another process", () => {
  for (const k of ["off", "on", "on2"]) jobOk(R, k);
  const a = png(path.join(off, "o"), 10), b = png(path.join(on, "o"), 10), c = png(path.join(on, "o2"), 10);
  assert.notEqual(a.compare(b), 0, "film left the frame unchanged");
  assert.equal(b.compare(c), 0, "film is not deterministic");
});

test("@transition fade dips through black at its middle", () => {
  for (const k of ["fade", "fadeMid", "fadeEnd"]) jobOk(R, k);
  const m = ["a", "b", "c"].map((d, i) => mean(png(path.join(fade, d), [50, 59, 70][i])));
  assert.ok(m[1] < 0.2 * Math.min(m[0], m[2]), `middle ${m[1]} is not near black (ends ${m[0]}, ${m[2]})`);
});
