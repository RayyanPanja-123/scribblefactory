<script setup lang="ts">
// Record narration: one line at a time, fullscreen: the line big, its neighbours dimmed, progress on top,
// four buttons (Record / Pause / Next / Finish; after a take Redo / Play / Next / Finish) with their keys, and one tip line.
// Words are white, gold as they are spoken (paced while recording, the real times in the replay), red when wrong.
import { ArrowRight, Mic, Pause, Play, RotateCcw, Square, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { api, takeUrl, type Recording } from '../api/client'
import { toast } from '../composables/feedback'
import { firstOpen, litAt, recordable, replayWords, TARGET_WPS, wordTimes, type TakeReport } from '../lib/recordLines'


const props = defineProps<{ slug: string; part: string }>()
const emit = defineEmits<{ close: [compiled: boolean] }>()

type Phase = 'loading' | 'room' | 'ready' | 'beat' | 'recording' | 'paused' | 'saving' | 'failed' | 'review' | 'playing' | 'error' | 'compiling'
const root = ref<HTMLElement>()
const rec = ref<Recording | null>(null)
const phase = ref<Phase>('loading')
const tip = ref('')
const idx = ref(0)
const lit = ref(-1)
const report = ref<TakeReport | null>(null)
const micOff = ref(false) // the microphone is missing or blocked: shows the Allow button

const lines = computed(() => recordable(rec.value?.lines ?? []))
const cur = computed(() => lines.value[idx.value])
const words = computed(() => (cur.value?.text ?? '').split(/\s+/).filter(Boolean))
const lastOpen = computed(() => lines.value.every((l, i) => i === idx.value || l.status === 'approved'))
const allApproved = computed(() => lines.value.length > 0 && lines.value.every((l) => l.status === 'approved'))

// what each word looks like now
const looks = computed(() => words.value.map((_, i) => {
  const r = report.value
  const judged = r?.words[i]?.state ?? 'ok'
  if (phase.value === 'recording' || phase.value === 'paused') return i <= lit.value ? 'spoken' : 'idle'
  if (phase.value === 'review') return judged !== 'ok' ? judged : 'spoken'
  if (phase.value === 'playing') return i <= lit.value ? (judged !== 'ok' ? judged : 'spoken') : 'idle'
  return 'idle'
}))

let stream: MediaStream | null = null
let recorder: MediaRecorder | null = null
let chunks: Blob[] = []
let pending: Blob | null = null
let audio: HTMLAudioElement | null = null
let raf = 0
let t0 = 0 // when the paced glow started, and how long it was held
let held = 0
let heldAt = 0
let times: number[] = []
let discard = false
let wake: { release: () => Promise<void> } | null = null
let take = 0 // cache-buster for the replay

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error')

async function openMic() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: rec.value?.mic ? { exact: rec.value.mic } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, // the server cleans it: gain stays predictable
    })
    micOff.value = false
    return true
  } catch (e) {
    const name = e instanceof DOMException ? e.name : ''
    tip.value = name === 'NotFoundError' ? 'No microphone found. Plug one in, then press Allow microphone.'
      : "The microphone is off. Press Allow microphone; if the browser does not ask, allow it in the address bar first."
    micOff.value = true
    phase.value = 'error'
    return false
  }
}

function startRecorder() {
  chunks = []
  const type = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : ''
  recorder = new MediaRecorder(stream!, type ? { mimeType: type } : undefined)
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  recorder.start()
}

const stopRecorder = () => new Promise<Blob>((resolve) => {
  recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' }))
  recorder!.stop()
})

/** the pace to read at: the last take's own, else the calm default */
const pace = () => lines.value.slice(0, idx.value).reverse().find((l) => l.report?.wps)?.report?.wps ?? TARGET_WPS

function tick() {
  const r = phase.value
  if (r === 'recording') lit.value = litAt(times, (performance.now() - t0 - held) / 1000)
  else if (r === 'playing' && audio) lit.value = litAt(times, audio.currentTime)
  else return
  raf = requestAnimationFrame(tick)
}

async function record() {
  if (phase.value === 'paused') { // carries on in the same take
    recorder?.resume()
    held += performance.now() - heldAt
    phase.value = 'recording'
    raf = requestAnimationFrame(tick)
  } else if (phase.value === 'recording') {
    cancelAnimationFrame(raf)
    await save(await stopRecorder())
  } else if (phase.value === 'failed' && pending) {
    await save(pending)
  } else if (phase.value === 'ready') {
    phase.value = 'beat' // a silent beat, no numbers on the screen
    tip.value = ''
    await sleep(1000)
    if (phase.value !== 'beat' || discard) return
    startRecorder()
    times = wordTimes(words.value, pace())
    lit.value = -1
    t0 = performance.now()
    held = 0
    phase.value = 'recording'
    raf = requestAnimationFrame(tick)
  }
}

function pauseTake() {
  if (phase.value !== 'recording') return
  recorder?.pause()
  heldAt = performance.now()
  phase.value = 'paused'
}

