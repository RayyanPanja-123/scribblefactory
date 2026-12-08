<script setup lang="ts">
import PageSkeleton from '../components/PageSkeleton.vue'
import { Mic, Plus, SearchX } from 'lucide-vue-next'
import { computed } from 'vue'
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

const { data, error, loading, reload } = useApi(() => api.voicePresets())
const items = computed(() => (data.value?.presets ?? []).filter((p) => hit(p.name, p.id)))
const { page, pages, shown, size } = usePaged(() => items.value)
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading voice presets" />
  <div v-else class="space-y-5">
    <PageHero title="Voice presets" label="Library">
      {{ data?.presets.length ?? 0 }} voice effects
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
    <div v-if="!data?.presets.length" class="py-10 text-center text-sm text-muted">No presets yet.</div>
    <EmptyState v-else-if="!items.length" :icon="SearchX" title="No match" :text="`No voice preset matches “${search}”.`" />
    <ul v-else class="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      <LibraryCard v-for="p in shown" :key="p.id" :name="p.name" :code="p.id" tag="voice effect"
        :note="`${p.speed_rate}× · ${p.pitch_shift_semitones >= 0 ? '+' : ''}${p.pitch_shift_semitones} st · ${p.target_lufs} LUFS`" :edit-to="`/voices/${p.id}`" :json="p">
        <template #preview><div class="grid h-full w-full place-items-center rounded-md bg-well text-muted" aria-hidden="true"><Mic :size="40" /></div></template>
      </LibraryCard>
    </ul>
    <Pager v-model="page" :pages="pages" :total="items.length" :size="size" />
  </div>
</template>
