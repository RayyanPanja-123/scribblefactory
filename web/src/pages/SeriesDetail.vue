<script setup lang="ts">
// Series page: loads the series and lays it out. The cast workflow lives in CastPanel, each part in PartCard,
// and what to do next is lib/seriesNext (pure, tested).
import { ArrowRight, CircleCheck, FileQuestion, Images, Plus, Save, Sparkles, Trash2 } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, type TtsVoice, type TtsVoices } from '../api/client'
import AiVoiceScripts from '../components/AiVoiceScripts.vue'
import CastPanel from '../components/CastPanel.vue'
import EmptyState from '../components/EmptyState.vue'
import ErrorCard from '../components/ErrorCard.vue'
import PageHero from '../components/PageHero.vue'
import PartCard from '../components/PartCard.vue'
import VoicePicker from '../components/VoicePicker.vue'
import { act, confirm } from '../composables/feedback'
import { castSheetJob, jobs, refetchOn } from '../composables/live'
import { useApi } from '../composables/useApi'
import { seriesNext } from '../lib/seriesNext'

const props = defineProps<{ slug: string }>()
const { data, error, loading, reload, refresh } = useApi(() => api.seriesDetail(props.slug))
refetchOn(() => props.slug, () => null, refresh)

const voiceOpen = ref(false)

// the narrator's TTS voice (parts with a TTS voice; null: the default in settings)
const narrator = ref<TtsVoice | null>(null)
const voices = ref<TtsVoices | null>(null)
api.ttsVoices().then((v) => { voices.value = v }).catch(() => {})
watch(() => data.value?.series.voice.tts, (v) => { narrator.value = v ?? null }, { immediate: true })
const narratorChanged = computed(() => JSON.stringify(narrator.value) !== JSON.stringify(series.value?.voice.tts ?? null))
const savingNarrator = ref(false)
async function saveNarrator() {
  savingNarrator.value = true
  if (await act(() => api.setNarrator(props.slug, narrator.value), 'Narrator voice saved')) refresh()
  savingNarrator.value = false
}
const castPanel = ref<InstanceType<typeof CastPanel>>()
const series = computed(() => data.value?.series)

const next = computed(() => {
  const d = data.value
  if (!d) return null
  return seriesNext({
    cast: d.series.cast.length,
    castApproved: d.series.cast.filter((c) => c.approved_at).length,
    castCurrent: Object.values(d.cast).filter((r) => r.current).length,
    sheetRendering: !!castSheetJob(props.slug),
    parts: d.parts.filter((p) => !p.missing).map((p) => ({
      id: p.id, number: p.number ?? 0, waiting: p.waiting,
      finished: !!p.approvals.final, started: Object.values(p.stages).some((s) => s === 'done'),
    })),
  })
})

const router = useRouter()
// the sections as tabs; a #cast link (Overview, "Go to the cast") opens the cast tab
const tab = ref(useRoute().hash === '#cast' ? 'cast' : 'parts')
const tabs = computed(() => [{ id: 'parts', label: `Parts (${data.value?.parts.length ?? 0})` }, { id: 'cast', label: `Cast (${series.value?.cast.length ?? 0})` }, { id: 'tools', label: 'Tools' }])
const meta = computed(() => series.value ? [
  { label: 'Status', value: series.value.status },
  { label: 'Parts', value: data.value!.parts.length },
  { label: 'Cast', value: series.value.cast.length },
  { label: 'Format', value: String(series.value.style.aspect) },
] : [])
const deleteReason = computed(() => jobs.value.some((j) => j.slug === props.slug && ['queued', 'running'].includes(j.status))
  ? 'a job is queued or running in this series' : null)
async function deleteSeries() {
  const s = series.value!
  const ok = await confirm({
    title: `Delete “${s.title}”?`,
    body: `Deletes the whole series for good: all ${s.parts.length} part(s) with their stories, voices and videos, the cast `
      + 'and the cast sheet. Custom props are kept.',
    confirm: 'Delete series', danger: true,
  })
  if (ok && (await act(() => api.deleteSeries(props.slug), `${s.title} deleted`))) router.push('/series')
}

