<script setup lang="ts">
import HintBanner from '../components/HintBanner.vue'
import { shortName } from '../lib/aiName'
import { Ellipsis, Eye, Plus, Sparkles, X } from 'lucide-vue-next'
import { computed, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import PageHero from '../components/PageHero.vue'
import LibrarySection from '../components/LibrarySection.vue'
import AiGenerateModal from '../components/AiGenerateModal.vue'
import SetPreview from '../components/SetPreview.vue'
import { act, confirm } from '../composables/feedback'
import { hit } from '../composables/paged'
import { refetchOn } from '../composables/live'
import { useApi } from '../composables/useApi'
import { builtinNote } from '../lib/sets'
import { buildSetPrompt, importSet } from '../lib/setPrompt'

// Every place a story can happen (@set <name>): the engine's built-in sets and the library's custom ones, shared by
// every series.
const { data, error, loading, reload, refresh } = useApi(() => api.sets())
refetchOn(() => null, () => null, refresh)

const custom = computed(() => data.value?.custom ?? [])
const { data: objectData } = useApi(() => api.objects()) // World Items the custom sets place
// previews are slow to draw, so each card draws its set only when asked
const shown = reactive(new Set<string>())
const big = ref<{ id: string; name: string } | null>(null) // set open in the large view
const all = computed(() => [
  ...(data.value?.builtin ?? []).map((b) => ({ id: b.id, name: b.id[0].toUpperCase() + b.id.slice(1).replace('_', ' '), kind: b.kind, builtin: true })),
  ...custom.value.map((c) => ({ id: c.id, name: c.name, kind: c.kind, builtin: false })),
])
// no kind = the list of types; /sets/type/:kind = that type's sets
const props = defineProps<{ kind?: string }>()
const groups = computed(() => [
  { kind: 'indoor', title: 'Indoor', note: 'a floor and a back wall', items: all.value.filter((s) => s.kind === 'indoor' && hit(s.name, s.id)) },
  { kind: 'outdoor', title: 'Outdoor', note: 'floor and sky; walking lines become travelling shots', items: all.value.filter((s) => s.kind === 'outdoor' && hit(s.name, s.id)) },
].filter((g) => !props.kind || g.kind === props.kind))
// ?ai=<id> (the story check's "Make <id> with AI"): open the generator for the id the story already uses
const aiQuery = useRoute().query.ai
const aiId = ref(typeof aiQuery === 'string' ? aiQuery : '')
const aiOpen = ref(!!aiId.value)
const aiPrompt = (description: string) => buildSetPrompt(shortName(description) || 'new-set', all.value.map((x) => x.id), description, aiId.value)
const aiParse = (text: string) => { const r = importSet(text); return { data: r.set, error: r.error } }
const aiSave = async (data: unknown) => { await api.saveSet(data as Parameters<typeof api.saveSet>[0]); refresh() }

// the server refuses (409, naming the stories) while any part's story.md still has @set <id>
async function remove(s: { id: string; name: string }) {
  const ok = await confirm({ title: `Delete “${s.name}”?`, body: 'Only possible while no story uses it: change their @set lines first.', confirm: 'Delete set', danger: true })
  if (ok && (await act(() => api.deleteSet(s.id), 'Set deleted'))) refresh()
}
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <div v-else-if="loading" class="skeleton h-96" aria-busy="true" aria-label="Loading sets" />
  <div v-else>
    <PageHero :title="kind ? (groups[0]?.title ?? 'Sets') + ' sets' : 'Sets'" label="Library">
      <RouterLink v-if="kind" to="/sets" class="underline">← All types</RouterLink>
      <template v-if="kind"> · {{ groups[0]?.items.length ?? 0 }} sets</template>
      <template v-else>{{ all.length }} places a story can happen · {{ custom.length }} custom</template>
      <template v-if="kind" #actions>
        <details class="relative">
          <summary class="round-btn cursor-pointer list-none" aria-label="More ways to add"><Ellipsis :size="18" aria-hidden="true" /></summary>
          <div class="raised absolute right-0 z-10 mt-2 w-52 p-1">
            <button type="button" class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-well" @click="aiOpen = true; ($event.currentTarget as HTMLElement).closest('details')!.open = false"><Sparkles :size="16" aria-hidden="true" /> Generate with AI</button>
          </div>
        </details>
        <RouterLink :to="`/sets/new?kind=${kind}`" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New set</RouterLink>
      </template>
    </PageHero>
    <HintBanner v-if="!kind" title="How sets work">
      <p>Places a story can happen. Custom sets are shared by every series.</p>
      <ul>
        <li>A story picks one with a line like <code>@set kitchen</code> before the narration.</li>
        <li>Outdoor sets allow travelling shots (the world scrolls past walking actors); indoor ones have a back wall.</li>
        <li>Changing a set changes every part that uses it on its next render.</li>
      </ul>
    </HintBanner>
    <div v-if="!kind" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <RouterLink v-for="g in groups" :key="g.kind" :to="`/sets/type/${g.kind}`" class="raised flex items-center gap-3 p-5 hover:bg-well">
        <span class="font-medium">{{ g.title }}</span>
        <span class="text-sm text-muted">{{ g.note }}</span>
        <span class="ml-auto text-sm text-muted">{{ g.items.length }}</span>
      </RouterLink>
    </div>
    <div v-else class="space-y-12"><LibrarySection v-for="g in groups" :id="g.kind" :key="g.kind" :title="g.title" :count="g.items.length" :items="g.items" :note="g.note">
      <template #default="{ items }"><LibraryCard v-for="s in items" :key="s.id" :name="s.name" :code="`@set ${s.id}`" :tag="s.builtin ? 'built in' : 'custom'"
        :note="s.builtin ? builtinNote(s.id) : undefined" :edit-to="s.builtin ? undefined : `/sets/${s.id}`" :deletable="!s.builtin"
        readonly="built in: read only" :json="custom.find((c) => c.id === s.id)" @delete="remove(s)">
        <template #preview>
          <button v-if="shown.has(s.id)" type="button" class="block h-full w-full" :aria-label="`Large view of ${s.name}`" title="Large view" @click="big = s">
            <SetPreview :id="s.id" :custom="custom" :objects="objectData?.objects ?? []" :label="`The ${s.name} set, wide shot`" class="h-full w-full" />
          </button>
          <button v-else type="button" class="flex h-full w-full flex-col items-center justify-center gap-1 rounded-md bg-well text-xs text-muted hover:text-ink" :aria-label="`Preview ${s.name}`" @click="shown.add(s.id)">
            <Eye :size="16" aria-hidden="true" /> Preview
          </button>
        </template>
      </LibraryCard></template>
    </LibrarySection></div>
  </div>
  <Teleport to="body">
    <div v-if="big" class="fixed inset-0 z-50 grid place-items-center bg-[var(--scrim)] p-4" role="presentation" @click.self="big = null" @keydown.esc="big = null">
      <section class="raised flex max-h-[calc(100vh-2rem)] flex-col gap-3 p-4 shadow-[var(--shadow-pop)]" role="dialog" aria-modal="true" aria-labelledby="set-big-title">
        <div class="flex items-center gap-3">
          <h2 id="set-big-title" class="font-display text-xl font-semibold">{{ big.name }}</h2>
          <code class="text-xs text-muted">@set {{ big.id }}</code>
          <button type="button" class="round-btn ml-auto" aria-label="Close" autofocus @click="big = null"><X :size="18" /></button>
        </div>
        <SetPreview :id="big.id" :custom="custom" :objects="objectData?.objects ?? []" :label="`The ${big.name} set, wide shot`" :w="540" :h="960" class="aspect-[9/16] h-[calc(100vh-7rem)] max-w-full" />
      </section>
    </div>
  </Teleport>
  <AiGenerateModal :open="aiOpen" title="Generate a set" description-hint="A rainy bus stop at night with a flickering lamp" :prompt-builder="aiPrompt" :parser="aiParse" :save="aiSave" :initial="aiId.replaceAll('-', ' ')" @close="aiOpen = false; aiId = ''" @done="aiOpen = false; aiId = ''" />
</template>
