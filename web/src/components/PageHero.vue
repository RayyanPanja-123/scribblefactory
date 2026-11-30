<script setup lang="ts">
// One page opening: a large light title, the small label under it, an optional lead line, and the page's one action card on the right.
defineProps<{ title: string; label?: string }>()
</script>

<template>
  <header class="mb-8 grid items-end gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
    <div class="min-w-0">
      <h1 class="font-display text-4xl leading-[1.1] font-normal tracking-tight text-balance sm:text-5xl">{{ title }}</h1>
      <p v-if="label" class="colhead mt-2">{{ label }}</p>
      <div v-if="$slots.default" class="mt-3 max-w-prose text-sm text-muted"><slot /></div>
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2"><slot name="actions" /></div>
  </header>
</template>
