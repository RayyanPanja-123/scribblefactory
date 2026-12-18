<script setup lang="ts">
import LibraryLayout from '../components/LibraryLayout.vue'
import PageSkeleton from '../components/PageSkeleton.vue'
import HintBanner from '../components/HintBanner.vue'
import { Mountain, Plus, Sparkles } from 'lucide-vue-next'
import { computed, provide, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import PageHero from '../components/PageHero.vue'
import LibrarySection from '../components/LibrarySection.vue'
import AiGenerateModal from '../components/AiGenerateModal.vue'
import BuilderGuideButton from '../components/BuilderGuideButton.vue'
import SetPreview from '../components/SetPreview.vue'
import { act, confirm } from '../composables/feedback'
import { hit } from '../composables/paged'
import { refetchOn } from '../composables/live'
import { useApi } from '../composables/useApi'
import { builtinNote } from '../lib/sets'
import { importSet } from '../lib/setPrompt'

// Every place a story can happen (@set <name>): the engine's built-in sets and the library's custom ones, shared by
// every series.
const { data, error, loading, reload, refresh } = useApi(() => api.sets())
refetchOn(() => null, () => null, refresh)

const custom = computed(() => [...(data.value?.custom ?? [])].reverse()) // newest first
const { data: objectData } = useApi(() => api.objects()) // World Items the custom sets place
const all = computed(() => [
  ...(data.value?.builtin ?? []).map((b) => ({ id: b.id, name: b.id[0].toUpperCase() + b.id.slice(1).replace('_', ' '), kind: b.kind, builtin: true })),
  ...custom.value.map((c) => ({ id: c.id, name: c.name, kind: c.kind, builtin: false })),
])
// no kind = the list of types; /sets/type/:kind = that type's sets
const route = useRoute()
// the type comes from /sets/type/:kind, or from the open item (/sets/:id)
const kind = computed(() => {
  const p = route.params
  if (p.kind) return String(p.kind)
  if (p.id && p.id !== 'new') return all.value.find((s) => s.id === p.id)?.kind
  return undefined
})
provide('libraryRefresh', refresh)
const groups = computed(() => [
  { kind: 'indoor', title: 'Indoor', note: 'a floor and a back wall', items: all.value.filter((s) => s.kind === 'indoor' && hit(s.name, s.id)) },
  { kind: 'outdoor', title: 'Outdoor', note: 'floor and sky; walking lines become travelling shots', items: all.value.filter((s) => s.kind === 'outdoor' && hit(s.name, s.id)) },
].filter((g) => !kind.value || g.kind === kind.value))
// ?ai=<id> (the story check's "Make <id> with AI"): open the generator for the id the story already uses
const aiQuery = useRoute().query.ai
const aiId = ref(typeof aiQuery === 'string' ? aiQuery : '')
const aiOpen = ref(!!aiId.value)
const aiParse = (text: string) => { const r = importSet(text); return { data: r.set, error: r.error } }
const aiSave = async (data: unknown) => { await api.saveSet(data as Parameters<typeof api.saveSet>[0]); refresh() }

const rail = computed(() => (groups.value[0]?.items ?? []).map((s) => ({ ...s, sub: `@set ${s.id}`, meta: s.builtin ? 'built in' : '', to: s.builtin ? null : undefined })))
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading sets" />
  <div v-else>
    <PageHero :title="kind ? (groups[0]?.title ?? 'Sets') + ' sets' : 'Sets'" :label="kind ? `${groups[0]?.items.length ?? 0} sets` : `${all.length} places a story can happen, ${custom.length} custom`">
      <template #actions>
        <BuilderGuideButton kind="set" :taken="all.map((x) => x.id)" />
        <template v-if="kind"><button type="button" class="btn btn-secondary" @click="aiOpen = true"><Sparkles :size="16" aria-hidden="true" /> Generate with AI</button>
        <RouterLink to="/sets/new" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New set</RouterLink></template>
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
    <LibraryLayout v-else :items="rail" base="/sets" :label="`${groups[0]?.title} sets`" new-to="/sets/new">
      <template #thumb><Mountain :size="18" class="text-muted" /></template>
      <template #readonly="{ item }">
        <h2 class="text-xl font-bold">{{ item.name }}</h2>
        <p class="mt-1 text-sm text-muted"><code class="font-mono">@set {{ item.id }}</code> · built in, read only. {{ builtinNote(item.id) }}</p>
        <SetPreview :id="item.id" :custom="custom" :objects="objectData?.objects ?? []" :label="`The ${item.name} set, wide shot`" :w="270" :h="480" class="mt-4 aspect-[9/16] w-64 max-w-full" />
      </template>
    </LibraryLayout>
  </div>
  <AiGenerateModal :open="aiOpen" title="Add a set from AI" builder-hint="Not made one yet? Use Copy Set Builder guide on the Sets page, paste it into a new AI chat and describe the set there." :parser="aiParse" :save="aiSave" :want-id="aiId" @close="aiOpen = false; aiId = ''" @done="aiOpen = false; aiId = ''" />
</template>
