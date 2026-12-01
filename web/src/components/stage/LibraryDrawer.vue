<script setup lang="ts">
// The Stage Builder's left drawer: every library item by group, searched here (own box, whole library), dragged
// onto the stage (dataTransfer DRAG_TYPE, JSON of the item) or clicked. Groups show a page at a time; set thumbnails
// draw only once scrolled into view (they are WebGL, so slow).
import { computed, reactive, ref } from 'vue'
import SetPreview from '../SetPreview.vue'
import type { WorldObject } from '../../lib/objects'
import type { CustomSet } from '../../lib/sets'
import { DRAG_TYPE, GROUPS, PAGE, visible, type DragKind, type DrawerItem } from '../../lib/stageDrawer'

const p = defineProps<{ items: DrawerItem[]; custom?: CustomSet[]; objects?: WorldObject[] }>()
const emit = defineEmits<{ pick: [item: DrawerItem] }>()
const query = ref('')
const open = reactive<Record<string, boolean>>({ set: true, cast: true, crowd: true })
const more = reactive<Record<string, number>>({})
const groups = computed(() => GROUPS.map((g) => {
  const v = visible(p.items, g.kind, query.value, PAGE + (more[g.kind] ?? 0))
  return { ...g, ...v }
}).filter((g) => g.total || !query.value))

const seen = reactive(new Set<string>())
const vVis = { mounted(el: HTMLElement, b: { value: string }) {
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.add(b.value); io.disconnect() } })
  io.observe(el)
} }

function drag(e: DragEvent, it: DrawerItem) {
  e.dataTransfer?.setData(DRAG_TYPE, JSON.stringify(it))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy'
}
const expanded = (k: DragKind) => !!query.value || !!open[k]
</script>

<template>
  <aside class="flex h-full min-h-0 flex-col gap-2" aria-label="Library">
    <input v-model="query" type="search" class="input w-full" placeholder="Search the library…" aria-label="Search the library" />
    <div class="min-h-0 flex-1 overflow-y-auto pr-1">
      <section v-for="g in groups" :key="g.kind" class="mb-2">
        <button class="flex w-full items-center justify-between py-1 text-left text-xs font-semibold uppercase tracking-wide opacity-70"
          :aria-expanded="expanded(g.kind)" @click="open[g.kind] = !open[g.kind]">
          {{ g.title }} <span>{{ g.total }}</span>
        </button>
        <ul v-if="expanded(g.kind)" class="grid grid-cols-2 gap-2">
          <li v-for="it in g.shown" :key="g.kind + it.id" v-vis="g.kind + it.id" draggable="true" :title="it.hint"
            class="raised cursor-grab select-none overflow-hidden rounded-md text-sm hover:bg-well" @dragstart="drag($event, it)"
            @click="emit('pick', it)">
            <div v-if="it.kind === 'set'" class="aspect-video bg-well">
              <SetPreview v-if="seen.has(g.kind + it.id)" :id="it.id" :custom="custom ?? []" :objects="objects ?? []" :label="it.name" :w="160" :h="90" class="h-full w-full" />
            </div>
            <p class="truncate p-2">{{ it.name }}</p>
          </li>
        </ul>
        <button v-if="expanded(g.kind) && g.shown.length < g.total" class="btn mt-1 w-full text-xs" @click="more[g.kind] = (more[g.kind] ?? 0) + PAGE">
          Show more ({{ g.total - g.shown.length }})
        </button>
      </section>
      <p v-if="!groups.length" class="p-3 text-sm opacity-70">Nothing matches “{{ query }}”.</p>
    </div>
  </aside>
</template>
