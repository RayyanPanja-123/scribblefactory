// Plain primitives the film format builds from (`box`, `plane`, `disc`): fences, counters, floors, round tables. Catalog: film/catalog/kits.json.
import { THREE } from './core.js';
import * as E from './env.js';
const T = THREE;
const mat = ({ color = '#888888', roughness = 1, metalness = 0, emissive = null, map = null }) => new T.MeshStandardMaterial({ color, roughness, metalness, ...(map ? { map } : {}), ...(emissive ? { emissive: new T.Color(emissive) } : {}) });
const TEX = { asphalt: () => E.asphaltTex(), grass: () => E.grassTex(), pave: () => E.paveTex() };

/** a block of `size` [w, h, d]; `shadow: true` casts and receives shadows */
export const box = (o = {}) => { const m = new T.Mesh(new T.BoxGeometry(...(o.size || [1, 1, 1])), mat(o)); if (o.shadow) m.castShadow = m.receiveShadow = true; return m; };
/** a rectangle of `size` [w, h]: lying flat (a floor, default) or standing; `texture`: asphalt | grass | pave */
export const plane = (o = {}) => { const map = o.texture ? TEX[o.texture]() : null, m = new T.Mesh(new T.PlaneGeometry(...(o.size || [10, 10])), mat({ ...o, map })); if (o.lying ?? true) m.rotation.x = -Math.PI / 2; if (o.shadow) m.receiveShadow = true; return m; };
/** a flat disc of `radius` lying on the ground (a round table top, a circular floor) */
export const disc = (o = {}) => { const m = new T.Mesh(new T.CircleGeometry(o.radius ?? 1, 40), mat(o)); m.rotation.x = -Math.PI / 2; if (o.shadow) m.receiveShadow = true; return m; };
