<script setup lang="ts">
import { ArrowRight, BookOpenText, CalendarClock, Folder, FolderOpen } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { api, type Overview } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import SkyScene from '../components/SkyScene.vue'
import { toast } from '../composables/feedback'
import { refetchOn } from '../composables/live'
import { useApi } from '../composables/useApi'
import { needsYou } from '../lib/partSteps'

// The studio: what waits on the creator, what runs, what ships next.
const { data, error, loading, reload, refresh } = useApi(() => Promise.all([api.overview(), api.series(), api.settings()]))
refetchOn(() => null, () => null, refresh)

// ---- the sheet data (unposted parts, one cell per step) feeds the tiles and the Up next list ----
type Row = Overview['sheet'][number]
const HREF = ['#story', '#voice', '#run', '#review', '#approvals', '#posting']
const KEYS = ['story', 'voice', 'plan', 'stills', 'final', 'post'] // lib/partSteps keys
// a cell that waits on the creator: their step, an approval, or a failed stage (only they can unblock it)
const owed = (c: string, i: number) => c === 'failed' || needsYou({ key: KEYS[i], status: c as Parameters<typeof needsYou>[0]['status'] })
const firstOwed = (r: Row) => r.cells.findIndex(owed)
// within a series: rows that need the creator first, then running, then the rest, each by part number
const rank = (r: Row) => (firstOwed(r) >= 0 ? 0 : r.cells.includes('running') ? 1 : 2)
const groups = computed(() => {
  const out: { slug: string; title: string; rows: Row[] }[] = []
  for (const r of data.value?.[0].sheet ?? []) {
    const g = out.at(-1)
    if (g?.slug === r.slug) g.rows.push(r)
    else out.push({ slug: r.slug, title: r.series_title, rows: [r] })
  }
  for (const g of out) g.rows.sort((a, b) => rank(a) - rank(b) || a.number - b.number)
  return out
})
const partHref = (slug: string, part: string, i = -1) => `/series/${slug}/${part}${i >= 0 ? HREF[i] : ''}`
const castWaiting = computed(() => (data.value?.[0].waiting ?? []).filter((w) => !w.part))
const owedCells = computed(() => groups.value.flatMap((g) => g.rows).reduce((n, r) => n + r.cells.filter(owed).length, 0))
const mine = computed(() => owedCells.value + castWaiting.value.length)
// "Needs you" goes straight to the first thing waiting, in sheet order (cast sheets when only those wait)
const firstHref = computed(() => {
  for (const g of groups.value) for (const r of g.rows) if (firstOwed(r) >= 0) return partHref(r.slug, r.part, firstOwed(r))
  const w = castWaiting.value[0]
  return w ? `/series/${w.slug}#cast` : null
})
// series folders: every series that still has an unposted part, with how many need the creator
const folders = computed(() => groups.value.map((g) => ({ slug: g.slug, title: g.title, parts: g.rows.length, owed: g.rows.filter((r) => firstOwed(r) >= 0).length })))
// the clock that replaces the page title
const now = ref(new Date())
let tick: number | undefined
onMounted(() => { tick = window.setInterval(() => { now.value = new Date() }, 15_000) })
onBeforeUnmount(() => window.clearInterval(tick))
const clock = computed(() => {
  const ps = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' }).formatToParts(now.value)
  return { hm: ps.filter((x) => x.type === 'hour' || x.type === 'minute' || x.type === 'literal').map((x) => x.value).join('').trim(), period: ps.find((x) => x.type === 'dayPeriod')?.value ?? '' }
})
// today's recommended upload time (Settings > Posting times); "" or missing: no recommendation
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const postTime = computed(() => {
  const t = data.value?.[2].settings.post_times?.[DAY_KEYS[now.value.getDay()]]
  if (!t) return null
  const [h, m] = t.split(':').map(Number)
  const at = new Date(now.value); at.setHours(h, m - 10, 0, 0) // 10 min before the analytics peak, so the video is live when viewers arrive
  return { label: at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), passed: at < now.value }
})
const day = computed(() => now.value.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))
// the full story guide, to paste into a chat AI and talk story ideas through
async function copyGuide() {
  try {
    const r = await fetch('/api/ai/guide?topic=full')
    if (!r.ok) throw new Error(String(r.status))
    await navigator.clipboard.writeText(await r.text())
    toast('Story guide copied: paste it into your AI and pitch ideas', 'ok')
  } catch { toast('Could not copy the story guide. Allow clipboard access and try again.', 'error') }
}
</script>

