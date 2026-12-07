// shared render state: the frame size, renderer, camera, scene, per-shot caches and the 2D overlay canvases (main.js setup fills them through the set* functions).
import { CW, CH, BODY_W, FIGURE_PX, FEET_Y } from "./stickman.js";
import { DH, DW, DOG_FEET } from "./dog.js";
import { INK, STYLE } from "./style.js";
import * as THREE from "three";


export const FPS = 30;
export let W = 1080, H = 1920; // the frame: story.width x story.height (setup); cast sheets stay 1080x1920
// an actor this far forward (@at: z > FRONT_Z, past the old front lane) is in front of every World Item: it draws over all of an
// item's layers (a throne's front layer would cover it), not just the item's back one
export const FRONT_Z = 0.6, FRONT_ORDER = 1.01;
export const CARD_H = 1.6, CARD_W = CARD_H * (CW / CH); // the whole canvas, held props included
export const BODY_CARD_W = CARD_H * (BODY_W / CH);       // just the figure: what framing and set-prop hiding measure
export const FIG_H = (CARD_H * FIGURE_PX) / CH; // tallest standing figure in world units, from stickman.js
// BOIL_FRAMES (items.js): marker jitter changes every 4 frames (7.5 fps "boil")
export const LID = [0.5, 1, 0.5];             // 3-frame blink: half, shut, half
export const rad = (d) => (d * Math.PI) / 180;
export const lerp = (a, b, u) => a + (b - a) * u;

// wide shots: fit the cast's x span + margin; never closer than maxFill (it must still read as a wide). Camera sits
// higher and tilts down so less floor/road fills the bottom and less wall/sky sits above the heads.
export const WIDE = { margin: 0.8, maxFill: 0.30, camY: 2.1, lookY: 0.75 };
export const HAT_PAD = 0.2; // world units a wide hat's brim reaches past the body, both sides together
export const SUBJECT_MARGIN = 0.05; // props must clear the subject's on-screen card bounds grown by 5% per side
export const SHADOW = { w: 0.75, d: 0.3, opacity: 0.32, bounce: 0.08, y: 0.025, pitch: 1.6 }; // y clears the room rug
export const DOG_CARD_W = 1.3, DOG_CARD_H = DOG_CARD_W * (DH / DW), DOG_SHADOW = { w: 0.9, d: 0.26 };
// set change: a marker stroke sweeps left to right over the last HALF frames of the old shot and the first HALF of
// the new one, revealing the new set. band = stroke width px, tilt = how far the bottom trails the top px.
export const WIPE = { half: 5, band: 110, tilt: 260, color: "#f2c14e", streak: "#d99a2b", ink: INK };

// base framing per angle, relative to the subject at (sx, 0, 0): camera offset, look point, fov, how much x follows.
// wide frames every actor on stage instead (see shotCamera).
export const ANGLES = {
  wide: { pos: [0, 1.5, 6.5], look: [0, 1.35, 0], fov: 50, follow: 0.4 },
  medium: { pos: [0, 1.15, 4.0], look: [0, 0.95, 0], fov: 45, follow: 1 },
  close: { pos: [0, 1.15, 2.2], look: [0, 1.05, 0], fov: 40, follow: 1 },
  low: { pos: [0, 0.3, 3.4], look: [0, 1.0, 0], fov: 48, follow: 1 },
  high: { pos: [0, 4.0, 4.4], look: [0, 0.55, 0], fov: 46, follow: 0.8 },
  over_shoulder: { pos: [-0.9, 1.45, 2.8], look: [0.2, 1.0, 0], fov: 42, follow: 1 },
  // an insert on an object or a face: level with the target (the look height is the target's own), a little off axis, tight
  macro: { pos: [0.25, 1.2, 1.1], look: [0, 1.15, 0], fov: 32, follow: 1 },
};

export const canvas = document.getElementById("c");
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.localClippingEnabled = true; // riders inside a World Item are cut at its rim (a material with no planes: unchanged)
renderer.setSize(W, H, false);
export const camera = new THREE.PerspectiveCamera(45, W / H, 0.05, 100);
export const CARD_GEO = new THREE.PlaneGeometry(CARD_W, CARD_H).translate(0, CARD_H / 2 - CARD_H * (1 - FEET_Y / CH), 0);
export const DOG_GEO = new THREE.PlaneGeometry(DOG_CARD_W, DOG_CARD_H).translate(0, DOG_CARD_H / 2 - DOG_CARD_H * (1 - DOG_FEET / DH), 0);

export let data = null, scene = null;
// weather (weather.js): fog bands are planes behind the cast; rain, snow, wind, tint, flashes and lightning are a 2D
// overlay drawn over the rendered frame by a second, flat pass
export const wcv = Object.assign(document.createElement("canvas"), { width: W, height: H }), wg = wcv.getContext("2d");
export const wtex = new THREE.CanvasTexture(wcv);
wtex.colorSpace = THREE.SRGBColorSpace;
export const overlay = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
  new THREE.MeshBasicMaterial({ map: wtex, transparent: true, depthTest: false, depthWrite: false })));
export const flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
// back weather layer (rain behind the cast): a half-resolution canvas on a camera-locked quad, drawn after the set and
// fog but before the cast cards (renderOrder), never depth tested, so it covers the whole frame behind the cast
export const BACK_K = STYLE.rain.back.scale;
export const bcv = Object.assign(document.createElement("canvas"), { width: W * BACK_K, height: H * BACK_K }), bg = bcv.getContext("2d");
export const btex = new THREE.CanvasTexture(bcv);
btex.colorSpace = THREE.SRGBColorSpace;
export const backMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ map: btex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
backMesh.renderOrder = 0.7; // over the set (opaque) and fog bands (0.5), under the cards (1)
backMesh.frustumCulled = false;
backMesh.position.z = -1;
camera.add(backMesh);
export const FOG = { z: -1.05, y: 1.5, w: 40, h: 3.2, tile: 8 }; // behind the front row and back row (z -0.9), before the crowd
export let fogTex = null, fadeByShot = new Map();
export const itemCards = new Map(); // "<@item tag>:<item id>:<layer>" -> items.js card, kept for the whole part
export const shotIdx = new Map(); // shot id -> index in story.shots (the previous shot's mood and poses are read by it)
export const fogMeshes = [];
export const sets = {}, cards = {}, hiddenByShot = new Map(), variantByShot = new Map(), extrasByShot = new Map();
export let ownedProps = new Map(); // shot id -> { cast id: props held at the shot's start } (give hands props on)
export const comp = Object.assign(document.createElement("canvas"), { width: W, height: H }); // wipe composite
export const cg = comp.getContext("2d");
export function setScene(v) { scene = v; }

export function setW(v) { W = v; }

export function setH(v) { H = v; }

export function setData(v) { data = v; }

export function setFadeByShot(v) { fadeByShot = v; }

export function setFogTex(v) { fogTex = v; }

export function setOwnedProps(v) { ownedProps = v; }
