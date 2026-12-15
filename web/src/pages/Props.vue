<script setup lang="ts">
import PageSkeleton from '../components/PageSkeleton.vue'
import HintBanner from '../components/HintBanner.vue'
import { Plus, Sparkles } from 'lucide-vue-next'
import { computed, provide, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import PageHero from '../components/PageHero.vue'
import AiGenerateModal from '../components/AiGenerateModal.vue'
import BuilderGuideButton from '../components/BuilderGuideButton.vue'
import PropPreview from '../components/PropPreview.vue'
import { refetchOn } from '../composables/live'
import { search } from '../composables/ui'
import { hit } from '../composables/paged'
import { useApi } from '../composables/useApi'
import { importProp } from '../lib/propPrompt'

// Every prop a cast member can hold (one per hand): the built-ins and the library's custom ones, shared by every
// series, with who holds each.
const { data, error, loading, reload, refresh } = useApi(async () => {
  const [catalog, series] = await Promise.all([api.props(), api.allSeriesDetails()])
  return { catalog, series }
})
refetchOn(() => null, () => null, refresh)
provide('libraryRefresh', refresh)

const custom = computed(() => [...(data.value?.catalog.custom ?? [])].reverse()) // newest first
// one list, filtered by the search button in the shell
const items = computed(() => custom.value.filter((o) => hit(o.name, o.id)))
const selected = computed(() => String(useRoute().params.id ?? ''))
// ?ai=<id> (the story check's "Make <id> with AI"): open the generator for the id the story already uses
const aiQuery = useRoute().query.ai
const aiId = ref(typeof aiQuery === 'string' ? aiQuery : '')
const aiOpen = ref(!!aiId.value)
const aiParse = (text: string) => { const r = importProp(text); return { data: r.prop, error: r.error } }
const aiSave = async (data: unknown) => { await api.saveProp(data as Parameters<typeof api.saveProp>[0]); refresh() }
const holders = computed(() => {
  const by: Record<string, { slug: string; name: string; detail: string }[]> = {}
  for (const d of data.value?.series ?? [])
    for (const c of d.series.cast)
      for (const p of c.props) (by[p.kind] ??= []).push({ slug: d.series.slug, name: c.name, detail: `${p.hand} hand` })
  return by
})

</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading props" />
  <div v-else>
    <PageHero title="Props" :label="`Things a cast member can hold, one per hand. ${custom.length} props.`">
      <template #actions>
        <BuilderGuideButton kind="prop" :taken="custom.map((c) => c.id)" />
        <button type="button" class="btn btn-secondary" @click="aiOpen = true"><Sparkles :size="16" aria-hidden="true" /> Generate with AI</button>
        <RouterLink to="/props/new" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New prop</RouterLink>
      </template>
    </PageHero>
    <HintBanner title="How props work">
      Custom props are shared by every series: any character can hold one once it’s assigned (left / right hand) when you
      create the series, or in its cast JSON as <code>"props": [{ "kind": "flag", "hand": "right" }]</code>. Stories use
      them too: <code>@do fred: eat apple</code>, <code>@do fred: give flag sam</code>. Changing a prop’s drawing clears
      the cast approval of everyone holding it.
    </HintBanner>
    <!-- list rail + editor pane; the selected prop lives in the URL (/props/:id) -->
    <div class="card flex flex-wrap overflow-hidden">
      <ul aria-label="Props" class="m-0 flex max-h-[calc(100dvh-16rem)] min-w-60 flex-[0_1_300px] list-none flex-col gap-0.5 overflow-y-auto border-r border-rule bg-well p-1.5">
        <li v-if="!items.length" class="p-3 text-sm text-muted">{{ search ? `No prop matches “${search}”.` : 'No props yet.' }}</li>
        <li v-for="o in items" :key="o.id">
          <RouterLink :to="`/props/${o.id}`" class="flex items-center gap-2.5 rounded-lg p-2 text-ink no-underline hover:bg-[var(--raised)]"
            :class="{ 'bg-[var(--raised)] shadow-[var(--shadow)]': selected === o.id }" :aria-current="selected === o.id ? 'page' : undefined">
            <span class="drawing grid size-9 shrink-0 place-items-center overflow-hidden rounded-[7px]" aria-hidden="true"><PropPreview :kind="o.id" :custom="custom" :label="o.name" only class="h-full w-full" /></span>
            <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-sm" :class="selected === o.id ? 'font-semibold' : 'font-medium'">{{ o.name }}</span><code class="truncate font-mono text-[11px] text-muted">{{ o.id }}</code></span>
            <span class="text-[11px] text-muted">{{ holders[o.id]?.length ? `held by ${holders[o.id].length}` : 'unused' }}</span>
          </RouterLink>
        </li>
      </ul>
      <section class="min-w-0 flex-[1_1_420px] p-5" aria-label="Edit prop">
        <RouterView />
        <p v-if="!selected" class="py-16 text-center text-sm text-muted">Pick a prop on the left to edit it, or <RouterLink to="/props/new" class="underline">make a new one</RouterLink>.</p>
      </section>
    </div>
  </div>
  <AiGenerateModal :open="aiOpen" title="Add a prop from AI" builder-hint="Not made one yet? Use Copy Prop Builder guide on the Props page, paste it into a new AI chat and describe the prop there." :parser="aiParse" :save="aiSave" :want-id="aiId" @close="aiOpen = false; aiId = ''" @done="aiOpen = false; aiId = ''" />
</template>
