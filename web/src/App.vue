<script setup lang="ts">
import { Users, AudioLines, Backpack, Bell, Boxes, CircleHelp, Clapperboard, ClipboardCheck, Film, Globe2, History, Images, Layers, LayoutDashboard, Menu, Mic, Search, Monitor, Moon, Mountain, PawPrint, PersonStanding, Send, Settings, Shirt, Smile, Sun, X } from 'lucide-vue-next'
import { AnimatePresence, motion, MotionConfig } from 'motion-v'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import BrandMark from './components/BrandMark.vue'
import NavWheel from './components/NavWheel.vue'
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

// The shell is one floating menu button (top right) or a right-click: both open the navigation wheel with every link, grouped.
const route = useRoute()
type Link = { to: string; name: string; icon: typeof Layers; match: (n: string) => boolean }
const groups: { title: string; icon: typeof Layers; links: Link[]; extra?: boolean }[] = [
  { title: 'Studio', icon: Clapperboard, links: [
    { to: '/', name: 'Overview', icon: LayoutDashboard, match: (n) => n === 'overview' },
    { to: '/series', name: 'Series', icon: Layers, match: (n) => n.startsWith('series') || n === 'part' || n === 'new-series' || n === 'new-part' },
    { to: '/characters', name: 'Characters', icon: Users, match: (n) => n.startsWith('character') || n === 'cast-edit' },
    { to: '/review', name: 'Review', icon: ClipboardCheck, match: (n) => n === 'review' },
    { to: '/gallery', name: 'Gallery', icon: Images, match: (n) => n === 'gallery' },
  ] },
  { title: 'Library', icon: Boxes, links: [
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
  { title: 'Publish', icon: Send, links: [
    { to: '/posted', name: 'Posted', icon: Send, match: (n) => n === 'posted' },
    { to: '/history', name: 'History', icon: History, match: (n) => n === 'history' },
  ] },
  { title: 'System', icon: Settings, extra: true, links: [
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
watch(open, (o) => { if (!o) opener.value?.focus() })
// right-click anywhere opens the wheel, except where the browser menu is useful (text fields, media) or with Shift held
document.addEventListener('contextmenu', (e) => {
  if (e.shiftKey || (e.target as HTMLElement).closest('input, textarea, select, video, audio, [contenteditable]')) return
  e.preventDefault(); open.value = true
})
watch(() => route.fullPath, () => { open.value = false; filtersOpen.value = false })

// the search button (Series list only): a small popover with the list's filters
const filtersOpen = ref(false)
const filterInput = ref<HTMLInputElement>()
// the Studio pages that have filters: a placeholder, and an optional second dropdown
const FILTERS: Record<string, { placeholder: string; options?: [string, string][] }> = {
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
    <button v-if="route.name !== 'part'" ref="opener" type="button" data-tour="menu" class="glass fixed top-5 right-5 z-30 grid size-12 place-items-center rounded-full text-ink sm:right-8"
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
    <button v-if="route.name !== 'part'" type="button" data-tour="theme" class="glass fixed top-5 right-[4.75rem] z-30 grid size-12 place-items-center rounded-full text-ink sm:right-[5.5rem]"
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

    <NavWheel :open="open" :groups="groups" :current="String(route.name ?? '')" @close="open = false">
      <fieldset class="wheel-themes">
        <legend class="sr-only">Theme</legend>
        <label v-for="t in THEMES" :key="t.id"
          class="flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue"
          :class="theme === t.id ? 'bg-ink text-[var(--on-ink)]' : 'text-muted hover:text-ink'">
          <input type="radio" name="theme" :value="t.id" :checked="theme === t.id" class="sr-only" @change="switchTheme(t.id, ($event.target as HTMLElement).parentElement)" />
          <component :is="t.icon" :size="15" aria-hidden="true" />{{ t.label }}
        </label>
      </fieldset>
    </NavWheel>

    <main id="main" class="mx-auto min-h-full max-w-[120rem] px-5 sm:px-8 lg:px-12 2xl:px-16" :class="route.name === 'part' ? 'max-w-none !px-0' : route.meta.full ? 'pt-20 pb-4' : 'pt-24 pb-16'">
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
/* the theme switch is a card too: same size as the link cards, the three options stacked */
.wheel-themes { display: flex; flex-direction: column; justify-content: center; gap: 0.25rem; width: 6.25rem; height: 8.75rem; padding: 0.5rem; border-radius: 0.65rem; background: var(--color-panel); border: 1px solid color-mix(in oklab, var(--color-ink) 28%, transparent); box-shadow: var(--shadow-pop); }
.wheel-themes label { justify-content: flex-start; }
/* the filter pill unrolls from the magnifier (its right edge) to the left, content fading in behind the reveal */
.filters-enter-active, .filters-leave-active { transition: clip-path 0.42s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease, transform 0.42s cubic-bezier(0.22, 1, 0.36, 1); }
.filters-enter-from, .filters-leave-to { clip-path: inset(0 0 0 100% round 9999px); opacity: 0; transform: translateX(1.5rem); }
.filters-enter-to, .filters-leave-from { clip-path: inset(0 0 0 0 round 9999px); opacity: 1; transform: none; }
.filter-field:focus-visible { text-decoration: underline; text-decoration-color: var(--color-blue); text-underline-offset: 6px; }
@media (prefers-reduced-motion: reduce) {
  .filters-enter-active, .filters-leave-active { transition: none; }
}
</style>
