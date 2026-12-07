// split from world.js
import { STYLE, INK } from "./style.js";
import * as THREE from "three";
import { rng } from "./rng.js";

export const STAGE = { x: 2.2, behind: -1.0, front: 0.6 };
const H_PX = 1920; // frame height: the outline width is set in screen px of the final frame

// shared uniforms of every set material and outline (one program each, updated per frame by setInk)
const D = STYLE.depth;
const LAMPS = 4; // point lights a frame can carry (fire, explosions)
const U = {
  inkPx: { value: STYLE.ink.width }, inkLump: { value: STYLE.ink.lump }, inkBoil: { value: 0 }, inkH: { value: H_PX },
  shadeTop: { value: new THREE.Color() }, shadeSide: { value: new THREE.Color() }, shadeUnder: { value: new THREE.Color() },
  shadeKey: { value: new THREE.Vector3(...STYLE.shade.keyDir).normalize() }, shadeKeyMin: { value: STYLE.shade.keyMin },
  hazeColor: { value: new THREE.Color(0xffffff) }, haze: { value: new THREE.Vector3(D.near, D.far, D.max) },
  shadeLook: { value: new THREE.Vector4(STYLE.shade.soft, STYLE.shade.ao, STYLE.shade.aoH, STYLE.shade.rim) },
  shadeShine: { value: STYLE.shade.shine }, keyTint: { value: new THREE.Color(1, 1, 1) }, rimCol: { value: new THREE.Color(1, 1, 1) },
  lampPos: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) }, lampCol: { value: Array.from({ length: LAMPS }, () => new THREE.Color()) },
};
/** per frame: the boil step (main.js: frame / BOIL_FRAMES; outlines re-wobble with the characters' lines) and the
 *  colour far scenery hazes toward (the set's background) */
export function setInk(boil, hazeColor, outdoor = false, mood = null) {
  U.inkBoil.value = boil;
  const M = mood && STYLE.mood[mood];
  U.keyTint.value.set(M?.key ?? 0xffffff).lerp(new THREE.Color(1, 1, 1), 0.55); // a dusk sun warms every lit face, night cools them
  U.rimCol.value.set(M?.key ?? "#cfe0ff").lerp(new THREE.Color(1, 1, 1), 0.35);
  U.shadeKey.value.set(...(M?.keyDir ?? STYLE.shade.keyDir)).normalize();
  setLamps([]);
  if (hazeColor) U.hazeColor.value.copy(hazeColor);
  const [top, side, under] = toneColors(outdoor);
  U.shadeTop.value.copy(top); U.shadeSide.value.copy(side); U.shadeUnder.value.copy(under);
}
/** the distance haze (by depth behind the stage) fades out as the camera climbs 6..20 up: a bird's-eye sees the far ground, not a pale wall of sky colour */
export function setHazeAlt(y) { U.haze.value.z = D.max * (1 - Math.min(1, Math.max(0, (y - 6) / 14))); }
/** the shade ramp as colours [top, side, under]: grey multipliers, warmed (key) and cooled (shadow side) outdoors when
 *  style.js light.outdoor is on. Pure colour ramp, no light objects. */
export function toneColors(outdoor) {
  const S = STYLE.shade, L = STYLE.light, warm = outdoor && L.outdoor;
  const tint = (k, col, share) => new THREE.Color(k, k, k).multiply(warm ? new THREE.Color(1, 1, 1).lerp(new THREE.Color(col), share) : new THREE.Color(1, 1, 1));
  return [tint(S.top, L.key, 1), tint(S.side, L.key, L.sideWarm), tint(S.under, L.cool, 1)];
}
/** point lights of this frame (up to LAMPS): [{ x, y, z, r (reach, world units), c: [r, g, b] (colour x intensity) }], from a fire or a blast */
export function setLamps(list) {
  U.lampPos.value.forEach((v, i) => { const l = list[i]; v.set(l ? l.x : 0, l ? l.y : 0, l ? l.z : 0, l ? l.r : 0); if (l) U.lampCol.value[i].setRGB(...l.c); else U.lampCol.value[i].setRGB(0, 0, 0); });
}
setInk(0);

// distance tint (atmospheric perspective): by depth behind the stage (-z), from haze.x (none) to haze.y (haze.z share)
const HAZE_V = ["varying vec3 vInkW;\n", "#include <begin_vertex>\n  vInkW = (modelMatrix * vec4(transformed, 1.0)).xyz;"];
const HAZE_F = ["varying vec3 vInkW;\nuniform vec3 hazeColor, haze;\n",
  "\n  diffuseColor.rgb = mix(diffuseColor.rgb, hazeColor, haze.z * smoothstep(haze.x, haze.y, -vInkW.z));"];

