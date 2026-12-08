<script setup lang="ts">
// The series cast: one card per character with its idle pose. Each one renders, is edited (CastEditor page) and is
// approved on its own, so changing one character never means re-rendering the rest. Approving needs a render of the
// character's current look (renders[id].current); live job state comes from live.ts.
import { CheckCheck, Check, Download, Ellipsis, FileJson, ImageOff, Pencil, Plus, RefreshCw, Trash2, TriangleAlert, ZoomIn } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, ApiError, type CastMember, type SeriesModel } from '../api/client'
import type { components } from '../api/types'
import { act, confirm, toast, zoom } from '../composables/feedback'
import { castSheetJob, seriesBusy } from '../composables/live'
import { shortDate } from '../composables/ui'
import Switch from './Switch.vue'
import { slugify } from '../lib/slug'

type CastRender = components['schemas']['CastRender']
const p = defineProps<{ series: SeriesModel; renders: Record<string, CastRender>; compact?: boolean }>() // compact: the part page's side rail, names and buttons only
const emit = defineEmits<{ changed: [] }>()

const cast = computed(() => p.series.cast)
const render = (c: CastMember): CastRender => p.renders[c.id] ?? { sheet: null, idle: null, current: false }
const rendering = (c: CastMember) => !!castSheetJob(p.series.slug, c.id)
const busy = computed(() => seriesBusy(p.series.slug))
const outdated = computed(() => cast.value.filter((c) => !render(c).current))
const waiting = computed(() => cast.value.filter((c) => !c.approved_at))
const ready = computed(() => waiting.value.filter((c) => !approveReason(c)))

// why a character can't be rendered now (null: it can)
const renderReason = (c?: CastMember) => c && rendering(c) ? `${c.name} is rendering` : busy.value ? 'a job is running in this series' : null
// why a character can't be approved now
const approveReason = (c: CastMember) => {
  const r = render(c)
  return !r.sheet ? 'render it first' : !r.current ? 'changed since its render: re-render it first'
    : rendering(c) ? 'wait for the new render' : busy.value ? 'a job is running in this series' : null
}

async function renderCast(members: CastMember[], what: string) {
  if (!members.length || renderReason()) return
  await act(() => api.submitJob(p.series.slug, p.series.parts[0] ?? '', [`cast-sheet ${members.map((c) => c.id).join(' ')}`]),
    `${what} queued`)
}
/** the series page's next-step button: whatever is new or changed, else everyone */
const renderSheet = () => renderCast(outdated.value.length ? outdated.value : cast.value, 'Cast render')

async function approve(c: CastMember) {
  if (await act(() => api.approveCast(p.series.slug, c.id), `${c.name} approved`)) emit('changed')
}
async function approveAll() {
  const n = ready.value.length
  const ok = await confirm({
    title: `Approve ${n} cast members?`,
    body: 'Only after checking every pose of each one. An approval stays until that character’s look changes.',
    confirm: `Approve ${n}`,
  })
  if (!ok) return
  for (const c of ready.value) {
    if (!(await act(() => api.approveCast(p.series.slug, c.id), `${c.name} approved`))) break
  }
  emit('changed')
}

// ---- JSON round trip for mass edits: export everyone, change the file, import it back ----
function exportJson() {
  const entries = cast.value.map(({ approved_at: _, ...c }) => c)
  const url = URL.createObjectURL(new Blob([JSON.stringify({ cast: entries }, null, 2) + '\n'], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: `${p.series.slug}-cast.json` }).click()
  URL.revokeObjectURL(url)
}
const importOpen = ref(false)
const importText = ref('')
const importError = ref('')
async function loadFile(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (f) importText.value = await f.text()
}
async function runImport() {
  importError.value = ''
  let entries: unknown
  try {
    const j = JSON.parse(importText.value)
    entries = Array.isArray(j) ? j : j?.cast // an array, {"cast": [...]}, or a whole series.json
  } catch (e) {
    importError.value = `Not valid JSON: ${(e as Error).message}`
    return
  }
  if (!Array.isArray(entries) || !entries.length) {
    importError.value = 'Expected a non-empty array of cast entries, or an object with a "cast" array.'
    return
  }
  const before = new Map(cast.value.map((c) => [c.id, c]))
  let s: SeriesModel
  try {
    s = await api.importCast(p.series.slug, entries as Record<string, unknown>[])
  } catch (e) {
    importError.value = e instanceof Error ? e.message : String(e) // shown by the textarea: fix it and import again
    return
  }
  const ids = (entries as { id?: string }[]).map((x) => x.id)
  const added = ids.filter((id) => id && !before.has(id)).length
  const cleared = s.cast.filter((c) => before.get(c.id)?.approved_at && !c.approved_at).map((c) => c.name)
  toast(`${ids.length - added} updated, ${added} added` + (cleared.length ? `. New look, approval cleared: ${cleared.join(', ')}` : ''), 'ok')
  importOpen.value = false
  importText.value = ''
  emit('changed')
}

