// Hero kit `void-lattice`: a black void full of instanced atoms / molecules (a frozen wall of air to push against, a cloud,
// a shell that closes round the cast member), floating legend labels, a push ring at the hand; variant "statue-field": the
// same void with a grey crowd of frozen figures and one warm light. Everything is a pure function of the shot time.
// Use it from a part's hero/<name>.js:
//   import { build as kit } from "/page/hero/kits/void-lattice.js";
//   export const build = (ctx) => kit(ctx, { region: "wall", pose: "pushing" });
// params: see PARAMS (defaults) and docs/hero-kits.md.
import { resolveCam } from "/page/camera-moves.js";
import { rig, canvasTex, sstep } from "/page/hero/camera.js";

export const name = "void-lattice";
export const PARAMS = {
  variant: "lattice",          // "lattice" | "statue-field"
  elements: "N:#3d7bff:78,O:#ff4a4a:21", // "SYM:#colour[:ratio]" list, or [{ sym, color, ratio, r }]
  count: 900,                  // molecules (a dumbbell is 2 atoms)
  region: "wall",              // "wall" (a slab ahead of the cast member) | "cloud" | "shell" (closes round the head)
  size: null,                  // region size [w, h, d] (wall / cloud) or [inner, outer] radius (shell); null = per-region default
  shape: "dumbbell",           // "dumbbell" | "sphere"
  atom: 0.07, bond: 0.09,      // atom radius, half bond length (world units)
  drift: 0,                    // 0 = frozen (a hair of tremor), else metres/second-ish thermal drift
  glow: 0.8,                   // emissive strength of the atoms, also lifts the bloom
  labels: true,                // true = one per element ("N2  78%"), false, or [{ text, color, at: [x, y, z] }]
  bg: "#04050b", fog: [6, 40], // void colour and fog near / far
  key: { color: "#8ab4ff", at: [-1.8, 2.2, 3], power: 60, dist: 14 }, // the cold point light; null for none
  ambient: ["#303c6a", 0.6],   // [colour, intensity]
  floor: "#151a2c",            // a dark floor disc, or null for a pure void
  cast: null,                  // cast id of the character (default: the first of the series), false = nobody
  pose: "pushing",             // "pushing" | "gasping" | "standing" | "none"
  height: 1.78, at: [-0.4, 0], // character height, [x, z] position
  expression: null, tint: "#9aa8e0", // face override, card tint (the engine's cards ignore the lights)
  rim: "#cfdcff",              // a light halo round cast cards (black ink vanishes in a void); null = none
  ring: true, ringAt: null,    // push ring at the hand (pushing), hand position or null for the default
  crowd: 90, crowdRadius: [2.2, 16], statue: "#8a90a0", // statue-field: figures, ring of radii, rim colour (the body is greyed)
  light: { color: "#ffd488", at: [0.5, 0.4, 0.3], power: 25, dist: 14, size: 0.3 }, // statue-field's warm source
  cam: null,                   // { pos: [[x,y,z]..], look: [[..]..], fov: [a, b], ease, drift } or null for the per-region default
  post: null,                  // post keys (stage.js POST0) or (lt, u) => keys, merged over the defaults
};

const parseElements = (e) => {
  const L = typeof e === "string" ? e.split(",").map((s) => { const [sym, color, ratio] = s.trim().split(":"); return { sym, color, ratio: +ratio || 1 }; }) : e;
  const sum = L.reduce((a, x) => a + (x.ratio ?? 1), 0);
  return L.map((x) => ({ r: 1, ...x, ratio: (x.ratio ?? 1) / sum }));
};

// pushing: the near arm out level, strained by a tremor; lean into the wall (degrees from straight down, + toward +x)
const PUSH = (lt) => ({ arms: [[62, -8], [100 + Math.sin(lt * 9) * 2, 0]], legs: [-26, 14], knees: [0, 18], lean: -14, turn: 0, shift: [0, 0] });

