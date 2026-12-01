// Live stage for the dashboard's Stage Builder (web/src/components/StageCanvas.vue): one set built by the render
// engine's own code, stand-ins for the cast placed on its floor, seen through any camera. Not used by renders.
// Shares setPreview.js's single WebGL renderer idea (browsers cap live contexts): one renderer, copied into the
// caller's 2D canvas.
import * as THREE from "three";
import { setLibrary } from "./library.js";
import { buildSet, setInk, setKind } from "./world.js";

let gl = null;
const grey = new THREE.MeshBasicMaterial({ color: 0x9a948a });

function label(text, color) {
  const c = Object.assign(document.createElement("canvas"), { width: 128, height: 64 });
  const g = c.getContext("2d");
  g.fillStyle = color; g.beginPath(); g.roundRect(4, 4, 120, 56, 14); g.fill();
  g.fillStyle = "#fff"; g.font = "bold 34px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text.slice(0, 5), 64, 34);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(0.5, 0.25, 1);
  return s;
}

/** a stand-in person at (x, z): grey body, head, a name tag; `facing` turns a small nose marker */
function standIn(a) {
  const g = new THREE.Group();
  if (a.item) { // a World Item marker: a card-sized box with its tag
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(a.color || "#6a8f3a") }));
    card.position.y = 0.3;
    const tag = label(a.id, "#6a8f3a"); tag.position.y = 0.85;
    g.add(card, tag); g.position.set(a.x, 0, a.z);
    return g;
  }
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1), grey); body.position.y = 0.55;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22), grey); head.position.y = 1.35;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 8), new THREE.MeshBasicMaterial({ color: 0x555555 }));
  const tag = label(a.id, a.color || "#b4562b"); tag.position.y = 1.85;
  const dir = { left: -Math.PI / 2, right: Math.PI / 2, camera: 0 }[a.facing] ?? 0;
  nose.position.set(Math.sin(dir) * 0.22, 1.35, Math.cos(dir) * 0.22); nose.rotation.set(Math.PI / 2, 0, -dir);
  g.add(body, head, nose, tag);
  g.position.set(a.x, 0, a.z);
  return g;
}

function dispose(o) {
  o.traverse((m) => {
    if (m.isSprite) { m.material.map?.dispose(); m.material.dispose(); return; }
    if (!m.isMesh) return;
    m.geometry.dispose();
    if (m.material !== grey) { m.material.map?.dispose(); m.material.dispose(); }
  });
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
  let scene = null, set = null, set_id = null, actors = [];
  const camera = new THREE.PerspectiveCamera(50, out.width / out.height, 0.05, 100);
  const sync = () => {
    scene && dispose(scene);
    scene = new THREE.Scene();
    if (!set) return;
    scene.add(set, ...actors.map(standIn));
    scene.background = set.userData.background;
    scene.fog = set.userData.fog || null;
  };
  return {
    camera,
    /** build set `id` (built-in or one of `custom`, with World Items `objects`); null clears the stage */
    setSet(id, custom, objects) {
      set = null; set_id = id;
      if (id) {
        setLibrary({ sets: custom || [], objects: objects || [] });
        set = buildSet(id, "stage");
        for (const f of set.userData.anims) f(0, 0);
        setInk(0, set.userData.background, setKind(id) === "outdoor");
      }
      sync();
    },
    /** [{ id, x, z, facing: left|right|camera, color? }] */
    setActors(list) { actors = list; sync(); },
    draw(view) {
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
    /** stage floor point under pixel (px, py) of the canvas, or null */
    floor(px, py) { return floorAt(camera, (px / out.width) * 2 - 1, 1 - (py / out.height) * 2); },
    get setId() { return set_id; },
    dispose() { scene && dispose(scene); scene = set = null; },
  };
}
