<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { computed } from 'vue'

// Previous / next under a paged list, with the range shown. Renders nothing when everything fits on one page.
const props = defineProps<{ pages: number; total: number; size: number }>()
const page = defineModel<number>({ required: true })
const range = computed(() => `${(page.value - 1) * props.size + 1}–${Math.min(page.value * props.size, props.total)} of ${props.total}`)
</script>

<template>
  <nav v-if="pages > 1" class="mt-6 flex items-center justify-center gap-3 text-sm" aria-label="Pages">
    <button type="button" class="btn btn-secondary" :disabled="page <= 1" aria-label="Previous page" @click="page--"><ChevronLeft :size="16" aria-hidden="true" /> Previous</button>
    <span class="num text-muted" aria-live="polite">{{ range }} · page {{ page }} of {{ pages }}</span>
    <button type="button" class="btn btn-secondary" :disabled="page >= pages" aria-label="Next page" @click="page++">Next <ChevronRight :size="16" aria-hidden="true" /></button>
  </nav>
</template>
