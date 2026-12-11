// Hero kit `wave`: a giant wave (a procedural profile curve swept along x: curl, foam, noisy height, vertex-colour depth to
// foam) towering over a city avenue or open sea, with the cast member standing on the crest, instanced spray and a
// camera that cranes from street level up to the crest. A pure function of the shot time.
//   import { build as kit } from "/page/hero/kits/wave.js";
//   export const build = (ctx) => kit(ctx, { height: 23, curl: 1, beneath: "city-avenue" });
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { resolveCam } from "/page/camera-moves.js";
import { rig, canvasTex, sstep, clamp, lerp } from "/page/hero/camera.js";

export const name = "wave";
export const PARAMS = {
  height: 23.5,              // crest height in world units (the street scene is built to scale with it)
  curl: 1,                   // 0 = a steep wall, 1 = the lip overhangs the street
  foam: 1,                   // 0..1.5: how much of the face is white water
  speed: 0,                  // metres/second the wave advances (0 = frozen tsunami)
  colors: { deep: "#0a5f78", mid: "#25c0b8", foam: "#eafffb" },
  sky: { top: "#1d3350", mid: "#5c9bab", bot: "#f0dcb0", fog: "#7fb0b8" },
  sun: { at: [-0.1, 1.7, -8], color: "#ffe0a0", glow: 0.3, power: 2.2 }, // glow = sprite size as a fraction of the crest distance (keep it small: it blows out)
  beneath: "city-avenue",    // "city-avenue" | "open-sea"
  cars: 8, crowd: 14,        // street extras (city-avenue only; the crowd are cast cards, scared)
  spray: 500,                // instanced foam spheres along the crest
  cast: null, pose: "cheer", // the cast member on the crest (null = the first of the series, false = nobody); pose: cheer | standing | arms-out
  heroHeight: 2.6, heroGrow: 0.6, expression: "happy", // height on the crest, extra scale by the end of the shot
  cam: null,                 // { pos, look, fov, ease, drift } absolute; null = a crane from the street up to the crest
  post: null,
};

// side profile (z toward the street, y up) of a curled wave / a plain wall: the same number of points, so curl lerps them
const BODY = [[-60, 0], [-40, 1], [-26, 4], [-14, 10], [-7, 16], [-1.5, 21], [3.5, 23.5]];
const CURLED = [[8, 22.5], [11, 19.8], [12, 16.5], [10, 14.2], [6.5, 12.5], [3.5, 9], [2.4, 5], [3, 1.6], [6, 0.3], [10, 0], [14, 0]];
const WALL = [[8, 22.8], [10.5, 20.5], [12, 17], [13, 13], [13.5, 9], [13.8, 5], [14, 2], [14.5, 0.6], [15, 0.1], [16, 0], [18, 0]];

