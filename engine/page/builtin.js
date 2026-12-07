// split from world.js
import { STYLE, INK } from "./style.js";
import * as THREE from "three";
import { rng } from "./rng.js";
import { cloudCanvas } from "./borrowed.js";
import { crowd, grass, haze, lines, poster, tufts } from "./materials.js";


// --- outdoor sets. Floors reach z +12 so wides never see an edge; far scenery is backdrop (never hidden); fog
// hazes everything past ~16 units, far behind any actor. Repeated props share one material (one texture).
export function sky(b, color, low) {
  b.box(220, 70, 0.1, color, [0, 30, -75], { outline: false, backdrop: true, sky: true, pattern: haze(color, low) }).userData.far = true;
  const C = STYLE.clouds;
  if (new THREE.Color(color).getHSL({}).l < C.minLight) return; // night sky: no daytime clouds
  const R = rng(b.seed, "clouds");
  for (let i = 0; i < C.count; i++) { // spread across the sky, a little above the horizon band a wide sees
    const t = new THREE.CanvasTexture(cloudCanvas(R, C));
    t.colorSpace = THREE.SRGBColorSpace;
    const w = 14 + R() * 12, x = -36 + (i + 0.2 + R() * 0.6) * (72 / C.count), y = 9 + R() * 10;
    const m = b.add(new THREE.PlaneGeometry(w, w / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: C.alpha,
      depthWrite: false, fog: false }), [x, y, -72], { outline: false, backdrop: true });
    m.userData.far = true; // far: sky and clouds (a world's neighbours leave them out)
    if (C.drift) b.anim((s) => drift(m, x, C.drift * s, [-44, 44], 10, C.alpha));
  }
}

/** slide mesh m (built at x0) `d` units right along a looping row lo..hi, fading out over `fade` units at both ends
 *  (opacity `alpha` inside); added on top of the travel scroll scrollSet already placed it at */
function drift(m, x0, d, [lo, hi], fade, alpha) {
  const x = lo + (((x0 - lo + d) % (hi - lo)) + (hi - lo)) % (hi - lo);
  m.position.x += x - x0;
  m.material.opacity = alpha * Math.min(1, (x - lo) / fade, (hi - x) / fade);
}

/** indoor finish (STYLE.room): baseboard at the wall foot, light falling off toward ceiling and floor on the wall,
 *  a contact shadow on the floor along the wall. Wall front face at z -2.6, floor at y 0. */
export function roomFinish(b, wall) {
  const S = STYLE.room, shadow = new THREE.Color(STYLE.light.shadow), hsl = new THREE.Color(wall).getHSL({});
  const board = new THREE.Color().setHSL(hsl.h, hsl.s, hsl.l * S.baseboard.tone), h = S.baseboard.h;
  b.box(14, h, 0.05, board.getStyle(), [0, h / 2, -2.575], { backdrop: true, outline: false });
  b.box(14, 0.025, 0.06, new THREE.Color().setHSL(hsl.h, hsl.s, Math.min(0.95, hsl.l * 1.08)).getStyle(), // lit top lip
    [0, h + 0.0125, -2.57], { backdrop: true, outline: false });
  // vertical alpha ramp of the shadow colour, in vertex colours (a canvas gradient dithers into a visible grid once
  // stretched): stops [[at 0..1 top -> bottom, alpha]...] on a w x len strip, top at +len/2
  const ramp = (len, stops) => {
    const pos = [], col = [], idx = [];
    stops.forEach(([at, a], k) => {
      for (const x of [-7, 7]) { pos.push(x, len / 2 - at * len, 0); col.push(shadow.r, shadow.g, shadow.b, a); }
      if (k) idx.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1);
    });
    const g = new THREE.BufferGeometry().setIndex(idx);
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
    return g;
  };
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  b.add(ramp(6, [[0, S.wall.top], [0.45, 0], [0.85, 0], [1, S.wall.foot]]), mat, [0, 3, -2.595], { outline: false, backdrop: true });
  const d = S.floor.depth;
  b.add(ramp(d, [[0, S.floor.alpha], [1, 0]]).rotateX(-Math.PI / 2), mat, [0, 0.004, -2.6 + d / 2], { outline: false, floor: true });
}

/** posts + two rails from a to b along x (at depth `at`) or along z (at x `at`), in ~5-unit prop pieces so a
 *  close-up only hides the stretch behind the subject */
