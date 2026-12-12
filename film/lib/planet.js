// A planet from space: procedural Earth (ocean, continents, ice, night-side city lights), charred variant with glowing cracks,
// a cloud shell, atmosphere rim and a star field. `.set({burn, lights, spin})` drives it. Deterministic.
import { THREE, canvasTex, rng, clamp, lerp } from './core.js';
import * as E from './env.js';
const T = THREE;

function fbm(seed) { const R = rng(seed), G = Array.from({ length: 33 * 33 }, () => R());
  const v = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, g = (a, b) => G[((b % 33 + 33) % 33) * 33 + ((a % 33 + 33) % 33)], s = t => t * t * (3 - 2 * t);
    return lerp(lerp(g(xi, yi), g(xi + 1, yi), s(xf)), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), s(xf)), s(yf)); };
  return (x, y) => v(x, y) * .5 + v(x * 2, y * 2) * .25 + v(x * 4, y * 4) * .125 + v(x * 8, y * 8) * .0625 + v(x * 16, y * 16) * .03; }

function maps() {
  const W = 1024, H = 512, f = fbm(5), f2 = fbm(9);
  const earth = document.createElement('canvas'), chard = document.createElement('canvas'), lava = document.createElement('canvas'), lights = document.createElement('canvas');
  [earth, chard, lava, lights].forEach(c => { c.width = W; c.height = H; });
  const ce = earth.getContext('2d'), cc = chard.getContext('2d'), cl = lava.getContext('2d'), cn = lights.getContext('2d');
  const ie = ce.createImageData(W, H), ic = cc.createImageData(W, H), il = cl.createImageData(W, H), inn = cn.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, h = f(x / W * 8, y / H * 4), lat = Math.abs(y / H - .5) * 2, land = h > .52 - lat * .02;
    let c = [24, 66, 138]; if (land) { const e = clamp((h - .52) / .22); c = lat > .86 ? [236, 240, 246] : e < .35 ? [66 + e * 150, 130 - e * 40, 58] : [150 - e * 40, 128 - e * 30, 86]; } else { const d = clamp((.52 - h) / .2); c = [lerp(40, 14, d), lerp(104, 48, d), lerp(168, 112, d)]; if (lat > .9) c = [220, 232, 244]; }
    ie.data.set([c[0], c[1], c[2], 255], i);
    const n2 = f2(x / W * 10, y / H * 5), char = land ? [38 + h * 40, 30 + h * 26, 28] : [20 + n2 * 20, 18 + n2 * 14, 20];
    ic.data.set([char[0], char[1], char[2], 255], i);
    const crack = Math.abs(f2(x / W * 6, y / H * 3) - .5); const cr = clamp(1 - crack * 22) ** 2, hot = land ? 1 : .55;
    il.data.set([255 * cr, 90 * cr * cr + 40 * cr * hot, 10 * cr, 255], i);
    const city = land && lat < .78 && f2(x / W * 150, y / H * 75) > .66 && f2(x / W * 12, y / H * 6) > .5 && h > .53 ? 1 : 0; inn.data.set([255 * city, 200 * city, 110 * city, 255], i);
  }
  ce.putImageData(ie, 0, 0); cc.putImageData(ic, 0, 0); cl.putImageData(il, 0, 0); cn.putImageData(inn, 0, 0);
  const tx = c => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
  return { earth: tx(earth), char: tx(chard), lava: tx(lava), lights: tx(lights) };
}
let M; export const planetMaps = () => M || (M = maps());

export function planet(R = 6, { sun = [1, .35, .7], stars = true } = {}) {
  const g = new T.Group(), m = planetMaps();
  const mat = new T.ShaderMaterial({
    uniforms: { eMap: { value: m.earth }, cMap: { value: m.char }, lMap: { value: m.lava }, nMap: { value: m.lights }, burn: { value: 0 }, glowK: { value: 0 }, sun: { value: new T.Vector3(...sun).normalize() }, lights: { value: 0 }, rimA: { value: new T.Color('#5aa8ff') }, rimB: { value: new T.Color('#ff6a1a') } },
    vertexShader: 'varying vec2 vUv;varying vec3 vN;varying vec3 vV;void main(){vUv=uv;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vV=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `uniform sampler2D eMap,cMap,lMap,nMap;uniform float burn,glowK,lights;uniform vec3 sun,rimA,rimB;varying vec2 vUv;varying vec3 vN;varying vec3 vV;
    void main(){vec3 e=texture2D(eMap,vUv).rgb,c=texture2D(cMap,vUv).rgb,l=texture2D(lMap,vUv).rgb;float d=max(dot(vN,sun),0.);
      vec3 base=mix(e,c,smoothstep(.05,.7,burn));vec3 col=base*(.08+.95*d);
      col+=texture2D(nMap,vUv).rgb*lights*(1.-smoothstep(0.,.25,d))*1.6;
      col+=l*glowK*(1.6+2.*(1.-d))*step(.001,glowK);
      float f=pow(max(1.-dot(vN,vV),0.),2.4);col+=mix(rimA,rimB,burn)*f*(.4+.9*d+burn);
      gl_FragColor=vec4(col,1.);}`,
  });
  const body = new T.Mesh(new T.SphereGeometry(R, 96, 64), mat); g.add(body);
  const clouds = new T.Mesh(new T.SphereGeometry(R * 1.012, 64, 40), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .0, depthWrite: false })); g.add(clouds);
  const halo = E.sunGlow([0, 0, 0], 0x6ab0ff, R * 3.1); halo.material.opacity = .55; g.add(halo);
  if (stars) { const R2 = rng(77), n = 700, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const th = R2() * 6.28, ph = Math.acos(2 * R2() - 1), r = 170; a.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3); }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(a, 3)); const st = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: .5, sizeAttenuation: false, fog: false, transparent: true, opacity: .8 })); g.add(st); g.userData.stars = st; }
  g.userData.set = ({ burn = 0, glow = 0, lights = 0, spin = 0, halo: h } = {}) => { const u = mat.uniforms; u.burn.value = burn; u.glowK.value = glow; u.lights.value = lights; body.rotation.y = spin; halo.material.color.set(burn > .5 ? 0xff5a1a : 0x6ab0ff); halo.material.opacity = h ?? (.55 + burn * .35); };
  g.userData.R = R; return g;
}
