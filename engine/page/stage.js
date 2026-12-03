// Live stage for the dashboard's Stage Builder (web/src/components/StageCanvas.vue): one set built by the render
// engine's own code, the cast drawn by the engine's own figure drawers (stickman.js / creatures.js) and World Items
// by items.js, placed on its floor and seen through any camera. Not used by renders. One shared WebGL renderer
// (browsers cap live contexts), copied into the caller's 2D canvas.
import * as THREE from "three";
import { customPose, gaitPhase } from "./actions.js";
import { dolly } from "./borrowed.js";
import { CRW, creature, drawCreature, measure as creatureSize } from "./creatures.js";
import { find, setLibrary } from "./library.js";
import { itemCard, updateCard } from "./items.js";
import { CH, CW, FEET_Y, drawStickman, figurePx } from "./stickman.js";
import { STYLE } from "./style.js";
import { buildSet, setInk, setKind } from "./world.js";

let gl = null;
const grey = new THREE.MeshBasicMaterial({ color: 0x9a948a });
const CARD_H = 1.6, CARD_W = CARD_H * (CW / CH); // main.js: the whole figure canvas, held props included
const feet = (w) => new THREE.PlaneGeometry(w, CARD_H).translate(0, CARD_H / 2 - CARD_H * (1 - FEET_Y / CH), 0);
const CARD_GEO = feet(CARD_W), CREATURE_GEO = feet(CARD_W * (CRW / CW));
CARD_GEO.userData.shared = CREATURE_GEO.userData.shared = true;

function label(text, color) {
  const c = Object.assign(document.createElement("canvas"), { width: 128, height: 64 });
  const g = c.getContext("2d");
  g.fillStyle = color; g.beginPath(); g.roundRect(4, 4, 120, 56, 14); g.fill();
  g.fillStyle = "#fff"; g.font = "bold 34px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text.slice(0, 5), 64, 34);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(0.5, 0.25, 1);
  s.renderOrder = 3; // tags over every card
  return s;
}

const ring = (color) => { // under a selected figure
  const m = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.38, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }));
  m.position.y = 0.01; m.renderOrder = 5;
  return m;
};

/** the cast member `c` (series.json entry) drawn idle on a card the way main.js figure() / castOf() do; null for
 *  anyone the drawers cannot draw (the caller falls back to the grey stand-in) */
function figureCard(a, c0, slug) {
  try {
    const L = a.look && c0.looks?.[a.look]; // a named look (@look) replaces only the fields it sets, as main.js castOf
    const c = L ? { ...c0, ...Object.fromEntries(Object.entries(L).filter(([, v]) => v != null)) } : c0;
    const bodyId = !c.body || c.body === "stickman" ? "human" : c.body, d = creature(bodyId), humanoid = d.rig === "humanoid";
    const top = c.top || { style: "plain", color: c.outfit_color || "#888888" };
    const o = { seed: `${slug}:${c.id}`, color: top.color, top, headwear: c.headwear ?? { kind: "none" }, legwear: c.legwear ?? { kind: "none" },
      props: a.props ?? c.props ?? [], eyes: c.eyes, headless: !!c.headless, flame: c.flame, flame_color: c.flame_color, hair: c.hair,
      facial_hair: c.facial_hair, footwear: c.footwear, back: c.back, accessory: c.accessory, face: c.face, build: d.build,
      creature: humanoid ? null : d, boil: 0, lid: 0, breath: 0, mouth: 0, t: 0.3, phase: 0, action: "idle",
      facing: a.facing === "away" ? "camera" : a.facing ?? "camera", back: a.facing === "away", expression: c.default_expression ?? "neutral" };
    const cv = Object.assign(document.createElement("canvas"), { width: humanoid ? CW : CRW, height: CH });
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const redraw = (extra = {}) => { // idle by default; play() redraws walking poses
      const oo = { ...o, ...extra };
      if (humanoid) drawStickman(cv, oo); else drawCreature(cv, d, { ...oo, room: 0 });
      tex.needsUpdate = true;
    };
    redraw();
    const mesh = new THREE.Mesh(humanoid ? CARD_GEO : CREATURE_GEO,
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, depthWrite: false }));
    mesh.renderOrder = a.z > 0.6 ? 1.01 : 1; // main.js FRONT_Z / FRONT_ORDER: forward of the items, over all their layers
    return { mesh, redraw, top: (CARD_H * (humanoid ? figurePx(d.build) : creatureSize(d).top)) / CH };
  } catch (e) {
    console.warn(`stage: ${a.id} drawn as a stand-in: ${e.message}`);
    return null;
  }
}

