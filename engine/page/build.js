// split from world.js
import * as THREE from "three";
import { rng } from "./rng.js";
import { lookup } from "./library.js";
import { trimPath, routePoints, layout, extent } from "./worldlayout.js";
import { Builder } from "./builder.js";
import { BACKGROUND, FOG, STRENGTH, countryside, dirt_road, office, orchard, room, stadium, street } from "./builtin.js";
import { TEXTURES, custom } from "./custom.js";
import { grass } from "./materials.js";
import { SETS, VARIANTS } from "./setlist.js";
import { movers } from "./travel.js";


/** build one set (one of its prop variants) into a new group; wide: a 16:9 frame (placed items take their at_wide): built in, else the library's (unknown: throws) */
export function buildSet(name, seed, variant = 0, wide = false) {
  if (!SETS.includes(name)) {
    const spec = lookup("sets", name), group = new THREE.Group();
    const b = new Builder(group, `${seed}:${name}`);
    custom(b, spec, wide);
    if (spec.kind === "outdoor" && !spec.cutaway) b.apron(); // a cross-section ends at its front edge: no ground beyond it
    return finish(group, spec.back, spec.kind === "outdoor" ? [18, 80] : null);
  }
  const group = new THREE.Group();
  const b = new Builder(group, `${seed}:${name}`, STRENGTH[name] ?? 1);
  const v = VARIANTS[name] ? variant % VARIANTS[name] : 0;
  const R = VARIANTS[name] ? rng(seed, "set", name, v) : rng(seed, "set", name); // old sets: unchanged output
  ({ room, office, street, dirt_road, countryside, orchard, stadium })[name](b, R, v);
  if (FOG[name]) b.apron();
  return finish(group, BACKGROUND[name], FOG[name]);
}

/** a world's landmarks (mountains, walls: schemas Landmark) as one group in map coordinates. decal + backdrop: they are exempt
 *  from the stage clearance check (it is about the stage, and these are placed on the map, never on a stage: the schema keeps
 *  them 9+ units from every place's centre) */
/** a mountain: three peaks (the main one and two shoulders), each three stacked frusta along a curved (steep-topped) profile: a
 *  grass skirt, moss slopes, a bare rock cap. The grass colour is the landmark's; moss is its darker, yellower tone. size: base
 *  radius, height. at: the centre of the base. */
function mountain(b, [x, y, z], R, H, color, outline) {
  const hsl = new THREE.Color(color).getHSL({});
  const moss = new THREE.Color().setHSL(hsl.h + 0.03, Math.min(1, hsl.s * 0.9), hsl.l * 0.68).getStyle();
  const rock = new THREE.Color().setHSL(0.09, 0.1, 0.5).getStyle();
  const o = { outline, backdrop: true, decal: true };
  for (const [dx, dz, rs, hs] of [[0, 0, 1, 1], [-0.62, 0.14, 0.7, 0.6], [0.64, 0.1, 0.62, 0.52]]) { // [x, z in base radii, radius share, height share]
    const r = R * rs, h = H * hs, cx = x + dx * R, cz = z + dz * R, rad = (t) => r * Math.pow(1 - t, 1.6) + 0.01;
    const band = (t0, t1, col, pattern) => b.cyl(rad(t1), rad(t0), (t1 - t0) * h, col, [cx, y + ((t0 + t1) / 2) * h, cz], { ...o, pattern });
    band(0, 0.42, color, grass(color, 140));
    band(0.38, 0.8, moss, grass(moss, 100));
    band(0.74, 1, rock, TEXTURES.stone(rock));
  }
}

function landmarks(list, seed) {
  const g = new THREE.Group(), b = new Builder(g, `${seed}:landmarks`);
  for (const p of list) {
    const o = { outline: p.outline, backdrop: true, decal: true };
    if (p.shape === "mountain") mountain(b, p.at, p.size[0], p.size[1], p.color, p.outline);
    else if (p.shape === "box") b.box(...p.size, p.color, p.at, o);
    else if (p.shape === "cyl") b.cyl(...p.size, p.color, p.at, o);
    else if (p.shape === "ball") b.ball(p.size[0], p.color, p.at, o);
    else b.add(new THREE.SphereGeometry(p.size[0], 28, 12, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, p.size[1], 1), b.mat(p.color), p.at, o); // a dome sitting on y = at[1]
  }
  return g;
}

