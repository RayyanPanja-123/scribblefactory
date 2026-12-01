<script setup lang="ts">
// Stage Builder: drag a set from the drawer, drop cast on its floor, drag them about, aim the shot camera. The panel
// shows the story.md lines this shot writes (@cam, @at, @crowd); the shot strip that saves them comes next.
import { computed, ref } from 'vue'
import { api } from '../api/client'
import StageCanvas from '../components/StageCanvas.vue'
import LibraryDrawer from '../components/stage/LibraryDrawer.vue'
import { useApi } from '../composables/useApi'
import { allCreatures } from '../lib/creatures'
import { ANGLES, atLine, camLine, clampToStage, crowded, type Facing, type StageActor, type View } from '../lib/stage3d'
import { DRAG_TYPE, drawerItems, type DrawerItem } from '../lib/stageDrawer'

const props = defineProps<{ slug: string }>()
const { data: sets } = useApi(() => api.sets())
const { data: objectData } = useApi(() => api.objects())
const { data: series } = useApi(() => api.seriesDetail(props.slug))
const { data: creatures } = useApi(() => api.creatures())
const { data: propCat } = useApi(() => api.props())
const items = computed(() => drawerItems({ sets: sets.value, cast: series.value?.series.cast, creatures: allCreatures(creatures.value), props: propCat.value?.custom, objects: objectData.value?.objects }))

const setId = ref<string | null>(null)
const preset = ref<string | null>('wide')
const view = ref<View>(structuredClone(ANGLES.wide))
const scout = ref(false)
const landscape = ref(false)
const placed = ref<StageActor[]>([])
const crowds = ref<{ mood: string; n: number }[]>([])
const selected = ref<string | null>(null)
const canvas = ref<InstanceType<typeof StageCanvas>>()

const shown = computed(() => placed.value.map((a) => (a.id === selected.value ? { ...a, color: '#2f6fb4' } : a)))
const warn = computed(() => crowded(placed.value))
const ids = computed(() => new Set((series.value?.series.cast ?? []).map((c) => c.id)))

function usePreset(a: string) { preset.value = a; view.value = structuredClone(ANGLES[a]); scout.value = false }
function aimFromHere() { const v = canvas.value?.current(); if (v) { view.value = structuredClone(v); preset.value = null; scout.value = false } }
function setFov(e: Event) { view.value = { ...view.value, fov: +(e.target as HTMLInputElement).value }; preset.value = null }

function put(id: string, x: number, z: number) {
  const at = clampToStage(x, z), i = placed.value.findIndex((a) => a.id === id)
  if (i < 0) placed.value.push({ id, ...at, facing: 'camera' })
  else placed.value[i] = { ...placed.value[i], ...at }
  selected.value = id
}
function pick(it: DrawerItem) {
  if (it.kind === 'set') setId.value = it.id
  else if (it.kind === 'cast' && !placed.value.some((a) => a.id === it.id)) put(it.id, 0, 0)
  else if (it.kind === 'crowd') crowds.value.push({ mood: it.id, n: 8 })
}
let moving: string | null = null
function floor(kind: string, pt: { x: number; z: number } | null, ev: PointerEvent | DragEvent) {
  if (kind === 'drop') {
    const raw = (ev as DragEvent).dataTransfer?.getData(DRAG_TYPE)
    if (!raw) return
    const it: DrawerItem = JSON.parse(raw)
    if (it.kind === 'cast' && pt) put(it.id, pt.x, pt.z)
    else pick(it)
  } else if (scout.value || !pt) return
  else if (kind === 'down') { // grab the nearest placed actor within reach
    const near = placed.value.filter((a) => Math.hypot(a.x - pt.x, a.z - pt.z) < 0.45).sort((a, b) => Math.hypot(a.x - pt.x, a.z - pt.z) - Math.hypot(b.x - pt.x, b.z - pt.z))[0]
    moving = near?.id ?? null
    selected.value = moving
  } else if (kind === 'move' && moving && (ev as PointerEvent).buttons) put(moving, pt.x, pt.z)
  else if (kind === 'up') moving = null
}
function face(f: Facing) { const a = placed.value.find((x) => x.id === selected.value); if (a) a.facing = f }
function remove() { placed.value = placed.value.filter((a) => a.id !== selected.value); selected.value = null }

const story = computed(() => [
  camLine(preset.value ?? view.value),
  ...placed.value.filter((a) => ids.value.has(a.id)).map(atLine),
  ...crowds.value.map((c) => `@crowd ${c.mood} ${c.n}`),
].join('\n'))
const copy = () => navigator.clipboard?.writeText(story.value)
</script>

<template>
  <div class="mx-auto grid h-[calc(100vh-2rem)] max-w-6xl gap-4 p-4 md:grid-cols-[16rem_1fr_18rem]">
    <LibraryDrawer :items="items" :custom="sets?.custom ?? []" :objects="objectData?.objects ?? []" @pick="pick" />
    <StageCanvas ref="canvas" :set-id="setId" :custom="sets?.custom ?? []" :objects="objectData?.objects ?? []" :actors="shown"
      :view="view" :scout="scout" :landscape="landscape" class="max-h-[85vh] justify-self-center" @floor="floor" />
    <div class="flex min-h-0 flex-col gap-3 overflow-y-auto text-sm">
      <section class="flex flex-col gap-2">
        <h2 class="text-xs font-semibold uppercase tracking-wide opacity-70">Camera</h2>
        <div class="flex flex-wrap gap-1">
          <button v-for="(_, a) in ANGLES" :key="a" class="btn text-xs" :class="preset === a ? 'btn-primary' : ''" @click="usePreset(a)">{{ a.replace('_', ' ') }}</button>
        </div>
        <label>Field of view {{ Math.round(view.fov) }}°<input type="range" min="20" max="90" :value="view.fov" class="w-full" @input="setFov" /></label>
        <label class="flex items-center gap-2"><input v-model="scout" type="checkbox" /> Scout view (drag turns, wheel zooms)</label>
        <button class="btn" :disabled="!scout" @click="aimFromHere">Aim shot camera from here</button>
        <label class="flex items-center gap-2"><input v-model="landscape" type="checkbox" /> 16:9 frame</label>
      </section>
      <section class="flex flex-col gap-2">
        <h2 class="text-xs font-semibold uppercase tracking-wide opacity-70">On stage</h2>
        <p v-if="!placed.length && !crowds.length" class="opacity-70">Drag cast from the drawer onto the floor.</p>
        <div v-if="selected" class="flex flex-wrap items-center gap-1">
          <b class="mr-1">{{ selected }}</b>
          <button v-for="f in (['left', 'camera', 'right'] as const)" :key="f" class="btn text-xs" @click="face(f)">{{ f }}</button>
          <button class="btn text-xs" @click="remove">Remove</button>
        </div>
        <div v-for="(c, i) in crowds" :key="i" class="flex items-center gap-2">
          {{ c.mood }} crowd <input v-model.number="c.n" type="number" min="1" max="12" class="input w-16" />
          <button class="btn text-xs" @click="crowds.splice(i, 1)">Remove</button>
        </div>
        <p v-if="warn.length" class="text-red-ink" role="alert">{{ warn.join(', ') }} stand too close (keep 0.8 apart).</p>
      </section>
      <section class="flex flex-col gap-2">
        <h2 class="text-xs font-semibold uppercase tracking-wide opacity-70">Writes</h2>
        <pre class="well overflow-x-auto rounded-md p-2 text-xs">{{ story }}</pre>
        <button class="btn" @click="copy">Copy</button>
      </section>
    </div>
  </div>
</template>