/** one thing on the floor at (x, z): a cast member as its real figure (cast: id -> series entry), a World Item as its
 *  real card, else the grey stand-in / marker box */
function standIn(a, cast, slug) {
  const g = new THREE.Group();
  g.position.set(a.x, 0, a.z);
  if (a.ghost) { // where a person walks to (@to): a ring and a tag
    const tag = label(a.id.replace(/>$/, "→"), a.color || "#2f6fb4"); tag.position.y = 0.3;
    g.add(ring(a.color || "#2f6fb4"), tag);
    return g;
  }
  if (a.item) {
    const def = find("objects", a.object);
    let top = 0.85;
    try {
      if (!def || def.look !== "card") throw new Error("not a card item");
      const c = itemCard(def, { tag: a.id, layer: "stage" });
      updateCard(c, { t: 0, boil: 0, state: a.state ?? null, facing: "right" });
      c.meshes.forEach((m) => { m.userData.keep = true; });
      g.add(c.root);
      g.userData.card = c; g.userData.state = a.state ?? null;
      top = (def.size || 1) + 0.15;
    } catch {
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color("#6a8f3a") }));
      card.position.y = 0.3; g.add(card);
    }
    const tag = label(a.id, a.color || "#6a8f3a"); tag.position.y = top;
    g.add(tag);
    if (a.color) g.add(ring(a.color));
    return g;
  }
  const real = cast?.get(a.id) && figureCard(a, cast.get(a.id), slug);
  if (real) {
    g.add(real.mesh);
    g.userData.fig = real.redraw;
    const tag = label(a.id, a.color || "#b4562b"); tag.position.y = real.top + 0.15;
    g.add(tag);
    if (a.color) g.add(ring(a.color));
    return g;
  }
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1), grey); body.position.y = 0.55;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22), grey); head.position.y = 1.35;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 8), new THREE.MeshBasicMaterial({ color: 0x555555 }));
  const tag = label(a.id, a.color || "#b4562b"); tag.position.y = 1.85;
  const dir = { left: -Math.PI / 2, right: Math.PI / 2, camera: 0 }[a.facing] ?? 0;
  nose.position.set(Math.sin(dir) * 0.22, 1.35, Math.cos(dir) * 0.22); nose.rotation.set(Math.PI / 2, 0, -dir);
  g.add(body, head, nose, tag);
  return g;
}

function dispose(o) {
  o.traverse((m) => {
    if (m.isSprite) { m.material.map?.dispose(); m.material.dispose(); return; }
    if (!m.isMesh) return;
    if (!m.geometry.userData.shared) m.geometry.dispose();
    if (m.material === grey) return;
    if (!m.userData.keep) m.material.map?.dispose(); // an item card's textures are items.js's cache
    m.material.dispose();
  });
}

const rad = (d) => (d * Math.PI) / 180;
/** the shot camera `view` part way (u 0..1) through move cam = { move, fast } (main.js shotCamera's moves, at the planner's
 *  usual speed: 0.25, or 0.8 for fast) */
