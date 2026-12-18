<script setup lang="ts">
import LibraryLayout from '../components/LibraryLayout.vue'
import PageSkeleton from '../components/PageSkeleton.vue'
import LibraryCard from '../components/LibraryCard.vue'
import { Package, Pencil, Plus, Sparkles, Truck } from 'lucide-vue-next'
import { computed, provide, ref } from 'vue'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import HintBanner from '../components/HintBanner.vue'
import PageHero from '../components/PageHero.vue'
import { hit, usePaged } from '../composables/paged'
import { search } from '../composables/ui'
import EmptyState from '../components/EmptyState.vue'
import Pager from '../components/Pager.vue'
import { useApi } from '../composables/useApi'
import type { WorldObject } from '../lib/objects'
import AiGenerateModal from '../components/AiGenerateModal.vue'
import BuilderGuideButton from '../components/BuilderGuideButton.vue'
import { importObject } from '../lib/objectPrompt'

const { data, error, loading, reload, refresh } = useApi(() => api.objects())
const items = computed(() => [...(data.value?.objects ?? [])].reverse().filter((o) => hit(o.name, o.id, o.category)))
provide('libraryRefresh', refresh)
const rail = computed(() => items.value.map((o) => ({ ...o, sub: o.id, meta: o.look === 'card' ? 'drawn' : 'built' })))
const aiOpen = ref(false)
const aiParse = (text: string) => { const r = importObject(text); return { data: r.object, error: r.error } }
const aiSave = async (value: unknown) => { const result = await api.saveObject(value as WorldObject); data.value = result }
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading World Items" />
  <div v-else class="space-y-5">
      <PageHero title="World Items" :label="`Reusable scene items. ${data?.objects.length ?? 0} items.`">
        <template #actions>
          <BuilderGuideButton kind="item" :taken="(data?.objects ?? []).map((x) => x.id)" />
          <button type="button" class="btn btn-secondary" @click="aiOpen = true"><Sparkles :size="16" aria-hidden="true" /> Generate with AI</button>
          <RouterLink to="/objects/new" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New item</RouterLink>
        </template>
      </PageHero>
      <HintBanner title="How World Items work">
        <ul>
          <li>A World Item is a reusable thing in a scene: planet, ship, car, crate, bench.</li>
          <li><strong>Built</strong> items are 3D pieces. They are placed in a set and stay there as scenery.</li>
          <li><strong>Drawn</strong> items are ink cards. A story puts one on stage with <code>@item tag: item</code>, switches its <em>states</em> (<code>@item tag: state landed</code>), flies it (<code>@do tag: fly left</code>) and removes it (<code>@item tag: remove</code>).</li>
          <li><strong>Animation</strong> makes a drawn item bob, spin or flow, optionally only in some states.</li>
          <li><strong>Interactions</strong> let cast members use a drawn item: open or close it, sit on it, push it or pick it up. <strong>Seats</strong> let them <code>enter</code> a vehicle and <code>drive</code> away in it.</li>
        </ul>
      </HintBanner>
      <LibraryLayout :items="rail" base="/objects" label="World items" new-to="/objects/new" empty="No World Items yet. Draw a planet or a ship, or build a barrel.">
        <template #thumb="{ item }"><component :is="item.look === 'card' ? Pencil : item.category === 'vehicle' ? Truck : Package" :size="18" class="text-muted" /></template>
      </LibraryLayout>
  </div>
  <AiGenerateModal :open="aiOpen" title="Add a World Item from AI" builder-hint="Not made one yet? Use Copy World Item Builder guide on this page, paste it into a new AI chat and describe the item there." :parser="aiParse" :save="aiSave" @close="aiOpen = false" @done="aiOpen = false" />
</template>
