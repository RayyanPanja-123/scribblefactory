<script setup lang="ts">
import { ArrowRight, Folder, FolderOpen, HardDrive, Plus, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { api, type Overview } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import StatTile from '../components/StatTile.vue'
import { queuedCount, refetchOn, runningJob } from '../composables/live'
import { useApi } from '../composables/useApi'
import { bytes } from '../composables/ui'
import { needsYou } from '../lib/partSteps'

// The studio: what waits on the creator, what runs, what ships next.
const { data, error, loading, reload, refresh } = useApi(() => Promise.all([api.overview(), api.series()]))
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
// the few parts that need the creator (their step, an approval, a failure) or are rendering, most urgent first
const upNext = computed(() => groups.value.flatMap((g) => g.rows).sort((a, b) => rank(a) - rank(b))
  .filter((r) => firstOwed(r) >= 0 || r.cells.includes('running')).slice(0, 6).map((r) => {
    const i = firstOwed(r) >= 0 ? firstOwed(r) : r.cells.indexOf('running')
    const c = r.cells[i]
    const [text, tone] = c === 'failed' ? ['failed', 'chip-red'] : c === 'review' ? ['approve it', 'chip-amber'] : c === 'running' ? ['running', 'chip-blue'] : ['your turn', 'chip-amber']
    return { r, i, text, tone }
  }))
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
const day = computed(() => now.value.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))
const leftOpen = ref(true)
const rightOpen = ref(true)
const parts = computed(() => data.value?.[0].sheet.length ?? 0)

