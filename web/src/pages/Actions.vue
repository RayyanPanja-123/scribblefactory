<script setup lang="ts">
import PageSkeleton from '../components/PageSkeleton.vue'
import HintBanner from '../components/HintBanner.vue'
import { Sparkles } from 'lucide-vue-next'
import { computed, ref } from 'vue'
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

// the server refuses (409, naming the parts) while a story's @do uses it
async function remove(a: { id: string; name: string }) {
  const ok = await confirm({ title: `Delete “${a.name}”?`, body: 'Only possible while no story uses it in @do.', confirm: 'Delete action', danger: true })
  if (ok && (await act(() => api.deleteAction(a.id), 'Action deleted'))) refresh()
}
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading actions" />
  <div v-else-if="data">
    <PageHero title="Actions" label="Library">
      {{ data.do.length }} built in · {{ custom.length }} custom
      <template #actions>
        <BuilderGuideButton kind="action" :taken="[...(data?.do ?? []), ...custom.map((x) => x.id)]" />
        <button type="button" class="btn btn-primary" @click="aiOpen = true"><Sparkles :size="16" aria-hidden="true" /> Paste from AI</button>
      </template>
    </PageHero>
    <HintBanner title="How actions work">
        A story asks for one with <code>@do fred: salute</code> on the line before the narration it covers (see
        <RouterLink to="/help#do" class="underline">Help</RouterLink>). Custom actions are in-place moves made of keyframes:
        humanoids (every human) play them; other creatures stand idle through them.
      </HintBanner>
    <LibrarySection id="all" title="All actions" :count="all.length" :items="all" empty="No actions match.">
      <template #default="{ items }"><template v-for="a in items" :key="a.id">
        <LibraryCard v-if="a.custom" :name="a.custom.name" :code="`@do <cast>: ${a.id}`" tag="custom"
          :note="`${a.custom.duration} s · ${a.custom.loop ? 'loops' : 'plays once'} · ${a.custom.keys.length} keys${a.custom.requires_prop?.length ? ' · only holding ' + a.custom.requires_prop.join(' / ') : ''}`" :edit-to="`/actions/${a.id}`" deletable :json="a.custom" @delete="remove(a.custom)">
          <template #preview><ActionPreview :action="a.custom" :label="`Stickman playing ${a.custom.name}`" class="h-full w-full" /></template>
        </LibraryCard>
        <LibraryCard v-else :name="title(a.id)" :code="`@do <cast>: ${a.id}`" tag="built in" readonly="engine code: read only">
          <template #preview><WardrobePreview :pose="a.id" :label="`Stickman: ${a.id}`" class="h-full w-full" /></template>
        </LibraryCard>
      </template></template>
    </LibrarySection>
  </div>
  <AiGenerateModal :open="aiOpen" title="Add an action from AI" builder-hint="Not made one yet? Use Copy Action Builder guide on this page, paste it into a new AI chat and describe the move there." :parser="aiParse" :save="aiSave" :want-id="aiId" @close="aiOpen = false; aiId = ''" @done="aiOpen = false; aiId = ''" />
</template>