// the gallery: once every part is posted to at least one site, keep the titles and links and free the rest
const galleryReason = computed(() => {
  const d = data.value
  if (!d || deleteReason.value) return deleteReason.value
  if (!d.parts.length) return 'the series has no parts yet'
  const p = d.parts.find((x) => x.missing || !(x.posted?.youtube || x.posted?.instagram))
  if (!p) return null
  return `${p.title ?? p.id} is not marked posted to YouTube or Instagram`
})
async function moveToGallery() {
  const s = series.value!
  const ok = await confirm({
    title: `Move “${s.title}” to the gallery?`,
    body: 'Keeps the series title and each part\'s title, YouTube and Instagram links. '
      + 'Deletes everything else for good: videos, frames, voices, story and cast. Your exported reels folder is not touched.',
    confirm: 'Move to gallery', danger: true,
  })
  if (!ok) return
  const e = await act(() => api.moveToGallery(props.slug), `${s.title} moved to the gallery`)
  if (e) router.push('/gallery')
}
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />

  <div v-else-if="loading" class="space-y-5" aria-busy="true" aria-label="Loading series">
    <div class="flex items-start justify-between gap-4"><div class="space-y-2"><div class="skeleton h-8 w-56" /><div class="skeleton h-4 w-72" /></div><div class="skeleton h-10 w-32" /></div>
    <div class="flex gap-2"><div v-for="i in 3" :key="i" class="skeleton h-9 w-24" /></div>
    <div class="grid gap-4 md:grid-cols-2"><div v-for="i in 4" :key="i" class="skeleton h-44" /></div>
  </div>

  <div v-else-if="data && series" class="space-y-8">
    <!-- who this series is, and the one thing to do next -->
    <PageHero :title="series.title" :label="series.slug" :back="{ to: '/series', label: 'Series' }" :meta="meta" :tabs="tabs" v-model:tab="tab">
      <span v-if="next" role="status" aria-live="polite" class="inline-flex items-start gap-2">
        <CircleCheck v-if="next.kind === 'done'" :size="18" class="mt-0.5 shrink-0 text-green-ink" aria-hidden="true" />
        <span v-else class="mt-1.5 size-2.5 shrink-0 rounded-full" :class="next.kind === 'wait' ? 'pulse bg-blue' : 'bg-amber'" aria-hidden="true" />
        <span>{{ next.text }}</span>
      </span>
      <template v-if="next && next.kind !== 'done' && next.kind !== 'wait'" #actions>
        <button v-if="next.kind === 'render-sheet'" class="btn btn-primary" @click="tab = 'cast'; castPanel?.renderSheet()">
          Render cast <ArrowRight :size="16" aria-hidden="true" />
        </button>
        <button v-else-if="next.kind === 'approve-cast'" type="button" class="btn btn-primary" @click="tab = 'cast'">
          Go to the cast <ArrowRight :size="16" aria-hidden="true" />
        </button>
        <RouterLink v-else-if="next.kind === 'add-part'" :to="`/series/${slug}/new-part`" class="btn btn-primary">
          <Plus :size="16" aria-hidden="true" /> New part
        </RouterLink>
        <RouterLink v-else-if="next.kind === 'open-part'" :to="`/series/${slug}/${next.part}`" class="btn btn-primary">
          {{ next.action }} <ArrowRight :size="16" aria-hidden="true" />
        </RouterLink>
      </template>
    </PageHero>

    <CastPanel v-show="tab === 'cast'" ref="castPanel" :series="series" :renders="data.cast" @changed="refresh" />

    <section v-show="tab === 'parts'" class="space-y-4" aria-labelledby="parts-title">
      <h3 id="parts-title" class="sr-only">Parts</h3>
      <AiVoiceScripts :open="voiceOpen" :slug="slug" :title="data.series.title" :cast="data.series.cast" :aspect="data.series.style.aspect" @close="voiceOpen = false" @done="refresh" />
      <EmptyState v-if="!data.parts.length" :icon="FileQuestion" title="No parts yet"
        text="A part is one short: write its story, record the voice, and the factory does the rest." />
      <div class="grid gap-4 md:grid-cols-2">
        <PartCard v-for="(p, i) in data.parts" :key="p.id" :slug="slug" :part="p" :index="i" />
        <RouterLink :to="`/series/${slug}/new-part`" class="grid min-h-44 place-content-center justify-items-center gap-1 rounded-[14px] border-2 border-dashed border-rule-strong text-[15px] font-semibold text-muted no-underline hover:text-ink">
          <Plus :size="22" aria-hidden="true" /> New part <span class="font-hand text-[15px] font-normal text-faint">cast carries over</span>
        </RouterLink>
      </div>
    </section>

    <!-- rarely used: narrator, AI voice scripts, gallery, delete -->
    <div v-show="tab === 'tools'">
      <div class="space-y-6">
        <section aria-labelledby="narrator-title">
          <div class="flex flex-wrap items-center gap-3">
            <h3 id="narrator-title" class="text-sm font-semibold">Narrator voice</h3>
            <span class="text-xs text-muted">reads every line that is not a cast member's own, in parts with a TTS voice</span>
            <button type="button" class="btn btn-secondary ml-auto" :disabled="!narratorChanged || savingNarrator" @click="saveNarrator">
              <Save :size="16" aria-hidden="true" /> {{ savingNarrator ? 'Saving…' : 'Save' }}
            </button>
          </div>
          <VoicePicker v-model="narrator" :voices="voices" :none="`Default (${voices?.default ?? 'settings'})`" class="mt-3" />
        </section>

        <button type="button" class="btn btn-secondary" @click="voiceOpen = true"><Sparkles :size="16" aria-hidden="true" /> Voice scripts with AI</button>

        <section class="flex flex-wrap items-center gap-4" aria-label="Gallery">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold">Move to gallery</p>
            <p class="text-xs text-muted">{{ galleryReason ? `Not yet: ${galleryReason}.` : 'Every part is posted: keep the titles and links, free the disk space.' }}</p>
          </div>
          <button class="btn btn-secondary" :disabled="!!galleryReason" :title="galleryReason ?? undefined" @click="moveToGallery">
            <Images :size="16" aria-hidden="true" /> Move to gallery
          </button>
        </section>

        <section class="flex flex-wrap items-center gap-4" aria-label="Danger zone">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-red-ink">Delete this series</p>
            <p class="text-xs text-muted">Every part, story, voice and video, the cast and its sheet. Cannot be undone.</p>
          </div>
          <button class="btn btn-secondary text-red-ink" :disabled="!!deleteReason" :title="deleteReason ?? undefined" @click="deleteSeries">
            <Trash2 :size="16" aria-hidden="true" /> Delete series
          </button>
        </section>
      </div>
    </div>
  </div>
</template>
