<script setup lang="ts">
import { Users, AudioLines, Backpack, Bell, Boxes, CircleHelp, ClipboardCheck, Film, Globe2, History, Images, Layers, LayoutDashboard, Menu, Mic, Search, Monitor, Moon, Mountain, PawPrint, PersonStanding, Send, Settings, Shirt, Smile, Sun, X } from 'lucide-vue-next'
import { AnimatePresence, motion, MotionConfig } from 'motion-v'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import BrandMark from './components/BrandMark.vue'
import JobDrawer from './components/JobDrawer.vue'
import Overlays from './components/Overlays.vue'
import Splash from './components/Splash.vue'
import Tour from './components/Tour.vue'
import { playSplash, splashOpen } from './composables/splash'
import { startTour, tourSeen } from './composables/tour'
import { drawerOpen, onLive, online, queuedCount, runningJob, startLive } from './composables/live'
import { refreshNotifications, unreadNotifications } from './composables/notifications'
import { isDark, switchTheme, theme, type Theme } from './composables/theme'
import { filterOption, search } from './composables/ui'

// The shell is one floating hamburger button (top right) that opens a frosted-glass sheet with every link, grouped.
const route = useRoute()
type Link = { to: string; name: string; icon: typeof Layers; match: (n: string) => boolean }
const groups: { title: string; links: Link[] }[] = [
  { title: 'Studio', links: [
    { to: '/', name: 'Overview', icon: LayoutDashboard, match: (n) => n === 'overview' },
    { to: '/series', name: 'Series', icon: Layers, match: (n) => n.startsWith('series') || n === 'part' || n === 'new-series' || n === 'new-part' },
    { to: '/characters', name: 'Characters', icon: Users, match: (n) => n.startsWith('character') || n === 'cast-edit' },
    { to: '/review', name: 'Review', icon: ClipboardCheck, match: (n) => n === 'review' },
    { to: '/gallery', name: 'Gallery', icon: Images, match: (n) => n === 'gallery' },
  ] },
  { title: 'Library', links: [
    { to: '/props', name: 'Props', icon: Backpack, match: (n) => n.startsWith('prop') },
    { to: '/expressions', name: 'Expressions', icon: Smile, match: (n) => n === 'expressions' },
    { to: '/creatures', name: 'Creatures', icon: PawPrint, match: (n) => n.startsWith('creature') },
    { to: '/wardrobe', name: 'Wardrobe', icon: Shirt, match: (n) => n.startsWith('wardrobe') },
    { to: '/sets', name: 'Sets', icon: Mountain, match: (n) => n === 'sets' || n === 'set-edit' },
    { to: '/worlds', name: 'Worlds', icon: Globe2, match: (n) => n.startsWith('world') },
    { to: '/objects', name: 'World Items', icon: Boxes, match: (n) => n.startsWith('object') },
    { to: '/actions', name: 'Actions', icon: PersonStanding, match: (n) => n.startsWith('action') },
    { to: '/voices', name: 'Voices', icon: Mic, match: (n) => n.startsWith('voice') },
    { to: '/sounds', name: 'Sounds', icon: AudioLines, match: (n) => n === 'sounds' },
  ] },
  { title: 'Publish', links: [
    { to: '/posted', name: 'Posted', icon: Send, match: (n) => n === 'posted' },
    { to: '/history', name: 'History', icon: History, match: (n) => n === 'history' },
  ] },
  { title: 'System', links: [
    { to: '/notifications', name: 'Notifications', icon: Bell, match: (n) => n === 'notifications' },
    { to: '/help', name: 'Help', icon: CircleHelp, match: (n) => n === 'help' },
    { to: '/settings', name: 'Settings', icon: Settings, match: (n) => n === 'settings' },
  ] },
]
const THEMES: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
]
// first visit: offer the tour once the splash has finished
const offerTour = () => { if (!tourSeen()) setTimeout(startTour, 600) }
onMounted(() => {
  if (splashOpen.value) { const stop = watch(splashOpen, (o) => { if (!o) { stop(); offerTour() } }) } else offerTour()
  startLive()
  refreshNotifications()
})
onLive((event) => {
  if (event.type === 'part-changed' || event.type === 'series-changed' || event.type === 'actions-changed' || event.type === 'resync') {
    refreshNotifications()
  }
})
const reelLabel = computed(() =>
  `Jobs: ${runningJob.value ? `job ${runningJob.value.tag} running` : 'none running'}${queuedCount.value ? `, ${queuedCount.value} queued` : ''}`)
const isActive = (l: Link) => l.match(String(route.name ?? ''))

