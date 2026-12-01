<script setup lang="ts">
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp, Plus, Trash2, ZoomIn, ZoomOut } from 'lucide-vue-next'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import PageHero from '../components/PageHero.vue'
import PropPreview from '../components/PropPreview.vue'
import { useLibraryEditor } from '../composables/libraryEditor'
import { useApi } from '../composables/useApi'
import { ALL_HANDS, type CustomProp, type Hand, type PropShape } from '../lib/props'

// Create (/props/new) or edit one custom prop: a list of shapes in hand space, previewed live in a stickman's hand
// by the engine's own drawing code. The server (schema PropShape) has the final say on every field.
const props = defineProps<{ id: string }>()
const { data, error, loading, reload } = useApi(() => api.props())

type Kind = PropShape['shape']
type Row = { name?: string; shape: Kind; pts: string; r: number; fill: string; filled: boolean; width: number }
const SHAPES: Record<Kind, { label: string; pts: string; hint: string }> = {
  rect: { label: 'Box', pts: '-10,-60 10,20', hint: 'two corners' },
  circle: { label: 'Ball', pts: '0,-30', hint: 'the centre' },
  line: { label: 'Stick', pts: '0,30 0,-90', hint: '2 or more points' },
  poly: { label: 'Flat shape', pts: '0,-90 30,-60 0,-30', hint: '3 or more points, closed' },
}
const STARTER: Row[] = [
  { shape: 'line', pts: '0,30 0,-80', r: 20, fill: '#8a5a2b', filled: false, width: 7 },
  { shape: 'circle', pts: '0,-100', r: 22, fill: '#e8b923', filled: true, width: 8 },
]

const mk = (name: string, shape: Kind, pts: string, fill: string | null, width: number, r = 20): Row => ({ name, shape, pts, r, fill: fill ?? '#ffffff', filled: !!fill, width })
/** ready-made parts: each is placed so that parts of one kind of prop line up (hand at 0,0, held upright) */
const PARTS: { label: string; row: Row }[] = [
  { label: 'Blade', row: mk('Blade', 'poly', '-9,-14 9,-14 9,-110 0,-130 -9,-110', '#cfd6dd', 5) },
  { label: 'Handle', row: mk('Handle', 'line', '0,25 0,-10', null, 8) },
  { label: 'Cross-guard', row: mk('Cross-guard', 'rect', '-22,-14 22,-4', '#e8b923', 5) },
  { label: 'Gem', row: mk('Gem', 'circle', '0,-130', '#3a7bd5', 6, 14) },
  { label: 'Flame', row: mk('Flame', 'poly', '-10,-84 10,-84 14,-106 0,-139 -14,-106', '#f08a24', 5) },
  { label: 'Pole', row: mk('Pole', 'line', '0,40 0,-120', null, 7) },
  { label: 'Block (hammer head, box)', row: mk('Block', 'rect', '-24,-95 24,-65', '#8a5a2b', 6) },
  { label: 'Ball', row: mk('Ball', 'circle', '0,-30', '#e8b923', 6, 20) },
]
/** whole props to start from */
const TEMPLATES: Record<string, { label: string; rows: Row[] }> = {
  sword: { label: 'Sword', rows: [mk('Handle', 'line', '0,25 0,-10', null, 8), mk('Pommel', 'circle', '0,32', '#e8b923', 5, 8), mk('Cross-guard', 'rect', '-22,-14 22,-4', '#e8b923', 5), mk('Blade', 'poly', '-9,-14 9,-14 9,-110 0,-130 -9,-110', '#cfd6dd', 5), mk('Blade groove', 'line', '0,-20 0,-105', null, 3)] },
  torch: { label: 'Torch', rows: [mk('Handle', 'line', '0,40 0,-60', null, 9), mk('Flame', 'poly', '-10,-60 10,-60 14,-82 0,-115 -14,-82', '#f08a24', 5)] },
  staff: { label: 'Magic staff', rows: [mk('Pole', 'line', '0,40 0,-120', null, 7), mk('Gem', 'circle', '0,-130', '#3a7bd5', 6, 14)] },
  hammer: { label: 'Hammer', rows: [mk('Handle', 'line', '0,30 0,-90', null, 8), mk('Head', 'rect', '-24,-95 24,-65', '#8a5a2b', 6)] },
}

