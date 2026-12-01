<script setup lang="ts">
// Stage Builder: a part as a strip of shots. Each shot is one narration line with its stage: drag a set from the
// drawer, drop cast on the floor, move them, aim the camera. Edits write straight back into the part's story.md
// rows (lib/stageBeat.ts), so Check, the voice and the planner all read the same text.
import { Film, Settings, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { api, sfxAudio, ttsClip } from '../api/client'
import StageCanvas from '../components/StageCanvas.vue'
import LibraryDrawer from '../components/stage/LibraryDrawer.vue'
import { useApi } from '../composables/useApi'
import { act, toast } from '../composables/feedback'
import { allCreatures } from '../lib/creatures'
import { ANGLES, ITEM_X, ITEM_Z, clamp, clampToStage, crowded, defaultSpots, type Facing, type StageActor } from '../lib/stage3d'
import { EXPRESSIONS } from '../lib/expressions'
import { SCENE_MOODS, TRACKS, WEATHER, FX } from '../lib/storyPaint'
import { CAM_MOVES, ITEM_ACTIONS, PLAIN_ACTIONS, applyState, mergeShot, put as putRow, stateAt, type BeatState, type Hand } from '../lib/stageBeat'
import { DRAG_TYPE, drawerItems, type DrawerItem } from '../lib/stageDrawer'
import { parseStory, writeStory, type Beat, type Painting } from '../lib/storyPaint'

const props = defineProps<{ slug: string; part: string }>()
const { data: sets } = useApi(() => api.sets())
const { data: objectData } = useApi(() => api.objects())
const { data: series } = useApi(() => api.seriesDetail(props.slug))
const { data: creatures } = useApi(() => api.creatures())
const { data: propCat } = useApi(() => api.props())
const { data: detail } = useApi(() => api.part(props.slug, props.part))
const { data: sfxCat } = useApi(() => api.sfx())
const { data: wardrobe } = useApi(() => api.wardrobe())
const { data: actionData } = useApi(() => api.actions())
const acts = computed(() => actionData.value?.custom.map((a) => a.id) ?? []) // the custom actions the stage can set with @do
const library = computed(() => ({ props: propCat.value?.custom, creatures: creatures.value?.custom, wardrobe: wardrobe.value?.custom, actions: actionData.value?.custom }))
const items = computed(() => drawerItems({ sets: sets.value, cast: series.value?.series.cast, creatures: allCreatures(creatures.value), props: propCat.value?.custom, objects: objectData.value?.objects, sounds: sfxCat.value?.sfx }))

const paint = ref<Painting>({ title: '', beats: [] })
const idx = ref(0)
const st = ref<BeatState>({ setId: null, cast: [], placed: [], crowd: null, cam: null, items: [], holds: [], moves: [], looks: {}, dos: [], faces: {} })
let base = { setId: null, cast: [], crowd: null, items: [], looks: {}, holds: [] } as ReturnType<typeof stateAt>['base']
// unsaved work is tracked per shot: each shot has an id, and a snapshot of the story as last saved
let nextId = 1
const ids = ref<number[]>([])
const snap = ref<{ id: number; beat: Beat }[]>([])
const deleted = ref(false) // a shot was removed since the last full save
const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x))
const shotDirty = (i: number) => { const s = snap.value.find((x) => x.id === ids.value[i]); return !s || JSON.stringify(s.beat) !== JSON.stringify(paint.value.beats[i]) }
const dirty = computed(() => deleted.value || paint.value.beats.some((_, i) => shotDirty(i)))
const dirtyCount = computed(() => paint.value.beats.filter((_, i) => shotDirty(i)).length)
const scout = ref(false)
const settingsOpen = ref(false)
const landscape = ref(false)
const selected = ref<string | null>(null)
const canvas = ref<InstanceType<typeof StageCanvas>>()
const checked = ref<Awaited<ReturnType<typeof api.checkStory>> | null>(null)

watch(() => detail.value?.story_md, (md) => {
  if (md == null || dirty.value) return
  paint.value = parseStory(md)
  ids.value = paint.value.beats.map(() => nextId++)
  snap.value = paint.value.beats.map((b, i) => ({ id: ids.value[i], beat: json(b) }))
  deleted.value = false
  idx.value = Math.max(0, Math.min(idx.value, paint.value.beats.length - 1))
  load()
}, { immediate: true })

function load() {
  const { base: b, ...s } = stateAt(paint.value.beats, idx.value, acts.value)
  base = b
  st.value = structuredClone(s)
  selected.value = null
}
function go(i: number) { stopPlay(); idx.value = i; load() }
/** write the stage's state into the current beat's rows */
function commit() { applyState(paint.value.beats[idx.value], base, st.value, acts.value); checked.value = null }
watch(acts, () => { if (paint.value.beats.length) load() }) // the custom actions arrived: re-read this shot's @do rows

const beat = computed(() => paint.value.beats[idx.value])
const view = computed(() => st.value.cam?.view ?? ANGLES.wide)
const castOf = (id: string) => series.value?.series.cast.find((c) => c.id === id) as { props?: { kind: string; hand: string }[]; looks?: Record<string, { props?: { kind: string; hand: string }[] | null }> } | undefined
/** what a person holds in this shot: their look's props with the @hold rows in effect put over them (pipeline shots.py: both replaces all, a hand replaces both and itself) */
function effProps(id: string) {
  const c = castOf(id), look = st.value.looks[id], base = (look && c?.looks?.[look]?.props) || c?.props || []
  const mine = st.value.holds.filter((h) => h.id === id)
  if (!mine.length) return base
  const hands = new Set(mine.map((h) => h.hand))
  return [...base.filter((p) => !hands.has('both') && p.hand !== 'both' && !hands.has(p.hand as Hand)), ...mine.map((h) => ({ kind: h.prop, hand: h.hand }))]
}
const shown = computed<StageActor[]>(() => [
  ...auto.value.map((a) => ({ ...a, look: st.value.looks[a.id], props: effProps(a.id) })),
  ...st.value.placed.map((a) => ({ ...a, look: st.value.looks[a.id], props: effProps(a.id), color: a.id === selected.value ? '#2f6fb4' : undefined })),
  ...st.value.moves.map((m) => ({ id: `${m.id}>`, x: m.x, z: m.z, ghost: true })),
  ...st.value.items.map((i) => ({ id: i.tag, x: i.x, z: ITEM_Z, item: true, object: i.object, state: i.state, color: i.tag === selected.value ? '#2f6fb4' : undefined })),
])
// who is on stage: the @cast in effect, else the planner's default (the series' first two)
const effCast = computed(() => (st.value.cast.length ? st.value.cast : (series.value?.series.cast ?? []).slice(0, 2).map((c) => c.id)))
const unpinned = computed(() => effCast.value.filter((c) => !st.value.placed.some((a) => a.id === c)))
// unpinned cast stand where the planner would put them (grab one to pin it there)
const auto = computed(() => defaultSpots(effCast.value).filter((a) => unpinned.value.includes(a.id)))
const warn = computed(() => crowded(st.value.placed))