async function save(blob: Blob) {
  pending = blob
  phase.value = 'saving'
  try {
    const got = await api.recordingTake(props.slug, props.part, cur.value.line, blob)
    pending = null
    report.value = got.report
    tip.value = got.report.tip
    rec.value = await api.recording(props.slug, props.part)
    take++
    phase.value = 'review'
  } catch (e) {
    tip.value = `Could not save the take (${e instanceof Error ? e.message : e}). Press Retry.`
    phase.value = 'failed'
  }
}

async function redo() {
  audio?.pause()
  try {
    rec.value = await api.recordingDecide(props.slug, props.part, cur.value.line, 'reject')
  } catch (e) { return fail(e) }
  report.value = null
  tip.value = ''
  lit.value = -1
  phase.value = 'ready'
}

function play() {
  if (phase.value === 'playing') { audio?.pause(); phase.value = 'review'; return }
  if (phase.value !== 'review' || !report.value) return
  audio = new Audio(takeUrl(props.slug, props.part, cur.value.line, take))
  times = replayWords(report.value, words.value)
  lit.value = -1
  audio.onended = () => { phase.value = 'review' }
  audio.play().then(() => { phase.value = 'playing'; raf = requestAnimationFrame(tick) }, fail)
}

async function next() {
  if (phase.value !== 'review' && phase.value !== 'playing') return
  audio?.pause()
  const last = lastOpen.value
  try {
    rec.value = await api.recordingDecide(props.slug, props.part, cur.value.line, 'approve')
  } catch (e) { return fail(e) }
  if (last) return compile()
  idx.value = Math.max(0, firstOpen(lines.value))
  report.value = null
  tip.value = ''
  lit.value = -1
  phase.value = 'ready'
}

async function compile() {
  phase.value = 'compiling'
  tip.value = 'Making the voice…'
  try {
    await api.submitJob(props.slug, props.part, ['record-compile'])
    emit('close', true)
  } catch (e) {
    fail(e)
    emit('close', false)
  }
}

function finish() {
  if (phase.value === 'saving' || phase.value === 'compiling') return
  discard = true // a take still being made is dropped
  if (allApproved.value) return compile()
  emit('close', false)
}

async function roomTone() {
  phase.value = 'room'
  tip.value = 'Stay quiet for a moment'
  await sleep(1000)
  startRecorder()
  await sleep(2000)
  const blob = await stopRecorder()
  try { rec.value = await api.recordingRoom(props.slug, props.part, blob) } catch { /* the cleaner measures the take itself */ }
  tip.value = ''
}

function onKey(e: KeyboardEvent) {
  if (e.repeat) return
  if (e.key === ' ') { e.preventDefault(); phase.value === 'review' || phase.value === 'playing' ? redoOrPlay() : record() }
  else if (e.key === 'p' || e.key === 'P') pauseTake()
  else if (e.key === 'Enter') { e.preventDefault(); next() }
  else if (e.key === 'Escape') finish()
}
const redoOrPlay = () => play() // Space replays a take; Redo is the button (or R)

function onKeyR(e: KeyboardEvent) { if ((e.key === 'r' || e.key === 'R') && (phase.value === 'review' || phase.value === 'playing')) redo() }

onMounted(async () => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('keydown', onKeyR)
  root.value?.requestFullscreen?.().catch(() => {}) // the overlay already covers the page; fullscreen is a bonus
  try { wake = await (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null } catch { /* optional */ }
  try {
    rec.value = await api.recording(props.slug, props.part)
  } catch (e) {
    tip.value = e instanceof Error ? e.message : String(e)
    phase.value = 'error'
    return
  }
  if (!lines.value.length) { tip.value = 'There are no lines to record yet.'; phase.value = 'error'; return }
  await start()
})

/** open the mic, then the first line; the Allow button runs it again */
async function start() {
  if (!await openMic() || discard) return
  tip.value = ''
  if (!rec.value!.room) await roomTone()
  idx.value = Math.max(0, firstOpen(lines.value))
  const l = cur.value
  if (l?.status === 'taken' && l.report) { report.value = l.report; tip.value = l.report.tip; phase.value = 'review' } // resume on an unapproved take
  else phase.value = 'ready'
}

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keydown', onKeyR)
  cancelAnimationFrame(raf)
  audio?.pause()
  if (recorder && recorder.state !== 'inactive') { recorder.ondataavailable = null; recorder.stop() }
  stream?.getTracks().forEach((t) => t.stop())
  wake?.release().catch(() => {})
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
})

const can = computed(() => ({
  main: !['loading', 'room', 'beat', 'saving', 'error', 'compiling'].includes(phase.value),
  pause: phase.value === 'recording',
  play: phase.value === 'review' || phase.value === 'playing',
  next: phase.value === 'review' || phase.value === 'playing',
  finish: !['saving', 'compiling'].includes(phase.value),
}))
const prevText = computed(() => lines.value[idx.value - 1]?.text ?? '')
const nextText = computed(() => lines.value[idx.value + 1]?.text ?? '')
const doneCount = computed(() => lines.value.filter((l) => l.status === 'approved').length)
const reviewing = computed(() => phase.value === 'review' || phase.value === 'playing')
</script>