const SURFACE = { road: "#c9a96e", river: "#5aa9d8", sea: "#3f7fc4" };
const ROUTE_TRIM = 14; // units left bare at each end: the stage's own floor

/** a world's routes as flat strips on the ground in map coordinates (a segment per stretch, a disc at each bend), the stage
 *  end of each cut off (trimPath). Decals: flat, so exempt from the stage clearance check like a rug. */
function routeStrips(world, seed) {
  const g = new THREE.Group(), b = new Builder(g, `${seed}:routes`);
  for (const r of world.routes ?? []) {
    const pts = trimPath(routePoints(world, r) ?? [], ROUTE_TRIM), color = SURFACE[r.surface] ?? SURFACE.road, o = { outline: false, decal: true, floor: true };
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], dx = x1 - x0, dz = z1 - z0;
      b.box(Math.hypot(dx, dz), 0.02, r.width, color, [(x0 + x1) / 2, 0.012, (z0 + z1) / 2], { ...o, rot: [0, -Math.atan2(dz, dx), 0] });
      if (i) b.cyl(r.width / 2, r.width / 2, 0.02, color, [x0, 0.012, z0], o); // fills the bend
    }
  }
  return g;
}

/** the gold name plate of a banner: a pointed-sided plate with a gem at each end, the place's name on it */
function plateTexture(name) {
  const W = 1024, H = 256, c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"), path = (i = 8) => { x.beginPath(); x.moveTo(52, i); x.lineTo(W - 52, i); x.lineTo(W - i, H / 2); x.lineTo(W - 52, H - i); x.lineTo(52, H - i); x.lineTo(i, H / 2); x.closePath(); };
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#ffd36b"); g.addColorStop(0.55, "#f2a02c"); g.addColorStop(1, "#d9801a");
  path(); x.fillStyle = g; x.fill(); x.lineWidth = 12; x.strokeStyle = "#8a4b0f"; x.stroke();
  x.lineWidth = 4; x.strokeStyle = "#ffe9a8"; path(26); x.stroke();
  let px = 190; x.font = `900 ${px}px sans-serif`; // as large as the plate allows
  while (x.measureText(name).width > W - 150 && px > 30) { px -= 6; x.font = `900 ${px}px sans-serif`; }
  x.textAlign = "center"; x.textBaseline = "middle"; x.lineWidth = 14; x.lineJoin = "round"; x.strokeStyle = "#ffe9a8"; x.strokeText(name, W / 2, H / 2 + 8); x.fillStyle = "#3a1a04"; x.fillText(name, W / 2, H / 2 + 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** one place marker: a gold pole with a cross rod and a hanging swallow-tail banner (red cloth, gold name plate) leaning back
 *  to face a camera looking down. s: the size unit. userData.cloth is the leaning part (it stays flat, facing +z, in the group). */
function banner(name, s) {
  const g = new THREE.Group(), gold = new THREE.MeshBasicMaterial({ color: "#e0a526", fog: false }), red = new THREE.MeshBasicMaterial({ color: "#c93a2c", side: THREE.DoubleSide, fog: false });
  const part = (geo, mat, at) => { const m = new THREE.Mesh(geo, mat); m.position.set(...at); g.add(m); return m; };
  const T = 5.4 * s; // the rod is tall: the banner hangs near the camera, the rod's foot points at the place
  part(new THREE.ConeGeometry(0.2 * s, 0.6 * s, 12), gold, [0, 0.3 * s, 0]).rotation.x = Math.PI; // the tip on the ground
  part(new THREE.CylinderGeometry(0.1 * s, 0.1 * s, T, 10), gold, [0, T / 2, 0]);
  part(new THREE.CylinderGeometry(0.07 * s, 0.07 * s, 3.4 * s, 8), gold, [0, T - 0.1 * s, 0]).rotation.z = Math.PI / 2;
  for (const dx of [-1.7, 1.7]) part(new THREE.SphereGeometry(0.15 * s, 10, 8), gold, [dx * s, T - 0.1 * s, 0]);
  const cloth = new THREE.Group(); cloth.position.set(0, T - 0.1 * s, 0); cloth.rotation.x = -rad(76); g.add(cloth); // faces the camera of the climb
  const w = 1.6 * s, h = 3.2 * s, sh = new THREE.Shape(); // hangs from the rod: top edge at y 0, swallow-tail at the bottom
  sh.moveTo(-w, 0); sh.lineTo(w, 0); sh.lineTo(w, -h); sh.lineTo(0, -h + 0.8 * s); sh.lineTo(-w, -h); sh.closePath();
  cloth.add(new THREE.Mesh(new THREE.ShapeGeometry(sh), red));
  const hem = new THREE.Mesh(new THREE.PlaneGeometry(2 * w, 0.2 * s), gold); hem.position.set(0, -0.1 * s, 0.01 * s); cloth.add(hem);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(6 * s, 1.5 * s), new THREE.MeshBasicMaterial({ map: plateTexture(name), transparent: true, fog: false }));
  plate.position.set(0, 1.1 * s, 0.015 * s); cloth.add(plate); // the name plate sits above the rod, wider than the cloth
  return g;
}
const rad = (d) => (d * Math.PI) / 180;

/** a place's title: the library set's name, else its id as words */
function placeName(id) {
  try { const n = lookup("sets", id)?.name; if (n) return n; } catch { /* built-in set */ }
  return id.replace(/[_-]/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** Put the other places of `world` around the set being filmed (`cur`, already built into `group`): each one is its set built
 *  again, without its sky and ground sheet (the filmed set's ground runs on beyond its floor) and with its floor a hair below
 *  the others' so overlapping floors never flicker, then moved and turned by worldlayout; the landmarks stand in map
 *  coordinates. Static (no ambient animation). group.userData.neighbours is the lot (main.js hides it in travel shots).
 *  A set that is no place of the world is left alone. */
export function addWorld(group, world, cur, seed, wide = false) {
  const L = layout(world, cur);
  if (!L) return;
  const root = new THREE.Group();
  root.position.set(L.root.x, 0, L.root.z);
  root.rotation.y = L.root.rot;
  const wraps = [];
  L.places.forEach((p, i) => {
    const g = buildSet(p.set, seed, 0, wide), wrap = new THREE.Group();
    wraps.push(wrap);
    for (const m of [...g.children]) {
      if (m.userData.far || m.userData.apron) continue;
      if (m.userData.kind === "floor") m.position.y -= 0.03 * (i + 1);
      wrap.add(m);
    }
    wrap.userData.set = p.set;
    wrap.position.set(p.x, 0, p.z);
    wrap.rotation.y = p.rot;
    root.add(wrap);
  });
  if (world.landmarks?.length) {
    const lm = landmarks(world.landmarks, seed);
    lm.position.y = -0.45; // y 0 is the ground: the ground sheet's top is at -0.45, so a landmark at y 0 stood in the air
    root.add(lm);
  }
  if (world.routes?.length) root.add(routeStrips(world, seed));
  group.add(root);
  group.userData.neighbours = root;
  const box = extent(world, cur);
  group.userData.worldBox = box;
  group.userData.worldFit = extent(world, cur, 30, false); // what `@cam ... ascend on world` fits (camera.js shotCamera): the places, not the far scenery (mountains stay at the frame's edge, the places fill it)
  // place markers for the bird's-eye: a banner at every place (the filmed one too), in the stage's frame; main.js swaps them for the neighbours' sets
  const flags = new THREE.Group(), c = Math.cos(L.root.rot), sn = Math.sin(L.root.rot);
  const spots = world.places.map((p) => (p.set === cur ? [0, 0] : [L.root.x + p.at[0] * c + p.at[1] * sn, L.root.z - p.at[0] * sn + p.at[1] * c]));
  let gap = Infinity; // the closest two places: a plate (6 units wide) must fit between them, so the names never overlap
  spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => { gap = Math.min(gap, Math.hypot(a[0] - b[0], a[1] - b[1])); }));
  const s = Math.min(0.1 * Math.max(box.hx, box.hz), 0.09 * gap);
  world.places.forEach((p, i) => { const f = banner(placeName(p.set), s); f.position.set(spots[i][0], 0, spots[i][1]); f.userData.set = p.set; f.userData.s = s; flags.add(f); });
  flags.visible = false;
  group.add(flags);
  group.userData.places = wraps; // the neighbours' sets (landmarks and routes stay in view from above)
  group.userData.flags = flags;
}

/** lights, background, fog and travel movers: the same for every set */
function finish(group, background, fog) {
  group.userData.background = new THREE.Color(background);
  group.userData.far = group.children.filter((m) => m.userData.far); // sky card and clouds: main.js hides them in a world's bird's-eye shots
  if (fog) group.userData.fog = new THREE.Fog(background, ...fog);
  group.updateMatrixWorld(true);
  group.userData.movers = movers(group);
  return group;
}