function fence(b, a, c, at, { h = 0.9, step = 1.6, along = "x", mat }) {
  const n = Math.max(1, Math.round(Math.abs(c - a) / 5)), seg = (c - a) / n;
  const P = (v, y) => (along === "x" ? [v, y, at] : [at, y, v]);
  for (let i = 0; i < n; i++) b.piece(() => {
    const lo = Math.min(a + seg * i, a + seg * (i + 1)), hi = lo + Math.abs(seg);
    for (let v = lo; v <= hi + 1e-6; v += step) b.box(0.1, h, 0.1, null, P(v, h / 2), { mat });
    for (const y of [h * 0.45, h * 0.85]) {
      b.box(along === "x" ? hi - lo : 0.06, 0.08, along === "x" ? 0.06 : hi - lo, null, P((lo + hi) / 2, y), { mat });
    }
  });
}

// Outdoor layouts that repeat along x repeat with a period dividing the scroll band (BAND, 28 units), so a
// travel shot can wrap them around the band without a seam.
export const BAND = { lo: -14, hi: 14 };

export function dirt_road(b, R, v) {
  // crossroads: the actors' road runs across the frame (travel shots scroll along it), a side road runs off into
  // the distance from the junction; fence behind the near road, telegraph line further back
  const sx = [0, -3, 3][v], poleOff = [3.5, 1, 6][v];
  b.box(140, 0.1, 100, "#dcbc72", [0, -0.07, -38], { outline: false, floor: true, pattern: lines("h", 10, "#c49c50", 5), repeat: [30, 20] });
  b.box(140, 0.1, 3.4, "#c69a68", [0, -0.05, -0.1], { outline: false, floor: true, pattern: lines("h", 3, "#a87b4e", 7), repeat: [40, 1] });
  b.box(3.4, 0.1, 60, "#c69a68", [sx, -0.051, -31.8], { outline: false, floor: true, pattern: lines("v", 3, "#a87b4e", 7), repeat: [1, 18] });
  sky(b, "#bfe0ee", "#f7e7bf");
  for (let i = 0; i < 6; i++) { // distant hills
    b.mound(14 + R() * 10, 0.28, ["#a9b779", "#b9b07a", "#98a86e"][i % 3], [-60 + i * 24 + R() * 8, -1, -48 - R() * 10], { backdrop: true });
  }
  const wood = b.mat("#8a5a32"), pole = b.mat("#6b4a2e"), wire = b.mat("#2b2b2b");
  fence(b, BAND.lo, sx - 1.9, -2.0, { mat: wood }); // gap where the side road leaves
  fence(b, sx + 1.9, BAND.hi, -2.0, { mat: wood });
  for (let x = BAND.lo + poleOff; x < BAND.hi; x += 7) b.piece(() => { // pole, crossbar, wires half-way to each neighbour
    b.cyl(0.07, 0.1, 4.4, null, [x, 2.2, -3.2], { mat: pole });
    b.box(0.09, 0.09, 1.1, null, [x, 4.0, -3.2], { mat: pole });
    for (const dz of [-0.45, 0.45]) b.box(7, 0.03, 0.03, null, [x, 3.92, -3.2 + dz], { mat: wire, outline: false });
  });
  for (let z = -8; z > -50; z -= 7) b.piece(() => { // a second line beside the side road, into the distance
    b.cyl(0.07, 0.1, 4.4, null, [sx + 2.4, 2.2, z], { mat: pole });
    b.box(1.1, 0.09, 0.09, null, [sx + 2.4, 4.0, z], { mat: pole });
  });
  const bush = b.mat("#a3a04f");
  const bushes = [[[-4.5, -3], [5, -7], [-9, -5]], [[4.6, -2.8], [-6.2, -9], [10, -4]], [[-5, -5], [7.8, -4], [-11, -3]]][v];
  for (const [x, z] of bushes) b.piece(() => b.mound(0.6 + R() * 0.3, 0.6, null, [x, 0.15, z], { mat: bush }));
}

function oak(b, x, z) {
  b.piece(() => {
    b.cyl(0.3, 0.45, 2.6, "#6b4429", [x, 1.3, z]);
    const leaf = b.mat("#3d8b3d", grass("#2f6f2f", 60));
    for (const [dx, dy, r] of [[0, 3.4, 1.5], [-1.1, 2.9, 1.1], [1.1, 3.0, 1.15], [-0.5, 4.2, 1.1], [0.6, 4.1, 1.0]]) {
      b.ball(r, null, [x + dx, dy, z - 0.2], { mat: leaf });
    }
  });
}

