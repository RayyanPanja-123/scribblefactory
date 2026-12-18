<script setup lang="ts">
import { CircleAlert, Check, CircleDashed, Copy, ExternalLink, Film, LoaderCircle, Square, X } from 'lucide-vue-next'
import { AnimatePresence, motion } from 'motion-v'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { api, type Job } from '../api/client'
import { act, confirm, confirmState, toast, zoomed } from '../composables/feedback'
import { drawerOpen, jobs, online, runningJob, stepStart } from '../composables/live'
import { SPRING } from '../composables/ui'
import { shortPaths } from '../lib/paths'
import { jobFraction, parseProgress } from '../lib/progress'
import asleepReel from '../assets/asleep-reel.svg'

// The current job in a centred modal over a scrim: the running job, then the queue.
// failed jobs stay in the modal until dismissed (a toast alone is easy to miss, and the log is what says why).
// Only ones that failed in the last day show: old history does not come back after a reload.
const DISMISSED = 'sf-jobs-dismissed'
const dismissed = ref<number[]>((() => { try { return JSON.parse(localStorage.getItem(DISMISSED) ?? '[]') } catch { return [] } })())
const failed = computed(() => jobs.value
  .filter((j) => j.status === 'failed' && !dismissed.value.includes(j.id) && Date.now() - Date.parse(j.finished_at ?? j.queued_at) < 864e5)
  .sort((a, b) => b.id - a.id))
const dismiss = (j: Job) => {
  dismissed.value = [...dismissed.value, j.id].slice(-200)
  try { localStorage.setItem(DISMISSED, JSON.stringify(dismissed.value)) } catch { /* this tab only */ }
}
const failedStep = (j: Job) => j.steps[j.current_step ?? 0] ?? j.steps[0] ?? ''
const queued = computed(() => jobs.value.filter((j) => j.status === 'queued'))
const run = computed(() => runningJob.value)

// content rows enter 30 ms apart
const row = (i: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { ...SPRING, delay: 0.08 + i * 0.03 } },
})

// ---- running job ----
const stepFrac = computed(() => (run.value ? parseProgress(run.value.output.slice(stepStart.value[run.value.id] ?? 0)) : null))
const frac = computed(() => (run.value ? jobFraction(run.value.current_step, run.value.steps.length, stepFrac.value) : 0))
const now = ref(Date.now())
const tick = setInterval(() => (now.value = Date.now()), 1000)
onBeforeUnmount(() => clearInterval(tick))
const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const elapsed = computed(() => (run.value?.started_at ? clock(now.value - Date.parse(run.value.started_at)) : '0:00'))

const log = ref<HTMLElement>()
watch(() => [run.value?.id, run.value?.output.length, drawerOpen.value], async () => {
  await nextTick()
  if (log.value) log.value.scrollTop = log.value.scrollHeight
})
async function copyLog(j: Job) {
  try {
    await navigator.clipboard.writeText(j.output.join('\n'))
    toast('Log copied', 'ok')
  } catch {
    toast('Could not copy: clipboard not available', 'error')
  }
}

async function cancel(j: Job) {
  const queuedOnly = j.status === 'queued'
  const ok = await confirm({
    title: queuedOnly ? `Remove ${j.tag} from the queue?` : `Cancel ${j.tag}?`,
    body: queuedOnly ? `${j.slug} ${j.part}: it has not started; nothing is touched.`
      : `${j.slug} ${j.part}: stops "${j.steps[j.current_step ?? 0]}" and kills its processes. Finished steps stay done.`,
    confirm: queuedOnly ? 'Remove' : 'Cancel job', danger: true,
  })
  if (ok) await act(() => api.cancelJob(j.id), queuedOnly ? `${j.tag} removed` : `${j.tag} cancelled`)
}
const summary = (j: Job) => (j.steps.length === 1 ? j.steps[0] : `${j.steps[0]} + ${j.steps.length - 1} more`)

