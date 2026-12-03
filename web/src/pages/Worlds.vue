<script setup lang="ts">
import { Globe2, Plus } from 'lucide-vue-next'
import { computed } from 'vue'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import LibrarySection from '../components/LibrarySection.vue'
import PageHero from '../components/PageHero.vue'
import WorldMap from '../components/WorldMap.vue'
import { act, confirm } from '../composables/feedback'
import { refetchOn } from '../composables/live'
import { hit } from '../composables/paged'
import { useApi } from '../composables/useApi'

// Maps of connected places: each place is an existing set, so a story can @go from one to the next and film from the sky.
const { data, error, loading, reload, refresh } = useApi(async () => {
  const [worlds, sets] = await Promise.all([api.worlds(), api.sets()])
  return { worlds: worlds.worlds, names: Object.fromEntries(sets.custom.map((s) => [s.id, s.name])) }
})
refetchOn(() => null, () => null, refresh)
const shown = computed(() => (data.value?.worlds ?? []).filter((w) => hit(w.name, w.id)))

async function remove(w: { id: string; name: string }) {
  const ok = await confirm({ title: `Delete “${w.name}”?`, body: 'Its places stay as they are; stories that @go between them stop working.', confirm: 'Delete world', danger: true })
  if (ok && (await act(() => api.deleteWorld(w.id), 'World deleted'))) refresh()
}
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <div v-else-if="loading" class="skeleton h-96" aria-busy="true" aria-label="Loading worlds" />
  <div v-else>
    <PageHero title="Worlds" label="Library">
      {{ data?.worlds.length }} maps of connected places
      <template #actions>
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
</template>
