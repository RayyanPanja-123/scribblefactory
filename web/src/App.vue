<script setup lang="ts">
import { AnimatePresence, motion, MotionConfig } from 'motion-v'
import { onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import JobDrawer from './components/JobDrawer.vue'
import Overlays from './components/Overlays.vue'
import Sidebar from './components/Sidebar.vue'
import Splash from './components/Splash.vue'
import Topbar from './components/Topbar.vue'
import Tour from './components/Tour.vue'
import { splashOpen } from './composables/splash'
import { startTour, tourSeen } from './composables/tour'
import { onLive, startLive } from './composables/live'
import { refreshNotifications } from './composables/notifications'
import { refreshWaiting } from './composables/waiting'
import JumpTo from './components/JumpTo.vue'
import NotificationsPanel from './components/NotificationsPanel.vue'
import { filterOption, jumpOpen, search } from './composables/ui'

// The shell: persistent sidebar + top bar around the page (handoff rules 1-3). No wheel, no right-click menu.
const route = useRoute()
watch(() => route.matched[0]?.path, () => { search.value = ''; filterOption.value = 'all' }) // one page's filter never leaks into another
// first visit: offer the tour once the splash has finished
const offerTour = () => { if (!tourSeen()) setTimeout(startTour, 600) }
onMounted(() => {
  if (splashOpen.value) { const stop = watch(splashOpen, (o) => { if (!o) { stop(); offerTour() } }) } else offerTour()
  startLive()
  refreshNotifications(); refreshWaiting()
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); jumpOpen.value = true } })
})
onLive((event) => {
  if (event.type === 'part-changed' || event.type === 'series-changed' || event.type === 'actions-changed' || event.type === 'resync') {
    refreshNotifications(); refreshWaiting()
  }
})
</script>

<template>
  <MotionConfig :transition="{ type: 'spring', stiffness: 400, damping: 36 }" reduced-motion="user">
    <a href="#main" class="sr-only z-50 rounded-md bg-ink px-3 py-2 text-[var(--on-ink)] focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
    <Sidebar />
    <div class="shell">
      <Topbar />
      <main id="main" class="mx-auto min-h-full max-w-[120rem] px-5 sm:px-8 lg:px-10" :class="route.name === 'part' ? 'max-w-none !px-0' : route.meta.full ? 'pt-6 pb-4' : 'pt-8 pb-16'">
        <RouterView v-slot="{ Component, route: r }">
          <AnimatePresence mode="wait">
            <motion.div :key="r.matched.length > 1 ? r.matched[0].path : r.path" :initial="{ opacity: 0, y: 6 }" :animate="{ opacity: 1, y: 0 }"
              :exit="{ opacity: 0 }" :transition="{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }">
              <component :is="Component" />
            </motion.div>
          </AnimatePresence>
        </RouterView>
      </main>
    </div>
    <JobDrawer />
    <JumpTo />
    <NotificationsPanel />
    <Overlays />
    <Splash />
    <Tour />
  </MotionConfig>
</template>

<style scoped>
.shell { margin-left: var(--sidebar-w); min-height: 100vh; }
@media (max-width: 1179px) { .shell { margin-left: 76px; } }
</style>