<template>
  <SkyScene />
  <ErrorCard v-if="error" :message="error" @retry="reload" />

  <div v-else-if="loading" class="flex flex-col items-center justify-center gap-[clamp(1.5rem,6vh,3.5rem)]" style="height: calc(100dvh - 6rem)" aria-busy="true" aria-label="Loading overview">
    <div class="flex flex-col items-center gap-3">
      <div class="skeleton h-24 w-72 sm:h-32 sm:w-96" />
      <div class="skeleton h-5 w-48" />
    </div>
    <div class="flex gap-4"><div v-for="i in 3" :key="i" class="skeleton h-24 w-28" /></div>
  </div>

  <!-- one screen, no scroll: the clock, the best time to post, what needs you, and the series folders -->
  <div v-else-if="data" class="flex flex-col justify-center" style="height: calc(100dvh - 6rem)">
    <div class="mx-auto w-full max-w-4xl min-w-0 space-y-[clamp(1.5rem,6vh,3.5rem)] text-center">
      <header>
        <h1 class="font-sans text-7xl leading-none font-extralight tracking-tight whitespace-nowrap tabular-nums sm:text-[clamp(5rem,16vh,8rem)]">
          <time :datetime="now.toISOString()">{{ clock.hm }}<span v-if="clock.period" class="ml-2 align-baseline text-3xl font-light text-muted sm:text-4xl">{{ clock.period }}</span></time>
        </h1>
        <p class="mt-3 text-lg text-muted">{{ day }}</p>
        <p v-if="postTime" class="mt-2 inline-flex items-center gap-2 text-sm" :class="postTime.passed ? 'text-muted' : 'text-ink'">
          <CalendarClock :size="16" aria-hidden="true" /> Best time to post today: <span class="num font-semibold">{{ postTime.label }}</span>
          <span v-if="postTime.passed" class="text-muted">(passed)</span>
        </p>
        <div v-if="firstHref" class="mt-6">
          <RouterLink :to="firstHref" class="btn btn-primary" :aria-label="`${mine} thing${mine === 1 ? '' : 's'} need you: go to the first`">
            {{ mine }} need{{ mine === 1 ? 's' : '' }} you <ArrowRight :size="16" aria-hidden="true" />
          </RouterLink>
        </div>
      </header>

      <nav v-if="folders.length" aria-label="Series folders" class="flex flex-wrap justify-center gap-x-2 gap-y-4">
        <RouterLink v-for="fo in folders" :key="fo.slug" :to="`/series/${fo.slug}`" class="folder">
          <component :is="fo.owed ? FolderOpen : Folder" :size="44" :stroke-width="1.25" class="text-amber-ink" aria-hidden="true" />
          <span class="max-w-[9rem] truncate text-sm font-medium">{{ fo.title }}</span>
          <span class="text-xs text-muted">{{ fo.parts }} part{{ fo.parts === 1 ? '' : 's' }}<template v-if="fo.owed"> · <span class="text-amber-ink">{{ fo.owed }} need you</span></template></span>
        </RouterLink>
      </nav>
      <p v-else class="text-sm text-muted">No series with work left. <RouterLink to="/new-series" class="underline">Start one</RouterLink>.</p>

      <button type="button" class="btn" @click="copyGuide"><BookOpenText :size="16" aria-hidden="true" /> Copy story guide for AI</button>
    </div>
  </div>
</template>

<style scoped>
.folder { display: flex; flex-direction: column; align-items: center; gap: 0.25rem; padding: 0.75rem 1rem; border-radius: var(--radius-md); transition: transform 0.2s ease, background-color 0.2s ease; }
.folder:hover { background: color-mix(in oklab, var(--color-ink) 8%, transparent); transform: translateY(-2px); }
@media (prefers-reduced-motion: reduce) { .folder { transition: none; } .folder:hover { transform: none; } }
</style>
