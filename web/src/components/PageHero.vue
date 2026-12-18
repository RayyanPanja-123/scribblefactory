<script setup lang="ts">
// The same page header on every page (handoff): h1, one-line purpose, actions on the right.
// List pages (route in LIST_FILTERS) get the inline search + select under it; detail pages may add facts and tabs.
// The breadcrumb lives in the top bar, so `back` is only kept for old callers.
import { Info, X } from 'lucide-vue-next'
import { computed, inject } from 'vue'
import { useRoute } from 'vue-router'
import { hint } from '../composables/hint'
import { filterOption, LIST_FILTERS, search } from '../composables/ui'
defineProps<{
  title: string; label?: string; back?: { to: string; label: string }
  meta?: { label: string; value: string | number }[]
  tabs?: { id: string; label: string }[]
}>()
const tab = defineModel<string>('tab')
const route = useRoute()
const inPane = inject('inPane', false)
const cfg = computed(() => (inPane ? undefined : LIST_FILTERS[String(route.name)]))
const filtering = computed(() => !!search.value.trim() || filterOption.value !== 'all')
const clear = () => { search.value = ''; filterOption.value = 'all' }
</script>

<template>
  <header :class="inPane ? 'mb-4' : 'mb-6'">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div class="min-w-0">
        <component :is="inPane ? 'h2' : 'h1'" class="leading-tight font-bold tracking-tight text-balance" :class="inPane ? 'text-xl' : 'text-[28px]'">{{ title }}</component>
        <p v-if="label || hint.count" class="mt-1 flex items-center gap-2 text-[15px] text-muted">{{ label }}
          <button v-if="hint.count" type="button" class="-my-1 grid size-6 place-items-center rounded-full text-muted hover:bg-well hover:text-ink" :class="hint.open && 'bg-well text-[var(--or-t)]'" :aria-expanded="hint.open" aria-label="How this page works" title="How this page works" @click="hint.open = !hint.open"><Info :size="16" aria-hidden="true" /></button>
        </p>
        <div v-if="$slots.default" class="mt-2 max-w-prose text-sm text-muted"><slot /></div>
      </div>
      <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2"><slot name="actions" /></div>
    </div>

    <form v-if="cfg" class="mt-4 flex flex-wrap items-center gap-2" role="search" :aria-label="cfg.placeholder" @submit.prevent>
      <input v-model="search" type="search" :placeholder="cfg.placeholder" :aria-label="cfg.placeholder"
        class="h-9 w-72 max-w-full rounded-[7px] border border-rule-strong bg-[var(--raised)] px-3 text-sm text-ink placeholder:text-faint" />
      <select v-if="cfg.options" v-model="filterOption" aria-label="Status" class="h-9 rounded-[7px] border border-rule-strong bg-[var(--raised)] px-2 text-sm text-ink">
        <option v-for="o in cfg.options" :key="o[0]" :value="o[0]">{{ o[1] }}</option>
      </select>
      <button v-if="filtering" type="button" class="btn btn-secondary !min-h-9 !px-3 text-[13px]" @click="clear"><X :size="14" aria-hidden="true" /> Clear</button>
    </form>

    <dl v-if="meta?.length" class="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
      <div v-for="m in meta" :key="m.label" class="min-w-0">
        <dt class="colhead">{{ m.label }}</dt>
        <dd class="mt-1 truncate text-sm font-medium">{{ m.value }}</dd>
      </div>
    </dl>

    <div v-if="tabs?.length" role="tablist" aria-label="Sections" class="mt-5 flex gap-1 border-b border-rule-strong">
      <button v-for="t in tabs" :key="t.id" type="button" role="tab" :aria-selected="tab === t.id"
        class="relative -mb-px h-[42px] px-3.5 text-sm" :class="tab === t.id ? 'font-bold text-ink' : 'font-medium text-muted hover:text-ink'" @click="tab = t.id">
        {{ t.label }}
        <svg v-if="tab === t.id" class="absolute inset-x-0 -bottom-0.5 h-2 w-full" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><path d="M2 5.2C18 3.1 34 6.4 51 4.4S83 3 98 5" fill="none" stroke="var(--or)" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke" /></svg>
      </button>
    </div>
  </header>
</template>
