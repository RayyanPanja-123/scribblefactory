<script setup lang="ts">
// One page opening: a large light title, the small label under it, an optional lead line, and the page's one action card on the right.
import { ArrowLeft, Info } from 'lucide-vue-next'
import { computed } from 'vue'
import { hint } from '../composables/hint'
const props = defineProps<{ title: string; label?: string; back?: { to: string; label: string } }>()
const up = computed(() => props.back ?? { to: '/', label: 'Overview' }) // no parent page: back to Overview
</script>

<template>
  <header class="mb-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
    <div class="min-w-0">
      <nav aria-label="Breadcrumb" class="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <RouterLink :to="up.to" class="btn btn-secondary !rounded-full !py-1.5 pr-4 pl-3 font-semibold"><ArrowLeft :size="16" aria-hidden="true" /> {{ up.label }}</RouterLink>
        <span class="text-faint" aria-hidden="true">/</span>
        <span class="max-w-[24ch] truncate font-semibold text-ink" aria-current="page">{{ title }}</span>
      </nav>
      <h1 class="font-display text-4xl leading-[1.1] font-normal tracking-tight text-balance sm:text-5xl">{{ title }}</h1>
      <p v-if="label || hint.count" class="colhead mt-2 flex items-center gap-2">{{ label }}
        <button v-if="hint.count" type="button" class="-my-1 grid size-6 place-items-center rounded-full text-muted hover:bg-well hover:text-ink" :class="hint.open && 'bg-well text-amber-ink'" :aria-expanded="hint.open" aria-label="How this page works" title="How this page works" @click="hint.open = !hint.open"><Info :size="16" aria-hidden="true" /></button>
      </p>
      <div v-if="$slots.default" class="mt-3 max-w-prose text-sm text-muted"><slot /></div>
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-start gap-2"><slot name="actions" /></div>
  </header>
</template>
