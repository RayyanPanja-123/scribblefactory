<script setup lang="ts">
// One part on the series page (handoff): number, title, slug tag, six step bars, what waits, one button.
import { computed } from 'vue'
import type { PartSummary } from '../api/client'
import { expandFrom } from '../composables/ui'
import Card from './Card.vue'

const p = defineProps<{ slug: string; part: PartSummary; index: number }>()

// the six steps from the summary alone: done, the first not done = current (running / failed / waiting), the rest todo
const STEPS = [['Story', ['prep'], null], ['Voice', ['import_check', 'timing'], 'voice'], ['Plan', ['shots', 'validate'], null], ['Stills', [], 'stills'], ['Final', ['render', 'audio', 'finish'], 'final'], ['Post', [], null]] as const
const steps = computed(() => {
  const s = p.part.stages
  const posted = !!(p.part.posted?.youtube || p.part.posted?.instagram)
  const done = STEPS.map(([, st, ap], i) => i === 5 ? posted : ap ? !!p.part.approvals[ap] && st.every((x) => s[x] === 'done') : st.every((x) => s[x] === 'done'))
  const cur = done.findIndex((d) => !d)
  return STEPS.map(([label, st, ap], i) => {
    const state = done[i] ? 'done' : i !== cur ? 'todo'
      : st.some((x) => s[x] === 'failed') ? 'failed' : st.some((x) => s[x] === 'running') ? 'running' : ap && p.part.waiting.includes(ap) ? 'waiting' : 'current'
    return { label, state }
  })
})
const cur = computed(() => steps.value.find((x) => ['current', 'running', 'failed', 'waiting'].includes(x.state)))
const BAR: Record<string, string> = { done: 'var(--ink-2)', todo: 'var(--line)', current: 'var(--or)', running: 'var(--or)', waiting: 'var(--or)', failed: 'var(--bad)' }
const note = computed(() => !cur.value ? 'Finished' : cur.value.state === 'waiting' ? `Waiting on your ${cur.value.label.toLowerCase()} approval`
  : cur.value.state === 'running' ? `${cur.value.label} is running` : cur.value.state === 'failed' ? `${cur.value.label} failed` : `Next: ${cur.value.label.toLowerCase()}`)
const urgent = computed(() => cur.value?.state === 'waiting' || cur.value?.state === 'failed')
/** remember the clicked card's rect: the part page expands its header from it */
function expand(e: MouseEvent) {
  expandFrom.rect = (e.currentTarget as HTMLElement).closest('.raised')!.getBoundingClientRect()
  expandFrom.key = `${p.slug}/${p.part.id}`
}
</script>

<template>
  <Card :index="index" :lift="!part.missing" :class="urgent && '!border-[var(--or)]'">
    <p v-if="part.missing" class="p-5 text-sm text-muted"><code class="font-mono">{{ slug }}/{{ part.id }}</code>: part.json is missing</p>
    <div v-else class="flex flex-col gap-3.5 px-[18px] py-4">
      <div class="flex items-start gap-2.5">
        <div class="min-w-0 flex-1"><div class="text-[13px] text-muted">Part {{ part.number }}</div><h2 class="text-lg font-bold">{{ part.title }}</h2></div>
        <code class="rounded bg-well px-1.5 py-0.5 font-mono text-xs text-muted">{{ slug }}/{{ part.id }}</code>
      </div>
      <ol class="m-0 grid list-none grid-cols-6 gap-1 p-0" :aria-label="`Steps: ${steps.map((x) => `${x.label} ${x.state}`).join(', ')}`">
        <li v-for="s in steps" :key="s.label" class="grid gap-1.5">
          <span class="h-1.5 rounded-[3px]" :class="{ pulse: s.state === 'running' }" :style="{ background: BAR[s.state] }" />
          <span class="text-[11px] whitespace-nowrap" :class="s.state === 'todo' ? 'text-faint' : 'font-semibold'">{{ s.label }}</span>
        </li>
      </ol>
      <div class="flex items-center gap-2.5 border-t border-rule pt-3">
        <span class="flex-1 text-sm" :class="urgent ? 'font-semibold text-[var(--or-t)]' : 'text-muted'">{{ note }}</span>
        <RouterLink :to="`/series/${slug}/${part.id}`" class="btn !min-h-[34px] !px-3 !py-0 text-[13px]" :class="urgent ? 'btn-primary' : 'btn-secondary'" @click="expand">Open</RouterLink>
      </div>
    </div>
  </Card>
</template>
