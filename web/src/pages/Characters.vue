<script setup lang="ts">
import PageSkeleton from '../components/PageSkeleton.vue'
import { Plus, SearchX, UserRound } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { api } from '../api/client'
import CreaturePreview from '../components/CreaturePreview.vue'
import EmptyState from '../components/EmptyState.vue'
import ErrorCard from '../components/ErrorCard.vue'
import LibraryCard from '../components/LibraryCard.vue'
import PageHero from '../components/PageHero.vue'
import WardrobePreview from '../components/WardrobePreview.vue'
import { act, confirm } from '../composables/feedback'
import { search } from '../composables/ui'
import { hit, usePaged } from '../composables/paged'
import Pager from '../components/Pager.vue'
import { useApi } from '../composables/useApi'
import { allCreatures } from '../lib/creatures'

// Library characters: cast templates (outfit, props, looks, voice) made outside any series. "Add to series" copies
// one into that series' cast, where it renders and is approved on its own; later edits here don't reach the copy.
const { data, error, loading, reload, refresh } = useApi(async () => {
  const [characters, series, wardrobe, props, creatures] = await Promise.all([
    api.characters(), api.allSeriesDetails(), api.wardrobe(), api.props(), api.creatures()])
  return { characters, series, wardrobe, props, creatures }
})
const library = computed(() => ({ props: data.value?.props.custom ?? [], wardrobe: data.value?.wardrobe.custom ?? [] }))
const build = (body: string) => allCreatures(data.value?.creatures).find((c) => c.id === body)
// One flat list. A character belongs to no series: it is used in series, wherever a cast copy of it exists. Cast that
// exists only inside a series (no library template) is listed too, edited there.
type Entry = Record<string, any> & { id: string; name: string; body: string; users: { slug: string; name: string }[]; home?: string }
const all = computed<Entry[]>(() => {
  const map = new Map<string, Entry>()
  for (const c of data.value?.characters.custom ?? []) map.set(c.id, { ...c, users: [] } as Entry)
  for (const { series: s } of data.value?.series ?? []) for (const c of s.cast) {
    const e = map.get(c.id) ?? { ...c, users: [], home: s.slug } as Entry
    e.users.push({ slug: s.slug, name: s.title })
    map.set(c.id, e)
  }
  return [...map.values()]
})
const items = computed(() => all.value.filter((c) => hit(c.name, c.id)))
const { page, pages, shown, size } = usePaged(() => items.value)
const target = ref<Record<string, string>>({}) // character id -> chosen series slug

async function addTo(c: { id: string; name: string }) {
  const slug = target.value[c.id]
  if (!slug) return
  const { approved_at: _, ...entry } = c as Record<string, unknown>
  await act(() => api.addCast(slug, [entry]), `${c.name} added to ${slug}: render it there`)
}
async function remove(c: { id: string; name: string }) {
  if (await confirm({ title: `Delete “${c.name}”?`, body: 'Copies already in a series stay there.', confirm: 'Delete character', danger: true })
    && (await act(() => api.deleteCharacter(c.id), 'Character deleted'))) refresh()
}
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <PageSkeleton v-else-if="loading" kind="grid" label="Loading characters" />
  <div v-else>
    <PageHero title="Characters" label="Library">
      {{ all.length }} characters any series can use
      <template #actions>
        <RouterLink to="/characters/new" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New character</RouterLink>
      </template>
    </PageHero>
    <EmptyState v-if="!all.length" :icon="UserRound" title="No characters yet" text="Create one here, then add it to any series." />
    <EmptyState v-else-if="!items.length" :icon="SearchX" title="No match" :text="`No character matches “${search}”.`" />
    <ul v-else class="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      <LibraryCard v-for="c in shown" :key="c.id" :name="c.name" :code="c.id" tag="character" :icon="UserRound"
        :edit-to="c.home ? `/series/${c.home}/cast/${c.id}` : `/characters/${c.id}`" :deletable="!c.home" :json="c"
        :users="c.users" used-by="used in" unused="not used in any series" @delete="remove(c)">
        <template #preview>
          <WardrobePreview v-if="build(c.body)?.rig === 'humanoid'" :wear="c" :library="library" :build="build(c.body)?.build"
            :expression="c.default_expression" :seed="c.id" :label="c.name" class="h-full w-full" />
          <CreaturePreview v-else-if="build(c.body)" :creature="build(c.body)!" :color="c.top?.color" :wear="c" :library="library" :label="c.name" class="h-full w-full" />
          <div v-else class="grid h-full place-items-center text-sm text-muted">{{ c.body }}</div>
        </template>
        <div v-if="!c.home" class="flex gap-2 pt-2">
          <select v-model="target[c.id]" class="inset block h-10 min-w-0 flex-1 rounded-md px-3 text-sm text-ink outline-none focus:border-blue" :aria-label="`Series to add ${c.name} to`">
            <option value="" disabled>Add to series…</option>
            <option v-for="{ series: s } in data!.series" :key="s.slug" :value="s.slug">{{ s.title }}</option>
          </select>
          <button type="button" class="btn btn-secondary" :disabled="!target[c.id]" @click="addTo(c)">Add</button>
        </div>
      </LibraryCard>
    </ul>
    <Pager v-model="page" :pages="pages" :total="items.length" :size="size" />
  </div>
</template>
