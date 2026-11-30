<script setup lang="ts">
// A calm summary tile: small label, one big value, one quiet line. A link when `to` is set.
defineProps<{ label: string; value: string | number; note?: string; to?: string }>()
</script>

<template>
  <component :is="to ? 'RouterLink' : 'div'" :to="to" class="tile flex min-h-36 flex-col gap-1 p-5" :class="to && 'tile-link'">
    <span class="colhead">{{ label }}</span>
    <span class="num mt-1 text-4xl leading-none font-light tracking-tight">{{ value }}</span>
    <span v-if="note || $slots.default" class="mt-auto pt-3 text-sm text-muted"><slot>{{ note }}</slot></span>
  </component>
</template>