// ---- add / remove one character, from the series page or any part ----
const route = useRoute() // the cast editor returns here (a part page or the series page)
const PALETTE = ['#3a7bd5', '#d53a3a', '#2e9e5b', '#e0a020', '#8a4fd5', '#d5703a']
const addOpen = ref(false)
const newName = ref('')
const newColor = ref(PALETTE[0])
const newId = computed(() => slugify(newName.value))
const addReason = computed(() => !newId.value ? 'type a name' : cast.value.some((c) => c.id === newId.value) ? `${newId.value} is already in the cast`
  : busy.value ? 'a job is running in this series' : null)
// the library's characters (Characters page) that are not in this cast yet: copied in, never linked
const library = ref<CastMember[]>([])
const available = computed(() => library.value.filter((c) => !cast.value.some((x) => x.id === c.id)))
async function addFromLibrary(c: CastMember) {
  if (busy.value) return
  if (await act(() => api.addCast(p.series.slug, [c as unknown as Record<string, unknown>]), `${c.name} added from your library`)) emit('changed')
}
function openAdd() {
  api.characters().then((r) => { library.value = r.custom }, () => {})
  newName.value = ''
  newColor.value = PALETTE[cast.value.length % PALETTE.length]
  addOpen.value = true
}
async function addMember() {
  if (addReason.value) return
  const name = newName.value.trim()
  if (await act(() => api.addCast(p.series.slug, [{ id: newId.value, name, color: newColor.value }]), `${name} added: Edit for the outfit`)) {
    addOpen.value = false
    emit('changed')
  }
}
async function remove(c: CastMember) {
  if (!(await confirm({ title: `Remove ${c.name}?`, body: `Takes ${c.name} out of the series cast.`, confirm: 'Remove', danger: true }))) return
  try {
    await api.deleteCast(p.series.slug, c.id)
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 409 && e.message.startsWith('used in'))) return toast(e instanceof Error ? e.message : String(e), 'error')
    const ok = await confirm({ title: `${c.name} is still in the story`, confirm: 'Remove anyway', danger: true,
      body: `${c.id} is ${e.message} (directives). Remove anyway? The Story Validator then flags those lines to fix.` })
    if (!ok || !(await act(() => api.deleteCast(p.series.slug, c.id, true), `${c.name} removed`))) return
    return emit('changed')
  }
  toast(`${c.name} removed`, 'ok')
  emit('changed')
}
const closeMenu = (e: Event) => (e.currentTarget as HTMLElement).closest('details')?.removeAttribute('open')
defineExpose({ renderSheet })
</script>