// outline: pushed out along inkNormal (the merged normal at a corner: no gaps) by inkPx screen px, its width lumped by
// three harmonics of world position (like stickman.js wobble), re-seeded every boil step; hazes with distance
function outlineShader(sh) {
  Object.assign(sh.uniforms, U);
  sh.vertexShader = "attribute vec3 inkNormal;\nuniform float inkPx, inkLump, inkBoil, inkH;\n" + HAZE_V[0] + sh.vertexShader
    .replace("#include <begin_vertex>", HAZE_V[1]).replace("#include <project_vertex>", `
    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    vec3 wp = vInkW;
    float b = inkBoil * 1.618;
    float lump = 1.0 + inkLump * (sin(dot(wp, vec3(2.9, 1.7, 2.3)) + b) + 0.6 * sin(dot(wp, vec3(-4.3, 3.1, 1.1)) + 2.0 * b)
      + 0.4 * sin(dot(wp, vec3(6.7, -5.3, 3.7)) + 3.0 * b)) / 2.0;
    vec4 clip = projectionMatrix * mvPosition;
    float unitsPerPx = 2.0 * clip.w / (projectionMatrix[1][1] * inkH);
    mvPosition.xyz += normalize(normalMatrix * inkNormal) * inkPx * unitsPerPx * max(0.2, lump);
    gl_Position = projectionMatrix * mvPosition;`);
  // no distance haze here: an outline stays solid ink however far the piece is, so far fences and sheds keep their line
}
export const HULL = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
HULL.onBeforeCompile = outlineShader;

// two-tone: the surface colour (texture included) times a tone from its world normal: up-facing tops light, faces
// toward the key direction mid, faces away and undersides dark. Pure colour ramp, no light objects. Then the distance
// tint. Material defines: INK_FLAT (floors, foam: no tone), INK_SKY (no tone, no haze: the sky keeps its gradient).
function shadeShader(sh) {
  Object.assign(sh.uniforms, U);
  sh.vertexShader = "varying vec3 vInkN;\n" + HAZE_V[0] + sh.vertexShader.replace("#include <begin_vertex>",
    HAZE_V[1] + "\n  vInkN = normalize(mat3(modelMatrix) * normal);");
  sh.fragmentShader = `varying vec3 vInkN;
uniform float shadeKeyMin, shadeShine; uniform vec4 shadeLook, lampPos[${LAMPS}]; uniform vec3 shadeKey, shadeTop, shadeSide, shadeUnder, keyTint, rimCol, lampCol[${LAMPS}];
` + HAZE_F[0] + sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
  #if !defined(INK_SKY)
    vec3 n = normalize(vInkN), V = normalize(cameraPosition - vInkW);
    #ifndef INK_FLAT
      // soft two-tone: the key side blends into shade over shadeLook.x of cosine, tops fade in over the upward normals
      vec3 flank = mix(shadeUnder, shadeSide, smoothstep(shadeKeyMin - shadeLook.x, shadeKeyMin + shadeLook.x, dot(n, shadeKey)));
      vec3 tone = mix(flank, shadeTop, smoothstep(0.35, 0.7, n.y));
      tone = mix(tone, shadeUnder, smoothstep(-0.2, -0.5, n.y));
      // contact darkening: walls and props sit darker toward the floor
      tone *= 1.0 - shadeLook.y * (1.0 - smoothstep(0.0, shadeLook.z, vInkW.y)) * (1.0 - smoothstep(0.4, 0.8, n.y));
      diffuseColor.rgb *= tone * keyTint;
      // sky-coloured rim on the edge of a curved form
      diffuseColor.rgb += rimCol * shadeLook.w * pow(1.0 - max(dot(n, V), 0.0), 3.0) * smoothstep(-0.2, 0.5, n.y) * 0.5;
      #ifdef INK_SHINY
        float spec = pow(max(dot(n, normalize(shadeKey + V)), 0.0), 28.0);
        diffuseColor.rgb += shadeShine * smoothstep(0.35, 0.55, spec) * keyTint;
      #endif
    #endif
    // fire / blast light: warm, falling off with distance, strongest on faces turned toward it
    for (int i = 0; i < ${LAMPS}; i++) {
      vec3 d = lampPos[i].xyz - vInkW; float r = lampPos[i].w;
      if (r > 0.0) { float k = clamp(1.0 - length(d) / r, 0.0, 1.0); diffuseColor.rgb += lampCol[i] * k * k * (0.55 + 0.45 * max(dot(n, normalize(d)), 0.0)); }
    }
  #endif
  #ifndef INK_SKY${HAZE_F[1]}
  #endif`);
}
/** a set material: the painted map through the shade ramp; kind "flat" (floors) or "sky" picks a variant */
export function setMaterial(map, kind = null) {
  const m = new THREE.MeshBasicMaterial({ map });
  m.onBeforeCompile = shadeShader;
  if (kind === "flat") m.defines = { INK_FLAT: "" };
  if (kind === "sky") m.defines = { INK_SKY: "" };
  if (kind === "shiny") m.defines = { INK_SHINY: "" }; // glossy: glass, metal, a waxed floor (a toon highlight on the key side)
  return m;
}

