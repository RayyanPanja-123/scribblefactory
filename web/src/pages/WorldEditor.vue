<script setup lang="ts">
import PageSkeleton from '../components/PageSkeleton.vue'
import { Plus, Trash2, X } from 'lucide-vue-next'
import { computed, reactive, watch } from 'vue'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import PageHero from '../components/PageHero.vue'
import SoundRows from '../components/SoundRows.vue'
import WorldMap from '../components/WorldMap.vue'
import { useLibraryEditor } from '../composables/libraryEditor'
import { useApi } from '../composables/useApi'
import { LANDMARK_SHAPES, SURFACES, formatVia, landmarkColor, parseVia, setLabel, type Landmark, type World } from '../lib/worlds'

// Create (/worlds/new) or edit one world: which sets are its places and where they stand on the map, the routes between
// them (what `@go <place> via <route>` follows) and landmarks (JSON). The map beside the form is drawn from the form as you
// type. The server (schema World) has the final say: places 20+ units apart, landmarks 9+ from a place centre, each set once.
const props = defineProps<{ id: string }>()
const { data, error, loading, reload } = useApi(async () => {
  const [worlds, sets] = await Promise.all([api.worlds(), api.sets()])
  return { worlds: worlds.worlds, sets }
})

type PlaceRow = { set: string; x: number; z: number; heading: number }
type RouteRow = { id: string; start: string; end: string; surface: keyof typeof SURFACES; width: number; via: string }
type LandmarkRow = { shape: Landmark['shape']; x: number; y: number; z: number; size: number[]; color: string }
const form = reactive({ id: '', name: '', use_for: '', idEdited: false, places: [] as PlaceRow[], routes: [] as RouteRow[], landmarks: [] as LandmarkRow[], high: [] as { sound: string; volume: number }[] })

const setNames = computed(() => Object.fromEntries((data.value?.sets.custom ?? []).map((s) => [s.id, s.name])))
const setOptions = computed(() => [...(data.value?.sets.builtin ?? []).map((b) => b.id), ...(data.value?.sets.custom ?? []).map((c) => c.id)]
  .map((id) => ({ id, label: setLabel(id, setNames.value) })))

const load = (w: World) => Object.assign(form, {
  id: w.id, idEdited: true, name: w.name, use_for: w.use_for ?? '',
  places: w.places.map((p) => ({ set: p.set, x: p.at[0], z: p.at[1], heading: p.heading })),
  routes: (w.routes ?? []).map((r) => ({ id: r.id, start: r.start, end: r.end, surface: r.surface, width: r.width, via: formatVia(r.via) })),
  high: (w.high_ambience ?? []).map((a) => ({ ...a })),
  landmarks: (w.landmarks ?? []).map((l) => ({ shape: l.shape, x: l.at[0], y: l.at[1], z: l.at[2], size: [...l.size], color: l.color })) })
const { isNew, missing, saving, save: saveItem, remove: removeItem } = useLibraryEditor({
  id: () => props.id, base: '/worlds', form, custom: () => data.value?.worlds })
watch(data, (d) => {
  if (!d || isNew.value) return
  const w = d.worlds.find((x) => x.id === props.id)
  if (w) load(w)
}, { immediate: true })

function movePlace(set: string, x: number, z: number) { // dragged on the map
  const p = form.places.find((q) => q.set === set)
  if (p) { p.x = x; p.z = z }
}
function moveLandmark(i: number, x: number, z: number) {
  const l = form.landmarks[i]
  if (l) { l.x = x; l.z = z }
}
const unusedSet = () => setOptions.value.find((o) => !form.places.some((p) => p.set === o.id))?.id
function addPlace() {
  const set = unusedSet()
  if (!set) return
  const last = form.places.at(-1)
  form.places.push({ set, x: last ? last.x + 40 : 0, z: last?.z ?? 0, heading: 0 })
}
const addLandmark = () => {
  const last = form.places.at(-1), s = LANDMARK_SHAPES.mountain
  form.landmarks.push({ shape: 'mountain', x: (last?.x ?? 0) + 20, y: 0, z: (last?.z ?? 0) - 60, size: [...s.start], color: landmarkColor.mountain })
}
function setShape(l: LandmarkRow) { // a new shape needs its own number of sizes (and, if the colour was the old default, its own colour)
  const old = Object.entries(landmarkColor).some(([, c]) => c === l.color)
  l.size = [...LANDMARK_SHAPES[l.shape].start]
  if (old) l.color = landmarkColor[l.shape]
}
const addRoute = () => form.routes.push({ id: '', start: form.places[0]?.set ?? '', end: form.places[1]?.set ?? '', surface: 'road', width: 3, via: '' })
const dropPlace = (i: number) => { const s = form.places[i].set; form.places.splice(i, 1); form.routes = form.routes.filter((r) => r.start !== s && r.end !== s) } // its routes go with it

