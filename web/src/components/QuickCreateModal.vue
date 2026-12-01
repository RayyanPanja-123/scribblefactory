<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { api } from '../api/client'
import { act } from '../composables/feedback'
import type { CustomProp, PropCatalog, PropShape } from '../lib/props'
import { slugify } from '../lib/slug'
import { SLOT_LABEL, SLOTS, type Slot, type WardrobeCatalog, type WardrobeLayer } from '../lib/wardrobe'

// Quick-create a prop or a wardrobe item from inside the character editor. Both land in the shared library (the same
// catalogs the Props and Wardrobe pages edit), so every series sees them; refine the shapes there. One starter shape
// per preset, in the chosen colour.
const props = defineProps<{ open: boolean; kind: 'prop' | 'wardrobe'; slot?: Slot; takenIds: string[] }>()
const emit = defineEmits<{ close: []; created: [kind: 'prop' | 'wardrobe', id: string, catalog: PropCatalog | WardrobeCatalog] }>()

const PROPS: Record<string, { label: string; shapes: (c: string) => PropShape[] }> = {
  stick: { label: 'Stick', shapes: (c) => [{ shape: 'line', pts: [[0, 30], [0, -90]], r: null, fill: null, width: 7 }, { shape: 'circle', pts: [[0, -100]], r: 14, fill: c, width: 8 }] },
  ball: { label: 'Ball', shapes: (c) => [{ shape: 'circle', pts: [[0, -25]], r: 26, fill: c, width: 8 }] },
  box: { label: 'Box', shapes: (c) => [{ shape: 'rect', pts: [[-30, -60], [30, 0]], r: null, fill: c, width: 8 }] },
}
type Layer = Pick<WardrobeLayer, 'shape' | 'anchor' | 'pts' | 'fill'> & Partial<WardrobeLayer>
const ITEMS: Partial<Record<Slot, Layer>> = {
  hair: { shape: 'ellipse', anchor: 'head_top', pts: [[0, 20]], r: 130, ry: 50, fill: '$color' },
  facial_hair: { shape: 'poly', anchor: 'mouth', pts: [[-50, 10], [50, 10], [0, 120]], fill: '$color' },
  headwear: { shape: 'poly', anchor: 'head', pts: [[-150, -40], [-120, -120], [0, -165], [120, -120], [150, -40], [90, -95], [-90, -95]], fill: '$color' },
  legwear: { shape: 'poly', anchor: 'legs', pts: [[-24, 0], [24, 0], [20, 130], [-20, 130]], fill: '$color' },
  footwear: { shape: 'ellipse', anchor: 'feet', pts: [[0, 10]], r: 35, ry: 18, fill: '$color' },
  back: { shape: 'poly', anchor: 'back', pts: [[-80, 0], [80, 0], [110, 250], [-110, 250]], fill: '$color', behind: true },
  accessory: { shape: 'circle', anchor: 'chest', pts: [[0, 0]], r: 25, fill: '$color' },
  face: { shape: 'rect', anchor: 'eyes', pts: [[-85, -30], [85, 30]], fill: null },
}
const SLOT_CHOICES = SLOTS.filter((s) => ITEMS[s])

const name = ref('')
const preset = ref('stick')
const slot = ref<Slot>('headwear')
const color = ref('#8a5a2b')
const saving = ref(false)
watch(() => props.open, (o) => {
  if (!o) return
  name.value = ''
  preset.value = 'stick'
  slot.value = props.slot && ITEMS[props.slot] ? props.slot : 'headwear'
}, { immediate: true })

const id = computed(() => {
  const base = slugify(name.value).replace(/-/g, props.kind === 'prop' ? '-' : '_') || 'item'
  let out = base, n = 2
  while (props.takenIds.includes(out)) out = `${base}${props.kind === 'prop' ? '-' : '_'}${n++}`
  return out
})

async function save() {
  const nm = name.value.trim()
  if (!nm) return
  saving.value = true
  let catalog: PropCatalog | WardrobeCatalog | undefined
  if (props.kind === 'prop') {
    const body: CustomProp = { id: id.value, name: nm, shapes: PROPS[preset.value].shapes(color.value), angle: 0, grip: null }
    catalog = await act(() => api.saveProp(body), `Prop “${nm}” created`)
  } else {
    const L: WardrobeLayer = { r: null, ry: null, rot: 0, width: 8, behind: false, when: null, ...ITEMS[slot.value]! }
    catalog = await act(() => api.saveWardrobeItem({ id: id.value, name: nm, slot: slot.value, colorable: true, default_color: color.value, default_accent: '#3a2a1e', layers: [L] }),
      `“${nm}” created`)
  }
  saving.value = false
  if (catalog) { emit('created', props.kind, id.value, catalog); emit('close') }
}
const field = 'inset mt-1 block h-10 w-full rounded-md px-3 text-sm text-ink outline-none focus:border-blue'
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 grid place-items-center bg-[var(--scrim)] p-4" role="presentation" @keydown.esc="emit('close')">
      <form class="raised w-full max-w-md p-6 shadow-[var(--shadow-pop)]" role="dialog" aria-modal="true" aria-labelledby="qc-title" @submit.prevent="save">
        <div class="flex items-start gap-3">
          <div>
            <h2 id="qc-title" class="font-display text-2xl font-semibold">{{ kind === 'prop' ? 'New prop' : 'New wardrobe item' }}</h2>
            <p class="mt-1 text-sm text-muted">Added to the shared library for every series. Refine its shapes on the {{ kind === 'prop' ? 'Props' : 'Wardrobe' }} page.</p>
          </div>
          <button type="button" class="round-btn ml-auto" aria-label="Close" @click="emit('close')"><X :size="18" /></button>
        </div>
        <div class="mt-5 space-y-4">
          <label class="block text-xs font-semibold text-muted">Name
            <input v-model="name" required maxlength="40" autofocus :placeholder="kind === 'prop' ? 'Walking cane' : 'Feathered helmet'" :class="field" />
          </label>
          <label v-if="kind === 'prop'" class="block text-xs font-semibold text-muted">Shape
            <select v-model="preset" :class="field"><option v-for="(p, k) in PROPS" :key="k" :value="k">{{ p.label }}</option></select>
          </label>
          <label v-else class="block text-xs font-semibold text-muted">Slot
            <select v-model="slot" :class="field"><option v-for="s in SLOT_CHOICES" :key="s" :value="s">{{ SLOT_LABEL[s] }}</option></select>
          </label>
          <label class="block text-xs font-semibold text-muted">Colour
            <input v-model="color" type="color" class="mt-1 block h-10 w-14 cursor-pointer rounded-md" />
          </label>
        </div>
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="btn btn-secondary" @click="emit('close')">Cancel</button>
          <button class="btn btn-primary" :disabled="saving || !name.trim()">{{ saving ? 'Creating…' : 'Create' }}</button>
        </div>
      </form>
    </div>
  </Teleport>
</template>
