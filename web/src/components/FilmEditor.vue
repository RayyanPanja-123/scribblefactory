<script setup lang="ts">
// The Film tab: a film part made as data (shots.json, docs/film-format.md) instead of by hand. One shot per row on the left, the
// selected shot's stage / props / cast / camera / post / sounds in the middle, a still on the right. The server's checker (the
// one the pipeline runs) says what is wrong; saving never loses a half-finished shot.
import { BookOpenText, Camera, Copy, Plus, Save, Sparkles, Trash2 } from 'lucide-vue-next'
import { computed, ref, watch, type Ref } from 'vue'
import { api, filmStillUrl } from '../api/client'
import { toast } from '../composables/feedback'
import { useApi } from '../composables/useApi'
import {
  anchorString, argFields, diagnosticsOf, driveFields, kitsOfKind, newShot, sentenceAnchor, sentenceOf, starterSpec, uniqueId,
  type Diagnostics, type FilmDetail, type Json, type Kit, type Obj, type Shot, type Spec,
} from '../lib/filmSpec'
import FilmDraft from './FilmDraft.vue'
import LooseField from './LooseField.vue'

const props = defineProps<{ slug: string; part: string; locked: string | null }>()
const { data, error, loading, reload } = useApi(() => api.film(props.slug, props.part))
const d = computed(() => data.value as unknown as FilmDetail | undefined)
const draft = ref(null) as Ref<Spec | null> // deep ref; typed by hand because Vue's unwrapping of the recursive Json type is too deep for the compiler
const savedText = ref('')
const diag = ref<Diagnostics>({ errors: [], warnings: [] })
const sel = ref(0)
const saving = ref(false)
const drawing = ref(false)
const stillBust = ref(0)
const hasStill = ref(false)

watch(d, (v) => {
  if (!v) return
  draft.value = v.spec ? (JSON.parse(JSON.stringify(v.spec)) as Spec) : null
  savedText.value = JSON.stringify(v.spec)
  diag.value = v.diagnostics
  hasStill.value = v.has_still
  sel.value = Math.min(sel.value, Math.max(0, (draft.value?.shots.length ?? 1) - 1))
}, { immediate: true })

const dirty = computed(() => !!draft.value && JSON.stringify(draft.value) !== savedText.value)
const shot = computed<Shot | null>(() => draft.value?.shots[sel.value] ?? null)
const kits = computed<Record<string, Kit>>(() => d.value?.kits ?? {})
const stages = computed(() => kitsOfKind(kits.value, 'stage'))
const propKits = computed(() => kitsOfKind(kits.value, 'prop', 'label'))
const sentences = computed(() => d.value?.sentences ?? [])
const stageKit = computed(() => kits.value[String(shot.value?.stage.use)])
const disabled = computed(() => props.locked)

// ---- helpers over plain objects ----
const setKey = (o: Obj, k: string, v: Json | undefined) => { if (v === undefined) delete o[k]; else o[k] = v }
const list = (s: Shot, k: 'props' | 'cast' | 'sfx'): Obj[] => (s[k] ??= [] as never) as Obj[]
const obj = (o: Obj, k: string): Obj => ((o[k] as Obj | undefined) ??= {}) as Obj
const kitOf = (p: Obj) => kits.value[String(p.kit ?? '')]
const nowrap = 'truncate'

// ---- shots ----
const anchor = computed(() => sentenceAnchor(shot.value?.from))
function setStart(n: number, offset: number) { if (shot.value) shot.value.from = n === 1 && !offset ? 0 : anchorString(n, offset) }
function addShot() {
  if (!draft.value) return
  const last = shot.value ?? draft.value.shots[draft.value.shots.length - 1]
  const n = (sentenceAnchor(last?.from)?.n ?? 0) + 1
  const s = newShot(uniqueId('shot', draft.value.shots.map((x) => x.id)), n <= sentences.value.length ? anchorString(n) : anchorString(sentences.value.length || 1, 0.5))
  draft.value.shots.splice(sel.value + 1, 0, s)
  sel.value++
}
function copyShot() {
  if (!draft.value || !shot.value) return
  const c = structuredClone(shot.value) as Shot
  c.id = uniqueId(c.id, draft.value.shots.map((x) => x.id))
  draft.value.shots.splice(sel.value + 1, 0, c)
  sel.value++
}
function removeShot() {
  if (!draft.value || draft.value.shots.length < 2) return
  draft.value.shots.splice(sel.value, 1)
  sel.value = Math.min(sel.value, draft.value.shots.length - 1)
}
const snippet = (s: Shot) => (sentenceOf(s.from, sentences.value)?.text ?? String(s.from)).slice(0, 46)