const parsed = computed<{ value?: World; err?: string }>(() => {
  const landmarks: Landmark[] = form.landmarks.map((l) => ({ shape: l.shape, at: [l.x, l.y, l.z], size: l.size, color: l.color }))
  const routes = []
  for (const r of form.routes) {
    const v = parseVia(r.via)
    if (v.err) return { err: `Route ${r.id || '?'}: ${v.err}` }
    routes.push({ id: r.id, start: r.start, end: r.end, via: v.via!, surface: r.surface, width: r.width })
  }
  return { value: { id: form.id || 'draft', name: form.name.trim(), use_for: form.use_for.trim() || null,
    places: form.places.map((p) => ({ set: p.set, at: [p.x, p.z] as [number, number], heading: p.heading })), landmarks, routes,
    ...(form.high.length ? { high_ambience: form.high } : {}) } }
})
const taken = computed(() => isNew.value && data.value?.worlds.some((w) => w.id === form.id))
const dupes = computed(() => form.places.some((p, i) => form.places.findIndex((q) => q.set === p.set) !== i))
const valid = computed(() => form.name.trim() && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(form.id) && !taken.value && form.places.length && !dupes.value && parsed.value.value)

function save() {
  const w = parsed.value.value
  if (w) return saveItem(() => api.saveWorld(w), `World “${w.name}” saved`, w.id, (c) => { data.value = { ...data.value!, worlds: c.worlds } })
}
const remove = () => removeItem(() => api.deleteWorld(props.id), 'world', 'Stories that @go between its places stop working.', 'World deleted')
const field = 'inset mt-1 block h-10 w-full rounded-md px-3 text-sm text-ink outline-none focus:border-blue'
</script>