const form = reactive({ id: '', name: '', use_for: '', idEdited: false, rows: [] as Row[], angle: 0, grip: '', grip2: '', twoAt: '26,60', twoAngle: null as number | null, elbowL: '', elbowR: '' })
const hand = ref<Hand>('right')
const tab = ref<'basic' | 'shapes'>('basic')
const TABS = [{ id: 'basic', label: 'Basic details' }, { id: 'shapes', label: 'Parts' }] as const
const toRow = (s: PropShape): Row => ({
  name: s.name ?? '', shape: s.shape, pts: s.pts.map(([x, y]) => `${x},${y}`).join(' '), r: s.r ?? 20,
  fill: s.fill ?? '#ffffff', filled: !!s.fill, width: s.width ?? 8,
})
const { isNew, missing, saving, save: saveItem, remove: removeItem } = useLibraryEditor({
  id: () => props.id, base: '/props', form, custom: () => data.value?.custom })
const from = useRoute().query.from // /props/new?from=<id>: the Duplicate button (read here: useRoute only works in setup)
watch(data, (c) => {
  if (!c) return
  const p = c.custom.find((x) => x.id === props.id)
  if (!isNew.value && !p) return
  Object.assign(form, p ? { id: p.id, name: p.name, use_for: p.use_for ?? '', idEdited: true, rows: p.shapes.map(toRow), angle: p.angle ?? 0, grip: p.grip ? p.grip.join(',') : '', grip2: p.two_hands?.grip2 ? p.two_hands.grip2.join(',') : '', twoAt: p.two_hands?.at.join(',') ?? '26,60', twoAngle: p.two_hands?.angle ?? null, elbowL: p.two_hands?.elbow_l?.join(',') ?? '', elbowR: p.two_hands?.elbow_r?.join(',') ?? '' }
    : { id: '', name: '', use_for: '', idEdited: false, rows: STARTER.map((r) => ({ ...r })), angle: 0, grip: '', grip2: '', twoAt: '26,60', twoAngle: null as number | null, elbowL: '', elbowR: '' })
  if (isNew.value && typeof from === 'string') startFrom(from, true)
}, { immediate: true })

