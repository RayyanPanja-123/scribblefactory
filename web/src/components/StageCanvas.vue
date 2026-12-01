<script setup lang="ts">
// The live stage: a set built by the render engine's own code (engine/page/stage.js) with stand-ins on its floor,
// seen through `view` (the shot camera), or in scout mode through a free orbit camera you drag (left drag turns,
// wheel zooms). Emits the floor point under the pointer for the builder's drag, drop and placement tools.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
// @ts-expect-error plain JS module from the engine, no types
import { createStage } from '../../../engine/page/stage.js'
import type { WorldObject } from '../lib/objects'
import type { CustomSet } from '../lib/sets'
import { orbit, orbitOf, type StageActor, type View } from '../lib/stage3d'

const p = withDefaults(defineProps<{
  setId: string | null; custom?: CustomSet[]; objects?: WorldObject[]; actors?: StageActor[]
  view: View; scout?: boolean; landscape?: boolean
  play?: { t: number; T: number; moves: { id: string; from: { x: number; z: number }; to: { x: number; z: number } }[]; acts?: { id: string; action: string; facing: string; props?: object[] }[]; cam: { move: string; fast: boolean } } | null
  cast?: object[]; slug?: string; library?: { props?: object[]; creatures?: object[]; wardrobe?: object[]; actions?: object[] } // real figures: the series cast and the custom items they wear / hold
}>(), { custom: () => [], objects: () => [], actors: () => [], scout: false, landscape: false, cast: () => [], slug: 'series', library: () => ({}), play: null })
const emit = defineEmits<{ floor: [kind: 'down' | 'move' | 'up' | 'drop' | 'menu', pt: { x: number; z: number } | null, ev: PointerEvent | DragEvent | MouseEvent] }>()

const cv = ref<HTMLCanvasElement>()
const error = ref('')
const w = computed(() => (p.landscape ? 640 : 360)), h = computed(() => (p.landscape ? 360 : 640))
let stage: ReturnType<typeof createStage> | null = null
const o = ref(orbitOf(p.view)) // scout camera, as orbit angles around the view's look-at
const shown = computed<View>(() => (p.scout ? orbit(p.view.target, o.value.yaw, o.value.pitch, o.value.dist, p.view.fov) : p.view))

function sets() {
  if (!stage) return
  try { stage.setSet(p.setId, p.custom, p.objects); error.value = '' } catch (e) { error.value = (e as Error).message }
  draw()
}
function draw() {
  if (!stage) return
  try { stage.draw(shown.value, p.play) } catch (e) { error.value = (e as Error).message }
}

function figures() {
  stage?.setLibrary(p.library)
  stage?.setCast(p.cast, p.slug)
  draw()
}
onMounted(() => { stage = createStage(cv.value!); stage.setLibrary(p.library); stage.setCast(p.cast, p.slug); stage.setActors(p.actors); sets() })
onBeforeUnmount(() => stage?.dispose())
watch(() => [p.setId, p.custom, p.objects], sets, { deep: true })
watch(() => [p.cast, p.library, p.slug], figures, { deep: true })
watch(() => p.play, (v) => { if (!v) stage?.setActors(p.actors); draw() }, { deep: true }) // playing stopped: everyone back where they stand
watch(() => p.actors, () => { stage?.setActors(p.actors); draw() }, { deep: true })
watch(() => [p.view, p.scout, o.value, p.landscape], draw, { deep: true })
watch(() => p.scout, (on) => { if (on) o.value = orbitOf(p.view) })

function pt(e: PointerEvent | DragEvent | MouseEvent) {
  const r = cv.value!.getBoundingClientRect()
  return stage?.floor(((e.clientX - r.left) / r.width) * w.value, ((e.clientY - r.top) / r.height) * h.value) ?? null
}
let drag: { x: number; y: number } | null = null
function down(e: PointerEvent) {
  cv.value?.setPointerCapture(e.pointerId)
  drag = { x: e.clientX, y: e.clientY }
  emit('floor', 'down', pt(e), e)
}
function move(e: PointerEvent) {
  if (p.scout && drag && e.buttons) {
    o.value = { ...o.value, yaw: o.value.yaw - (e.clientX - drag.x) * 0.4, pitch: o.value.pitch + (e.clientY - drag.y) * 0.3 }
    drag = { x: e.clientX, y: e.clientY }
  }
  emit('floor', 'move', pt(e), e)
}
const up = (e: PointerEvent) => { drag = null; emit('floor', 'up', pt(e), e) }
const px = (e: PointerEvent | DragEvent | MouseEvent) => { const r = cv.value!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * w.value, ((e.clientY - r.top) / r.height) * h.value] as const }
defineExpose({
  current: () => shown.value,
  /** the person / item / goal under the pointer: { id, y }, or null */
  hitAt: (e: PointerEvent): { id: string; y: number } | null => stage?.hit(...px(e)) ?? null,
  /** the point at height y under the pointer (a drag along a plane through the grabbed body) */
  planeAt: (e: PointerEvent, y: number): { x: number; z: number } | null => stage?.plane(...px(e), y) ?? null,
})
const wheel = (e: WheelEvent) => { if (p.scout) o.value = { ...o.value, dist: Math.min(30, Math.max(1.5, o.value.dist * (1 + Math.sign(e.deltaY) * 0.1))) } }
</script>

<template>
  <div class="relative overflow-hidden rounded-md bg-well" :class="landscape ? 'aspect-video' : 'aspect-[9/16]'">
    <canvas ref="cv" :width="w" :height="h" class="block h-full w-full touch-none" :class="scout ? 'cursor-grab' : ''"
      role="img" aria-label="Stage" @pointerdown="down" @pointermove="move" @pointerup="up" @wheel.prevent="wheel"
      @contextmenu.prevent="emit('floor', 'menu', pt($event), $event)" @dragover.prevent @drop.prevent="emit('floor', 'drop', pt($event), $event)" />
    <p v-if="error" class="absolute inset-x-0 bottom-0 bg-panel/95 p-2 text-xs text-red-ink" role="alert">{{ error }}</p>
  </div>
</template>
