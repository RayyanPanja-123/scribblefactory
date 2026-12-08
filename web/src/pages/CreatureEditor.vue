<script setup lang="ts">
import PageSkeleton from '../components/PageSkeleton.vue'
import { Trash2 } from 'lucide-vue-next'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import CreaturePreview from '../components/CreaturePreview.vue'
import ErrorCard from '../components/ErrorCard.vue'
import PageHero from '../components/PageHero.vue'
import { useLibraryEditor } from '../composables/libraryEditor'
import { useApi } from '../composables/useApi'
import { DEFAULT_BUILD, RIG_LIST, RIG_NOTES, allCreatures, builtinCreatures, isBuiltinCreature, posesFor, rigParts, type CustomCreature, type Rig } from '../lib/creatures'

// Create (/creatures/new, ?from=<id> copies one) or edit one custom creature: rig, colours and the drawing as JSON
// (wobble, jelly, joints, face, parts), or for a humanoid (a stickman) its build: proportions and head colour. Previewed live in
// every pose by the engine's own drawing code. The server (schema CustomCreature) has the final say on every field.
const props = defineProps<{ id: string }>()
const route = useRoute()
const { data, error, loading, reload } = useApi(() => api.creatures())

// one shape per line, points as [x, y]
const drawingOf = (c: CustomCreature) => JSON.stringify({ wobble: c.wobble, jelly: c.jelly, joints: c.joints, face: c.face, parts: c.parts }, null, 2)
  .replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]')
const form = reactive({ id: '', name: '', use_for: '', idEdited: false, rig: 'bird' as Rig, accent: '#3a2a1e', drawing: '', build: { ...DEFAULT_BUILD } })
const load = (c: CustomCreature, keepId = false) => Object.assign(form, {
  ...(keepId ? {} : { id: c.id, idEdited: true }), name: c.name, use_for: c.use_for ?? '', rig: c.rig, accent: c.accent ?? '#3a2a1e', drawing: drawingOf(c),
  build: { ...DEFAULT_BUILD, ...(c.build ?? {}) } })

const { isNew, missing, saving, save: saveItem, remove: removeItem } = useLibraryEditor({
  id: () => props.id, base: '/creatures', form, custom: () => data.value?.custom })
watch(data, (cat) => {
  if (!cat) return
  if (!isNew.value) {
    const c = cat.custom.find((x) => x.id === props.id)
    if (c) load(c)
    return
  }
  const from = allCreatures(cat).find((x) => x.id === route.query.from) ?? builtinCreatures.find((x) => x.rig !== 'humanoid')!
  load(from, true)
  Object.assign(form, { id: '', idEdited: false, name: route.query.from ? `${from.name} copy` : '' })
}, { immediate: true })

const humanoid = computed(() => form.rig === 'humanoid')
/** the drawing JSON -> joints / face / parts, or an error. A humanoid has none: it is a stickman with a build */
const parsed = computed<{ value?: Pick<CustomCreature, 'joints' | 'face' | 'parts' | 'wobble' | 'jelly'>; err?: string }>(() => {
  if (humanoid.value) return { value: { joints: {}, face: {}, parts: {}, wobble: 0, jelly: 0 } }
  try {
    const j = JSON.parse(form.drawing)
    if (!j || typeof j !== 'object' || !j.parts?.body) return { err: 'needs "parts" with at least "body"' }
    const spec = rigParts[form.rig].parts
    const bad = Object.keys(j.parts).filter((p) => !(p in spec))
    if (bad.length) return { err: `${bad.join(', ')}: not a ${form.rig} part (parts: ${Object.keys(spec).join(', ')})` }
    const missingParts = Object.entries(spec).filter(([p, need]) => need && !j.parts[p]?.length).map(([p]) => p)
    if (missingParts.length) return { err: `a ${form.rig} needs ${missingParts.join(', ')}` }
    return { value: { joints: j.joints ?? {}, face: j.face ?? {}, parts: j.parts, wobble: j.wobble ?? 0, jelly: j.jelly ?? 0 } }
  } catch (e) {
    return { err: `Not valid JSON: ${(e as Error).message}` }
  }
})
const draft = computed<CustomCreature | null>(() => parsed.value.value
  ? { id: form.id || 'draft', name: form.name, rig: form.rig, accent: form.accent, ...parsed.value.value,
      ...(humanoid.value ? { build: { ...form.build } } : {}) } : null)
const taken = computed(() => isBuiltinCreature(form.id) || form.id === 'stickman' || (isNew.value && data.value?.custom.some((c) => c.id === form.id)))
const valid = computed(() => form.name.trim() && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(form.id) && !taken.value && draft.value)

const poses = computed(() => posesFor(form.rig))
const BUILD_SLIDERS = [['head', 'Head size'], ['body_w', 'Body width'], ['body_h', 'Body height'], ['leg', 'Leg length'],
  ['arm', 'Arm length']] as const
const color = ref('#c98a4b')

function save() {
  if (!draft.value) return
  const body = { ...draft.value, name: form.name.trim(), use_for: form.use_for.trim() || null }
  return saveItem(() => api.saveCreature(body), `Creature “${body.name}” saved`, body.id, (c) => { data.value = c })
}
const remove = () => removeItem(() => api.deleteCreature(props.id), 'creature', 'Only possible while no cast member uses it.', 'Creature deleted')
const field = 'inset mt-1 block h-10 w-full rounded-md px-4 text-sm text-ink outline-none focus:border-blue'
</script>

