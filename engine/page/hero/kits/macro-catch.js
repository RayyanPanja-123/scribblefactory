// Hero kit `macro-catch`: an extreme close-up of an object (bullet, coin, mug or a library prop) flying in, with a big
// hand that opens, closes in a pinch FRAMING the object (index above, thumb below, tips on its surface) and holds it while
// it glows. Bokeh background, speed lines + shock rings while it flies, slow orbit and push-in. A pure function of the shot time.
//   import { build as kit } from "/page/hero/kits/macro-catch.js";
//   export const build = (ctx) => kit(ctx, { object: "bullet" });
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { resolveCam } from "/page/camera-moves.js";
import { rig, canvasTex, sstep, clamp, lerp, ease } from "/page/hero/camera.js";
import { drawPropOnly } from "/page/stickman.js";

export const name = "macro-catch";
export const PARAMS = {
  object: "bullet",          // "bullet" | "coin" | "mug" | "prop:<library prop id>"
  size: 1,                   // scale of object and hand
  grabAt: 0.55,              // fraction of the shot at which the fingers close
  from: [-1.2, 0.15],        // where it flies in from, x / y (in object-size units; it comes to rest at the centre)
  fx: true,                  // speed lines and shock rings while it flies, a ring pulse at the grab
  bokeh: true,               // coloured out-of-focus lights behind
  glow: "#ff9a30",           // colour the object glows when caught (null = none)
  bg: "#161a24",
  hand: "#fbf9f2", sleeve: null, // hand fill; cuff colour (default: the cast's top colour)
  fill: 0.62,                // how much of the frame width the object takes at the end
  cam: null,                 // { pos, look, fov, ease, drift } absolute (relative to the object at the origin), or the default orbit + push-in
  post: null,
};

const TAU = Math.PI * 2;

// the object: { obj, ro (half height seen from the side: where the fingertips touch), L (longest side), spin (rad/s about y) }
function makeObject(ctx, P, env) {
  const T = ctx.THREE, S = P.size, kind = P.object;
  const mat = (c, m, r) => new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r, envMapIntensity: 1.6, emissive: new T.Color(0), emissiveIntensity: 0 });
  if (kind === "bullet") {
    const prof = [[0, -0.55], [0.12, -0.55], [0.14, -0.3], [0.14, 0.05], [0.12, 0.22], [0.08, 0.38], [0.035, 0.5], [0, 0.54]].map((p) => new T.Vector2(p[0], p[1]));
    const m = new T.Mesh(new T.LatheGeometry(prof, 36), mat("#d99a4a", 1, 0.2)); m.rotation.z = -Math.PI / 2; m.scale.setScalar(S);
    const g = new T.Group().add(m); return { obj: g, mats: [m.material], ro: 0.14 * S, L: 1.1 * S, spin: 0 };
  }
  if (kind === "coin") {
    const m = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 0.07, 48), [mat("#f2b84a", 1, 0.3), mat("#f6c860", 1, 0.25), mat("#f6c860", 1, 0.25)]); m.rotation.x = Math.PI / 2; m.scale.setScalar(S);
    const g = new T.Group().add(m); return { obj: g, mats: m.material, ro: 0.5 * S, L: 1 * S, spin: 2.2 };
  }
  if (kind === "mug") {
    const prof = [[0, -0.4], [0.36, -0.4], [0.4, -0.35], [0.4, 0.38], [0.37, 0.4], [0.33, 0.37], [0.33, -0.33], [0, -0.33]].map((p) => new T.Vector2(p[0], p[1]));
    const body = new T.Mesh(new T.LatheGeometry(prof, 40), mat("#f4f1ea", 0.05, 0.35)), h = new T.Mesh(new T.TorusGeometry(0.2, 0.05, 10, 28, Math.PI), body.material);
    h.rotation.z = -Math.PI / 2; h.position.set(0.4, 0, 0); const g = new T.Group().add(body, h); g.scale.setScalar(S);
    return { obj: g, mats: [body.material], ro: 0.4 * S, L: 1 * S, spin: 0.8 };
  }
  if (kind.startsWith("prop:")) { // a library prop: its own drawing, cropped to the ink, as a card
    const cv = Object.assign(document.createElement("canvas"), { width: 1024, height: 1024 });
    drawPropOnly(cv, { kind: kind.slice(5), seed: 1 });
    const d = cv.getContext("2d").getImageData(0, 0, 1024, 1024).data; let x0 = 1024, y0 = 1024, x1 = 0, y1 = 0;
    for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) if (d[(y * 1024 + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const w = Math.max(8, x1 - x0 + 1), h = Math.max(8, y1 - y0 + 1), tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
    tex.repeat.set(w / 1024, h / 1024); tex.offset.set(x0 / 1024, 1 - (y1 + 1) / 1024);
    const hw = 1.1 * S, ww = hw * (w / h), m = new T.Mesh(new T.PlaneGeometry(ww, hw), new T.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: T.DoubleSide }));
    return { obj: new T.Group().add(m), mats: [], ro: hw / 2, L: Math.max(ww, hw), spin: 0, card: true };
  }
  throw new Error(`macro-catch: unknown object "${kind}" (bullet | coin | mug | prop:<id>)`);
}