function farmhouse(b, x, z) {
  b.box(3.2, 2.2, 2.4, "#f4efe4", [x, 1.1, z], { backdrop: true });
  for (const sg of [-1, 1]) b.box(3.6, 0.14, 1.75, "#c0392b", [x, 2.55, z + sg * 0.62], { backdrop: true, rot: [sg * 0.62, 0, 0] });
  b.box(0.5, 0.9, 0.05, "#7a4b2a", [x - 0.6, 0.45, z + 1.22], { backdrop: true });
  b.box(0.6, 0.5, 0.05, "#9fd3f5", [x + 0.7, 1.3, z + 1.22], { shiny: true, backdrop: true });
}

export function countryside(b, R, v) {
  const side = [1, -1, 1][v];
  b.box(140, 0.1, 100, "#8cc152", [0, -0.07, -38], { outline: false, floor: true, pattern: grass("#6fa53c"), repeat: [40, 30] });
  tufts(b, "#8cc152");
  sky(b, "#9fd3f5", "#e8f4f0");
  const greens = ["#7db648", "#9cc95a", "#6aa83f", "#b5c96a"];
  for (let i = 0; i < 7; i++) { // rolling fields, some striped like crops
    const crop = R() < 0.4;
    b.mound(8 + R() * 8, 0.3, crop ? "#d9c46a" : greens[i % 4], [-40 + i * 13 + R() * 5, -1.2, -18 - R() * 18],
      { backdrop: true, pattern: crop ? lines("h", 8, "#c2a94c", 6) : grass("#5f9a36", 80), repeat: [3, 3] });
  }
  const [hx, hz] = [[-6, -24], [7, -22], [-3, -28]][v];
  farmhouse(b, hx, hz);
  b.box(2.6, 2.6, 2.6, "#b5442f", [hx + (hx < 0 ? 4.2 : -4.2), 1.3, hz - 1], { backdrop: true }); // barn
  oak(b, side * [4.4, 4.1, 3.7][v], [-2.8, -3.4, -5][v]); // big oak, off-stage to one side
  const bale = b.mat("#e2c15c", lines("v", 6, "#c9a43f", 4));
  const bales = [[[-3.2, -1.6], [-4.2, -3.5], [2.9, -7]], [[3.0, -1.8], [-3.0, -6], [4.5, -5]], [[-3.4, -2.2], [-2.6, -4.6], [3.6, -9]]][v];
  for (const [x, z] of bales) {
    b.piece(() => b.cyl(0.55, 0.55, 1.0, null, [x, 0.55, z], { mat: bale, rot: [0, R() * 0.6, Math.PI / 2] }));
  }
}

export function orchard(b, R, v) {
  b.box(140, 0.1, 100, "#7fbf4d", [0, -0.07, -38], { outline: false, floor: true, pattern: grass("#5f9e38"), repeat: [40, 30] });
  sky(b, "#9fd3f5", "#e3f2e6");
  for (let i = 0; i < 5; i++) b.mound(12 + R() * 8, 0.3, "#6aa83f", [-50 + i * 25, -1.5, -45 - R() * 8], { backdrop: true });
  const trunk = b.mat("#7b5132"), leaf = b.mat("#3f9a3a", grass("#2f7d2c", 60)), apple = b.mat("#a6d63c");
  const off = [0, 1.4, 0.7][v], step = 2.8; // 10 trees per row fill the 28-unit band exactly
  for (let row = 0; row < 6; row++) { // rows of apple trees; green apples on the near rows
    const z = -3.2 - row * 3.3, x0 = BAND.lo + ((off + (row % 2) * 1.4) % step);
    for (let k = 0, x = x0; k < 10; x = x0 + ++k * step) b.piece(() => {
      b.cyl(0.12, 0.17, 1.3, null, [x, 0.65, z], { mat: trunk });
      b.ball(0.95, null, [x, 1.95, z], { mat: leaf });
      for (let i = 0; row < 3 && i < 6; i++) { // on the front half of the crown
        const a = (R() - 0.5) * 2.2, e = (R() - 0.4) * 1.1;
        b.ball(0.1, null, [x + Math.sin(a) * Math.cos(e) * 0.95, 1.95 + Math.sin(e) * 0.95, z + Math.cos(a) * Math.cos(e) * 0.95],
          { mat: apple, outline: false });
      }
    });
  }
  const wood = b.mat("#a0703f");
  if (v === 2) fence(b, -1.6, -12, -3.2, { h: 0.6, step: 1.2, along: "z", mat: wood });
  else fence(b, BAND.lo, BAND.hi, -1.6, { h: 0.6, step: 1.2, mat: wood }); // low fence behind the actors
  const cx = [3.2, -3.3, 3.4][v];
  b.piece(() => { // crate of picked apples off to one side
    b.box(0.7, 0.4, 0.5, "#c8935a", [cx, 0.2, -1.3]);
    for (let i = 0; i < 4; i++) b.ball(0.1, null, [cx - 0.17 + (i % 2) * 0.34, 0.45, -1.4 + Math.floor(i / 2) * 0.2], { mat: apple });
  });
}