<template>
  <div>
    <ErrorCard v-if="error" :message="error" @retry="reload" />
    <PageSkeleton v-else-if="loading" kind="editor" label="Loading creature" />
    <ErrorCard v-else-if="missing" :message="`No custom creature “${id}”.`" @retry="reload" />
    <form v-else @submit.prevent="save">
      <PageHero :title="isNew ? 'New creature' : form.name || id" label="Creature" :back="{ to: '/creatures', label: 'All creatures' }">
        <template #actions>
          <button class="btn btn-primary" :disabled="!valid || saving">{{ saving ? 'Saving…' : isNew ? 'Create creature' : 'Save creature' }}</button>
        </template>
      </PageHero>
      <div class="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div class="order-2 min-w-0 space-y-8 lg:order-1">

        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block text-xs font-semibold text-muted">Name
            <input v-model="form.name" required maxlength="40" placeholder="Dog" :class="field" />
          </label>
          <label class="block text-xs font-semibold text-muted">Id (the cast entry's "body")
            <input v-model="form.id" required :readonly="!isNew" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="dog"
              :class="[field, !isNew && 'opacity-70']" :aria-invalid="!!taken" @input="form.idEdited = true" />
            <span v-if="taken" class="mt-1 block text-red-ink" role="alert">“{{ form.id }}” is already taken</span>
          </label>
          <label class="block text-xs font-semibold text-muted sm:col-span-2">Use for (tells the story AI when to use it)
            <input v-model="form.use_for" maxlength="200" placeholder="a pet or farm animal in the background" :class="field" />
          </label>
          <label class="block text-xs font-semibold text-muted">Rig (how it moves)
            <select v-model="form.rig" :class="field">
              <option v-for="r in RIG_LIST" :key="r" :value="r">{{ r }}</option>
            </select>
            <span class="mt-1 block font-normal">{{ RIG_NOTES[form.rig] }}</span>
          </label>
          <label v-if="humanoid" class="block text-xs font-semibold text-muted">Head colour (skin)
            <input v-model="form.build.head_color" type="color" class="mt-1 block h-11 w-20 cursor-pointer rounded-md" />
          </label>
          <label v-else class="block text-xs font-semibold text-muted">Accent colour ($accent when the cast member has none)
            <input v-model="form.accent" type="color" class="mt-1 block h-11 w-20 cursor-pointer rounded-md" />
          </label>
        </div>

        <fieldset v-if="humanoid" class="grid gap-4 sm:grid-cols-2">
          <legend class="mb-2 text-xs font-semibold text-muted">Build: proportions of the default human (1×)</legend>
          <label v-for="[k, label] in BUILD_SLIDERS" :key="k" class="block text-xs font-semibold text-muted">
            <span class="flex justify-between">{{ label }} <span class="font-mono font-normal">{{ form.build[k].toFixed(2) }}×</span></span>
            <input v-model.number="form.build[k]" type="range" min="0.7" max="1.3" step="0.05" class="mt-2 block w-full" />
          </label>
        </fieldset>
        <template v-else>
          <label class="block text-xs font-semibold text-muted" for="drawing">Drawing: joints, face and parts (JSON)
            <textarea id="drawing" v-model="form.drawing" rows="22" spellcheck="false" :aria-invalid="!!parsed.err"
              class="inset mt-1 block w-full resize-y rounded-md p-4 font-mono text-xs leading-5 text-ink outline-none focus:border-blue" />
          </label>
          <p v-if="parsed.err" class="text-sm text-red-ink" role="alert">{{ parsed.err }}</p>
          <details>
            <summary class="cursor-pointer text-sm text-muted">Drawing rules</summary>
            <p class="mt-2 text-xs text-muted">Side view facing right, y down, the ground at y 0. The body is drawn around the ground
              point; every other part around its joint, at rest. Fills: <code>$main</code>, <code>$accent</code>, or a fixed colour.</p>
          </details>
        </template>

        <details v-if="!isNew">
          <summary class="cursor-pointer text-sm text-muted">More</summary>
          <button type="button" class="btn btn-secondary mt-3 text-red-ink" @click="remove"><Trash2 :size="16" aria-hidden="true" /> Delete creature</button>
        </details>
      </div>

      <aside class="order-1 space-y-3 lg:sticky lg:top-6 lg:order-2">
        <div class="flex items-center justify-end gap-2">
          <label class="flex items-center gap-2 text-xs text-muted">Preview colour
            <input v-model="color" type="color" class="h-9 w-12 cursor-pointer rounded-md" aria-label="Preview colour ($main)" />
          </label>
        </div>
        <div v-if="draft" class="grid grid-cols-2 gap-2">
          <figure v-for="a in poses" :key="a">
            <CreaturePreview :creature="draft" :action="a" :color="color" :label="`${form.name || 'Creature'}: ${a}`" class="h-28" />
            <figcaption class="text-center text-xs text-muted">{{ a }}</figcaption>
          </figure>
          <figure v-if="draft.parts.stump">
            <CreaturePreview :creature="draft" headless :color="color" :label="`${form.name || 'Creature'}: headless`" class="h-28" />
            <figcaption class="text-center text-xs text-muted">headless</figcaption>
          </figure>
        </div>
      </aside>
      </div>
    </form>
  </div>
</template>

<style scoped>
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