function moved(view, cam, u) {
  if (!cam?.move || cam.move === "hold") return view;
  const M = STYLE.camera.move, k = (cam.fast ? 0.8 : 0.25) * (cam.amount ?? 1) * (u * u * (3 - 2 * u));
  let pos = [...view.pos], look = [...view.target];
  switch (cam.move) {
    case "push_in": ({ pos, look } = dolly(pos, look, 1 - M.push * k)); break;
    case "pull_out": ({ pos, look } = dolly(pos, look, 1 + M.pull * k)); break;
    case "truck_left": pos[0] -= M.truck * k; look[0] -= M.truck * k; break;
    case "truck_right": pos[0] += M.truck * k; look[0] += M.truck * k; break;
    case "crane_up": pos[1] += M.crane * k; look[1] += 0.31 * M.crane * k; break;
    case "crane_down": pos[1] = Math.max(0.2, pos[1] - M.crane * k); look[1] -= 0.25 * M.crane * k; break;
    case "ascend": case "descend": { // descend: the same pose backwards
      const kk = cam.move === "descend" ? (cam.fast ? 0.8 : 0.25) * (cam.amount ?? 1) - k : k;
      pos[1] += M.ascend * kk; pos[2] += 0.67 * M.ascend * kk; look[1] *= 1 - Math.min(1, 4 * kk); break;
    }
    case "orbit_left": case "orbit_right": {
      const a = rad(Math.min(M.orbitMax, M.orbit * k)) * (cam.move === "orbit_left" ? 1 : -1), dx = pos[0] - look[0], dz = pos[2] - look[2];
      pos[0] = look[0] + dx * Math.cos(a) - dz * Math.sin(a); pos[2] = look[2] + dx * Math.sin(a) + dz * Math.cos(a);
      break;
    }
  }
  return { pos, target: look, fov: view.fov };
}

/** floor plane (y = 0) point under normalized device coords (-1..1, y up) for `cam`, or null above the horizon */
export function floorAt(cam, nx, ny) {
  const ray = new THREE.Raycaster(); ray.setFromCamera({ x: nx, y: ny }, cam);
  const o = ray.ray.origin, d = ray.ray.direction;
  if (d.y >= -1e-6) return null;
  const t = -o.y / d.y;
  return { x: o.x + d.x * t, z: o.z + d.z * t };
}

/** a stage drawing into the 2D canvas `out`. draw(view) renders the current set and actors through
 *  view = { pos, target, fov }; throws the builder's error (stage clearance) from setSet */
