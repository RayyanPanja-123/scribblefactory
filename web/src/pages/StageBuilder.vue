<script setup lang="ts">
// Stage Builder, phase 2: the live stage only (pick a set, see the cast on it, scout with a free camera or look
// through a shot camera). Drawer, drag and drop and the shot strip come next.
import { computed, ref } from 'vue'
import { api } from '../api/client'
import StageCanvas from '../components/StageCanvas.vue'
import { useApi } from '../composables/useApi'
import { ANGLES, type StageActor } from '../lib/stage3d'

const props = defineProps<{ slug: string }>()
const { data: sets } = useApi(() => api.sets())
const { data: objectData } = useApi(() => api.objects())
const { data: series } = useApi(() => api.seriesDetail(props.slug))

const setId = ref<string | null>(null)
const angle = ref('wide')
const scout = ref(false)
const landscape = ref(false)
const ids = computed(() => [...(sets.value?.builtin ?? []).map((b) => b.id), ...(sets.value?.custom ?? []).map((c) => c.id)])
const actors = computed<StageActor[]>(() => {
  const cast = (series.value?.series.cast ?? []).slice(0, 4)
  return cast.map((c, i) => ({ id: c.id, x: cast.length < 2 ? 0 : -1 + (2 * i) / (cast.length - 1), z: 0, facing: 'camera' }))
})
</script>

<template>
  <div class="mx-auto grid max-w-5xl gap-4 p-4 md:grid-cols-[1fr_20rem]">
    <StageCanvas :set-id="setId" :custom="sets?.custom ?? []" :objects="objectData?.objects ?? []" :actors="actors"
      :view="ANGLES[angle]" :scout="scout" :landscape="landscape" class="max-h-[85vh] justify-self-center" />
    <div class="flex flex-col gap-3">
      <label class="text-sm">Set
        <select v-model="setId" class="input mt-1 w-full">
          <option :value="null" disabled>Pick a set…</option>
          <option v-for="id in ids" :key="id" :value="id">{{ id }}</option>
        </select>
      </label>
      <label class="text-sm">Shot camera
        <select v-model="angle" class="input mt-1 w-full">
          <option v-for="(_, a) in ANGLES" :key="a" :value="a">{{ a }}</option>
        </select>
      </label>
      <label class="flex items-center gap-2 text-sm"><input v-model="scout" type="checkbox" /> Scout view (drag to turn, wheel to zoom)</label>
      <label class="flex items-center gap-2 text-sm"><input v-model="landscape" type="checkbox" /> 16:9 frame</label>
    </div>
  </div>
</template>