export function stadium(b, R, v) {
  b.box(140, 0.1, 100, "#6cbf4a", [0, -0.07, -38], { outline: false, floor: true, pattern: lines("h", 2, "#5aa83c", 30), repeat: [1, 40] });
  b.box(140, 0.1, 6, "#c4553b", [0, -0.05, -0.4], { outline: false, floor: true, pattern: lines("h", 6, "#f4efe4", 3), repeat: [40, 1] });
  sky(b, "#9fd3f5", "#e8f4f0");
  const fx = [2.7, -2.7, 3.6][v];
  b.box(0.3, 0.1, 6, "#ffffff", [fx, -0.03, -0.4], { outline: false, floor: true, travelHide: true }); // finish line
  b.piece(() => { // finish tape on two posts, across the track
    const post = b.mat("#f4f4f4");
    for (const z of [-2.4, 0.45]) b.cyl(0.05, 0.05, 1.3, null, [fx, 0.65, z], { mat: post });
    b.box(0.03, 0.07, 2.85, "#e63946", [fx, 1.15, -0.975]);
  });
  // low painted rail between the track and the stands: crowd extras stand behind it (z <= -1.8); behind the stage
  // clearance line (z < -1.0), so the stage itself is unchanged
  b.box(140, 0.48, 0.06, "#f4efe4", [0, 0.24, -1.6], { backdrop: true, name: "rail", pattern: lines("v", 10, "#2d6fb3", 6), repeat: [20, 1] });
  b.box(140, 0.06, 0.12, "#c4553b", [0, 0.5, -1.6], { backdrop: true, name: "rail" });
  b.box(140, 1.0, 0.2, "#2d6fb3", [0, 0.5, -4.2], { backdrop: true, pattern: lines("v", 4, "#f4efe4", 6), repeat: [12, 1] });
  for (let i = 0; i < 5; i++) { // stepped stands, a crowd strip on top of each step
    const z = -5 - i * 1.4, h = 1.1 + i * 0.8;
    b.box(140, h, 1.4, "#9aa0a6", [0, h / 2, z], { backdrop: true });
    b.box(140, 0.8, 0.05, "#9aa0a6", [0, h + 0.4, z + 0.62],{ outline: false, backdrop: true, pattern: crowd(2 / 0.8), repeat: [70, 1] });
  }
  const cols = ["#e63946", "#f4a261", "#2a9d8f", "#e9c46a", "#457b9d"], top = 1.1 + 4 * 0.8 + 0.8;
  for (let i = 0; i < 7; i++) { // flags on the top rim, every 4 units across the band
    const x = BAND.lo + i * 4 + [0.5, 2.5, 1.5][v], z = -10.8;
    b.cyl(0.04, 0.04, 2.0, "#f4f4f4", [x, top + 1.0, z], { backdrop: true });
    b.box(0.9, 0.55, 0.03, cols[(i + v) % cols.length], [x + 0.47, top + 1.7, z], { backdrop: true });
  }
  // what a bird's-eye view reads: a roof over the stands on pillars, floodlight masts, a concourse and wall behind, pitch markings
  // in front (everything behind the stage clearance line z -1, or a flat decal; pillars and masts every 14 units divide the band)
  const roofY = top + 3.2;
  b.box(140, 0.3, 7.5, "#e8edf2", [0, roofY, -9.2], { backdrop: true });
  b.box(140, 0.12, 0.5, cols[v % cols.length], [0, roofY + 0.2, -5.7], { backdrop: true, outline: false }); // team-colour roof edge
  for (const x of [-14, 0]) b.cyl(0.18, 0.18, roofY, "#cfd6de", [x, roofY / 2, -12.4], { backdrop: true });
  for (const x of [-7, 7]) {
    b.cyl(0.12, 0.2, roofY + 4, "#aeb6c0", [x, (roofY + 4) / 2, -13.6], { backdrop: true });
    b.box(2.6, 0.9, 0.25, "#fff6c9", [x, roofY + 4.4, -13.3], { backdrop: true, outline: false }); // the lamp bank
  }
  b.box(140, 0.1, 19, "#d3cdbf", [0, -0.05, -21], { outline: false, floor: true, pattern: lines("v", 20, "#bdb7a8", 2), repeat: [40, 1] });
  b.box(140, 2.2, 0.5, "#9aa0a6", [0, 1.1, -31], { backdrop: true });
  b.box(140, 0.02, 0.14, "#f6f6f6", [0, 0.012, 10.5], { outline: false, floor: true }); // touchline
  b.box(0.14, 0.02, 7.9, "#f6f6f6", [0, 0.012, 6.55], { outline: false, floor: true }); // halfway line
  b.cyl(3.2, 3.2, 0.02, "#f6f6f6", [0, 0.012, 6.55], { outline: false, floor: true });
  b.cyl(3.05, 3.05, 0.02, "#6cbf4a", [0, 0.016, 6.55], { outline: false, floor: true }); // the centre circle: a ring
}

