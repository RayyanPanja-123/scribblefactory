// split from world.js
import { STYLE } from "./style.js";
import * as THREE from "three";
import { HULL, STAGE, hullGeometry, paint, setMaterial } from "./materials.js";


export class Builder {
  constructor(group, seed, strength = 1) {
    this.group = group; this.seed = seed; this.n = 0; this.strength = strength;
    this.pieces = new Map(); this.piece_ = null; // piece id -> { meshes, box }: what the engine may hide per shot
    group.userData.pieces = this.pieces;
    // ambient life: fn(t seconds, n frame) run every frame after scrollSet (main.js), so it may add to position.x;
    // everything else it sets absolutely. Pure functions of the frame: frames stay deterministic.
    this.anims = group.userData.anims = [];
  }
  anim(fn) { this.anims.push(fn); }
  /** everything added inside fn is one prop piece (hidden or shown together) */
  piece(fn) { this.piece_ = this.pieces.size; fn(); this.piece_ = null; }
  mat(color, pattern = null, repeat = [1, 1], kind = null) {
    const map = paint(this.seed, this.n++, color, pattern, this.strength, 256, kind === "flat" ? STYLE.blotch.floor : 1);
    map.repeat.set(...repeat);
    return setMaterial(map, kind);
  }
  /** centred primitive at pos; outline = inverted ink hull (hullGeometry); floor = exempt from clearance.
   *  Anything that is not floor or backdrop (walls, windows, posters, buildings) is a prop piece. */
  add(geo, mat, pos, opts = {}) { return this.place(new THREE.Mesh(geo, mat), pos, opts); }
  /** add mesh m (built elsewhere: an item card) like add does */
  place(m, pos, { outline = true, rot = null, floor = false, backdrop = false, travelHide = false, name = "", decal = false } = {}) {
    const geo = m.geometry;
    m.name = name; // tests find named parts (e.g. the stadium rail) through window.loopCheck
    m.position.set(...pos);
    m.userData.kind = floor ? "floor" : backdrop ? "backdrop" : "prop";
    m.userData.travelHide = travelHide; // floor/backdrop mark that makes no sense scrolling past (finish line)
    if (rot) m.rotation.set(...rot);
    if (!floor && !decal) { // decal: a flat mat on the ground (a rug) cannot block anyone, so it may lie under the cast
      m.updateMatrixWorld();
      const b = new THREE.Box3().setFromObject(m);
      const onStageX = b.max.x > -STAGE.x && b.min.x < STAGE.x;
      // wholly below the floor (cutaway tunnels, pipes, rooms): nobody can stand on or behind it, so it may sit anywhere
      if (b.max.y > 0.01 && ((onStageX && b.max.z > STAGE.behind) || b.max.z > STAGE.front)) {
        throw new Error(`set prop at [${pos}] breaks stage clearance (|x| < ${STAGE.x} needs z < ${STAGE.behind}, `
          + `nothing in front of z ${STAGE.front})`);
      }
    }
    this.group.add(m);
    if (outline) {
      const h = new THREE.Mesh(hullGeometry(geo), HULL);
      h.position.copy(m.position); h.rotation.copy(m.rotation);
      this.group.add(h);
      m.userData.hull = h;
    }
    if (!floor && !backdrop) {
      const id = this.piece_ ?? this.pieces.size;
      if (!this.pieces.has(id)) this.pieces.set(id, { meshes: [], box: new THREE.Box3(), solid: false });
      const pc = this.pieces.get(id);
      if (!decal) pc.solid = true; // a piece made only of floor decals (a dock deck, a rug) never blocks the view: main.js hiddenFor leaves it alone
      pc.meshes.push(m, ...(m.userData.hull ? [m.userData.hull] : []));
      m.updateMatrixWorld();
      pc.box.union(new THREE.Box3().setFromObject(m));
    }
    return m;
  }
  box(w, h, d, color, pos, opts = {}) {
    if (opts.floor && color && w * d > (this.ground?.area ?? 0)) this.ground = { area: w * d, color }; // the biggest floor: the apron's colour
    const kind = opts.floor ? "flat" : opts.sky ? "sky" : opts.shiny ? "shiny" : null;
    return this.add(new THREE.BoxGeometry(w, h, d), opts.mat || this.mat(color, opts.pattern, opts.repeat, kind), pos, opts);
  }
  /** endless ground: a huge sheet in the biggest floor's colour just under it (same tile size, so it scrolls in travel shots
   *  like the floor), so a high or far camera never sees the floor's edge; fog fades it into the horizon. Built last: it
   *  must not shift the texture seeds of anything before it. */
  apron() {
    if (this.ground) this.group.userData.ground = this.ground.color; // main.js tints a climb's fog with it
    if (this.ground) this.box(2000, 0.1, 2000, this.ground.color, [0, -0.5, -38], { outline: false, floor: true, repeat: [400, 400] }).userData.apron = true; // -0.5: below every neighbour's floor (addWorld steps them down from -0.03)
  }
  cyl(r0, r1, h, color, pos, opts = {}) { return this.add(new THREE.CylinderGeometry(r0, r1, h, 20), opts.mat || this.mat(color, opts.pattern), pos, opts); }
  ball(r, color, pos, opts = {}) { return this.add(new THREE.SphereGeometry(r, 20, 14), opts.mat || this.mat(color, opts.pattern), pos, opts); }
  /** squashed sphere (hills, bushes): sy scales the height */
  mound(r, sy, color, pos, opts = {}) {
    return this.add(new THREE.SphereGeometry(r, 28, 12).scale(1, sy, 1), opts.mat || this.mat(color, opts.pattern, opts.repeat), pos, opts);
  }
}