/** "x,y x,y" -> points, or an error for the row */
function parse(r: Row): { shape?: PropShape; err?: string } {
  const pts = r.pts.trim().split(/\s+/).filter(Boolean).map((t) => t.split(',').map(Number))
  if (!pts.length || pts.some((p) => p.length !== 2 || p.some((v) => !Number.isFinite(v)))) return { err: 'points as x,y x,y …' }
  const [lo, hi] = { rect: [2, 2], circle: [1, 1], line: [2, 24], poly: [3, 24] }[r.shape]
  if (pts.length < lo || pts.length > hi) return { err: `${SHAPES[r.shape].label.toLowerCase()}: ${SHAPES[r.shape].hint}` }
  if (pts.some((p) => p.some((v) => Math.abs(v) > 300))) return { err: 'keep points within 300 of the hand' }
  return { shape: { name: r.name?.trim() || null, shape: r.shape, pts: pts as [number, number][], r: r.shape === 'circle' ? r.r : null, fill: r.shape !== 'line' && r.filled ? r.fill : null, width: r.width } }
}
const parsed = computed(() => form.rows.map(parse))
// grip: "x,y" (the point of the shapes the hand holds) or empty for 0,0; grip2: where the other hand goes in both hands
const point = (s: string): { v: [number, number] | null; err?: string } => {
  if (!s.trim()) return { v: null }
  const xy = s.split(',').map((t) => Number(t.trim()))
  return xy.length === 2 && xy.every((v) => Number.isFinite(v) && Math.abs(v) <= 300) ? { v: xy as [number, number] } : { v: null, err: 'x,y within 300 of the hand' }
}
const grip = computed(() => point(form.grip)), grip2 = computed(() => point(form.grip2)), twoAt = computed(() => point(form.twoAt)), elbowL = computed(() => point(form.elbowL)), elbowR = computed(() => point(form.elbowR))
/** where the main hand holds it in both hands: from the middle of the shoulders (x to the figure's right, y down) */
const HOLDS = [['High, by the shoulder', '34,10'], ['Chest', '26,40'], ['Waist', '26,60'], ['Low, by the hip', '26,95']]
const holdKey = computed(() => HOLDS.find((h) => h[1] === form.twoAt.replace(/\s/g, ''))?.[1] ?? '')
/** the two-hand hold, saved only when it differs from the defaults */
const twoHands = computed(() => {
  const at = twoAt.value.v ?? [26, 60]
  return at[0] !== 26 || at[1] !== 60 || form.twoAngle !== null || grip2.value.v || elbowL.value.v || elbowR.value.v
    ? { at, angle: form.twoAngle, grip2: grip2.value.v, elbow_l: elbowL.value.v, elbow_r: elbowR.value.v } : null
})
const draft = computed<CustomProp>(() => ({ id: form.id || 'draft', name: form.name, shapes: parsed.value.flatMap((p) => p.shape ?? []),
  angle: form.angle, grip: grip.value.v, two_hands: twoHands.value }))
const previewList = computed(() => [...(data.value?.custom ?? []).filter((p) => p.id !== draft.value.id), draft.value])
const taken = computed(() => isNew.value && data.value?.custom.some((p) => p.id === form.id))
const valid = computed(() => form.name.trim() && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(form.id) && !taken.value && form.rows.length && parsed.value.every((p) => p.shape) && !grip.value.err && !grip2.value.err && !twoAt.value.err)

/** the simple controls: move or resize a shape by editing its points (the points box under "Exact numbers" shows them) */
const num2 = (r: Row) => r.pts.trim().split(/\s+/).filter(Boolean).map((t) => t.split(',').map(Number))
function transform(r: Row, f: (x: number, y: number) => [number, number]) {
  const p = num2(r)
  if (!p.length || p.some((q) => q.length !== 2 || q.some((v) => !Number.isFinite(v)))) return // broken points: fixed under "Exact numbers"
  r.pts = p.map(([x, y]) => f(x, y).map((v) => Math.round(v)).join(',')).join(' ')
}
const nudge = (r: Row, dx: number, dy: number) => transform(r, (x, y) => [x + dx, y + dy])
function resize(r: Row, k: number) {
  const p = num2(r), cx = p.reduce((a, q) => a + q[0], 0) / p.length, cy = p.reduce((a, q) => a + q[1], 0) / p.length
  transform(r, (x, y) => [cx + (x - cx) * k, cy + (y - cy) * k])
  r.r = Math.min(200, Math.max(1, Math.round(r.r * k)))
}
/** length (y) grows or shrinks away from the end nearest the hand, width (x) around the middle */
function stretch(r: Row, kx: number, ky: number) {
  const p = num2(r), cx = p.reduce((a, q) => a + q[0], 0) / p.length, by = Math.max(...p.map((q) => q[1]))
  transform(r, (x, y) => [cx + (x - cx) * kx, by + (y - by) * ky])
}
/** a new prop can start as a copy of one that exists */
function startFrom(id: string, copyName = false) {
  const t = TEMPLATES[id]
  if (t) return void Object.assign(form, { rows: t.rows.map((r) => ({ ...r })), angle: 0, grip: '', grip2: '', twoAt: '26,60', twoAngle: null as number | null, elbowL: '', elbowR: '' })
  const p = data.value?.custom.find((x) => x.id === id)
  if (p) Object.assign(form, { rows: p.shapes.map(toRow), angle: p.angle ?? 0, grip: p.grip ? p.grip.join(',') : '', grip2: p.two_hands?.grip2 ? p.two_hands.grip2.join(',') : '', twoAt: p.two_hands?.at.join(',') ?? '26,60', twoAngle: p.two_hands?.angle ?? null, elbowL: p.two_hands?.elbow_l?.join(',') ?? '', elbowR: p.two_hands?.elbow_r?.join(',') ?? '', use_for: p.use_for ?? '', ...(copyName ? { name: `${p.name} copy`.slice(0, 40) } : {}) })
}
const move = (i: number, d: number) => form.rows.splice(i + d, 0, ...form.rows.splice(i, 1))

