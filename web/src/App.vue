<script setup lang="ts">
import { AudioLines, Backpack, Bell, Boxes, CircleHelp, ClipboardCheck, Film, History, Images, Layers, LayoutDashboard, Menu, Monitor, Moon, Mountain, PanelLeftClose, PanelLeftOpen, PawPrint, PersonStanding, Search, Send, Settings, Shirt, SlidersHorizontal, Smile, Sun, X } from 'lucide-vue-next'
import { AnimatePresence, motion, MotionConfig } from 'motion-v'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandMark from './components/BrandMark.vue'
import JobDrawer from './components/JobDrawer.vue'
import Overlays from './components/Overlays.vue'
import { drawerOpen, onLive, online, queuedCount, runningJob, startLive } from './composables/live'
import { refreshNotifications, unreadNotifications } from './composables/notifications'
import { theme, type Theme } from './composables/theme'
import { search } from './composables/ui'

// The shell is an exposure sheet's left margin: brand, ruled nav groups, theme at the foot.
// Under 1024 px the margin becomes a drawer behind the menu button.
const route = useRoute()
const router = useRouter()
type Tab = { to: string; name: string; icon: typeof Layers; match: (n: string) => boolean }
const groups: { title: string; tabs: Tab[] }[] = [
  { title: 'Studio', tabs: [
    { to: '/', name: 'Overview', icon: LayoutDashboard, match: (n) => n === 'overview' },
    { to: '/series', name: 'Series', icon: Layers, match: (n) => n.startsWith('series') || n === 'part' || n === 'new-series' || n === 'new-part' },
    { to: '/review', name: 'Review', icon: ClipboardCheck, match: (n) => n === 'review' },
    { to: '/gallery', name: 'Gallery', icon: Images, match: (n) => n === 'gallery' },
  ] },
  { title: 'Library', tabs: [
    { to: '/props', name: 'Props', icon: Backpack, match: (n) => n.startsWith('prop') },
    { to: '/expressions', name: 'Expressions', icon: Smile, match: (n) => n === 'expressions' },
    { to: '/creatures', name: 'Creatures', icon: PawPrint, match: (n) => n.startsWith('creature') },
    { to: '/wardrobe', name: 'Wardrobe', icon: Shirt, match: (n) => n.startsWith('wardrobe') },
    { to: '/sets', name: 'Sets', icon: Mountain, match: (n) => n === 'sets' || n === 'set-edit' },
    { to: '/objects', name: 'World Items', icon: Boxes, match: (n) => n === 'objects' },
    { to: '/actions', name: 'Actions', icon: PersonStanding, match: (n) => n.startsWith('action') },
    { to: '/sounds', name: 'Sounds', icon: AudioLines, match: (n) => n === 'sounds' },
  ] },
]
const utilityLinks = [
  { to: '/posted', name: 'Posted', icon: Send, position: 'translate(-148px, -18px)' },
  { to: '/history', name: 'History', icon: History, position: 'translate(-124px, -82px)' },
  { to: '/help', name: 'Help', icon: CircleHelp, position: 'translate(-74px, -132px)' },
  { to: '/settings', name: 'Settings', icon: SlidersHorizontal, position: 'translate(-10px, -152px)' },
]
const THEMES: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
]
onMounted(() => {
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

const isActive = (t: Tab) => t.match(String(route.name ?? ''))
const isUtilityActive = (link: { to: string }) => route.path === link.to
const utilityPageActive = computed(() => utilityLinks.some((link) => isUtilityActive(link)))
const current = computed(() => groups.flatMap((g) => g.tabs).find(isActive))

const menuOpen = ref(false)
const collapsed = ref(true) // desktop rail: icons only until opened
const utilityOpen = ref(false)
watch(() => route.fullPath, () => { menuOpen.value = false; utilityOpen.value = false })

// searching jumps to the series list, where the filter applies
watch(search, (q) => {
  if (q && route.name !== 'series') router.push('/series')
})
</script>

<template>
  <MotionConfig :transition="{ type: 'spring', stiffness: 400, damping: 36 }" reduced-motion="user">
    <a href="#main" class="sr-only z-50 rounded-md bg-ink px-3 py-2 text-[var(--on-ink)] focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
    <div class="flex h-full">
      <!-- left margin rail -->
      <div v-if="menuOpen" class="fixed inset-0 z-30 bg-[var(--scrim)] lg:hidden" aria-hidden="true" @click="menuOpen = false" />
      <aside
        class="fixed inset-y-0 left-0 z-40 flex w-[var(--rail-w)] flex-col border-r border-rule bg-panel transition-transform duration-200 lg:static lg:translate-x-0"
        :class="[collapsed && 'lg:w-16', menuOpen ? 'translate-x-0 shadow-[var(--shadow-pop)]' : '-translate-x-full']" aria-label="Main">
        <div class="flex items-center gap-3 border-b border-rule px-4 py-4" :class="collapsed && 'lg:justify-center lg:px-0'">
          <BrandMark class="size-10 shrink-0" />
          <div class="min-w-0" :class="collapsed && 'lg:hidden'">
            <p class="font-display text-[17px] leading-tight font-semibold whitespace-nowrap">Scribble Factory</p>
            <p class="text-xs text-muted">Stickman shorts studio</p>
          </div>
          <button class="round-btn ml-auto size-9! lg:hidden" aria-label="Close menu" @click="menuOpen = false"><X :size="18" /></button>
        </div>

        <nav class="min-h-0 flex-1 overflow-y-auto px-3 py-3 overflow-x-hidden">
          <section v-for="g in groups" :key="g.title" class="mb-4">
            <h2 class="colhead px-2 pb-1.5" :class="collapsed && 'lg:sr-only'">{{ g.title }}</h2>
            <ul class="space-y-0.5">
              <li v-for="t in g.tabs" :key="t.to">
                <RouterLink :to="t.to" :aria-current="isActive(t) ? 'page' : undefined" :title="collapsed ? t.name : undefined"
                  class="group relative flex items-center gap-3 rounded-md px-2 py-2 text-sm font-medium transition-colors"
                  :class="[collapsed && 'lg:justify-center', isActive(t) ? 'bg-ink text-[var(--on-ink)]' : 'text-muted hover:bg-well hover:text-ink']">
                  <component :is="t.icon" :size="17" class="shrink-0" aria-hidden="true" />
                  <span :class="collapsed && 'lg:sr-only'">{{ t.name }}</span>
                </RouterLink>
              </li>
            </ul>
          </section>
        </nav>

        <fieldset class="border-t border-rule px-4 py-4" :class="collapsed && 'lg:hidden'">
          <legend class="colhead float-left mb-2 w-full">Theme</legend>
          <div class="clear-both grid grid-cols-3 gap-1 rounded-md border border-rule bg-well p-1">
            <label v-for="t in THEMES" :key="t.id"
              class="flex cursor-pointer flex-col items-center gap-0.5 rounded-sm py-1.5 text-[11px] font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue"
              :class="theme === t.id ? 'bg-panel text-ink shadow-[var(--shadow-sheet)]' : 'text-muted hover:text-ink'">
              <input v-model="theme" type="radio" name="theme" :value="t.id" class="sr-only" />
              <component :is="t.icon" :size="15" aria-hidden="true" />{{ t.label }}
            </label>
          </div>
        </fieldset>
        <button type="button" class="hidden items-center gap-3 border-t border-rule px-5 py-3 text-sm font-medium text-muted hover:text-ink lg:flex"
          :class="collapsed && 'lg:justify-center lg:px-0'" :aria-expanded="!collapsed" :aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
          :title="collapsed ? 'Expand sidebar' : undefined" @click="collapsed = !collapsed">
          <component :is="collapsed ? PanelLeftOpen : PanelLeftClose" :size="17" aria-hidden="true" />
          <span :class="collapsed && 'lg:sr-only'">Collapse</span>
        </button>
      </aside>

      <!-- radial utility menu: publishing and app utilities stay available without lengthening the main rail -->
      <div id="utility-links" class="fixed right-5 bottom-5 z-50 size-14 sm:right-8 sm:bottom-8" aria-label="Utilities">
        <TransitionGroup name="utility-orb">
          <RouterLink v-for="link in utilityLinks" v-if="utilityOpen" :key="link.to" :to="link.to"
            class="absolute right-0 bottom-0 grid size-12 place-items-center rounded-full border text-muted shadow-[var(--shadow-pop)] transition-colors hover:bg-well hover:text-ink"
            :class="isUtilityActive(link) ? 'border-blue bg-blue text-white' : 'border-rule bg-panel'"
            :style="{ transform: link.position }" :aria-current="isUtilityActive(link) ? 'page' : undefined" :aria-label="link.name" :title="link.name">
            <component :is="link.icon" :size="19" aria-hidden="true" />
            <span class="sr-only">{{ link.name }}</span>
          </RouterLink>
        </TransitionGroup>
        <button class="round-btn absolute inset-0 m-auto grid place-items-center size-14! rounded-full! border-2 bg-ink p-0 text-[var(--on-ink)] shadow-[var(--shadow-pop)] transition-transform hover:scale-105"
          :class="utilityOpen ? 'rotate-45' : ''" aria-label="Utilities" :aria-expanded="utilityOpen" aria-controls="utility-links"
          @click="utilityOpen = !utilityOpen">
          <Settings :size="22" :class="utilityOpen || utilityPageActive ? 'animate-spin' : ''" aria-hidden="true" />
        </button>
      </div>

      <div class="flex min-w-0 flex-1 flex-col">
        <header class="flex items-center gap-3 border-b border-rule bg-panel px-4 py-3 lg:px-8">
          <button class="round-btn shrink-0 lg:hidden" aria-label="Open menu" :aria-expanded="menuOpen" @click="menuOpen = true"><Menu :size="18" /></button>
          <p class="truncate font-display text-lg font-semibold lg:hidden">{{ current?.name ?? 'Scribble Factory' }}</p>
          <label class="ml-auto hidden w-full max-w-72 min-w-0 items-center sm:flex gap-2 rounded-md border border-rule bg-well px-3 py-2 focus-within:border-blue">
            <Search :size="16" class="shrink-0 text-faint" aria-hidden="true" />
            <span class="sr-only">Search series</span>
            <input v-model="search" type="search" placeholder="Search series" class="w-full bg-transparent text-sm outline-none placeholder:text-muted" />
          </label>
          <RouterLink to="/series" class="round-btn ml-auto shrink-0 sm:hidden" aria-label="Search series"><Search :size="18" aria-hidden="true" /></RouterLink>
          <!-- job indicator: spins while a job runs, badge = queued jobs; opens the drawer -->
          <button class="round-btn relative shrink-0" :class="{ 'text-blue-ink!': runningJob }" :aria-label="reelLabel"
            :title="online ? reelLabel : 'Live updates offline: reconnecting'" @click="drawerOpen = true">
            <Film :size="19" :class="{ reel: runningJob }" aria-hidden="true" />
            <span v-if="queuedCount" class="num absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-amber text-[11px] text-[#1b2531]">
              {{ queuedCount }}</span>
            <span v-if="!online" class="absolute right-0.5 bottom-0.5 size-2 rounded-full bg-faint" aria-hidden="true" />
          </button>
          <RouterLink to="/notifications" class="round-btn relative shrink-0" :class="route.name === 'notifications' ? 'text-blue-ink!' : ''"
            :aria-label="unreadNotifications ? 'Notifications, new items' : 'Notifications'" :aria-current="route.name === 'notifications' ? 'page' : undefined"
            :title="unreadNotifications ? 'New notifications' : 'Notifications'">
            <Bell :size="19" aria-hidden="true" />
            <span v-if="unreadNotifications" class="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-panel bg-red" aria-hidden="true" />
          </RouterLink>
        </header>

        <main id="main" class="min-h-0 flex-1 overflow-y-auto px-4 pt-6 pb-16 lg:px-8">
          <RouterView v-slot="{ Component, route: r }">
            <AnimatePresence mode="wait">
              <motion.div :key="r.path" :initial="{ opacity: 0, y: 6 }" :animate="{ opacity: 1, y: 0 }"
                :exit="{ opacity: 0 }" :transition="{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }">
                <component :is="Component" />
              </motion.div>
            </AnimatePresence>
          </RouterView>
        </main>
      </div>
      <JobDrawer />
    </div>
    <Overlays />
  </MotionConfig>
</template>

<style scoped>
.utility-orb-enter-active,
.utility-orb-leave-active {
  transition: opacity 180ms ease, transform 240ms cubic-bezier(.2, .9, .2, 1);
}

.utility-orb-enter-from,
.utility-orb-leave-to {
  opacity: 0;
  transform: translate(0, 0) scale(.45) !important;
}
</style>
