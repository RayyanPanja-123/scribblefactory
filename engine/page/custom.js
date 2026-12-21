// split from world.js
import { lookup } from "./library.js";
import { STYLE, INK } from "./style.js";
import * as THREE from "three";
import { rng } from "./rng.js";
import { roadStrip } from "./roads.js";
import { itemCard, updateCard, BOIL_FRAMES } from "./items.js";
import { roomFinish, sky } from "./builtin.js";
import { tufts } from "./materials.js";
import { SETS } from "./setlist.js";

 // near, far

// --- custom sets (library/sets.json, schema CustomSet): floor, back wall or sky, and primitive pieces. Indoor: the
// room's floor and wall; outdoor: a floor wide enough to scroll (travel shots) and a sky. From library.js.
/** "indoor" / "outdoor" for any set, built in or custom; throws for an unknown one */
export const setKind = (name) => (SETS.includes(name) ? (INDOOR_SETS.has(name) ? "indoor" : "outdoor") : lookup("sets", name).kind);
const INDOOR_SETS = new Set(["room", "office"]); // built-in sets with a back wall (pipeline: BUILTIN_SETS)

// --- water: an outdoor custom set whose floor is blue is a sea or lake (no set field needed): ink wave ticks on the
// floor, a foam band where each piece meets it, and main.js adds ripples and reflections under the cast
/** true when an outdoor set's floor colour reads as water (style.js water.hue / minSat / light) */
export function isWater(spec) {
  if (spec.kind !== "outdoor") return false;
  if (spec.water != null) return spec.water; // set explicitly: no guessing from the colour
  const W = STYLE.water, hsl = new THREE.Color(spec.floor).getHSL({}), hue = hsl.h * 360;
  return hue >= W.hue[0] && hue <= W.hue[1] && hsl.s >= W.minSat && hsl.l >= W.light[0] && hsl.l <= W.light[1];
}
/** small "~" ink wave ticks scattered over a water tile */
const waves = (g, s, R) => {
  const W = STYLE.water.wave;
  g.strokeStyle = W.color; g.globalAlpha = W.alpha; g.lineWidth = W.width; g.lineCap = "round";
  for (let i = 0; i < W.count; i++) {
    const x = R() * s, y = R() * s, L = W.len * (0.6 + 0.8 * R());
    g.beginPath(); g.moveTo(x - L, y);
    g.quadraticCurveTo(x - L / 2, y - L * 0.35, x, y); g.quadraticCurveTo(x + L / 2, y + L * 0.35, x + L, y);
    g.stroke();
  }
  g.globalAlpha = 1;
};
/** where piece p meets the water surface (y = 0): [x half, z half] for a box, a radius for a round piece, or null */
export function waterline(p) {
  const y = p.at[1], spans = (h) => y - h / 2 <= 0.05 && y + h / 2 >= 0;
  if (p.shape === "box") return spans(p.size[1]) ? [p.size[0] / 2, p.size[2] / 2] : null;
  if (p.shape === "cyl") return spans(p.size[2]) ? Math.max(p.size[0], p.size[1]) : null;
  const r = p.size[0], sy = p.shape === "mound" ? p.size[1] : 1, k = r * r - (y / sy) ** 2;
  return k > 0 ? Math.sqrt(k) : null;
}
/** foam where a piece stands in the water: a scalloped band just outside its waterline, a child of the piece's mesh
 *  (it moves and hides with it) */
function foam(b, p, mesh) {
  const half = waterline(p);
  if (half === null) return;
  const F = STYLE.water.foam, R = rng(b.seed, "foam", ...p.at), n = 48, pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), w = F.width * (0.6 + 0.8 * R());
    const k = Array.isArray(half) ? 1 / Math.max(Math.abs(c) / half[0], Math.abs(s) / half[1]) : half;
    pts.push(new THREE.Vector2(c * (k + w), s * (k + w)));
  }
  const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: F.color, transparent: true, opacity: F.alpha, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(0, 0.012 - p.at[1], 0); // just over the water surface, under the piece
  mesh.add(m);
}


