<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../api/client'
import { useApi } from '../composables/useApi'
import PageHero from '../components/PageHero.vue'
import { act } from '../composables/feedback'
import { slugify } from '../lib/slug'

const router = useRouter()

const title = ref('')
const slug = ref('')
const slugEdited = ref(false)
const aspect = ref<'9:16' | '16:9'>('9:16')
watch(title, (t) => { if (!slugEdited.value) slug.value = slugify(t) })

// the library's characters (Characters page): tick the ones this series starts with
const { data: library } = useApi(() => api.characters())
const picked = ref<string[]>([])
const saving = ref(false)
const ready = computed(() => title.value.trim() && slug.value)

async function create() {
  saving.value = true
  const body = { slug: slug.value, title: title.value.trim(), aspect: aspect.value,
    cast: (library.value?.custom ?? []).filter((c) => picked.value.includes(c.id)) } // more can be added later, from the series or any part
  const s = await act(() => api.createSeries(body), `Series “${body.title}” created`)
  saving.value = false
  if (s) router.push(`/series/${s.slug}`) // the series page: voice scripts with AI, cast, parts
}
const field = 'inset mt-1 block h-10 w-full rounded-md px-4 text-sm text-ink outline-none focus:border-blue'
</script>

<template>
  <div class="space-y-6">
    <RouterLink to="/series" class="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft :size="16" aria-hidden="true" /> All series</RouterLink>

    <PageHero title="New series" label="Title, folder and frame">
      <template #actions>
        <button class="btn btn-primary" form="new-series" :disabled="!ready || saving">{{ saving ? 'Creating…' : 'Create series' }}</button>
      </template>
    </PageHero>

    <form id="new-series" class="max-w-xl" @submit.prevent="create">
      <div class="grid gap-5">
        <label class="block text-xs font-semibold text-muted">Title
          <input v-model="title" required placeholder="Marathon 1904" :class="field" />
        </label>
        <label class="block text-xs font-semibold text-muted">Slug (folder name)
          <input v-model="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="marathon-1904" :class="field"
            @input="slugEdited = true" />
        </label>
        <label class="block text-xs font-semibold text-muted">Frame
          <select v-model="aspect" :class="field">
            <option value="9:16">9:16 tall (Shorts, Reels)</option>
            <option value="16:9">16:9 wide (YouTube)</option>
          </select>
        </label>
        <fieldset v-if="library?.custom.length">
          <legend class="text-xs font-semibold text-muted">Cast: start with characters from your library (optional)</legend>
          <div class="mt-2 grid gap-2 sm:grid-cols-2">
            <label v-for="c in library.custom" :key="c.id" class="inset flex items-center gap-2 rounded-md px-3 py-2 text-sm">
              <input v-model="picked" type="checkbox" :value="c.id" class="size-4" /> {{ c.name }}
            </label>
          </div>
          <p class="mt-1 text-xs text-muted">Each is copied into the series, so editing it there never changes your library. You still approve them in the series.</p>
        </fieldset>
      </div>
    </form>
  </div>
</template>