/** outline geometry for a piece: subdivided so a long edge wobbles along its length, with inkNormal = the sum of the
 *  distinct normals meeting at each position (a box corner gets (1, 1, 1): each face moves out by the full width) */
export function hullGeometry(geo) {
  const P = geo.parameters, seg = (v) => Math.min(32, Math.max(1, Math.ceil(v / STYLE.ink.segment)));
  let g = geo;
  if (geo.type === "BoxGeometry") g = new THREE.BoxGeometry(P.width, P.height, P.depth, seg(P.width), seg(P.height), seg(P.depth));
  else if (geo.type === "CylinderGeometry") {
    g = new THREE.CylinderGeometry(P.radiusTop, P.radiusBottom, P.height, P.radialSegments, seg(P.height));
  }
  const pos = g.attributes.position, nor = g.attributes.normal, key = (i) => [0, 1, 2].map((k) => pos.array[i * 3 + k].toFixed(4)).join();
  const seen = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = key(i), n = [nor.getX(i), nor.getY(i), nor.getZ(i)], nk = n.map((v) => v.toFixed(2)).join();
    if (!seen.has(k)) seen.set(k, { sum: [0, 0, 0], dirs: new Set() });
    const e = seen.get(k);
    if (!e.dirs.has(nk)) { e.dirs.add(nk); n.forEach((v, j) => { e.sum[j] += v; }); }
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) out.set(seen.get(key(i)).sum, i * 3);
  g.setAttribute("inkNormal", new THREE.BufferAttribute(out, 3));
  return g;
}

/** marker-painted texture: flat base + seeded strokes (strength scales their contrast); pattern adds planks... */
export function paint(seed, key, base, pattern = null, strength = 1, size = 256, blotch = 1) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d"), R = rng(seed, "paint", key), col = new THREE.Color(base);
  g.fillStyle = col.getStyle(); g.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    const k = 1 + (R() * 0.2 - 0.1) * strength;
    g.strokeStyle = new THREE.Color(col.r * k, col.g * k, col.b * k).getStyle();
    g.globalAlpha = Math.min(0.7, 0.35 * strength); g.lineWidth = 6 + R() * 10; g.lineCap = "round";
    const x = R() * size, y = R() * size, a = R() * Math.PI;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 40, y + Math.sin(a) * 40); g.stroke();
  }
  g.globalAlpha = 1;
  const B = STYLE.blotch, Q = rng(seed, "blotch", key); // own stream: patterns below keep their layouts
  // blotches go on a scratch layer, blurred once onto the tile (smooths the gradient dither a stretched texture shows
  // as a grid). A filter set while filling would blur every one of the 81 fills: ~25x slower in software GL.
  const L = Object.assign(document.createElement("canvas"), { width: size, height: size }), lg = L.getContext("2d");
  for (let i = 0; blotch > 0 && i < B.count; i++) { // blotch: alpha factor (floors: STYLE.blotch.floor, 0 = none) // soft tone drift, wrapped so the tile stays seamless
    const x = Q() * size, y = Q() * size, r = size * (B.r0 + Q() * (B.r1 - B.r0));
    const t = Q() < 0.5 ? col.clone().lerp(new THREE.Color(1, 0.97, 0.9), 0.5) : col.clone().multiplyScalar(0.8); // own hue
    const rgb = [t.r, t.g, t.b].map((v) => Math.round(v * 255)).join(), a = B.alpha * blotch * (0.5 + 0.5 * Q()) * Math.min(1.5, strength);
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      const gr = lg.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      lg.fillStyle = gr; lg.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r);
    }
  }
  g.filter = "blur(2px)"; g.drawImage(L, 0, 0); g.filter = "none";
  if (pattern) pattern(g, size, R);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export const lines = (dir, n, col, w) => (g, s) => {
  g.strokeStyle = col; g.lineWidth = w;
  for (let i = 0; i <= n; i++) {
    const v = (i * s) / n;
    g.beginPath();
    if (dir === "h") { g.moveTo(0, v); g.lineTo(s, v); } else { g.moveTo(v, 0); g.lineTo(v, s); }
    g.stroke();
  }
};
/** poster: coloured sheet with one bold seeded shape and a caption bar */
export const poster = (ink) => (g, s, R) => {
  g.fillStyle = ink; g.strokeStyle = INK; g.lineWidth = 8;
  const x = s * (0.3 + R() * 0.4), y = s * (0.3 + R() * 0.3), r = s * (0.15 + R() * 0.1);
  g.beginPath();
  if (R() < 0.5) g.arc(x, y, r, 0, Math.PI * 2); else g.rect(x - r, y - r, 2 * r, 2 * r);
  g.fill(); g.stroke();
  g.fillRect(s * 0.2, s * 0.8, s * 0.6, s * 0.06);
};

