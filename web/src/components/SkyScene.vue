<script setup lang="ts">
// Overview backdrop: a geometric sun and drifting clouds by day, a crescent moon and twinkling stars in dark mode.
// Teleported to <body> (the page fades in under a transform, which would trap a fixed child) and sits behind everything.
const stars = Array.from({ length: 36 }, (_, i) => ({ x: (i * 37 + 11) % 100, y: (i * 53 + 7) % 70, s: 2 + (i % 3), d: (i % 7) * 0.6 }))
const rays = Array.from({ length: 12 }, (_, i) => i * 30)
</script>

<template>
  <Teleport to="body">
    <div class="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <!-- day -->
      <div class="dark:hidden">
        <svg class="sky-spin absolute top-[8%] right-[10%] w-[clamp(7rem,16vw,14rem)]" viewBox="-100 -100 200 200">
          <circle r="42" fill="#f2c94c" />
          <rect v-for="a in rays" :key="a" x="-5" y="-86" width="10" height="26" rx="5" fill="#f2c94c" opacity="0.85" :transform="`rotate(${a})`" />
        </svg>
        <svg class="sky-drift absolute top-[22%] left-[6%] w-[clamp(8rem,20vw,18rem)]" style="--t: 60s" viewBox="0 0 200 80"><path d="M30 80a30 30 0 0 1 4-60 40 40 0 0 1 74-8 34 34 0 0 1 58 20 30 30 0 0 1 4 48z" fill="#fff" opacity="0.22" /></svg>
        <svg class="sky-drift absolute top-[55%] right-[4%] w-[clamp(7rem,16vw,14rem)]" style="--t: 80s" viewBox="0 0 200 80"><path d="M30 80a30 30 0 0 1 4-60 40 40 0 0 1 74-8 34 34 0 0 1 58 20 30 30 0 0 1 4 48z" fill="#fff" opacity="0.16" /></svg>
        <svg class="sky-drift absolute top-[68%] left-[12%] w-[clamp(6rem,13vw,11rem)]" style="--t: 95s" viewBox="0 0 200 80"><path d="M30 80a30 30 0 0 1 4-60 40 40 0 0 1 74-8 34 34 0 0 1 58 20 30 30 0 0 1 4 48z" fill="#fff" opacity="0.14" /></svg>
      </div>
      <!-- night -->
      <div class="hidden dark:block">
        <svg class="sky-glow absolute top-[8%] right-[10%] w-[clamp(6rem,13vw,11rem)]" viewBox="-60 -60 120 120">
          <defs><mask id="crescent"><rect x="-60" y="-60" width="120" height="120" fill="#fff" /><circle cx="22" cy="-10" r="42" fill="#000" /></mask></defs>
          <circle r="46" fill="#eef3fb" mask="url(#crescent)" />
        </svg>
        <span v-for="(s, i) in stars" :key="i" class="sky-star absolute rounded-full bg-[#eef3fb]"
          :style="{ left: s.x + '%', top: s.y + '%', width: s.s + 'px', height: s.s + 'px', animationDelay: s.d + 's' }" />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.sky-spin { animation: sky-spin 240s linear infinite; }
.sky-drift { animation: sky-drift var(--t) ease-in-out infinite alternate; }
.sky-glow { overflow: visible; filter: drop-shadow(0 0 10px rgb(238 243 251 / 0.7)) drop-shadow(0 0 32px rgb(150 190 255 / 0.5)); animation: sky-pulse 6s ease-in-out infinite; }
.sky-star { animation: sky-twinkle 4s ease-in-out infinite; }
@keyframes sky-spin { to { transform: rotate(360deg); } }
@keyframes sky-drift { to { transform: translateX(5vw); } }
@keyframes sky-pulse { 50% { filter: drop-shadow(0 0 14px rgb(238 243 251 / 0.9)) drop-shadow(0 0 48px rgb(150 190 255 / 0.65)); } }
@keyframes sky-twinkle { 50% { opacity: 0.25; } }
@media (prefers-reduced-motion: reduce) { .sky-spin, .sky-drift, .sky-star, .sky-glow { animation: none; } }
</style>
