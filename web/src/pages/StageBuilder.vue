<script setup lang="ts">
// Stage Builder: a part as a strip of shots. Each shot is one narration line with its stage: drag a set from the
// drawer, drop cast on the floor, move them, aim the camera. Edits write straight back into the part's story.md
// rows (lib/stageBeat.ts), so Check, the voice and the planner all read the same text.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { api } from '../api/client'
import StageCanvas from '../components/StageCanvas.vue'
import LibraryDrawer from '../components/stage/LibraryDrawer.vue'
import { useApi } from '../composables/useApi'
import { act, toast } from '../composables/feedback'
import { allCreatures } from '../lib/creatures'
import { ANGLES, ITEM_X, ITEM_Z, clamp, clampToStage, crowded, defaultSpots, type Facing, type StageActor } from '../lib/stage3d'
import { CAM_MOVES, ITEM_ACTIONS, applyState, mergeShot, put as putRow, stateAt, type BeatState } from '../lib/stageBeat'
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
const library = computed(() => ({ props: propCat.value?.custom, creatures: creatures.value?.custom, wardrobe: wardrobe.value?.custom }))
const items = computed(() => drawerItems({ sets: sets.value, cast: series.value?.series.cast, creatures: allCreatures(creatures.value), props: propCat.value?.custom, objects: objectData.value?.objects, sounds: sfxCat.value?.sfx }))

const paint = ref<Painting>({ title: '', beats: [] })
const idx = ref(0)
const st = ref<BeatState>({ setId: null, cast: [], placed: [], crowd: null, cam: null, items: [], holds: [], moves: [], looks: {}, dos: [] })
let base = { setId: null, cast: [], crowd: null, items: [], looks: {} } as ReturnType<typeof stateAt>['base']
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
const landscape = ref(false)
const selected = ref<string | null>(null)
const canvas = ref<InstanceType<typeof StageCanvas>>()
const checked = ref<Awaited<ReturnType<typeof api.checkStory>> | null>(null)

watch(() => detail.value?.story_md, (md) => {
  if (md == null || dirty.value) return
  paint.value = parseStory(md)
  if (!paint.value.beats.length) paint.value.beats.push({ rows: [], text: '', twist: false })
  ids.value = paint.value.beats.map(() => nextId++)
  snap.value = paint.value.beats.map((b, i) => ({ id: ids.value[i], beat: json(b) }))
  deleted.value = false
  idx.value = Math.min(idx.value, paint.value.beats.length - 1)
  load()
}, { immediate: true })

function load() {
  const { base: b, ...s } = stateAt(paint.value.beats, idx.value)
  base = b
  st.value = structuredClone(s)
  selected.value = null
}
function go(i: number) { stopPlay(); idx.value = i; load() }
/** write the stage's state into the current beat's rows */
function commit() { applyState(paint.value.beats[idx.value], base, st.value); checked.value = null }