export function room(b) {
  b.box(14, 0.1, 12, "#c8935a", [0, -0.05, 2.5], { outline: false, floor: true, pattern: lines("v", 8, "#8a5a32", 3), repeat: [4, 3] });
  b.box(14, 6, 0.2, "#f2d6a2", [0, 3, -2.7], { outline: false, backdrop: true, pattern: lines("v", 6, "#e6c48a", 8), repeat: [5, 2] });
  roomFinish(b, "#f2d6a2");
  b.cyl(1.6, 1.6, 0.02, "#d9534f", [0, 0.01, 0.2], { outline: false, floor: true }); // rug
  b.piece(() => { // sofa
    b.box(2.4, 0.45, 0.9, "#5b8bd9", [-1.4, 0.22, -1.9]);
    b.box(2.4, 0.7, 0.25, "#4a76c0", [-1.4, 0.8, -2.3]);
    for (const x of [-2.65, -0.15]) b.box(0.25, 0.65, 0.9, "#4a76c0", [x, 0.33, -1.9]);
  });
  // window, picture (backdrop), lamp
  b.box(1.4, 1.2, 0.08, "#ffffff", [1.6, 2.2, -2.55], { backdrop: true });
  b.box(1.2, 1.0, 0.04, "#9fd3f5", [1.6, 2.2, -2.5], { shiny: true, outline: false, backdrop: true });
  b.box(0.8, 0.6, 0.05, "#e8a33d", [-1.4, 2.3, -2.55], { backdrop: true });
  b.piece(() => {
    b.cyl(0.04, 0.04, 1.6, "#333333", [2.7, 0.8, -1.7]);
    b.cyl(0.18, 0.35, 0.4, "#fff3b0", [2.7, 1.75, -1.7]);
  });
}

export function office(b) {
  // warm wall, teal carpet, coloured props at street-set saturation; everything across the stage sits behind z -1
  b.box(14, 0.1, 12, "#4fa39b", [0, -0.05, 2.5], { outline: false, floor: true, pattern: lines("h", 8, "#3f8a83", 3), repeat: [5, 4] });
  b.box(14, 6, 0.2, "#f2bd85", [0, 3, -2.7], { outline: false, backdrop: true, pattern: lines("h", 4, "#e3a66a", 10), repeat: [4, 2] });
  roomFinish(b, "#f2bd85");
  b.box(2.4, 1.0, 0.06, "#9fd3f5", [0, 2.4, -2.58], { shiny: true, backdrop: true, pattern: lines("h", 10, "#6fa8d0", 5) }); // blinds
  b.box(0.7, 0.95, 0.04, "#e76f51", [-2.0, 2.3, -2.58], { backdrop: true, pattern: poster("#e9c46a") });
  b.box(0.7, 0.95, 0.04, "#2a9d8f", [2.0, 2.3, -2.58], { backdrop: true, pattern: poster("#f4a261") });
  const chairs = ["#e63946", "#457b9d"], mugs = ["#ffb703", "#8338ec"];
  [-1.8, 1.8].forEach((x, i) => {
    b.piece(() => { // desk with monitor and mug
      b.box(1.6, 0.08, 0.8, "#d99a4e", [x, 0.75, -2.05]);
      for (const dx of [-0.72, 0.72]) b.box(0.08, 0.72, 0.7, "#8a5a32", [x + dx, 0.36, -2.05]);
      b.box(0.62, 0.42, 0.05, "#2d3440", [x, 1.07, -2.3]);
      b.box(0.52, 0.32, 0.02, "#7ec8e3", [x, 1.07, -2.27], { outline: false });
      b.box(0.1, 0.12, 0.05, "#2d3440", [x, 0.85, -2.3], { outline: false });
      b.cyl(0.06, 0.06, 0.12, mugs[i], [x + 0.55, 0.85, -1.85]);
    });
    b.piece(() => { // chair, back facing the camera
      b.box(0.5, 0.08, 0.5, chairs[i], [x + 0.2, 0.48, -1.4]);
      b.box(0.5, 0.6, 0.08, chairs[i], [x + 0.2, 0.8, -1.17]);
      b.cyl(0.04, 0.04, 0.44, "#2d3440", [x + 0.2, 0.22, -1.4]);
    });
  });
  b.piece(() => { // water cooler
    b.cyl(0.25, 0.25, 0.9, "#f4f4f4", [3.0, 0.45, -2.1]);
    b.cyl(0.18, 0.2, 0.45, "#7fc4ef", [3.0, 1.12, -2.1]);
  });
  b.piece(() => { b.cyl(0.25, 0.2, 0.4, "#c8553d", [-3.0, 0.2, -2.1]); b.ball(0.45, "#43aa8b", [-3.0, 0.75, -2.1]); });
  b.piece(() => { b.cyl(0.2, 0.16, 0.35, "#e9c46a", [0.0, 0.18, -2.3]); b.ball(0.3, "#2a9d8f", [0.0, 0.6, -2.3]); });
}