function save() {
  const body = { ...draft.value, name: form.name.trim(), use_for: form.use_for.trim() || null }
  return saveItem(() => api.saveProp(body), `Prop “${body.name}” saved`, body.id, (c) => { data.value = c })
}
const remove = () => removeItem(() => api.deleteProp(props.id), 'prop', 'Only possible while nobody holds it and no story uses it in @do.', 'Prop deleted')
const field = 'inset mt-1 block h-10 w-full rounded-md px-4 text-sm text-ink outline-none focus:border-blue'
</script>

<template>
  <div>
    <ErrorCard v-if="error" :message="error" @retry="reload" />
    <div v-else-if="loading" class="skeleton h-96" aria-busy="true" aria-label="Loading prop" />
    <ErrorCard v-else-if="missing" :message="`No custom prop “${id}”.`" @retry="reload" />
    <form v-else @submit.prevent="save">
      <PageHero :title="isNew ? 'New prop' : form.name || id" label="Prop">
        <RouterLink to="/props" class="inline-flex items-center gap-1 underline"><ArrowLeft :size="14" aria-hidden="true" /> All props</RouterLink>
        <template #actions>
          <button class="btn btn-primary" :disabled="!valid || saving">{{ saving ? 'Saving…' : isNew ? 'Create prop' : 'Save prop' }}</button>
        </template>
      </PageHero>
      <div class="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <div class="order-2 min-w-0 space-y-8 lg:order-1">
        <div class="flex gap-1 border-b border-rule" role="tablist" aria-label="Prop parts">
          <button v-for="t in TABS" :key="t.id" type="button" role="tab" :aria-selected="tab === t.id" :aria-controls="`prop-panel-${t.id}`"
            class="relative shrink-0 px-4 py-2.5 text-sm font-semibold" :class="tab === t.id ? 'text-ink' : 'text-muted hover:text-ink'" @click="tab = t.id">
            <span v-if="tab === t.id" class="absolute inset-x-2 -bottom-px h-[3px] rounded-t-sm bg-ink" aria-hidden="true" />
            {{ t.label }}<span v-if="t.id === 'shapes' && parsed.some((p) => p.err)" class="ml-1 text-red-ink" aria-label="needs attention">!</span>
          </button>
        </div>

        <div v-show="tab === 'basic'" id="prop-panel-basic" role="tabpanel" class="space-y-8">
        <div class="space-y-4">
          <label v-if="isNew" class="block text-xs font-semibold text-muted">What are you making? (pick one to start with its shapes)
            <select :class="field" @change="startFrom(($event.target as HTMLSelectElement).value)">
              <option value="">Something else (a stick with a ball)</option>
              <option v-for="(t, k) in TEMPLATES" :key="k" :value="k">A {{ t.label.toLowerCase() }}</option>
              <option v-for="c in data?.custom ?? []" :key="c.id" :value="c.id">A copy of {{ c.name }}</option>
            </select>
          </label>
          <label class="block text-xs font-semibold text-muted">What is it called?
            <input v-model="form.name" required maxlength="40" placeholder="Torch" :class="field" :aria-invalid="!!taken" />
            <span v-if="taken" class="mt-1 block text-red-ink" role="alert">You already have a prop with this name</span>
          </label>
          <label class="block text-xs font-semibold text-muted">When should your story use it? (optional)
            <input v-model="form.use_for" maxlength="200" placeholder="Neptune's weapon: lightning, commanding the sea" :class="field" />
          </label>
        </div>

        <fieldset class="space-y-3">
          <legend class="font-display text-lg font-semibold">How it is held</legend>
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-xs font-semibold text-muted">How is it tilted in the hand? ({{ form.angle }})
              <input v-model.number="form.angle" type="range" min="-180" max="180" step="5" class="mt-3 block w-full" />
              <span class="mt-1 block font-normal">0 holds it upright, 90 holds it flat out in front.</span>
            </label>
            <label class="block text-xs font-semibold text-muted">Where does the hand grip it? (x,y)
              <input v-model="form.grip" spellcheck="false" placeholder="0,0" :class="[field, 'font-mono']" :aria-invalid="!!grip.err" />
              <span v-if="grip.err" class="mt-1 block text-red-ink" role="alert">{{ grip.err }}</span>
            </label>
          </div>
        </fieldset>

        <fieldset class="space-y-3">
          <legend class="font-display text-lg font-semibold">Held in both hands</legend>
          <p class="text-xs text-muted">How a character holds it with two hands (pick “both hands” under the preview). A rifle, a staff and a lightsaber are each held differently.</p>
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-xs font-semibold text-muted">Held at
              <select :class="field" :value="holdKey" @change="form.twoAt = ($event.target as HTMLSelectElement).value || form.twoAt">
                <option v-for="[label, v] in HOLDS" :key="v" :value="v">{{ label }}</option>
                <option value="">Custom (exact numbers below)</option>
              </select>
            </label>
            <label class="block text-xs font-semibold text-muted">Tilt in both hands ({{ form.twoAngle ?? form.angle }})
              <input :value="form.twoAngle ?? form.angle" type="range" min="-180" max="180" step="5" class="mt-3 block w-full" @input="form.twoAngle = +($event.target as HTMLInputElement).value" />
              <span class="mt-1 block font-normal">0 upright, 90 level (a rifle). <button v-if="form.twoAngle !== null" type="button" class="underline" @click="form.twoAngle = null">Same as one hand</button></span>
            </label>
            <label class="block text-xs font-semibold text-muted">Where does the second hand go? (x,y on the prop)
              <input v-model="form.grip2" spellcheck="false" placeholder="0,30" :class="[field, 'font-mono']" :aria-invalid="!!grip2.err" />
              <span v-if="grip2.err" class="mt-1 block text-red-ink" role="alert">{{ grip2.err }}</span>
              <span class="mt-1 block font-normal">Empty: 30 below the main grip. Use the numbers of your shapes, e.g. the barrel of a rifle.</span>
            </label>
            <label class="block text-xs font-semibold text-muted">Exact position of the main hand (x,y)
              <input v-model="form.twoAt" spellcheck="false" :class="[field, 'font-mono']" :aria-invalid="!!twoAt.err" />
              <span v-if="twoAt.err" class="mt-1 block text-red-ink" role="alert">{{ twoAt.err }}</span>
            </label>
          </div>
        </fieldset>

        <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-xs font-semibold text-muted sm:col-span-2">Short name used in story files (made from the name)
              <input v-model="form.id" required :readonly="!isNew" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="torch"
                :class="[field, !isNew && 'opacity-70']" @input="form.idEdited = true" />
            </label>
        </div>
        </div>

        <div v-show="tab === 'shapes'" id="prop-panel-shapes" role="tabpanel" class="space-y-8">
        <fieldset class="space-y-3">
          <legend class="font-display text-lg font-semibold">Build it from parts</legend>
          <p class="text-xs text-muted">Add parts and move them until it looks right in the preview. Shapes lower in the list sit in front.</p>
          <div v-for="(r, i) in form.rows" :key="i" class="inset space-y-3 rounded-md p-3">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <input v-model="r.name" maxlength="30" :placeholder="`${SHAPES[r.shape].label} ${i + 1}`" aria-label="Name of this part" class="inset h-11 w-40 rounded-md px-3 text-sm font-semibold text-ink outline-none focus:border-blue" />
              <div class="flex gap-1" role="group" :aria-label="`Move ${SHAPES[r.shape].label} ${i + 1}`">
                <button type="button" class="btn btn-secondary size-11 justify-center p-0" title="Away from the body" aria-label="Move away from the body" @click="nudge(r, 10, 0)"><ArrowRight :size="16" aria-hidden="true" /></button>
                <button type="button" class="btn btn-secondary size-11 justify-center p-0" title="Toward the body" aria-label="Move toward the body" @click="nudge(r, -10, 0)"><ArrowLeft :size="16" aria-hidden="true" /></button>
                <button type="button" class="btn btn-secondary size-11 justify-center p-0" title="Up" aria-label="Move up" @click="nudge(r, 0, -10)"><ArrowUp :size="16" aria-hidden="true" /></button>
                <button type="button" class="btn btn-secondary size-11 justify-center p-0" title="Down" aria-label="Move down" @click="nudge(r, 0, 10)"><ArrowDown :size="16" aria-hidden="true" /></button>
              </div>
              <div class="flex gap-1" role="group" :aria-label="`Resize ${SHAPES[r.shape].label} ${i + 1}`">
                <button type="button" class="btn btn-secondary size-11 justify-center p-0" title="Bigger" aria-label="Bigger" @click="resize(r, 1.2)"><ZoomIn :size="16" aria-hidden="true" /></button>
                <button type="button" class="btn btn-secondary size-11 justify-center p-0" title="Smaller" aria-label="Smaller" @click="resize(r, 1 / 1.2)"><ZoomOut :size="16" aria-hidden="true" /></button>
              </div>
              <div v-if="r.shape !== 'circle'" class="flex gap-1" role="group" :aria-label="`Stretch ${SHAPES[r.shape].label} ${i + 1}`">
                <button type="button" class="btn btn-secondary h-11" @click="stretch(r, 1, 1.2)">Longer</button>
                <button type="button" class="btn btn-secondary h-11" @click="stretch(r, 1, 1 / 1.2)">Shorter</button>
                <button type="button" class="btn btn-secondary h-11" @click="stretch(r, 1.2, 1)">Wider</button>
                <button type="button" class="btn btn-secondary h-11" @click="stretch(r, 1 / 1.2, 1)">Narrower</button>
              </div>
              <div class="flex gap-1" role="group" :aria-label="`Order of ${SHAPES[r.shape].label} ${i + 1}`">
                <button type="button" class="btn btn-secondary size-11 justify-center p-0" :disabled="i === form.rows.length - 1" title="Bring to the front" aria-label="Bring to the front" @click="move(i, 1)"><ChevronDown :size="16" aria-hidden="true" /></button>
                <button type="button" class="btn btn-secondary size-11 justify-center p-0" :disabled="i === 0" title="Send to the back" aria-label="Send to the back" @click="move(i, -1)"><ChevronUp :size="16" aria-hidden="true" /></button>
              </div>
              <button type="button" class="btn btn-secondary ml-auto size-11 justify-center p-0" title="Remove this shape" :aria-label="`Remove shape ${i + 1}`" @click="form.rows.splice(i, 1)"><Trash2 :size="16" aria-hidden="true" /></button>
            </div>
            <div v-if="r.shape !== 'line'" class="flex flex-wrap items-center gap-4">
              <label class="flex items-center gap-2 text-sm"><input v-model="r.filled" type="checkbox" class="size-4" /> Colour it in</label>
              <input v-if="r.filled" v-model="r.fill" type="color" :aria-label="`Colour of shape ${i + 1}`" class="h-11 w-14 cursor-pointer rounded-md" />
            </div>
            <label class="block max-w-xs text-xs font-semibold text-muted">{{ r.shape === 'line' ? 'Thickness' : 'Outline thickness' }} ({{ r.width }})
              <input v-model.number="r.width" type="range" min="0" max="24" class="mt-2 block w-full" />
            </label>
            <p v-if="parsed[i].err" class="text-xs text-red-ink" role="alert">This shape doesn't work yet. Open “Exact numbers” below: {{ parsed[i].err }}</p>
            <details :open="!!parsed[i].err || undefined">
              <summary class="cursor-pointer text-xs text-muted">Exact numbers</summary>
              <div class="mt-2 grid gap-3 sm:grid-cols-2">
                <label class="block text-xs font-semibold text-muted">Kind of shape
                  <select v-model="r.shape" :class="field">
                    <option v-for="(s, k) in SHAPES" :key="k" :value="k">{{ s.label }}</option>
                  </select>
                </label>
                <label class="block text-xs font-semibold text-muted">Points ({{ SHAPES[r.shape].hint }}; the hand is 0,0)
                  <input v-model="r.pts" spellcheck="false" :class="[field, 'font-mono']" :aria-invalid="!!parsed[i].err" />
                </label>
                <label v-if="r.shape === 'circle'" class="block text-xs font-semibold text-muted">Radius
                  <input v-model.number="r.r" type="number" min="1" max="200" :class="field" />
                </label>
              </div>
            </details>
          </div>
          <div class="flex flex-wrap gap-2">
            <button v-for="p in PARTS" :key="p.label" type="button" class="btn btn-secondary" @click="form.rows.push({ ...p.row })"><Plus :size="16" aria-hidden="true" /> {{ p.label }}</button>
          </div>
          <p class="text-xs text-muted">Add a part, then use the arrows to move it or the colour box to change its colour.</p>
        </fieldset>

        </div>

        <details v-if="!isNew">
          <summary class="cursor-pointer text-sm text-muted">More</summary>
          <button type="button" class="btn btn-secondary mt-3 text-red-ink" @click="remove"><Trash2 :size="16" aria-hidden="true" /> Delete prop</button>
        </details>
      </div>

      <aside class="order-1 space-y-3 lg:sticky lg:top-6 lg:order-2">
        <PropPreview :kind="draft.id" :custom="previewList" :hand="hand" :edit="true" :label="`Preview: stickman holding ${form.name || 'the prop'}`" class="h-96"
          @main="(x, y) => (form.twoAt = `${x},${y}`)" @second="(x, y) => (form.grip2 = `${x},${y}`)"
          @elbow="(side, x, y) => (side === 'l' ? (form.elbowL = `${x},${y}`) : (form.elbowR = `${x},${y}`))" />
        <p v-if="hand === 'both'" class="text-center text-xs text-muted">
          Drag the big dots to place the hands and the small dots to bend the elbows. The arms stretch to reach.
          <button v-if="form.elbowL || form.elbowR" type="button" class="underline" @click="form.elbowL = form.elbowR = ''">Reset elbows</button>
        </p>
        <div class="flex justify-center gap-2" role="group" aria-label="Preview hand">
          <button v-for="h in ALL_HANDS" :key="h" type="button" class="btn" :class="hand === h ? 'btn-primary' : 'btn-secondary'" :aria-pressed="hand === h" @click="hand = h">{{ h === 'both' ? 'both hands' : `${h} hand` }}</button>
        </div>
      </aside>
      </div>
    </form>
  </div>
</template>

<style scoped>
/* step number: a small ink tab, like a numbered X-sheet column */
.step-no {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: var(--radius-sm);
  background: var(--color-ink);
  color: var(--on-ink);
  font-size: 0.8125rem;
  font-weight: 700;
}
</style>
