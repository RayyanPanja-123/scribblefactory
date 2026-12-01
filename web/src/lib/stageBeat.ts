// Stage Builder: one story beat (a spoken line and the @ rows above it) <-> what the stage shows. The Painting
// (lib/storyPaint.ts) stays the one source of truth; stateAt() reads the stage out of it, applyState() writes the
// stage's edits back as rows. Rows the stage does not manage (@do, @face, @fx, a team @crowd ...) are never touched.
import { KINDS, type Beat, type Row } from './storyPaint'
import { ANGLES, type Facing, type StageActor, type Vec3, type View } from './stage3d'
import { CROWD_MOODS } from './stageDrawer'

export interface Cam { preset: string | null; view: View; rest: string[] } // rest: move, fast, shake, dutch... kept as written
export interface Crowd { mood: string; n: number }
export interface BeatState { setId: string | null; cast: string[]; placed: StageActor[]; crowd: Crowd | null; cam: Cam | null }
export type Base = Pick<BeatState, 'setId' | 'cast' | 'crowd'>

const w = (s: string) => s.split(/\s+/).filter(Boolean)
const CROWD = new RegExp(`^(off|(${CROWD_MOODS.join('|')})( \\d+)?)$`) // a plain default-group crowd row: the stage's
const isCrowd = (r: Row) => r.name === 'crowd' && CROWD.test(r.arg.trim())

export function parseCam(arg: string): Cam | null {
  const t = w(arg), i = t.indexOf('at'), j = t.indexOf('look')
  if (i >= 0 && j >= 0) {
    const n = (k: number) => t.slice(k + 1, k + 4).map(Number), f = t.indexOf('fov')
    const [pos, target] = [n(i), n(j)]
    if ([...pos, ...target].some(Number.isNaN) || pos.length < 3 || target.length < 3) return null
    const used = new Set([i, i + 1, i + 2, i + 3, j, j + 1, j + 2, j + 3, ...(f >= 0 ? [f, f + 1] : [])])
    return { preset: null, view: { pos: pos as Vec3, target: target as Vec3, fov: f >= 0 ? Number(t[f + 1]) : 50 }, rest: t.filter((_, k) => !used.has(k)) }
  }
  const a = t.find((x) => x in ANGLES)
  return a ? { preset: a, view: structuredClone(ANGLES[a]), rest: t.filter((x) => x !== a) } : null
}
export const camArg = (c: Cam) => {
  const r3 = (n: number) => Math.round(n * 1000) / 1000, f = (a: Vec3) => a.map(r3).join(' ')
  const head = c.preset ?? `at ${f(c.view.pos)} look ${f(c.view.target)} fov ${r3(c.view.fov)}`
  return [head, ...c.rest].join(' ')
}

function pins(arg: string): StageActor[] {
  const m = /^([^:,\s]+)\s*:\s*(-?[\d.]+)\s+(-?[\d.]+)(?:\s+(left|right|camera))?$/.exec(arg.trim())
  return m ? [{ id: m[1], x: +m[2], z: +m[3], facing: (m[4] as Facing) ?? 'camera' }] : []
}

/** what the stage shows for beat i: the set, who is on stage and the crowd carry over from earlier beats; the pins
 *  (@at) and the camera are this beat's own. base: the carried-over part, before this beat's rows */
export function stateAt(beats: Beat[], i: number): BeatState & { base: Base } {
  let setId: string | null = null, cast: string[] = [], crowd: Crowd | null = null
  let base: Base = { setId, cast, crowd }
  const placed: StageActor[] = []
  let cam: Cam | null = null
  for (let k = 0; k <= i && k < beats.length; k++) {
    if (k === i) base = { setId, cast, crowd }
    for (const r of beats[k].rows) {
      if (r.name === 'set' && w(r.arg)[0]) { if (w(r.arg)[0] !== setId) crowd = null; setId = w(r.arg)[0] }
      else if (r.name === 'cast') cast = r.arg.split(',').map((x) => x.trim()).filter(Boolean)
      else if (isCrowd(r)) { const [m, n] = w(r.arg); crowd = m === 'off' ? null : { mood: m, n: n ? +n : 8 } }
      else if (k === i && r.name === 'at') placed.push(...pins(r.arg))
      else if (k === i && r.name === 'cam') cam = parseCam(r.arg) ?? cam
    }
  }
  return { setId, cast, placed: placed.filter((a) => cast.includes(a.id)), crowd, cam, base }
}

const put = (rows: Row[], name: string, arg: string) => {
  const at = rows.findIndex((r) => (KINDS[r.name]?.rank ?? 4) > KINDS[name].rank)
  rows.splice(at < 0 ? rows.length : at, 0, { name, arg })
}

/** write the stage's state into beat b as rows: only what differs from `base` (set, cast, crowd), plus its pins and camera */
export function applyState(b: Beat, base: Base, s: BeatState): void {
  const managedCam = (r: Row) => r.name === 'cam' && !!parseCam(r.arg)
  b.rows = b.rows.filter((r) => !['set', 'cast', 'at'].includes(r.name) && !isCrowd(r) && !(s.cam ? r.name === 'cam' : managedCam(r)))
  const setChanged = s.setId !== base.setId
  if (s.setId && setChanged) put(b.rows, 'set', s.setId)
  if (s.cast.join() !== base.cast.join()) put(b.rows, 'cast', s.cast.join(', '))
  const was = setChanged ? null : base.crowd
  if ((s.crowd?.mood ?? '') !== (was?.mood ?? '') || (s.crowd?.n ?? 0) !== (was?.n ?? 0)) {
    if (was) put(b.rows, 'crowd', 'off')
    if (s.crowd) put(b.rows, 'crowd', `${s.crowd.mood} ${s.crowd.n}`)
  }
  for (const a of s.placed) put(b.rows, 'at', `${a.id}: ${a.x} ${a.z}${a.facing ? ' ' + a.facing : ''}`)
  if (s.cam) put(b.rows, 'cam', camArg(s.cam))
}