// ---- the stage ----
function setStage(use: string) { if (shot.value) shot.value.stage = { use } }
// ---- props ----
const adding = ref('')
function addProp() {
  const s = shot.value
  if (!s || !adding.value) return
  const ps = list(s, 'props')
  ps.push({ id: uniqueId(adding.value, ps.map((p) => String(p.id))), kit: adding.value, at: [0, 0, 0] })
  adding.value = ''
}
const removeAt = (l: Obj[], i: number) => l.splice(i, 1)
const argValue = (p: Obj, n: string) => (p.args as Obj | undefined)?.[n]
function setArg(p: Obj, n: string, v: Json | undefined) { setKey(obj(p, 'args'), n, v); if (!Object.keys(p.args as Obj).length) delete p.args }
const driveValue = (p: Obj) => (p.drive && Object.keys(p.drive as Obj).length ? p.drive : undefined)
// ---- cast ----
function addCast() {
  const s = shot.value, who = d.value?.cast[0]?.id
  if (!s || !who) return toast('Add a cast member to the series first', 'error')
  const cs = list(s, 'cast')
  cs.push({ id: uniqueId(who, cs.map((c) => String(c.id))), who, at: [0, 0, 0], breathe: true, pose: { mouth: 'smile' } })
}
// ---- camera ----
const cam = computed(() => (shot.value ? obj(shot.value as unknown as Obj, 'camera') : ({} as Obj)))
// ---- sounds of the shot ----
const addSfx = () => shot.value && list(shot.value, 'sfx').push({ id: d.value?.sfx[0] ?? 'pop', at: '+0.5', gain: 0.5 })

// ---- save / still ----
function finish(spec: Spec): Spec {
  const used = new Set(spec.cast)
  for (const s of spec.shots) for (const c of s.cast ?? []) used.add(String(c.who))
  spec.cast = [...used]
  return spec
}
async function save(): Promise<boolean> {
  if (!draft.value || saving.value) return false
  saving.value = true
  try {
    const r = await api.saveFilm(props.slug, props.part, finish(draft.value))
    savedText.value = JSON.stringify(draft.value)
    diag.value = r.diagnostics
    toast(r.diagnostics.errors.length ? `Saved, with ${r.diagnostics.errors.length} thing${r.diagnostics.errors.length === 1 ? '' : 's'} to fix` : 'Film saved', r.diagnostics.errors.length ? 'info' : 'ok')
    return true
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error')
    return false
  } finally { saving.value = false }
}
async function still() {
  if (!shot.value || drawing.value) return
  if (dirty.value && !(await save())) return
  drawing.value = true
  try {
    await api.filmStill(props.slug, props.part, shot.value.id)
    hasStill.value = true
    stillBust.value++
  } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error') } finally { drawing.value = false }
}
// the guides a chat AI reads to direct a film (any AI chat: it then asks for the script and answers with a film)
async function copyGuides() {
  try {
    const parts = await Promise.all(['film', 'film-shots', 'film-kits', 'film-sound', 'film-review'].map(async (t) => {
      const r = await fetch(`/api/ai/guide?topic=${t}`)
      if (!r.ok) throw new Error(`the ${t} guide is not available (${r.status})`)
      return r.text()
    }))
    await navigator.clipboard.writeText(parts.join('\n\n---\n\n'))
    toast('Film guides copied: paste them at the start of a new AI chat', 'ok')
  } catch (e) { toast(e instanceof Error ? e.message : 'Could not copy the guides', 'error') }
}
const drafting = ref(false)
function useDraft(spec: Spec) { // the AI's film replaces the editor's, unsaved: Save is the writer's decision
  draft.value = spec
  sel.value = 0
}
function start() { if (d.value) draft.value = starterSpec(d.value.sentences, d.value.cast.map((c) => c.id)) }
function onKey(e: KeyboardEvent) { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); void save() } }