// --- piece textures (set JSON `texture`): a pattern drawn over the marker fill in a darker / lighter shade of the piece's colour
const shade = (c, k) => new THREE.Color(c).multiplyScalar(k).getStyle();
export const TEXTURES = {
  bricks: (c) => (g, s) => { // six courses, joints staggered per course
    g.strokeStyle = shade(c, 0.7); g.lineWidth = 4;
    for (let r = 0; r <= 6; r++) { const y = (r * s) / 6; g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
    for (let r = 0; r < 6; r++) for (let i = 0; i < 3; i++) {
      const x = ((i + (r % 2) / 2) * s) / 3; g.beginPath(); g.moveTo(x, (r * s) / 6); g.lineTo(x, ((r + 1) * s) / 6); g.stroke();
    }
  },
  planks: (c) => (g, s, R) => { // vertical boards with a few grain ticks
    g.strokeStyle = shade(c, 0.72); g.lineWidth = 4;
    for (let i = 0; i <= 4; i++) { const x = (i * s) / 4; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s); g.stroke(); }
    g.lineWidth = 2; g.strokeStyle = shade(c, 0.85);
    for (let i = 0; i < 18; i++) { const x = R() * s, y = R() * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1, y + 20 + R() * 30); g.stroke(); }
  },
  tiles: (c) => (g, s) => { // a checker of two close tones with thin grout
    g.fillStyle = shade(c, 0.93);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) g.fillRect((i * s) / 4, (j * s) / 4, s / 4, s / 4);
    g.strokeStyle = shade(c, 0.78); g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { const v = (i * s) / 4; g.beginPath(); g.moveTo(v, 0); g.lineTo(v, s); g.moveTo(0, v); g.lineTo(s, v); g.stroke(); }
  },
  marble: (c) => (g, s, R) => { // a few long wandering veins, light and dark
    g.lineWidth = 3; g.lineCap = "round";
    for (let i = 0; i < 7; i++) {
      g.strokeStyle = i % 2 ? shade(c, 0.86) : shade(c, 1.08); g.globalAlpha = 0.55;
      let x = R() * s, y = 0; g.beginPath(); g.moveTo(x, y);
      while (y < s) { y += 20 + R() * 30; x += (R() - 0.5) * 50; g.lineTo(x, y); }
      g.stroke();
    }
    g.globalAlpha = 1;
  },
  wood: (c) => (g, s, R) => { // weathered timber: long grain lines along the length, a few knots, dark board seams
    g.lineCap = "round";
    for (let i = 0; i < 22; i++) { const y = R() * s; g.strokeStyle = shade(c, i % 3 ? 0.8 : 1.12); g.lineWidth = 1.5 + R() * 2; g.globalAlpha = 0.7;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y + (R() - 0.5) * 14, s * 0.7, y + (R() - 0.5) * 14, s, y + (R() - 0.5) * 8); g.stroke(); }
    g.globalAlpha = 1; g.strokeStyle = shade(c, 0.62);
    for (let i = 0; i < 3; i++) { const x = R() * s, y = R() * s; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y, 9 + R() * 6, 5 + R() * 3, 0, 0, Math.PI * 2); g.stroke(); g.lineWidth = 2; g.beginPath(); g.ellipse(x, y, 4, 2.5, 0, 0, Math.PI * 2); g.stroke(); }
    g.lineWidth = 5; for (const y of [0, s / 2]) { g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
  },
  straw: (c) => (g, s, R) => { // a heap of dry stalks: many short strokes in light and dark, running off at an angle
    g.lineCap = "round";
    for (let i = 0; i < 160; i++) { const x = R() * s, y = R() * s, a = -1.1 + (R() - 0.5) * 0.7, l = 22 + R() * 30;
      g.strokeStyle = shade(c, 0.7 + R() * 0.55); g.lineWidth = 2 + R() * 2.5; g.globalAlpha = 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    g.globalAlpha = 1;
  },
  strata: () => (g, s, R) => { // cutaway ground: four soil layers in fixed earth colours (the piece colour is ignored), wavy
    const cols = ["#e8cf98", "#e2a552", "#c9714a", "#8f8796"], T = Math.PI * 2;
    const wave = (x, i) => (i * s) / 4 + Math.sin((x / s) * T * 2 + i * 1.7) * s * 0.018;
    g.fillStyle = cols[3]; g.fillRect(0, 0, s, s); // the layer above the tile's top edge wraps in from the last one
    g.lineWidth = 3; g.strokeStyle = "#5c4430";
    cols.forEach((col, i) => {
      g.beginPath(); g.moveTo(0, wave(0, i));
      for (let x = 8; x <= s; x += 8) g.lineTo(x, wave(x, i));
      g.lineTo(s, s); g.lineTo(0, s); g.closePath(); g.fillStyle = col; g.fill();
      g.beginPath(); g.moveTo(0, wave(0, i));
      for (let x = 8; x <= s; x += 8) g.lineTo(x, wave(x, i));
      g.stroke();
    });
    g.fillStyle = "#6e5a46"; g.globalAlpha = 0.6;
    for (let i = 0; i < 26; i++) { g.beginPath(); g.ellipse(R() * s, R() * s, 2 + R() * 3, 1.5 + R() * 2, R() * 3, 0, T); g.fill(); }
    g.globalAlpha = 1;
  },
  stone: (c) => (g, s, R) => { // irregular blocks: courses of uneven height, uneven joints
    g.strokeStyle = shade(c, 0.7); g.lineWidth = 4;
    for (let y = 0; y < s; ) {
      const h = s * (0.16 + R() * 0.12); g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke();
      for (let x = s * R() * 0.3; x < s; x += s * (0.25 + R() * 0.2)) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, Math.min(s, y + h)); g.stroke(); }
      y += h;
    }
  },
};
/** a set piece's material options: its texture, tiled about every 1.4 world units on a box (a flat decal: across its
 *  top, width x depth) */
