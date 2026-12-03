<script setup lang="ts">
import { computed } from 'vue'
import { SURFACES, landmarkRadius, mapView, routePoints, setLabel, type World } from '../lib/worlds'

// The map of a world seen from above (map x to the right, z down the page): routes as strokes, landmarks as discs, every
// place as a stage-sized square labelled with its set's name. Drawn from the data, so it follows the form live.
const props = defineProps<{ world: Pick<World, 'places' | 'landmarks' | 'routes'>; names?: Record<string, string> }>()
const view = computed(() => mapView(props.world))
const u = computed(() => view.value[2] / 100) // one drawing unit: text and strokes scale with the map
</script>

<template>
  <svg :viewBox="view.join(' ')" role="img" aria-label="Map of the world" class="inset h-full w-full rounded-md">
    <g v-for="(r, i) in world.routes ?? []" :key="`r${i}`">
      <polyline :points="routePoints(world, r).map((p) => p.join(',')).join(' ')" fill="none" :stroke="SURFACES[r.surface]"
        :stroke-width="r.width" stroke-linejoin="round" stroke-linecap="round" opacity="0.8" />
    </g>
    <circle v-for="(l, i) in world.landmarks ?? []" :key="`l${i}`" :cx="l.at[0]" :cy="l.at[2]" :r="Math.max(landmarkRadius(l), 1)" :fill="l.color" stroke="#333" :stroke-width="0.4 * u" opacity="0.85" />
    <g v-for="p in world.places" :key="p.set" :transform="`translate(${p.at[0]} ${p.at[1]}) rotate(${p.heading})`">
      <rect x="-7" y="-5" width="14" height="10" rx="1.5" fill="#fff6d6" stroke="#8a4b0f" :stroke-width="0.6 * u" />
      <line x1="0" y1="0" x2="0" y2="-5" stroke="#8a4b0f" :stroke-width="0.6 * u" />
    </g>
    <text v-for="p in world.places" :key="`t${p.set}`" :x="p.at[0]" :y="p.at[1] + 10 * 1" text-anchor="middle" :font-size="3.4 * u" font-weight="700" fill="currentColor">{{ setLabel(p.set, names) }}</text>
  </svg>
</template>
