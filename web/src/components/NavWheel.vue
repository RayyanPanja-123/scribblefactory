<script setup lang="ts">
// The navigation wheel: groups sit on an inner ring, the active group's links fan out on an outer ring like a spread deck of cards.
// Opens from the menu button or a right-click; Esc, the backdrop or the hub close it.
import { X } from 'lucide-vue-next'
import type { Component } from 'vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

type Link = { to: string; name: string; icon: Component; match: (n: string) => boolean }
const props = defineProps<{ open: boolean; groups: { title: string; icon: Component; links: Link[]; extra?: boolean }[]; current: string }>()
const emit = defineEmits<{ close: [] }>()
const router = useRouter()

const mounted = ref(false) // in the DOM
const spread = ref(false) // cards are out (false: stacked on the hub)
const active = ref(0)
const dealt = ref(false) // the outer ring's cards are out; drops for a frame when the group changes, so a new hand is dealt
const hub = ref<HTMLButtonElement>()
let timer: number | undefined
watch(() => props.open, async (o) => {
  clearTimeout(timer)
  if (o) {
    active.value = Math.max(0, props.groups.findIndex((g) => g.links.some((l) => l.match(props.current))))
    mounted.value = true
    await nextTick(); void document.body.offsetHeight // commit the stacked state first, so the spread animates
    spread.value = true; dealt.value = true
    hub.value?.focus()
  } else {
    spread.value = false; dealt.value = false
    timer = window.setTimeout(() => { mounted.value = false }, 420)
  }
})
onBeforeUnmount(() => clearTimeout(timer))
watch(active, async () => {
  if (!spread.value) return
  dealt.value = false
  await nextTick(); void document.body.offsetHeight
  dealt.value = true
})

// ring radii follow the viewport, so the wheel always fits
const vmin = ref(Math.min(window.innerWidth, window.innerHeight))
const onResize = () => { vmin.value = Math.min(window.innerWidth, window.innerHeight) }
window.addEventListener('resize', onResize)
onBeforeUnmount(() => window.removeEventListener('resize', onResize))
const outerR = computed(() => Math.max(170, Math.min(300, vmin.value / 2 - 80)))
const innerR = computed(() => outerR.value * 0.42)

const place = (i: number, n: number, r: number, offset = 0) => {
  const a = ((i / n) * 360 + offset) * Math.PI / 180
  return { x: Math.sin(a) * r, y: -Math.cos(a) * r, a: (i / n) * 360 + offset }
}
const inner = computed(() => props.groups.map((g, i) => ({ g, i, ...place(i, props.groups.length, innerR.value) })))
const outer = computed(() => {
  const g = props.groups[active.value]
  const items: (Link | null)[] = [...(g?.links ?? []), ...(g?.extra ? [null] : [])] // null: the default slot (the theme switch)
  return items.map((l, i) => ({ l, i, ...place(i, items.length, outerR.value) }))
})
const go = (to: string) => { emit('close'); router.push(to) }
const style = (p: { x: number; y: number; a: number }, i: number) => ({
  '--x': `${p.x}px`, '--y': `${p.y}px`, '--r': `${(p.a % 360) * 0.08 - 3}deg`, '--d': `${i * 28}ms`,
})
</script>