const camRest = computed(() => {
  const r = st.value.cam?.rest ?? [], d = r.indexOf('dutch')
  return { move: r.find((t) => CAM_MOVES.includes(t)) ?? '', fast: r.includes('fast'), shake: r.includes('shake'), dutch: d >= 0 ? Number(r[d + 1]) || 0 : 0 }
})
/** the camera's move / fast / shake / dutch tokens, kept beside whatever angle (or free camera) is set */
function setCamRest(p: Partial<{ move: string; fast: boolean; shake: boolean; dutch: number }>) {
  const m = { ...camRest.value, ...p }
  const rest = [m.move, m.fast && 'fast', m.shake && 'shake', m.dutch && `dutch ${m.dutch}`].filter(Boolean).flatMap((x) => String(x).split(' '))
  const cam = st.value.cam ?? { preset: '', view: structuredClone(ANGLES.wide), rest: [] }
  st.value.cam = rest.length || cam.preset !== '' ? { ...cam, rest } : null
  commit()
}
function usePreset(a: string | null) {
  st.value.cam = a ? { preset: a, view: structuredClone(ANGLES[a]), rest: st.value.cam?.rest ?? [] } : null
  scout.value = false
  commit()
}
function aimFromHere() {
  const v = canvas.value?.current()
  if (v) { st.value.cam = { preset: null, view: structuredClone(v), rest: st.value.cam?.rest ?? [] }; scout.value = false; commit() }
}
function setFov(e: Event) {
  const c = st.value.cam ?? { preset: null, view: structuredClone(ANGLES.wide), rest: [] }
  st.value.cam = { preset: null, view: { ...c.view, fov: +(e.target as HTMLInputElement).value }, rest: c.rest }
  commit()
}

function put(id: string, x: number, z: number) {
  if (!st.value.cast.length) st.value.cast = [...effCast.value] // pinning from the default cast keeps all of them
  if (!st.value.cast.includes(id)) st.value.cast = [...st.value.cast, id]
  const at = clampToStage(x, z), i = st.value.placed.findIndex((a) => a.id === id)
  if (i < 0) st.value.placed.push({ id, ...at, facing: 'camera' })
  else st.value.placed[i] = { ...st.value.placed[i], ...at }
  selected.value = id
}
/** a World Item card on the stage floor at x (its tag: the item's id, numbered when it is already there) */
function putItem(object: string, x: number) {
  const slug = object.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'
  let tag = slug
  for (let n = 2; st.value.items.some((i) => i.tag === tag) || st.value.cast.includes(tag); n++) tag = `${slug}-${n}`
  st.value.items.push({ tag, object, x: Math.round(clamp(x, ITEM_X) * 1000) / 1000 })
  selected.value = tag
}
/** @hold: both replaces everything held, a hand replaces both and itself */
function setHold(id: string, prop: string, hand: Hand) {
  st.value.holds = [...st.value.holds.filter((h) => h.id !== id || (hand !== 'both' && h.hand !== 'both' && h.hand !== hand)), { id, prop, hand }]
  commit()
}
/** a prop goes into the hand of the person nearest the drop (or the selected one): @hold <cast>: <prop> */
function holdProp(prop: string, pt: { x: number; z: number } | null) {
  const near = pt ? [...st.value.placed].sort((a, b) => Math.hypot(a.x - pt.x, a.z - pt.z) - Math.hypot(b.x - pt.x, b.z - pt.z))[0] : undefined
  const who = (near && pt && Math.hypot(near.x - pt.x, near.z - pt.z) < 0.7 ? near.id : null) ?? st.value.placed.find((a) => a.id === selected.value)?.id
  if (!who) { toast('Drop a prop on a person (or select one first): props are held, not set on the floor.'); return false }
  const two = !!(propCat.value?.custom.find((x) => x.id === prop) as { two_hands?: unknown } | undefined)?.two_hands
  setHold(who, prop, two ? 'both' : 'right')
  return true
}
/** a creature is a cast member's body: place the series cast member that has it */
function placeCreature(body: string, pt: { x: number; z: number } | null) {
  const mine = (series.value?.series.cast ?? []).filter((c) => c.body === body)
  const c = mine.find((m) => !st.value.placed.some((a) => a.id === m.id)) ?? mine[0]
  if (!c) { toast(`No cast member in this series has the ${body} body. Add one on the Cast page, then place it here.`); return false }
  put(c.id, pt?.x ?? 0, pt?.z ?? 0)
  return true
}
/** a sound effect on this shot's line: @sfx <id> (never two on one line; the story check wants them spread out) */
function addSound(id: string) {
  const rows = paint.value.beats[idx.value].rows
  if (!rows.some((r) => r.name === 'sfx' && r.arg === id)) putRow(rows, 'sfx', id)
}
const sounds = computed(() => beat.value?.rows.filter((r) => r.name === 'sfx') ?? [])

// ---- getting started: four plain steps that tick themselves off; "Got it" hides them for good ----
const guideHidden = ref(false)
try { guideHidden.value = localStorage.getItem('sb-guide') === 'hidden' } catch { /* private window: the guide just shows */ }
function hideGuide() { guideHidden.value = true; try { localStorage.setItem('sb-guide', 'hidden') } catch { /* not remembered */ } }
const guideSteps = computed(() => [
  { done: !!st.value.setId, text: 'Drag a place from the left onto the stage.' },
  { done: st.value.placed.length > 0, text: 'Drag a character onto it, then drag them to where they should stand.' },
  { done: st.value.dos.length > 0 || st.value.holds.length > 0, text: 'Click a character and choose what they do or hold.' },
  { done: false, text: 'Press ▶ under the stage to watch the shot, then Save.' },
])

