// Stage Builder: one story beat (a spoken line and the @ rows above it) <-> what the stage shows. The Painting
// (lib/storyPaint.ts) stays the one source of truth; stateAt() reads the stage out of it, applyState() writes the
// stage's edits back as rows. Rows the stage does not manage (@do, @face, @fx, a team @crowd ...) are never touched.
import { KINDS, type Beat, type Row } from './storyPaint'
import { ANGLES, type Facing, type StageActor, type Vec3, type View } from './stage3d'
import { CROWD_MOODS } from './stageDrawer'

export interface Cam { preset: string | null; view: View; rest: string[] } // rest: move, fast, shake, dutch... kept as written
export interface Crowd { mood: string; n: number }
export interface Move { id: string; x: number; z: number } // @to <cast>: <x> <z>
export const CAM_MOVES = ['push_in', 'pull_out', 'truck_left', 'truck_right', 'crane_up', 'crane_down', 'orbit_left', 'orbit_right', 'hold'] // pipeline CamMove + hold
export interface PlacedItem { tag: string; object: string; x: number; state?: string } // @item <tag>: <object> stage at <x> [state]
export type Hand = 'left' | 'right' | 'both'
export interface Hold { id: string; prop: string; hand: Hand } // @hold <cast>: <prop> [hand]: in effect from its line on, for the rest of the part
export interface Interact { id: string; action: string; tag: string } // @do <cast>: <action> [<item tag> | <target cast>] (tag may be empty for a plain action)
/** the actions a cast member can do to a World Item, and the capability the item needs for each (pipeline schemas ITEM_ACTIONS) */
export const ITEM_ACTIONS: Record<string, string> = { pickup: 'carry', drop: 'carry', open: 'open', close: 'close', push: 'push', sit: 'sit', enter: 'enter', exit: 'enter' }
/** the built-in actions that take no prop and no target: the stage can set them (the library's custom actions come in as `acts`) */
export const PLAIN_ACTIONS = ['idle', 'talk', 'point', 'react', 'wave', 'cheer', 'angry', 'gasp', 'salute', 'stagger', 'lie', 'collapse']
const DO = /^([^:,\s]+):\s*([a-z0-9_-]+)(?:\s+([^\s:,]+))?$/ // one clause: <cast>: <action> [item | target]
/** a @do row the stage manages: one clause that is an item action on an item, or a plain / custom action (`acts`) */
const doOf = (r: Row, acts: string[]): Interact | null => {
  const m = r.name === 'do' ? DO.exec(r.arg.trim()) : null
  if (!m) return null
  const [, id, action, tag = ''] = m
  return action in ITEM_ACTIONS ? (tag ? { id, action, tag } : null) : acts.includes(action) || PLAIN_ACTIONS.includes(action) ? { id, action, tag } : null
}
const FACE = /^([^:,\s]+):\s*([a-z_]+)$/ // @face <cast>: <expression>
const faceOf = (r: Row) => (r.name === 'face' ? FACE.exec(r.arg.trim()) : null)
export interface BeatState { setId: string | null; cast: string[]; placed: StageActor[]; crowd: Crowd | null; cam: Cam | null; items: PlacedItem[]; holds: Hold[]; moves: Move[]; looks: Record<string, string>; dos: Interact[]; faces: Record<string, string> } // looks: cast id -> @look in effect (carried over)
export type Base = Pick<BeatState, 'setId' | 'cast' | 'crowd' | 'items' | 'looks' | 'holds'>

