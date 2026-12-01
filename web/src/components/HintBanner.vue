<script setup lang="ts">
import { Info } from 'lucide-vue-next'
import { onBeforeUnmount } from 'vue'
import { hint } from '../composables/hint'

// The "how this works" note of a library page: hidden until the info button next to the page's label (PageHero) is clicked.
defineProps<{ title?: string }>()
hint.count++
onBeforeUnmount(() => { hint.count--; hint.open = false })
</script>

<template>
  <aside v-if="hint.open" class="mb-8 flex max-w-prose gap-3 rounded-lg border border-amber/40 bg-well p-4 text-sm text-muted" role="note">
    <Info :size="18" class="mt-0.5 shrink-0 text-amber-ink" aria-hidden="true" />
    <div>
      <p v-if="title" class="mb-1 font-semibold text-ink">{{ title }}</p>
      <div class="space-y-2 leading-relaxed [&_code]:rounded [&_code]:bg-panel [&_code]:px-1 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5"><slot /></div>
    </div>
  </aside>
</template>