/** a hand seen from the side on a 1024 card, pinching at P = (380, 512): the fingers' tips go from wide open (k = 0) to touching
 *  the object `ro` px above / below P (k = 1). Palm and cuff sit at the right. */
function drawHand(g, k, ro, fill, sleeve, tremor) {
  const P = [380, 512], ink = "#1c1b2b", W = 1024;
  g.clearRect(0, 0, W, W); g.lineCap = "round"; g.lineJoin = "round";
  const lerp2 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  const ik = (B, Tp, L1, L2, up) => { // two-link chain from B to Tp, the elbow on the upper (up) or lower side
    const dx = Tp[0] - B[0], dy = Tp[1] - B[1], d = clamp(Math.hypot(dx, dy), Math.abs(L1 - L2) + 1, L1 + L2 - 1), th = Math.atan2(dy, dx);
    const a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), c1 = [B[0] + Math.cos(th - a) * L1, B[1] + Math.sin(th - a) * L1], c2 = [B[0] + Math.cos(th + a) * L1, B[1] + Math.sin(th + a) * L1];
    return [B, (up ? c1[1] < c2[1] : c1[1] > c2[1]) ? c1 : c2, [B[0] + dx * Math.min(1, d / Math.hypot(dx, dy) || 1), B[1] + dy * Math.min(1, d / Math.hypot(dx, dy) || 1)]];
  };
  const limb = (pts, wd) => { // an outlined capsule chain
    for (const [w, c] of [[wd + 24, ink], [wd, fill]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...pts[0]); g.quadraticCurveTo(...pts[1], ...pts[2]); g.stroke(); }
  };
  const gap = ro + 25 + tremor; // tip centre distance from P: the object's surface plus the finger's own half width
  const idx = ik([690, 440], lerp2([300, 110], [P[0] + 15, P[1] - gap], k), 200, 190, true);
  const thb = ik([700, 640], lerp2([320, 930], [P[0] + 15, P[1] + gap], k), 170, 150, false);
  // cuff and the three curled fingers behind the palm
  g.fillStyle = sleeve; g.strokeStyle = ink; g.lineWidth = 14; g.beginPath(); g.roundRect(870, 330, 220, 380, 26); g.fill(); g.stroke();
  for (let i = 0; i < 3; i++) limb(ik([720, 470 + i * 34], [600 + i * 18, 485 + i * 40], 90, 80, true), 40);
  g.fillStyle = fill; g.strokeStyle = ink; g.lineWidth = 14; g.beginPath(); g.ellipse(790, 540, 150, 175, 0, 0, TAU); g.fill(); g.stroke();
  limb(idx, 44); limb(thb, 50);
}

