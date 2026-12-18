<script setup lang="ts">
import LibraryLayout from '../components/LibraryLayout.vue'
import PageSkeleton from '../components/PageSkeleton.vue'
import { Mic, Plus } from 'lucide-vue-next'
import { computed, provide } from 'vue'
import { api } from '../api/client'
import EmptyState from '../components/EmptyState.vue'
import ErrorCard from '../components/ErrorCard.vue'
import HintBanner from '../components/HintBanner.vue'
import LibraryCard from '../components/LibraryCard.vue'
import PageHero from '../components/PageHero.vue'
import Pager from '../components/Pager.vue'
import { hit, usePaged } from '../composables/paged'
import { search } from '../composables/ui'
import { useApi } from '../composables/useApi'

const { data, error, loading, reload, refresh } = useApi(() => api.voicePresets())
const items = computed(() => (data.value?.presets ?? []).filter((p) => hit(p.name, p.id)))
provide('libraryRefresh', refresh)
const rail = computed(() => items.value.map((p) => ({ ...p, meta: `${p.speed_rate}×` })))
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading voice presets" />
  <div v-else class="space-y-5">
    <PageHero title="Voice presets" :label="`Effects on the TTS voice. ${data?.presets.length ?? 0} presets.`">
      <template #actions>
        <router-link to="/voices/new" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New preset</router-link>
      </template>
    </PageHero>
    <HintBanner title="How voice presets work">
      <ul>
        <li>A preset is an effect on the TTS voice: it levels the volume, cuts the pauses, flattens and shifts the pitch, speeds it up and sets the loudness.</li>
        <li>Pick one for a series narrator or a cast member in their <strong>Voice effect</strong> menu. Changing a preset makes the voices that use it stale, so the next run speaks them again.</li>
        <li>To make a variation, open a preset and save it under a new name.</li>
      </ul>
    </HintBanner>
    <LibraryLayout :items="rail" base="/voices" label="Voice presets" new-to="/voices/new">
      <template #thumb><Mic :size="18" class="text-muted" /></template>
    </LibraryLayout>
  </div>
</template>
