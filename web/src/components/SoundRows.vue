<script setup lang="ts">
import { Plus, X } from 'lucide-vue-next'
import { computed } from 'vue'
import { api } from '../api/client'
import { useApi } from '../composables/useApi'

// Sounds of a set (an ambience bed looped under the voice) or of an action (a cue at a moment of each pass): one row per
// sound, picked from the library's sounds by name. `at`: also ask where in a pass it lands (0 to 1). Edits the list in place.
const rows = defineModel<{ sound: string; volume: number; at?: number }[]>({ required: true })
defineProps<{ at?: boolean; max: number; empty: string; addLabel: string }>()
const { data } = useApi(() => api.sfx())
const options = computed(() => (data.value?.sfx ?? []).map((s) => ({ id: s.id, label: s.name })))
const add = (withAt: boolean) => rows.value.push({ sound: options.value[0]?.id ?? '', volume: withAt ? 1 : 0.5, ...(withAt ? { at: 0 } : {}) })
const field = 'inset mt-1 block h-10 w-full rounded-md px-3 text-sm text-ink outline-none focus:border-blue'
</script>

<template>
  <div class="space-y-3">
    <p v-if="!rows.length" class="text-xs text-muted">{{ empty }}</p>
    <div v-for="(r, i) in rows" :key="i" class="flex flex-wrap items-end gap-2">
      <label class="min-w-40 flex-1 text-xs text-muted">Sound
        <select v-model="r.sound" :class="field">
          <option v-if="r.sound && !options.some((o) => o.id === r.sound)" :value="r.sound">{{ r.sound }} (not in the library)</option>
          <option v-for="o in options" :key="o.id" :value="o.id">{{ o.label }}</option>
        </select>
      </label>
      <label v-if="at" class="w-44 text-xs text-muted">Moment of the pass: {{ Math.round((r.at ?? 0) * 100) }}%
        <input v-model.number="r.at" type="range" min="0" max="0.99" step="0.01" class="mt-3 block w-full" />
      </label>
      <label class="w-40 text-xs text-muted">Volume: {{ Math.round(r.volume * 100) }}%
        <input v-model.number="r.volume" type="range" min="0" max="1" step="0.05" class="mt-3 block w-full" />
      </label>
      <button type="button" class="round-btn" :aria-label="`Remove sound ${i + 1}`" @click="rows.splice(i, 1)"><X :size="16" aria-hidden="true" /></button>
    </div>
    <button type="button" class="btn btn-secondary" :disabled="rows.length >= max || !options.length" @click="add(!!at)"><Plus :size="16" aria-hidden="true" /> {{ addLabel }}</button>
    <p v-if="data && !options.length" class="text-xs text-muted">The library has no sounds yet: add some on the Sounds page.</p>
  </div>
</template>
