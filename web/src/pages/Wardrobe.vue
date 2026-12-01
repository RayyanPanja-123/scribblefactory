<script setup lang="ts">
import HintBanner from '../components/HintBanner.vue'
import { shortName } from '../lib/aiName'
import { Ellipsis, Plus, Shirt, Sparkles } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import PageHero from '../components/PageHero.vue'
import LibrarySection from '../components/LibrarySection.vue'
import AiGenerateModal from '../components/AiGenerateModal.vue'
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
const props = defineProps<{ slot?: string }>()
const custom = computed(() => data.value?.catalog.custom ?? [])
const bySlot = computed(() => SLOTS.filter((s) => !props.slot || s === props.slot)
  .map((slot) => ({ slot, items: wardrobeOptions(data.value?.catalog).filter((o) => o.slot === slot && hit(o.name, o.id)) })))
const worn = computed(() => Object.fromEntries(wardrobeOptions(data.value?.catalog)
  .map((o) => [o.id, wearers((data.value?.series ?? []) as never, o.id)])))
const colorOf = (id: string) => custom.value.find((w) => w.id === id)?.default_color ?? '#6b4f3a'
const aiOpen = ref(false)
const aiSlot = ref<Slot>(SLOTS.includes(props.slot as Slot) ? (props.slot as Slot) : 'top')
const aiPrompt = (description: string, choice?: string) => buildWardrobePrompt(shortName(description) || 'new-item', (choice || aiSlot.value) as Slot, wardrobeOptions(data.value?.catalog).map((x) => x.id), description)
const aiParse = (text: string, choice?: string) => { const r = importWardrobe(text, (choice || aiSlot.value) as Slot); return { data: r.item, error: r.error } }
const aiSave = async (data: unknown) => { await api.saveWardrobeItem(data as Parameters<typeof api.saveWardrobeItem>[0]); refresh() }

// the server refuses (409, naming them) while anyone wears it
async function remove(o: { id: string; name: string }) {
  const ok = await confirm({ title: `Delete “${o.name}”?`, body: 'Only possible while no cast member wears it.', confirm: 'Delete item', danger: true })
  if (ok && (await act(() => api.deleteWardrobeItem(o.id), 'Wardrobe item deleted'))) refresh()
}
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <div v-else-if="loading" class="skeleton h-96" aria-busy="true" aria-label="Loading wardrobe" />
  <div v-else>
    <PageHero :title="slot ? SLOT_LABEL[slot as Slot] ?? 'Wardrobe' : 'Wardrobe'" label="Library">
      <RouterLink v-if="slot" to="/wardrobe" class="underline">← All types</RouterLink>
      <template v-if="slot"> · {{ bySlot[0]?.items.length ?? 0 }} items</template>
      <template v-else>{{ wardrobeOptions(data?.catalog).length }} items in {{ SLOTS.length }} slots · {{ custom.length }} custom</template>
      <template v-if="slot" #actions>
        <details class="relative">
          <summary class="round-btn cursor-pointer list-none" aria-label="More ways to add"><Ellipsis :size="18" aria-hidden="true" /></summary>
          <div class="raised absolute right-0 z-10 mt-2 w-52 p-1">
            <button type="button" class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-well" @click="aiOpen = true; ($event.currentTarget as HTMLElement).closest('details')!.open = false"><Sparkles :size="16" aria-hidden="true" /> Generate with AI</button>
          </div>
        </details>
        <RouterLink v-if="slot" :to="`/wardrobe/new?slot=${slot}`" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New item</RouterLink>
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
    <div v-else class="space-y-12"><LibrarySection v-for="g in bySlot" :id="g.slot" :key="g.slot" :title="SLOT_LABEL[g.slot]" :count="g.items.length" :items="g.items">
      <template #default="{ items }"><LibraryCard v-for="o in items" :key="o.id" :name="o.name" :code="o.id" :tag="o.builtin ? 'built in' : 'custom'"
        :users="worn[o.id]" used-by="worn by" unused="nobody wears it" :icon="Shirt" :edit-to="o.builtin ? undefined : `/wardrobe/${o.id}`"
        :deletable="!o.builtin && !worn[o.id]?.length" readonly="hand-drawn: read only" :json="custom.find((c) => c.id === o.id)" @delete="remove(o)">
        <template #preview><WardrobePreview :id="o.id" :slot="o.slot" :custom="custom" :color="colorOf(o.id)" :label="`Stickman wearing ${o.name}`" class="h-full w-full" /></template>
      </LibraryCard></template>
    </LibrarySection></div>
  </div>
  <AiGenerateModal :open="aiOpen" title="Generate wardrobe" description-hint="A bright red baker's hat with a soft, floppy crown" choice-label="Wardrobe slot" :choice-options="SLOTS.map((s) => ({ value: s, label: SLOT_LABEL[s] }))" v-model:choice="aiSlot" :prompt-builder="aiPrompt" :parser="aiParse" :save="aiSave" @close="aiOpen = false" @done="aiOpen = false" />
</template>