export function build(ctx, opts = {}) {
  const P = { ...PARAMS, ...opts }, T = ctx.THREE, R = ctx.rng("catch"), scene = new T.Scene(), S = P.size;
  const dur = Math.max(0.1, (ctx.end - ctx.start) / ctx.fps);
  scene.background = new T.Color(P.bg); scene.fog = new T.Fog(P.bg, 6 * S, 30 * S);
  scene.environment = new T.PMREMGenerator(ctx.renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.5;
  scene.add(new T.HemisphereLight(0x4a6a9a, 0x201510, 0.5));
  const sun = new T.DirectionalLight(0xffe0b0, 2.4); sun.position.set(4, 6, 8); scene.add(sun);
  const rimL = new T.PointLight(0x40e0ff, 40 * S, 18 * S); rimL.position.set(-3 * S, 1 * S, -2 * S); scene.add(rimL);

  const o = makeObject(ctx, P, scene.environment), obj = o.obj; scene.add(obj);
  const warm = new T.PointLight(P.glow ?? "#fff", 0, 4 * S); scene.add(warm);
  const halo = new T.Sprite(new T.SpriteMaterial({ map: canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,.8)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }),
    color: P.glow ?? "#fff", transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false })); halo.scale.setScalar(o.L * 1.3); scene.add(halo);

  // speed lines + shock rings trail the object (in a group that follows it)
  const trail = new T.Group(); scene.add(trail); const lines = [], rings = [];
  if (P.fx) {
    for (let i = 0; i < 26; i++) {
      const len = (1.5 + R() * 2.5) * S, l = new T.Mesh(new T.BoxGeometry(len, 0.01 * S, 0.01 * S), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, fog: false, depthWrite: false }));
      const a = R() * TAU, r = (0.4 + R() * 0.9) * S; l.position.set(-(0.6 + R() * 1.4) * S - len / 2, Math.sin(a) * r, Math.cos(a) * r); trail.add(l); lines.push(l);
    }
    for (let i = 0; i < 6; i++) {
      const r = new T.Mesh(new T.TorusGeometry((0.35 + i * 0.13) * S, 0.012 * S, 6, 60), new T.MeshBasicMaterial({ color: 0xcdf4ff, transparent: true, opacity: 0.5 - i * 0.05, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
      r.rotation.y = Math.PI / 2; r.position.x = -(0.4 + i * 0.42) * S; trail.add(r); rings.push(r);
    }
  }
  const pulse = new T.Mesh(new T.RingGeometry(0.96, 1, 64), new T.MeshBasicMaterial({ color: P.glow ?? "#fff", transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false })); scene.add(pulse);

  // bokeh: out-of-focus coloured lights far behind
  const bokeh = new T.Group(); scene.add(bokeh);
  if (P.bokeh) for (let i = 0; i < 40; i++) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: halo.material.map, color: [0x30d5d0, 0xffb347, 0xff6b9a, 0x6aa8ff][i % 4], transparent: true, opacity: 0.2 + R() * 0.3, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    s.scale.setScalar((0.6 + R() * 1.6) * S); s.position.set((-4 + R() * 9) * S, (R() - 0.5) * 6 * S, (-4 - R() * 3) * S); bokeh.add(s);
  }

  // the hand: a billboard card scaled so the pinch gap on it is exactly the object's own height
  const RO_PX = 70, ppw = RO_PX / o.ro, HW = 1024 / ppw; // pixels per world unit, card size in world units
  const cv = Object.assign(document.createElement("canvas"), { width: 1024, height: 1024 }), g2 = cv.getContext("2d"), tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
  const hand = new T.Mesh(new T.PlaneGeometry(HW, HW), new T.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, fog: false })); scene.add(hand);
  const id = ctx.casts[0]?.id, sleeve = P.sleeve ?? (id && ctx.cast(id)?.top?.color) ?? "#2fb5b0";

  // timeline (u = shot fraction): fly in until grabAt, then hold and glow
  const gk = P.grabAt, fly = (u) => ease.out(clamp(u / gk)), posAt = (u) => [lerp(P.from[0] * S, 0, fly(u)), lerp(P.from[1] * S, 0, fly(u)) + (u > gk ? Math.sin((u - gk) * dur * 2.1) * 0.012 * S : 0)];
  // camera: a slow orbit + push-in around the object's path, distance from how much of the frame the object takes
  const asp = ctx.W / ctx.H, f0 = 34, f1 = 28, tf = Math.tan((f1 * Math.PI) / 360);
  const dW = o.L / (P.fill * 2 * tf * Math.min(asp, 1.2)), dH = (0.75 * HW) / (0.85 * 2 * tf), d = Math.max(dW, dH);
  const arc = [0, 0.33, 0.66, 1].map((u) => { const az = lerp(-0.7, 0.12, u), el = lerp(0.2, 0.05, u), r = d * lerp(1.45, 1, ease.io(u)), [ox, oy] = posAt(u);
    return { pos: [ox + Math.sin(az) * r * Math.cos(el), oy + Math.sin(el) * r, Math.cos(az) * r * Math.cos(el)], look: [ox, oy, 0] }; });
  const move = resolveCam(P.cam) ?? rig({ pos: P.cam?.pos ?? arc.map((a) => a.pos), look: P.cam?.look ?? arc.map((a) => a.look), fov: P.cam?.fov ?? [f0, f1], ease: P.cam?.ease ?? "lin", drift: P.cam?.drift ?? 0.008 * S });
  const post0 = { bloom: 0.5, sat: 1.1, vig: 0.5 };
  const cr = new T.Vector3(), cu = new T.Vector3();

  return {
    scene,
    cam(u, cam, t) {
      move(u, cam, t);
      const [ox, oy] = posAt(u), k = sstep(gk - 0.28, gk, u), a = ease.io(k);
      cr.set(1, 0, 0).applyQuaternion(cam.quaternion); cu.set(0, 1, 0).applyQuaternion(cam.quaternion);
      // the card's pinch point P = (380, 512) sits on the object; before the grab the whole hand slides in from lower right
      const sx = (512 - 380) / ppw + (1 - a) * 0.95 * HW, sy = (512 - 512) / ppw - (1 - a) * 0.6 * HW;
      hand.position.set(ox, oy, 0.05 * S).addScaledVector(cr, sx).addScaledVector(cu, sy); hand.quaternion.copy(cam.quaternion);
      halo.position.set(ox, oy, -0.1 * S); pulse.position.set(ox, oy, 0.02 * S); pulse.quaternion.copy(cam.quaternion);
      if (o.card) obj.quaternion.copy(cam.quaternion);
    },
    post: (lt, u) => ({ ...post0, ...(typeof P.post === "function" ? P.post(lt, u) : P.post) }),
    update(lt, u) {
      const [ox, oy] = posAt(u), moving = 1 - sstep(gk - 0.12, gk, u), held = sstep(gk, gk + 0.12, u), q = clamp((u - gk) * dur / 0.6);
      obj.position.set(ox, oy, 0); trail.position.set(ox, oy, 0);
      if (!o.card) { obj.rotation.y = o.spin ? lt * o.spin * (1 - held) : 0; obj.rotation.z = o.spin ? 0 : 0.3 * fly(u); }
      trail.visible = P.fx && moving > 0.02;
      lines.forEach((l) => { l.material.opacity = 0.3 * moving; }); rings.forEach((r, i) => { r.material.opacity = (0.5 - i * 0.05) * moving; });
      const gl = P.glow ? held * (0.6 + 0.1 * Math.sin(lt * 7)) : 0;
      for (const m of o.mats) { m.emissive.set(P.glow ?? "#000"); m.emissiveIntensity = gl; }
      warm.position.set(ox, oy, 0.8 * S); warm.intensity = gl * 14 * S; halo.material.opacity = gl * 0.4;
      pulse.visible = P.fx && q > 0 && q < 1; pulse.scale.setScalar(o.L * (0.4 + q * 1.2)); pulse.material.opacity = (1 - q) * 0.5;
      const k = sstep(gk - 0.28, gk, u);
      drawHand(g2, ease.io(k), RO_PX, P.hand, sleeve, Math.sin(lt * 20) * 1.2 * held);
      tex.needsUpdate = true;
    },
  };
}
