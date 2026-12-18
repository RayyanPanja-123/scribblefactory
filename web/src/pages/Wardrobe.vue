<script setup lang="ts">
import LibraryLayout from '../components/LibraryLayout.vue'
import PageSkeleton from '../components/PageSkeleton.vue'
import HintBanner from '../components/HintBanner.vue'
import { Plus, Shirt, Sparkles } from 'lucide-vue-next'
import { computed, provide, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import PageHero from '../components/PageHero.vue'
import LibrarySection from '../components/LibrarySection.vue'
import AiGenerateModal from '../components/AiGenerateModal.vue'
import BuilderGuideButton from '../components/BuilderGuideButton.vue'
import WardrobePreview from '../components/WardrobePreview.vue'
import { act, confirm } from '../composables/feedback'
import { hit } from '../composables/paged'
import { refetchOn } from '../composables/live'
import { useApi } from '../composables/useApi'
import { SLOT_LABEL, SLOTS, buildWardrobePrompt, importWardrobe, wardrobeOptions, wearers, type Slot } from '../lib/wardrobe'

// Every wardrobe item a humanoid cast member can wear, by slot: the hand-drawn built-ins and the library's custom items,
// shared by every series, with who wears each.
const { data, error, loading, reload, refresh } = useApi(async () => {
  const [catalog, series] = await Promise.all([api.wardrobe(), api.allSeriesDetails()])
  return { catalog, series }
})
refetchOn(() => null, () => null, refresh)

// no slot = the list of types; /wardrobe/type/:slot = that type's items
const route = useRoute()
// the type comes from /wardrobe/type/:slot, or from the open item (/wardrobe/:id), or ?slot= on a new one
const slot = computed(() => {
  const p = route.params
  if (p.slot) return String(p.slot)
  if (p.id && p.id !== 'new') return wardrobeOptions(data.value?.catalog).find((o) => o.id === p.id)?.slot
  return typeof route.query.slot === 'string' && SLOTS.includes(route.query.slot as Slot) ? route.query.slot : undefined
})
provide('libraryRefresh', refresh)
const custom = computed(() => data.value?.catalog.custom ?? [])
const bySlot = computed(() => SLOTS.filter((s) => !slot.value || s === slot.value)
  .map((slot) => ({ slot, items: wardrobeOptions(data.value?.catalog).filter((o) => o.slot === slot && hit(o.name, o.id)) })))
const worn = computed(() => Object.fromEntries(wardrobeOptions(data.value?.catalog)
  .map((o) => [o.id, wearers((data.value?.series ?? []) as never, o.id)])))
const colorOf = (id: string) => custom.value.find((w) => w.id === id)?.default_color ?? '#6b4f3a'
const aiOpen = ref(false)
const aiParse = (text: string) => { const r = importWardrobe(text, SLOTS.includes(slot.value as Slot) ? (slot.value as Slot) : undefined); return { data: r.item, error: r.error } }
const aiSave = async (data: unknown) => { await api.saveWardrobeItem(data as Parameters<typeof api.saveWardrobeItem>[0]); refresh() }

const rail = computed(() => (bySlot.value[0]?.items ?? []).map((o) => ({ ...o, sub: o.id, meta: worn.value[o.id]?.length ? `worn ${worn.value[o.id].length}×` : o.builtin ? 'built in' : 'unused', to: o.builtin ? null : undefined })))
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading wardrobe" />
  <div v-else>
    <PageHero :title="slot ? SLOT_LABEL[slot as Slot] ?? 'Wardrobe' : 'Wardrobe'" :label="slot ? `${bySlot[0]?.items.length ?? 0} items` : `${wardrobeOptions(data?.catalog).length} items in ${SLOTS.length} slots, ${custom.length} custom`">
      <template v-if="slot" #actions>
        <BuilderGuideButton kind="wardrobe" :taken="wardrobeOptions(data?.catalog).map((x) => x.id)" />
        <button type="button" class="btn btn-secondary" @click="aiOpen = true"><Sparkles :size="16" aria-hidden="true" /> Generate with AI</button>
        <RouterLink :to="`/wardrobe/new?slot=${slot}`" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New item</RouterLink>
      </template>
    </PageHero>
    <HintBanner v-if="!slot" title="How the wardrobe works">
      <p>Clothing, hair and cosmetics for humanoid cast members. One item per slot (accessory and face: up to 3).</p>
      <ul>
        <li>In the cast JSON: <code>"hair": "wild_hair"</code>, or with a colour <code>"hair": {"id": "wild_hair", "color": "#e8e8e8"}</code>.</li>
        <li><code>null</code> means none. A look (<code>@look</code>) can swap any item; <code>"none"</code> takes one off.</li>
        <li>Items scale with every build and move with every pose.</li>
        <li>Changing an item clears the cast approval of everyone wearing it.</li>
      </ul>
    </HintBanner>
    <div v-if="!slot" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <RouterLink v-for="g in bySlot" :key="g.slot" :to="`/wardrobe/type/${g.slot}`" class="raised flex items-center gap-3 p-5 hover:bg-well">
        <Shirt :size="20" aria-hidden="true" />
        <span class="font-medium">{{ SLOT_LABEL[g.slot] }}</span>
        <span class="ml-auto text-sm text-muted">{{ g.items.length }}</span>
      </RouterLink>
    </div>
    <LibraryLayout v-else :items="rail" base="/wardrobe" :label="SLOT_LABEL[slot as Slot] ?? 'Wardrobe'" :new-to="`/wardrobe/new?slot=${slot}`">
      <template #thumb="{ item }"><WardrobePreview :id="item.id" :slot="item.slot" :custom="custom" :color="colorOf(item.id)" :label="item.name" class="h-full w-full" /></template>
      <template #readonly="{ item }">
        <h2 class="text-xl font-bold">{{ item.name }}</h2>
        <p class="mt-1 text-sm text-muted"><code class="font-mono">{{ item.id }}</code> · hand-drawn: read only</p>
        <div class="drawing mt-4 aspect-[3/4] w-56 rounded-[10px]"><WardrobePreview :id="item.id" :slot="item.slot" :custom="custom" :color="colorOf(item.id)" :label="`Stickman wearing ${item.name}`" class="h-full w-full" /></div>
      </template>
    </LibraryLayout>
  </div>
  <AiGenerateModal :open="aiOpen" title="Add a wardrobe item from AI" builder-hint="Not made one yet? Use Copy Wardrobe Builder guide on this page, paste it into a new AI chat and describe the item there." :parser="aiParse" :save="aiSave" @close="aiOpen = false" @done="aiOpen = false" />
</template>
