<script setup lang="ts">
import { CalendarClock, Cpu, FolderOpen, KeyRound, Megaphone, Save, Trash2 } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { api, type Settings, type SettingsView } from '../api/client'
import PageHero from '../components/PageHero.vue'
import { act, toast } from '../composables/feedback'

// Machine-level options in library/database/scribble.db. Moving to a stronger PC: open this page, check "This PC", and
// pick Auto (or a number) for the render workers. A change applies to the next render job.
const MAX = 16
const view = ref<SettingsView | null>(null)
const auto = ref(true)
const workers = ref(2)
const softwareGl = ref(false)
// handles on every part's closing "Follow for more" screen (finish); empty ones are left off it
const SOCIALS = [['youtube', 'YouTube', '@yourchannel'], ['instagram', 'Instagram', '@yourname'], ['facebook', 'Facebook', 'yourpage']] as const
const socials = ref({ youtube: '', instagram: '', facebook: '' })
// best upload time per weekday (24h "HH:MM", empty: none), shown on the Overview
const DAYS = [['sun', 'Sunday'], ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday']] as const
const postTimes = ref<Record<string, string>>({})
const captionModel = ref('') // free Gemini model tried first; the API falls through the other free ones
const exportDirectory = ref('')
const audioDirectory = ref('')
// the Gemini key (captions only) is write-only: the page only ever learns whether one is set
const geminiKey = ref('')
async function saveKey(key: string) {
  const v = await act(() => api.saveGeminiKey(key), key ? 'Gemini key saved' : 'Gemini key removed')
  if (v) {
    view.value = { ...view.value!, gemini_key_last4: v.gemini_key_last4 }
    geminiKey.value = ''
  }
}

function fill(v: SettingsView) {
  view.value = v
  const w = v.settings.render_workers
  auto.value = w === 'auto'
  workers.value = typeof w === 'number' ? w : v.machine.recommended_workers
  softwareGl.value = !!v.settings.force_software_gl
  socials.value = { ...socials.value, ...v.settings.socials }
  postTimes.value = { ...v.settings.post_times }
  captionModel.value = v.settings.caption_model ?? v.caption_models[0]
  exportDirectory.value = v.settings.export_directory ?? ''
  audioDirectory.value = v.settings.audio_directory ?? ''
}
onMounted(async () => {
  try {
    fill(await api.settings())
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error')
  }
})

const chosen = computed(() => (auto.value ? 'auto' : workers.value))
const dirty = computed(() => !!view.value && (chosen.value !== view.value.settings.render_workers
  || softwareGl.value !== !!view.value.settings.force_software_gl
  || exportDirectory.value.trim() !== (view.value.settings.export_directory ?? '')
  || audioDirectory.value.trim() !== (view.value.settings.audio_directory ?? '')
  || DAYS.some(([k]) => (postTimes.value[k] ?? '') !== (view.value!.settings.post_times?.[k] ?? ''))
  || SOCIALS.some(([k]) => socials.value[k].trim() !== (view.value!.settings.socials?.[k] ?? ''))))
const valid = computed(() => auto.value || (Number.isInteger(workers.value) && workers.value >= 1 && workers.value <= MAX))
async function save() {
  const v = await act(() => api.saveSettings({ render_workers: chosen.value, force_software_gl: softwareGl.value,
    socials: { youtube: socials.value.youtube.trim(), instagram: socials.value.instagram.trim(), facebook: socials.value.facebook.trim() },
    caption_model: captionModel.value as Settings['caption_model'], post_times: postTimes.value,
    export_directory: exportDirectory.value.trim(), audio_directory: audioDirectory.value.trim() }), 'Settings saved')
  if (v) fill(v)
}
// saved on its own, from the last saved settings: unsaved edits in the form above stay as they are
async function saveModel() {
  const caption_model = captionModel.value as Settings['caption_model']
  const v = await act(() => api.saveSettings({ ...view.value!.settings, caption_model }), 'Caption model saved')
  if (v) view.value = { ...view.value!, settings: { ...view.value!.settings, caption_model } }
  else captionModel.value = view.value!.settings.caption_model ?? view.value!.caption_models[0]
}
const m = computed(() => view.value?.machine)
const field = 'inset mt-1 block h-10 w-28 rounded-md px-4 text-sm text-ink outline-none focus:border-blue'
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-10">
    <PageHero title="Settings" label="This PC">
      <template #actions>
        <button v-if="view" form="render-settings" class="btn btn-primary" :disabled="!dirty || !valid"><Save :size="16" aria-hidden="true" /> Save</button>
      </template>
    </PageHero>

    <section v-if="m" aria-labelledby="this-pc">
      <h2 id="this-pc" class="flex items-center gap-2 font-display text-xl font-semibold"><Cpu :size="18" aria-hidden="true" /> This PC</h2>
      <dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
        <dt class="text-muted">CPU threads</dt><dd class="num">{{ m.cpu_threads }}</dd>
        <dt class="text-muted">RAM</dt><dd class="num">{{ m.ram_gb ? `${m.ram_gb} GB` : 'unknown' }}</dd>
        <dt class="text-muted">GPU</dt><dd class="break-words">{{ m.gpu ?? 'not known yet: shows after the first render' }}</dd>
        <dt class="text-muted">Recommended</dt>
        <dd><span class="num font-semibold">{{ m.recommended_workers }}</span> render worker{{ m.recommended_workers === 1 ? '' : 's' }}</dd>
      </dl>
      <details v-if="view" id="examples" class="mt-3 text-sm">
        <summary class="cursor-pointer text-muted hover:text-ink">How this is worked out</summary>
        <p class="mt-2 text-xs text-muted">About one worker per CPU core, at most one per 1.5 GB of RAM and at most 8.
          An integrated GPU (Intel UHD / Iris), software rendering, or a GPU not known yet gets 2: on a new PC, render once and Auto raises it on a strong GPU.</p>
        <table class="mt-3 w-full max-w-sm text-sm">
          <caption class="pb-1 text-left text-xs font-semibold text-muted">Recommended for other PCs</caption>
          <thead><tr class="text-left text-xs text-muted"><th class="py-1 font-semibold">PC</th><th class="py-1 text-right font-semibold">Workers</th></tr></thead>
          <tbody class="divide-y divide-rule">
            <tr v-for="e in view.examples" :key="e.pc"><td class="py-1.5">{{ e.pc }}</td><td class="num py-1.5 text-right">{{ e.workers }}</td></tr>
          </tbody>
        </table>
      </details>
    </section>

    <form v-if="view" id="render-settings" class="space-y-10" aria-label="Render settings" @submit.prevent="save">
      <fieldset>
        <legend class="font-display text-xl font-semibold">Rendering</legend>
        <div class="mt-3 flex flex-wrap items-end gap-4">
          <label class="flex items-center gap-2 text-sm">
            <input v-model="auto" type="radio" :value="true" name="workers-mode" />
            Auto <span class="text-muted">({{ m?.recommended_workers }} on this PC)</span>
          </label>
          <label class="flex items-center gap-2 text-sm">
            <input v-model="auto" type="radio" :value="false" name="workers-mode" /> Fixed
          </label>
          <label class="text-xs font-semibold text-muted">Workers
            <input v-model.number="workers" type="number" min="1" :max="MAX" step="1" :disabled="auto" :class="field" />
          </label>
        </div>
        <p v-if="!valid" class="mt-2 text-xs text-red-ink">Pick 1 to {{ MAX }}.</p>
        <p class="mt-2 text-xs text-muted">Parallel browsers per render; if renders fail or slow down, lower it. The next render uses
          <span class="num">{{ view.workers_now }}</span>, a running render keeps its workers.</p>
        <details class="mt-4">
          <summary class="cursor-pointer text-sm text-muted hover:text-ink">Advanced</summary>
          <label class="mt-3 flex items-start gap-2 text-sm">
            <input v-model="softwareGl" type="checkbox" class="mt-1" />
            <span>Force software rendering (SwiftShader)<span class="block text-xs text-muted">Debugging only: much slower, but
              works without a GPU. Renders and frames rendered before are redone when this changes.</span></span>
          </label>
        </details>
      </fieldset>

      <fieldset>
        <legend class="flex items-center gap-2 font-display text-xl font-semibold"><Megaphone :size="18" aria-hidden="true" /> Follow screen</legend>
        <p class="mt-1 text-xs text-muted">Every part ends on "Follow for more" and these handles. Leave one empty to leave it off.</p>
        <div class="mt-3 grid gap-3 sm:grid-cols-3">
          <label v-for="[k, name, hint] in SOCIALS" :key="k" class="text-xs font-semibold text-muted">{{ name }}
            <input v-model="socials[k]" type="text" maxlength="60" :placeholder="hint" autocomplete="off"
              class="inset mt-1 block h-10 w-full rounded-md px-3 text-sm text-ink outline-none focus:border-blue" />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend class="flex items-center gap-2 font-display text-xl font-semibold"><CalendarClock :size="18" aria-hidden="true" /> Posting times</legend>
        <p class="mt-1 text-xs text-muted">The best time to upload each weekday (from your YouTube analytics). The Overview shows today's, 10 minutes earlier (so it is live at the peak). Clear a day to show none.</p>
        <div class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label v-for="[k, name] in DAYS" :key="k" class="text-xs font-semibold text-muted">{{ name }}
            <input v-model="postTimes[k]" type="time" class="inset mt-1 block h-10 w-full rounded-md px-3 text-sm text-ink outline-none focus:border-blue" />
          </label>
        </div>
      </fieldset>

      <fieldset class="space-y-4">
        <legend class="flex items-center gap-2 font-display text-xl font-semibold"><FolderOpen :size="18" aria-hidden="true" /> Folders</legend>
        <label class="block text-sm font-semibold">Export folder
          <span class="mt-1 block text-xs font-normal text-muted">Approved finals are copied here, in a folder named for the series.</span>
          <input v-model="exportDirectory" type="text" required maxlength="500" placeholder="D:\\personal\\short-animations\\reels" autocomplete="off"
            class="inset mt-2 block h-10 w-full rounded-md px-3 text-sm font-normal text-ink outline-none focus:border-blue" />
        </label>
        <label class="block text-sm font-semibold">Audio folders
          <span class="mt-1 block text-xs font-normal text-muted">A folder per new series is created here for its audio files.</span>
          <input v-model="audioDirectory" type="text" required maxlength="500" placeholder="D:\\personal\\short-animations\\audios" autocomplete="off"
            class="inset mt-2 block h-10 w-full rounded-md px-3 text-sm font-normal text-ink outline-none focus:border-blue" />
        </label>
      </fieldset>
    </form>

    <form v-if="view" aria-labelledby="gemini" @submit.prevent="saveKey(geminiKey.trim())">
      <h2 id="gemini" class="flex items-center gap-2 font-display text-xl font-semibold"><KeyRound :size="18" aria-hidden="true" /> Captions</h2>
      <p class="mt-2 text-sm" :class="view.gemini_key_last4 ? 'text-green-ink' : 'text-muted'">
        <template v-if="view.gemini_key_last4">Gemini key set, ending in <span class="num font-semibold">••••{{ view.gemini_key_last4 }}</span></template>
        <template v-else>No Gemini key set.</template></p>
      <div class="mt-2 flex flex-wrap gap-2">
        <label class="sr-only" for="gemini-key">Gemini API key</label>
        <input id="gemini-key" v-model="geminiKey" type="password" maxlength="200" autocomplete="off" spellcheck="false"
          :placeholder="view.gemini_key_last4 ? 'Paste a new key to replace it' : 'Paste your key'"
          class="inset block h-10 min-w-0 flex-1 rounded-md px-3 text-sm text-ink outline-none focus:border-blue" />
        <button class="btn btn-primary" :disabled="!geminiKey.trim()"><Save :size="16" aria-hidden="true" /> Save key</button>
        <button v-if="view.gemini_key_last4" type="button" class="btn btn-secondary" @click="saveKey('')"><Trash2 :size="16" aria-hidden="true" /> Remove</button>
      </div>
      <p class="mt-2 text-xs text-muted">Only used to write YouTube and Instagram captions. Get one at aistudio.google.com/apikey. Stored on this PC; only its last 4 characters are ever shown.</p>
      <details class="mt-4">
        <summary class="cursor-pointer text-sm text-muted hover:text-ink">Caption model</summary>
        <label class="mt-3 block text-sm font-semibold">Model
          <span class="mt-1 block text-xs font-normal text-muted">Free Gemini models only, saved when picked. When this one is busy or out of quota, the next in the list is used.</span>
          <select v-model="captionModel" class="inset mt-2 block h-10 w-full rounded-md px-3 text-sm font-normal text-ink outline-none focus:border-blue sm:w-80"
            @change="saveModel">
            <option v-for="id in view.caption_models" :key="id" :value="id">{{ id }}</option>
          </select>
        </label>
      </details>
    </form>
  </div>
</template>