// ---- the margin ----
// next to post: final approved, not posted yet
const toPost = computed(() => (data.value?.[0].sheet ?? []).filter((r) => r.cells[4] === 'done' && r.cells[5] !== 'done'))
// posts this month (the Posted page has every post)
const postedThisMonth = computed(() => { const m = (data.value?.[0].posts_per_month ?? []).at(-1); return m ? m.youtube + m.instagram : 0 })
const diskTotal = computed(() => Object.values(data.value?.[0].disk_usage ?? {}).reduce((a, b) => a + b, 0))
const runningStep = computed(() => {
  const j = runningJob.value
  return j && j.current_step != null ? j.steps[j.current_step] : null
})
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />

  <div v-else-if="loading" class="space-y-6" aria-busy="true" aria-label="Loading overview">
    <div class="skeleton mx-auto h-40 max-w-md" />
    <div class="skeleton h-72" />
  </div>

  <div v-else-if="data" class="grid items-start gap-y-10 xl:gap-0 xl:transition-[grid-template-columns] xl:duration-500 xl:[grid-template-columns:var(--cols)]"
    :style="{ '--cols': `${leftOpen ? '19rem' : '0rem'} minmax(0,1fr) ${rightOpen ? '21rem' : '0rem'}` }">
    <!-- centre: the clock, the one action, what is up next -->
    <div class="order-1 mx-auto w-full max-w-2xl min-w-0 space-y-10 xl:order-2 xl:px-4">
      <header class="text-center">
        <h1 class="font-sans text-7xl leading-none font-extralight tracking-tight whitespace-nowrap tabular-nums sm:text-9xl">
          <time :datetime="now.toISOString()">{{ clock.hm }}<span v-if="clock.period" class="ml-2 align-baseline text-3xl font-light text-muted sm:text-4xl">{{ clock.period }}</span></time>
        </h1>
        <p class="mt-3 text-lg text-muted">{{ day }}</p>
        <div class="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button type="button" class="btn btn-secondary" aria-controls="drawer-folders" :aria-expanded="leftOpen" @click="leftOpen = !leftOpen"><Folder :size="16" aria-hidden="true" /> Folders</button>
          <RouterLink to="/new-series" class="btn btn-secondary"><Plus :size="16" aria-hidden="true" /> New series</RouterLink>
          <RouterLink v-if="firstHref" :to="firstHref" class="btn btn-primary" :aria-label="`${mine} thing${mine === 1 ? '' : 's'} need you: go to the first`">
            {{ mine }} need{{ mine === 1 ? 's' : '' }} you <ArrowRight :size="16" aria-hidden="true" />
          </RouterLink>
          <button type="button" class="btn btn-secondary" aria-controls="drawer-stats" :aria-expanded="rightOpen" @click="rightOpen = !rightOpen">At a glance</button>
        </div>
      </header>

      <!-- up next: the few things waiting on the creator or running now; every part lives on the Series page -->
      <section aria-labelledby="next-title">
        <h2 id="next-title" class="colhead mb-3 text-center">Up next</h2>
        <ul v-if="upNext.length" class="raised space-y-1 p-3">
          <li v-for="u in upNext" :key="`${u.r.slug}/${u.r.part}`">
            <RouterLink :to="partHref(u.r.slug, u.r.part, u.i)" class="row-link flex items-center gap-4 px-5 py-4">
              <span class="num w-7 shrink-0 text-muted">{{ String(u.r.number).padStart(2, '0') }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium">{{ u.r.title || `Part ${u.r.number}` }}</span>
                <span class="block truncate text-sm text-muted">{{ u.r.series_title }} · {{ data[0].sheet_steps[u.i] }}</span>
              </span>
              <span class="chip" :class="u.tone">{{ u.text }}</span>
              <ArrowRight :size="16" class="shrink-0 text-muted" aria-hidden="true" />
            </RouterLink>
          </li>
        </ul>
        <div v-else class="raised grid place-items-center gap-2 px-6 py-10 text-center">
          <p class="font-display text-2xl font-light">{{ parts ? 'Nothing is waiting on you' : 'No parts yet' }}</p>
          <p class="max-w-sm text-sm text-muted">{{ parts ? 'Parts that need you or are rendering show up here.' : 'Start a series, then add its first part.' }}</p>
        </div>
      </section>
    </div>

    <!-- left drawer: the series folders there is work in -->
    <div class="col order-2 min-w-0 xl:order-1" :class="!leftOpen && 'max-xl:hidden'" :inert="!leftOpen">
      <aside id="drawer-folders" class="raised drawer xl:w-72" aria-label="Series folders">
        <div class="flex items-center gap-2 px-5 pt-5">
          <h2 class="font-display text-lg font-normal">Folders</h2>
          <RouterLink to="/series" class="ml-auto text-sm text-muted hover:text-ink hover:underline">All series</RouterLink>
          <button type="button" class="round-btn !size-8" aria-label="Close folders" @click="leftOpen = false"><X :size="16" aria-hidden="true" /></button>
        </div>
        <ul v-if="folders.length" class="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
          <li v-for="fo in folders" :key="fo.slug">
            <RouterLink :to="`/series/${fo.slug}`" class="row-link flex items-center gap-3 px-3 py-3">
              <component :is="fo.owed ? FolderOpen : Folder" :size="22" class="shrink-0 text-amber-ink" aria-hidden="true" />
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium">{{ fo.title }}</span>
                <span class="block text-xs text-muted">{{ fo.parts }} part{{ fo.parts === 1 ? '' : 's' }} to finish</span>
              </span>
              <span v-if="fo.owed" class="chip chip-amber" :title="`${fo.owed} need you`">{{ fo.owed }}</span>
            </RouterLink>
          </li>
        </ul>
        <p v-else class="p-5 text-sm text-muted">No series with work left. Start one with New series.</p>
      </aside>
    </div>

    <!-- right drawer: the stat cards -->
    <div class="col order-3 min-w-0" :class="!rightOpen && 'max-xl:hidden'" :inert="!rightOpen">
      <aside id="drawer-stats" class="raised drawer xl:ml-4 xl:w-80" aria-label="At a glance">
        <div class="flex items-center gap-2 px-5 pt-5">
          <h2 class="font-display text-lg font-normal">At a glance</h2>
          <button type="button" class="round-btn ml-auto !size-8" aria-label="Close stats" @click="rightOpen = false"><X :size="16" aria-hidden="true" /></button>
        </div>
        <div class="grid min-h-0 flex-1 grid-cols-2 content-start gap-3 overflow-y-auto p-3">
          <StatTile label="Needs you" :value="mine" :to="firstHref ?? undefined" :note="mine ? 'Go to the first' : 'All clear'" />
          <StatTile label="Running" :value="runningJob ? runningJob.tag : 'Idle'" :to="runningJob ? partHref(runningJob.slug, runningJob.part) : undefined">
            {{ runningJob ? (runningStep ?? 'starting') : 'Nothing rendering' }}<template v-if="queuedCount"> · {{ queuedCount }} queued</template>
          </StatTile>
          <StatTile label="Ready to post" :value="toPost.length" :to="toPost[0] ? partHref(toPost[0].slug, toPost[0].part, 5) : undefined"
            :note="toPost[0] ? (toPost[0].title || `Part ${toPost[0].number}`) : 'None waiting'" />
          <StatTile label="Posted" :value="postedThisMonth" to="/posted" note="This month" />
          <RouterLink to="/storage" class="tile tile-link col-span-2 flex items-center gap-2 px-4 py-3 text-sm">
            <HardDrive :size="16" class="shrink-0 text-muted" aria-hidden="true" />
            <span class="flex-1">Library on disk</span><span class="num">{{ bytes(diskTotal) }}</span>
          </RouterLink>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.drawer { display: flex; flex-direction: column; max-height: 34rem; }
/* wide screens: each drawer is a sticky column; closing it animates its column to 0 and clips the card */
@media (min-width: 1280px) {
  .col { position: sticky; top: 6rem; overflow: clip; overflow-clip-margin: 2rem; }
  .drawer { max-height: calc(100vh - 8rem); }
}
/* inner rows sit one concentric step inside the card (24 - 12 = 14px) */
.row-link { border-radius: var(--radius-md); transition: transform 0.2s ease, background-color 0.2s ease; }
.row-link:hover { background: color-mix(in oklab, var(--color-ink) 8%, transparent); transform: translateY(-2px); }
@media (prefers-reduced-motion: reduce) {
  .row-link { transition: none; }
  .row-link:hover { transform: none; }
}
</style>
