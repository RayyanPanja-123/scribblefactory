<script setup lang="ts">
// A card World Item drawn by the render engine's own drawers (engine/page/items.js previewItem), playing its
// animations in the chosen state. A bad item (unknown drawing) shows its error under the picture.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
// @ts-expect-error plain JS module from the engine, no types
import { previewFrame, previewItem } from '../../../engine/page/items.js'
// @ts-expect-error plain JS module from the engine, no types
import { loadItemImages, setImageUrl } from '../../../engine/page/library.js'
import type { WorldObject } from '../lib/objects'

// pic: the corners of one picture (card px from the base point) to move and resize by dragging it or its corner handle
const p = withDefaults(defineProps<{ item: WorldObject; state?: string | null; label: string; w?: number; h?: number; pic?: number[][] | null; local?: Record<string, string> }>(), { state: null, w: 380, h: 240, pic: null, local: () => ({}) })
const emit = defineEmits<{ 'update:pic': [pts: number[][]] }>()
const svg = ref<SVGSVGElement>()
const box = computed(() => {
  if (!p.pic || !cv.value) return null
  try {
    const f = previewFrame(cv.value, p.item), [[x0, y0], [x1, y1]] = p.pic
    return { k: f.k, x: f.ax + x0 * f.k, y: f.ay + y0 * f.k, w: (x1 - x0) * f.k, h: (y1 - y0) * f.k }
  } catch { return null }
})
let drag: { mode: 'move' | 'size'; x: number; y: number; pts: number[][] } | null = null
const at = (e: PointerEvent) => { const r = svg.value!.getBoundingClientRect(); return [(e.clientX - r.left) * p.w / r.width, (e.clientY - r.top) * p.h / r.height] }
function down(mode: 'move' | 'size', e: PointerEvent) {
  (e.target as Element).setPointerCapture(e.pointerId)
  const [x, y] = at(e); drag = { mode, x, y, pts: JSON.parse(JSON.stringify(p.pic)) }
}
function move(e: PointerEvent) {
  if (!drag || !box.value) return
  const [x, y] = at(e), dx = (x - drag.x) / box.value.k, dy = (y - drag.y) / box.value.k, [[x0, y0], [x1, y1]] = drag.pts
  const s = Math.max(20, (x1 - x0) + dx) / (x1 - x0)
  emit('update:pic', (drag.mode === 'move' ? [[x0 + dx, y0 + dy], [x1 + dx, y1 + dy]] : [[x0, y0], [x0 + (x1 - x0) * s, y0 + (y1 - y0) * s]]).map((q) => q.map(Math.round)))
}
const cv = ref<HTMLCanvasElement>()
const error = ref('')
let raf = 0, t0 = 0
setImageUrl((id: string, src: string) => `/api/objects/${encodeURIComponent(id)}/images/${src}`) // pictures of image shapes come from the API here
const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function frame(now: number) {
  if (!cv.value) return
  try {
    previewItem(cv.value, p.item, { t: still ? 0 : (now - t0) / 1000, state: p.state })
    error.value = ''
  } catch (e) {
    error.value = (e as Error).message
    return
  }
  if (!still) raf = requestAnimationFrame(frame)
}
async function start() {
  cancelAnimationFrame(raf)
  try { await loadItemImages(p.item, { urls: p.local, lenient: true }); error.value = '' } catch (e) { error.value = (e as Error).message; return }
  t0 = performance.now(); raf = requestAnimationFrame(frame)
}
onMounted(start)
onBeforeUnmount(() => cancelAnimationFrame(raf))
watch(() => [p.item, p.state, p.local], start, { deep: true })
</script>

<template>
  <div class="relative overflow-hidden rounded-md bg-well">
    <canvas ref="cv" :width="w" :height="h" role="img" :aria-label="label" class="block h-full w-full object-contain" />
    <svg v-if="box" ref="svg" :viewBox="`0 0 ${w} ${h}`" class="absolute inset-0 h-full w-full touch-none" @pointermove="move" @pointerup="drag = null" @pointercancel="drag = null">
      <rect :x="box.x" :y="box.y" :width="box.w" :height="box.h" fill="transparent" stroke="#2f6db3" stroke-width="1.5" stroke-dasharray="4 3" class="cursor-move" @pointerdown="down('move', $event)" />
      <circle :cx="box.x + box.w" :cy="box.y + box.h" r="6" fill="#2f6db3" stroke="#fff" stroke-width="1.5" class="cursor-nwse-resize" @pointerdown.stop="down('size', $event)" />
    </svg>
    <p v-if="error" class="absolute inset-x-0 bottom-0 bg-panel/95 p-2 text-xs text-red-ink" role="alert">{{ error }}</p>
  </div>
</template>