// the glass sheet: Esc and the scrim close it, focus goes in on open and back to the button on close
const open = ref(false)
const opener = ref<HTMLButtonElement>()
const closer = ref<HTMLButtonElement>()
watch(open, async (o) => {
  if (o) { await nextTick(); closer.value?.focus() } else opener.value?.focus()
})
watch(() => route.fullPath, () => { open.value = false; filtersOpen.value = false })

// the search button (Series list only): a small popover with the list's filters
const filtersOpen = ref(false)
const filterInput = ref<HTMLInputElement>()
// the Studio pages that have filters: a placeholder, and an optional second dropdown
const FILTERS: Record<string, { placeholder: string; options?: [string, string][] }> = {
  overview: { placeholder: 'Search parts or series' },
  series: { placeholder: 'Search title or slug', options: [['all', 'All statuses'], ['draft', 'Draft'], ['active', 'Active'], ['complete', 'Complete'], ['archived', 'Archived']] },
  review: { placeholder: 'Search series', options: [['all', 'All kinds'], ['stills', 'Stills'], ['final', 'Final cuts'], ['cast', 'Cast sheets']] },
  gallery: { placeholder: 'Search series or part' },
  posted: { placeholder: 'Search series or part' },
  props: { placeholder: 'Search props' },
  actions: { placeholder: 'Search actions' },
  creatures: { placeholder: 'Search creatures' },
  expressions: { placeholder: 'Search expressions' },
  'sets-type': { placeholder: 'Search sets' },
  'wardrobe-type': { placeholder: 'Search wardrobe items' },
  objects: { placeholder: 'Search World Items' },
  voices: { placeholder: 'Search voice presets' },
  characters: { placeholder: 'Search characters' },
  sounds: { placeholder: 'Search sounds' },
}
const filterCfg = computed(() => FILTERS[String(route.name)])
const filtering = computed(() => !!search.value.trim() || filterOption.value !== 'all')
watch(() => route.name, () => { search.value = ''; filterOption.value = 'all' }) // one page's filter never leaks into another
watch(filtersOpen, async (o) => { if (o) { await nextTick(); filterInput.value?.focus() } })
const clearFilters = () => { search.value = ''; filterOption.value = 'all' }
</script>