/** a card material that draws the card's own pixels and a `rim` halo (alpha dilated by `px` texels) round them */
function rimmed(T, map, rim, px = 7, grey = 0) {
  return new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: map }, rim: { value: new T.Color(rim) }, grey: { value: grey }, d: { value: px / 1024 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform sampler2D map; uniform vec3 rim; uniform float d, grey; varying vec2 vUv;
      void main() {
        vec4 c = texture2D(map, vUv); float a = 0.0;
        for (int i = 0; i < 12; i++) { float t = float(i) * 0.5236; a = max(a, texture2D(map, vUv + vec2(cos(t), sin(t)) * d).a); }
        vec3 body = mix(c.rgb, vec3(dot(c.rgb, vec3(0.3, 0.59, 0.11))) * vec3(0.58, 0.6, 0.68), grey);
        gl_FragColor = vec4(mix(rim, body, c.a), max(c.a, a * 0.85));
        #include <colorspace_fragment>
      }` });
}

const REGION = { // default size, centre of the atoms, camera framing for a 1.78 high cast member at x
  wall: { size: [6.5, 4.8, 6] }, cloud: { size: [5, 3.6, 4] }, shell: { size: [1.1, 3.2] },
};

/** build(ctx, opts): the hero module contract with the kit's params over PARAMS */
export function build(ctx, opts = {}) {
  const P = { ...PARAMS, ...opts }, T = ctx.THREE, R = ctx.rng("lattice"), scene = new T.Scene();
  const statues = P.variant === "statue-field", k = P.height / 1.78, [hx, hz] = P.at, cy = 0.78 * P.height;
  scene.background = new T.Color(P.bg); scene.fog = new T.Fog(P.bg, ...P.fog);
  scene.add(new T.AmbientLight(P.ambient[0], P.ambient[1]));
  if (P.key) { const l = new T.PointLight(P.key.color, P.key.power * k, P.key.dist * k); l.position.set(...P.key.at); scene.add(l); }
  if (P.floor) {
    const f = new T.Mesh(new T.CircleGeometry(statues ? 100 : 30, 48), new T.MeshStandardMaterial({ color: P.floor, roughness: statues ? 0.9 : 0.6 }));
    f.rotation.x = -Math.PI / 2; scene.add(f);
  }

  // ---- atoms: one InstancedMesh per element ----
  const els = parseElements(P.elements), atoms = els.map(() => []), dm = new T.Object3D();
  const [sw, sh, sd] = P.size ?? REGION[P.region].size, pick = () => { let x = R(), i = 0; while (i < els.length - 1 && x > els[i].ratio) x -= els[i++].ratio; return i; };
  for (let i = 0; !statues && i < P.count; i++) {
    let x, y, z;
    if (P.region === "shell") { // uniform in a shell round the head
      let d; do { d = [R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]; } while (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] > 1);
      const m = Math.hypot(...d) || 1, r = sw + R() * (sh - sw);
      [x, y, z] = [hx + (d[0] / m) * r * k, cy + (d[1] / m) * r * k, hz + (d[2] / m) * r * k];
    } else if (P.region === "cloud") [x, y, z] = [hx + (R() - 0.5) * sw, R() * sh, hz + (R() - 0.5) * sd];
    else [x, y, z] = [hx + 0.5 * k + R() * sw, R() * sh, hz + (R() - 0.7) * sd]; // mostly behind the hand: little hides the cast member
    const a = new T.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), e = pick(), ph = R() * 6.28;
    const pairs = P.shape === "sphere" ? [0] : [-1, 1];
    for (const s of pairs) atoms[e].push({ x: x + a.x * P.bond * s, y: y + a.y * P.bond * s, z: z + a.z * P.bond * s, ph, ax: a.x, ay: a.y, az: a.z });
  }
  const meshes = els.map((el, e) => {
    const c = new T.Color(el.color), m = new T.InstancedMesh(new T.SphereGeometry(P.atom * el.r, 10, 8),
      new T.MeshStandardMaterial({ color: c, roughness: 0.3, emissive: c.clone().multiplyScalar(0.5), emissiveIntensity: P.glow }), Math.max(1, atoms[e].length));
    m.count = atoms[e].length; m.frustumCulled = false; scene.add(m); return m;
  });
  const place = (lt) => {
    const amp = P.drift ? P.drift * 0.05 : 0.004, w = P.drift ? 1.3 : 2.1; // frozen air still trembles a hair
    atoms.forEach((list, e) => {
      list.forEach((a, i) => {
        const s = Math.sin(lt * w + a.ph) * amp, t = Math.cos(lt * w * 0.8 + a.ph * 1.7) * amp;
        dm.position.set(a.x + a.ax * s + t, a.y + a.ay * s, a.z + a.az * s); dm.updateMatrix(); meshes[e].setMatrixAt(i, dm.matrix);
      });
      meshes[e].instanceMatrix.needsUpdate = true;
    });
  };
  place(0);

  // ---- legend labels (sprites always face the camera) ----
  const labels = P.labels === true ? els.map((el, i) => ({ text: `${el.sym}${P.shape === "sphere" ? "" : "2"}  ${Math.round(el.ratio * 100)}%`, color: el.color,
    at: [hx + 0.8 * k, (2.35 - i * 0.45) * k, hz + 1.5] })) : P.labels || [];
  if (!statues) for (const l of labels) {
    const tex = canvasTex(512, 160, (g, w, h) => { g.font = "bold 84px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 10; g.strokeStyle = "#000"; g.fillStyle = l.color; g.strokeText(l.text, w / 2, h / 2); g.fillText(l.text, w / 2, h / 2); });
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, fog: false, toneMapped: false, depthWrite: false }));
    s.scale.set(1.5 * k, 0.47 * k, 1); s.position.set(...l.at); scene.add(s);
  }

  // ---- the cast member ----
  const id = P.cast === null ? ctx.casts[0]?.id : P.cast, me = P.pose !== "none" && id && ctx.char(id, { height: P.height });
  const dress = (c) => { if (P.rim) c.mesh.material = rimmed(T, c.mesh.material.map, P.rim); else c.mesh.material.color.set(P.tint); };
  if (me) { me.obj.position.set(hx, 0, hz); dress(me); scene.add(me.obj); }

  // ---- push ring at the hand ----
  const ring = new T.Mesh(new T.RingGeometry(0.2, 0.24, 40), new T.MeshBasicMaterial({ color: 0xaad0ff, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, side: T.DoubleSide, depthWrite: false, fog: false }));
  ring.visible = !statues && P.ring && P.pose === "pushing" && !!me; scene.add(ring);
  const hand = P.ringAt ?? [hx + 0.27 * P.height, 0.66 * P.height, hz + 0.1];

  // ---- statue-field: a grey crowd, one warm light ----
  const crowd = [];
  if (statues) {
    scene.add(new T.DirectionalLight(0x8aa6f0, 1.4).translateX(-10).translateY(16).translateZ(8));
    const L = P.light, wl = new T.PointLight(L.color, L.power, L.dist); wl.position.set(0, 1.4, 1.5); scene.add(wl);
    const orb = new T.Mesh(new T.SphereGeometry(L.size * 0.4, 16, 12), new T.MeshBasicMaterial({ color: L.color, toneMapped: false })); orb.position.set(...L.at); scene.add(orb);
    const glow = new T.Sprite(new T.SpriteMaterial({ map: canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,.9)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }),
      color: L.color, transparent: true, opacity: 0.45, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    glow.scale.setScalar(L.size * 2.4); glow.position.set(...L.at); scene.add(glow);
    const POSES = [{ expression: "terrified", action: "react" }, { expression: "happy" }, { expression: "neutral", action: "point" }, { expression: "shocked", action: "cheer" },
      { expression: "grin", action: "walk", phase: 0.3 }, { expression: "sad" }];
    const protos = POSES.map((o, i) => { const c = ctx.char(id, { height: P.height }); c.set(o); c.mesh.material = rimmed(T, c.mesh.material.map, P.statue, 7, 0.9); return c; });
    for (let i = 0; i < P.crowd; i++) {
      const o = protos[i % protos.length].obj.clone(), a = R() * 6.2832, [r0, r1] = P.crowdRadius, r = r0 + Math.sqrt(R()) * (r1 - r0);
      const x = Math.cos(a) * r, z = Math.sin(a) * r - 2;
      if (Math.abs(x) < 1.8 && z > -0.8) { i--; continue; } // keep the camera's path (up from the hero) clear
      o.position.set(x, 0, z); o.scale.setScalar(0.9 + R() * 0.2); scene.add(o); crowd.push(o);
    }
  }

  const zf = ctx.W > ctx.H ? 0.62 : 1; // landscape sees wider: come closer
  const c = P.cam ?? (statues ? { pos: [[0.4, 0.5, 3.4], [0.3, 0.9, 4.6], [0, 3, 9.5], [1, 8.5, 17]], look: [[0, 1.5, 0], [0, 1.3, 0], [0, 1, 0], [0, 0.5, -4]], fov: [36, 44], drift: 0.012 }
    : P.region === "shell" ? { pos: [[hx + 0.1 * k, 1.5 * k, 5.2 * k * zf], [hx, 1.5 * k, 3.3 * k * zf]], look: [[hx, 1.4 * k, 0], [hx, 1.45 * k, 0]], fov: [34, 30], drift: 0.015 }
    : { pos: [[hx + 0.1 * k, 1.6 * k, 7.2 * k * zf], [hx + 0.5 * k, 1.5 * k, 6.2 * k * zf], [hx + 0.7 * k, 1.4 * k, 5.9 * k * zf]], look: [[hx + 0.5 * k, 1.2 * k, 0], [hx + 0.55 * k, 1.2 * k, 0], [hx + 0.6 * k, 1.2 * k, 0]], fov: [40, 36], drift: 0.012 });
  const move = resolveCam(P.cam) ?? rig({ ease: "io", ...c });
  const post0 = { bloom: 0.3 + 0.5 * P.glow, vig: 0.55, sat: statues ? 0.6 : 1, tint: statues ? [0.92, 0.96, 1.08] : [1, 1, 1] };

  return {
    scene,
    cam(u, cam, t) {
      move(u, cam, t);
      for (const o of crowd) o.rotation.y = Math.atan2(cam.position.x - o.position.x, cam.position.z - o.position.z);
      ring.quaternion.copy(cam.quaternion);
    },
    post: (lt, u) => ({ ...post0, ...(typeof P.post === "function" ? P.post(lt, u) : P.post) }),
    update(lt, u) {
      if (P.drift) place(lt);
      if (me) {
        const pose = { pushing: { custom: PUSH(lt), expression: P.expression ?? "angry", t: lt }, gasping: { action: "gasp", mood: { k: 1 }, expression: P.expression ?? "terrified", t: lt },
          standing: { action: "idle", expression: P.expression ?? "worried", t: lt } }[P.pose];
        me.set(pose);
        me.obj.position.x = hx + (P.pose === "pushing" ? Math.sin(lt * 9) * 0.03 * (1 - u * 0.3) : 0);
      }
      if (ring.visible) { const q = (lt * 1.4) % 1; ring.position.set(...hand); ring.scale.setScalar(0.6 + q * 1.4); ring.material.opacity = (1 - q) * 0.6; }
    },
  };
}
