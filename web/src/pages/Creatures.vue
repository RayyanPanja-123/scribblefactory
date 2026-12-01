<script setup lang="ts">
import HintBanner from '../components/HintBanner.vue'
import { shortName } from '../lib/aiName'
import { DEFAULT_TOP_COLOR } from '../lib/wardrobe'
import { Ellipsis, Maximize2, PawPrint, Plus, Sparkles } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { api } from '../api/client'
import CreaturePreview from '../components/CreaturePreview.vue'
import CreatureSheet from '../components/CreatureSheet.vue'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import PageHero from '../components/PageHero.vue'
import LibrarySection from '../components/LibrarySection.vue'
import AiGenerateModal from '../components/AiGenerateModal.vue'
import { act, confirm } from '../composables/feedback'
import { hit } from '../composables/paged'
import { search } from '../composables/ui'
import { refetchOn } from '../composables/live'
import { useApi } from '../composables/useApi'
import { buildCreaturePrompt, importCreature } from '../lib/creatures'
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
const byRig = computed(() => RIG_LIST.map((rig) => ({ rig, items: creatures.value.filter((c) => c.rig === rig && hit(c.name, c.id, rig)) }))
  .filter((g) => g.items.length || !search.value.trim()))
const tagOf = (id: string) => (isBuiltinCreature(id) ? 'built in' : 'custom')

// the open model sheet (one at a time, under its rig's group); closing hands focus back to the card's drawing
const open = ref<string | null>(null)
const sheet = computed(() => creatures.value.find((c) => c.id === open.value) ?? null)
const toggle = (id: string) => { open.value = open.value === id ? null : id }
async function close() {
  const id = open.value
  open.value = null
  await nextTick()
  document.getElementById(`sheet-btn-${id}`)?.focus()
}
const aiOpen = ref(false)
const aiRig = ref<Rig>('quadruped')
const aiPrompt = (description: string, choice?: string) => buildCreaturePrompt(shortName(description) || 'new-creature', (choice || aiRig.value) as Rig, creatures.value.map((x) => x.id), description)
const aiParse = (text: string) => { const r = importCreature(text); return { data: r.creature, error: r.error } }
const aiSave = async (data: unknown) => { await api.saveCreature(data as Parameters<typeof api.saveCreature>[0]); refresh() }

// the server refuses (409, naming them) while a cast member has it as its body
async function remove(o: { id: string; name: string }) {
  const ok = await confirm({ title: `Delete “${o.name}”?`, body: 'Only possible while no cast member uses it.', confirm: 'Delete creature', danger: true })
  if (ok && (await act(() => api.deleteCreature(o.id), 'Creature deleted'))) refresh()
}
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <div v-else-if="loading" class="skeleton h-96" aria-busy="true" aria-label="Loading creatures" />
  <div v-else>
    <PageHero title="Creatures" label="Library">
      {{ creatures.length }} bodies for cast members · {{ custom }} custom
      <template #actions>
        <details class="relative">
          <summary class="round-btn cursor-pointer list-none" aria-label="More ways to add"><Ellipsis :size="18" aria-hidden="true" /></summary>
          <div class="raised absolute right-0 z-10 mt-2 w-52 p-1">
            <button type="button" class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-well" @click="aiOpen = true; ($event.currentTarget as HTMLElement).closest('details')!.open = false"><Sparkles :size="16" aria-hidden="true" /> Generate with AI</button>
          </div>
        </details>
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
    <div class="space-y-12"><LibrarySection v-for="g in byRig" :id="g.rig" :key="g.rig" :title="g.rig[0].toUpperCase() + g.rig.slice(1)" :count="g.items.length" :items="g.items" :note="RIG_NOTES[g.rig]"
      :empty="`No ${g.rig} bodies yet.`">
      <template #default="{ items }"><LibraryCard v-for="c in items" :key="c.id" tall :name="c.name" :code="c.id" :tag="tagOf(c.id)"
        :class="{ 'border-ink!': open === c.id }"
        :users="users[c.id] ?? []" unused="no cast member yet" :icon="PawPrint" :json="c"
        :edit-to="isBuiltinCreature(c.id) ? `/creatures/new?from=${c.id}` : `/creatures/${c.id}`" :edit-label="isBuiltinCreature(c.id) ? 'Copy' : 'Edit'"
        :deletable="!isBuiltinCreature(c.id) && !users[c.id]?.length" @delete="remove(c)">
        <template #preview>
          <button :id="`sheet-btn-${c.id}`" type="button" class="group relative block h-full w-full cursor-zoom-in rounded-md"
            :aria-expanded="open === c.id" :aria-controls="`sheet-${c.id}`" :aria-label="`${c.name}: show every pose`" @click="toggle(c.id)">
            <CreaturePreview :creature="c" :color="users[c.id]?.[0]?.color" :label="`${c.name}, standing`" class="h-full w-full" />
            <span class="chip absolute right-2 bottom-2 transition-colors group-hover:bg-ink group-hover:text-(--on-ink)">
              <Maximize2 :size="12" aria-hidden="true" /> {{ open === c.id ? 'Showing poses' : 'All poses' }}</span>
          </button>
        </template>
      </LibraryCard></template>
      <template #after>
        <CreatureSheet v-if="sheet?.rig === g.rig" :key="sheet.id" :creature="sheet" :color="users[sheet.id]?.[0]?.color" :tag="tagOf(sheet.id)" @close="close" />
      </template>
    </LibrarySection></div>
  </div>
  <AiGenerateModal :open="aiOpen" title="Generate a creature" description-hint="A grumpy goose with a long neck" choice-label="Body rig" :choice-options="RIG_LIST.map((r) => ({ value: r, label: r }))" v-model:choice="aiRig" :prompt-builder="aiPrompt" :parser="aiParse" :save="aiSave" @close="aiOpen = false" @done="aiOpen = false" />
</template>