/** one painted window per tile (a tile is ~1.1 x 1.6 units, so the canvas is drawn squashed in y): glass with a
 *  diagonal sheen, a thin mullion cross, a lit sill under it, a darker lintel over it, shutters when given */
const facadeTile = (wall, shutter) => (g, s) => {
  const x0 = s * 0.27, x1 = s * 0.73, y0 = s * 0.2, y1 = s * 0.78, k = new THREE.Color(wall);
  g.fillStyle = k.clone().multiplyScalar(0.82).getStyle(); g.fillRect(x0 - 8, y0 - 16, x1 - x0 + 16, 12); // lintel
  if (shutter) {
    g.fillStyle = shutter; g.strokeStyle = INK; g.lineWidth = 3;
    for (const sx of [x0 - 30, x1 + 4]) { g.fillRect(sx, y0, 26, y1 - y0); g.strokeRect(sx, y0, 26, y1 - y0); }
  }
  g.fillStyle = "#7fbbe6"; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.fillStyle = "rgba(255,255,255,0.35)"; // sheen: a pale diagonal band across the upper glass
  g.beginPath(); g.moveTo(x0, y0 + 30); g.lineTo(x0 + 40, y0); g.lineTo(x0 + 70, y0); g.lineTo(x0, y0 + 70); g.fill();
  g.strokeStyle = INK; g.lineWidth = 3;
  g.beginPath(); g.moveTo((x0 + x1) / 2, y0); g.lineTo((x0 + x1) / 2, y1); g.moveTo(x0, y0 + (y1 - y0) * 0.45);
  g.lineTo(x1, y0 + (y1 - y0) * 0.45); g.stroke();
  g.lineWidth = 4; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
  g.fillStyle = "#f6ead2"; g.fillRect(x0 - 10, y1, x1 - x0 + 20, 12); // sill
  g.lineWidth = 2.5; g.strokeRect(x0 - 10, y1, x1 - x0 + 20, 12);
};

/** canvas texture for an unlit sprite plane (flags, birds, smoke): drawn by fn on a w x h canvas */
function sprite(w, h, fn) {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  fn(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const spriteMat = (map, opts = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, ...opts });

/** a string of pennants from x0 to x1 sagging from `top` by `sag`, at depth z; each pennant swings and flutters in
 *  the wind (rotation about its top edge), the string segments stay put */
function bunting(b, x0, x1, top, sag, z, R) {
  const cols = ["#e63946", "#f4c430", "#2a9d8f", "#ffffff", "#457b9d"];
  const mats = cols.map((c) => spriteMat(sprite(64, 80, (g, w, h) => {
    g.fillStyle = c; g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = "round";
    g.beginPath(); g.moveTo(4, 4); g.lineTo(w - 4, 4); g.lineTo(w / 2, h - 5); g.closePath(); g.fill(); g.stroke();
  }), { alphaTest: 0.5, depthWrite: true, transparent: false, side: THREE.DoubleSide }));
  const n = Math.round((x1 - x0) / 0.5), y = (x) => top - sag * (1 - ((2 * (x - x0)) / (x1 - x0) - 1) ** 2);
  const geo = new THREE.PlaneGeometry(0.34, 0.42).translate(0, -0.21, 0); // origin on the top edge: swings from the string
  const wire = b.mat("#2b2b2b");
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * 0.5, xb = xa + 0.5, len = Math.hypot(0.5, y(xb) - y(xa));
    b.box(len, 0.025, 0.025, null, [xa + 0.25, (y(xa) + y(xb)) / 2, z], { mat: wire, outline: false, backdrop: true,
      rot: [0, 0, Math.atan2(y(xb) - y(xa), 0.5)] });
    const xm = xa + 0.25, m = b.add(geo, mats[Math.floor(R() * cols.length)], [xm, y(xm), z], { outline: false, backdrop: true });
    const ph = R() * Math.PI * 2, sp = 2.2 + R() * 1.2;
    b.anim((t) => { m.rotation.x = 0.45 * Math.sin(sp * t + ph) - 0.25; m.rotation.z = 0.12 * Math.sin(0.7 * sp * t + ph * 1.3); });
  }
}