export function build(ctx, opts = {}) {
  const P = { ...PARAMS, ...opts, colors: { ...PARAMS.colors, ...opts.colors }, sky: { ...PARAMS.sky, ...opts.sky }, sun: { ...PARAMS.sun, ...opts.sun } };
  const T = ctx.THREE, R = ctx.rng("wave"), scene = new T.Scene(), s = P.height / 23.5, V3 = (x, y, z) => new T.Vector3(x, y, z);
  const city = P.beneath === "city-avenue";
  const sky = P.sky;
  scene.fog = new T.Fog(sky.fog, 60 * s, 330 * s);
  scene.environment = new T.PMREMGenerator(ctx.renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.6;
  // sky dome: a gradient by direction
  const dome = new T.Mesh(new T.SphereGeometry(300, 24, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new T.Color(sky.top) }, b: { value: new T.Color(sky.mid) }, c: { value: new T.Color(sky.bot) } },
    vertexShader: "varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 a, b, c; varying vec3 d; void main() { float h = d.y; vec3 col = h > 0.0 ? mix(b, a, smoothstep(0.0, 0.7, h)) : mix(b, c, smoothstep(0.0, -0.2, h)); gl_FragColor = vec4(col, 1.0);\n#include <colorspace_fragment>\n}" }));
  scene.add(dome);
  const hemi = new T.HemisphereLight(0x8ac8d8, 0x2a4a5a, 1.0); scene.add(hemi);
  const sun = new T.DirectionalLight(P.sun.color, P.sun.power); sun.position.set(-30 * s, 40 * s, -50 * s); scene.add(sun);

  // ---- the wave surface ----
  const mix = (A, B) => A.map((p, i) => [lerp(B[i][0], p[0], P.curl), lerp(B[i][1], p[1], P.curl)]);
  const pts = [...BODY, ...mix(CURLED, WALL)].map(([z, y]) => V3(0, y * s, z * s));
  const prof = new T.CatmullRomCurve3(pts, false, "centripetal"), NU = 160, NV = 130, XW = 220 * s;
  const cD = new T.Color(P.colors.deep), cM = new T.Color(P.colors.mid), cF = new T.Color(P.colors.foam);
  const surface = (x, p) => { // a point of the profile at x -> [y, z, noise ripple]
    const xs = x / s, amp = 0.8 + 0.22 * Math.sin(xs * 0.045) + 0.08 * Math.sin(xs * 0.17 + 1), k = sstep(0, 1.5 * s, p.y);
    const y = p.y * (1 + (amp - 1) * k), rip = (Math.sin(xs * 0.6 + p.z / s * 0.35) * 0.25 * (p.y > 2 * s ? 1 : 0) + Math.sin(xs * 1.7 + p.y / s) * 0.08) * s;
    return [y, p.z + (y - p.y) * -0.05 + rip];
  };
  const pos = [], col = [], idx = [], c = new T.Color();
  let crest = { y: -1, z: 0 }, toe = -1e9;
  for (let v = 0; v <= NV; v++) {
    const p = prof.getPoint(v / NV), tg = prof.getTangent(v / NV);
    for (let u = 0; u <= NU; u++) {
      const x = (u / NU - 0.5) * XW, [y0, z] = surface(x, p), y = y0 + 0.06 * s * (p.y < 0.5 * s ? 1 : 0); // the toe rides a hair above the street
      pos.push(x, y, z); if (u === NU / 2 && y > crest.y) crest = { y, z }; toe = Math.max(toe, z);
      const h = clamp(p.y / (23.5 * s)), foam = (sstep(0.85, 1, h) + (Math.abs(tg.z) < 0.35 && p.y > 10 * s ? 0.5 : 0)) * P.foam;
      c.copy(cD).lerp(cM, sstep(0, 0.7, h)).lerp(cF, clamp(foam + (Math.sin(x / s * 0.9 + p.y / s) > 0.8 && p.y > 14 * s ? 0.6 * P.foam : 0))); col.push(c.r, c.g, c.b);
    }
  }
  for (let v = 0; v < NV; v++) for (let u = 0; u < NU; u++) { const a = v * (NU + 1) + u, b = a + 1, d = a + NU + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
  const wg = new T.BufferGeometry(); wg.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); wg.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  wg.setIndex(idx); wg.computeVertexNormals();
  const wave = new T.Group(); scene.add(wave);
  wave.add(new T.Mesh(wg, new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.9, side: T.DoubleSide })));

  // spray along the crest (loops: a pure function of time)
  const spray = new T.InstancedMesh(new T.SphereGeometry(0.18 * s, 8, 6), new T.MeshBasicMaterial({ color: 0xf2ffff, fog: false, toneMapped: false }), Math.max(1, P.spray)), dm = new T.Object3D();
  const sp = Array.from({ length: P.spray }, () => { const p = prof.getPoint(0.5 + R() * 0.16); return { x: (R() - 0.5) * XW * 0.7, y: p.y, z: p.z, sc: 0.5 + R() * 2.2, ph: R(), up: R() * 5 }; });
  wave.add(spray); spray.frustumCulled = false;
  const sprayAt = (lt) => {
    sp.forEach((d, i) => { const q = (lt * 0.5 + d.ph) % 1, rise = Math.sin(q * Math.PI) * d.up * s;
      dm.position.set(d.x, d.y + rise - 0.5 * s, d.z + (R_off(d, q))); dm.scale.setScalar(d.sc * s * (0.4 + 0.6 * Math.sin(q * Math.PI))); dm.updateMatrix(); spray.setMatrixAt(i, dm.matrix); });
    spray.instanceMatrix.needsUpdate = true;
  };
  const R_off = (d, q) => q * d.up * 0.8 * s;
  sprayAt(0);

  // ---- what lies beneath ----
  const z0 = toe + 1.5 * s; // the street starts after the toe ends (no z-fighting)
  const sea = new T.Mesh(new T.PlaneGeometry(900 * s, 900 * s), new T.MeshStandardMaterial({ color: P.colors.deep, roughness: 0.2, metalness: 0.2 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.1 * s, city ? -450 * s + z0 : 0); scene.add(sea);
  const crowd = [];
  if (city) {
    const win = canvasTex(128, 128, (g, w, h) => { g.fillStyle = "#c9bca8"; g.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) { g.fillStyle = (x * 7 + y * 3) % 5 === 0 ? "#f3d98a" : "#4a6272"; g.fillRect(10 + x * 40, 10 + y * 30, 24, 18); } }, { repeat: [1, 1] });
    win.wrapS = win.wrapT = T.RepeatWrapping;
    const street = new T.Mesh(new T.PlaneGeometry(80 * s, 160 * s), new T.MeshStandardMaterial({ color: "#4a4d57", roughness: 1 }));
    street.rotation.x = -Math.PI / 2; street.position.set(0, 0, z0 + 80 * s); scene.add(street);
    for (const side of [-1, 1]) {
      let z = z0 + 0.5 * s;
      const walk = new T.Mesh(new T.PlaneGeometry(10 * s, 160 * s), new T.MeshStandardMaterial({ color: "#8d8a86", roughness: 1 })); walk.rotation.x = -Math.PI / 2; walk.position.set(side * 8.5 * s, 0.1 * s, z0 + 80 * s); scene.add(walk);
      while (z < z0 + 150 * s) {
        const w = (12 + R() * 8) * s, h = (9 + R() * 16) * s, d = 14 * s, g = new T.BoxGeometry(d, h, w), uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(w, d) / (5 * s), uv.getY(i) * h / (6 * s));
        const b = new T.Mesh(g, new T.MeshStandardMaterial({ map: win, color: new T.Color().setHSL(R() * 0.12 + 0.04, 0.25, 0.7), roughness: 0.9 }));
        b.position.set(side * (17 * s + d / 2 - 7 * s), h / 2, z + w / 2); scene.add(b); z += w + 0.3 * s;
      }
    }
    const carCol = ["#d9534f", "#2f7fd0", "#e8b73a", "#eeeeee", "#4fa86b"];
    for (let k = 0; k < P.cars; k++) {
      const g = new T.Group(), m = new T.MeshStandardMaterial({ color: carCol[k % 5], roughness: 0.5 });
      const body = new T.Mesh(new T.BoxGeometry(1.8 * s, 0.7 * s, 4.2 * s), m), cab = new T.Mesh(new T.BoxGeometry(1.6 * s, 0.6 * s, 2.2 * s), new T.MeshStandardMaterial({ color: "#2a3340", roughness: 0.2 }));
      body.position.y = 0.55 * s; cab.position.set(0, 1.1 * s, -0.2 * s); g.add(body, cab);
      g.position.set((k % 2 ? 2.2 : -2.2) * s, 0, z0 + (4 + k * 8) * s); scene.add(g);
    }
    const ids = ctx.casts.map((x) => x.id), protos = ids.slice(0, 5).map((id) => { const p = ctx.char(id, { height: 1.7 * s }); p.set({ expression: "scared", action: "react" }); return p; });
    for (let k = 0; k < P.crowd && protos.length; k++) {
      const o = protos[k % protos.length].obj.clone(); o.position.set((R() - 0.5) * 15 * s, 0, z0 + (3 + R() * 26) * s); scene.add(o); crowd.push(o);
    }
  }

  // ---- the cast member on the crest ----
  const id = P.cast === null ? ctx.casts[0]?.id : P.cast, me = id && ctx.char(id, { height: P.heroHeight * s });
  if (me) me.obj.position.set(0, crest.y - 0.12 * P.heroHeight * s, crest.z), scene.add(me.obj);
  const POSE = { cheer: { action: "cheer", mood: { k: 1 } }, standing: { action: "idle" }, "arms-out": { custom: { arms: [[-75, 0], [75, 0]], legs: [-6, 6], knees: [0, 0], lean: 0, turn: 0, shift: [0, 0] } } };

  const H = P.height, cz = crest.z, cy = crest.y;
  const c0 = P.cam ?? { pos: [[-0.2 * H, 0.1 * H, cz + 2.7 * H], [0, 0.3 * H, cz + 2.3 * H], [0.1 * H, cy - 0.2 * H, cz + 1.0 * H]],
    look: [[0, 0.62 * H, cz - 0.1 * H], [0, 0.75 * H, cz], [0, cy + 0.05 * H, cz]], fov: [42, 36] };
  const move = resolveCam(P.cam) ?? rig({ ease: "io", drift: 0.05 * s, ...c0 });
  const post0 = { bloom: 0.2, sat: 1.12, vig: 0.4 };
  // the sun is a small glow far behind the crest (a big additive sprite washes the frame out)
  const glow = new T.Sprite(new T.SpriteMaterial({ map: canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,.45)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }),
    color: P.sun.color, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  glow.position.set(...P.sun.at.map((v) => v * H)); glow.position.z -= 0; glow.scale.setScalar(P.sun.glow * H * 3); scene.add(glow);

  return {
    scene,
    cam(u, cam, t) { move(u, cam, t); dome.position.copy(cam.position); for (const o of crowd) o.rotation.y = Math.atan2(cam.position.x - o.position.x, cam.position.z - o.position.z); },
    post: (lt, u) => ({ ...post0, ...(typeof P.post === "function" ? P.post(lt, u) : P.post) }),
    update(lt, u) {
      wave.position.z = P.speed * s * lt;
      if (P.spray) sprayAt(lt);
      if (me) { me.set({ ...POSE[P.pose], expression: P.expression, t: lt }); me.obj.scale.setScalar(1 + P.heroGrow * u); }
    },
  };
}
