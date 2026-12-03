<!-- The guided tour: a dimmed page with a spotlight cut out around the current target and a card beside it. Steps live in composables/tour.ts. -->
<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { type Box, placeCard } from '../lib/tourPlace'
import { endTour, STEPS, stepTour, tourIndex, tourStep } from '../composables/tour'

const router = useRouter()
const card = ref<HTMLElement>()
const nextBtn = ref<HTMLButtonElement>()
const box = ref<Box | null>(null)
const pos = ref({ left: 0, top: 0 })
const PAD = 8
let token = 0

const measure = (el: Element | null): Box | null => {
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { left: r.left - PAD, top: r.top - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
}
const place = () => {
  const c = card.value
  pos.value = placeCard(box.value, { width: c?.offsetWidth ?? 340, height: c?.offsetHeight ?? 180 }, innerWidth, innerHeight)
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

// find the target (the route's page may still be loading: poll for about 1.5 s), then spotlight it; no target = centred card
async function show() {
  const step = tourStep.value, mine = ++token
  if (!step) return
  const routed = !!step.route && router.currentRoute.value.path !== step.route
  if (routed) await router.push(step.route!)
  // the old page stays in the DOM until its exit fade ends, so a route change gets a pause before the first look
  if (routed) await wait(250)
  const find = () => (step.target ? document.querySelector(step.target) : null)
  let el = find()
  for (let i = 0; step.target && !el && i < 30 && mine === token; i++) { await wait(50); el = find() }
  if (mine !== token) return
  el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  box.value = measure(el)
  await nextTick()
  place()
  nextBtn.value?.focus()
  // keep following the target while the page settles (smooth scroll, route transition): look it up again each time
  for (let i = 0; i < 20 && mine === token; i++) {
    await wait(50)
    const now = find()
    if (now) { box.value = measure(now); place() }
  }
}
watch(tourIndex, (i) => { if (i === null) token++; else show() }, { immediate: true })
const refit = () => { if (tourStep.value) show() }
const onKey = (e: KeyboardEvent) => {
  if (!tourStep.value) return
  if (e.key === 'Escape') { e.stopImmediatePropagation(); endTour() }
  else if (e.key === 'ArrowRight') stepTour(1)
  else if (e.key === 'ArrowLeft') stepTour(-1)
}
window.addEventListener('keydown', onKey, true)
window.addEventListener('resize', refit)
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', refit) })
</script>

<template>
  <Teleport to="body">
    <div v-if="tourStep" class="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label="Guided tour">
      <!-- the spotlight: a transparent box whose huge shadow dims everything else; it glides between targets -->
      <div class="spot" :class="!box && 'spot-none'" :style="box ? { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' } : undefined" aria-hidden="true" />
      <div ref="card" class="raised tour-card" :style="{ left: pos.left + 'px', top: pos.top + 'px' }">
        <button type="button" class="round-btn absolute top-2 right-2" aria-label="Leave the tour" title="Leave the tour" @click="endTour"><X :size="17" aria-hidden="true" /></button>
        <p class="colhead">Step {{ (tourIndex ?? 0) + 1 }} of {{ STEPS.length }}</p>
        <h2 class="font-display mt-1 pr-8 text-xl leading-tight font-semibold">{{ tourStep.title }}</h2>
        <p class="mt-2 text-sm text-muted">{{ tourStep.text }}</p>
        <div class="mt-4 flex items-center gap-2">
          <button v-if="tourIndex" type="button" class="btn btn-secondary" @click="stepTour(-1)">Back</button>
          <button v-else type="button" class="btn btn-secondary" @click="endTour">Skip</button>
          <button ref="nextBtn" type="button" class="btn btn-primary ml-auto" @click="stepTour(1)">{{ tourIndex === STEPS.length - 1 ? 'Done' : 'Next' }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.spot { position: fixed; border-radius: 1rem; box-shadow: 0 0 0 100vmax var(--scrim); outline: 2px solid var(--color-amber); transition: left 0.35s cubic-bezier(0.22, 1, 0.36, 1), top 0.35s cubic-bezier(0.22, 1, 0.36, 1), width 0.35s cubic-bezier(0.22, 1, 0.36, 1), height 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
.spot-none { left: 50%; top: 50%; width: 0; height: 0; outline: none; }
.tour-card { position: fixed; width: min(22rem, calc(100vw - 24px)); padding: 1.1rem 1.25rem; transition: left 0.35s cubic-bezier(0.22, 1, 0.36, 1), top 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
@media (prefers-reduced-motion: reduce) { .spot, .tour-card { transition: none; } }
</style>