// ---- directives the stage only writes as rows (nothing is drawn from them): the scene's weather, mood and music, and
// this line's effect, pause and pace. The first three carry on from earlier shots until changed.
const w = (s: string) => s.split(/\s+/).filter(Boolean)
const own = (name: string) => beat.value?.rows.find((r) => r.name === name)?.arg.trim() ?? ''
/** what earlier shots left for a carried directive ('' none; a new @set resets weather and mood) */
function inherited(name: string): string {
  const resets = name === 'weather' || name === 'mood'
  let v = ''
  for (let k = 0; k <= idx.value; k++) for (const r of paint.value.beats[k].rows) {
    if (k === idx.value && r.name === name) break // this shot's own row is not "before"
    if (resets && r.name === 'set') v = ''
    else if (r.name === name) v = r.arg.trim()
  }
  return v
}
const current = (name: string) => own(name) || inherited(name)
/** write (or, empty, remove) this shot's row of a directive; a carried one equal to what earlier shots left is not written */
function setRow(name: string, arg: string, carried = false) {
  const b = beat.value
  b.rows = b.rows.filter((r) => r.name !== name)
  if (arg && !(carried && arg === inherited(name))) putRow(b.rows, name, arg)
  checked.value = null
}
const weather = computed(() => w(current('weather')))
const setWeather = (kind: string, level: string) => setRow('weather', kind ? [kind, kind !== 'clear' ? level : ''].filter(Boolean).join(' ') : '', true)
const lineFx = computed(() => w(own('fx')))
const setFx = (name: string, target = '') => setRow('fx', name ? [name, name === 'lightning' ? target : ''].filter(Boolean).join(' ') : '')
const setPause = (e: Event) => { const el = e.target as HTMLInputElement, n = Number(el.value); setRow('pause', el.value !== '' && Number.isFinite(n) ? String(Math.max(0, Math.min(3, n))) : '') }
/** a duel: everyone placed turns toward the nearest other person placed */
function faceEachOther() {
  for (const p of st.value.placed) {
    const o = st.value.placed.filter((x) => x.id !== p.id).sort((m, n) => Math.abs(m.x - p.x) - Math.abs(n.x - p.x))[0]
    if (o) p.facing = o.x >= p.x ? 'right' : 'left'
  }
  commit()
}
function pick(it: DrawerItem, pt: { x: number; z: number } | null = null) {
  if (it.kind === 'sfx') addSound(it.id)
  else if (it.kind === 'set') st.value.setId = it.id
  else if (it.kind === 'item') putItem(it.id, pt?.x ?? 0)
  else if (it.kind === 'prop') { if (!holdProp(it.id, pt)) return }
  else if (it.kind === 'creature') { if (!placeCreature(it.id, pt)) return }
  else if (it.kind === 'cast' && !st.value.placed.some((a) => a.id === it.id)) put(it.id, 0, 0)
  else if (it.kind === 'crowd') st.value.crowd = { mood: it.id, n: st.value.crowd?.n ?? 8 }
  else return
  commit()
}
// ---- play the shot: walks, the camera move and item animation over the line's estimated duration ----
const playState = ref<InstanceType<typeof StageCanvas>['$props']['play']>(null)
const WPS = 2.7 // words per second (the story check's estimate)
const shotSeconds = computed(() => (beat.value ? secsOf(beat.value) : 1.5))
let raf = 0
let seq = false // playing every shot from this one on, not just this one
// ---- sound while playing: the line's voice clip (TTS parts) and its @sfx, anchored to the shot ----
const muted = ref(false)
let voice: HTMLAudioElement | null = null
let fx: { a: HTMLAudioElement; timer: number }[] = []
function stopAudio() {
  voice?.pause(); voice = null
  fx.forEach((s) => { clearTimeout(s.timer); s.a.pause() }); fx = []
}
function startAudio(b: Beat, T: number) {
  if (muted.value) return
  voice?.pause()
  const l = lineOf(b)
  voice = l ? new Audio(ttsClip(l.clip)) : null
  voice?.play().catch(() => {})
  for (const r of sfxOf(b)) {
    const e = sfxCat.value?.sfx.find((x) => x.id === r.arg)
    if (!e || e.missing) continue
    const a = new Audio(sfxAudio(e.id))
    a.volume = Math.min(1, Math.max(0, e.default_volume))
    fx.push({ a, timer: window.setTimeout(() => a.play().catch(() => {}), (e.anchor === 'after_line' ? T : 0) * 1000) })
  }
}
function stopPlay() { cancelAnimationFrame(raf); playState.value = null; seq = false; stopAudio() }
function playShot(all = false) {
  if (playState.value) return stopPlay()
  seq = all
  runShot()
}
function runShot() {
  const T = shotSeconds.value, t0 = performance.now()
  const spots = [...st.value.placed, ...auto.value]
  const moves = st.value.moves.flatMap((m) => { const f = spots.find((a) => a.id === m.id); return f ? [{ id: m.id, from: { x: f.x, z: f.z }, to: { x: m.x, z: m.z } }] : [] })
  const actsNow = st.value.dos.flatMap((d) => {
    const def = actionData.value?.custom.find((a) => a.id === d.action)
    if (!def || d.action in ITEM_ACTIONS) return []
    const me = spots.find((a) => a.id === d.id), at = spots.find((a) => a.id === d.tag)
    const facing = def.facing === 'side' ? ((at?.x ?? (me?.x ?? 0) + 1) < (me?.x ?? 0) ? 'left' : 'right') : 'camera'
    return [{ id: d.id, action: d.action, facing, props: effProps(d.id) }]
  })
  const cam = { move: camRest.value.move, fast: camRest.value.fast }
  startAudio(beat.value, T)
  const tick = (now: number) => {
    const t = (now - t0) / 1000
    if (seq && t > T) { // straight on to the next shot (the playhead keeps running), or stop after the last
      if (idx.value >= paint.value.beats.length - 1) return stopPlay()
      idx.value++; load(); return runShot()
    }
    if (t > T + 0.6) return stopPlay() // a moment on the last frame, then everyone is back where they stand
    playState.value = { t: Math.min(t, T), T, moves, acts: actsNow, cam }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
}
onBeforeUnmount(stopPlay)
// ---- timeline: every shot is a clip as long as its line takes to say ----
const zoom = ref(44) // timeline pixels per second
// a TTS part has each line's voice clip: its real length replaces the words-per-second estimate
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
const lineOf = (b: Beat) => detail.value?.tts_lines?.find((l) => norm(l.text) === norm(b.text))
const secsOf = (b: Beat) => { const l = lineOf(b); return l ? Math.max(0.5, l.end - l.start) : Math.max(1.5, b.text.trim().split(/\s+/).filter(Boolean).length / WPS) }
const starts = computed(() => { let t = 0; return paint.value.beats.map((b) => { const s = t; t += secsOf(b); return s }) })
const total = computed(() => paint.value.beats.reduce((n, b) => n + secsOf(b), 0))
const head = computed(() => (starts.value[idx.value] ?? 0) + (playState.value?.t ?? 0)) // playhead
const tc = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`
const ticks = computed(() => Array.from({ length: Math.ceil(total.value / 5) + 2 }, (_, i) => i * 5))
const camLabel = (b: Beat) => b.rows.find((r) => r.name === 'cam')?.arg.trim() ?? ''
const doLabel = (b: Beat) => b.rows.filter((r) => r.name === 'do').map((r) => r.arg).join('; ')
const sfxOf = (b: Beat) => b.rows.filter((r) => r.name === 'sfx')
const walking = ref<string | null>(null) // armed by "Walk to": the next floor click is where they walk to
let moving: string | null = null
let grab: { y: number; dx: number; dz: number } | null = null
function floor(kind: string, pt: { x: number; z: number } | null, ev: PointerEvent | DragEvent | MouseEvent) {
  if (kind === 'menu') return openMenu(ev as MouseEvent)
  if (kind === 'down' && (ev as PointerEvent).button !== 0) return // a right-click: the menu opens from its contextmenu event
  if (kind === 'down' || kind === 'drop') menu.value = null // not on move / up: reaching for the menu must not close it
  if (kind === 'drop') {
    const raw = (ev as DragEvent).dataTransfer?.getData(DRAG_TYPE)
    if (!raw) return
    const it: DrawerItem = JSON.parse(raw)
    if (it.kind === 'cast' && pt) { put(it.id, pt.x, pt.z); commit() } else pick(it, pt)
  } else if (scout.value) return
  else if (kind === 'down' && walking.value) {
    if (!pt) return
    const t = clampToStage(pt.x, pt.z), id = walking.value
    st.value.moves = [...st.value.moves.filter((m) => m.id !== id), { id, ...t }]
    st.value.dos = st.value.dos.filter((d) => d.id !== id) // a walk and an item action cannot share a line
    walking.value = null
    commit()
  } else if (kind === 'down') { // grab the person / item / goal under the pointer (hit-tested on screen)
    const hit = canvas.value?.hitAt(ev as PointerEvent) ?? null, a = hit && shown.value.find((s) => s.id === hit.id)
    moving = hit?.id ?? null
    selected.value = moving
    grab = null
    if (hit && a) {
      const p = canvas.value!.planeAt(ev as PointerEvent, hit.y)
      if (p) grab = { y: hit.y, dx: a.x - p.x, dz: a.z - p.z } // keep the spot you pressed on under the pointer
      if (auto.value.some((s) => s.id === hit.id)) put(a.id, a.x, a.z) // grabbing an unpinned person pins them where they stand
    }
  } else if (kind === 'move' && moving && grab && (ev as PointerEvent).buttons) {
    const p = canvas.value?.planeAt(ev as PointerEvent, grab.y)
    if (!p) return
    const x = p.x + grab.dx, z = p.z + grab.dz
    const it = st.value.items.find((i) => i.tag === moving), goal = st.value.moves.find((m) => `${m.id}>` === moving)
    if (goal) Object.assign(goal, clampToStage(x, z))
    else if (it) it.x = Math.round(clamp(x, ITEM_X) * 1000) / 1000
    else put(moving, x, z)
  } else if (kind === 'up' && moving) { moving = null; commit() }
}
// ---- right-click menu on a person, an item or a walk goal ----
const menu = ref<{ x: number; y: number; id: string } | null>(null)
const isGoal = (id: string) => id.endsWith('>')
const menuItem = computed(() => st.value.items.find((i) => i.tag === menu.value?.id))
const menuCast = computed(() => (menu.value && !isGoal(menu.value.id) && !menuItem.value ? series.value?.series.cast.find((c) => c.id === menu.value!.id) : undefined))
const menuLooks = computed(() => Object.keys((menuCast.value as { looks?: object } | undefined)?.looks ?? {}))
const menuStates = computed(() => objectData.value?.objects.find((o) => o.id === menuItem.value?.object)?.states ?? [])
function openMenu(ev: MouseEvent) {
  const hit = canvas.value?.hitAt(ev as PointerEvent) ?? null
  if (!hit) { menu.value = null; return }
  selected.value = hit.id
  const a = auto.value.find((s) => s.id === hit.id)
  if (a) { put(a.id, a.x, a.z); commit() } // a menu choice (facing, walk) needs them pinned where they stand
  menu.value = { x: Math.min(ev.clientX, window.innerWidth - 240), y: Math.min(ev.clientY, window.innerHeight - 320), id: hit.id }
}
/** off the stage from this shot on: out of the @cast (it stays out until a later @cast brings them back) */
function removeCast(id: string) {
  st.value.cast = effCast.value.filter((c) => c !== id)
  st.value.placed = st.value.placed.filter((a) => a.id !== id)
  st.value.moves = st.value.moves.filter((m) => m.id !== id)
  st.value.holds = st.value.holds.filter((h) => h.id !== id)
  st.value.dos = st.value.dos.filter((d) => d.id !== id)
  selected.value = menu.value = null
  commit()
}
function setLook(id: string, look: string) {
  const l = { ...st.value.looks }
  if (look === 'default') delete l[id]; else l[id] = look
  st.value.looks = l
  commit()
}
function setItemState(state: string) { if (menuItem.value) { menuItem.value.state = state || undefined; commit() } }
/** what a cast member can do to each item on stage: the item actions whose capability the item has */
const doable = computed(() => st.value.items.map((it) => {
  const caps = objectData.value?.objects.find((o) => o.id === it.object)?.capabilities ?? []
  return { tag: it.tag, actions: Object.keys(ITEM_ACTIONS).filter((a) => (caps as string[]).includes(ITEM_ACTIONS[a])) }
}).filter((d) => d.actions.length))
/** @do <cast>: <action> <item>: they walk over first if out of reach. One action per person, and not while they also walk to a spot (@to) */
function setInteract(id: string, action: string | null, tag = '') {
  st.value.dos = st.value.dos.filter((d) => d.id !== id)
  if (action) { st.value.dos.push({ id, action, tag }); st.value.moves = st.value.moves.filter((m) => m.id !== id) }
  menu.value = null
  commit()
}
/** the person selected on the stage: what they hold, do and feel in this shot (a fight scene's controls) */
const selectedCast = computed(() => (selected.value && effCast.value.includes(selected.value) ? selected.value : null))
const holdChoices = computed(() => [...new Set([...(propCat.value?.custom ?? []).map((p) => p.id), ...(series.value?.series.cast ?? []).flatMap((c) => (castOf(c.id)?.props ?? []).map((p) => p.kind))])].sort())
const actionChoices = (id: string) => {
  const held = new Set(effProps(id).map((p) => p.kind))
  return [...PLAIN_ACTIONS.map((a) => ({ id: a, need: '' })), ...(actionData.value?.custom ?? []).map((a) => ({ id: a.id, need: a.requires_prop.length && !a.requires_prop.some((k) => held.has(k)) ? a.requires_prop.join(' or ') : '' }))]
}
const actOf = (id: string) => st.value.dos.find((d) => d.id === id && !(d.action in ITEM_ACTIONS))
/** @do <id>: <action> [target]: one per person; a custom action may be aimed at another person on stage */
function setAct(id: string, action: string, target = '') {
  st.value.dos = st.value.dos.filter((d) => d.id !== id)
  if (action) st.value.dos.push({ id, action, tag: target })
  commit()
}
function setFace(id: string, face: string) {
  const f = { ...st.value.faces }
  if (face) f[id] = face; else delete f[id]
  st.value.faces = f
  commit()
}
function releaseHold(h: { id: string; hand: Hand }) { st.value.holds = st.value.holds.filter((x) => !(x.id === h.id && x.hand === h.hand)); commit() }
function removeGoal(id: string) { st.value.moves = st.value.moves.filter((m) => `${m.id}>` !== id); menu.value = null; commit() }
function face(f: Facing) { const a = st.value.placed.find((x) => x.id === selected.value); if (a) { a.facing = f; commit() } }
function removeItem() { st.value.dos = st.value.dos.filter((d) => d.tag !== selected.value); st.value.items = st.value.items.filter((i) => i.tag !== selected.value); selected.value = null; commit() }
function unpin() { st.value.placed = st.value.placed.filter((a) => a.id !== selected.value); selected.value = null; commit() }
function setCrowdN(e: Event) { if (st.value.crowd) { st.value.crowd.n = Math.min(12, Math.max(1, +(e.target as HTMLInputElement).value || 1)); commit() } }

function addBeat() { // a new shot after this one, keeping the same people where they stand
  const end = (a: StageActor) => st.value.moves.find((m) => m.id === a.id) ?? a // someone who walked starts the next shot where they arrived
  const next = { rows: st.value.placed.map((a) => ({ name: 'at', arg: `${a.id}: ${end(a).x} ${end(a).z} ${a.facing ?? 'camera'}` })), text: '', twist: false }
  const at = paint.value.beats.length ? idx.value + 1 : 0
  paint.value.beats.splice(at, 0, next)
  ids.value.splice(at, 0, nextId++)
  go(at)
}
function removeBeat() {
  if (!paint.value.beats.length) return
  paint.value.beats.splice(idx.value, 1)
  ids.value.splice(idx.value, 1)
  deleted.value = true
  go(Math.max(0, Math.min(idx.value, paint.value.beats.length - 1)))
}
/** the story as saved, with shot i's current rows and text put in: other shots keep what was last saved (a new shot
 *  goes after the nearest earlier shot that is already saved) */
const mergedFor = (i: number) => mergeShot(snap.value, ids.value, paint.value.beats.map((b) => json(b)), i)
async function write(merged: { id: number; beat: Beat }[], ok: string) {
  // every shot is one spoken line: rows (@at, @cam, @do ...) apply to the line after them, so a shot with no text would leave them dangling
  const empty = merged.find((m) => !m.beat.text.trim())
  if (empty) {
    const n = ids.value.indexOf(empty.id) + 1
    if (n) go(n - 1)
    toast(`Shot ${n || '?'} has no narration line yet. Type what is said in it (the box under the stage), then save.`, 'error')
    return false
  }
  const md = writeStory({ title: paint.value.title, beats: merged.map((m) => m.beat) })
  if (!(await act(() => api.saveStory(props.slug, props.part, md), ok))) return false
  snap.value = merged.map((m) => ({ id: m.id, beat: json(m.beat) }))
  checked.value = merged.length ? await api.checkStory(props.slug, props.part) : null
  return true
}
/** save this shot only (other shots' unsaved edits stay pending); next: then on to the following shot (a new one after the last) */
async function saveShot(next = false) {
  const i = idx.value
  if (!(await write(mergedFor(i), `Shot ${i + 1} saved`))) return
  if (next) { if (i === paint.value.beats.length - 1) addBeat(); else go(i + 1) }
}
async function saveAll() {
  if (await write(paint.value.beats.map((b, i) => ({ id: ids.value[i], beat: json(b) })), 'story.md saved')) deleted.value = false
}
const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); paint.value.beats.length ? saveShot() : saveAll() } }
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <!-- full screen: the library is a sidebar on the left edge, the shot's controls on the right edge -->
  <!-- full screen editor: top bar, library | monitor | inspector, timeline along the bottom. Flat hard colours (see <style>) -->
  <div class="sb fixed inset-0 z-10 grid grid-cols-[17rem_minmax(0,1fr)_20rem] grid-rows-[auto_minmax(0,1fr)_auto]" @keydown.esc="menu = null; settingsOpen = false" @click="menu = null; settingsOpen = false">
    <header class="col-span-3 flex h-[88px] items-center gap-4 border-b border-rule bg-panel px-24 pt-[30px] pb-3 text-sm">
      <div class="min-w-0">
        <RouterLink :to="`/series/${slug}/${part}`" class="block truncate text-xs text-muted underline">← {{ paint.title || part }}</RouterLink>
        <b class="block text-base">Stage builder <span class="font-normal text-muted">· {{ paint.beats.length ? `shot ${idx + 1} of ${paint.beats.length}` : 'no shots yet' }}</span></b>
      </div>
      <div class="ml-auto flex items-center gap-2">
        <button v-if="paint.beats.length" class="btn size-8 justify-center !p-0" title="Settings: camera motion, field of view, frame, sound" aria-label="Settings" :aria-expanded="settingsOpen" @click.stop="settingsOpen = !settingsOpen"><Settings :size="22" aria-hidden="true" /></button>
        <span v-if="dirty" class="mr-1 flex items-center gap-1 text-xs text-muted"><span class="inline-block size-2 rounded-full bg-amber" aria-hidden="true" />{{ deleted ? 'unsaved changes' : `${dirtyCount} unsaved` }}</span>
        <button v-if="dirty && (!paint.beats.length || dirtyCount + (deleted ? 1 : 0) > (shotDirty(idx) ? 1 : 0))" class="btn" :class="paint.beats.length ? '' : 'btn-primary'" @click="saveAll">Save all</button>
        <button v-if="paint.beats.length" class="btn" title="Save this shot, then go to the next one (a new shot after the last)" @click="saveShot(true)">Save &amp; next →</button>
        <button v-if="paint.beats.length" class="btn btn-primary" :disabled="!shotDirty(idx)" title="Saves this shot into story.md (Ctrl+S)" @click="saveShot()">Save shot {{ idx + 1 }}</button>
      </div>
    </header>
    <template v-if="paint.beats.length">
    <!-- settings: what used to crowd the right dock. No dimmed backdrop, so the stage stays visible while you tune it -->
    <div v-if="settingsOpen" class="glass fixed top-[92px] right-4 z-40 w-80 space-y-4 rounded-md border border-rule p-4 text-sm" role="dialog" aria-label="Stage builder settings" @click.stop @keydown.esc="settingsOpen = false">
      <div class="flex items-center">
        <b class="text-base">Settings</b>
        <button class="btn ml-auto size-8 justify-center p-0" aria-label="Close settings" @click="settingsOpen = false"><X :size="16" aria-hidden="true" /></button>
      </div>
      <section class="flex flex-col gap-2">
        <h3 class="text-xs font-semibold uppercase tracking-wide opacity-70">Camera for this shot</h3>
          <label>Move
            <select class="input mt-1 w-full" :value="camRest.move" @change="setCamRest({ move: ($event.target as HTMLSelectElement).value })">
              <option value="">planner picks</option>
              <option v-for="m in CAM_MOVES" :key="m" :value="m">{{ m.replace('_', ' ') }}</option>
            </select></label>
          <div class="flex flex-wrap items-center gap-3">
            <label class="flex items-center gap-1"><input type="checkbox" :checked="camRest.fast" :disabled="!camRest.move || camRest.move === 'hold'" @change="setCamRest({ fast: ($event.target as HTMLInputElement).checked })" /> fast</label>
            <label class="flex items-center gap-1"><input type="checkbox" :checked="camRest.shake" @change="setCamRest({ shake: ($event.target as HTMLInputElement).checked })" /> shake</label>
            <label class="flex items-center gap-1">tilt <input type="number" min="-25" max="25" class="input w-16" :value="camRest.dutch" @change="setCamRest({ dutch: Math.max(-25, Math.min(25, Number(($event.target as HTMLInputElement).value) || 0)) })" /></label>
          </div>
          <label>Field of view {{ Math.round(view.fov) }}°<input type="range" min="20" max="90" :value="view.fov" class="w-full" @change="setFov" /></label>
      </section>
      <section class="flex flex-col gap-2">
        <h3 class="text-xs font-semibold uppercase tracking-wide opacity-70">Scene (from this shot on)</h3>
        <div class="flex flex-col gap-1"><span class="text-muted">Weather</span>
          <span class="flex gap-1">
            <select class="input min-w-0 flex-1" aria-label="Weather" :value="weather[0] ?? ''" @change="setWeather(($event.target as HTMLSelectElement).value, weather[1] ?? '')">
              <option value="">the set's own</option>
              <option v-for="k in WEATHER" :key="k" :value="k">{{ k }}</option>
            </select>
            <select v-if="weather[0] && weather[0] !== 'clear'" class="input w-24" aria-label="How strong" :value="weather[1] ?? ''" @change="setWeather(weather[0], ($event.target as HTMLSelectElement).value)">
              <option value="">default</option><option value="light">light</option><option value="medium">medium</option><option value="heavy">heavy</option>
            </select>
          </span></div>
        <label class="flex flex-col gap-1"><span class="text-muted">Mood (lighting and haze)</span>
          <select class="input w-full" :value="current('mood')" @change="setRow('mood', ($event.target as HTMLSelectElement).value, true)">
            <option value="">as before</option>
            <option v-for="m in SCENE_MOODS" :key="m" :value="m">{{ m === 'off' ? 'neutral (off)' : m }}</option>
          </select></label>
        <label class="flex flex-col gap-1"><span class="text-muted">Music</span>
          <select class="input w-full" :value="current('background-music').split(' ')[0]" @change="setRow('background-music', ($event.target as HTMLSelectElement).value, true)">
            <option value="">as before</option>
            <option v-for="t in TRACKS" :key="t" :value="t">{{ t === 'off' ? 'none (off)' : t }}</option>
          </select></label>
        <p class="text-xs opacity-70">Weather and mood reset at a new set. They are written into the story; the stage picture does not draw them yet.</p>
      </section>
      <section class="flex flex-col gap-2">
        <h3 class="text-xs font-semibold uppercase tracking-wide opacity-70">Stage</h3>
        <label class="flex items-center gap-2"><input v-model="landscape" type="checkbox" /> 16:9 frame</label>
        <label class="flex items-center gap-2" title="Voice and sounds while playing"><input v-model="muted" type="checkbox" /> Mute while playing</label>
      </section>
    </div>
    <div class="min-h-0 overflow-hidden border-r border-rule bg-panel p-3">
      <LibraryDrawer class="h-full" :items="items" :custom="sets?.custom ?? []" :objects="objectData?.objects ?? []" @pick="pick" />
    </div>
    <div class="flex min-h-0 min-w-0 flex-col gap-2 bg-[#0d0f13] p-3">
      <!-- program monitor -->
      <div class="flex min-h-0 flex-1 items-center justify-center rounded-md border border-rule bg-black p-2">
        <StageCanvas ref="canvas" :set-id="st.setId" :custom="sets?.custom ?? []" :objects="objectData?.objects ?? []" :actors="shown"
          :view="view" :scout="scout" :landscape="landscape" :play="playState" :cast="series?.series.cast ?? []" :slug="slug" :library="library" class="h-full max-w-full" @floor="floor" />
      </div>
      <!-- transport -->
      <div class="flex items-center gap-2 rounded-md border border-rule bg-panel px-2 py-1.5 text-sm" role="toolbar" aria-label="Transport">
        <button class="btn size-8 justify-center p-0" :disabled="idx < 1" title="Previous shot" aria-label="Previous shot" @click="go(idx - 1)">⏮</button>
        <button class="btn btn-primary size-8 justify-center p-0" :title="`Plays about ${shotSeconds.toFixed(1)} s: walks, the camera move, item animation`" :aria-label="playState ? 'Stop' : 'Play shot'" @click="playShot()">{{ playState ? '■' : '▶' }}</button>
        <button class="btn h-8 px-2 text-xs" :disabled="!!playState" :title="`Plays every shot from shot ${idx + 1} on, in order (about ${tc(total - (starts[idx] ?? 0))})`" @click="playShot(true)">▶ All</button>
        <button class="btn size-8 justify-center p-0" :disabled="idx >= paint.beats.length - 1" title="Next shot" aria-label="Next shot" @click="go(idx + 1)">⏭</button>
        <span class="ml-2 font-mono text-sm tabular-nums">{{ tc(head) }} <span class="text-muted">/ {{ tc(total) }}</span></span>
        <span class="ml-auto flex items-center gap-2">
          <button class="btn" @click="addBeat">+ Shot</button>
          <button class="btn" :disabled="!paint.beats.length" @click="removeBeat">Delete shot</button>
        </span>
      </div>
      <textarea v-if="beat" v-model="beat.text" rows="2" class="input w-full resize-none text-sm" placeholder="What is said in this shot (required: every shot is one spoken line)…" aria-label="Narration" @input="checked = null" />
    </div>
    <div v-if="menu" class="glass fixed z-40 w-56 space-y-2 rounded-md border border-rule p-3 text-sm" :style="{ left: menu.x + 'px', top: menu.y + 'px' }" role="menu" @click.stop @contextmenu.prevent>
      <b class="block truncate">{{ isGoal(menu.id) ? `${menu.id.slice(0, -1)}'s goal` : menu.id }}</b>
      <template v-if="isGoal(menu.id)">
        <button class="btn w-full text-xs" role="menuitem" @click="removeGoal(menu.id)">Remove goal (stay put)</button>
      </template>
      <template v-else-if="menuItem">
        <label v-if="menuStates.length" class="block text-xs">State
          <select class="input mt-1 w-full" :value="menuItem.state ?? ''" @change="setItemState(($event.target as HTMLSelectElement).value)">
            <option value="">first ({{ menuStates[0] }})</option>
            <option v-for="s in menuStates" :key="s" :value="s">{{ s }}</option>
          </select></label>
        <button class="btn w-full text-xs" role="menuitem" @click="removeItem(); menu = null">Remove item</button>
      </template>
      <template v-else>
        <div class="flex flex-wrap gap-1">
          <button v-for="f in (['left', 'camera', 'right', 'away'] as const)" :key="f" class="btn text-xs" role="menuitem" @click="face(f)">{{ f === 'away' ? 'back' : f }}</button>
        </div>
        <label v-if="menuLooks.length" class="block text-xs">Look
          <select class="input mt-1 w-full" :value="st.looks[menu.id] ?? 'default'" @change="setLook(menu.id, ($event.target as HTMLSelectElement).value)">
            <option value="default">default</option>
            <option v-for="l in menuLooks" :key="l" :value="l">{{ l }}</option>
          </select></label>
        <div v-if="doable.length" class="space-y-1 text-xs">
          <span class="opacity-70">Interact with</span>
          <div v-for="d in doable" :key="d.tag" class="flex flex-wrap items-center gap-1"><b>{{ d.tag }}</b>
            <button v-for="a in d.actions" :key="a" class="btn text-xs" :class="st.dos.some((x) => x.id === menu!.id && x.action === a && x.tag === d.tag) ? 'btn-primary' : ''" role="menuitem" @click="setInteract(menu!.id, a, d.tag)">{{ a }}</button>
          </div>
          <button v-if="st.dos.some((x) => x.id === menu!.id)" class="btn w-full text-xs" role="menuitem" @click="setInteract(menu!.id, null)">Stop interacting</button>
        </div>
        <p v-else-if="!st.items.length" class="text-xs opacity-70">Drop a World Item on the stage to interact with it.</p>
        <button class="btn w-full text-xs" role="menuitem" @click="walking = menu.id; menu = null">Walk to…</button>
        <button class="btn w-full text-xs" role="menuitem" @click="unpin(); menu = null">Let planner place</button>
        <button class="btn w-full text-xs" role="menuitem" title="Takes them off from this shot on, until a later @cast" @click="removeCast(menu.id)">Remove from frame</button>
      </template>
    </div>
    <div class="min-h-0 space-y-3 overflow-y-auto border-l border-rule bg-panel p-4 text-sm [&>section]:border-t [&>section]:border-rule [&>section]:pt-3 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">
      <section v-if="!guideHidden" class="flex flex-col gap-2" aria-label="Getting started">
        <h2 class="text-xs font-semibold uppercase tracking-wide opacity-70">Getting started</h2>
        <ol class="space-y-1">
          <li v-for="(g, i) in guideSteps" :key="i" class="flex gap-2" :class="g.done ? 'opacity-60' : ''">
            <span class="w-4 shrink-0 text-center" aria-hidden="true">{{ g.done ? '✓' : i + 1 }}</span>
            <span><span v-if="g.done" class="sr-only">done: </span>{{ g.text }}</span>
          </li>
        </ol>
        <button class="btn self-start text-xs" @click="hideGuide">Got it, hide this</button>
      </section>
        <p v-if="!selectedCast && st.placed.length" class="text-xs opacity-70">Click a character on the stage to choose what they do.</p>
        <section v-if="selectedCast" class="flex flex-col gap-2" aria-label="Selected person">
          <h2 class="text-xs font-semibold uppercase tracking-wide opacity-70">{{ selectedCast }}</h2>
          <label class="flex flex-col gap-1"><span class="text-muted">Doing</span>
            <select class="input w-full" :value="actOf(selectedCast)?.action ?? ''" @change="setAct(selectedCast, ($event.target as HTMLSelectElement).value, actOf(selectedCast)?.tag ?? '')">
              <option value="">nothing (just stands)</option>
              <option v-for="a in actionChoices(selectedCast)" :key="a.id" :value="a.id" :disabled="!!a.need">{{ a.id }}{{ a.need ? ` (needs ${a.need})` : '' }}</option>
            </select></label>
          <label v-if="actOf(selectedCast) && !PLAIN_ACTIONS.includes(actOf(selectedCast)!.action)" class="flex flex-col gap-1"><span class="text-muted">Doing it to</span>
            <select class="input w-full" :value="actOf(selectedCast)!.tag" @change="setAct(selectedCast, actOf(selectedCast)!.action, ($event.target as HTMLSelectElement).value)">
              <option value="">nobody</option>
              <option v-for="c in effCast.filter((x) => x !== selectedCast)" :key="c" :value="c">{{ c }}</option>
            </select></label>
          <div class="flex flex-col gap-1">
            <span class="text-muted">Holding</span>
            <p v-for="h in st.holds.filter((x) => x.id === selectedCast)" :key="h.hand" class="flex items-center gap-1">
              <b class="min-w-0 flex-1 truncate">{{ h.prop }}</b>
              <select class="input w-20" :value="h.hand" aria-label="Hand" @change="setHold(h.id, h.prop, ($event.target as HTMLSelectElement).value as Hand)">
                <option value="right">right</option><option value="left">left</option><option value="both">both</option>
              </select>
              <button class="btn text-xs" @click="releaseHold(h)">Let go</button>
            </p>
            <select class="input w-full" aria-label="Pick up a prop" @change="($event.target as HTMLSelectElement).value && setHold(selectedCast, ($event.target as HTMLSelectElement).value, 'right'); ($event.target as HTMLSelectElement).value = ''">
              <option value="">Pick up a prop…</option>
              <option v-for="k in holdChoices" :key="k" :value="k">{{ k }}</option>
            </select>
          </div>
          <label class="flex flex-col gap-1"><span class="text-muted">Expression</span>
            <select class="input w-full" :value="st.faces[selectedCast] ?? ''" @change="setFace(selectedCast, ($event.target as HTMLSelectElement).value)">
              <option value="">automatic</option>
              <option v-for="f in EXPRESSIONS" :key="f" :value="f">{{ f.replace('_', ' ') }}</option>
            </select></label>
          <div class="flex flex-col gap-1">
            <span class="text-muted">Position</span>
            <div class="flex flex-wrap gap-1">
              <button v-for="f in (['left', 'camera', 'right', 'away'] as const)" :key="f" class="btn text-xs" :title="f === 'away' ? 'Seen from behind, facing into the set' : undefined" @click="face(f)">{{ f === 'camera' ? 'toward you' : f === 'away' ? 'back' : f }}</button>
            </div>
            <div class="flex flex-wrap gap-1">
              <button v-if="st.placed.some((a) => a.id === selectedCast)" class="btn text-xs" :class="walking ? 'btn-primary' : ''" @click="walking = walking ? null : selectedCast">{{ walking ? 'Click the floor…' : 'Walk to…' }}</button>
              <button class="btn text-xs" @click="unpin">Let the planner place</button>
              <button class="btn text-xs" title="Takes them off from this shot on, until a later @cast" @click="removeCast(selectedCast)">Remove from frame</button>
            </div>
          </div>
        </section>
      <section class="flex flex-col gap-2">
          <details><summary class="cursor-pointer text-xs font-semibold uppercase tracking-wide opacity-70">Camera</summary><div class="mt-2 flex flex-col gap-2">
          <div class="grid grid-cols-3 gap-1 [&>.btn]:justify-center">
            <button class="btn text-xs" :class="!st.cam || st.cam.preset === '' ? 'btn-primary' : ''" @click="usePreset(null)">planner picks</button>
            <button v-for="(_, a) in ANGLES" :key="a" class="btn text-xs" :class="st.cam?.preset === a ? 'btn-primary' : ''" @click="usePreset(a)">{{ a.replace('_', ' ') }}</button>
          </div>
          <label class="flex items-center gap-2"><input v-model="scout" type="checkbox" /> Scout view (drag turns, wheel zooms)</label>
          <button class="btn" :disabled="!scout" @click="aimFromHere">Aim shot camera from here</button>
        </div></details>
        </section>
        <section class="flex flex-col gap-2">
          <details :open="warn.length > 0 || st.items.some((i) => i.tag === selected) || undefined"><summary class="cursor-pointer text-xs font-semibold uppercase tracking-wide opacity-70">Everything in this shot{{ warn.length ? ' (a problem)' : '' }}</summary><div class="mt-2 flex flex-col gap-2">
          <p v-if="!st.setId" class="opacity-70">Drag a set from the drawer onto the stage.</p>
          <p v-else-if="!st.placed.length" class="opacity-70">Cast stand where the planner puts them. Drag one to choose a spot.</p>
          <button v-if="st.placed.length > 1" class="btn text-xs" title="Everyone placed turns toward the nearest other person: set up a duel" @click="faceEachOther">Face each other</button>
          <p v-for="d in st.dos" :key="d.id" class="flex items-center gap-2">{{ d.id }} {{ d.action }}s {{ d.tag }}
            <button class="btn text-xs" @click="setInteract(d.id, null)">Stop</button></p>
          <p v-for="m in st.moves" :key="m.id" class="flex items-center gap-2">{{ m.id }} walks to ({{ m.x }}, {{ m.z }})
            <button class="btn text-xs" @click="st.moves = st.moves.filter((x) => x !== m); commit()">Stay</button></p>
          <p v-if="st.moves.length" class="opacity-70">One steady walk over the whole line (0.6–4 units/s): the story check says if it is too slow or fast once the voice is timed.</p>
          <div v-if="st.items.some((i) => i.tag === selected)" class="flex flex-wrap items-center gap-1">
            <b class="mr-1">{{ selected }}</b><button class="btn text-xs" @click="removeItem">Remove item</button>
          </div>
          <p v-for="h in st.holds" :key="h.id + h.hand" class="flex items-center gap-2">{{ h.id }} holds {{ h.prop }} ({{ h.hand }})
            <button class="btn text-xs" @click="releaseHold(h)">Let go</button></p>
          <p v-if="unpinned.length" class="opacity-70">Planner places: {{ unpinned.join(', ') }}</p>
          <div v-if="st.crowd" class="flex items-center gap-2">
            {{ st.crowd.mood }} crowd <input :value="st.crowd.n" type="number" min="1" max="12" class="input w-16" @change="setCrowdN" />
            <button class="btn text-xs" @click="st.crowd = null; commit()">Remove</button>
          </div>
          <p v-if="warn.length" class="text-red-ink" role="alert">{{ warn.join(', ') }} stand too close (keep 0.8 apart).</p>
        </div></details>
        </section>
        <section class="flex flex-col gap-2">
          <details><summary class="cursor-pointer text-xs font-semibold uppercase tracking-wide opacity-70">Effects, pause and pace</summary><div class="mt-2 flex flex-col gap-2">
          <label class="flex flex-col gap-1"><span class="text-muted">Effect</span>
            <select class="input w-full" :value="lineFx[0] ?? ''" @change="setFx(($event.target as HTMLSelectElement).value, lineFx[1] ?? '')">
              <option value="">none</option>
              <option v-for="f in FX.filter((x) => x !== 'none')" :key="f" :value="f">{{ f }}</option>
            </select></label>
          <label v-if="lineFx[0] === 'lightning'" class="flex flex-col gap-1"><span class="text-muted">Strikes beside</span>
            <select class="input w-full" :value="lineFx[1] ?? ''" @change="setFx('lightning', ($event.target as HTMLSelectElement).value)">
              <option value="">nobody in particular</option>
              <option v-for="t in [...effCast, ...holdChoices]" :key="t" :value="t">{{ t }}</option>
            </select></label>
          <div class="flex items-end gap-2">
            <label class="flex flex-col gap-1"><span class="text-muted">Pause before (s)</span>
              <input type="number" min="0" max="3" step="0.1" class="input w-24" :value="own('pause')" @change="setPause" /></label>
            <label class="flex min-w-0 flex-1 flex-col gap-1"><span class="text-muted">Spoken</span>
              <select class="input w-full" :value="own('pace')" @change="setRow('pace', ($event.target as HTMLSelectElement).value)">
                <option value="">normal</option><option value="slow">slower</option><option value="fast">faster</option>
              </select></label>
          </div>
        </div></details>
        </section>
        <section v-if="sounds.length" class="flex flex-col gap-1">
          <h2 class="text-xs font-semibold uppercase tracking-wide opacity-70">Sounds on this line</h2>
          <p v-for="r in sounds" :key="r.arg" class="flex items-center gap-2">{{ r.arg }}
            <button class="btn text-xs" @click="beat.rows = beat.rows.filter((x) => x !== r); checked = null">Remove</button></p>
        </section>
        <section v-if="checked" class="flex flex-col gap-1" aria-live="polite">
          <h2 class="text-xs font-semibold uppercase tracking-wide opacity-70">Check</h2>
          <p>{{ checked.ok ? 'Story check passed.' : `${checked.problems.length} problem(s):` }}</p>
          <p v-for="p in checked.problems" :key="p.line + p.message" class="text-red-ink">{{ p.line ? `line ${p.line}: ` : '' }}{{ p.message }}</p>
          <p v-for="p in checked.warnings.slice(0, 4)" :key="'w' + p.line + p.message" class="opacity-70">{{ p.line ? `line ${p.line}: ` : '' }}{{ p.message }}</p>
        </section>
    </div>
    <!-- timeline -->
    <div class="col-span-3 flex h-56 border-t border-rule bg-[#14161a] text-xs" aria-label="Timeline">
      <div class="w-24 shrink-0 border-r border-rule bg-panel">
        <div class="flex h-6 items-center justify-between px-2 text-muted"><span>Zoom</span><input v-model.number="zoom" type="range" min="20" max="100" class="w-12" aria-label="Timeline zoom" /></div>
        <div class="flex h-16 items-center border-t border-rule px-2 font-semibold">Shots</div>
        <div class="flex h-9 items-center border-t border-rule px-2 text-muted">Camera</div>
        <div class="flex h-9 items-center border-t border-rule px-2 text-muted">Action</div>
        <div class="flex h-9 items-center border-t border-rule px-2 text-muted">Sound</div>
      </div>
      <div class="min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
        <div class="relative" :style="{ width: Math.max(total * zoom + 160, 300) + 'px' }">
          <div class="relative h-6 bg-panel" aria-hidden="true">
            <span v-for="t in ticks" :key="t" class="absolute top-0 h-full border-l border-rule-strong pl-1 font-mono text-[10px] leading-6 text-muted" :style="{ left: t * zoom + 'px' }">{{ tc(t).slice(0, -2) }}</span>
          </div>
          <div class="relative h-16 border-t border-rule">
            <button v-for="(b, i) in paint.beats" :key="ids[i]" class="absolute top-1.5 bottom-1.5 overflow-hidden rounded border p-1.5 text-left text-white" :class="i === idx ? 'border-[#f2c94c] bg-[#3b6cc0] ring-1 ring-[#f2c94c]' : 'border-[#4a78c8] bg-[#2a4f8f] hover:bg-[#33609f]'"
              :style="{ left: starts[i] * zoom + 'px', width: secsOf(b) * zoom - 2 + 'px' }" :aria-current="i === idx" @click="go(i)">
              <b>{{ i + 1 }}</b> <span v-if="shotDirty(i)" class="inline-block size-2 rounded-full bg-amber align-middle" title="Unsaved" aria-label="Unsaved" />
              <span class="line-clamp-2 opacity-90">{{ b.text || '(no line)' }}</span>
            </button>
          </div>
          <div class="relative h-9 border-t border-rule">
            <span v-for="(b, i) in paint.beats" v-show="camLabel(b)" :key="ids[i]" class="absolute top-1 bottom-1 truncate rounded bg-[#5b4a99] px-1.5 leading-6 text-white" :style="{ left: starts[i] * zoom + 'px', width: secsOf(b) * zoom - 2 + 'px' }">{{ camLabel(b).replace('_', ' ') }}</span>
          </div>
          <div class="relative h-9 border-t border-rule">
            <span v-for="(b, i) in paint.beats" v-show="doLabel(b)" :key="ids[i]" class="absolute top-1 bottom-1 truncate rounded bg-[#a8452f] px-1.5 leading-6 text-white" :title="doLabel(b)" :style="{ left: starts[i] * zoom + 'px', width: secsOf(b) * zoom - 2 + 'px' }">{{ doLabel(b) }}</span>
          </div>
          <div class="relative h-9 border-t border-rule">
            <span v-for="(b, i) in paint.beats" :key="ids[i]" class="absolute top-1 bottom-1 flex gap-1 overflow-hidden" :style="{ left: starts[i] * zoom + 'px', width: secsOf(b) * zoom - 2 + 'px' }">
              <span v-for="r in sfxOf(b)" :key="r.arg" class="truncate rounded bg-[#1f7a6e] px-1.5 leading-6 text-white">♪ {{ r.arg }}</span>
            </span>
          </div>
          <div class="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-[#ff5a4d]" :style="{ left: head * zoom + 'px' }" aria-hidden="true" />
        </div>
      </div>
    </div>
    </template>
    <div v-else class="col-span-3 grid place-items-center bg-[#0d0f13] p-8">
      <div class="max-w-md space-y-4 text-center">
        <Film :size="40" class="mx-auto opacity-60" aria-hidden="true" />
        <h2 class="font-display text-2xl font-semibold">No shots yet</h2>
        <p class="text-muted">A shot is one spoken line with its own stage: a place, the characters, what they do and where the camera looks. Add the first one, then drag a place and characters onto the stage.</p>
        <button class="btn btn-primary" @click="addBeat">+ Add the first shot</button>
        <p v-if="deleted" class="text-xs text-muted">You deleted every shot. Press <b>Save all</b> at the top to empty story.md, or add a shot to keep working.</p>
      </div>
    </div>
  </div>
</template>

<style>
/* Stage Builder only: flat hard colours instead of the app's glass. Tokens are re-pointed here, so every utility and
   component inside (library drawer, buttons, inputs, the context menu) picks the editor palette up. */
.sb {
  --color-panel: #1b1e25; --color-well: #262a33; --color-rule: #343a47; --color-rule-strong: #4c5466;
  --color-ink: #e9ecf2; --color-muted: #aab2c2; --color-faint: #7a8396; --color-blue: #6aa6ec; --color-red-ink: #ff9a8f;
  --glass: 100%; color-scheme: dark; background: #12141a; color: var(--color-ink);
}
.sb .glass, .sb .raised, .sb .tile, .sb .inset, .sb .btn-secondary {
  background: var(--color-panel); -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none; border-color: var(--color-rule);
}
.sb .raised { border-radius: 8px; }
.sb .raised:hover { background: var(--color-well); border-color: var(--color-rule-strong); }
.sb .btn { min-height: 32px; padding: 4px 12px; border-radius: 6px; font-size: 13px; background: var(--color-well); color: var(--color-ink); border-color: var(--color-rule); box-shadow: none; }
.sb .btn:not(:disabled):hover { transform: none; box-shadow: none; background: var(--color-rule); }
.sb .btn-primary { background: var(--gold); color: var(--on-gold); border-color: transparent; }
.sb .btn-primary:not(:disabled):hover { background: var(--gold-hover); }
.sb .input, .sb select { background: var(--color-well); color: var(--color-ink); border: 1px solid var(--color-rule); border-radius: 6px; padding: 4px 8px; }
</style>
