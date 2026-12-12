<script setup lang="ts">
import { CircleAlert, X } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import { api } from '../api/client'
import { fixPrompt, parseFilmReply, type Diagnostics, type Spec } from '../lib/filmSpec'
import type { Ref } from 'vue'
import AiBridge from './AiBridge.vue'

// Film tab: an AI drafts the whole film (shots.json) from the script, the cast and the kit catalog. Nothing it says is trusted: the
// server's checker (the pipeline's own) judges the draft, a bad one goes back with the checker's lines, and a good one only fills
// the editor, unsaved, for the writer to look at.
const props = defineProps<{ open: boolean; slug: string; part: string }>()
const emit = defineEmits<{ close: []; apply: [spec: Spec] }>()

const prompt = ref('')
const reply = ref('')
const error = ref('')
const spec = ref(null) as Ref<Spec | null> // typed by hand: Vue's unwrapping of the recursive Json type is too deep for the compiler
const diag = ref<Diagnostics | null>(null)
const busy = ref(false)

watch(() => props.open, async (o) => {
  if (!o) return
  prompt.value = ''
  try { prompt.value = await api.filmPrompt(props.slug, props.part) } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
}, { immediate: true })

function close() {
  reply.value = ''; error.value = ''; spec.value = null; diag.value = null
  emit('close')
}
async function load() {
  const r = parseFilmReply(reply.value)
  error.value = r.error ?? ''
  if (!r.spec) return
  busy.value = true
  try {
    diag.value = await api.checkFilm(props.slug, props.part, r.spec)
    spec.value = r.spec
  } catch (e) { error.value = e instanceof Error ? e.message : String(e) } finally { busy.value = false }
}
const fix = async () => { await navigator.clipboard.writeText(fixPrompt(spec.value!, diag.value!.errors)).catch(() => {}) }
function again() { spec.value = null; diag.value = null; reply.value = '' }
function apply() { emit('apply', spec.value!); close() }
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 grid place-items-center bg-[var(--scrim)] p-4" role="presentation" @keydown.esc="close">
      <section class="raised max-h-[calc(100vh-2rem)] w-full max-w-2xl overflow-y-auto p-6 shadow-[var(--shadow-pop)]" role="dialog" aria-modal="true" aria-labelledby="film-draft-title">
        <div class="flex items-start gap-3">
          <div>
            <h2 id="film-draft-title" class="font-display text-2xl font-semibold">Draft the film with AI</h2>
            <p class="mt-1 text-sm text-muted">The AI picks stages, props, cast and camera for every sentence from the kit catalog. You check the result, then refine it here.</p>
          </div>
          <button type="button" class="round-btn ml-auto" aria-label="Close" @click="close"><X :size="18" /></button>
        </div>

        <div v-if="!spec" class="mt-5">
          <AiBridge v-model="reply" :prompt="prompt" :error="error" load-label="Check the draft" reply-label="Paste the AI's film here"
            reply-hint="The ```json block, or its whole message." @load="load" />
          <p v-if="busy" class="mt-3 text-sm text-muted" role="status">Checking…</p>
        </div>

        <div v-else class="mt-5 space-y-4">
          <p class="text-sm">Draft read: {{ spec.shots.length }} shots.</p>
          <div v-if="diag && diag.errors.length" class="inset p-4 text-sm">
            <p class="flex items-center gap-2 font-semibold text-red-ink"><CircleAlert :size="16" aria-hidden="true" /> {{ diag.errors.length }} mistake{{ diag.errors.length === 1 ? '' : 's' }} the checker found</p>
            <ul class="mt-2 max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-xs text-muted"><li v-for="e in diag.errors" :key="e">{{ e }}</li></ul>
            <p class="mt-2 text-xs text-muted">Copy the fix request, give it to the same AI, paste its corrected film. Or use the draft as it is and fix these in the editor.</p>
          </div>
          <p v-else class="text-sm text-muted">The checker found no mistakes{{ diag?.warnings.length ? ` (${diag.warnings.length} warning${diag.warnings.length === 1 ? '' : 's'})` : '' }}. It cannot tell whether it looks good: draw stills and judge.</p>
          <div class="flex flex-wrap justify-end gap-2">
            <button type="button" class="btn btn-secondary" @click="again">Back</button>
            <button v-if="diag?.errors.length" type="button" class="btn btn-secondary" @click="fix">Copy fix request</button>
            <button type="button" class="btn btn-primary" @click="apply">Put in the editor</button>
          </div>
        </div>
      </section>
    </div>
  </Teleport>
</template>