/** ground cover: tufts of three blades scattered over the rows behind the cast, one mesh, swaying in a vertex shader that
 *  is a pure function of the frame's time (b.anim sets uT). The colours are the floor's own, darker at the root and
 *  lighter at the tip; farther tufts grow taller (`far` per unit of depth) so the field reads in the distance. */
export function tufts(b, floor) {
  const T = STYLE.ground?.tufts;
  if (!T?.count) return;
  const R = rng(b.seed, "tufts"), c = new THREE.Color(floor), hsl = c.getHSL({}), out = [], col = [];
  const shade = (l) => { const k = new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.1), Math.min(0.9, Math.max(0.05, hsl.l * l))).convertLinearToSRGB(); return [k.r, k.g, k.b]; };
  const root = shade(0.62), tip = shade(1.05);
  for (let i = 0; i < T.count; i++) {
    const x = (R() * 2 - 1) * T.spread, z = T.rows[0] + (T.rows[1] - T.rows[0]) * R(), h0 = (T.height[0] + (T.height[1] - T.height[0]) * R()) * (1 + -z * T.far);
    for (let k = 0; k < 3; k++) {
      const bx = x + (k - 1) * 0.07 + (R() - 0.5) * 0.04, w = 0.035 + 0.03 * R(), h = h0 * (0.6 + 0.5 * R()), lean = (R() - 0.5) * 0.12;
      out.push(bx - w, 0, z, bx + w, 0, z, bx + lean, h, z);
      col.push(...root, ...root, ...tip);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(out), 3));
  geo.setAttribute("col", new THREE.BufferAttribute(new Float32Array(col), 3));
  const mat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, sway: { value: T.sway }, hz: { value: T.hz } }, side: THREE.DoubleSide,
    vertexShader: "attribute vec3 col; varying vec3 vc; uniform float uT, sway, hz; void main(){ vc = col; vec3 p = position; p.x += sin(uT * hz * 3.14159 + p.x * 0.9 + p.z * 0.4) * sway * p.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }",
    fragmentShader: "varying vec3 vc; void main(){ gl_FragColor = vec4(vc, 1.0); }" });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  b.place(m, [0, 0, 0], { outline: false, floor: true, travelHide: true, name: "tufts" });
  b.anim((t) => { mat.uniforms.uT.value = t; });
}

/** dry-grass / leaf ticks scattered over the base */
export const grass = (col, n = 160, len = 14) => (g, s, R) => {
  g.strokeStyle = col; g.lineWidth = 3; g.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const x = R() * s, y = R() * s, a = -Math.PI / 2 + (R() - 0.5) * 0.9;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
  }
};
/** stand crowd: two rows of outfit blobs with white heads. One tile is `aspect` times wider than tall in world
 *  units, so shapes are drawn stretched in y here and come out round once mapped. */
export const crowd = (aspect) => (g, s, R) => {
  const cols = ["#e63946", "#457b9d", "#f4a261", "#2a9d8f", "#e9c46a", "#8338ec", "#ffffff", "#264653"];
  const per = 6, w = s / per, k = Math.min(aspect, 1 / (0.9 * 0.45 * per / 6)); // keep two rows inside the tile
  g.strokeStyle = INK; g.lineWidth = 3;
  for (const [row, y0] of [[0, 0.55], [1, 0.97]]) {
    for (let i = 0; i < per; i++) {
      const cx = (i + 0.5 + (row ? 0.5 : 0) + (R() - 0.5) * 0.3) * w, y = s * (y0 - R() * 0.06), r = w * 0.36;
      g.fillStyle = cols[Math.floor(R() * cols.length)];
      g.beginPath(); g.ellipse(cx, y, r, r * k, 0, Math.PI, 0); g.fill(); g.stroke();
      g.fillStyle = "#ffffff";
      g.beginPath(); g.ellipse(cx, y - r * k * 1.2, r * 0.5, r * 0.5 * k, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    }
  }
};
/** distant sky band: a deeper sky colour overhead fading through the sky colour to the haze colour at the horizon
 *  (style.js depth.sky: the stops sit in the part of the band a camera sees) */
export const haze = (sky, low) => (g, s) => {
  const gr = g.createLinearGradient(0, 0, 0, s), S = STYLE.depth.sky;
  gr.addColorStop(0, new THREE.Color(sky).multiplyScalar(S.top).getStyle());
  gr.addColorStop(S.mid, sky); gr.addColorStop(S.low, low); gr.addColorStop(1, low);
  g.globalAlpha = 0.85; g.fillStyle = gr; g.fillRect(0, 0, s, s); g.globalAlpha = 1;
};
