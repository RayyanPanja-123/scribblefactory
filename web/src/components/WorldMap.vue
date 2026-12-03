<script setup lang="ts">
import { computed, ref } from 'vue'
import { SURFACES, landmarkRadius, mapView, routePoints, setLabel, type World } from '../lib/worlds'

// The map of a world seen from above (map x to the right, z down the page): routes as strokes, landmarks as discs, every
// place as a stage-sized square labelled with its set's name. Drawn from the data, so it follows the form live. With
// `editable`, a place or a landmark can be dragged (whole units); the view holds still while one is held so the map does not chase it.
const props = defineProps<{ world: Pick<World, 'places' | 'landmarks' | 'routes'>; names?: Record<string, string>; editable?: boolean }>()
const emit = defineEmits<{ move: [set: string, x: number, z: number]; moveLandmark: [index: number, x: number, z: number] }>()
const frozen = ref<[number, number, number, number] | null>(null)
const view = computed(() => frozen.value ?? mapView(props.world))
const u = computed(() => view.value[2] / 100) // one drawing unit: text and strokes scale with the map
const svg = ref<SVGSVGElement>()
const held = ref<string | null>(null) // a place's set id, or `#<index>` for a landmark
const RANGE = 400 // the server's limit

/** map x, z under a pointer */
function at(e: PointerEvent): [number, number] | null {
  const m = svg.value?.getScreenCTM()
  if (!m) return null
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
  return [p.x, p.y]
}
function down(e: PointerEvent, set: string) {
  if (!props.editable) return
  frozen.value = mapView(props.world)
  held.value = set;
  (e.currentTarget as Element).setPointerCapture(e.pointerId)
}
function drag(e: PointerEvent) {
  const p = held.value && at(e)
  if (!p) return
  const x = Math.max(-RANGE, Math.min(RANGE, Math.round(p[0]))), z = Math.max(-RANGE, Math.min(RANGE, Math.round(p[1])))
  if (held.value!.startsWith('#')) emit('moveLandmark', Number(held.value!.slice(1)), x, z)
  else emit('move', held.value!, x, z)
}
const up = () => { held.value = null; frozen.value = null }
</script>

<template>
  <svg ref="svg" :viewBox="view.join(' ')" role="img" aria-label="Map of the world" class="inset h-full w-full touch-none rounded-md" @pointermove="drag" @pointerup="up" @pointercancel="up">
    <g v-for="(r, i) in world.routes ?? []" :key="`r${i}`">
      <polyline :points="routePoints(world, r).map((p) => p.join(',')).join(' ')" fill="none" :stroke="SURFACES[r.surface]"
        :stroke-width="r.width" stroke-linejoin="round" stroke-linecap="round" opacity="0.8" />
    </g>
    <circle v-for="(l, i) in world.landmarks ?? []" :key="`l${i}`" :cx="l.at[0]" :cy="l.at[2]" :r="Math.max(landmarkRadius(l), 1)" :fill="l.color" stroke="#333" :stroke-width="0.4 * u" opacity="0.85"
      :class="editable && (held === `#${i}` ? 'cursor-grabbing' : 'cursor-grab')" @pointerdown="down($event, `#${i}`)" />
    <g v-for="p in world.places" :key="p.set" :transform="`translate(${p.at[0]} ${p.at[1]}) rotate(${p.heading})`"
      :class="editable && (held === p.set ? 'cursor-grabbing' : 'cursor-grab')" @pointerdown="down($event, p.set)">
      <rect x="-7" y="-5" width="14" height="10" rx="1.5" :fill="held === p.set ? '#ffe9a8' : '#fff6d6'" stroke="#8a4b0f" :stroke-width="0.6 * u" />
      <line x1="0" y1="0" x2="0" y2="-5" stroke="#8a4b0f" :stroke-width="0.6 * u" />
    </g>
    <text v-for="p in world.places" :key="`t${p.set}`" :x="p.at[0]" :y="p.at[1] + 10" text-anchor="middle" :font-size="3.4 * u" font-weight="700" fill="currentColor" class="pointer-events-none select-none">{{ setLabel(p.set, names) }}</text>
  </svg>
</template>
