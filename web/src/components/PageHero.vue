<script setup lang="ts">
// A page's top: a small breadcrumb trail, a large light title, a subtitle, an optional row of facts (label over value)
// and optional underlined tabs; the page's actions sit on the right. Same pattern on every detail page.
import { ChevronRight, Info } from 'lucide-vue-next'
import { computed } from 'vue'
import { hint } from '../composables/hint'
const props = defineProps<{
  title: string; label?: string; back?: { to: string; label: string }
  meta?: { label: string; value: string | number }[]
  tabs?: { id: string; label: string }[]
}>()
const tab = defineModel<string>('tab')
const trail = computed(() => [{ to: '/', label: 'Overview' }, ...(props.back && props.back.to !== '/' ? [props.back] : [])])
</script>

<template>
  <header class="mb-8">
    <nav aria-label="Breadcrumb" class="mb-5">
      <ol class="flex flex-wrap items-center gap-1.5 text-[0.6875rem] font-medium tracking-[0.1em] text-muted uppercase">
        <li v-for="c in trail" :key="c.to" class="flex items-center gap-1.5">
          <RouterLink :to="c.to" class="transition-colors hover:text-ink">{{ c.label }}</RouterLink>
          <ChevronRight :size="12" class="text-faint" aria-hidden="true" />
        </li>
        <li class="max-w-[28ch] truncate text-ink" aria-current="page">{{ title }}</li>
      </ol>
    </nav>

    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div class="min-w-0">
        <h1 class="font-display text-4xl leading-[1.1] font-normal tracking-tight text-balance sm:text-5xl">{{ title }}</h1>
        <p v-if="label || hint.count" class="mt-2 flex items-center gap-2 text-sm text-muted">{{ label }}
          <button v-if="hint.count" type="button" class="-my-1 grid size-6 place-items-center rounded-full text-muted hover:bg-well hover:text-ink" :class="hint.open && 'bg-well text-amber-ink'" :aria-expanded="hint.open" aria-label="How this page works" title="How this page works" @click="hint.open = !hint.open"><Info :size="16" aria-hidden="true" /></button>
        </p>
        <div v-if="$slots.default" class="mt-3 max-w-prose text-sm text-muted"><slot /></div>
      </div>
      <div v-if="$slots.actions" class="flex flex-wrap items-start gap-2"><slot name="actions" /></div>
    </div>

    <dl v-if="meta?.length" class="mt-6 grid gap-x-8 gap-y-4 border-t border-rule pt-5 sm:grid-cols-2 lg:grid-cols-4">
      <div v-for="m in meta" :key="m.label" class="min-w-0">
        <dt class="text-[0.6875rem] tracking-[0.1em] text-muted uppercase">{{ m.label }}</dt>
        <dd class="mt-1 truncate text-sm font-medium">{{ m.value }}</dd>
      </div>
    </dl>

    <div v-if="tabs?.length" role="tablist" aria-label="Sections" class="mt-6 flex gap-6 border-b border-rule">
      <button v-for="t in tabs" :key="t.id" type="button" role="tab" :aria-selected="tab === t.id"
        class="-mb-px border-b-2 pb-3 text-[0.6875rem] tracking-[0.1em] uppercase transition-colors"
        :class="tab === t.id ? 'border-amber font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'" @click="tab = t.id">{{ t.label }}</button>
    </div>
  </header>
</template>
