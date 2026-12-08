<script setup lang="ts">
import PageSkeleton from '../components/PageSkeleton.vue'
import { Globe2, Plus, Sparkles } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { api } from '../api/client'
import AiGenerateModal from '../components/AiGenerateModal.vue'
import BuilderGuideButton from '../components/BuilderGuideButton.vue'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import LibrarySection from '../components/LibrarySection.vue'
import PageHero from '../components/PageHero.vue'
import WorldMap from '../components/WorldMap.vue'
import { act, confirm } from '../composables/feedback'
import { refetchOn } from '../composables/live'
import { hit } from '../composables/paged'
import { useApi } from '../composables/useApi'
import { importWorld } from '../lib/worldPrompt'
import { setLabel } from '../lib/worlds'

// Maps of connected places: each place is an existing set, so a story can @go from one to the next and film from the sky.
const { data, error, loading, reload, refresh } = useApi(async () => {
  const [worlds, sets] = await Promise.all([api.worlds(), api.sets()])
  const names = Object.fromEntries(sets.custom.map((s) => [s.id, s.name]))
  return { worlds: worlds.worlds, names, sets: [...sets.builtin.map((b) => b.id), ...sets.custom.map((c) => c.id)].map((id) => `${id} (${setLabel(id, names)})`) }
})
refetchOn(() => null, () => null, refresh)
const shown = computed(() => (data.value?.worlds ?? []).filter((w) => hit(w.name, w.id)))

const aiOpen = ref(false)
const aiParse = (text: string) => { const r = importWorld(text); return { data: r.world, error: r.error } }
const aiSave = async (data: unknown) => { await api.saveWorld(data as Parameters<typeof api.saveWorld>[0]); refresh() }

async function remove(w: { id: string; name: string }) {
  const ok = await confirm({ title: `Delete “${w.name}”?`, body: 'Its places stay as they are; stories that @go between them stop working.', confirm: 'Delete world', danger: true })
  if (ok && (await act(() => api.deleteWorld(w.id), 'World deleted'))) refresh()
}
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading worlds" />
  <div v-else>
    <PageHero title="Worlds" label="Library">
      {{ data?.worlds.length }} maps of connected places
      <template #actions>
        <BuilderGuideButton kind="world" :taken="(data?.worlds ?? []).map((w) => w.id)" :sets="data?.sets" />
        <button type="button" class="btn btn-secondary" @click="aiOpen = true"><Sparkles :size="16" aria-hidden="true" /> Paste from AI</button>
        <RouterLink to="/worlds/new" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New world</RouterLink>
      </template>
    </PageHero>
    <LibrarySection id="all" title="All worlds" :count="shown.length" :items="shown" empty="No worlds yet: make one to link sets into a map.">
      <template #default="{ items }"><LibraryCard v-for="w in items" :key="w.id" :name="w.name" :code="w.id"
        :tag="`${w.places.length} places`" :icon="Globe2" :json="w" :edit-to="`/worlds/${w.id}`" deletable @delete="remove(w)">
        <template #preview><WorldMap :world="w" :names="data?.names" /></template>
      </LibraryCard></template>
    </LibrarySection>
  </div>
  <AiGenerateModal :open="aiOpen" title="Add a world from AI" builder-hint="Not made one yet? Use Copy World Builder guide on the Worlds page, paste it into a new AI chat and describe the world there." :parser="aiParse" :save="aiSave" @close="aiOpen = false" @done="aiOpen = false" />
</template>
