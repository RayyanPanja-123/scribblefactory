// Hero props shared by films: phone, grill, gauge bars...
import { THREE, canvasTex, rng, clamp, lerp } from './core.js';
import * as E from './env.js';
import * as F from './fx.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const T = THREE;
const std = (c, r = .5, m = 0, extra = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...extra });

/** a phone (height h): `.set(pct, charging)` redraws its screen with a battery */
export function phone(h = .5) {
  const g = new T.Group(), w = h * .5, d = h * .06;
  g.add(new T.Mesh(new RoundedBoxGeometry(w, h, d, 4, h * .05), std('#15171c', .35, .6)));
  const c = document.createElement('canvas'); c.width = 360; c.height = 720; const x = c.getContext('2d');
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
  const screen = new T.Mesh(new T.PlaneGeometry(w * .92, h * .94), new T.MeshBasicMaterial({ map: tex, toneMapped: false })); screen.position.z = d / 2 + .001; g.add(screen);
  g.userData.set = (pct, charging = false) => {
    const k = clamp(pct / 100), col = k < .2 ? '#ff4a3a' : k < .99 ? '#ffd23a' : '#46e07a';
    x.fillStyle = '#0b0f1a'; x.fillRect(0, 0, 360, 720);
    const gr = x.createLinearGradient(0, 0, 0, 720); gr.addColorStop(0, charging ? '#16324a' : '#101826'); gr.addColorStop(1, '#0b0f1a'); x.fillStyle = gr; x.fillRect(0, 0, 360, 720);
    x.fillStyle = '#e8eef8'; x.font = '700 46px Arial'; x.textAlign = 'center'; x.fillText('12:00', 180, 120);
    x.strokeStyle = '#e8eef8'; x.lineWidth = 8; x.beginPath(); x.roundRect(60, 280, 220, 120, 22); x.stroke(); x.fillStyle = '#e8eef8'; x.fillRect(284, 316, 18, 48);
    x.fillStyle = col; x.beginPath(); x.roundRect(72, 292, Math.max(8, 196 * k), 96, 12); x.fill();
    x.fillStyle = '#fff'; x.font = '900 110px "Arial Black", Arial'; x.fillText(Math.round(pct) + '%', 180, 540);
    if (charging) { x.fillStyle = '#ffe14a'; x.beginPath(); x.moveTo(190, 292); x.lineTo(150, 346); x.lineTo(176, 346); x.lineTo(160, 396); x.lineTo(208, 330); x.lineTo(182, 330); x.closePath(); x.fill(); }
    tex.needsUpdate = true;
  };
  g.userData.set(12); return g;
}

/** a kettle grill with legs and glowing coals: `.userData.coals(k)` 0..1 heat */
export function grill(s = 1) {
  const g = new T.Group();
  const bowl = new T.Mesh(new T.SphereGeometry(.6 * s, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std('#1d1f24', .45, .6, { side: T.DoubleSide })); bowl.position.y = .9 * s; g.add(bowl);
  const rim = new T.Mesh(new T.TorusGeometry(.6 * s, .03 * s, 8, 32), std('#303540', .4, .8)); rim.rotation.x = Math.PI / 2; rim.position.y = .9 * s; g.add(rim);
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; const l = new T.Mesh(new T.CylinderGeometry(.025 * s, .025 * s, .9 * s, 8), std('#1d1f24', .5, .6)); l.position.set(Math.cos(a) * .35 * s, .45 * s, Math.sin(a) * .35 * s); l.rotation.set(Math.sin(a) * .12, 0, -Math.cos(a) * .12); g.add(l); }
  const coalM = new T.MeshStandardMaterial({ color: '#2a1a14', emissive: new T.Color('#ff5a14'), emissiveIntensity: 0, roughness: .9 });
  const coals = new T.Mesh(new T.CylinderGeometry(.52 * s, .46 * s, .12 * s, 24), coalM); coals.position.y = .68 * s; g.add(coals);
  const grate = new T.Group(); for (let i = -4; i <= 4; i++) { const b = new T.Mesh(new T.CylinderGeometry(.008 * s, .008 * s, 1.0 * s, 6), std('#9aa0a8', .3, 1)); b.rotation.z = Math.PI / 2; b.rotation.y = Math.PI / 2; b.position.set(i * .11 * s, .9 * s, 0); b.scale.y = Math.sqrt(1 - Math.min(1, (i * .11 / .6) ** 2)); grate.add(b); } g.add(grate);
  g.userData.coals = k => { coalM.emissiveIntensity = k * 2.2; coalM.color.set(k > .5 ? '#3a1a10' : '#2a1a14'); };
  return g;
}
export { std };
