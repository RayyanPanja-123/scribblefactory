<script setup lang="ts">
// One group of a library page (a wardrobe slot, a creature rig, built-in vs custom...): an open heading with its
// count and a roomy grid of LibraryCards. `empty` shows when the group has nothing yet.
defineProps<{ id: string; title: string; count: number; note?: string; empty?: string }>()
</script>

<template>
  <section :aria-labelledby="`group-${id}`">
    <h3 :id="`group-${id}`" class="font-display text-2xl font-normal">{{ title }}
      <span class="text-sm text-muted">{{ count || 'nothing yet' }}</span></h3>
    <p v-if="note" class="mt-1 text-sm text-muted">{{ note }}</p>
    <ul v-if="count" class="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3"><slot /></ul>
    <p v-else-if="empty" class="mt-3 text-sm text-muted">{{ empty }}</p>
    <slot name="after" />
  </section>
</template>