<template>
  <MotionConfig :transition="{ type: 'spring', stiffness: 400, damping: 36 }" reduced-motion="user">
    <a href="#main" class="sr-only z-50 rounded-md bg-ink px-3 py-2 text-[var(--on-ink)] focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>

    <RouterLink to="/" data-tour="brand" class="fixed top-5 left-5 z-20 sm:left-8" aria-label="Scribble Factory, overview" @click="playSplash"><BrandMark class="size-10" /></RouterLink>

    <!-- the one floating button: opens the glass sheet. Badge = queued jobs, dot = unread notifications. -->
    <button ref="opener" type="button" data-tour="menu" class="glass fixed top-5 right-5 z-30 grid size-12 place-items-center rounded-full text-ink sm:right-8"
      :aria-label="`Open menu${queuedCount ? `, ${queuedCount} queued jobs` : ''}${unreadNotifications ? ', new notifications' : ''}`"
      :aria-expanded="open" aria-haspopup="dialog" @click="open = true">
      <Menu :size="20" aria-hidden="true" />
      <span v-if="queuedCount" class="num absolute -top-1 -left-1 grid size-5 place-items-center rounded-full bg-amber text-[11px] text-[#1b2531]">{{ queuedCount }}</span>
      <span v-if="unreadNotifications" class="absolute top-0.5 right-0.5 size-3 rounded-full border-2 border-panel bg-red" aria-hidden="true" />
    </button>

    <!-- current job: bottom right, opens the Jobs modal in the centre -->
    <button type="button" data-tour="jobs" class="glass fixed right-5 bottom-5 z-20 grid size-12 place-items-center rounded-full text-ink sm:right-8 sm:bottom-8"
      :aria-label="reelLabel" :title="online ? reelLabel : 'Live updates offline: reconnecting'" @click="drawerOpen = true">
      <Film :size="20" :class="{ reel: runningJob }" aria-hidden="true" />
      <span v-if="runningJob" class="absolute top-1 right-1 size-2.5 rounded-full bg-[#3dbb7a]" aria-hidden="true" />
      <span v-if="queuedCount" class="num absolute -top-1 -left-1 grid size-5 place-items-center rounded-full bg-amber text-[11px] text-[#1b2531]">{{ queuedCount }}</span>
    </button>

    <!-- theme toggle: light <-> dark, right of the search button -->
    <button type="button" data-tour="theme" class="glass fixed top-5 right-[4.75rem] z-30 grid size-12 place-items-center rounded-full text-ink sm:right-[5.5rem]"
      aria-label="Toggle light or dark theme" title="Toggle light or dark theme" @click="switchTheme(isDark() ? 'light' : 'dark', $event.currentTarget as HTMLElement)">
      <Moon :size="20" class="dark:hidden" aria-hidden="true" /><Sun :size="20" class="hidden dark:block" aria-hidden="true" />
    </button>

    <!-- search: filters for the Series list, next to the menu button -->
    <template v-if="filterCfg">
      <button type="button" class="glass fixed top-5 right-[8.25rem] z-30 grid size-12 place-items-center rounded-full text-ink sm:right-[9rem]"
        aria-label="Search and filter" :aria-expanded="filtersOpen" aria-controls="page-filters" @click="filtersOpen = !filtersOpen">
        <Search :size="20" aria-hidden="true" />
        <span v-if="filtering" class="absolute top-0.5 right-0.5 size-3 rounded-full border-2 border-panel bg-amber" aria-hidden="true" />
      </button>
      <!-- opens to the left of the button: a pill that unrolls out of it -->
      <Transition name="filters">
        <form v-if="filtersOpen" id="page-filters" class="glass fixed top-5 right-[11.75rem] z-30 flex h-12 w-[min(34rem,calc(100vw-14.25rem))] items-center gap-2 rounded-full pr-2 pl-5 sm:right-[12.5rem] sm:w-[min(34rem,calc(100vw-15.5rem))]"
          aria-label="Search and filter" @submit.prevent="filtersOpen = false" @keydown.esc="filtersOpen = false">
          <input ref="filterInput" v-model="search" type="search" v-bind:placeholder="filterCfg.placeholder" :aria-label="filterCfg.placeholder"
            class="filter-field min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted" />
          <select v-if="filterCfg.options" v-model="filterOption" aria-label="Filter" class="h-9 max-w-32 shrink-0 rounded-full border border-rule bg-transparent px-3 text-sm text-ink outline-none focus:border-blue">
            <option v-for="o in filterCfg.options" :key="o[0]" :value="o[0]">{{ o[1] }}</option>
          </select>
          <button v-if="filtering" type="button" class="round-btn !size-9 shrink-0" aria-label="Clear filters" title="Clear filters" @click="clearFilters"><X :size="16" aria-hidden="true" /></button>
        </form>
      </Transition>
    </template>

    <!-- the glass sheet -->
    <Teleport to="body">
      <Transition name="sheet">
        <div v-if="open" class="fixed inset-0 z-50 p-3 sm:p-6" @keydown.esc="open = false">
          <div class="absolute inset-0 bg-[var(--scrim)]" aria-hidden="true" @click="open = false" />
          <div class="glass relative mx-auto flex max-h-full max-w-6xl flex-col overflow-hidden rounded-3xl" role="dialog" aria-modal="true" aria-label="Menu">
            <header class="flex items-center gap-3 px-6 pt-6 sm:px-10 sm:pt-8">
              <BrandMark class="size-10 shrink-0" />
              <div class="min-w-0">
                <p class="font-display text-xl leading-tight font-semibold">Scribble Factory</p>
                <p class="text-xs text-muted">Stickman shorts studio</p>
              </div>
              <button ref="closer" type="button" class="round-btn ml-auto" aria-label="Close menu" @click="open = false"><X :size="19" aria-hidden="true" /></button>
            </header>

            <div class="min-h-0 flex-1 overflow-y-auto px-6 py-6 sm:px-10">
              <div class="space-y-5">
                <fieldset v-for="g in groups" :key="g.title" class="rounded-2xl border border-rule-strong px-4 pt-1 pb-4">
                  <legend class="colhead px-2">{{ g.title }}</legend>
                  <ul class="nav-row flex flex-wrap gap-2">
                    <li v-for="l in g.links" :key="l.to">
                      <RouterLink :to="l.to" class="glass-pill" :aria-current="isActive(l) ? 'page' : undefined">
                        <component :is="l.icon" :size="18" class="shrink-0" aria-hidden="true" />{{ l.name }}
                      </RouterLink>
                    </li>
                    <li v-if="g.title === 'System'">
                      <button type="button" class="glass-pill" :title="online ? undefined : 'Live updates offline: reconnecting'" @click="open = false; drawerOpen = true">
                        <Film :size="18" :class="{ reel: runningJob }" class="shrink-0" aria-hidden="true" />{{ reelLabel }}
                      </button>
                    </li>
                  </ul>
                </fieldset>
              </div>
            </div>

            <footer class="flex flex-wrap items-center justify-end gap-3 px-6 pb-6 sm:px-10 sm:pb-8">
              <fieldset class="glass-pill !inline-flex !w-auto gap-1 !p-1">
                <legend class="sr-only">Theme</legend>
                <label v-for="t in THEMES" :key="t.id"
                  class="flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue"
                  :class="theme === t.id ? 'bg-ink text-[var(--on-ink)]' : 'text-muted hover:text-ink'">
                  <input type="radio" name="theme" :value="t.id" :checked="theme === t.id" class="sr-only" @change="switchTheme(t.id, ($event.target as HTMLElement).parentElement)" />
                  <component :is="t.icon" :size="15" aria-hidden="true" />{{ t.label }}
                </label>
              </fieldset>
            </footer>
          </div>
        </div>
      </Transition>
    </Teleport>

    <main id="main" class="mx-auto min-h-full max-w-[120rem] px-5 sm:px-8 lg:px-12 2xl:px-16" :class="route.meta.full ? 'pt-20 pb-4' : 'pt-24 pb-16'">
      <RouterView v-slot="{ Component, route: r }">
        <AnimatePresence mode="wait">
          <motion.div :key="r.path" :initial="{ opacity: 0, y: 6 }" :animate="{ opacity: 1, y: 0 }"
            :exit="{ opacity: 0 }" :transition="{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }">
            <component :is="Component" />
          </motion.div>
        </AnimatePresence>
      </RouterView>
    </main>
    <JobDrawer />
    <Overlays />
    <Splash />
    <Tour />
  </MotionConfig>
