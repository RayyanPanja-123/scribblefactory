<script setup lang="ts">
import PageSkeleton from '../components/PageSkeleton.vue'
import { Pause, Play, Trash2 } from 'lucide-vue-next'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { api } from '../api/client'
import ErrorCard from '../components/ErrorCard.vue'
import PageHero from '../components/PageHero.vue'
import { toast } from '../composables/feedback'
import { useLibraryEditor } from '../composables/libraryEditor'
import { useApi } from '../composables/useApi'
import { GROUPS, blankPreset, getField, outOfRange, setField, type VoicePreset } from '../lib/voicePresets'

// Create (/voices/new) or edit one voice preset. The server has the final say; Preview speaks the form as it is now, saved or not.
const props = defineProps<{ id: string }>()
const { data, error, loading, reload } = useApi(() => api.voicePresets())
const form = reactive<VoicePreset & { idEdited: boolean }>({ ...blankPreset(), idEdited: false })
const { isNew, missing, saving, save: saveItem, remove: removeItem } = useLibraryEditor({
  id: () => props.id, base: '/voices', form, custom: () => data.value?.presets })
watch(data, (c) => {
  if (!c || isNew.value) return
  const p = c.presets.find((x) => x.id === props.id)
  if (p) Object.assign(form, JSON.parse(JSON.stringify(p)), { idEdited: true })
}, { immediate: true })
const taken = computed(() => isNew.value && !!data.value?.presets.some((x) => x.id === form.id))
const bad = computed(() => outOfRange(form))
const valid = computed(() => !!form.name.trim() && /^[a-z0-9]+([_-][a-z0-9]+)*$/.test(form.id) && !taken.value && !bad.value.length)
const item = computed<VoicePreset>(() => { const { idEdited: _, ...p } = JSON.parse(JSON.stringify(form)); return { ...p, name: p.name.trim() } })
const save = () => saveItem(() => api.saveVoicePreset(item.value), `Voice preset “${form.name}” saved`, form.id, (c) => { data.value = c })
const remove = () => removeItem(() => api.deleteVoicePreset(props.id), 'preset', 'Refused while a series narrator or a cast voice uses it.', 'Voice preset deleted')

// the voice Preview speaks with: the preset's own (saved with it), else the settings default
const { data: voices } = useApi(() => api.ttsVoices())
const voiceId = computed(() => form.voice || voices.value?.default || '')
const playing = ref<HTMLAudioElement | null>(null)
const fetching = ref(false)
function stop() {
  playing.value?.pause()
  if (playing.value) URL.revokeObjectURL(playing.value.src)
  playing.value = null
}
async function preview() {
  if (playing.value) return stop()
  fetching.value = true
  try {
    const a = new Audio(await api.ttsPreview(voiceId.value, 1, '', { preset: item.value.id, enabled: true, pitch: 0, speed: 1, warmth: 0, intensity: 1 }, item.value))
    a.onended = stop
    playing.value = a
    await a.play()
  } catch (e) {
    toast(`Preview failed: ${(e as Error).message}`, 'error')
    stop()
  } finally {
    fetching.value = false
  }
}
onBeforeUnmount(stop)
const field = 'inset mt-1 block h-10 w-full rounded-md px-3 text-sm text-ink outline-none focus:border-blue'
const num = 'inset mt-1 block h-9 w-full rounded-md px-2 text-sm text-ink outline-none focus:border-blue num'
</script>

<template>
  <div>
    <ErrorCard v-if="error" :message="error" @retry="reload" />
    <PageSkeleton v-else-if="loading" kind="editor" label="Loading voice preset" />
    <ErrorCard v-else-if="missing" :message="`No voice preset “${id}”.`" @retry="reload" />
    <form v-else @submit.prevent="save">
      <PageHero :title="isNew ? 'New voice preset' : form.name || id" label="Voice preset" :back="{ to: '/voices', label: 'All voice presets' }">
        <template #actions>
          <select :value="form.voice ?? ''" class="inset h-10 rounded-md px-2 text-sm text-ink outline-none focus:border-blue" aria-label="Preview voice (saved with the preset)" :disabled="!!playing" @change="form.voice = ($event.target as HTMLSelectElement).value || null; stop()">
            <option value="">Default ({{ voices?.default ?? 'settings' }})</option>
            <option v-for="v in voices?.voices ?? []" :key="v.id" :value="v.id">{{ v.label }}</option>
          </select>
          <button type="button" class="btn btn-secondary" :disabled="fetching || !valid" :aria-pressed="!!playing" @click="preview">
            <component :is="playing ? Pause : Play" :size="14" aria-hidden="true" /> {{ fetching ? 'Making…' : playing ? 'Stop' : 'Preview' }}
          </button>
          <button v-if="!isNew" type="button" class="btn btn-secondary text-red-ink" @click="remove"><Trash2 :size="16" aria-hidden="true" /> Delete</button>
          <button class="btn btn-primary" :disabled="!valid || saving">{{ saving ? 'Saving…' : isNew ? 'Create preset' : 'Save preset' }}</button>
        </template>
      </PageHero>
      <div class="max-w-5xl space-y-5">
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="text-xs font-semibold text-muted">Name<input v-model="form.name" :class="field" maxlength="80" required /></label>
          <label class="text-xs font-semibold text-muted">Id<input v-model="form.id" :readonly="!isNew" :class="field" pattern="[a-z0-9]+([_\-][a-z0-9]+)*" required @input="form.idEdited = true" /></label>
        </div>
        <p v-if="taken" class="text-xs text-red-ink" role="alert">A preset with this id exists.</p>
        <fieldset v-for="g in GROUPS" :key="g.title">
          <legend class="mb-2 font-display text-lg font-semibold">{{ g.title }}</legend>
          <div class="grid gap-3 sm:grid-cols-4">
            <label v-for="f in g.fields" :key="f.key" class="text-xs font-semibold text-muted">
              {{ f.label }} <span class="font-normal">{{ f.unit }}{{ f.hint ? `, ${f.hint}` : '' }}</span>
              <input :value="getField(form, f.key)" type="number" :step="f.step" :class="num" :aria-invalid="bad.includes(f.key)"
                @input="setField(form, f.key, ($event.target as HTMLInputElement).valueAsNumber)" />
            </label>
          </div>
        </fieldset>
        <p v-if="bad.length" class="text-xs text-red-ink" role="alert">Out of range: {{ bad.join(', ') }}.</p>
      </div>
    </form>
  </div>
</template>