export function createStage(out) {
  let scene = null, set = null, set_id = null, actors = [], group = null, cast = null, slug = "series", byId = new Map(), last = new Map();
  const camera = new THREE.PerspectiveCamera(50, out.width / out.height, 0.05, 100);
  const people = () => { // the actors alone: the set stays built
    if (group) { scene?.remove(group); dispose(group); group = null; }
    if (!scene) return;
    byId = new Map(actors.map((a) => [a.id, standIn(a, cast, slug)]));
    group = new THREE.Group().add(...byId.values());
    scene.add(group);
  };
  const rebuild = () => {
    scene && dispose(scene);
    group = null;
    scene = null;
    if (!set) return;
    scene = new THREE.Scene().add(set);
    scene.background = set.userData.background;
    scene.fog = set.userData.fog || null;
    people();
  };
  return {
    camera,
    /** the custom library kinds the figures need ({ props, creatures, wardrobe, actions }: arrays; those left out keep theirs) */
    setLibrary(lib) { setLibrary(lib); },
    /** the series cast (series.json entries) and its slug (the figures' seed, as in a render) */
    setCast(list, seriesSlug) { cast = new Map((list || []).map((c) => [c.id, c])); slug = seriesSlug || slug; people(); },
    /** build set `id` (built-in or one of `custom`, with World Items `objects`); null clears the stage */
    setSet(id, custom, objects) {
      set = null; set_id = id;
      if (id) {
        setLibrary({ sets: custom || [], objects: objects || [] });
        set = buildSet(id, "stage");
        for (const f of set.userData.anims) f(0, 0);
        setInk(0, set.userData.background, setKind(id) === "outdoor");
      }
      rebuild();
    },
    /** [{ id, x, z, facing: left|right|camera, color?, item?, object? }] */
    setActors(list) { actors = list; people(); },
    /** view = { pos, target, fov }. play: null (still), or { t, T, moves: [{ id, from, to }], acts: [{ id, action, facing, props }], cam: { move, fast } }: the shot t seconds
     *  in (of T): movers walk or run from -> to in a walking pose, the camera moves, item cards animate. Stop playing by
     *  calling setActors again (it rebuilds everyone where they stand). */
    draw(view, play = null) {
      if (play) {
        const u = Math.min(1, play.t / play.T);
        for (const m of play.moves) {
          const e = byId.get(m.id);
          if (!e) continue;
          const dx = m.to.x - m.from.x, dist = Math.hypot(dx, m.to.z - m.from.z), speed = dist / play.T;
          e.position.set(m.from.x + dx * u, 0, m.from.z + (m.to.z - m.from.z) * u);
          if (!e.userData.fig) continue;
          const step = Math.floor(play.t * 12), facing = Math.abs(dx) > 1e-6 ? (dx > 0 ? "right" : "left") : "camera";
          const key = u >= 1 ? "end" : step;
          if (last.get(m.id) === key) continue;
          last.set(m.id, key);
          const action = speed >= 1.8 ? "run" : "walk";
          e.userData.fig(u >= 1 ? { action: "idle", facing: "camera" } : { action, facing, phase: gaitPhase(action, dist * u, play.t), boil: step, t: play.t });
        }
        for (const ac of play.acts || []) { // a custom action (@do): its keyframed pose, at its facing; built-ins keep standing
          const e = byId.get(ac.id), def = find("actions", ac.action);
          if (!e?.userData.fig || !def || play.moves.some((m) => m.id === ac.id)) continue;
          const step = Math.floor(play.t * 12), key = `act${step}`;
          if (last.get(ac.id) === key) continue;
          last.set(ac.id, key);
          const custom = customPose(def, play.t);
          e.userData.fig({ action: ac.action, custom, facing: ac.facing, t: play.t, boil: step,
            props: (ac.props || []).map((p) => ({ ...p, turn: custom.turn, shift: custom.shift })) });
        }
        for (const g of byId.values()) {
          const c = g.userData.card;
          if (c) { c.root.position.x = 0; updateCard(c, { t: play.t, boil: Math.floor(play.t * 12), state: g.userData.state, facing: "right" }); }
        }
        view = moved(view, play.cam, u);
      } else last.clear();
      const { width: w, height: h } = out;
      gl ??= new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      gl.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = view.fov; camera.position.set(...view.pos); camera.lookAt(...view.target);
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      const g = out.getContext("2d");
      g.clearRect(0, 0, w, h);
      if (!scene) return;
      gl.render(scene, camera);
      g.drawImage(gl.domElement, 0, 0, w, h);
    },
    /** the nearest thing standing on the stage under pixel (px, py): { id, y } (y: its grab height), or null. Hit-tested
     *  on screen (a figure's body, not the floor point behind it) */
    hit(px, py) {
      const P = (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return [((v.x + 1) / 2) * out.width, ((1 - v.y) / 2) * out.height]; };
      let best = null;
      for (const a of actors) {
        const H = a.ghost ? 0.15 : a.item ? 0.8 : 1.7, W = a.ghost ? 0.35 : a.item ? 0.4 : 0.35;
        const f = P(a.x, 0, a.z), t = P(a.x, H, a.z), hw = Math.abs(P(a.x + W, H / 2, a.z)[0] - f[0]);
        const inside = px >= f[0] - hw && px <= f[0] + hw && py >= Math.min(f[1], t[1]) - 6 && py <= Math.max(f[1], t[1]) + 6;
        if (inside && (!best || a.z > best.z)) best = { id: a.id, y: H / 2, z: a.z };
      }
      return best && { id: best.id, y: best.y };
    },
    /** the point at height y under pixel (px, py) (a drag along a plane through the grabbed body), or null */
    plane(px, py, y) {
      const ray = new THREE.Raycaster(); ray.setFromCamera({ x: (px / out.width) * 2 - 1, y: 1 - (py / out.height) * 2 }, camera);
      const o = ray.ray.origin, d = ray.ray.direction;
      if (Math.abs(d.y) < 1e-6) return null;
      const t = (y - o.y) / d.y;
      return t > 0 ? { x: o.x + d.x * t, z: o.z + d.z * t } : null;
    },
    /** stage floor point under pixel (px, py) of the canvas, or null */
    floor(px, py) { return floorAt(camera, (px / out.width) * 2 - 1, 1 - (py / out.height) * 2); },
    get setId() { return set_id; },
    dispose() { scene && dispose(scene); scene = set = group = null; },
  };
}