function onKey(e: KeyboardEvent) {
  // a dialog or zoom on top takes the first Esc (Overlays.vue also stops that event); the next one closes the drawer
  if (e.key === 'Escape' && drawerOpen.value && !confirmState.value && !zoomed.value) drawerOpen.value = false
}
window.addEventListener('keydown', onKey)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <AnimatePresence>
    <motion.div v-if="drawerOpen" key="scrim" class="fixed inset-0 z-30 bg-[var(--scrim)]"
      :initial="{ opacity: 0 }" :animate="{ opacity: 1 }" :exit="{ opacity: 0 }" @click="drawerOpen = false" />
    <motion.aside v-if="drawerOpen" key="drawer" role="dialog" aria-modal="true" aria-labelledby="jobs-title"
      class="raised fixed inset-0 z-40 m-auto flex h-[75dvh] w-[75vw] flex-col !shadow-[var(--shadow-pop)]"
      :initial="{ opacity: 0, y: 16, scale: 0.97 }" :animate="{ opacity: 1, y: 0, scale: 1 }"
      :exit="{ opacity: 0, y: 16, scale: 0.97 }" :transition="SPRING">
      <header class="flex items-center gap-4 border-b border-rule px-6 py-4">
        <span class="grid size-11 shrink-0 place-items-center rounded-xl" :class="failed.length ? 'bg-[var(--bad-soft)] text-[var(--bad)]' : run ? 'bg-[var(--or-soft)] text-[var(--or-t)]' : 'bg-well text-muted'">
          <CircleAlert v-if="failed.length && !run" :size="22" aria-hidden="true" /><Film v-else :size="22" :class="{ reel: run }" aria-hidden="true" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2.5">
            <h2 id="jobs-title" class="text-xl font-bold tracking-tight">Jobs</h2>
            <span class="inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold" :class="online ? 'bg-[var(--ok-soft)] text-[var(--ok)]' : 'bg-[var(--or-soft)] text-[var(--or-t)]'">
              <span class="size-[7px] rounded-full" :class="online ? 'bg-[var(--ok)]' : 'bg-[var(--or)]'" aria-hidden="true" />{{ online ? 'Live' : 'Reconnecting…' }}
            </span>
          </div>
          <p class="mt-0.5 truncate text-sm text-muted">
            <template v-if="run"><span class="font-mono text-[13px]">{{ run.tag }}</span> · step {{ (run.current_step ?? 0) + 1 }} of {{ run.steps.length }}<template v-if="queued.length"> · {{ queued.length }} queued</template></template>
            <template v-else-if="failed.length">{{ failed.length }} failed job{{ failed.length === 1 ? '' : 's' }} need a look<template v-if="queued.length"> · {{ queued.length }} queued</template></template>
            <template v-else-if="queued.length">{{ queued.length }} waiting for the worker</template>
            <template v-else>Worker idle</template>
          </p>
        </div>
        <div class="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
          <span v-if="run" class="chip chip-blue">1 running</span>
          <span v-if="queued.length" class="chip">{{ queued.length }} queued</span>
          <span v-if="failed.length" class="chip chip-red">{{ failed.length }} failed</span>
        </div>
        <button class="round-btn size-10! shrink-0" aria-label="Close jobs" @click="drawerOpen = false"><X :size="18" /></button>
      </header>

      <div class="scroll scrolling min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
        <!-- FAILED: stays until dismissed; says which step, why, and shows the end of the log -->
        <motion.section v-for="(j, i) in failed" :key="j.id" v-bind="row(i)" role="alert" class="rounded-[10px] border border-[var(--bad)] bg-[var(--bad-soft)] p-4" :aria-label="`${j.tag} failed`">
          <div class="flex items-start gap-2.5">
            <CircleAlert :size="20" class="mt-0.5 shrink-0 text-[var(--bad)]" aria-hidden="true" />
            <div class="min-w-0 flex-1">
              <p class="font-semibold text-[var(--bad)]">Failed: <span class="font-mono text-[13px]">{{ failedStep(j) }}</span></p>
              <p class="mt-0.5 font-mono text-xs text-muted">{{ j.tag }}<template v-if="j.returncode !== null"> · exit code {{ j.returncode }}</template></p>
              <p v-if="j.error" class="mt-2 text-sm break-words">{{ j.error }}</p>
            </div>
          </div>
          <pre class="terminal mt-3 max-h-48 overflow-auto rounded-md p-3 font-mono text-[12px] leading-5 whitespace-pre-wrap text-[#dfe6ed]" tabindex="0" aria-label="End of the log">{{ j.output.slice(-40).map(shortPaths).join('\n') || 'no output' }}</pre>
          <div class="mt-3 flex flex-wrap gap-2">
            <button class="btn btn-secondary !min-h-9 !px-3 text-[13px]" @click="copyLog(j)"><Copy :size="14" aria-hidden="true" /> Copy log</button>
            <RouterLink :to="`/series/${j.slug}${j.part ? `/${j.part}` : ''}`" class="btn btn-secondary !min-h-9 !px-3 text-[13px]" @click="drawerOpen = false"><ExternalLink :size="14" aria-hidden="true" /> Open {{ j.part ? 'part' : 'series' }}</RouterLink>
            <button class="btn btn-primary !min-h-9 !px-3 text-[13px]" @click="dismiss(j)">Dismiss</button>
          </div>
        </motion.section>

        <!-- NOW -->
        <template v-if="run">
          <motion.section class="console rounded-[10px] p-4 text-[#e9eef3]" v-bind="row(failed.length)" aria-label="Running job">
            <div class="flex items-center gap-2">
              <span class="led size-2.5 rounded-full bg-[#3dbb7a]" aria-hidden="true" />
              <span class="font-mono text-xs text-[#9fb0c0]">{{ run.tag }}</span>
              <span class="num ml-auto text-lg" :aria-label="`elapsed ${elapsed}`">{{ elapsed }}</span>
            </div>
            <RouterLink :to="`/series/${run.slug}${run.part ? `/${run.part}` : ''}`" class="mt-1 block text-lg font-bold hover:underline"
              @click="drawerOpen = false">{{ run.slug }}{{ run.part ? ` · ${run.part}` : ' · cast' }}</RouterLink>
            <ol class="mt-3 space-y-1.5" aria-label="Steps">
              <li v-for="(s, i) in run.steps" :key="i" class="flex items-center gap-2 font-mono text-xs"
                :class="i < (run.current_step ?? 0) ? 'text-[#7fd8a6]' : i === run.current_step ? 'text-[#e9eef3]' : 'text-[#8496a8]'">
                <Check v-if="i < (run.current_step ?? 0)" :size="14" :stroke-width="3" aria-label="done" />
                <LoaderCircle v-else-if="i === run.current_step" :size="14" class="spin" aria-label="running" />
                <CircleDashed v-else :size="14" aria-label="upcoming" />
                <span class="truncate">{{ s }}</span>
              </li>
            </ol>
            <div class="track mt-4 h-2.5 overflow-hidden rounded-full" role="progressbar" aria-label="Job progress" aria-valuemin="0" aria-valuemax="100"
              :aria-valuenow="stepFrac === null ? undefined : Math.round(frac * 100)">
              <motion.div v-if="stepFrac !== null" class="fill h-full origin-left rounded-full" :animate="{ scaleX: frac }" :transition="SPRING" />
              <div v-else class="sheen h-full w-full rounded-full" />
            </div>
            <p class="mt-2 text-xs text-[#9fb0c0]">
              Step {{ (run.current_step ?? 0) + 1 }} of {{ run.steps.length }} · {{ stepFrac === null ? 'working' : `${Math.round(frac * 100)}%` }}
            </p>
          </motion.section>

          <motion.div class="relative" v-bind="row(failed.length + 1)">
            <pre ref="log" class="terminal scroll scrolling h-[clamp(12rem,30dvh,24rem)] overflow-auto rounded-md p-3 pt-7 font-mono text-[12px] leading-5 whitespace-pre-wrap text-[#dfe6ed]"
              tabindex="0" aria-label="Live log">{{ run.output.map(shortPaths).join('\n') || 'waiting for output' }}</pre>
            <button class="absolute top-2 right-2 grid size-8 place-items-center rounded-sm bg-[#1e2730] text-[#dfe6ed] hover:bg-[#2a3541]"
              aria-label="Copy log" title="Copy log" @click="copyLog(run)"><Copy :size="14" /></button>
          </motion.div>

          <button class="btn btn-secondary" @click="cancel(run)">
            <Square :size="14" class="text-[var(--bad)]" fill="currentColor" aria-hidden="true" /> Cancel job
          </button>
        </template>

        <section v-if="queued.length" aria-label="Queued">
          <h3 class="colhead">Up next</h3>
          <motion.div v-for="(j, i) in queued" :key="j.id" v-bind="row(i + failed.length + 3)"
            class="mt-2 flex items-center gap-3 rounded-[10px] border border-rule bg-[var(--raised)] py-2 pr-2 pl-3 text-sm">
            <span class="num grid size-7 shrink-0 place-items-center rounded-md bg-well text-muted">{{ i + 1 }}</span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-semibold">{{ j.slug }}{{ j.part ? ` · ${j.part}` : ' · cast' }}</span>
              <span class="block truncate font-mono text-xs text-muted">{{ j.tag }} · {{ summary(j) }}</span>
            </span>
            <button class="grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-well hover:text-[var(--bad)]"
              :aria-label="`Remove ${j.tag} from the queue`" @click="cancel(j)"><X :size="16" /></button>
          </motion.div>
        </section>

        <motion.div v-if="!run && !queued.length && !failed.length" class="flex h-full flex-col items-center justify-center px-6 text-center" v-bind="row(0)">
          <!-- a stickman asleep against a film reel (marker style, like the brand mark) -->
          <img :src="asleepReel" alt="" class="w-40 invert hue-rotate-180" aria-hidden="true" />
          <p class="mt-4 text-lg font-bold">Nothing running.</p>
          <p class="mt-1 max-w-60 text-sm text-muted">Start a job from a part's Run panel.</p>
        </motion.div>
      </div>
    </motion.aside>
  </AnimatePresence>
</template>

<style scoped>
/* the console and logs stay dark in both themes: they are a terminal */
.console { background: #121920; box-shadow: inset 0 0 0 1px #24303c; }
.track { background: #0a0f14; box-shadow: inset 0 0 0 1px #24303c; }
.fill { background: #e8692c; }
.sheen {
  background: linear-gradient(90deg, transparent 0%, rgb(232 105 44 / 0.85) 50%, transparent 100%);
  animation: sheen 1.4s ease-in-out infinite;
}
.terminal {
  background: #0d1318;
  box-shadow: inset 0 0 0 1px #22303b;
  mask-image: linear-gradient(to bottom, transparent 0, #000 22px); /* fade at the top edge */
}
.led { box-shadow: 0 0 6px #3dbb7a; animation: led 2s ease-in-out infinite; }
.spin { animation: spin 1s linear infinite; }
@keyframes sheen { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
@keyframes led { 50% { opacity: 0.45; } }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .sheen { animation: fade 1.6s ease-in-out infinite; transform: none; }
  .spin { animation: none; }
}
</style>
