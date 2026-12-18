<script setup lang="ts">
import { BookOpenText, CalendarClock, Info } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { api, type Overview } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import { toast } from '../composables/feedback'
import { drawerOpen, jobs, refetchOn, runningJob, stepStart } from '../composables/live'
import { startTour, tourSeen } from '../composables/tour'
import { jobFraction, parseProgress } from '../lib/progress'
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
// "Waiting on you": one row per thing the creator owes, in sheet order; the first is highlighted
const STEP = [['Write the story', 'Write'], ['Record voice', 'Record'], ['Plan shots', 'Open'], ['Approve stills', 'Review stills'], ['Approve final cut', 'Review'], ['Post it', 'Post']]
const queue = computed(() => {
  const out: { title: string; where: string; tag: string; step: string; cta: string; to: string }[] = []
  for (const g of groups.value) for (const r of g.rows) {
    const i = firstOwed(r)
    if (i >= 0) out.push({ title: r.cells[i] === 'failed' ? `Fix failed ${KEYS[i]}` : STEP[i][0], where: `${g.title} · Part ${r.number}`, tag: `${r.slug}/${r.part}`, step: KEYS[i], cta: STEP[i][1], to: partHref(r.slug, r.part, i) })
  }
  for (const w of castWaiting.value) out.push({ title: 'Approve cast sheet', where: groups.value.find((g) => g.slug === w.slug)?.title ?? w.slug, tag: w.slug, step: 'cast', cta: 'Review', to: `/series/${w.slug}#cast` })
  return out
})
// now rendering: the running job and the queue behind it
const run = runningJob
const frac = computed(() => run.value ? jobFraction(run.value.current_step, run.value.steps.length, parseProgress(run.value.output.slice(stepStart.value[run.value.id] ?? 0))) : 0)
const queued = computed(() => jobs.value.filter((j) => j.status === 'queued'))
const tourBanner = ref(!tourSeen())
const hide = () => { tourBanner.value = false }
const now = ref(new Date())
let tick: number | undefined
onMounted(() => { tick = window.setInterval(() => { now.value = new Date() }, 15_000) })
onBeforeUnmount(() => window.clearInterval(tick))
// today's recommended upload time (Settings > Posting times); "" or missing: no recommendation
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const postTime = computed(() => {
  const t = data.value?.[2].settings.post_times?.[DAY_KEYS[now.value.getDay()]]
  if (!t) return null
  const [h, m] = t.split(':').map(Number)
  const at = new Date(now.value); at.setHours(h, m - 10, 0, 0) // 10 min before the analytics peak, so the video is live when viewers arrive
  return { label: at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), passed: at < now.value }
})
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
  <ErrorCard v-if="error" :message="error" @retry="reload" />
  <div v-else-if="loading" class="space-y-[22px]" aria-busy="true" aria-label="Loading overview">
    <div class="flex items-end justify-between gap-4"><div class="space-y-2"><div class="skeleton h-8 w-40" /><div class="skeleton h-4 w-72" /></div><div class="skeleton h-10 w-32" /></div>
    <div class="flex flex-wrap gap-[22px]"><div class="skeleton h-72 min-w-0 flex-[2_1_520px]" /><div class="skeleton h-72 min-w-0 flex-[1_1_300px]" /></div>
    <div class="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3"><div v-for="i in 3" :key="i" class="skeleton h-24" /></div>
  </div>

  <div v-else-if="data" class="flex flex-col gap-[22px]">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-[28px] leading-tight font-bold tracking-tight">Overview</h1>
        <p class="mt-1 text-[15px] text-muted">{{ mine ? `${mine} thing${mine === 1 ? ' is' : 's are'} waiting on you. Start at the top.` : 'Nothing is waiting on you.' }}
          <span v-if="postTime" class="ml-2 inline-flex items-center gap-1.5 text-sm"><CalendarClock :size="15" aria-hidden="true" /> Best time to post today: <b class="num">{{ postTime.label }}</b><template v-if="postTime.passed"> (passed)</template></span>
        </p>
      </div>
      <div class="flex gap-2">
        <button type="button" class="btn btn-secondary" @click="copyGuide"><BookOpenText :size="16" aria-hidden="true" /> Copy story guide for AI</button>
        <RouterLink to="/new-series" data-tour="new-series" class="btn btn-primary">New series</RouterLink>
      </div>
    </header>

    <div v-if="tourBanner" role="note" class="flex items-center gap-3.5 rounded-[10px] bg-[var(--bl-soft)] py-3 pr-3.5 pl-4">
      <Info :size="20" class="text-[var(--bl-t)]" aria-hidden="true" />
      <p class="m-0 flex-1 text-sm"><strong>New here?</strong> The guided tour walks one part from Story to Post, using a sample series you can delete after.</p>
      <button type="button" class="h-[34px] rounded-lg bg-[var(--bl)] px-3 text-[13px] font-semibold text-[var(--raised)]" @click="hide(); startTour()">Start tour</button>
      <button type="button" class="h-[34px] rounded-lg px-2.5 text-[13px] font-semibold text-[var(--bl-t)]" @click="hide">Not now</button>
    </div>

    <div class="flex flex-wrap items-start gap-[22px]">
      <section aria-labelledby="up-next" class="card min-w-0 flex-[2_1_520px] overflow-hidden">
        <div class="flex items-center justify-between px-5 pt-4 pb-3">
          <h2 id="up-next" class="text-[17px] font-bold">Waiting on you</h2>
          <RouterLink to="/review" class="text-[13px] font-semibold text-[var(--bl-t)] no-underline">Open review queue</RouterLink>
        </div>
        <ol v-if="queue.length" class="m-0 list-none p-0">
          <li v-for="(n, i) in queue" :key="n.tag + n.step" class="flex items-center gap-3.5 border-t border-rule px-5 py-3.5" :class="{ 'bg-[var(--or-soft)]': i === 0 }">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2"><span class="text-[15px] font-semibold">{{ n.title }}</span><span v-if="i === 0" class="font-hand text-sm text-[var(--or-t)]">← start here</span></div>
              <div class="mt-0.5 flex items-center gap-2 text-[13px] text-muted"><span>{{ n.where }}</span><code class="rounded bg-well px-1.5 py-px font-mono text-xs">{{ n.tag }}</code><span class="text-faint capitalize">· {{ n.step }}</span></div>
            </div>
            <RouterLink :to="n.to" class="btn !min-h-9 !px-3.5 !py-0 text-[13px] whitespace-nowrap" :class="i === 0 ? 'btn-primary' : 'btn-secondary'">{{ n.cta }}</RouterLink>
          </li>
        </ol>
        <p v-else class="border-t border-rule px-5 py-6 text-sm text-muted">All clear. <RouterLink to="/new-series" class="underline">Start a series</RouterLink> or check <RouterLink to="/series" class="underline">Series</RouterLink>.</p>
      </section>

      <section aria-labelledby="now-rendering" class="card flex min-w-0 flex-[1_1_300px] flex-col gap-3 px-[18px] py-4">
        <h2 id="now-rendering" class="text-[17px] font-bold">Now rendering</h2>
        <template v-if="run">
          <div><div class="text-[15px] font-semibold capitalize">{{ run.steps[run.current_step ?? 0]?.split(/\s+/)[0] }}</div><div class="font-mono text-xs text-muted">{{ run.tag }}</div></div>
          <div role="progressbar" :aria-valuenow="Math.round(frac * 100)" aria-valuemin="0" aria-valuemax="100" aria-label="Job progress" class="h-2.5 overflow-hidden rounded-[5px] bg-well"><div class="h-full bg-[var(--or)]" :style="{ width: `${Math.round(frac * 100)}%` }" /></div>
        </template>
        <p v-else class="text-sm text-muted">Worker idle.</p>
        <button type="button" class="btn btn-secondary !min-h-9 justify-center text-[13px]" @click="drawerOpen = true">Open job drawer</button>
        <div v-if="queued.length" class="grid gap-2 border-t border-dashed border-rule-strong pt-3">
          <span class="colhead">Up next in queue</span>
          <div v-for="(q, i) in queued.slice(0, 4)" :key="q.id" class="flex items-center gap-2.5 text-[13px]"><span class="w-4 font-mono text-xs text-faint">{{ i + 1 }}</span><span class="flex-1 capitalize">{{ q.steps[0]?.split(/\s+/)[0] }}</span><span class="font-mono text-xs text-muted">{{ q.tag }}</span></div>
        </div>
      </section>
    </div>

    <section aria-labelledby="in-progress" class="grid gap-3">
      <div class="flex items-center justify-between"><h2 id="in-progress" class="text-[17px] font-bold">Series in progress</h2><RouterLink to="/series" class="text-[13px] font-semibold text-[var(--bl-t)] no-underline">All series</RouterLink></div>
      <ul v-if="folders.length" class="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3 p-0">
        <li v-for="fo in folders" :key="fo.slug">
          <RouterLink :to="`/series/${fo.slug}`" class="card block p-4 no-underline hover:border-[var(--or)]">
            <div class="truncate text-[15px] font-semibold">{{ fo.title }}</div>
            <div class="mt-1 flex items-center gap-2 text-[13px] text-muted"><code class="font-mono text-xs">{{ fo.slug }}</code> · {{ fo.parts }} part{{ fo.parts === 1 ? '' : 's' }}</div>
            <div v-if="fo.owed" class="mt-2 text-[13px] font-semibold text-[var(--or-t)]">{{ fo.owed }} need{{ fo.owed === 1 ? 's' : '' }} you</div>
          </RouterLink>
        </li>
      </ul>
      <p v-else class="text-sm text-muted">No series with work left. <RouterLink to="/new-series" class="underline">Start one</RouterLink>.</p>
    </section>
  </div>
</template>