const texOpts = (p) => {
  if (!p.texture) return {};
  const flat = p.shape === "box" && p.size[1] <= 0.05, n = (v) => Math.max(1, Math.round(v / 1.4));
  return { pattern: TEXTURES[p.texture](p.color), repeat: p.shape !== "box" ? [1, 1] : [n(p.size[0]), n(p.size[flat ? 2 : 1])] };
};

/** a soft pool of light on the floor: an additive radial disc (set JSON `lights`), no light objects */
function glow(b, L) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64), col = new THREE.Color(L.color);
  const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
  gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.45, `rgba(${rgb},0.4)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * L.radius, 2 * L.radius), new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: L.strength ?? 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(L.at[0], 0.015, L.at[2]);
  m.userData.kind = "floor"; // scrolls with the ground in a travel shot
  b.group.add(m);
}

/** plane size [w, h] for a label of text aspect `aspect` (canvas w / h) on a face faceW x faceH: its height is
 *  L.size x LABEL_PAD (the text plus its margin), shrunk to fit the face */
const LABEL_PAD = 1.4;
export function labelFit(L, aspect, faceW, faceH) {
  const h = (L.size ?? 0.3) * LABEL_PAD, w = h * aspect, k = Math.min(1, (faceW * 0.94) / w, (faceH * 0.94) / h);
  return [w * k, h * k];
}

/** text on a box piece (set JSON `label`): an unlit plane just off its front face, or across its top when the box is a
 *  flat decal (a floor marking). A child of the piece's mesh: it moves and hides with it. */
function label(m, p) {
  const L = p.label, flat = p.size[1] <= DECAL_H, F = 64, pad = 0.2 * F;
  const c = document.createElement("canvas"), g = c.getContext("2d"), font = `bold ${F}px Impact, "Arial Black", sans-serif`;
  g.font = font;
  c.width = Math.ceil(g.measureText(L.text).width + 2 * pad); c.height = Math.ceil(F * LABEL_PAD);
  g.font = font; g.textAlign = "center"; g.textBaseline = "middle";
  if (L.plate) {
    g.fillStyle = L.plate; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(3, 3, c.width - 6, c.height - 6);
  }
  g.fillStyle = L.color ?? INK; g.fillText(L.text, c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const [w, h] = labelFit(L, c.width / c.height, p.size[0], flat ? p.size[2] : p.size[1]);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  if (flat) { plane.rotation.x = -Math.PI / 2; plane.position.y = p.size[1] / 2 + 0.006; }
  else plane.position.z = p.size[2] / 2 + 0.008;
  m.add(plane);
}

/** the four corners of a light shaft (set JSON `shafts`): top edge at the window, bottom edge on the floor, leaning
 *  `angle` degrees toward +x and flaring to 1.6 x the width. Flat [x, y, z] x 4: top-left, top-right, bottom-left, bottom-right. */
export function shaftQuad(L) {
  const [x, y, z] = L.at, w = L.width ?? 0.8, dx = y * Math.tan(((L.angle ?? 25) * Math.PI) / 180);
  return [x - w / 2, y, z, x + w / 2, y, z, x + dx - w * 0.8, 0.02, z, x + dx + w * 0.8, 0.02, z];
}

/** a slanted beam from a window or lamp to the floor: a soft additive strip (bright at the top, fading out toward the
 *  floor and at its sides) plus a floor pool where it lands. No light objects. */
function shaft(b, L) {
  const c = document.createElement("canvas"); c.width = 64; c.height = 256;
  const g = c.getContext("2d"), col = new THREE.Color(L.color ?? "#fff0c2");
  const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
  const side = g.createLinearGradient(0, 0, 64, 0);
  side.addColorStop(0, `rgba(${rgb},0)`); side.addColorStop(0.5, `rgba(${rgb},1)`); side.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = side; g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = "destination-in";
  const fade = g.createLinearGradient(0, 0, 0, 256);
  fade.addColorStop(0, "rgba(0,0,0,1)"); fade.addColorStop(1, "rgba(0,0,0,0.12)");
  g.fillStyle = fade; g.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(shaftQuad(L), 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
  geo.setIndex([0, 2, 1, 1, 2, 3]);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: L.strength ?? 0.3, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, fog: false }));
  m.userData.kind = "backdrop"; // scrolls with the scenery in a travel shot
  b.group.add(m);
  const q = shaftQuad(L), landX = (q[6] + q[9]) / 2;
  glow(b, { at: [landX, 0, L.at[2]], color: L.color ?? "#fff0c2", radius: (L.width ?? 0.8) * 1.3, strength: L.strength ?? 0.3 });
}

function roads(b, list) {
  list.forEach((r) => {
    const mat = b.mat(r.color, null, [1, 1], "flat");
    mat.side = THREE.DoubleSide; mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    const m = b.place(new THREE.Mesh(roadStrip(r), mat), [0, 0, 0], { outline: false, floor: true, name: "road" });
    (b.group.userData.buildable ??= []).push({ kind: "road", meshes: [m] }); // @fx build: drawn along its length
  });
}

/** the scenery kit (schema SetScenery): each kind is a few set primitives around its spot, turned by rot_y_deg about it.
 *  Seeded (seed + position), so a part renders the same every time. Outlined like every other piece. */
const TREE = ["#4f9d5d", "#3f8a55", "#6aa84f"], WALL = ["#e0b589", "#c9d6df", "#d98e73", "#e8d9a8"];
function scenery(b, list) {
  list.forEach((sc, i) => {
    const R = rng(b.seed, "scenery", i, sc.seed), s = sc.scale, a = (sc.rot_y_deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    const at = (x, y, z) => [sc.at[0] + (x * c + z * sn) * s, y * s, sc.at[1] + (-x * sn + z * c) * s]; // local -> world, turned about y
    const rot = [0, a, 0], id = b.pieces.size;
    (b.group.userData.buildable ??= []).push({ kind: sc.kind, piece: id, at: sc.at }); // @fx build: pops in, in list order
    b.piece(() => {
      if (sc.kind === "tree") {
        b.cyl(0.12 * s, 0.17 * s, 1.3 * s, "#7a5230", at(0, 0.65, 0));
        b.ball((0.65 + 0.25 * R()) * s, TREE[Math.floor(R() * TREE.length)], at(0, 1.7, 0));
      } else if (sc.kind === "lamppost") {
        b.cyl(0.05 * s, 0.06 * s, 3.2 * s, "#2f3a40", at(0, 1.6, 0));
        b.ball(0.2 * s, "#fff3b0", at(0, 3.25, 0));
      } else if (sc.kind === "building") {
        const w = (2.4 + 1.2 * R()) * s, h = (2.5 + 2.5 * R()) * s, col = WALL[Math.floor(R() * WALL.length)];
        b.box(w, h, 2 * s, col, [at(0, 0, 0)[0], h / 2, at(0, 0, 0)[2]], { rot });
        b.box(w + 0.2 * s, 0.25 * s, 2.2 * s, "#8d5a4a", [at(0, 0, 0)[0], h + 0.125 * s, at(0, 0, 0)[2]], { rot });
      } else { // barrier: a striped bar on two feet
        b.box(1.6 * s, 0.25 * s, 0.12 * s, "#e63946", at(0, 0.75, 0), { rot });
        b.box(0.8 * s, 0.25 * s, 0.13 * s, "#ffffff", at(0.4, 0.75, 0), { rot });
        for (const x of [-0.7, 0.7]) b.box(0.1 * s, 0.75 * s, 0.1 * s, "#444b52", at(x, 0.375, 0), { rot });
      }
    });
  });
}

const EARTH_EXTRA = 24; // a cutaway's earth runs this far below its slice: the reveal (main.js) never shows the void under it
const DECAL_H = 0.05; // a box this flat (world units) is a floor decal: exempt from the stage clearance check
export function custom(b, spec, wide = false) {
  const water = isWater(spec);
  b.group.userData.water = water;
  const cut = spec.cutaway; // a cross-section: the ground stops at the stage's front edge (z 0.5), its soil layers show below
  if (spec.kind === "indoor") {
    b.box(14, 0.1, cut ? 4 : 12, spec.floor, [0, -0.05, cut ? -1.5 : 2.5], { outline: false, floor: true, repeat: [4, cut ? 1 : 3] });
    b.box(14, 6, 0.2, spec.back, [0, 3, -2.7], { outline: false, backdrop: true, repeat: [5, 2] });
    roomFinish(b, spec.back);
    if (cut) b.box(14, cut + EARTH_EXTRA, 4, null, [0, -0.1 - (cut + EARTH_EXTRA) / 2, -1.5], { outline: false, floor: true, pattern: TEXTURES.strata(), repeat: [3, Math.ceil((cut + EARTH_EXTRA) / 4)] });
  } else {
    b.box(140, 0.1, cut ? 60 : 100, spec.floor, [0, -0.07, cut ? -29.5 : -38], { outline: false, floor: true, repeat: [28, cut ? 12 : 20], pattern: water ? waves : null });
    sky(b, spec.back, "#f7f1e1");
    const hs = new THREE.Color(spec.floor).getHSL({});
    const wild = hs.s > 0.2 && hs.h * 360 > 30 && hs.h * 360 < 170; // greens, yellows, dry scrub: not snow, sea or tarmac
    if (!water && !cut && (spec.tufts ?? wild)) tufts(b, spec.floor); // spec.tufts: false keeps a beach bare, true adds them anyway
    if (cut) b.box(140, cut + EARTH_EXTRA, 60, null, [0, -0.12 - (cut + EARTH_EXTRA) / 2, -29.5], { outline: false, floor: true, pattern: TEXTURES.strata(), repeat: [28, Math.ceil((cut + EARTH_EXTRA) / 4)] });
  }
  for (const p of spec.pieces || []) {
    const opts = { backdrop: p.backdrop, outline: p.outline ?? true, decal: p.shape === "box" && p.size[1] <= DECAL_H, ...texOpts(p) };
    b.piece(() => {
      const m = p.shape === "box" ? b.box(...p.size, p.color, p.at, opts) : p.shape === "cyl" ? b.cyl(...p.size, p.color, p.at, opts)
        : p.shape === "ball" ? b.ball(p.size[0], p.color, p.at, opts) : b.mound(p.size[0], p.size[1], p.color, p.at, opts);
      if (water) foam(b, p, m);
      if (p.label) label(m, p);
    });
  }
  // top_view: the set seen from above. Built like pieces but flagged decal (no stage clearance, never blocks a view) and
  // hidden; camera.js shows them while the camera is up high (a bird's-eye climb)
  for (const p of spec.top_view || []) {
    const opts = { backdrop: p.backdrop, outline: p.outline ?? true, decal: true, ...texOpts(p) };
    const m = p.shape === "box" ? b.box(...p.size, p.color, p.at, opts) : p.shape === "cyl" ? b.cyl(...p.size, p.color, p.at, opts)
      : p.shape === "ball" ? b.ball(p.size[0], p.color, p.at, opts) : b.mound(p.size[0], p.size[1], p.color, p.at, opts);
    for (const x of [m, m.userData.hull]) if (x) { x.visible = false; (b.group.userData.topView ??= []).push(x); }
  }
  roads(b, spec.roads || []);
  scenery(b, spec.scenery || []);
  for (const L of spec.lights || []) glow(b, L);
  for (const L of spec.shafts || []) shaft(b, L);
  // World Objects are reusable, named scene instances. They are deliberately separate from held props: their
  // geometry is authored in object-local coordinates and translated to the instance placement in the set.
  for (const spot of spec.objects || []) {
    const instance = wide && spot.at_wide ? { ...spot, at: spot.at_wide } : spot; // a 16:9 frame: its wide spot
    const object = lookup("objects", instance.object);
    if (object.look === "card") { setCard(b, object, instance); continue; }
    const recolour = instance.color && object.pieces?.[0]?.color; // a colour variant: the item's main colour, here
    for (const p of object.pieces || []) {
      const at = [p.at[0] + instance.at[0], p.at[1] + instance.at[1], p.at[2] + instance.at[2]];
      const placed = { ...p, at, ...(recolour && p.color === recolour ? { color: instance.color } : {}) };
      const opts = { backdrop: p.backdrop, outline: p.outline ?? true, ...texOpts(p) };
      b.piece(() => {
        const col = placed.color;
        const m = p.shape === "box" ? b.box(...p.size, col, at, opts) : p.shape === "cyl" ? b.cyl(...p.size, col, at, opts)
          : p.shape === "ball" ? b.ball(p.size[0], col, at, opts) : b.mound(p.size[0], p.size[1], col, at, opts);
        if (water) foam(b, placed, m);
        if (p.label) label(m, p);
      });
    }
  }
}

/** a card World Item placed in a set: standing on `at` (a sky / back card: centred on it), facing +z, animated every
 *  frame (items.js updateCard). Sky and back cards are backdrop (never hidden, parallax by depth in travel shots);
 *  the others are prop pieces with the usual stage clearance. */
function setCard(b, def, inst) {
  const c = itemCard(def, { color: inst.color, accent: inst.accent, tag: inst.id, seed: b.seed });
  c.y = inst.at[1];
  const opts = { outline: false, backdrop: def.layer === "sky" || def.layer === "back" };
  if (def.layer === "sky") (b.group.userData.sky ??= []).push(c); // main.js lifts them in low angles (skyLift)
  if (opts.backdrop) b.place(c.root, inst.at, opts);
  else b.piece(() => b.place(c.root, inst.at, opts));
  b.anim((t, n) => updateCard(c, { t, boil: Math.floor(n / BOIL_FRAMES), state: inst.state }));
}