</template>

<style scoped>
/* frosted glass: the page shows through, blurred, with a lit top edge. Opaque where blur is unsupported or transparency is reduced. */
.glass {
  background: color-mix(in oklab, var(--color-panel) 94%, transparent);
  border: 1px solid color-mix(in oklab, var(--color-ink) 16%, transparent);
  box-shadow: var(--shadow-pop), inset 0 1px 0 color-mix(in oklab, white 22%, transparent);
}
@supports (backdrop-filter: blur(1px)) {
  .glass { background: color-mix(in oklab, var(--color-panel) 58%, transparent); backdrop-filter: blur(28px) saturate(1.5); }
}
@media (prefers-reduced-transparency: reduce) {
  .glass { background: var(--color-panel) !important; backdrop-filter: none !important; }
}
.glass-pill {
  display: flex; width: 100%; align-items: center; gap: 0.75rem; border-radius: 0.875rem; padding: 0.7rem 1rem;
  font-size: 0.9375rem; font-weight: 600; color: var(--color-ink);
  background: color-mix(in oklab, var(--color-ink) 7%, transparent);
  border: 1px solid color-mix(in oklab, var(--color-ink) 14%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in oklab, white 14%, transparent);
  transition: background-color 0.15s, border-color 0.15s;
}
.nav-row .glass-pill { width: auto; }
a.glass-pill:hover { background: color-mix(in oklab, var(--color-ink) 13%, transparent); }
a.glass-pill[aria-current='page'] { background: color-mix(in oklab, var(--color-blue) 22%, transparent); border-color: var(--color-blue); }
.sheet-enter-active, .sheet-leave-active { transition: opacity 0.2s ease; }
.sheet-enter-active .glass, .sheet-leave-active .glass { transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1); }
.sheet-enter-from, .sheet-leave-to { opacity: 0; }
.sheet-enter-from .glass, .sheet-leave-to .glass { transform: translateY(12px) scale(0.985); }
@media (prefers-reduced-motion: reduce) {
  .sheet-enter-active, .sheet-leave-active, .sheet-enter-active .glass, .sheet-leave-active .glass { transition: none; }
}
/* the filter pill unrolls from the magnifier (its right edge) to the left, content fading in behind the reveal */
.filters-enter-active, .filters-leave-active { transition: clip-path 0.42s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease, transform 0.42s cubic-bezier(0.22, 1, 0.36, 1); }
.filters-enter-from, .filters-leave-to { clip-path: inset(0 0 0 100% round 9999px); opacity: 0; transform: translateX(1.5rem); }
.filters-enter-to, .filters-leave-from { clip-path: inset(0 0 0 0 round 9999px); opacity: 1; transform: none; }
.filter-field:focus-visible { text-decoration: underline; text-decoration-color: var(--color-blue); text-underline-offset: 6px; }
@media (prefers-reduced-motion: reduce) {
  .filters-enter-active, .filters-leave-active { transition: none; }
}
</style>
