<script setup lang="ts">
import PageSkeleton from '../components/PageSkeleton.vue'
import { Plus, Trash2 } from 'lucide-vue-next'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import ItemPreview from '../components/ItemPreview.vue'
import PageHero from '../components/PageHero.vue'
import { useLibraryEditor } from '../composables/libraryEditor'
import { useApi } from '../composables/useApi'
import { ANCHORS, ANIMS, CAPABILITIES, CARRY_MODES, CATEGORIES, DRAWINGS, LAYERS, PIECES, RESERVED_STATES, blankObject, type AnimKind, type ObjectPiece, type WorldObject } from '../lib/objects'

// Create (/objects/new, ?look=card for a drawn one) or edit one World Item: built from 3D pieces, or a drawn ink card
// with states, animation and interactions. The server has the final say.
const props = defineProps<{ id: string }>()
const { data, error, loading, reload } = useApi(() => api.objects())
const look = useRoute().query.look
const form = reactive<WorldObject & { idEdited: boolean }>({ ...blankObject(look === 'card' ? 'card' : 'pieces'), idEdited: false })
type Tab = 'look' | 'pictures' | 'anim' | 'inter'
const tab = ref<Tab>('look')
const statesText = ref('')
const thumbs = reactive<Record<string, string>>({}) // preview URLs of picked files
const pending = reactive<Record<string, File>>({}) // pictures picked but not uploaded yet: they go up after the item is saved
const previewState = ref<string | null>(null)
const isCard = computed(() => form.look === 'card')
const tabs = computed<{ id: Tab; label: string }[]>(() => [{ id: 'look', label: 'Look & states' }, ...(form.draw ? [] : [{ id: 'pictures' as Tab, label: 'Pictures' }]),
  { id: 'anim', label: 'Animation' }, { id: 'inter', label: 'Interactions' }])
watch(tabs, (t) => { if (!t.some((x) => x.id === tab.value)) tab.value = 'look' })
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x))
const { isNew, missing, saving, save: saveItem, remove: removeItem } = useLibraryEditor({
  id: () => props.id, base: '/objects', form, custom: () => data.value?.objects })
/** replace the whole form (fields a card has and a pieces item hasn't must not linger) */
function load(o: WorldObject, idEdited: boolean) {
  for (const k of Object.keys(form)) delete (form as Record<string, unknown>)[k]
  Object.assign(form, copy(o), { idEdited })
  form.anims?.forEach((a) => { a.when ??= [] }) // a multiple select needs a list
  statesText.value = (o.states ?? []).join(', ')
  previewState.value = null
  for (const k of Object.keys(pending)) delete pending[k]
}
watch(data, (c) => {
  if (!c || isNew.value) return
  const o = c.objects.find((x) => x.id === props.id)
  if (o) load(o, true)
}, { immediate: true })
function setLook(next: 'pieces' | 'card') { const { id, name, category, capabilities, carry_mode, idEdited } = form; load({ ...blankObject(next), id, name, category, capabilities, carry_mode }, idEdited) }
function addPiece(shape: ObjectPiece['shape']) { form.pieces.push(copy(PIECES[shape].start)) }
function addAnim(kind: AnimKind) { (form.anims ??= []).push(copy(ANIMS[kind].start)) }
const states = computed(() => statesText.value.split(',').map((s) => s.trim()).filter(Boolean))
const badStates = computed(() => states.value.filter((s) => RESERVED_STATES.includes(s) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s)))
const taken = computed(() => isNew.value && !!data.value?.objects.some((x) => x.id === form.id))
const valid = computed(() => !!form.name.trim() && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(form.id) && !taken.value
  && (isCard.value ? (!!form.draw || !!item.value.shapes?.length) && !badStates.value.length : form.pieces.length > 0))
