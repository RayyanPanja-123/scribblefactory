<script setup lang="ts">
import { Clapperboard, FolderOpen, Layers, Plus, SearchX } from 'lucide-vue-next'
import { computed } from 'vue'
import { api } from '../api/client'
import Card from '../components/Card.vue'
import EmptyState from '../components/EmptyState.vue'
import ErrorCard from '../components/ErrorCard.vue'
import PageHero from '../components/PageHero.vue'
import { refetchOn } from '../composables/live'
import Pager from '../components/Pager.vue'
import { usePaged } from '../composables/paged'
import { useApi } from '../composables/useApi'
import { search, filterOption as status, statusChip } from '../composables/ui'

const { data, error, loading, reload, refresh } = useApi(api.series)
refetchOn(() => null, () => null, refresh)
const shown = computed(() => {
  const q = search.value.trim().toLowerCase()
  return [...(data.value ?? [])]
    .filter((s) => (status.value === 'all' || s.status === status.value)
      && (!q || s.title.toLowerCase().includes(q) || s.slug.includes(q)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.slug.localeCompare(b.slug))
})
const { page, pages, shown: pageItems, size } = usePaged(() => shown.value)
const filtered = computed(() => !!search.value.trim() || status.value !== 'all')
function clearFilters() { search.value = ''; status.value = 'all' }
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />

  <div v-else-if="loading" class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading series">
    <div v-for="i in 3" :key="i" class="skeleton h-44" />
  </div>

  <template v-else-if="data">
    <PageHero title="Series" :label="filtered ? `${shown.length} of ${data.length} shown` : `${data.length} in the library`">
      <template #actions>
        <RouterLink to="/new-series" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New series</RouterLink>
      </template>
    </PageHero>
    <EmptyState v-if="!data.length" :icon="Clapperboard" title="No series yet"
      text="Start one with the New series button." />
    <EmptyState v-else-if="!shown.length" :icon="SearchX" title="No match" :text="`Nothing matches “${search}”.`" />
    <!-- three to a row; each card has two clear actions -->
    <div v-else class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" role="list">
      <Card v-for="(s, i) in pageItems" :key="s.slug" role="listitem" :index="i" lift class="flex flex-col gap-5 p-6">
        <div class="min-w-0 flex-1">
          <span class="chip" :class="statusChip(s.status)">{{ s.status }}</span>
          <h2 class="mt-3 text-lg leading-tight font-bold text-balance">{{ s.title }}</h2>
          <p class="mt-1 flex items-center gap-1.5 text-sm text-muted"><code class="font-mono text-xs">{{ s.slug }}</code> · <Layers :size="14" aria-hidden="true" /> {{ s.part_count }} {{ s.part_count === 1 ? 'part' : 'parts' }}</p>
        </div>
        <div class="flex gap-2">
          <RouterLink :to="`/series/${s.slug}`" class="btn btn-secondary flex-1 justify-center"><FolderOpen :size="16" aria-hidden="true" /> Open</RouterLink>
          <RouterLink :to="`/series/${s.slug}/new-part`" class="btn btn-secondary flex-1 justify-center"><Plus :size="16" aria-hidden="true" /> Add part</RouterLink>
        </div>
      </Card>
    </div>
    <Pager v-model="page" :pages="pages" :total="shown.length" :size="size" />
  </template>
</template>
