<script setup lang="ts">
// Ctrl K: type to jump to any page or series. Arrow keys move, Enter opens, Esc closes and focus returns.
import { Layers } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../api/client'
import { jumpOpen } from '../composables/ui'
import { NAV } from '../lib/nav'

const router = useRouter()
const q = ref('')
const at = ref(0)
const input = ref<HTMLInputElement>()
const series = ref<{ slug: string; title: string }[]>([])
let opener: HTMLElement | null = null
watch(jumpOpen, async (o) => {
  if (o) {
    opener = document.activeElement as HTMLElement | null
    q.value = ''; at.value = 0
    api.series().then((s) => { series.value = s }).catch(() => {})
    await nextTick(); input.value?.focus()
  } else opener?.focus()
})
const all = computed(() => [
  ...NAV.flatMap((g) => g.links.map((l) => ({ to: l.to, name: l.name, hint: g.title, icon: l.icon }))),
  ...series.value.map((s) => ({ to: `/series/${s.slug}`, name: s.title, hint: s.slug, icon: Layers })),
])
const shown = computed(() => {
  const t = q.value.trim().toLowerCase()
  return (t ? all.value.filter((i) => i.name.toLowerCase().includes(t) || i.hint.toLowerCase().includes(t)) : all.value).slice(0, 12)
})
watch(q, () => { at.value = 0 })
const go = (i?: { to: string }) => { if (!i) return; jumpOpen.value = false; router.push(i.to) }
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') { e.preventDefault(); at.value = Math.min(at.value + 1, shown.value.length - 1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); at.value = Math.max(at.value - 1, 0) }
  else if (e.key === 'Enter') { e.preventDefault(); go(shown.value[at.value]) }
  else if (e.key === 'Escape') jumpOpen.value = false
}
</script>

<template>
  <Teleport to="body">
    <div v-if="jumpOpen" class="fixed inset-0 z-50 grid place-items-start justify-items-center bg-[var(--scrim)] p-4 pt-[14vh]" @click.self="jumpOpen = false" @keydown="onKey">
      <section class="raised w-full max-w-lg overflow-hidden" role="dialog" aria-modal="true" aria-label="Jump to">
        <input ref="input" v-model="q" type="search" placeholder="Jump to a page or series…" aria-label="Jump to a page or series" role="combobox" aria-expanded="true" aria-controls="jump-list"
          :aria-activedescendant="shown[at] ? `jump-${at}` : undefined" class="h-12 w-full border-b border-rule bg-transparent px-4 text-[15px] text-ink outline-none" />
        <ul id="jump-list" role="listbox" class="m-0 max-h-80 list-none overflow-y-auto p-1.5">
          <li v-if="!shown.length" class="p-3 text-sm text-muted">Nothing matches “{{ q }}”.</li>
          <li v-for="(i, n) in shown" :id="`jump-${n}`" :key="i.to" role="option" :aria-selected="n === at"
            class="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm" :class="n === at ? 'bg-well font-semibold' : ''" @mousemove="at = n" @click="go(i)">
            <component :is="i.icon" :size="16" class="text-faint" aria-hidden="true" /><span class="flex-1">{{ i.name }}</span><code class="font-mono text-[11px] text-muted">{{ i.hint }}</code>
          </li>
        </ul>
      </section>
    </div>
  </Teleport>
</template>
