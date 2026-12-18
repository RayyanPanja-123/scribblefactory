<script setup lang="ts">
// 60px top bar: breadcrumb, inline list filters (until pages carry their own header), job pill, bell.
import { Bell } from 'lucide-vue-next'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { drawerOpen, online, queuedCount, runningJob, stepStart } from '../composables/live'
import { unreadCount } from '../composables/notifications'
import { bellOpen } from '../composables/ui'
import { jobFraction, parseProgress } from '../lib/progress'

const route = useRoute()
const name = computed(() => String(route.name ?? ''))
const slug = computed(() => String(route.params.slug ?? ''))

// [section, page]; series routes add the series slug (mono, never an id) as the middle crumb
const PAGES: Record<string, [string, string]> = {
  overview: ['Studio', 'Overview'], series: ['Studio', 'Series'], 'new-series': ['Studio', 'New series'], 'new-part': ['Studio', 'New part'],
  'series-detail': ['Studio', 'Series'], 'cast-edit': ['Studio', 'Cast'], part: ['Studio', 'Part'], review: ['Studio', 'Review'], gallery: ['Studio', 'Gallery'],
  characters: ['Library', 'Characters'], 'character-edit': ['Library', 'Characters'], creatures: ['Library', 'Creatures'], 'creature-edit': ['Library', 'Creatures'],
  props: ['Library', 'Props'], 'prop-edit': ['Library', 'Props'], expressions: ['Library', 'Expressions'], wardrobe: ['Library', 'Wardrobe'], 'wardrobe-type': ['Library', 'Wardrobe'], 'wardrobe-edit': ['Library', 'Wardrobe'],
  sets: ['Library', 'Sets'], 'sets-type': ['Library', 'Sets'], 'set-edit': ['Library', 'Sets'], worlds: ['Library', 'Worlds'], 'world-edit': ['Library', 'Worlds'],
  objects: ['Library', 'World items'], 'object-edit': ['Library', 'World items'], voices: ['Library', 'Voices'], 'voice-edit': ['Library', 'Voices'], sounds: ['Library', 'Sounds'],
  actions: ['Library', 'Actions'], 'action-edit': ['Library', 'Actions'], posted: ['Publish', 'Posted'], history: ['Publish', 'History'],
  notifications: ['System', 'Notifications'], help: ['System', 'Help & tour'], settings: ['System', 'Settings'], storage: ['System', 'Settings › Storage'],
}
const crumbs = computed(() => {
  const [section, page] = PAGES[name.value] ?? ['Studio', '']
  const out: { text: string; to?: string; mono?: boolean }[] = [{ text: section }]
  if (slug.value) {
    out.push({ text: 'Series', to: '/series' }, { text: slug.value, to: `/series/${slug.value}`, mono: true })
    if (name.value === 'part') out.push({ text: String(route.params.part) })
    else if (name.value !== 'series-detail') out.push({ text: page })
  } else out.push({ text: page })
  return out
})

// job pill
const run = computed(() => runningJob.value)
const frac = computed(() => {
  const j = run.value
  if (!j) return 0
  return jobFraction(j.current_step, j.steps.length, parseProgress(j.output.slice(stepStart.value[j.id] ?? 0)))
})
const step = computed(() => run.value?.steps[run.value.current_step ?? 0]?.split(/\s+/)[0] ?? '')
const pillLabel = computed(() =>
  `Render queue: ${run.value ? `${run.value.tag} running ${step.value}, ${Math.round(frac.value * 100)}%` : 'worker idle'}${queuedCount.value ? `, ${queuedCount.value} queued` : ''}. ${online.value ? 'Live' : 'Reconnecting'}. Open job drawer.`)
</script>

<template>
  <header class="top">
    <nav aria-label="Breadcrumb" class="flex min-w-0 items-center gap-2 text-sm">
      <template v-for="(c, i) in crumbs" :key="i">
        <span v-if="i" class="text-faint" aria-hidden="true">/</span>
        <RouterLink v-if="c.to" :to="c.to" class="text-muted no-underline hover:text-ink" :class="{ 'font-mono text-[13px]': c.mono }">{{ c.text }}</RouterLink>
        <span v-else-if="i === crumbs.length - 1" class="truncate font-semibold" :class="{ 'font-mono text-[13px]': c.mono }" aria-current="page">{{ c.text }}</span>
        <span v-else class="text-faint">{{ c.text }}</span>
      </template>
    </nav>


    <div class="flex-1" />

    <button type="button" data-tour="jobs" class="pill" :aria-label="pillLabel" @click="drawerOpen = true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" :class="{ spin: run }"><circle cx="12" cy="12" r="9" stroke="var(--line)" stroke-width="3" /><path d="M12 3a9 9 0 0 1 8.5 6" stroke="var(--or)" stroke-width="3" stroke-linecap="round" /></svg>
      <template v-if="run">
        <span class="font-mono text-xs">{{ run.tag }}</span>
        <span class="text-muted capitalize">{{ step }}</span>
        <span class="h-1.5 w-16 overflow-hidden rounded-[3px] bg-well" aria-hidden="true"><span class="block h-full bg-[var(--or)]" :style="{ width: `${Math.round(frac * 100)}%` }" /></span>
      </template>
      <span v-else class="text-muted">Worker idle</span>
      <span v-if="queuedCount" class="tag bg-well text-muted">+{{ queuedCount }} queued</span>
      <span class="tag font-semibold" :class="online ? 'bg-[var(--ok-soft)] text-[var(--ok)]' : 'bg-[var(--or-soft)] text-[var(--or-t)]'">
        <span class="size-[7px] rounded-full" :class="online ? 'bg-[var(--ok)]' : 'bg-[var(--or)]'" aria-hidden="true" />{{ online ? 'Live' : 'Reconnecting…' }}
      </span>
    </button>

    <button type="button" class="bell" aria-haspopup="dialog" :aria-label="`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`" @click="bellOpen = true">
      <Bell :size="18" aria-hidden="true" />
      <span v-if="unreadCount" class="num absolute -top-[5px] -right-[5px] grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-[var(--desk)] bg-[var(--or-bg)] px-1 text-[10px] text-[var(--or-on)]">{{ unreadCount }}</span>
    </button>
  </header>
</template>

<style scoped>
.top { position: sticky; top: 0; z-index: 20; height: var(--topbar-h); box-sizing: border-box; display: flex; align-items: center; gap: 16px; padding: 0 24px; border-bottom: 1px solid var(--line); background: var(--desk); }
.pill { height: 38px; display: flex; align-items: center; gap: 10px; padding: 0 6px 0 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--raised); color: var(--ink); font-size: 13px; font-weight: 500; box-shadow: var(--shadow); }
.tag { height: 26px; padding: 0 10px; border-radius: 999px; display: inline-flex; align-items: center; gap: 6px; font-size: 12px; }
.bell { position: relative; width: 40px; height: 40px; border-radius: 10px; border: 1px solid var(--line); background: var(--raised); color: var(--ink); display: grid; place-items: center; }
.spin { animation: reel 1.6s linear infinite; }
@media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
</style>
