<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{ icon: Component; title: string; text?: string }>()
</script>

<template>
  <div class="grid place-items-center gap-3 px-6 py-16 text-center">
    <span class="round-btn text-faint"><component :is="icon" :size="20" aria-hidden="true" /></span>
    <p class="font-display text-2xl font-normal">{{ title }}</p>
    <p v-if="text" class="max-w-sm text-sm text-muted">{{ text }}</p>
  </div>
</template>
