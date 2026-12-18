<script setup lang="ts">
import LibraryLayout from '../components/LibraryLayout.vue'
import PageSkeleton from '../components/PageSkeleton.vue'
import HintBanner from '../components/HintBanner.vue'
import { DEFAULT_TOP_COLOR } from '../lib/wardrobe'
import { Plus, Sparkles } from 'lucide-vue-next'
import { computed, provide, ref } from 'vue'
import { api } from '../api/client'
import CreaturePreview from '../components/CreaturePreview.vue'
import CreatureSheet from '../components/CreatureSheet.vue'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import PageHero from '../components/PageHero.vue'
import LibrarySection from '../components/LibrarySection.vue'
import AiGenerateModal from '../components/AiGenerateModal.vue'
import BuilderGuideButton from '../components/BuilderGuideButton.vue'
import { act, confirm } from '../composables/feedback'
import { hit } from '../composables/paged'
import { search } from '../composables/ui'
import { refetchOn } from '../composables/live'
import { useApi } from '../composables/useApi'
import { importCreature } from '../lib/creatures'
import { RIG_LIST, RIG_NOTES, allCreatures, isBuiltinCreature, type Rig } from '../lib/creatures'

// Every body a cast member can have (default human): the engine's built-ins and the library's custom creatures, shared
// by every series, with who uses each.
const { data, error, loading, reload, refresh } = useApi(async () => {
  const [catalog, series] = await Promise.all([api.creatures(), api.allSeriesDetails()])
  return { catalog, series }
})
refetchOn(() => null, () => null, refresh)

const creatures = computed(() => allCreatures(data.value?.catalog))
const custom = computed(() => data.value?.catalog.custom.length ?? 0)
const users = computed(() => {
  const by: Record<string, { slug: string; name: string; color: string; detail?: string }[]> = {}
  for (const d of data.value?.series ?? [])
    for (const c of d.series.cast)
      (by[c.body] ??= []).push({ slug: d.series.slug, name: c.name, color: c.top.color ?? DEFAULT_TOP_COLOR,
        detail: c.headless || Object.values(c.looks ?? {}).some((l) => l.headless) ? 'headless' : undefined })
  return by
})
const shown = computed(() => creatures.value.filter((c) => hit(c.name, c.id, c.rig)))
const tagOf = (id: string) => `${creatures.value.find((c) => c.id === id)?.rig} · ${isBuiltinCreature(id) ? 'built in' : 'custom'}`

provide('libraryRefresh', refresh)
const rail = computed(() => shown.value.map((c) => ({ ...c, sub: c.id, meta: users.value[c.id]?.length ? `used ${users.value[c.id].length}×` : 'unused', to: isBuiltinCreature(c.id) ? null : undefined })))
const aiOpen = ref(false)
const aiParse = (text: string) => { const r = importCreature(text); return { data: r.creature, error: r.error } }
const aiSave = async (data: unknown) => { await api.saveCreature(data as Parameters<typeof api.saveCreature>[0]); refresh() }

</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading creatures" />
  <div v-else>
    <PageHero title="Creatures" :label="`Bodies for cast members. ${creatures.length} total, ${custom} custom.`">
      <template #actions>
        <BuilderGuideButton kind="creature" :taken="creatures.map((x) => x.id)" />
        <button type="button" class="btn btn-secondary" @click="aiOpen = true"><Sparkles :size="16" aria-hidden="true" /> Generate with AI</button>
        <RouterLink to="/creatures/new" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New creature</RouterLink>
      </template>
    </PageHero>
    <HintBanner title="How bodies work">
        Every cast member has a body: <code>"body": "cat"</code> in its cast entry (or the Body choice when you create a
        series), <code>human</code> when it says none. Humanoids are stickmen with their own proportions and head colour:
        face, expressions, costume and hands. Every other creature is drawn in the top colour and accent colour, with eyes
        and a mouth only; <code>"headless": true</code> swaps its head for a stump, and bipeds have hands. Changing a
        creature clears the cast approval of everyone using it.
      </HintBanner>
    <LibraryLayout :items="rail" base="/creatures" label="Creatures" new-to="/creatures/new">
      <template #thumb="{ item }"><CreaturePreview :creature="item" :color="users[item.id]?.[0]?.color" :label="item.name" class="h-full w-full" /></template>
      <template #readonly="{ item }"><CreatureSheet :key="item.id" :creature="item" :color="users[item.id]?.[0]?.color" :tag="tagOf(item.id)" @close="() => {}" /></template>
    </LibraryLayout>
  </div>
  <AiGenerateModal :open="aiOpen" title="Add a creature from AI" builder-hint="Not made one yet? Use Copy Creature Builder guide on this page, paste it into a new AI chat and describe the character there." :parser="aiParse" :save="aiSave" @close="aiOpen = false" @done="aiOpen = false" />
</template>
