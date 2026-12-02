<script setup lang="ts">
import { Plus, SearchX, UserRound } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { api } from '../api/client'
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
    api.characters(), api.series(), api.wardrobe(), api.props(), api.creatures()])
  return { characters, series, wardrobe, props, creatures }
})
const items = computed(() => (data.value?.characters.custom ?? []).filter((c) => hit(c.name, c.id)))
const { page, pages, shown, size } = usePaged(() => items.value)
const library = computed(() => ({ props: data.value?.props.custom ?? [], wardrobe: data.value?.wardrobe.custom ?? [] }))
const build = (body: string) => allCreatures(data.value?.creatures).find((c) => c.id === body)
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
  <div v-else-if="loading" class="skeleton h-96" aria-busy="true" aria-label="Loading characters" />
  <div v-else>
    <PageHero title="Characters" label="Library">
      {{ data!.characters.custom.length }} characters any series can add to its cast
      <template #actions>
        <RouterLink to="/characters/new" class="btn btn-primary"><Plus :size="16" aria-hidden="true" /> New character</RouterLink>
      </template>
    </PageHero>
    <EmptyState v-if="!data!.characters.custom.length" :icon="UserRound" title="No characters yet" text="Create one here, then add it to any series." />
    <EmptyState v-else-if="!items.length" :icon="SearchX" title="No match" :text="`No character matches “${search}”.`" />
    <ul v-else class="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      <LibraryCard v-for="c in shown" :key="c.id" :name="c.name" :code="c.id" tag="character" :icon="UserRound"
        :edit-to="`/characters/${c.id}`" deletable :json="c" @delete="remove(c)">
        <template #preview>
          <WardrobePreview v-if="build(c.body)?.rig === 'humanoid'" :wear="c as unknown as Record<string, unknown>" :library="library" :build="build(c.body)?.build"
            :expression="c.default_expression" :seed="c.id" :label="c.name" class="h-full w-full" />
          <div v-else class="grid h-full place-items-center text-sm text-muted">{{ c.body }}</div>
        </template>
        <div class="flex gap-2 pt-2">
          <select v-model="target[c.id]" class="inset block h-10 min-w-0 flex-1 rounded-md px-3 text-sm text-ink outline-none focus:border-blue" :aria-label="`Series to add ${c.name} to`">
            <option value="" disabled>Add to series…</option>
            <option v-for="s in data!.series" :key="s.slug" :value="s.slug">{{ s.title }}</option>
          </select>
          <button type="button" class="btn btn-secondary" :disabled="!target[c.id]" @click="addTo(c)">Add</button>
        </div>
      </LibraryCard>
    </ul>
    <Pager v-model="page" :pages="pages" :total="items.length" :size="size" />
  </div>
</template>