const w = (s: string) => s.split(/\s+/).filter(Boolean)
const CROWD = new RegExp(`^(off|(${CROWD_MOODS.join('|')})( \\d+)?)$`) // a plain default-group crowd row: the stage's
const isCrowd = (r: Row) => r.name === 'crowd' && CROWD.test(r.arg.trim())
const ITEM = /^([a-z0-9]+(?:-[a-z0-9]+)*):\s*([a-z0-9_-]+)(?:\s+stage)?\s+at\s+(-?[\d.]+)(?:\s+([a-z0-9_-]+))?$/ // an item row the stage wrote (or could have)
const TO = /^([^:,\s]+)\s*:\s*(-?[\d.]+)\s+(-?[\d.]+)$/
const HOLD = /^([^:,\s]+):\s*([^\s:,]+)(?:\s+(left|right|both))?$/ // @hold <cast>: <prop> [hand]
/** the holds after one @hold row (pipeline shots.py: both replaces everything held, a hand replaces both, none lets go) */
function holdRow(list: Hold[], arg: string): Hold[] {
  const m = HOLD.exec(arg.trim())
  if (!m) return list
  const [, id, prop, hand] = m, mine = list.filter((h) => h.id === id), rest = list.filter((h) => h.id !== id)
  if (prop === 'none') return [...rest, ...(hand ? mine.filter((h) => h.hand !== hand && h.hand !== 'both') : [])]
  if (hand === 'both') return [...rest, { id, prop, hand }]
  const h = (hand ?? 'right') as Hand
  return [...rest, ...mine.filter((x) => x.hand !== 'both' && x.hand !== h), { id, prop, hand: h }]
}
const holdArg = (h: Hold) => `${h.id}: ${h.prop}${h.hand === 'right' ? '' : ' ' + h.hand}`
const itemOf = (r: Row): PlacedItem | null => { const m = r.name === 'item' ? ITEM.exec(r.arg.trim()) : null; return m ? { tag: m[1], object: m[2], x: +m[3], ...(m[4] ? { state: m[4] } : {}) } : null }
const LOOK = /^([^:]+):\s*(\S+)$/ // @look <cast>[, <cast>]: <look>
const lookOf = (r: Row) => { const m = r.name === 'look' ? LOOK.exec(r.arg.trim()) : null; return m ? { ids: m[1].split(',').map((x) => x.trim()).filter(Boolean), look: m[2] } : null }
const removeOf = (r: Row) => (r.name === 'item' ? /^([a-z0-9-]+):\s*remove$/.exec(r.arg.trim())?.[1] : undefined)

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
  if (a) return { preset: a, view: structuredClone(ANGLES[a]), rest: t.filter((x) => x !== a) }
  // no angle: only a move / fast / shake / dutch (the planner picks the angle): preset '' keeps them
  return t.length && t.every((x) => CAM_MOVES.includes(x) || ['fast', 'shake', 'dutch'].includes(x) || !Number.isNaN(Number(x)))
    ? { preset: '', view: structuredClone(ANGLES.wide), rest: t } : null
}
export const camArg = (c: Cam) => {
  const r3 = (n: number) => Math.round(n * 1000) / 1000, f = (a: Vec3) => a.map(r3).join(' ')
  const head = c.preset === '' ? '' : c.preset ?? `at ${f(c.view.pos)} look ${f(c.view.target)} fov ${r3(c.view.fov)}`
  return [head, ...c.rest].filter(Boolean).join(' ')
}

function pins(arg: string): StageActor[] {
  const m = /^([^:,\s]+)\s*:\s*(-?[\d.]+)\s+(-?[\d.]+)(?:\s+(left|right|camera|away))?$/.exec(arg.trim())
  return m ? [{ id: m[1], x: +m[2], z: +m[3], facing: (m[4] as Facing) ?? 'camera' }] : []
}

/** what the stage shows for beat i: the set, who is on stage and the crowd carry over from earlier beats; the pins
 *  (@at) and the camera are this beat's own. base: the carried-over part, before this beat's rows */
export function stateAt(beats: Beat[], i: number, acts: string[] = []): BeatState & { base: Base } {
  let setId: string | null = null, cast: string[] = [], crowd: Crowd | null = null
  let items: PlacedItem[] = []
  let looks: Record<string, string> = {}
  let holds: Hold[] = [] // carried: a hold stays until let go
  let base: Base = { setId, cast, crowd, items, looks, holds }
  const placed: StageActor[] = [], moves: Move[] = [], dos: Interact[] = [], faces: Record<string, string> = {}
  let cam: Cam | null = null
  for (let k = 0; k <= i && k < beats.length; k++) {
    if (k === i) base = { setId, cast, crowd, items: [...items], looks: { ...looks }, holds: [...holds] }
    for (const r of beats[k].rows) {
      if (r.name === 'set' && w(r.arg)[0]) { if (w(r.arg)[0] !== setId) { crowd = null; items = [] } setId = w(r.arg)[0] }
      else if (r.name === 'cast') cast = r.arg.split(',').map((x) => x.trim()).filter(Boolean)
      else if (isCrowd(r)) { const [m, n] = w(r.arg); crowd = m === 'off' ? null : { mood: m, n: n ? +n : 8 } }
      else if (lookOf(r)) { const l = lookOf(r)!; for (const id of l.ids) { if (l.look === 'default') delete looks[id]; else looks[id] = l.look } }
      else if (itemOf(r)) { const it = itemOf(r)!; items = [...items.filter((x) => x.tag !== it.tag), it] }
      else if (removeOf(r)) items = items.filter((x) => x.tag !== removeOf(r))
      else if (r.name === 'hold' && HOLD.test(r.arg.trim())) holds = holdRow(holds, r.arg)
      else if (k === i && doOf(r, acts)) dos.push(doOf(r, acts)!)
      else if (k === i && faceOf(r)) { const m = faceOf(r)!; faces[m[1]] = m[2] }
      else if (k === i && r.name === 'to') { const m = TO.exec(r.arg.trim()); if (m) moves.push({ id: m[1], x: +m[2], z: +m[3] }) }
      else if (k === i && r.name === 'at') placed.push(...pins(r.arg))
      else if (k === i && r.name === 'cam') cam = parseCam(r.arg) ?? cam
    }
  }
  return { setId, cast, placed: placed.filter((a) => cast.includes(a.id)), crowd, cam, items, holds, looks, moves: moves.filter((m) => cast.includes(m.id)), dos: dos.filter((d) => cast.includes(d.id)), faces, base }
}

