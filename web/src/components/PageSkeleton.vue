<script setup lang="ts">
// Loading placeholder shaped like the page that is coming, so nothing jumps when the content arrives:
// "grid" = page header + list rail beside an editor pane (every library page), "editor" = just the editor's form + preview
// (inside the pane it drops the header), "cards" = header + a grid of cards (Series, Review...).
import { inject } from 'vue'
withDefaults(defineProps<{ label: string; kind?: 'grid' | 'editor' | 'cards' }>(), { kind: 'grid' })
const inPane = inject('inPane', false)
</script>

<template>
  <div :class="inPane ? 'space-y-4' : 'space-y-6'" aria-busy="true" :aria-label="label">
    <div v-if="!inPane" class="flex flex-wrap items-end justify-between gap-4">
      <div class="space-y-2"><div class="skeleton h-8 w-48" /><div class="skeleton h-4 w-80 max-w-full" /></div>
      <div class="flex gap-2"><div class="skeleton h-10 w-36" /><div class="skeleton h-10 w-28" /></div>
    </div>
    <div v-if="kind === 'grid'" class="card flex flex-wrap overflow-hidden">
      <div class="min-w-60 flex-[0_1_300px] space-y-1.5 border-r border-rule bg-well p-1.5">
        <div v-for="i in 8" :key="i" class="flex items-center gap-2.5 p-2"><div class="skeleton size-9 shrink-0 !rounded-[7px]" /><div class="flex-1 space-y-1.5"><div class="skeleton h-3.5 w-3/4 !rounded" /><div class="skeleton h-3 w-1/2 !rounded" /></div></div>
      </div>
      <div class="min-w-0 flex-[1_1_420px] space-y-4 p-5"><div class="skeleton h-7 w-1/3" /><div class="skeleton h-10" /><div class="skeleton h-10" /><div class="skeleton h-40" /></div>
    </div>
    <div v-else-if="kind === 'editor'" class="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div class="space-y-4"><div class="skeleton h-7 w-1/3" /><div v-for="i in 4" :key="i" class="skeleton h-12" /></div>
      <div class="skeleton aspect-[3/4] max-h-[28rem]" />
    </div>
    <ul v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><li v-for="i in 6" :key="i" class="skeleton h-44" /></ul>
  </div>
</template>
