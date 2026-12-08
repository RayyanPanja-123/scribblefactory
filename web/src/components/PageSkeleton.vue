<script setup lang="ts">
// Loading placeholder shaped like the page that is coming: a title block, then the library card grid ("grid") or the
// editor's preview + form panes ("editor"), so nothing jumps when the content arrives.
defineProps<{ label: string; kind?: 'grid' | 'editor' }>()
</script>

<template>
  <div class="space-y-8" aria-busy="true" :aria-label="label">
    <div class="space-y-3"><div class="skeleton h-9 w-56" /><div class="skeleton h-4 w-80 max-w-full" /></div>
    <div v-if="kind === 'editor'" class="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div class="skeleton aspect-[3/4] max-h-[28rem]" />
      <div class="space-y-4"><div v-for="i in 4" :key="i" class="skeleton h-14" /></div>
    </div>
    <ul v-else class="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      <li v-for="i in 6" :key="i" class="skeleton aspect-[3/4]" />
    </ul>
  </div>
</template>
