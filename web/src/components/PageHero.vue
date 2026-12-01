<script setup lang="ts">
// One page opening: a large light title, the small label under it, an optional lead line, and the page's one action card on the right.
import { Info } from 'lucide-vue-next'
import { hint } from '../composables/hint'
defineProps<{ title: string; label?: string }>()
</script>

<template>
  <header class="mb-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
    <div class="min-w-0">
      <h1 class="font-display text-4xl leading-[1.1] font-normal tracking-tight text-balance sm:text-5xl">{{ title }}</h1>
      <p v-if="label || hint.count" class="colhead mt-2 flex items-center gap-2">{{ label }}
        <button v-if="hint.count" type="button" class="-my-1 grid size-6 place-items-center rounded-full text-muted hover:bg-well hover:text-ink" :class="hint.open && 'bg-well text-amber-ink'" :aria-expanded="hint.open" aria-label="How this page works" title="How this page works" @click="hint.open = !hint.open"><Info :size="16" aria-hidden="true" /></button>
      </p>
      <div v-if="$slots.default" class="mt-3 max-w-prose text-sm text-muted"><slot /></div>
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-start gap-2"><slot name="actions" /></div>
  </header>
</template>
