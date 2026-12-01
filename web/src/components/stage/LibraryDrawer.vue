<script setup lang="ts">
// The Stage Builder's left sidebar. It opens on cards (Sets, Cast, Sounds ...); a card opens its group, showing a
// first page; the search box finds matches in the whole library (from the cards: across every group). Items drag onto
// the stage (dataTransfer DRAG_TYPE, JSON of the item) or click. Set thumbnails draw only once scrolled into view
// (they are WebGL, so slow).
import { ArrowLeft } from 'lucide-vue-next'
import { computed, reactive, ref, watch } from 'vue'
import SetPreview from '../SetPreview.vue'
import type { WorldObject } from '../../lib/objects'
import type { CustomSet } from '../../lib/sets'
import { DRAG_TYPE, GROUPS, PAGE, visible, type DragKind, type DrawerItem } from '../../lib/stageDrawer'

const p = defineProps<{ items: DrawerItem[]; custom?: CustomSet[]; objects?: WorldObject[] }>()
const emit = defineEmits<{ pick: [item: DrawerItem] }>()
const query = ref('')
const open = ref<DragKind | null>(null)
const more = reactive<Record<string, number>>({})
watch(open, () => { query.value = '' })

const cards = computed(() => GROUPS.map((g) => ({ ...g, count: p.items.filter((i) => i.kind === g.kind).length })))
// the groups on screen: the opened one, or (searching from the cards) every group with a match
const groups = computed(() => GROUPS.filter((g) => !open.value || g.kind === open.value)
  .map((g) => ({ ...g, ...visible(p.items, g.kind, query.value, PAGE + (more[g.kind] ?? 0)) }))
  .filter((g) => g.total))

const seen = reactive(new Set<string>())
const vVis = { mounted(el: HTMLElement, b: { value: string }) {
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.add(b.value); io.disconnect() } })
  io.observe(el)
} }

function drag(e: DragEvent, it: DrawerItem) {
  e.dataTransfer?.setData(DRAG_TYPE, JSON.stringify(it))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy'
}
const showing = computed(() => !!open.value || !!query.value.trim())
</script>

<template>
  <aside class="flex h-full min-h-0 flex-col gap-3" aria-label="Library">
    <div class="flex items-center gap-2">
      <button v-if="open" class="btn btn-secondary size-9 shrink-0 justify-center p-0" aria-label="Back to all groups" @click="open = null"><ArrowLeft :size="16" aria-hidden="true" /></button>
      <input v-model="query" type="search" class="input min-w-0 flex-1" :placeholder="open ? `Search ${GROUPS.find((g) => g.kind === open)?.title.toLowerCase()}…` : 'Search the library…'" aria-label="Search the library" />
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto pr-1">
      <ul v-if="!showing" class="grid grid-cols-1 gap-2">
        <li v-for="c in cards" :key="c.kind">
          <button class="raised w-full rounded-md p-4 text-left hover:bg-well" @click="open = c.kind">
            <span class="block font-semibold">{{ c.title }}</span><span class="text-xs opacity-70">{{ c.count }}</span>
          </button>
        </li>
      </ul>
      <template v-else>
        <section v-for="g in groups" :key="g.kind" class="mb-3">
          <h3 v-if="!open" class="py-1 text-xs font-semibold uppercase tracking-wide opacity-70">{{ g.title }} <span>{{ g.total }}</span></h3>
          <ul class="grid grid-cols-1 gap-2">
            <li v-for="it in g.shown" :key="g.kind + it.id" v-vis="g.kind + it.id" draggable="true" :title="it.hint"
              class="raised cursor-grab select-none overflow-hidden rounded-md text-sm hover:bg-well" @dragstart="drag($event, it)" @click="emit('pick', it)">
              <div v-if="it.kind === 'set'" class="aspect-video bg-well">
                <SetPreview v-if="seen.has(g.kind + it.id)" :id="it.id" :custom="custom ?? []" :objects="objects ?? []" :label="it.name" :w="320" :h="180" class="h-full w-full" />
              </div>
              <p class="truncate p-2">{{ it.name }}</p>
            </li>
          </ul>
          <button v-if="g.shown.length < g.total" class="btn mt-2 w-full text-xs" @click="more[g.kind] = (more[g.kind] ?? 0) + PAGE">
            Show more ({{ g.total - g.shown.length }})
          </button>
        </section>
        <p v-if="!groups.length" class="p-3 text-sm opacity-70">Nothing matches “{{ query }}”.</p>
      </template>
    </div>
  </aside>
</template>
