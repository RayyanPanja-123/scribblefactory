// Example hero shot: rain that stops mid-air. Copy it to <part>/hero/frozen-rain.js and write `@hero frozen-rain` before a line.
// A pure function of the shot's time: the drops fall until FREEZE seconds, ease to a halt, then hang and drift a hair.
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { rig, sstep } from "/page/hero/camera.js";

const FREEZE = 0.7, DROPS = 260, TOP = 5;

export function build(ctx) {
  const T = ctx.THREE, R = ctx.rng("drops");
  const scene = new T.Scene();
  scene.background = new T.Color("#0e2430"); scene.fog = new T.Fog("#0e2430", 7, 22);
  scene.environment = new T.PMREMGenerator(ctx.renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.5;
  scene.add(new T.HemisphereLight(0x3a8fa0, 0x201510, 0.5));
  const key = new T.DirectionalLight(0xffe0b0, 2.2); key.position.set(3, 5, 6); scene.add(key);
  const rim = new T.PointLight(0x40e0ff, 30, 20); rim.position.set(-4, 2, 2); scene.add(rim);
  const floor = new T.Mesh(new T.CircleGeometry(30, 48), new T.MeshStandardMaterial({ color: "#16313b", roughness: 0.35, metalness: 0.2 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);

  const drops = new T.InstancedMesh(new T.SphereGeometry(1, 10, 8), new T.MeshStandardMaterial({ color: "#7fb4d4", roughness: 0.08, metalness: 0.1, envMapIntensity: 0.9 }), DROPS);
  drops.frustumCulled = false; scene.add(drops);
  const seed = Array.from({ length: DROPS }, () => ({ x: (R() - 0.5) * 7, y: R() * TOP, z: -4 + R() * 6.5, v: 6 + R() * 3, r: 0.014 + R() * 0.03, ph: R() * 6.28 }));
  const m = new T.Object3D();

  const me = ctx.casts[0]?.id, hero = me && ctx.char(me, { height: 1.7 });
  if (hero) { hero.obj.position.set(0, 0, 0); scene.add(hero.obj); }

  return {
    scene, cam: rig({ pos: [[2.4, 1.5, 6.4], [0.8, 1.3, 4.6]], look: [[0, 1.0, 0], [0, 1.15, 0]], fov: [40, 32], ease: "io", drift: 0.01 }),
    post: (lt) => { const f = Math.max(0, 1 - Math.abs(lt - FREEZE) / 0.12); return { bloom: 0.2 + 0.6 * f, flash: 0.1 * f, sat: lt > FREEZE ? 0.8 : 1, vig: 0.4 }; },
    update(lt) {
      const s = lt < FREEZE ? lt : FREEZE + (1 - Math.exp(-(lt - FREEZE) * 8)) * 0.04, stopped = sstep(FREEZE, FREEZE + 0.3, lt);
      seed.forEach((d, i) => {
        const y = (((d.y - d.v * s) % TOP) + TOP) % TOP, fall = 1 - stopped; // a falling drop is streaked, a frozen one is round
        m.position.set(d.x + Math.sin(lt * 0.7 + d.ph) * 0.004 * stopped, y + Math.sin(lt * 0.9 + d.ph) * 0.004 * stopped, d.z);
        m.scale.set(d.r, d.r * (1 + 3.5 * fall), d.r); m.updateMatrix(); drops.setMatrixAt(i, m.matrix);
      });
      drops.instanceMatrix.needsUpdate = true;
      hero?.set({ expression: lt < FREEZE ? "neutral" : "surprised", action: "idle", t: lt });
    },
  };
}
