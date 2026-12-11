// Hero-shot character: a cast member drawn by the engine's own stickman drawer (drawStickman + figure(), so the look,
// wardrobe and faces are exactly the series') on a card of its own, standing on y = 0 and turned to face the camera.
// Own canvas, texture and mesh: the cards the normal shots use are shared and live in other scenes.
import * as THREE from "three";
import { CH, CW, FEET_Y, FIGURE_PX, drawStickman } from "../stickman.js";
import { figure, lidAt } from "../figure.js";

/** heroChar(id, { height, look }, now) -> { id, obj, mesh, set(o) }. height: world units from feet to the top of the head.
 *  now() -> { frame, boil, t } (the host's current frame). set(o): redraw with drawStickman options o over the defaults
 *  (idle, facing the camera, the cast member's face, a seeded blink, boil per frame); call it from update(), once a frame. */
export function heroChar(id, { height = 1.7, look = null } = {}, now) {
  const cv = Object.assign(document.createElement("canvas"), { width: CW, height: CH });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const card = (height * CH) / FIGURE_PX; // the card is square; the figure fills FIGURE_PX of its CH
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(card * (CW / CH), card).translate(0, card / 2 - card * (1 - FEET_Y / CH), 0),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, toneMapped: false, fog: false }));
  const obj = new THREE.Group().add(mesh);
  return { id, obj, mesh,
    set(o = {}) {
      const { frame, boil, t } = now();
      drawStickman(cv, figure(id, { boil, t, lid: lidAt(frame, `${id}:hero`), breath: 0, mouth: 0, phase: 0, action: "idle", facing: "camera",
        expression: "neutral", look, ...o }));
      tex.needsUpdate = true;
    } };
}