<template>
  <div ref="root" class="fixed inset-0 z-[60] flex flex-col bg-panel text-ink" role="dialog" aria-modal="true" aria-label="Record narration">
    <header class="flex items-center gap-4 border-b border-rule px-6 py-3">
      <Mic :size="18" class="text-faint" aria-hidden="true" />
      <span class="font-display text-lg font-semibold">Record narration</span>
      <div class="ml-auto flex items-center gap-3 text-sm text-muted">
        <span v-if="lines.length">Line {{ idx + 1 }} of {{ lines.length }} · {{ doneCount }} approved</span>
        <div class="h-1.5 w-40 overflow-hidden rounded-full bg-rule" role="progressbar" :aria-valuenow="doneCount" aria-valuemin="0" :aria-valuemax="lines.length">
          <div class="h-full rounded-full bg-blue transition-[width]" :style="{ width: lines.length ? (100 * doneCount / lines.length) + '%' : '0%' }" />
        </div>
      </div>
    </header>
    <main class="grid min-h-0 flex-1 content-center justify-items-center gap-6 overflow-y-auto px-6 py-6 text-center">
      <p class="line-clamp-2 min-h-[1.5em] max-w-3xl text-lg leading-snug text-faint" aria-hidden="true">{{ prevText }}</p>
      <p v-if="cur" class="max-w-4xl text-[clamp(1.75rem,3.6vw,2.75rem)] font-medium leading-snug">
        <span v-for="(w, i) in words" :key="i" class="w" :class="`w-${looks[i]}`">{{ w }}</span>
      </p>
      <p class="line-clamp-2 min-h-[1.5em] max-w-3xl text-lg leading-snug text-faint" aria-hidden="true">{{ nextText }}</p>
      <p class="min-h-6 max-w-3xl text-base text-muted" aria-live="polite">{{ tip }}</p>
    </main>
    <footer class="flex flex-wrap justify-center gap-3 border-t border-rule px-6 py-4">
      <button v-if="micOff" type="button" class="btn btn-primary rb" @click="start"><Mic :size="20" aria-hidden="true" /> Allow microphone</button>
      <button type="button" class="btn btn-primary rb" :disabled="!can.main" @click="reviewing ? redo() : record()">
        <template v-if="reviewing"><RotateCcw :size="20" aria-hidden="true" /> Redo <kbd>R</kbd></template>
        <template v-else-if="phase === 'recording'"><Square :size="20" aria-hidden="true" /> Stop <kbd>Space</kbd></template>
        <template v-else-if="phase === 'failed'"><RotateCcw :size="20" aria-hidden="true" /> Retry <kbd>Space</kbd></template>
        <template v-else><Mic :size="20" aria-hidden="true" /> Record <kbd>Space</kbd></template>
      </button>
      <button type="button" class="btn btn-secondary rb" :disabled="!(can.pause || can.play)" @click="can.play ? play() : pauseTake()">
        <template v-if="can.play"><Play :size="20" aria-hidden="true" /> {{ phase === 'playing' ? 'Stop' : 'Play' }} <kbd>Space</kbd></template>
        <template v-else><Pause :size="20" aria-hidden="true" /> Pause <kbd>P</kbd></template>
      </button>
      <button type="button" class="btn btn-secondary rb" :disabled="!can.next" @click="next"><ArrowRight :size="20" aria-hidden="true" /> Next <kbd>Enter</kbd></button>
      <button type="button" class="btn btn-secondary rb" :disabled="!can.finish" @click="finish"><X :size="20" aria-hidden="true" /> Finish <kbd>Esc</kbd></button>
    </footer>
  </div>
</template>

<style scoped>
.rb { padding: 0.75rem 1.5rem; font-size: 1.0625rem; }
.rb:disabled { opacity: 0.4; }
.rb kbd { margin-left: 0.25rem; border-radius: 4px; background: rgb(127 127 127 / 0.2); padding: 1px 6px; font: 600 11px/1.5 inherit; }
.w { display: inline-block; margin: 0 0.18em; transition: color 0.25s; }
.w-spoken { color: #d99a00; animation: glow 0.35s ease-out; }
.w-wrong, .w-missed { color: #e5484d; text-decoration: underline; text-underline-offset: 4px; }
.w-wrong { animation: shake 0.3s ease-in-out; }
@keyframes glow { 0% { text-shadow: 0 0 0 transparent; } 40% { text-shadow: 0 0 14px #f5c542; } 100% { text-shadow: 0 0 2px rgb(245 197 66 / 0.4); } }
@keyframes shake { 0%, 100% { transform: translateX(0); } 20% { transform: translateX(-4px); } 40% { transform: translateX(4px); } 60% { transform: translateX(-3px); } 80% { transform: translateX(3px); } }
@media (prefers-reduced-motion: reduce) { .w-spoken, .w-wrong { animation: none; } }
</style>
