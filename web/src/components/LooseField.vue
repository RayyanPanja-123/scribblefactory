<script setup lang="ts">
// One value of a film shot: a number, text, a list ([0, 2, 9]) or JSON ({"keys": [[0, 0], [1, 1]]}). Commits when you leave the box.
// `object`: only a JSON object is accepted (drive, pose and post boxes). Empty = not set.
import { ref, watch } from 'vue'
import { parseLoose, showLoose, type Json } from '../lib/filmSpec'

const props = defineProps<{ modelValue: Json | undefined; placeholder?: string; area?: boolean; object?: boolean; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: Json | undefined] }>()
const pretty = (v: Json | undefined) => (props.object && v && typeof v === 'object' ? JSON.stringify(v, null, 1) : showLoose(v))
const text = ref(pretty(props.modelValue))
const bad = ref(false)
watch(() => props.modelValue, (v) => { if (JSON.stringify(v) !== JSON.stringify(read())) text.value = pretty(v) })
function read(): Json | undefined {
  if (!text.value.trim()) return undefined
  if (!props.object) return parseLoose(text.value)
  try { const v = JSON.parse(text.value) as Json; return v && typeof v === 'object' && !Array.isArray(v) ? v : undefined } catch { return undefined }
}
function commit() {
  const empty = !text.value.trim()
  const v = read()
  bad.value = !empty && v === undefined
  if (!bad.value) emit('update:modelValue', v)
}
</script>

<template>
  <label class="block min-w-0 text-xs text-muted">
    <span class="sr-only">{{ label }}</span>
    <textarea v-if="area" v-model="text" rows="3" spellcheck="false" :placeholder="placeholder" :aria-invalid="bad" :aria-label="label"
      class="block w-full rounded-md border bg-well p-2 font-mono text-xs text-ink outline-none focus:border-blue" :class="bad ? 'border-red' : 'border-rule'" @change="commit" />
    <input v-else v-model="text" type="text" spellcheck="false" :placeholder="placeholder" :aria-invalid="bad" :aria-label="label"
      class="block h-8 w-full rounded-md border bg-well px-2 font-mono text-xs text-ink outline-none focus:border-blue" :class="bad ? 'border-red' : 'border-rule'" @change="commit">
    <span v-if="bad" class="text-red-ink">Not valid JSON{{ object ? ' (an object like {"a": 1})' : '' }}</span>
  </label>
</template>
