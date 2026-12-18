<script setup lang="ts">
import LibraryLayout from '../components/LibraryLayout.vue'
import PageSkeleton from '../components/PageSkeleton.vue'
import HintBanner from '../components/HintBanner.vue'
import { Plus, Sparkles } from 'lucide-vue-next'
import { computed, provide, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import ActionPreview from '../components/ActionPreview.vue'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import PageHero from '../components/PageHero.vue'
import LibrarySection from '../components/LibrarySection.vue'
import AiGenerateModal from '../components/AiGenerateModal.vue'
import BuilderGuideButton from '../components/BuilderGuideButton.vue'
import WardrobePreview from '../components/WardrobePreview.vue'
import { act, confirm } from '../composables/feedback'
import { hit } from '../composables/paged'
import { search } from '../composables/ui'
import { refetchOn } from '../composables/live'
import { useApi } from '../composables/useApi'
import { importAction } from '../lib/actionPrompt'

// Every move a story's @do can ask for: the engine's built-ins (code) and the library's custom ones (keyframes the
// stickman plays), shared by every series.
const { data, error, loading, reload, refresh } = useApi(() => api.actions())
refetchOn(() => null, () => null, refresh)
const title = (id: string) => id[0].toUpperCase() + id.slice(1).replaceAll('_', ' ')
const custom = computed(() => [...(data.value?.custom ?? [])].reverse()) // newest first
// what the search box leaves of each group
const all = computed(() => [
  ...(data.value?.do ?? []).filter((a) => hit(a, title(a))).map((id) => ({ id, custom: undefined })),
  ...custom.value.filter((a) => hit(a.name, a.id)).map((c) => ({ id: c.id, custom: c })),
])
// ?ai=<id> (the story check's "Make <id> with AI"): open the generator for the id the story already uses
const aiQuery = useRoute().query.ai
const aiId = ref(typeof aiQuery === 'string' ? aiQuery : '')
const aiOpen = ref(!!aiId.value)
const aiParse = (text: string) => { const r = importAction(text); return { data: r.action, error: r.error } }
const aiSave = async (data: unknown) => { await api.saveAction(data as Parameters<typeof api.saveAction>[0]); refresh() }

provide('libraryRefresh', refresh)
const rail = computed(() => all.value.map((a) => ({ id: a.id, name: a.custom?.name ?? title(a.id), custom: a.custom, sub: a.custom ? a.id : '@do ' + a.id, meta: a.custom ? '' : 'built in', to: a.custom ? undefined : null })))
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading actions" />
  <div v-else-if="data">
    <PageHero title="Actions" :label="`Moves a story can ask for with @do. ${data.do.length} built in, ${custom.length} custom.`">
      <template #actions>
        <BuilderGuideButton kind="action" :taken="[...(data?.do ?? []), ...custom.map((x) => x.id)]" />
        <button type="button" class="btn btn-secondary" @click="aiOpen = true"><Sparkles :size="16" aria-hidden="true" /> Generate with AI</button>
        <RouterLink to="/actions/new" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New action</RouterLink>
      </template>
    </PageHero>
    <HintBanner title="How actions work">
        A story asks for one with <code>@do fred: salute</code> on the line before the narration it covers (see
        <RouterLink to="/help#do" class="underline">Help</RouterLink>). Custom actions are in-place moves made of keyframes:
        humanoids (every human) play them; other creatures stand idle through them.
      </HintBanner>
    <LibraryLayout :items="rail" base="/actions" label="Actions" new-to="/actions/new">
      <template #thumb="{ item }">
        <ActionPreview v-if="item.custom" :action="item.custom" :label="item.name" class="h-full w-full" />
        <WardrobePreview v-else :pose="item.id" :label="item.name" class="h-full w-full" />
      </template>
      <template #readonly="{ item }">
        <h2 class="text-xl font-bold">{{ item.name }}</h2>
        <p class="mt-1 text-sm text-muted"><code class="font-mono">@do &lt;cast&gt;: {{ item.id }}</code> · built in, engine code: read only</p>
        <div class="drawing mt-4 aspect-[3/4] w-56 rounded-[10px]"><WardrobePreview :pose="item.id" :label="`Stickman: ${item.id}`" class="h-full w-full" /></div>
      </template>
    </LibraryLayout>
  </div>
  <AiGenerateModal :open="aiOpen" title="Add an action from AI" builder-hint="Not made one yet? Use Copy Action Builder guide on this page, paste it into a new AI chat and describe the move there." :parser="aiParse" :save="aiSave" :want-id="aiId" @close="aiOpen = false; aiId = ''" @done="aiOpen = false; aiId = ''" />
</template>
