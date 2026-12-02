<script setup lang="ts">
import { shortName } from '../lib/aiName'
import LibraryCard from '../components/LibraryCard.vue'
import { Box, Ellipsis, Package, Pencil, SearchX, Sparkles, Truck } from 'lucide-vue-next'
import { computed, ref } from 'vue'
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
import { buildObjectPrompt, importObject } from '../lib/objectPrompt'

const { data, error, loading, reload } = useApi(() => api.objects())
const items = computed(() => (data.value?.objects ?? []).filter((o) => hit(o.name, o.id, o.category)))
const { page, pages, shown, size } = usePaged(() => items.value)
const aiOpen = ref(false)
const aiPrompt = (description: string) => buildObjectPrompt(shortName(description), data.value?.objects.map((x) => x.id) ?? [], description)
const aiParse = (text: string) => { const r = importObject(text); return { data: r.object, error: r.error } }
const aiSave = async (value: unknown) => { const result = await api.saveObject(value as WorldObject); data.value = result }
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <div v-else-if="loading" class="skeleton h-96" aria-busy="true" aria-label="Loading World Items" />
  <div v-else class="space-y-5">
      <PageHero title="World Items" label="Library">
        {{ data?.objects.length ?? 0 }} reusable scene items
        <template #actions>
          <details class="relative">
            <summary class="round-btn cursor-pointer list-none" aria-label="More ways to add"><Ellipsis :size="18" aria-hidden="true" /></summary>
            <div class="raised absolute right-0 z-10 mt-2 w-52 p-1">
              <button type="button" class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-well" @click="aiOpen = true; ($event.currentTarget as HTMLElement).closest('details')!.open = false"><Sparkles :size="16" aria-hidden="true" /> Build with AI</button>
            </div>
          </details>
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
      <div v-if="!data?.objects.length" class="py-10 text-center text-sm text-muted">No World Items yet. Draw a planet or a ship, or build a barrel.</div>
      <EmptyState v-else-if="!items.length" :icon="SearchX" title="No match" :text="`No World Item matches “${search}”.`" />
      <ul v-else class="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        <LibraryCard v-for="o in shown" :key="o.id" :name="o.name" :code="o.id" :tag="o.look === 'card' ? `drawn ${o.draw ?? 'shapes'}` : 'built'"
          :note="[o.category, o.states?.length ? `states ${o.states.join(', ')}` : ''].filter(Boolean).join(' · ')" :edit-to="`/objects/${o.id}`" :json="o">
          <template #preview><div class="grid h-full w-full place-items-center rounded-md bg-well text-muted" aria-hidden="true"><component :is="o.look === 'card' ? Pencil : o.category === 'vehicle' ? Truck : o.category === 'container' ? Package : Box" :size="40" /></div></template>
        </LibraryCard>
      </ul>
      <Pager v-model="page" :pages="pages" :total="items.length" :size="size" />
  </div>
  <AiGenerateModal :open="aiOpen" title="Generate a built World Item" description-hint="A wooden maple syrup barrel with metal hoops, large enough for two thieves to carry" :prompt-builder="aiPrompt" :parser="aiParse" :save="aiSave" @close="aiOpen = false" @done="aiOpen = false" />
</template>