<template>
  <div>
    <ErrorCard v-if="error" :message="error" @retry="reload" />
    <PageSkeleton v-else-if="loading" kind="editor" label="Loading world" />
    <ErrorCard v-else-if="missing" :message="`No world “${id}”.`" @retry="reload" />
    <form v-else @submit.prevent="save">
      <PageHero :title="isNew ? 'New world' : form.name || id" label="World" :back="{ to: '/worlds', label: 'All worlds' }">
        <template #actions>
          <button class="btn btn-primary" :disabled="!valid || saving">{{ saving ? 'Saving…' : isNew ? 'Create world' : 'Save world' }}</button>
        </template>
      </PageHero>
      <div class="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div class="order-2 min-w-0 space-y-8 lg:order-1">
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-xs font-semibold text-muted">Name
              <input v-model="form.name" required maxlength="40" placeholder="The Roman Empire" :class="field" />
            </label>
            <label class="block text-xs font-semibold text-muted">Id (the world's name in the library)
              <input v-model="form.id" required :readonly="!isNew" pattern="[a-z0-9]+(-[a-z0-9]+)*" :class="[field, !isNew && 'opacity-70']" :aria-invalid="!!taken" @input="form.idEdited = true" />
              <span v-if="taken" class="mt-1 block text-red-ink" role="alert">“{{ form.id }}” is already taken</span>
            </label>
            <label class="block text-xs font-semibold text-muted sm:col-span-2">Use for (tells the story AI when to use it)
              <input v-model="form.use_for" maxlength="200" placeholder="journeys between the three cities" :class="field" />
            </label>
          </div>

          <fieldset class="space-y-3">
            <legend class="text-xs font-semibold text-muted">Places: a set each, x right, z toward the camera (20+ units apart)</legend>
            <div v-for="(p, i) in form.places" :key="i" class="flex flex-wrap items-end gap-2">
              <label class="min-w-40 flex-1 text-xs text-muted">Set
                <select v-model="p.set" :class="field"><option v-for="o in setOptions" :key="o.id" :value="o.id">{{ o.label }}</option></select>
              </label>
              <label class="w-20 text-xs text-muted">x<input v-model.number="p.x" type="number" step="1" :class="field" /></label>
              <label class="w-20 text-xs text-muted">z<input v-model.number="p.z" type="number" step="1" :class="field" /></label>
              <label class="w-24 text-xs text-muted">Heading °<input v-model.number="p.heading" type="number" min="-180" max="180" step="15" :class="field" /></label>
              <button type="button" class="round-btn" :aria-label="`Remove ${setLabel(p.set, setNames)}`" @click="dropPlace(i)"><X :size="16" aria-hidden="true" /></button>
            </div>
            <p v-if="dupes" class="text-sm text-red-ink" role="alert">A set can be one place only.</p>
            <button type="button" class="btn btn-secondary" :disabled="!unusedSet()" @click="addPlace"><Plus :size="16" aria-hidden="true" /> Add place</button>
          </fieldset>

          <fieldset class="space-y-3">
            <legend class="text-xs font-semibold text-muted">Routes: what <code>@go &lt;place&gt; via &lt;route&gt;</code> follows. Bends are “x, z; x, z”</legend>
            <div v-for="(r, i) in form.routes" :key="i" class="flex flex-wrap items-end gap-2">
              <label class="w-32 text-xs text-muted">Id<input v-model="r.id" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="high-road" :class="field" /></label>
              <label class="min-w-32 flex-1 text-xs text-muted">From
                <select v-model="r.start" :class="field"><option v-for="p in form.places" :key="p.set" :value="p.set">{{ setLabel(p.set, setNames) }}</option></select>
              </label>
              <label class="min-w-32 flex-1 text-xs text-muted">To
                <select v-model="r.end" :class="field"><option v-for="p in form.places" :key="p.set" :value="p.set">{{ setLabel(p.set, setNames) }}</option></select>
              </label>
              <label class="w-24 text-xs text-muted">Surface
                <select v-model="r.surface" :class="field"><option v-for="(_, s) in SURFACES" :key="s" :value="s">{{ s }}</option></select>
              </label>
              <label class="w-20 text-xs text-muted">Width<input v-model.number="r.width" type="number" min="1" max="30" step="0.5" :class="field" /></label>
              <label class="min-w-40 flex-[2] text-xs text-muted">Bends<input v-model="r.via" placeholder="20, 15; 40, 10" :class="field" /></label>
              <button type="button" class="round-btn" :aria-label="`Remove route ${r.id}`" @click="form.routes.splice(i, 1)"><X :size="16" aria-hidden="true" /></button>
            </div>
            <button type="button" class="btn btn-secondary" :disabled="form.places.length < 2" @click="addRoute"><Plus :size="16" aria-hidden="true" /> Add route</button>
          </fieldset>

          <fieldset class="space-y-3">
            <legend class="text-xs font-semibold text-muted">Landmarks: scenery that belongs to the map, not to a place. Keep 9+ units from every place's centre; y 0 is the ground</legend>
            <div v-for="(l, i) in form.landmarks" :key="i" class="flex flex-wrap items-end gap-2">
              <label class="w-44 text-xs text-muted">Shape
                <select v-model="l.shape" :class="field" @change="setShape(l)"><option v-for="(s, k) in LANDMARK_SHAPES" :key="k" :value="k">{{ s.label }}</option></select>
              </label>
              <label class="w-20 text-xs text-muted">x<input v-model.number="l.x" type="number" step="1" :class="field" /></label>
              <label class="w-20 text-xs text-muted">y<input v-model.number="l.y" type="number" step="1" :class="field" /></label>
              <label class="w-20 text-xs text-muted">z<input v-model.number="l.z" type="number" step="1" :class="field" /></label>
              <label v-for="(name, j) in LANDMARK_SHAPES[l.shape].size" :key="`${l.shape}${j}`" class="w-24 text-xs text-muted">{{ name }}
                <input v-model.number="l.size[j]" type="number" min="0" max="300" step="any" :class="field" /></label>
              <label class="text-xs text-muted">Colour<input v-model="l.color" type="color" class="mt-1 block h-10 w-14 cursor-pointer rounded-md" /></label>
              <button type="button" class="round-btn" :aria-label="`Remove ${LANDMARK_SHAPES[l.shape].label}`" @click="form.landmarks.splice(i, 1)"><X :size="16" aria-hidden="true" /></button>
            </div>
            <button type="button" class="btn btn-secondary" @click="addLandmark"><Plus :size="16" aria-hidden="true" /> Add landmark</button>
          </fieldset>
          <p v-if="parsed.err" class="text-sm text-red-ink" role="alert">{{ parsed.err }}</p>

          <details :open="form.high.length > 0 || undefined">
            <summary class="cursor-pointer text-sm text-muted">Sounds: wind from the sky</summary>
            <p class="mt-2 text-xs text-muted">Silent on the ground, growing as the camera climbs (a bird's-eye shot, a map hop). The places' own ambience is heard by distance from the camera: close and loud on the ground, a far-off murmur from above.</p>
            <div class="mt-3"><SoundRows v-model="form.high" :max="3" add-label="Add wind sound" empty="None: the sky is silent apart from the places' ambience." /></div>
          </details>

          <details v-if="!isNew">
            <summary class="cursor-pointer text-sm text-muted">More</summary>
            <button type="button" class="btn btn-secondary mt-3 text-red-ink" @click="remove"><Trash2 :size="16" aria-hidden="true" /> Delete world</button>
          </details>
        </div>
        <aside class="order-1 lg:sticky lg:top-6 lg:order-2">
          <div class="aspect-square w-full"><WorldMap v-if="parsed.value" :world="parsed.value" :names="setNames" editable @move="movePlace" @move-landmark="moveLandmark" /></div>
          <p class="mt-2 text-xs text-muted">Drag a place or a landmark to move it.</p>
        </aside>
      </div>
    </form>
  </div>
</template>
