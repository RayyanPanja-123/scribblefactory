// Pure maths for the Stage Builder's live stage (components/StageCanvas.vue). World units as the engine's:
// x sideways, y up, z toward the camera; actors stand on y = 0 with z 0 the front lane, lower further back.
export type Vec3 = [number, number, number]
export interface View { pos: Vec3; target: Vec3; fov: number }
export type Facing = 'left' | 'right' | 'camera' | 'away' // away: seen from behind, facing into the set
export interface StageActor { id: string; x: number; z: number; facing?: Facing; color?: string; item?: boolean; object?: string; ghost?: boolean; look?: string; state?: string; props?: { kind: string; hand: string }[] } // props: what they hold in this shot; item: a World Item marker, not a person

// mirror pipeline prep.AT_X / AT_Z and shots.MIN_GAP (the story check rejects anything outside)
export const AT_X: [number, number] = [-2, 2]
export const AT_Z: [number, number] = [-0.9, 3] // up to 3 in front of the front lane (a camera at z 2.2 or 4 sits among them)
export const MIN_GAP = 0.8
export const ITEM_Z = -0.6 // a stage-layer World Item stands here (shots.py ITEM_PLACE.stage)
export const ITEM_X: [number, number] = [-3, 3] // and this wide (ITEM_PLACE.stage.far)

// mirror engine/page/main.js ANGLES (the shot camera of a plain `@cam <angle>`, before the planner's follow and move)
export const ANGLES: Record<string, View> = {
  wide: { pos: [0, 1.5, 6.5], target: [0, 1.35, 0], fov: 50 },
  medium: { pos: [0, 1.15, 4.0], target: [0, 1.1, 0], fov: 45 },
  close: { pos: [0, 1.15, 2.2], target: [0, 1.2, 0], fov: 40 },
  low: { pos: [0, 0.3, 3.4], target: [0, 1.3, 0], fov: 48 },
  high: { pos: [0, 4.0, 4.4], target: [0, 0.6, 0], fov: 46 },
  over_shoulder: { pos: [-0.9, 1.45, 2.8], target: [0.5, 1.25, 0], fov: 42 },
}

const r3 = (n: number) => Math.round(n * 1000) / 1000
export const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v))

/** a dropped floor point snapped onto the stage (3 decimals, what @at writes) */
export const clampToStage = (x: number, z: number) => ({ x: r3(clamp(x, AT_X)), z: r3(clamp(z, AT_Z)) })

/** where the planner stands cast nobody pinned (shots.py spread + depth_lanes, a preview: a very big cast splits into rows there) */
export function defaultSpots(ids: string[]): StageActor[] {
  const n = ids.length, gap = n > 1 ? Math.max(2 / (n - 1), MIN_GAP) : 0, lanes = [0, AT_Z[0] / 2, AT_Z[0], AT_Z[0] / 2]
  return ids.map((id, i) => ({ id, x: r3(clamp((i - (n - 1) / 2) * gap, AT_X)), z: n >= 3 ? lanes[i % 4] : 0, facing: 'camera' as Facing }))
}

/** ids whose spots are closer than MIN_GAP in x on the same lane band: what the validator would reject */
export function crowded(actors: StageActor[]): string[] {
  const bad = new Set<string>()
  for (const a of actors) for (const b of actors)
    if (a.id < b.id && Math.abs(a.x - b.x) < MIN_GAP && Math.abs(a.z - b.z) < 0.3) { bad.add(a.id); bad.add(b.id) }
  return [...bad]
}

/** the scout (free-look) camera: orbit `target` at `dist`, yaw/pitch in degrees (yaw 0 = looking down -z from +z) */
export function orbit(target: Vec3, yaw: number, pitch: number, dist: number, fov = 50): View {
  const y = (yaw * Math.PI) / 180, p = (Math.max(-5, Math.min(85, pitch)) * Math.PI) / 180
  return {
    pos: [target[0] + dist * Math.sin(y) * Math.cos(p), target[1] + dist * Math.sin(p), target[2] + dist * Math.cos(y) * Math.cos(p)],
    target, fov,
  }
}

/** the scout camera that matches `v`: the inverse of orbit() (for "Aim from here" in reverse, and the first scout view) */
export function orbitOf(v: View) {
  const d: Vec3 = [v.pos[0] - v.target[0], v.pos[1] - v.target[1], v.pos[2] - v.target[2]]
  const dist = Math.hypot(...d) || 1
  return { yaw: (Math.atan2(d[0], d[2]) * 180) / Math.PI, pitch: (Math.asin(d[1] / dist) * 180) / Math.PI, dist }
}

/** the story.md line a shot camera writes: a preset name, or a free camera (`@cam at x y z look x y z fov N`) */
export function camLine(v: View | string): string {
  if (typeof v === 'string') return `@cam ${v}`
  const t = (a: Vec3) => a.map((n) => r3(n)).join(' ')
  return `@cam at ${t(v.pos)} look ${t(v.target)} fov ${r3(v.fov)}`
}

/** the story.md line that pins an actor (`@at id: x z [facing]`) */
export const atLine = (a: StageActor) => `@at ${a.id}: ${r3(a.x)} ${r3(a.z)}${a.facing ? ' ' + a.facing : ''}`