type Pic = { shape: 'image'; pts: number[][]; src: string; when: string[] | null }
const pics = computed(() => (form.shapes ?? []) as Pic[])
const picOf = (s: string) => pics.value.find((x) => x.when?.[0] === s)
/** a picture for a state: stretched 1024 px wide on the card, its own height, standing on the base point */
async function pick(state: string, file: File | undefined) {
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[file?.type ?? '']
  if (!file || !ext) return
  const bmp = await createImageBitmap(file), h = Math.min(1000, Math.round(1024 * bmp.height / bmp.width))
  const pic: Pic = { shape: 'image', pts: [[-512, -h], [512, 0]], src: `${state}.${ext}`, when: [state] }
  form.shapes = [...pics.value.filter((x) => x.when?.[0] !== state), pic]
  pending[state] = file
  thumbs[state] = URL.createObjectURL(file)
}
/** a picture's centre (x across, y up, canvas px from the base point) and width; its height keeps the picture's shape */
const spot = (p: Pic) => ({ x: (p.pts[0][0] + p.pts[1][0]) / 2, y: -(p.pts[0][1] + p.pts[1][1]) / 2, w: p.pts[1][0] - p.pts[0][0] })
function place(p: Pic, k: 'x' | 'y' | 'w', v: number) {
  if (!Number.isFinite(v) || (k === 'w' && v < 1)) return
  const a = (p.pts[1][1] - p.pts[0][1]) / (p.pts[1][0] - p.pts[0][0]), o = { ...spot(p), [k]: v }, h = o.w * a
  p.pts = [[o.x - o.w / 2, -o.y - h / 2], [o.x + o.w / 2, -o.y + h / 2]]
}
const shown = computed(() => previewState.value ?? states.value[0] ?? '') // the state the preview draws
const over = ref('') // the state a file is being dragged over
function drop(state: string, e: DragEvent) { over.value = ''; pick(state, e.dataTransfer?.files[0]) }
const local = computed(() => Object.fromEntries(pics.value.filter((x) => x.when && thumbs[x.when[0]]).map((x) => [x.src, thumbs[x.when![0]]]))) // picked files the preview draws before they are uploaded
const unpick = (state: string) => { form.shapes = pics.value.filter((x) => x.when?.[0] !== state); delete pending[state]; delete thumbs[state] }
async function upload() { // after a save: the picked pictures go up
  for (const [state, file] of Object.entries(pending)) { const src = picOf(state)?.src; if (src) await api.putObjectImage(form.id, src, file); delete pending[state] }
}
/** what is saved: a card's states from the text box, and anim `when`s that name a state it still has */
const item = computed<WorldObject>(() => {
  const { idEdited: _, ...o } = copy(form)
  return isCard.value
    ? { ...o, name: o.name.trim(), draw: o.draw || null, shapes: (o.shapes as Pic[] | undefined)?.filter((s) => (s.when ?? []).every((w) => states.value.includes(w))), states: states.value, anims: (o.anims ?? []).map((a) => ({ ...a, when: a.when?.filter((w) => states.value.includes(w)).length ? a.when.filter((w) => states.value.includes(w)) : null })) }
    : { ...o, name: o.name.trim() }
})
const save = () => saveItem(async () => { const c = await api.saveObject(item.value); await upload(); return c }, `World Item “${form.name}” saved`, form.id, (c) => { data.value = c })
const remove = () => removeItem(() => api.deleteObject(props.id), 'item', 'This removes the reusable definition. Set placements must be removed first.', 'World Item deleted')
const field = 'inset mt-1 block h-10 w-full rounded-md px-3 text-sm text-ink outline-none focus:border-blue'
const num = 'inset mt-1 block h-9 w-full rounded-md px-2 text-sm text-ink outline-none focus:border-blue num'
</script>