const beat = computed(() => paint.value.beats[idx.value])
const view = computed(() => st.value.cam?.view ?? ANGLES.wide)
const shown = computed<StageActor[]>(() => [
  ...auto.value.map((a) => ({ ...a, look: st.value.looks[a.id] })),
  ...st.value.placed.map((a) => ({ ...a, look: st.value.looks[a.id], color: a.id === selected.value ? '#2f6fb4' : undefined })),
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
/** a prop goes into the hand of the person nearest the drop (or the selected one): @hold <cast>: <prop> */
function holdProp(prop: string, pt: { x: number; z: number } | null) {
  const near = pt ? [...st.value.placed].sort((a, b) => Math.hypot(a.x - pt.x, a.z - pt.z) - Math.hypot(b.x - pt.x, b.z - pt.z))[0] : undefined
  const who = (near && pt && Math.hypot(near.x - pt.x, near.z - pt.z) < 0.7 ? near.id : null) ?? st.value.placed.find((a) => a.id === selected.value)?.id
  if (!who) { toast('Drop a prop on a person (or select one first): props are held, not set on the floor.'); return false }
  st.value.holds = [...st.value.holds.filter((h) => h.id !== who), { id: who, prop }]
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
const shotSeconds = computed(() => Math.max(1.5, (beat.value?.text.trim().split(/\s+/).filter(Boolean).length ?? 0) / WPS))
let raf = 0
function stopPlay() { cancelAnimationFrame(raf); playState.value = null }
function playShot() {
  if (playState.value) return stopPlay()
  const T = shotSeconds.value, t0 = performance.now()
  const spots = [...st.value.placed, ...auto.value]
  const moves = st.value.moves.flatMap((m) => { const f = spots.find((a) => a.id === m.id); return f ? [{ id: m.id, from: { x: f.x, z: f.z }, to: { x: m.x, z: m.z } }] : [] })
  const cam = { move: camRest.value.move, fast: camRest.value.fast }
  const tick = (now: number) => {
    const t = (now - t0) / 1000
    if (t > T + 0.6) return stopPlay() // a moment on the last frame, then everyone is back where they stand
    playState.value = { t: Math.min(t, T), T, moves, cam }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
}
onBeforeUnmount(stopPlay)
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
function removeGoal(id: string) { st.value.moves = st.value.moves.filter((m) => `${m.id}>` !== id); menu.value = null; commit() }
function face(f: Facing) { const a = st.value.placed.find((x) => x.id === selected.value); if (a) { a.facing = f; commit() } }
function removeItem() { st.value.dos = st.value.dos.filter((d) => d.tag !== selected.value); st.value.items = st.value.items.filter((i) => i.tag !== selected.value); selected.value = null; commit() }
function unpin() { st.value.placed = st.value.placed.filter((a) => a.id !== selected.value); selected.value = null; commit() }
function setCrowdN(e: Event) { if (st.value.crowd) { st.value.crowd.n = Math.min(12, Math.max(1, +(e.target as HTMLInputElement).value || 1)); commit() } }

function addBeat() { // a new shot after this one, keeping the same people where they stand
  const end = (a: StageActor) => st.value.moves.find((m) => m.id === a.id) ?? a // someone who walked starts the next shot where they arrived
  const next = { rows: st.value.placed.map((a) => ({ name: 'at', arg: `${a.id}: ${end(a).x} ${end(a).z} ${a.facing ?? 'camera'}` })), text: '', twist: false }
  paint.value.beats.splice(idx.value + 1, 0, next)
  ids.value.splice(idx.value + 1, 0, nextId++)
  go(idx.value + 1)
}
function removeBeat() {
  if (paint.value.beats.length < 2) return
  paint.value.beats.splice(idx.value, 1)
  ids.value.splice(idx.value, 1)
  deleted.value = true
  go(Math.min(idx.value, paint.value.beats.length - 1))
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
  checked.value = await api.checkStory(props.slug, props.part)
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
const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveShot() } }
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <!-- full screen: the library is a sidebar on the left edge, the shot's controls on the right edge -->
  <div class="fixed inset-0 z-10 flex" @keydown.esc="menu = null" @click="menu = null">
    <div class="glass flex w-72 shrink-0 flex-col p-3 pt-20 sm:w-80">
      <LibraryDrawer class="min-h-0 flex-1" :items="items" :custom="sets?.custom ?? []" :objects="objectData?.objects ?? []" @pick="pick" />
    </div>
    <div class="flex min-w-0 flex-1 flex-col gap-2 px-4 pt-5 pb-3">
      <header class="flex items-center gap-3 text-sm">
        <RouterLink :to="`/series/${slug}/${part}`" class="underline">← {{ paint.title || part }}</RouterLink>
        <span class="opacity-70">Stage builder</span>
      </header>
      <div class="flex min-h-0 flex-1 justify-center">
        <StageCanvas ref="canvas" :set-id="st.setId" :custom="sets?.custom ?? []" :objects="objectData?.objects ?? []" :actors="shown"
          :view="view" :scout="scout" :landscape="landscape" :play="playState" :cast="series?.series.cast ?? []" :slug="slug" :library="library" class="h-full max-w-full" @floor="floor" />
      </div>
      <textarea v-if="beat" v-model="beat.text" rows="2" class="input w-full text-sm" placeholder="What is said in this shot (required: every shot is one spoken line)…" aria-label="Narration" @input="checked = null" />
      <nav class="flex items-stretch gap-2 overflow-x-auto pb-1" aria-label="Shots">
        <button v-for="(b, i) in paint.beats" :key="i" class="raised w-36 shrink-0 p-2 text-left text-xs" :class="i === idx ? 'ring-2 ring-current' : ''" @click="go(i)">
          <b>{{ i + 1 }}</b> <span v-if="shotDirty(i)" class="ml-1 inline-block size-2 rounded-full bg-amber align-middle" title="Unsaved" aria-label="Unsaved" /> <span class="line-clamp-2">{{ b.text || '(no line)' }}</span>
        </button>
        <button class="btn shrink-0" @click="addBeat">+ Shot</button>
        <button class="btn shrink-0" :disabled="paint.beats.length < 2" @click="removeBeat">Delete shot</button>
      </nav>
    </div>
    <div v-if="menu" class="glass fixed z-40 w-56 space-y-2 rounded-lg p-3 text-sm shadow-lg" :style="{ left: menu.x + 'px', top: menu.y + 'px' }" role="menu" @click.stop @contextmenu.prevent>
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
    <div class="glass flex w-72 shrink-0 flex-col gap-3 overflow-y-auto p-4 pt-20 text-sm sm:w-80">
      <div class="flex items-center gap-2">
        <button class="btn btn-primary flex-1" :disabled="!shotDirty(idx)" title="Saves this shot into story.md (Ctrl+S)" @click="saveShot()">Save shot {{ idx + 1 }}</button>
        <button class="btn btn-secondary" title="Save this shot, then go to the next one (a new shot after the last)" @click="saveShot(true)">Save &amp; next →</button>
      </div>
      <button class="btn btn-secondary w-full" :title="`Plays about ${shotSeconds.toFixed(1)} s: walks, the camera move, item animation`" @click="playShot">{{ playState ? '■ Stop' : `▶ Play shot (~${shotSeconds.toFixed(1)} s)` }}</button>
      <div v-if="dirty && dirtyCount + (deleted ? 1 : 0) > (shotDirty(idx) ? 1 : 0)" class="flex items-center gap-2 text-xs opacity-80">
        {{ deleted ? 'A shot was deleted' : `${dirtyCount} shot${dirtyCount > 1 ? 's' : ''} unsaved` }}
        <button class="btn text-xs" @click="saveAll">Save all</button>
      </div>
      <section class="flex flex-col gap-2">
          <h2 class="text-xs font-semibold uppercase tracking-wide opacity-70">Camera</h2>
          <div class="flex flex-wrap gap-1">
            <button class="btn text-xs" :class="!st.cam || st.cam.preset === '' ? 'btn-primary' : ''" @click="usePreset(null)">planner picks</button>
            <button v-for="(_, a) in ANGLES" :key="a" class="btn text-xs" :class="st.cam?.preset === a ? 'btn-primary' : ''" @click="usePreset(a)">{{ a.replace('_', ' ') }}</button>
          </div>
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
          <label class="flex items-center gap-2"><input v-model="scout" type="checkbox" /> Scout view (drag turns, wheel zooms)</label>
          <button class="btn" :disabled="!scout" @click="aimFromHere">Aim shot camera from here</button>
          <label class="flex items-center gap-2"><input v-model="landscape" type="checkbox" /> 16:9 frame</label>
        </section>
        <section class="flex flex-col gap-2">
          <h2 class="text-xs font-semibold uppercase tracking-wide opacity-70">On stage</h2>
          <p v-if="!st.setId" class="opacity-70">Drag a set from the drawer onto the stage.</p>
          <p v-else-if="!st.placed.length" class="opacity-70">Cast stand where the planner puts them. Drag one to choose a spot.</p>
          <div v-if="selected" class="flex flex-wrap items-center gap-1">
            <b class="mr-1">{{ selected }}</b>
            <button v-for="f in (['left', 'camera', 'right', 'away'] as const)" :key="f" class="btn text-xs" :title="f === 'away' ? 'Seen from behind, facing into the set' : undefined" @click="face(f)">{{ f === 'away' ? 'back' : f }}</button>
            <button class="btn text-xs" @click="unpin">Let planner place</button>
            <button v-if="effCast.includes(selected)" class="btn text-xs" title="Takes them off from this shot on, until a later @cast" @click="removeCast(selected)">Remove from frame</button>
            <button v-if="st.placed.some((a) => a.id === selected)" class="btn text-xs" :class="walking ? 'btn-primary' : ''" @click="walking = walking ? null : selected">{{ walking ? 'Click the floor…' : 'Walk to…' }}</button>
          </div>
          <p v-for="d in st.dos" :key="d.id" class="flex items-center gap-2">{{ d.id }} {{ d.action }}s {{ d.tag }}
            <button class="btn text-xs" @click="setInteract(d.id, null)">Stop</button></p>
          <p v-for="m in st.moves" :key="m.id" class="flex items-center gap-2">{{ m.id }} walks to ({{ m.x }}, {{ m.z }})
            <button class="btn text-xs" @click="st.moves = st.moves.filter((x) => x !== m); commit()">Stay</button></p>
          <p v-if="st.moves.length" class="opacity-70">One steady walk over the whole line (0.6–4 units/s): the story check says if it is too slow or fast once the voice is timed.</p>
          <div v-if="st.items.some((i) => i.tag === selected)" class="flex flex-wrap items-center gap-1">
            <b class="mr-1">{{ selected }}</b><button class="btn text-xs" @click="removeItem">Remove item</button>
          </div>
          <p v-for="h in st.holds" :key="h.id" class="flex items-center gap-2">{{ h.id }} holds {{ h.prop }}
            <button class="btn text-xs" @click="st.holds = st.holds.filter((x) => x !== h); commit()">Let go</button></p>
          <p v-if="unpinned.length" class="opacity-70">Planner places: {{ unpinned.join(', ') }}</p>
          <div v-if="st.crowd" class="flex items-center gap-2">
            {{ st.crowd.mood }} crowd <input :value="st.crowd.n" type="number" min="1" max="12" class="input w-16" @change="setCrowdN" />
            <button class="btn text-xs" @click="st.crowd = null; commit()">Remove</button>
          </div>
          <p v-if="warn.length" class="text-red-ink" role="alert">{{ warn.join(', ') }} stand too close (keep 0.8 apart).</p>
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
  </div>
</template>
