<script setup lang="ts" generic="T">
import { computed, ref, watch } from 'vue'
import { PAGE_SIZE } from '../composables/paged'
import { search } from '../composables/ui'
import Pager from './Pager.vue'

// One group of a library page (a wardrobe slot, a creature rig, built-in vs custom...): an open heading with its
// count and a roomy grid of LibraryCards. `empty` shows when the group has nothing yet. Pass `items` to page the
// group: the default slot then gets `{ items }`, the current page of them.
const props = defineProps<{ id: string; title: string; count: number; note?: string; empty?: string; items?: T[] }>()
const page = ref(1)
const pages = computed(() => Math.max(1, Math.ceil((props.items?.length ?? 0) / PAGE_SIZE)))
const shown = computed(() => props.items?.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE))
watch(search, () => { page.value = 1 })
watch(pages, (n) => { if (page.value > n) page.value = n })
</script>

<template>
  <section :aria-labelledby="`group-${id}`">
    <h3 :id="`group-${id}`" class="font-display text-2xl font-normal">{{ title }}
      <span class="text-sm text-muted">{{ count || 'nothing yet' }}</span></h3>
    <p v-if="note" class="mt-1 text-sm text-muted">{{ note }}</p>
    <ul v-if="count" class="mt-5 grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"><slot :items="shown as T[]" /></ul>
    <p v-else-if="empty" class="mt-3 text-sm text-muted">{{ empty }}</p>
    <Pager v-if="items" v-model="page" :pages="pages" :total="items.length" :size="PAGE_SIZE" />
    <slot name="after" />
  </section>
</template>