/** chimney smoke: soft puffs (children of the chimney mesh: they scroll with it) rising, drifting right, growing, fading */
function smoke(b, chimney, R) {
  const map = sprite(128, 128, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, "rgba(246,244,240,0.95)"); gr.addColorStop(0.6, "rgba(232,230,236,0.8)"); gr.addColorStop(1, "rgba(232,230,236,0)");
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  const N = 5, period = 4 + R() * 1.5, ph = R();
  for (let j = 0; j < N; j++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), spriteMat(map));
    chimney.add(m);
    b.anim((t) => {
      const p = (((t / period + ph + j / N) % 1) + 1) % 1;
      m.position.set(0.7 * p + 0.06 * Math.sin(6 * p + j), 0.5 + 2.4 * p, 0);
      m.scale.setScalar(0.5 + 1.6 * p);
      m.material.opacity = 0.8 * Math.min(1, p * 6) * (1 - p);
    });
  }
}

/** a few ink "v" birds crossing over the street at height y, flapping (the drawing flips through edge-on) */
function birds(b, R, y, z) {
  const map = sprite(128, 64, (g) => {
    g.strokeStyle = INK; g.lineWidth = 7; g.lineCap = "round";
    g.beginPath(); g.moveTo(8, 18); g.quadraticCurveTo(36, 10, 64, 40); g.quadraticCurveTo(92, 10, 120, 18); g.stroke();
  });
  for (let i = 0; i < 3; i++) {
    const x0 = -16 + i * 10.7 + R() * 3, yy = y + R() * 0.8, sp = 1.1 + R() * 0.4, ph = R() * 6;
    const m = b.add(new THREE.PlaneGeometry(0.42, 0.21), spriteMat(map, { side: THREE.DoubleSide }), [x0, yy, z - i * 0.3],
      { outline: false, backdrop: true });
    b.anim((t) => {
      drift(m, x0, sp * t, [-16, 16], 2, 1);
      m.position.y = yy + 0.12 * Math.sin(0.9 * t + ph);
      m.scale.y = Math.cos(9 * t + ph); // wings beat up and down
    });
  }
}

