<script setup lang="ts">
import HintBanner from '../components/HintBanner.vue'
import { shortName } from '../lib/aiName'
import { Backpack, Ellipsis, Plus, SearchX, Sparkles } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import PageHero from '../components/PageHero.vue'
import EmptyState from '../components/EmptyState.vue'
import AiGenerateModal from '../components/AiGenerateModal.vue'
import PropPreview from '../components/PropPreview.vue'
import { act, confirm } from '../composables/feedback'
import { refetchOn } from '../composables/live'
import { search } from '../composables/ui'
import { hit, usePaged } from '../composables/paged'
import Pager from '../components/Pager.vue'
import { useApi } from '../composables/useApi'
import { buildPrompt, importProp } from '../lib/propPrompt'

// Every prop a cast member can hold (one per hand): the built-ins and the library's custom ones, shared by every
// series, with who holds each.
const { data, error, loading, reload, refresh } = useApi(async () => {
  const [catalog, series] = await Promise.all([api.props(), api.allSeriesDetails()])
  return { catalog, series }
})
refetchOn(() => null, () => null, refresh)

const custom = computed(() => data.value?.catalog.custom ?? [])
// one list, filtered by the search button in the shell
const items = computed(() => custom.value.filter((o) => hit(o.name, o.id)))
const { page, pages, shown, size } = usePaged(() => items.value)
// ?ai=<id> (the story check's "Make <id> with AI"): open the generator for the id the story already uses
const aiQuery = useRoute().query.ai
const aiId = ref(typeof aiQuery === 'string' ? aiQuery : '')
const aiOpen = ref(!!aiId.value)
const aiPrompt = (description: string) => buildPrompt(shortName(description) || 'new-prop', custom.value.map((c) => c.id), description, aiId.value)
const aiParse = (text: string) => { const r = importProp(text); return { data: r.prop, error: r.error } }
const aiSave = async (data: unknown) => { await api.saveProp(data as Parameters<typeof api.saveProp>[0]); refresh() }
const holders = computed(() => {
  const by: Record<string, { slug: string; name: string; detail: string }[]> = {}
  for (const d of data.value?.series ?? [])
    for (const c of d.series.cast)
      for (const p of c.props) (by[p.kind] ??= []).push({ slug: d.series.slug, name: c.name, detail: `${p.hand} hand` })
  return by
})

// the server refuses (409, naming them) while a cast member holds it or a story's @do uses it
async function remove(o: { id: string; name: string }) {
  const ok = await confirm({ title: `Delete “${o.name}”?`, body: 'Only possible while nobody holds it and no story uses it in @do.', confirm: 'Delete prop', danger: true })
  if (ok && (await act(() => api.deleteProp(o.id), 'Prop deleted'))) refresh()
}
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <div v-else-if="loading" class="skeleton h-96" aria-busy="true" aria-label="Loading props" />
  <div v-else>
    <PageHero title="Props" label="Library">
      {{ custom.length }} things a cast member can hold, one per hand
      <template #actions>
        <details class="relative">
          <summary class="round-btn cursor-pointer list-none" aria-label="More ways to add"><Ellipsis :size="18" aria-hidden="true" /></summary>
          <div class="raised absolute right-0 z-10 mt-2 w-52 p-1">
            <button type="button" class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-well" @click="aiOpen = true; ($event.currentTarget as HTMLElement).closest('details')!.open = false"><Sparkles :size="16" aria-hidden="true" /> Generate with AI</button>
          </div>
        </details>
        <RouterLink to="/props/new" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New prop</RouterLink>
      </template>
    </PageHero>
    <HintBanner title="How props work">
        Custom props are shared by every series: any character can hold one once it’s assigned (left / right hand) when you
        create the series, or in its cast JSON as <code>"props": [{ "kind": "flag", "hand": "right" }]</code>. Stories use
        them too: <code>@do fred: eat apple</code>, <code>@do fred: give flag sam</code>. Changing a prop’s drawing clears
        the cast approval of everyone holding it.
      </HintBanner>
    <EmptyState v-if="!items.length" :icon="SearchX" title="No match" :text="`No prop matches “${search}”.`" />
    <ul v-else class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <LibraryCard v-for="o in shown" :key="o.id" tall cta :name="o.name" :code="o.id" tag="prop"
        :note="o.use_for ?? undefined" :users="holders[o.id] ?? []" used-by="held by"
        unused="nobody holds one yet" :icon="Backpack" :edit-to="`/props/${o.id}`"
        :deletable="!holders[o.id]?.length" :duplicate-to="`/props/new?from=${o.id}`" @delete="remove(o)">
        <template #preview><PropPreview :kind="o.id" :custom="custom" :label="`${o.name}`" only class="h-full w-full" /></template>
      </LibraryCard>
    </ul>
    <Pager v-model="page" :pages="pages" :total="items.length" :size="size" />
  </div>
  <AiGenerateModal :open="aiOpen" title="Generate a prop" description-hint="A red umbrella with a curved wooden handle" :prompt-builder="aiPrompt" :parser="aiParse" :save="aiSave" :initial="aiId.replaceAll('-', ' ')" @close="aiOpen = false; aiId = ''" @done="aiOpen = false; aiId = ''" />
</template>
