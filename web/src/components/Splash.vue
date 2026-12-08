<!-- Opening splash: doodles scribble themselves in, the stickman mark drops and squashes, the name types in letter by letter,
     a scribble underline draws, a film-strip bar fills, then an iris wipe opens onto the app. Once per browser session;
     skipped under reduced motion. Click or any key skips it. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { ref } from 'vue'
import { TIPS } from '../lib/storyTips'
import { splashOpen as show } from '../composables/splash'
import BrandMark from './BrandMark.vue'

const KEY = 'sf-splash-seen'
const seen = (() => { try { return !!sessionStorage.getItem(KEY) } catch { return false } })()
const skip = seen || matchMedia('(prefers-reduced-motion: reduce)').matches
let timer: number | undefined
const done = () => { show.value = false; try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ } }
// every time it opens (first load, or a click on the brand mark): run for 5 s with a random tip, any key or click skips
const tip = ref(TIPS[0])
watch(show, (on) => {
  clearTimeout(timer)
  if (on) tip.value = TIPS[Math.floor(Math.random() * TIPS.length)]
  window.removeEventListener('keydown', done)
  if (on) { timer = window.setTimeout(done, 5000); window.addEventListener('keydown', done, { once: true }) }
})
onMounted(() => { show.value = !skip })
onBeforeUnmount(() => { clearTimeout(timer); window.removeEventListener('keydown', done) })

const letters = [...'Scribble Factory']
// hand-drawn doodles in the corners, each draws itself at its own moment
const doodles = [
  { d: 'M10 40 C 10 10, 60 10, 60 40 S 10 70, 10 40', x: '8%', y: '16%', w: 90, delay: 0.2 }, // loop
  { d: 'M5 5 L 45 45 M45 5 L5 45', x: '84%', y: '14%', w: 56, delay: 0.5 }, // cross
  { d: 'M5 30 Q 20 0, 35 30 T 65 30 T 95 30', x: '10%', y: '72%', w: 110, delay: 0.8 }, // wave
  { d: 'M25 3 L31 19 L48 19 L34 29 L40 46 L25 36 L10 46 L16 29 L2 19 L19 19 Z', x: '82%', y: '70%', w: 64, delay: 1.1 }, // star
]
</script>

<template>
  <Transition name="splash">
    <div v-if="show" class="splash fixed inset-0 z-[100] grid cursor-pointer place-items-center overflow-hidden" role="presentation" @click="done">
      <svg v-for="(o, i) in doodles" :key="i" class="doodle absolute" :style="{ left: o.x, top: o.y, width: o.w + 'px', '--delay': o.delay + 's' }" viewBox="0 0 100 80" fill="none" aria-hidden="true">
        <path pathLength="1" :d="o.d" />
      </svg>
      <span class="ring absolute" aria-hidden="true" />
      <div class="relative flex flex-col items-center gap-5">
        <div class="drop"><BrandMark class="mark !size-28 !rounded-3xl" /><span class="shadow" aria-hidden="true" /></div>
        <p class="word font-display text-4xl font-semibold tracking-tight text-[#f7faff] sm:text-6xl" aria-label="Scribble Factory">
          <span v-for="(c, i) in letters" :key="i" class="ch" :style="{ '--i': i }" aria-hidden="true">{{ c === ' ' ? ' ' : c }}</span>
        </p>
        <svg class="scrib" viewBox="0 0 300 20" width="300" height="20" fill="none" aria-hidden="true">
          <path pathLength="1" d="M4 12 C 30 2, 44 20, 70 10 S 112 4, 138 12 S 182 20, 208 9 S 258 3, 296 11" />
        </svg>
        <p class="sub text-xs tracking-[0.35em] text-[#bcd7ff] uppercase sm:text-sm">Stickman shorts studio</p>
        <div class="strip" aria-hidden="true"><i /></div>
      </div>
      <p class="tip absolute inset-x-6 bottom-10 mx-auto max-w-xl text-center text-sm text-[#e6efff] sm:text-base">
        <span class="mb-1 block text-xs tracking-[0.3em] text-[#f2c94c] uppercase">Tip · {{ tip[0] }}</span>{{ tip[1] }}
      </p>
    </div>
  </Transition>