const here = computed(() => diagnosticsOf([...diag.value.errors, ...diag.value.warnings.map((w) => w)], sel.value))
const hereErrors = computed(() => diagnosticsOf(diag.value.errors, sel.value))
const elsewhere = computed(() => diagnosticsOf([...diag.value.errors], null))
const badShots = computed(() => new Set(diag.value.errors.map((l) => /^shots\[(\d+)\]/.exec(l)?.[1]).filter(Boolean).map(Number)))
defineExpose({ reload })
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col" @keydown="onKey">
    <div v-if="loading && !d" class="p-6 text-sm text-muted">Loading the film…</div>
    <div v-else-if="error" class="p-6 text-sm text-red-ink" role="alert">{{ error }}</div>

    <div v-else-if="d?.hand_written" class="m-6 inset p-5 text-sm">
      <p class="font-semibold">This film was written by hand</p>
      <p class="mt-1 text-muted">It has a hand-written shots.js, which this tab does not edit. To make a film here instead, delete that file (the film folder is film/&lt;series&gt;/&lt;part&gt;/) and open this tab again.</p>
    </div>

    <div v-else-if="!draft" class="m-6 inset grid max-w-xl gap-3 p-5 text-sm">
      <p class="font-semibold">No film yet</p>
      <p class="text-muted">A film here is a list of shots, one or more per sentence of the script, each built from the kits in the catalog (stage, props, cast, camera). Nothing to code.</p>
      <p v-if="!d?.sentences.length" class="text-amber">The voice is not there yet: shots start at sentences, so record or import the voice first.</p>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn btn-primary" :disabled="!d?.sentences.length" @click="start"><Plus :size="16" aria-hidden="true" /> Start from the script ({{ d?.sentences.length }} sentences)</button>
        <button type="button" class="btn btn-secondary" :disabled="!d?.sentences.length" @click="drafting = true"><Sparkles :size="16" aria-hidden="true" /> Draft with AI</button>
        <button type="button" class="btn btn-secondary" title="Paste at the start of a new AI chat: that chat learns how films work and can direct one" @click="copyGuides"><BookOpenText :size="16" aria-hidden="true" /> Copy film guides</button>
      </div>
    </div>

    <template v-else>
      <!-- bar -->
      <div class="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-2">
        <h2 class="font-display text-lg font-semibold">Film</h2>
        <span v-if="dirty" class="size-2.5 rounded-full bg-amber" title="Unsaved changes" aria-label="Unsaved changes" />
        <span class="text-xs" :class="diag.errors.length ? 'text-red-ink' : 'text-muted'">{{ diag.errors.length ? `${diag.errors.length} to fix` : dirty ? 'not saved' : 'saved, no mistakes' }}</span>
        <div class="ml-auto flex gap-2">
          <button type="button" class="btn btn-secondary" title="Paste at the start of a new AI chat: that chat learns how films work and can direct one" @click="copyGuides"><BookOpenText :size="16" aria-hidden="true" /> Film guides</button>
          <button type="button" class="btn btn-secondary" :disabled="!!disabled" title="Replaces what is in the editor (unsaved until you Save)" @click="drafting = true"><Sparkles :size="16" aria-hidden="true" /> Draft with AI</button>
          <button type="button" class="btn btn-secondary" :disabled="!!disabled || !dirty || saving" :title="disabled ?? 'Ctrl+S'" @click="save"><Save :size="16" aria-hidden="true" /> Save</button>
        </div>
      </div>
      <p v-if="disabled" class="px-4 pt-2 text-xs text-amber" role="status">{{ disabled }}</p>

      <div class="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[16rem_minmax(0,1fr)_17rem] lg:overflow-hidden">
        <!-- shots -->
        <nav class="flex min-h-0 flex-col border-b border-rule lg:border-b-0 lg:border-r" aria-label="Shots">
          <ol class="min-h-0 flex-1 overflow-y-auto">
            <li v-for="(s, i) in draft.shots" :key="s.id + i">
              <button type="button" class="block w-full border-b border-rule/50 px-3 py-2 text-left text-sm" :class="i === sel ? 'bg-well font-semibold' : 'hover:bg-well/60'" :aria-current="i === sel" @click="sel = i">
                <span class="flex items-center gap-2"><span class="font-mono text-xs">{{ s.id }}</span><span v-if="badShots.has(i)" class="size-2 rounded-full bg-red-ink" title="Has a mistake" /><span class="ml-auto text-xs text-muted">{{ s.stage.use }}</span></span>
                <span class="block text-xs text-muted" :class="nowrap">{{ snippet(s) }}</span>
              </button>
            </li>
          </ol>
          <div class="flex gap-2 p-2">
            <button type="button" class="btn btn-secondary flex-1" :disabled="!!disabled" @click="addShot"><Plus :size="16" aria-hidden="true" /> Shot</button>
            <button type="button" class="btn btn-secondary" :disabled="!!disabled" title="Copy this shot" aria-label="Copy this shot" @click="copyShot"><Copy :size="16" aria-hidden="true" /></button>
            <button type="button" class="btn btn-secondary" :disabled="!!disabled || draft.shots.length < 2" title="Delete this shot" aria-label="Delete this shot" @click="removeShot"><Trash2 :size="16" aria-hidden="true" /></button>
          </div>
        </nav>

        <!-- the shot -->
        <div v-if="shot" class="min-h-0 space-y-5 overflow-y-auto p-4 text-sm">
          <ul v-if="hereErrors.length || here.length" class="space-y-1 text-xs" role="status">
            <li v-for="l in hereErrors" :key="l" class="text-red-ink">{{ l.replace(/^shots\[\d+\] /, '') }}</li>
            <li v-for="l in here.filter((x) => !hereErrors.includes(x))" :key="l" class="text-amber">{{ l.replace(/^shots\[\d+\] /, '') }}</li>
          </ul>
          <ul v-if="elsewhere.length" class="space-y-1 text-xs text-red-ink"><li v-for="l in elsewhere" :key="l">{{ l }}</li></ul>

          <section class="grid gap-3 sm:grid-cols-[8rem_1fr_7rem]" aria-label="Timing">
            <label class="block text-xs text-muted">Name<input v-model="shot.id" class="mt-1 block h-8 w-full rounded-md border border-rule bg-well px-2 font-mono text-xs text-ink"></label>
            <label class="block min-w-0 text-xs text-muted">Starts at sentence
              <select :value="anchor?.n ?? 1" class="mt-1 block h-8 w-full rounded-md border border-rule bg-well px-1 text-xs text-ink" :disabled="!sentences.length" @change="setStart(+($event.target as HTMLSelectElement).value, anchor?.offset ?? 0)">
                <option v-for="s in sentences" :key="s.n" :value="s.n">{{ s.n }} · {{ s.text.slice(0, 60) }}</option>
              </select>
            </label>
            <label class="block text-xs text-muted">+ seconds in<input type="number" step="0.05" :value="anchor?.offset ?? 0" class="mt-1 block h-8 w-full rounded-md border border-rule bg-well px-2 text-xs text-ink" @change="setStart(anchor?.n ?? 1, +($event.target as HTMLInputElement).value)"></label>
          </section>
          <p class="-mt-3 text-xs text-muted">A shot lasts until the next one starts. Shots must be in order and the first starts at sentence 1.</p>

          <section aria-label="Stage">
            <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Stage</h3>
            <select :value="String(shot.stage.use)" class="block h-8 w-full rounded-md border border-rule bg-well px-1 text-sm" @change="setStage(($event.target as HTMLSelectElement).value)">
              <option v-for="[n, k] in stages" :key="n" :value="n">{{ n }}: {{ k.summary.slice(0, 80) }}</option>
            </select>
            <div class="mt-2 grid gap-2 sm:grid-cols-2">
              <template v-for="a in argFields(stageKit)" :key="a.name">
                <div class="text-xs text-muted"><span :title="a.doc">{{ a.name }}</span>
                  <LooseField :label="`stage ${a.name}`" :model-value="shot.stage[a.name]" :placeholder="a.default === undefined || a.default === null ? a.type : String(JSON.stringify(a.default))" @update:model-value="setKey(shot.stage, a.name, $event)" /></div>
              </template>
            </div>
            <div v-if="stageKit?.drive?.method && stageKit.drive.method !== 'none'" class="mt-2 text-xs text-muted">Animated by the stage: {{ driveFields(stageKit).map((a) => a.name).join(', ') || 'nothing to set' }}
              <LooseField label="stage drive" object area placeholder='{"heat": {"keys": [[0, 0.3], [1, 1]]}}' :model-value="driveValue(shot.stage)" @update:model-value="setKey(shot.stage, 'drive', $event)" /></div>
          </section>

          <section aria-label="Props">
            <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Props</h3>
            <div v-for="(p, i) in shot.props" :key="String(p.id) + i" class="mb-3 rounded-md border border-rule p-3">
              <div class="flex items-center gap-2">
                <input v-model="p.id" class="h-8 w-28 rounded-md border border-rule bg-well px-2 font-mono text-xs" aria-label="Prop name">
                <select v-if="!p.repeat && !p.ref" v-model="p.kit" class="h-8 min-w-0 flex-1 rounded-md border border-rule bg-well px-1 text-xs" aria-label="Kit">
                  <option v-for="[n, k] in propKits" :key="n" :value="n">{{ n }}: {{ k.summary.slice(0, 70) }}</option>
                </select>
                <span v-else class="flex-1 text-xs text-muted">{{ p.repeat ? `repeat ×${p.repeat} (edit in shots.json)` : `drives the stage's ${p.ref}` }}</span>
                <button type="button" class="btn btn-secondary" aria-label="Remove prop" :disabled="!!disabled" @click="removeAt(shot.props!, i)"><Trash2 :size="14" aria-hidden="true" /></button>
              </div>
              <template v-if="!p.repeat">
                <div v-if="kitOf(p)?.summary" class="mt-1 text-xs text-muted">{{ kitOf(p)?.summary }}</div>
                <div class="mt-2 grid gap-2 sm:grid-cols-3">
                  <div v-for="a in argFields(kitOf(p))" :key="a.name" class="text-xs text-muted"><span :title="a.doc">{{ a.name }}</span>
                    <LooseField :label="`${p.id} ${a.name}`" :model-value="argValue(p, a.name)" :placeholder="a.default === undefined || a.default === null ? a.type : String(JSON.stringify(a.default))" @update:model-value="setArg(p, a.name, $event)" /></div>
                </div>
                <div class="mt-2 grid gap-2 sm:grid-cols-4">
                  <div class="text-xs text-muted">at<LooseField :label="`${p.id} position`" placeholder="[0, 0, 0]" :model-value="p.at" @update:model-value="setKey(p, 'at', $event)" /></div>
                  <div class="text-xs text-muted">rot<LooseField :label="`${p.id} rotation`" placeholder="[0, 0, 0]" :model-value="p.rot" @update:model-value="setKey(p, 'rot', $event)" /></div>
                  <div class="text-xs text-muted">scale<LooseField :label="`${p.id} scale`" placeholder="1" :model-value="p.scale" @update:model-value="setKey(p, 'scale', $event)" /></div>
                  <div class="text-xs text-muted">parent<LooseField :label="`${p.id} parent`" placeholder="mw.plate" :model-value="p.parent" @update:model-value="setKey(p, 'parent', $event)" /></div>
                </div>
              </template>
              <div v-if="!p.repeat && driveFields(p.ref ? kits[String(kits[String(shot.stage.use)]?.handles?.[String(p.ref)])] : kitOf(p)).length" class="mt-2 text-xs text-muted">
                Animated: {{ driveFields(p.ref ? kits[String(kits[String(shot.stage.use)]?.handles?.[String(p.ref)])] : kitOf(p)).map((a) => `${a.name}${a.default !== undefined ? ' (' + JSON.stringify(a.default) + ')' : ''}`).join(', ') }}
                <LooseField :label="`${p.id} drive`" object area placeholder='{"on": {"keys": [[0, 0], [0.5, 1]]}}' :model-value="driveValue(p)" @update:model-value="setKey(p, 'drive', $event)" />
              </div>
            </div>
            <div class="flex gap-2">
              <select v-model="adding" class="h-8 min-w-0 flex-1 rounded-md border border-rule bg-well px-1 text-xs" aria-label="Kit to add">
                <option value="">Add a prop…</option>
                <option v-for="[n, k] in propKits" :key="n" :value="n">{{ n }}: {{ k.summary.slice(0, 70) }}{{ k.tags.length ? '  [' + k.tags.slice(0, 3).join(', ') + ']' : '' }}</option>
              </select>
              <button type="button" class="btn btn-secondary" :disabled="!adding || !!disabled" @click="addProp"><Plus :size="16" aria-hidden="true" /> Add</button>
            </div>
          </section>

          <section aria-label="Cast">
            <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Cast</h3>
            <div v-for="(c, i) in shot.cast" :key="String(c.id) + i" class="mb-3 rounded-md border border-rule p-3">
              <div class="flex items-center gap-2">
                <select v-model="c.who" class="h-8 flex-1 rounded-md border border-rule bg-well px-1 text-xs" aria-label="Who">
                  <option v-for="m in d?.cast" :key="m.id" :value="m.id">{{ m.name }}</option>
                </select>
                <label class="flex items-center gap-1 text-xs text-muted"><input v-model="c.breathe" type="checkbox"> breathes</label>
                <button type="button" class="btn btn-secondary" aria-label="Remove cast member" :disabled="!!disabled" @click="removeAt(shot.cast!, i)"><Trash2 :size="14" aria-hidden="true" /></button>
              </div>
              <div class="mt-2 grid gap-2 sm:grid-cols-2">
                <div class="text-xs text-muted">at<LooseField :label="`${c.id} position`" placeholder="[0, 0, 0]" :model-value="c.at" @update:model-value="setKey(c, 'at', $event)" /></div>
                <div class="text-xs text-muted">height<LooseField :label="`${c.id} height`" placeholder="1.8" :model-value="c.h" @update:model-value="setKey(c, 'h', $event)" /></div>
              </div>
              <div class="mt-2 text-xs text-muted">pose: mouth (smile grin open o sad scream), eyes (dot wide half), brow, armR, armL, lean, bob, sweat
                <LooseField :label="`${c.id} pose`" object area placeholder='{"mouth": "grin", "armR": 1.3}' :model-value="c.pose" @update:model-value="setKey(c, 'pose', $event)" /></div>
            </div>
            <button type="button" class="btn btn-secondary" :disabled="!!disabled" @click="addCast"><Plus :size="16" aria-hidden="true" /> Cast member</button>
          </section>

          <section aria-label="Camera">
            <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Camera</h3>
            <p class="mb-2 text-xs text-muted">Two or more points; the camera glides through them over the shot. A narrow vertical frame sees little to the sides: keep the subject within about 2.5 m.</p>
            <div class="grid gap-2 sm:grid-cols-2">
              <div class="text-xs text-muted">positions<LooseField label="camera positions" area placeholder="[[0, 2, 9], [0, 2, 8]]" :model-value="cam.pos" @update:model-value="setKey(cam, 'pos', $event)" /></div>
              <div class="text-xs text-muted">looks at<LooseField label="camera targets" area placeholder="[[0, 1.5, 0], [0, 1.5, 0]]" :model-value="cam.look" @update:model-value="setKey(cam, 'look', $event)" /></div>
              <div class="text-xs text-muted">field of view<LooseField label="field of view" placeholder="[46, 42]" :model-value="cam.fov" @update:model-value="setKey(cam, 'fov', $event)" /></div>
              <div class="text-xs text-muted">easing / handheld drift
                <div class="flex gap-2"><select :value="String(cam.ease ?? 'io')" class="h-8 rounded-md border border-rule bg-well px-1 text-xs" aria-label="Easing" @change="cam.ease = ($event.target as HTMLSelectElement).value"><option>io</option><option>out</option><option>in</option><option>lin</option></select>
                  <LooseField label="drift" placeholder="0.015" :model-value="cam.drift" @update:model-value="setKey(cam, 'drift', $event)" /></div></div>
            </div>
          </section>

          <section aria-label="Look">
            <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Look (post)</h3>
            <div class="text-xs text-muted">bloom, sat, vig, tint [r, g, b], flash, fade, grain, ca, blur (motion blur: 0 off, 1 = real camera movement): each a number or an animated value
              <LooseField label="post" object area placeholder='{"bloom": 0.45, "sat": 1.05, "vig": 0.5}' :model-value="shot.post" @update:model-value="shot.post = ($event as Obj | undefined) ?? {}" /></div>
            <div class="mt-2 text-xs text-muted">cut into this shot (not the first): whip = a motion-blur streak, ghost = the old shot fades out under a giant face
              <LooseField label="cut" object placeholder='{"type": "whip", "dir": "right", "dur": 0.3}' :model-value="shot.cut as Obj | undefined" @update:model-value="setKey(shot as unknown as Obj, 'cut', $event)" /></div>
            <div class="mt-2 text-xs text-muted">film look (every shot): toy = vibrant toy world
              <LooseField label="film look" placeholder="toy" :model-value="draft?.look" @update:model-value="draft && setKey(draft as unknown as Obj, 'look', $event || undefined)" /></div>
          </section>

          <section aria-label="Sounds">
            <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Sounds in this shot</h3>
            <datalist id="film-sfx"><option v-for="s in d?.sfx" :key="s" :value="s" /></datalist>
            <div v-for="(x, i) in shot.sfx" :key="i" class="mb-2 flex items-center gap-2">
              <input v-model="x.id" list="film-sfx" class="h-8 min-w-0 flex-1 rounded-md border border-rule bg-well px-2 text-xs" aria-label="Sound">
              <div class="w-24"><LooseField label="when (+seconds after the shot starts, or a sentence anchor)" placeholder="+0.5" :model-value="x.at" @update:model-value="setKey(x, 'at', $event)" /></div>
              <div class="w-16"><LooseField label="gain" placeholder="0.5" :model-value="x.gain" @update:model-value="setKey(x, 'gain', $event)" /></div>
              <button type="button" class="btn btn-secondary" aria-label="Remove sound" :disabled="!!disabled" @click="removeAt(shot.sfx!, i)"><Trash2 :size="14" aria-hidden="true" /></button>
            </div>
            <button type="button" class="btn btn-secondary" :disabled="!!disabled || !d?.sfx.length" @click="addSfx"><Plus :size="16" aria-hidden="true" /> Sound</button>
          </section>
        </div>

        <!-- a still -->
        <aside class="space-y-3 border-t border-rule p-3 lg:border-l lg:border-t-0" aria-label="Preview">
          <button type="button" class="btn btn-primary w-full" :disabled="!!disabled || !d?.stills_ready || drawing || !shot" :title="d?.stills_ready ? 'Saves, then draws the middle of this shot' : 'Run the Shots step first'" @click="still">
            <Camera :size="16" aria-hidden="true" /> {{ drawing ? 'Drawing…' : 'Draw a still' }}</button>
          <p v-if="!d?.stills_ready" class="text-xs text-muted">Stills need the voice retimed and the cast art keyed: run the Shots step once.</p>
          <img v-if="hasStill" :src="filmStillUrl(slug, part, stillBust)" alt="The last still drawn" class="w-full rounded-md border border-rule" width="270" height="480">
          <p v-if="hasStill" class="text-xs text-muted">The last still drawn (it may be of another shot).</p>
        </aside>
      </div>
    </template>
    <FilmDraft :open="drafting" :slug="slug" :part="part" @close="drafting = false" @apply="useDraft" />
  </div>
</template>