<template>
  <Teleport to="body">
    <div v-if="mounted" class="wheel fixed inset-0 z-50 grid place-items-center overflow-hidden" :class="{ spread }" role="dialog" aria-modal="true" aria-label="Menu"
      @keydown.esc="emit('close')" @click.self="emit('close')">
      <div class="absolute inset-0 bg-[var(--scrim)] backdrop" aria-hidden="true" @click="emit('close')" />

      <!-- outer ring: the links of the active group; re-keyed so every switch deals a fresh hand -->
      <ul :key="active" class="contents">
        <li v-for="o in outer" :key="o.l?.to ?? 'extra'" class="card" :class="{ dealt }" :style="style(o, o.i)">
          <slot v-if="!o.l" />
          <a v-else :href="o.l.to" class="face" :aria-current="o.l.match(current) ? 'page' : undefined" @click.prevent="go(o.l.to)">
            <component :is="o.l.icon" :size="14" class="pip" aria-hidden="true" />
            <component :is="o.l.icon" :size="34" :stroke-width="1.5" aria-hidden="true" />
            <span class="name">{{ o.l.name }}</span>
            <component :is="o.l.icon" :size="14" class="pip flip" aria-hidden="true" />
          </a>
        </li>
      </ul>

      <!-- inner ring: the groups -->
      <ul class="contents">
        <li v-for="n in inner" :key="n.g.title" class="card" :class="{ dealt: spread }" :style="style(n, n.i)">
          <button type="button" class="face group" :class="{ on: active === n.i }" :aria-expanded="active === n.i"
            @click="active = n.i" @mouseenter="active = n.i" @focus="active = n.i">
            <component :is="n.g.icon" :size="14" class="pip" aria-hidden="true" />
            <component :is="n.g.icon" :size="28" :stroke-width="1.5" aria-hidden="true" />
            <span class="name">{{ n.g.title }}</span>
            <component :is="n.g.icon" :size="14" class="pip flip" aria-hidden="true" />
          </button>
        </li>
      </ul>

      <button ref="hub" type="button" class="hub" aria-label="Close menu" @click="emit('close')"><X :size="22" aria-hidden="true" /></button>
    </div>
  </Teleport>
</template>

<style scoped>
.backdrop { opacity: 0; transition: opacity 0.3s ease; }
.spread .backdrop { opacity: 1; }
/* every card starts stacked on the hub, then fans out to its place with a small tilt, one after another */
.card {
  position: absolute; left: 50%; top: 50%; list-style: none;
  transform: translate(-50%, -50%) rotate(0deg) scale(0.5); opacity: 0; transform-origin: 50% 160%;
  transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1) calc(var(--d) * 0.6), opacity 0.2s ease;
}
.card.dealt {
  transform: translate(calc(-50% + var(--x)), calc(-50% + var(--y))) rotate(var(--r)) scale(1); opacity: 1;
  transition-delay: var(--d), var(--d); transition-duration: 0.55s, 0.3s;
  transition-timing-function: cubic-bezier(0.25, 1, 0.5, 1), ease;
}
/* a playing card: portrait rectangle, corner pips, the icon in the middle, the name under it */
.face {
  position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.5rem;
  width: 6.25rem; height: 8.75rem; border-radius: 0.65rem; padding: 0.5rem; text-align: center; color: var(--color-ink);
  background: var(--color-panel); border: 1px solid color-mix(in oklab, var(--color-ink) 28%, transparent); box-shadow: var(--shadow-pop);
  transition: border-color 0.15s, transform 0.15s;
}
.name { font-size: 0.75rem; font-weight: 600; line-height: 1.15; overflow-wrap: anywhere; }
.pip { position: absolute; top: 0.45rem; left: 0.45rem; color: var(--color-muted); }
.pip.flip { top: auto; left: auto; bottom: 0.45rem; right: 0.45rem; transform: rotate(180deg); }
.face:hover, .face:focus-visible { border-color: var(--color-blue); transform: translateY(-6px); }
.face[aria-current='page'], .face.on { background: color-mix(in oklab, var(--color-blue) 20%, var(--color-panel)); border-color: var(--color-blue); }
.face.group { width: 5.25rem; height: 7.25rem; }
.face.group .name { font-size: 0.6875rem; text-transform: uppercase; letter-spacing: 0.08em; }
.hub {
  position: relative; display: grid; place-items: center; width: 3.25rem; height: 3.25rem; border-radius: 9999px; color: var(--color-ink);
  background: color-mix(in oklab, var(--color-panel) 82%, transparent); border: 1px solid color-mix(in oklab, var(--color-ink) 22%, transparent);
  box-shadow: var(--shadow-pop); transform: scale(0.4) rotate(-90deg); opacity: 0; transition: transform 0.4s cubic-bezier(0.25, 1, 0.5, 1), opacity 0.2s;
}
.spread .hub { transform: none; opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .card, .card.dealt, .hub, .backdrop { transition: opacity 0.1s; }
  .card, .card.dealt { transform: translate(calc(-50% + var(--x)), calc(-50% + var(--y))); }
}
</style>