<template>
  <div>
    <ErrorCard v-if="error" :message="error" @retry="reload" />
    <PageSkeleton v-else-if="loading" kind="editor" label="Loading World Item" />
    <ErrorCard v-else-if="missing" :message="`No World Item “${id}”.`" @retry="reload" />
    <form v-else @submit.prevent="save">
      <PageHero :title="isNew ? `New ${isCard ? 'drawn' : 'built'} item` : form.name || id" label="World Item" :back="{ to: '/objects', label: 'All World Items' }">
        <template #actions>
          <button v-if="!isNew" type="button" class="btn btn-secondary text-red-ink" @click="remove"><Trash2 :size="16" aria-hidden="true" /> Delete</button>
          <button class="btn btn-primary" :disabled="!valid || saving">{{ saving ? 'Saving…' : isNew ? 'Create item' : 'Save item' }}</button>
        </template>
      </PageHero>
      <div class="max-w-6xl gap-6 lg:grid" :class="isCard ? 'lg:grid-cols-[24rem_1fr]' : 'lg:grid-cols-1'">
    <aside v-if="isCard" class="mb-5 space-y-3 lg:sticky lg:top-4 lg:mb-0 lg:self-start" aria-label="Preview">
      <div :class="over === '*' ? 'rounded-md outline outline-2 outline-blue' : ''" @dragover.prevent="over = '*'" @dragleave="over = ''" @drop.prevent="shown && !form.draw && drop(shown, $event)">
        <ItemPreview :item="item" :state="previewState" :label="`Preview of ${form.name || 'the item'}`" class="aspect-[19/12]" :local="local" :pic="!form.draw && shown ? picOf(shown)?.pts : null" @update:pic="(pts) => { const q = picOf(shown); if (q) q.pts = pts }" />
      </div>
      <p v-if="!form.draw && states.length" class="text-xs text-muted">Drop a picture here for “{{ shown }}”. Drag it to move; drag the corner dot to resize.</p>
      <div v-if="states.length" class="flex flex-wrap items-center gap-2 text-xs"><span class="font-semibold text-muted">Preview state</span><button v-for="s in states" :key="s" type="button" class="btn btn-secondary" :aria-pressed="(previewState ?? states[0]) === s" @click="previewState = s">{{ s }}</button></div>
    </aside>
    <div class="min-w-0 space-y-5">
    <div class="grid gap-3 sm:grid-cols-2"><label class="text-xs font-semibold text-muted">Name<input v-model="form.name" :class="field" maxlength="40" required /></label><label class="text-xs font-semibold text-muted">Id<input v-model="form.id" :readonly="!isNew" @input="form.idEdited = true" :class="field" pattern="[a-z0-9]+(-[a-z0-9]+)*" required /></label></div>
    <div class="grid gap-3 sm:grid-cols-2">
      <label class="text-xs font-semibold text-muted">Look<select :value="form.look ?? 'pieces'" :class="field" @change="setLook(($event.target as HTMLSelectElement).value as 'pieces' | 'card')"><option value="pieces">built (3D pieces)</option><option value="card">drawn (ink card)</option></select></label>
      <label class="text-xs font-semibold text-muted">Category<select v-model="form.category" :class="field"><option v-for="x in CATEGORIES" :key="x">{{ x }}</option></select></label>
    </div>
    <template v-if="isCard">
      <div class="flex gap-1 overflow-x-auto border-b border-rule" role="tablist" aria-label="World Item parts">
        <button v-for="t in tabs" :key="t.id" type="button" role="tab" :aria-selected="tab === t.id" :aria-controls="`obj-panel-${t.id}`"
          class="relative shrink-0 px-4 py-2.5 text-sm font-semibold" :class="tab === t.id ? 'text-ink' : 'text-muted hover:text-ink'" @click="tab = t.id">
          <span v-if="tab === t.id" class="absolute inset-x-2 -bottom-px h-[3px] rounded-t-sm bg-ink" aria-hidden="true" />
          {{ t.label }}<span v-if="t.id === 'look' && badStates.length" class="ml-1 text-red-ink" aria-label="needs attention">!</span>
        </button>
      </div>
      <div v-show="tab === 'look'" id="obj-panel-look" role="tabpanel" class="space-y-5">
      <div class="grid gap-3 sm:grid-cols-3">
        <label class="text-xs font-semibold text-muted">Drawing<select v-model="form.draw" :class="field"><option value="">pictures (one per state)</option><option v-for="x in DRAWINGS" :key="x">{{ x }}</option></select></label>
        <label class="text-xs font-semibold text-muted">Layer<select v-model="form.layer" :class="field"><option v-for="x in LAYERS" :key="x">{{ x }}</option></select></label>
        <label class="text-xs font-semibold text-muted">Height (units)<input v-model.number="form.size" type="number" step="any" min="0.05" max="60" :class="num" /></label>
      </div>
      <div class="flex flex-wrap items-end gap-3">
        <label class="flex items-center gap-2 text-xs font-semibold text-muted">Main <input :value="form.params?.main ?? '#888888'" type="color" class="h-9 w-12" @input="(form.params ??= {}).main = ($event.target as HTMLInputElement).value" /></label>
        <label class="flex items-center gap-2 text-xs font-semibold text-muted">Accent <input :value="form.params?.accent ?? '#888888'" type="color" class="h-9 w-12" @input="(form.params ??= {}).accent = ($event.target as HTMLInputElement).value" /></label>
        <label v-if="form.draw === 'planet'" class="w-24 text-xs font-semibold text-muted">Rings<input :value="form.params?.rings ?? 1" type="number" min="0" max="3" step="1" :class="num" @input="(form.params ??= {}).rings = Number(($event.target as HTMLInputElement).value)" /></label>
        <label v-if="form.draw === 'plant'" class="w-24 text-xs font-semibold text-muted">Stalks<input :value="form.params?.stalks ?? 3" type="number" min="1" max="6" step="1" :class="num" @input="(form.params ??= {}).stalks = Number(($event.target as HTMLInputElement).value)" /></label>
      </div>
      <label class="block text-xs font-semibold text-muted">States <span class="font-normal">(comma-separated, the first is the default; e.g. flying, landed)</span><input v-model="statesText" :class="field" :aria-invalid="badStates.length > 0" /></label>
      <p v-if="badStates.length" class="text-xs text-red-ink" role="alert">Not usable as a state: {{ badStates.join(', ') }} (lowercase-with-dashes; remove and state are reserved for @item).</p>
      </div>
      <div v-show="tab === 'pictures'" id="obj-panel-pictures" role="tabpanel" class="space-y-5">
      <fieldset v-if="!form.draw" class="rounded-md border border-rule p-4"><legend class="mb-2 font-display text-lg font-semibold">Pictures</legend>
        <p class="mb-2 text-xs text-muted">Declare the states on the Look tab. One picture per state (png, jpg or webp). They are uploaded when you save; the preview shows them after that.</p>
        <p v-if="!states.length" class="text-xs text-muted">Add states on the Look tab first.</p>
        <div v-for="s in states" :key="s" class="inset mb-2 grid items-center gap-3 rounded-md p-3 sm:grid-cols-[4.5rem_1fr]" :class="over === s ? 'outline outline-2 outline-blue' : ''" @dragover.prevent="over = s" @dragleave="over = ''" @drop.prevent="drop(s, $event)">
          <div class="flex h-12 w-[4.5rem] items-center justify-center overflow-hidden rounded bg-well text-[10px] text-faint">
            <img v-if="picOf(s)" :src="thumbs[s] ?? `/api/objects/${encodeURIComponent(form.id)}/images/${picOf(s)!.src}`" :alt="`Picture for ${s}`" class="h-full w-full object-contain" />
            <span v-else>none</span>
          </div>
          <div class="min-w-0 space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-semibold">{{ s }}</span>
              <span v-if="pending[s]" class="rounded bg-well px-1.5 text-[11px] text-muted">not saved yet</span>
              <label class="btn btn-secondary ml-auto cursor-pointer text-xs">{{ picOf(s) ? 'Replace' : 'Choose picture' }}<input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" :aria-label="`Picture for ${s}`" @change="pick(s, ($event.target as HTMLInputElement).files?.[0])" /></label>
              <button v-if="picOf(s)" type="button" class="btn btn-secondary" :aria-label="`Remove the picture of ${s}`" @click="unpick(s)"><Trash2 :size="16" /></button>
            </div>
            <div v-if="picOf(s)" class="grid grid-cols-3 gap-2">
              <label v-for="[k, name] in [['x', 'Across'], ['y', 'Up'], ['w', 'Width']] as const" :key="k" class="text-xs font-semibold text-muted">{{ name }}<input :value="Math.round(spot(picOf(s)!)[k])" type="number" step="10" :class="num" @input="place(picOf(s)!, k, Number(($event.target as HTMLInputElement).value))" /></label>
            </div>
          </div>
        </div>
      </fieldset>
      </div>
      <div v-show="tab === 'anim'" id="obj-panel-anim" role="tabpanel" class="space-y-5">
      <fieldset class="rounded-md border border-rule p-4"><legend class="mb-2 font-display text-lg font-semibold">Animation</legend>
        <div v-for="(a, i) in form.anims ?? []" :key="i" class="inset mb-2 grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2 rounded-md p-3">
          <label class="text-xs font-semibold text-muted">Kind<select v-model="a.kind" :class="field"><option v-for="(_, k) in ANIMS" :key="k">{{ k }}</option></select></label>
          <label class="text-xs font-semibold text-muted">Amount <span class="font-normal">{{ ANIMS[a.kind].amp }}</span><input v-model.number="a.amp" type="number" step="any" min="0" :disabled="a.kind === 'flow'" :class="num" /></label>
          <label class="text-xs font-semibold text-muted">Speed (hz)<input v-model.number="a.hz" type="number" step="any" min="0.001" max="5" :disabled="!ANIMS[a.kind].hz" :class="num" /></label>
          <button type="button" class="btn btn-secondary" :aria-label="`Remove ${a.kind}`" @click="form.anims!.splice(i, 1)"><Trash2 :size="16" /></button>
          <label v-if="states.length > 1" class="col-span-4 text-xs font-semibold text-muted">Only in states <span class="font-normal">(empty: always)</span><select v-model="a.when" multiple :class="`${field} h-auto py-1`"><option v-for="s in states" :key="s" :value="s">{{ s }}</option></select></label>
        </div>
        <div class="flex flex-wrap gap-2"><button v-for="(_, k) in ANIMS" :key="k" type="button" class="btn btn-secondary" @click="addAnim(k)"><Plus :size="15" /> {{ k }}</button></div>
      </fieldset>
      </div>
      <div v-show="tab === 'inter'" id="obj-panel-inter" role="tabpanel" class="space-y-5">
      <fieldset class="space-y-3 rounded-md border border-rule p-4"><legend class="mb-2 font-display text-lg font-semibold">Interactions</legend>
        <div class="grid grid-cols-3 gap-2 text-xs"><label v-for="x in CAPABILITIES" :key="x" class="flex items-center gap-2"><input v-model="form.capabilities" type="checkbox" :value="x" />{{ x }}</label></div>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="text-xs font-semibold text-muted">Carry mode<select v-model="form.carry_mode" :class="field"><option v-for="x in CARRY_MODES" :key="x">{{ x }}</option></select></label>
          <label class="text-xs font-semibold text-muted">Held as prop <span class="font-normal">(pickup)</span><input v-model.trim="form.prop" :class="field" placeholder="a prop id" @change="form.prop ||= null" /></label>
        </div>
        <p class="text-xs text-muted">Points are world units from the item's base: x toward its front, y up.</p>
        <div v-for="a in ANCHORS" :key="a" class="grid grid-cols-[6rem_1fr_1fr_auto] items-end gap-2">
          <span class="pb-2 text-xs font-semibold text-muted">{{ a }}</span>
          <template v-if="form.anchors?.[a]"><input v-for="j in [0, 1]" :key="j" v-model.number="form.anchors[a]![j]" type="number" step="any" :aria-label="`${a} ${j ? 'y' : 'x'}`" :class="num" /><button type="button" class="btn btn-secondary" :aria-label="`Remove the ${a} point`" @click="delete form.anchors![a]"><Trash2 :size="16" /></button></template>
          <button v-else type="button" class="btn btn-secondary col-span-3" @click="(form.anchors ??= {})[a] = [0, (form.size ?? 1) / 2]"><Plus :size="15" /> {{ a }} point</button>
        </div>
        <div class="grid grid-cols-[6rem_1fr_1fr_auto] items-end gap-2" v-for="(s, i) in form.seats ?? []" :key="`seat${i}`">
          <span class="pb-2 text-xs font-semibold text-muted">seat {{ i + 1 }}</span>
          <input v-for="j in [0, 1]" :key="j" v-model.number="s[j]" type="number" step="any" :aria-label="`seat ${i + 1} ${j ? 'y' : 'x'}`" :class="num" />
          <button type="button" class="btn btn-secondary" :aria-label="`Remove seat ${i + 1}`" @click="form.seats!.splice(i, 1)"><Trash2 :size="16" /></button>
        </div>
        <div class="flex flex-wrap items-end gap-3">
          <button v-if="(form.seats?.length ?? 0) < 4" type="button" class="btn btn-secondary" @click="(form.seats ??= []).push([0, (form.size ?? 1) * 0.4])"><Plus :size="15" /> Seat (enter)</button>
          <label class="w-48 text-xs font-semibold text-muted">Rim height <span class="font-normal">(riders hidden below)</span><input :value="form.clip_y ?? ''" type="number" step="any" :class="num" @input="form.clip_y = ($event.target as HTMLInputElement).value === '' ? null : Number(($event.target as HTMLInputElement).value)" /></label>
        </div>
      </fieldset>
      </div>
    </template>
    <template v-else>
      <div class="grid gap-3 sm:grid-cols-2"><label class="text-xs font-semibold text-muted">Carry mode<select v-model="form.carry_mode" :class="field"><option v-for="x in CARRY_MODES" :key="x">{{ x }}</option></select></label></div>
      <fieldset class="rounded-md border border-rule p-4"><legend class="mb-2 text-xs font-semibold text-muted">Capabilities</legend><div class="grid grid-cols-3 gap-2 text-xs"><label v-for="x in CAPABILITIES" :key="x" class="flex items-center gap-2"><input v-model="form.capabilities" type="checkbox" :value="x" />{{ x }}</label></div></fieldset>
      <fieldset class="rounded-md border border-rule p-4"><legend class="mb-2 font-display text-lg font-semibold">Geometry</legend><div v-for="(p, i) in form.pieces" :key="i" class="inset mb-2 space-y-2 rounded-md p-3"><div class="flex gap-2"><select v-model="p.shape" :class="field"><option v-for="(_, k) in PIECES" :key="k" :value="k">{{ PIECES[k].label }}</option></select><button type="button" class="btn btn-secondary" @click="form.pieces.splice(i, 1)"><Trash2 :size="16" /></button></div><div class="grid grid-cols-3 gap-2"><input v-for="(_, j) in ['x','y','z']" :key="j" v-model.number="p.at[j]" type="number" step="any" :class="num" /></div><div class="flex gap-2"><input v-for="(_, j) in PIECES[p.shape].size" :key="j" v-model.number="p.size[j]" type="number" step="any" min="0" :placeholder="PIECES[p.shape].size[j]" :class="num" /><input v-model="p.color" type="color" class="h-9 w-12" /></div></div><div class="flex flex-wrap gap-2"><button v-for="(_, k) in PIECES" :key="k" type="button" class="btn btn-secondary" @click="addPiece(k)"><Plus :size="15" /> {{ PIECES[k].label }}</button></div></fieldset>
    </template>
    </div>
      </div>
    </form>
  </div>
</template>