export const put = (rows: Row[], name: string, arg: string) => {
  const at = rows.findIndex((r) => (KINDS[r.name]?.rank ?? 4) > KINDS[name].rank)
  rows.splice(at < 0 ? rows.length : at, 0, { name, arg })
}

/** write the stage's state into beat b as rows: only what differs from `base` (set, cast, crowd), plus its pins and camera */
export function applyState(b: Beat, base: Base, s: BeatState, acts: string[] = []): void {
  const managedCam = (r: Row) => r.name === 'cam' && !!parseCam(r.arg)
  const tags = new Set([...base.items, ...s.items].map((x) => x.tag))
  b.rows = b.rows.filter((r) => !['set', 'cast', 'at'].includes(r.name) && !isCrowd(r) && !itemOf(r) && !(lookOf(r) && lookOf(r)!.ids.length === 1) && !(removeOf(r) && tags.has(removeOf(r)!)) &&
    !(r.name === 'hold' && HOLD.test(r.arg.trim())) && !(r.name === 'to' && TO.test(r.arg.trim())) && !doOf(r, acts) && !faceOf(r) && !(s.cam ? r.name === 'cam' : managedCam(r)))
  const setChanged = s.setId !== base.setId
  if (s.setId && setChanged) put(b.rows, 'set', s.setId)
  if (s.cast.join() !== base.cast.join()) put(b.rows, 'cast', s.cast.join(', '))
  const was = setChanged ? null : base.crowd
  if ((s.crowd?.mood ?? '') !== (was?.mood ?? '') || (s.crowd?.n ?? 0) !== (was?.n ?? 0)) {
    if (was) put(b.rows, 'crowd', 'off')
    if (s.crowd) put(b.rows, 'crowd', `${s.crowd.mood} ${s.crowd.n}`)
  }
  const had = setChanged ? [] : base.items
  for (const id of new Set([...Object.keys(base.looks), ...Object.keys(s.looks)])) { // a look that differs from what earlier shots left
    if ((s.looks[id] ?? 'default') !== (base.looks[id] ?? 'default')) put(b.rows, 'look', `${id}: ${s.looks[id] ?? 'default'}`)
  }
  for (const it of had) if (!s.items.some((x) => x.tag === it.tag)) put(b.rows, 'item', `${it.tag}: remove`)
  for (const it of s.items) if (!had.some((x) => x.tag === it.tag && x.object === it.object && x.x === it.x && x.state === it.state)) put(b.rows, 'item', `${it.tag}: ${it.object} stage at ${it.x}${it.state ? ' ' + it.state : ''}`)
  for (const d of s.dos) put(b.rows, 'do', `${d.id}: ${d.action}${d.tag ? ' ' + d.tag : ''}`)
  for (const [id, f] of Object.entries(s.faces)) if (f) put(b.rows, 'face', `${id}: ${f}`)
  // holds: only what differs from what earlier shots left (a hand let go is `none <hand>`; all hands `none`)
  const same = (a: Hold, c: Hold) => a.id === c.id && a.hand === c.hand && a.prop === c.prop
  for (const h of base.holds) {
    if (s.holds.some((x) => x.id === h.id && (x.hand === h.hand || x.hand === 'both' || h.hand === 'both'))) continue
    put(b.rows, 'hold', h.hand === 'both' ? `${h.id}: none` : `${h.id}: none ${h.hand}`)
  }
  for (const h of s.holds) if (!base.holds.some((x) => same(x, h))) put(b.rows, 'hold', holdArg(h))
  for (const a of s.placed) put(b.rows, 'at', `${a.id}: ${a.x} ${a.z}${a.facing ? ' ' + a.facing : ''}`)
  for (const m of s.moves) put(b.rows, 'to', `${m.id}: ${m.x} ${m.z}`)
  if (s.cam) put(b.rows, 'cam', camArg(s.cam))
}

/** the story as last saved (snap), with shot i's current beat put in: every other shot keeps what was saved. A shot not
 *  saved yet goes after the nearest earlier shot that is. ids: each current shot's id (a snap entry has the same id) */
export function mergeShot<T>(snap: { id: number; beat: T }[], ids: number[], beats: T[], i: number): { id: number; beat: T }[] {
  const out = snap.map((s) => ({ ...s })), id = ids[i], at = out.findIndex((s) => s.id === id)
  if (at >= 0) { out[at] = { id, beat: beats[i] }; return out }
  let pos = 0
  for (let k = i - 1; k >= 0; k--) { const j = out.findIndex((s) => s.id === ids[k]); if (j >= 0) { pos = j + 1; break } }
  out.splice(pos, 0, { id, beat: beats[i] })
  return out
}
