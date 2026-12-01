<script setup lang="ts">
import { AudioLines, Backpack, Bell, Boxes, CircleHelp, ClipboardCheck, Film, History, Images, Layers, LayoutDashboard, Menu, Monitor, Moon, Mountain, PawPrint, PersonStanding, Send, Shirt, SlidersHorizontal, Smile, Sun, X } from 'lucide-vue-next'
import { AnimatePresence, motion, MotionConfig } from 'motion-v'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import BrandMark from './components/BrandMark.vue'
import JobDrawer from './components/JobDrawer.vue'
import Overlays from './components/Overlays.vue'
import Splash from './components/Splash.vue'
import { playSplash } from './composables/splash'
import { drawerOpen, onLive, online, queuedCount, runningJob, startLive } from './composables/live'
import { refreshNotifications, unreadNotifications } from './composables/notifications'
import { theme, type Theme } from './composables/theme'

// The shell is one floating hamburger button (top right) that opens a frosted-glass sheet with every link, grouped.
const route = useRoute()
type Link = { to: string; name: string; icon: typeof Layers; match: (n: string) => boolean }
const groups: { title: string; links: Link[] }[] = [
  { title: 'Studio', links: [
    { to: '/', name: 'Overview', icon: LayoutDashboard, match: (n) => n === 'overview' },
    { to: '/series', name: 'Series', icon: Layers, match: (n) => n.startsWith('series') || n === 'part' || n === 'new-series' || n === 'new-part' },
    { to: '/review', name: 'Review', icon: ClipboardCheck, match: (n) => n === 'review' },
    { to: '/gallery', name: 'Gallery', icon: Images, match: (n) => n === 'gallery' },
  ] },
  { title: 'Library', links: [
    { to: '/props', name: 'Props', icon: Backpack, match: (n) => n.startsWith('prop') },
    { to: '/expressions', name: 'Expressions', icon: Smile, match: (n) => n === 'expressions' },
    { to: '/creatures', name: 'Creatures', icon: PawPrint, match: (n) => n.startsWith('creature') },
    { to: '/wardrobe', name: 'Wardrobe', icon: Shirt, match: (n) => n.startsWith('wardrobe') },
    { to: '/sets', name: 'Sets', icon: Mountain, match: (n) => n === 'sets' || n === 'set-edit' },
    { to: '/objects', name: 'World Items', icon: Boxes, match: (n) => n === 'objects' },
    { to: '/actions', name: 'Actions', icon: PersonStanding, match: (n) => n.startsWith('action') },
    { to: '/sounds', name: 'Sounds', icon: AudioLines, match: (n) => n === 'sounds' },
  ] },
  { title: 'Publish', links: [
    { to: '/posted', name: 'Posted', icon: Send, match: (n) => n === 'posted' },
    { to: '/history', name: 'History', icon: History, match: (n) => n === 'history' },
  ] },
  { title: 'System', links: [
    { to: '/notifications', name: 'Notifications', icon: Bell, match: (n) => n === 'notifications' },
    { to: '/help', name: 'Help', icon: CircleHelp, match: (n) => n === 'help' },
    { to: '/settings', name: 'Settings', icon: SlidersHorizontal, match: (n) => n === 'settings' },
  ] },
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
const isActive = (l: Link) => l.match(String(route.name ?? ''))

// the glass sheet: Esc and the scrim close it, focus goes in on open and back to the button on close
const open = ref(false)
const opener = ref<HTMLButtonElement>()
const closer = ref<HTMLButtonElement>()
watch(open, async (o) => {
  if (o) { await nextTick(); closer.value?.focus() } else opener.value?.focus()
})
watch(() => route.fullPath, () => { open.value = false })
</script>

<template>
  <MotionConfig :transition="{ type: 'spring', stiffness: 400, damping: 36 }" reduced-motion="user">
    <a href="#main" class="sr-only z-50 rounded-md bg-ink px-3 py-2 text-[var(--on-ink)] focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>

    <RouterLink to="/" class="fixed top-5 left-5 z-20 sm:left-8" aria-label="Scribble Factory, overview" @click="playSplash"><BrandMark class="size-10" /></RouterLink>

    <!-- the one floating button: opens the glass sheet. Badge = queued jobs, dot = unread notifications. -->
    <button ref="opener" type="button" class="glass fixed top-5 right-5 z-30 grid size-12 place-items-center rounded-full text-ink sm:right-8"
      :aria-label="`Open menu${queuedCount ? `, ${queuedCount} queued jobs` : ''}${unreadNotifications ? ', new notifications' : ''}`"
      :aria-expanded="open" aria-haspopup="dialog" @click="open = true">
      <Menu :size="20" aria-hidden="true" />
      <span v-if="queuedCount" class="num absolute -top-1 -left-1 grid size-5 place-items-center rounded-full bg-amber text-[11px] text-[#1b2531]">{{ queuedCount }}</span>
      <span v-if="unreadNotifications" class="absolute top-0.5 right-0.5 size-3 rounded-full border-2 border-panel bg-red" aria-hidden="true" />
    </button>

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
              <div class="grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
                <section v-for="g in groups" :key="g.title" :aria-labelledby="`nav-${g.title}`">
                  <h2 :id="`nav-${g.title}`" class="colhead pb-2">{{ g.title }}</h2>
                  <ul class="space-y-2">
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
                </section>
              </div>
            </div>

            <footer class="flex flex-wrap items-center justify-end gap-3 px-6 pb-6 sm:px-10 sm:pb-8">
              <fieldset class="glass-pill !inline-flex !w-auto gap-1 !p-1">
                <legend class="sr-only">Theme</legend>
                <label v-for="t in THEMES" :key="t.id"
                  class="flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue"
                  :class="theme === t.id ? 'bg-ink text-[var(--on-ink)]' : 'text-muted hover:text-ink'">
                  <input v-model="theme" type="radio" name="theme" :value="t.id" class="sr-only" />
                  <component :is="t.icon" :size="15" aria-hidden="true" />{{ t.label }}
                </label>
              </fieldset>
            </footer>
          </div>
        </div>
      </Transition>
    </Teleport>

    <main id="main" class="mx-auto min-h-full max-w-[88rem] px-5 sm:px-8 lg:px-24" :class="route.meta.full ? 'pt-20 pb-4' : 'pt-24 pb-16'">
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
a.glass-pill:hover { background: color-mix(in oklab, var(--color-ink) 13%, transparent); }
a.glass-pill[aria-current='page'] { background: color-mix(in oklab, var(--color-blue) 22%, transparent); border-color: var(--color-blue); }
.sheet-enter-active, .sheet-leave-active { transition: opacity 0.2s ease; }
.sheet-enter-active .glass, .sheet-leave-active .glass { transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1); }
.sheet-enter-from, .sheet-leave-to { opacity: 0; }
.sheet-enter-from .glass, .sheet-leave-to .glass { transform: translateY(12px) scale(0.985); }
@media (prefers-reduced-motion: reduce) {
  .sheet-enter-active, .sheet-leave-active, .sheet-enter-active .glass, .sheet-leave-active .glass { transition: none; }
}
</style>