<template>
  <section id="cast" class="raised p-6" aria-labelledby="cast-title">
    <div class="flex flex-wrap items-center gap-3">
      <h3 id="cast-title" class="font-display text-xl font-semibold">Cast</h3>
      <span v-if="cast.length" class="chip" :class="waiting.length ? 'chip-amber' : 'chip-green'">
        <span class="num">{{ cast.length - waiting.length }}/{{ cast.length }}</span> approved
      </span>
      <div class="ml-auto flex flex-wrap gap-2">
        <button v-if="cast.length && !compact" class="btn btn-secondary" @click="exportJson">
          <Download :size="16" aria-hidden="true" /> Export JSON
        </button>
        <button class="btn btn-secondary" :aria-expanded="addOpen" aria-controls="cast-add" @click="addOpen ? (addOpen = false) : openAdd()">
          <Plus :size="16" aria-hidden="true" /> Add character
        </button>
        <button v-if="!compact" class="btn btn-secondary" :aria-expanded="importOpen" aria-controls="cast-import" @click="importOpen = !importOpen">
          <FileJson :size="16" aria-hidden="true" /> Import JSON
        </button>
        <button v-if="outdated.length" class="btn btn-secondary" :disabled="!!renderReason()" :title="renderReason() ?? undefined"
          @click="renderCast(outdated, 'Cast render')">
          <RefreshCw :size="16" aria-hidden="true" />
          Render {{ outdated.length === cast.length ? 'all' : `${outdated.length} new or changed` }}
        </button>
        <button v-if="ready.length > 1" class="btn btn-primary" @click="approveAll">
          <CheckCheck :size="16" aria-hidden="true" /> Approve {{ ready.length }}
        </button>
      </div>
    </div>

    <form v-if="addOpen" id="cast-add" class="inset mt-4 flex flex-wrap items-end gap-3 p-4" @submit.prevent="addMember">
      <label class="block min-w-48 flex-1 text-xs font-semibold text-muted">Name
        <input v-model="newName" placeholder="Fred Lorz" autofocus class="inset mt-1 block h-10 w-full rounded-md px-4 text-sm text-ink outline-none focus:border-blue" />
      </label>
      <label class="block text-xs font-semibold text-muted">Outfit
        <input v-model="newColor" type="color" class="mt-1 block h-10 w-14 cursor-pointer rounded-md" />
      </label>
      <span class="h-10 self-end text-xs leading-10 text-muted">id <code>{{ newId || '…' }}</code></span>
      <div v-if="available.length" class="w-full">
        <p class="text-xs font-semibold text-muted">Or add one from your library</p>
        <div class="mt-1 flex flex-wrap gap-2">
          <button v-for="c in available" :key="c.id" type="button" class="btn btn-secondary" :disabled="busy" @click="addFromLibrary(c)"><Plus :size="14" aria-hidden="true" /> {{ c.name }}</button>
        </div>
      </div>
      <div class="ml-auto flex gap-2">
        <button type="button" class="btn btn-secondary" @click="addOpen = false">Cancel</button>
        <button class="btn btn-primary" :disabled="!!addReason" :title="addReason ?? undefined">Add</button>
      </div>
    </form>

    <div v-if="importOpen" id="cast-import" class="inset mt-4 space-y-3 p-4">
      <div class="flex flex-wrap items-center gap-2">
        <label class="btn btn-secondary cursor-pointer">Choose file
          <input type="file" accept=".json,application/json" class="sr-only" @change="loadFile" />
        </label>
        <a href="/cast-reference.json" download class="btn btn-secondary ml-auto"><Download :size="16" aria-hidden="true" /> Reference JSON</a>
      </div>
      <label class="sr-only" for="cast-json">Cast JSON</label>
      <textarea id="cast-json" v-model="importText" rows="10" spellcheck="false" placeholder='{ "cast": [ ... ] } from Export JSON'
        class="paper block w-full resize-y rounded-md p-4 font-mono text-xs leading-6 text-ink outline-none focus:border-blue" />
      <p v-if="importError" class="text-sm text-red-ink" role="alert">{{ importError }}</p>
      <p class="text-xs text-muted">An entry with an existing id replaces that character; a new id is added. Characters not in the file stay as
        they are (nothing is deleted). All or nothing: one bad entry and nothing changes. A new look clears that approval and needs a re-render.</p>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn btn-secondary" @click="importOpen = false">Cancel</button>
        <button type="button" class="btn btn-primary" :disabled="!importText.trim() || busy" :title="busy ? 'a job is running in this series' : undefined"
          @click="runImport">Import</button>
      </div>
    </div>

    <p v-if="!cast.length" class="mt-3 text-sm text-muted">
      No cast yet. Add a character any time, from the series page or any part.
    </p>

    <ul v-else class="mt-5 grid gap-4" :class="compact ? 'grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'" aria-label="Cast members">
      <li v-for="c in cast" :key="c.id" class="inset flex flex-col p-3">
        <div v-if="!compact" class="relative">
          <button v-if="render(c).idle" class="group relative block w-full cursor-zoom-in overflow-hidden rounded-sm bg-white"
            :aria-label="`Zoom every pose of ${c.name}`" @click="zoom(render(c).sheet!, `${c.name}: every pose`)">
            <img :src="render(c).idle!" :alt="`${c.name}, idle`" loading="lazy" class="aspect-[3/4] w-full object-cover object-bottom"
              :class="{ 'opacity-40': rendering(c) || !render(c).current }" />
            <span class="absolute right-2 bottom-2 grid size-8 place-items-center rounded-full bg-panel text-ink opacity-0 shadow-[var(--shadow-sheet)] transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <ZoomIn :size="14" aria-hidden="true" />
            </span>
          </button>
          <div v-else class="grid aspect-[3/4] place-items-center gap-2 rounded-sm border-2 border-dashed border-rule-strong p-4 text-center">
            <ImageOff :size="22" class="text-faint" aria-hidden="true" />
            <span class="text-xs text-muted">{{ rendering(c) ? 'Rendering…' : 'Not rendered yet' }}</span>
          </div>
          <span v-if="render(c).idle && !render(c).current && !rendering(c)" class="chip chip-amber absolute top-2 left-2">
            <TriangleAlert :size="12" aria-hidden="true" /> Changed: re-render
          </span>
          <span v-else-if="render(c).idle && rendering(c)" class="chip absolute top-2 left-2">Rendering…</span>
        </div>

        <div class="flex items-center gap-2" :class="!compact && 'mt-3'">
          <span class="size-4 shrink-0 rounded-full border-2 border-ink" :style="{ background: c.top.color ?? undefined }" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-semibold">{{ c.name }}</span>
            <span v-if="!compact" class="block truncate text-xs text-muted">{{ c.id }}<template v-if="c.approved_at"> · approved {{ shortDate(c.approved_at) }}</template></span>
          </span>
          <!-- compact: every action lives in this menu -->
          <details v-if="compact" class="relative shrink-0">
            <summary class="btn btn-secondary size-8 cursor-pointer list-none justify-center p-0" :aria-label="`Actions for ${c.name}`"><Ellipsis :size="16" aria-hidden="true" /></summary>
            <div class="raised absolute right-0 z-20 mt-1 flex w-44 flex-col gap-1 p-1" role="menu" @click="closeMenu">
              <RouterLink :to="{ path: `/series/${series.slug}/cast/${c.id}`, query: { back: route.fullPath } }" class="btn btn-secondary justify-start" role="menuitem"><Pencil :size="14" aria-hidden="true" /> Edit</RouterLink>
              <button class="btn btn-secondary justify-start" role="menuitem" :disabled="!render(c).sheet" :title="render(c).sheet ? undefined : 'render it first'"
                @click="zoom(render(c).sheet!, `${c.name}: every pose`)"><ZoomIn :size="14" aria-hidden="true" /> Preview</button>
              <button class="btn btn-secondary justify-start" role="menuitem" :disabled="!!renderReason(c)" :title="renderReason(c) ?? undefined"
                @click="renderCast([c], `${c.name} render`)"><RefreshCw :size="14" :class="{ 'animate-spin': rendering(c) }" aria-hidden="true" /> {{ rendering(c) ? 'Rendering…' : render(c).sheet ? 'Re-render' : 'Render' }}</button>
              <button v-if="!c.approved_at" class="btn btn-secondary justify-start" role="menuitem" :disabled="!!approveReason(c)" :title="approveReason(c) ?? undefined"
                @click="approve(c)"><Check :size="14" aria-hidden="true" /> Approve</button>
              <button class="btn btn-secondary justify-start text-red-ink" role="menuitem" :disabled="busy" @click="remove(c)"><Trash2 :size="14" aria-hidden="true" /> Remove</button>
            </div>
          </details>
        </div>

        <div v-if="!compact" class="mt-3 flex flex-wrap items-center gap-2">
          <RouterLink :to="{ path: `/series/${series.slug}/cast/${c.id}`, query: { back: route.fullPath } }" class="btn btn-secondary" :aria-label="`Edit ${c.name}`">
            <Pencil :size="14" aria-hidden="true" /> Edit
          </RouterLink>
          <button class="btn btn-secondary" :disabled="!!renderReason(c)" :title="renderReason(c) ?? undefined"
            :aria-label="`Re-render ${c.name}`" @click="renderCast([c], `${c.name} render`)">
            <RefreshCw :size="14" :class="{ 'animate-spin': rendering(c) }" aria-hidden="true" /> {{ rendering(c) ? 'Rendering…' : render(c).sheet ? 'Re-render' : 'Render' }}
          </button>
          <button class="btn btn-secondary size-9 justify-center p-0" :disabled="busy" :title="busy ? 'a job is running in this series' : undefined"
            :aria-label="`Remove ${c.name}`" @click="remove(c)">
            <Trash2 :size="14" aria-hidden="true" />
          </button>
          <Switch v-if="!c.approved_at" :on="false" :label="c.name" :reason="approveReason(c)" @request="approve(c)">
            <span class="sr-only">{{ c.name }}</span>
          </Switch>
        </div>
      </li>
    </ul>
  </section>
</template>