export function street(b, R) {
  // floors span 140 so travel shots can scroll them; buildings fill the 28-unit band exactly (last one sized to fit)
  b.box(140, 0.1, 5.5, "#dcd3c2", [0, -0.05, -1.0], { outline: false, floor: true, pattern: lines("v", 6, "#b4a994", 2), repeat: [60, 2] });
  const road = "#727684";
  b.box(140, 0.08, 9.4, road, [0, -0.08, 6.4], { outline: false, floor: true, repeat: [30, 2] });
  b.box(140, 0.12, 0.24, "#c9c0ae", [0, -0.02, 1.8], { floor: true });                     // curb, inked
  b.box(140, 0.02, 0.16, road, [0, -0.035, 3.6], { outline: false, floor: true, repeat: [40, 1], // centre dashes
    pattern: (g, s) => { g.fillStyle = "#f4f1e8"; g.fillRect(0, 0, s * 0.55, s); } });
  sky(b, "#5f9fe4", "#d4eaf8");
  // storybook facades: saturated wall colours, a darker plinth, a cream cornice, shutters, doors with a step,
  // striped awnings, chimneys with smoke
  const palette = ["#e8735a", "#f3c45e", "#7cc49a", "#ef9fb0", "#69aee0", "#f5a25d", "#f2e3c4"];
  const shutters = ["#2f6f8f", "#3d8b5a", "#b5442f", null];
  const stripes = [["#e63946", "#ffffff"], ["#2a9d8f", "#f6ead2"], ["#f4a261", "#ffffff"]];
  const Z = -4.2, FRONT = Z + 1; // building centre depth, front face
  let x = BAND.lo, i = 0;
  while (x < BAND.hi - 0.05) {
    let w = 2.2 + R() * 1.2;
    const h = 3.7 + R() * 1.7, wall = palette[Math.floor(R() * palette.length)], sh = shutters[Math.floor(R() * shutters.length)];
    if (BAND.hi - x - w - 0.05 < 2.2) w = BAND.hi - x - 0.05;
    const cx = x + w / 2, dark = new THREE.Color(wall).multiplyScalar(0.7).getStyle();
    b.box(w, h, 2, wall, [cx, h / 2, Z], { backdrop: true, pattern: facadeTile(wall, sh), repeat: [Math.max(1, Math.round(w / 1.1)), Math.round(h / 1.6)] });
    b.box(w, 0.55, 2.12, dark, [cx, 0.275, Z], { backdrop: true });                 // plinth
    b.box(w, 0.22, 2.24, "#f6ead2", [cx, h - 0.11, Z], { backdrop: true });          // cornice
    if (i % 2 === 0) { // door with a step
      const dx = cx + (R() - 0.5) * (w - 1.2);
      b.box(0.72, 1.4, 0.06, ["#7a4b2a", "#2f6f8f", "#b5442f"][i % 3], [dx, 0.7 + 0.12, FRONT + 0.04], { backdrop: true });
      b.box(0.95, 0.12, 0.32, "#cfc6b4", [dx, 0.06, FRONT + 0.16], { backdrop: true });
    }
    if (i % 3 === 1) { // striped awning over the ground floor, tilted down toward the street
      const [a, c] = stripes[i % stripes.length];
      b.box(w * 0.82, 0.06, 0.9, a, [cx, 2.35, FRONT + 0.38], { backdrop: true, rot: [0.32, 0, 0], pattern: lines("v", 4, c, 32), repeat: [Math.round(w), 1] });
    }
    if (R() < 0.6) { // chimney on the roof, smoking
      const ch = b.box(0.4, 0.8, 0.4, "#b5523b", [cx + (R() - 0.5) * (w - 0.8), h + 0.4, Z - 0.3], { backdrop: true });
      b.box(0.5, 0.1, 0.5, "#8a3e2c", [ch.position.x, h + 0.85, Z - 0.3], { backdrop: true });
      smoke(b, ch, R);
    }
    x += w + 0.05; i++;
  }
  for (let k = 0; k < 4; k++) bunting(b, BAND.lo + 7 * k, BAND.lo + 7 * (k + 1), 3.25, 0.3, -2.9, R); // 4 strings fill the band
  birds(b, R, 5.6, -3.0);
  b.piece(() => { b.cyl(0.05, 0.06, 3.2, "#2f3a40", [2.3, 1.6, -1.6]); b.ball(0.2, "#fff3b0", [2.3, 3.25, -1.6]); });
  b.piece(() => { // tree: the crown sways a little in the wind
    b.cyl(0.1, 0.13, 1.4, "#7b5132", [-2.6, 0.7, -2.0]);
    const crown = b.ball(0.8, null, [-2.6, 1.9, -2.0], { mat: b.mat("#4caf50", grass("#3d8f40", 50)) });
    b.anim((t) => { const dx = 0.05 * Math.sin(1.3 * t) + 0.02 * Math.sin(3.1 * t); crown.position.x += dx; crown.userData.hull.position.x += dx; });
  });
  b.piece(() => { // off to the side: behind an actor it reads as a backpack
    b.cyl(0.12, 0.14, 0.45, "#d62828", [3.3, 0.22, -1.2]);
    b.ball(0.12, "#d62828", [3.3, 0.48, -1.2]);
  });
}

export const BACKGROUND = { room: "#f2d6a2", office: "#f2bd85", street: "#d4eaf8",
  dirt_road: "#f3e2b8", countryside: "#cfe8ee", orchard: "#cfe8ee", stadium: "#cfe8ee" };
export const STRENGTH = { office: 2.2, dirt_road: 1.6, countryside: 1.6, orchard: 1.6, stadium: 1.4 }; // paint visibility
export const FOG = { dirt_road: [16, 80], countryside: [20, 90], orchard: [18, 80], stadium: [25, 100] };