</template>

<style scoped>
.splash { background: radial-gradient(60rem 26rem at 50% 108%, rgb(242 201 76 / 0.5), transparent 70%), radial-gradient(40rem 30rem at 15% 20%, rgb(60 130 255 / 0.4), transparent 70%), linear-gradient(180deg, #081a45 0%, #0f3a8a 55%, #2f6fc9 100%); }

.doodle path { stroke: rgb(242 201 76 / 0.55); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 0.9s var(--delay) ease-out forwards; }
.doodle { animation: float 4s ease-in-out infinite alternate; }

/* the mark drops in, squashes on landing, then breathes */
.drop { position: relative; animation: fall 0.9s cubic-bezier(0.5, 0, 0.75, 0) both, squash 0.5s 0.9s ease-out both; transform-origin: 50% 100%; }
.mark { box-shadow: 0 10px 40px rgb(0 0 0 / 0.4); }
.shadow { position: absolute; left: 50%; bottom: -14px; width: 70%; height: 10px; border-radius: 50%; background: rgb(0 0 0 / 0.35); transform: translateX(-50%); filter: blur(4px); animation: land 0.9s both; }
.ring { width: 7rem; height: 7rem; border-radius: 9999px; border: 3px solid #f2c94c; opacity: 0; animation: ring 1.1s 0.9s ease-out forwards; }

.ch { display: inline-block; opacity: 0; animation: letter 0.5s calc(1.1s + var(--i) * 0.045s) cubic-bezier(0.22, 1, 0.36, 1) both; }
.sub { animation: rise 0.6s 1.9s ease-out both; }
.scrib path { stroke: #f2c94c; stroke-width: 4; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 0.8s 1.7s ease-out forwards; }

/* a film-strip progress bar: perforations on a rail, filling over the splash */
.strip { width: 220px; height: 12px; border-radius: 3px; background: repeating-linear-gradient(90deg, rgb(255 255 255 / 0.18) 0 8px, transparent 8px 14px); overflow: hidden; opacity: 0; animation: rise 0.4s 1.9s ease-out forwards; }
.strip i { display: block; height: 100%; width: 100%; background: repeating-linear-gradient(90deg, #f2c94c 0 8px, transparent 8px 14px); transform-origin: left; transform: scaleX(0); animation: fill 2.6s 2s linear forwards; }

/* the loading-screen tip fades in under the title */
.tip { animation: rise 0.6s 1.5s ease-out both; }

@keyframes fall { 0% { transform: translateY(-60vh) rotate(-18deg); opacity: 0; } 20% { opacity: 1; } 100% { transform: none; opacity: 1; } }
@keyframes squash { 0% { transform: scale(1.18, 0.78); } 55% { transform: scale(0.94, 1.1); } 100% { transform: none; } }
@keyframes land { 0% { opacity: 0; transform: translateX(-50%) scale(0.2); } 100% { opacity: 1; transform: translateX(-50%) scale(1); } }
@keyframes ring { 0% { opacity: 0.9; transform: scale(1); } 100% { opacity: 0; transform: scale(5); } }
@keyframes letter { from { opacity: 0; transform: translateY(0.6em) rotate(8deg) scale(0.6); } to { opacity: 1; transform: none; } }
@keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes draw { to { stroke-dashoffset: 0; } }
@keyframes fill { to { transform: scaleX(1); } }
@keyframes float { from { transform: translateY(0) rotate(-3deg); } to { transform: translateY(-8px) rotate(3deg); } }

/* exit: an iris wipe that opens onto the app */
.splash-leave-active { transition: clip-path 0.7s cubic-bezier(0.65, 0, 0.35, 1), opacity 0.7s ease; }
.splash-leave-from { clip-path: circle(150% at 50% 50%); }
.splash-leave-to { clip-path: circle(0% at 50% 50%); opacity: 0.6; }
</style>
