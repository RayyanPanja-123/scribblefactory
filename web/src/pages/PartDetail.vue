<script setup lang="ts">
import { ArrowLeft, ArrowRight, AudioLines, Check, CircleAlert, CircleCheck, CircleX, Copy, Download, Ellipsis, ExternalLink, HardDrive, Minus, Music, Pause, Play, Plus, RefreshCw, Save, Sparkles, Trash2, Upload, X } from 'lucide-vue-next'
import { animate, motion } from 'motion-v'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, media, ttsClip, type Approval, type StoryCheck } from '../api/client'
import PartCaptions from '../components/PartCaptions.vue'
import PartPosting from '../components/PartPosting.vue'
import PartStepper from '../components/PartStepper.vue'
import SfxSuggestions from '../components/SfxSuggestions.vue'
import StoryPainter from '../components/StoryPainter.vue'
import StoryTips from '../components/StoryTips.vue'
import AddCastModal from '../components/AddCastModal.vue'
import AiStage from '../components/AiStage.vue'
import CastPanel from '../components/CastPanel.vue'
import ErrorCard from '../components/ErrorCard.vue'
import IssueFix from '../components/IssueFix.vue'
import StageChips from '../components/StageChips.vue'
import Switch from '../components/Switch.vue'
import FloatingPlayer from '../components/FloatingPlayer.vue'
import VuMeter from '../components/VuMeter.vue'
import { act, confirm, toast, zoom } from '../composables/feedback'
import { jobFor, refetchOn } from '../composables/live'
import { useApi } from '../composables/useApi'
import { bytes, expandFrom, label, reducedMotion, shortDate, SPRING } from '../composables/ui'
import { partNext, type PartState } from '../lib/partNext'
import { partSteps } from '../lib/partSteps'
import { fixPrompt } from '../lib/storyGuide'
import { groupIssues, KIND_LABEL, type Group } from '../lib/storyIssues'

const props = defineProps<{ slug: string; part: string }>()
const route = useRoute()
const router = useRouter()
const { data, error, loading, reload, refresh } = useApi(() =>
  Promise.all([api.part(props.slug, props.part), api.seriesDetail(props.slug)]))
refetchOn(() => props.slug, () => props.part, refresh)

const d = computed(() => data.value?.[0])
const series = computed(() => data.value?.[1].series)
const wide = computed(() => series.value?.style.aspect === '16:9')
const p = computed(() => d.value?.part)
const stageList = computed(() => Object.entries(p.value?.stages ?? {}).filter((e): e is [string, NonNullable<typeof e[1]>] => e[1] != null)) // tts: only once a TTS part ran it
const stages = computed<Record<string, string>>(() => Object.fromEntries(stageList.value.map(([k, v]) => [k, v.status])))
const errors = computed(() => Object.fromEntries(stageList.value.map(([k, v]) => [k, v.error ?? null])))
const approved = (a: Approval) => !!p.value?.approvals[a].approved_at
const has = (f: string) => !!d.value?.files[f]
const tts = computed(() => p.value?.voice_source === 'tts') // the voice comes from the TTS server
// script-for-tts.txt: what the voice reads (written by prep, or by a Story Package import)
async function copyTts() {
  try {
    await navigator.clipboard.writeText(d.value?.tts_script ?? '')
    toast('TTS script copied: paste it into freetts.ai', 'ok')
  } catch {
    toast('Could not copy: select the script on the Voice tab and press Ctrl+C', 'error')
  }
}

// ---- gates (client mirror of the CLI's, for the disabled reasons; the API stays the judge) ----
const job = computed(() => jobFor(props.slug, props.part))
const busy = computed(() => d.value?.busy ?? (job.value ? `job ${job.value.tag} is ${job.value.status} on this part` : null))
const unapprovedCast = computed(() => (series.value?.cast ?? []).filter((c) => !c.approved_at).map((c) => c.name))
const gate = computed<Record<string, string | null>>(() => ({
  'cast-sheet': series.value?.cast.length ? null : 'no cast yet: add some with cast-add',
  'render-stills': stages.value.shots !== 'done' ? 'shot plan not done yet'
    : unapprovedCast.value.length ? `cast not approved: ${unapprovedCast.value.join(', ')}` : null,
  render: approved('stills') ? null : 'stills not approved yet',
}))
const why = (cmd: string) => busy.value ?? gate.value[cmd]

const failedStage = computed(() => {
  const st = Object.keys(stages.value).find((k) => stages.value[k] === 'failed')
  return st ? { stage: st, error: errors.value[st] } : null
})
const state = computed<PartState>(() => ({
  stages: stages.value as never,
  approvals: { stills: approved('stills'), final: approved('final') },
  files: { voice: has('voice.mp3'), stillsSheet: has('stills-sheet.png') },
  tts: tts.value,
  castApproved: !unapprovedCast.value.length,
  busy: busy.value,
  failed: failedStage.value,
  posted: { youtube: !!p.value?.posted.youtube, instagram: !!p.value?.posted.instagram },
}))
const next = computed(() => partNext(state.value))
const steps = computed(() => partSteps(state.value))
// the section the next step happens in, outlined so the eye lands on it
const focus = computed(() => {
  const n = next.value
  if (n.kind === 'approve') return n.approval === 'stills' ? 'review' : 'approvals'
  return ({ voice: 'voice', post: 'posting' } as Record<string, string>)[n.kind] ?? null
})
const approvalOf = (key: Approval) => APPROVALS.find((a) => a.key === key)!
const workers = ref(2)
api.settings().then((v) => { workers.value = v.workers_now }).catch(() => {}) // start from Settings; 2 if unreachable

async function run(steps: string[]) {
  await act(() => api.submitJob(props.slug, props.part, steps), `Job queued: ${steps.join(' → ')}`)
}
// plain names for the pipeline commands the Next card would run
const STEP_NAME: Record<string, string> = { prep: 'Read the story', tts: 'Make the voice', import_check: 'Check the voice', timing: 'Time the lines',
  shots: 'Plan the shots', validate: 'Validate the plan', audio: 'Mix the sound', finish: 'Finish the video', render: 'Render every frame',
  'render-stills': 'Render the stills sheet', 'cast-sheet': 'Render the cast sheet' }
const stepName = (cmd: string) => STEP_NAME[cmd.match(/--stage (\w+)/)?.[1] ?? cmd.split(' ')[0]] ?? cmd
async function rerun(stage: string) {
  if (stage === 'render') {
    const ok = await confirm({ title: 'Re-render everything?', body: 'Deletes all frames of this part and renders them again.', confirm: 'Re-render', danger: true })
    if (!ok) return
    return run(['render --force'])
  }
  return run([`run --stage ${stage} --force`])
}

// ---- check story (story.md against the series: no voice or timing needed) ----
const story = ref<StoryCheck | null>(null)
const checking = ref(false)
async function checkStory() {
  checking.value = true
  try {
    const r = await act(() => api.checkStory(props.slug, props.part), 'Story checked')
    if (r) {
      story.value = r
      goTo('story') // the result shows in the Story tab, next to the text its line numbers point at
    }
  } finally {
    checking.value = false
  }
}
watch(() => props.part, () => { story.value = null })
// problems grouped by what is missing, each group with its fix (lib/storyIssues)
const grouped = computed(() => groupIssues(story.value?.problems ?? []))
const LIB_PAGE: Partial<Record<Group['kind'], string>> = { set: '/sets', prop: '/props', action: '/actions', wardrobe: '/wardrobe', sound: '/sounds' }
const AI_PAGES = ['set', 'prop', 'action'] // these open their AI generator with the story's id (?ai=<id>)
const lines = (g: Group) => g.issues.map((i) => i.line).filter(Boolean).join(', ')
const addCastIds = ref<string[]>([])
const showCast = () => { const el = document.getElementById('cast'); if (el instanceof HTMLDetailsElement) el.open = true; goTo('cast') }
async function castAdded() { await refresh(); await checkStory() }
const at = (line: number | null) => (line ? `line ${line}` : 'story')
async function copyStoryFix() {
  const r = story.value
  if (!r) return
  try {
    await navigator.clipboard.writeText(fixPrompt([...r.problems, ...r.warnings], storyText.value))
    toast('Fix request copied: paste it into your AI, then paste its script into the story box', 'ok')
  } catch {
    toast('Could not copy to the clipboard', 'error')
  }
}

// ---- story.md (the voice is read from it: a changed story after recording means recording again) ----
const storyText = ref('')
const gutterEl = ref<HTMLElement | null>(null)
const storyLineCount = computed(() => storyText.value.split('\n').length)
const storySaved = ref('')
const storyDirty = computed(() => storyText.value !== storySaved.value)
watch(() => d.value?.story_md, (md) => {
  if (!storyDirty.value) storyText.value = storySaved.value = md ?? '' // never clobber unsaved edits on a live refresh
}, { immediate: true })
async function saveStory() {
  if (!storyDirty.value) return
  const body = storyText.value
  if (await act(() => api.saveStory(props.slug, props.part, body), 'story.md saved')) {
    storySaved.value = body
    story.value = null // an old check result no longer applies
  }
}
// Director Script offers the same story in a plain Text editor or the fullscreen Typewriter.
const directorOpen = ref(false)
const directorView = ref<'text' | 'painter'>('painter')
const stageOpen = ref(false)
const stageMenu = ref<HTMLDetailsElement>()
const painterCast = computed(() => (series.value?.cast ?? []).map((c) => ({ id: c.id, name: c.name, looks: Object.keys(c.looks ?? {}) })))
function openDirectorScript() {
  directorView.value = 'painter'
  directorOpen.value = true
}
function closeDirectorScript() {
  directorOpen.value = false
}
function onStoryKey(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    e.stopPropagation() // not the page-wide Ctrl+S, which saves upload.md
    saveStory()
  }
}

// ---- voice ----
const uploading = ref(false)
const exporting = ref(false)
async function uploadVoice(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // same file can be picked again
  if (!file) return
  const replace = has('voice.mp3')
  if (replace && !await confirm({ title: 'Replace voice.mp3?', body: 'The current recording is overwritten. Stages after it will need re-running.', confirm: 'Replace', danger: true })) return
  uploading.value = true
  try {
    if (await act(() => api.uploadVoice(props.slug, props.part, file, replace), 'voice.mp3 uploaded')) {
      refresh()
      await run([`run --stage import_check${replace ? ' --force' : ''}`])
    }
  } finally {
    uploading.value = false
  }
}

// ---- TTS voice: made line by line on the TTS server (the tts stage), the recording kept as voice-recorded.mp3 ----
async function setSource(source: 'recorded' | 'tts') {
  if (source === (tts.value ? 'tts' : 'recorded')) return
  const ok = await act(() => api.setVoiceSource(props.slug, props.part, source),
    source === 'tts' ? 'Voice: made with TTS from now on' : 'Voice: recorded from now on')
  if (ok) refresh()
}
const generate = () => run(['run --stage prep', 'run --stage tts', 'run --stage import_check', 'run --stage timing'])
const speakerName = (id: string | null) => (id ? (series.value?.cast.find((c) => c.id === id)?.name ?? id) : 'Narrator')
const pace = (x: number | null | undefined) => (x == null ? null : x < 1 ? 'slow' : 'fast')
const linePlayer = ref<HTMLAudioElement | null>(null)
const playingClip = ref<string | null>(null)
function stopLine() {
  linePlayer.value?.pause()
  linePlayer.value = null
  playingClip.value = null
}
function playLine(clip: string) {
  const again = playingClip.value === clip
  stopLine()
  if (again) return
  const a = new Audio(ttsClip(clip))
  a.onended = stopLine
  linePlayer.value = a
  playingClip.value = clip
  a.play().catch(() => {
    toast('Could not play that line: make the voice again', 'error')
    stopLine()
  })
}
onBeforeUnmount(stopLine)

// ---- what is on screen: each section shows up once it has something to do or show ----
const anyApproval = computed(() => APPROVALS.some((a) => approved(a.key) || has(a.file)))
const show = computed(() => ({
  video: sources.value.length > 0,
  review: has('stills-sheet.png'),
  approvals: anyApproval.value,
  qa: !!qa.value,
  upload: has('final.mp4') || approved('final'),
  posting: approved('final') || !!p.value?.posted.youtube || !!p.value?.posted.instagram,
}))
// ---- tabs: Story, Voice, Stills, Performance, Socials. The later ones show up once they have something in them ----
type Tab = 'story' | 'voice' | 'review' | 'performance' | 'publish'
const tabs = computed(() => [
  { id: 'story', label: 'Story' },
  { id: 'voice', label: 'Voice' },
  ...(show.value.review ? [{ id: 'review', label: 'Stills' }] : []),
  ...(show.value.video || show.value.qa ? [{ id: 'performance', label: 'Performance' }] : []),
  ...(show.value.upload || show.value.posting ? [{ id: 'publish', label: 'Socials' }] : []),
] as { id: Tab; label: string }[])
// the tab where the current step (lib/partSteps) happens
const STEP_TAB: Record<string, Tab> = { story: 'story', voice: 'voice', plan: 'story', stills: 'review', final: 'performance', post: 'publish' }
const stepTab = computed<Tab>(() => STEP_TAB[steps.value.find((x) => x.status !== 'done')?.key ?? 'post'])
const chosen = ref<Tab | null>(null)
const tab = computed<Tab>(() => {
  const want = chosen.value ?? stepTab.value
  return tabs.value.some((t) => t.id === want) ? want : 'story'
})
// every in-page link (#voice, #posting, ...) opens its tab, then scrolls to that section
const TAB_OF: Record<string, Tab> = { story: 'story', voice: 'voice', video: 'performance', review: 'review', qa: 'performance',
  sfx: 'review', upload: 'publish', posting: 'publish', publish: 'publish' }
const RAIL = ['approvals', 'run', 'disk', 'cast'] // always on screen: scroll only
const player = ref<InstanceType<typeof FloatingPlayer>>()
async function goTo(id: string) {
  if (!TAB_OF[id] && !RAIL.includes(id)) return
  if (TAB_OF[id]) chosen.value = TAB_OF[id]
  if (id === 'video') player.value?.show()
  await nextTick()
  document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' })
}
function onAnchor(e: MouseEvent) {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]')
  if (!a || !(TAB_OF[a.hash.slice(1)] || RAIL.includes(a.hash.slice(1)))) return
  e.preventDefault()
  goTo(a.hash.slice(1))
}
function onTabKey(e: KeyboardEvent) { // arrow keys move between tabs (WAI-ARIA tabs pattern)
  const k = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key]
  if (!k) return
  e.preventDefault()
  const ids = tabs.value.map((t) => t.id)
  const next = ids[(ids.indexOf(tab.value) + k + ids.length) % ids.length]
  chosen.value = next
  nextTick(() => document.getElementById(`tab-${next}`)?.focus())
}

// ---- approvals ----
const APPROVALS: { key: Approval; label: string; file: string }[] = [
  { key: 'stills', label: 'Stills', file: 'stills-sheet.png' },
  { key: 'final', label: 'Final', file: 'final.mp4' },
]
function approvalReason(a: (typeof APPROVALS)[number]): string | null {
  if (!has(a.file)) return `no ${a.file} yet`
  if (a.key === 'final' && stages.value.finish !== 'done') return 'finish not done yet'
  return busy.value
}
async function approve(a: (typeof APPROVALS)[number]) {
  if (a.key === 'stills') {
    const ok = await confirm({ title: 'Approve the stills?', body: 'Approvals are kept for good. Approving the stills lets the full video render start, which is the slow step: check every frame of the sheet first.', confirm: 'Approve stills' })
    if (!ok) return
  } else {
    const ok = await confirm({ title: 'Approve the final video?', body: 'Approvals are kept for good: only approve after watching final.mp4 to the end. Approving also deletes what only made it (frames, audio stems) to free space: changing the video later means rendering it again. final.mp4, voice and story are kept.', confirm: 'Approve final' })
    if (!ok) return
  }
  if (await act(() => api.approve(props.slug, props.part, a.key), `${a.label} approved`)) refresh()
}

// ---- reject: render a waiting item again (approvals are kept for good, so only before approving) ----
// every reject forces every step from the story on: nothing stale survives, whatever the hashes say
const FROM_STORY = ['prep', 'import_check', 'timing', 'shots', 'validate'].map((s) => `run --stage ${s} --force`)
const REDO: Record<Approval, { steps: string[]; body: string }> = {
  stills: { steps: [...FROM_STORY, 'render-stills'],
    body: 'Redoes every step from story.md and voice.mp3, plans the shots again, then renders a new stills sheet. Change the story, cast, sets or props first if something in it was wrong.' },
  final: { steps: [...FROM_STORY, 'render-stills', 'render --force', 'run --stage audio --force', 'run --stage finish --force'],
    body: 'Redoes every step from story.md and voice.mp3 (save the new story and upload the new voice first), renders new stills, deletes every frame and renders the whole video again, then the sound and final.mp4. This is the slow one.' },
}
async function reject(a: (typeof APPROVALS)[number]) {
  const ok = await confirm({ title: `Reject the ${a.label.toLowerCase()} and render again?`, body: REDO[a.key].body,
    confirm: 'Render again', danger: a.key === 'final' })
  if (ok) await run(REDO[a.key].steps)
}

// ---- media ----
// ?v: the file's modified time, so a re-rendered stills sheet or video is a new url, never a cached copy
const src = (rel: string) => {
  const v = d.value?.versions[rel]
  return media(props.slug, `${props.part}/${rel}`) + (v ? `?v=${v}` : '')
}
const sources = computed(() => [
  { key: 'final', label: 'Final', file: 'final.mp4' },
].filter((s) => has(s.file)).map((s) => ({ ...s, src: src(s.file) })))

// The QR opens a download response, so the phone uses its normal save/share flow.
// The QR service only renders the code; it never receives the video itself.
const mobileDownloadUrl = ref('')
const qrUrl = computed(() => `https://quickchart.io/qr?size=300&margin=2&text=${encodeURIComponent(mobileDownloadUrl.value)}`)
const showMobileQr = ref(false)
async function openMobileQr() {
  const result = await api.mobileDownloadUrl(props.slug, props.part).catch(() => null)
  mobileDownloadUrl.value = result?.url ?? `${window.location.origin}/api/download/${encodeURIComponent(props.slug)}/${encodeURIComponent(props.part)}/final.mp4`
  showMobileQr.value = true
}

async function exportPart() {
  if (exporting.value) return
  exporting.value = true
  try {
    const r = await act(() => api.exportPart(props.slug, props.part), 'Video exported')
    if (r) toast(`Saved to ${r.path}`, 'ok')
  } finally {
    exporting.value = false
  }
}

// ---- QA ----
type Check = { ok: boolean; value: unknown; want: unknown }
const qa = computed(() => d.value?.qa as { ok: boolean; checks: Record<string, Check>; warnings?: string[] } | null | undefined)
const lufs = computed(() => {
  const v = qa.value?.checks.loudness?.value
  return typeof v === 'number' ? v : null
})

// ---- background music: mood cues from the faces (background_music.score) ----
async function attachMusic() {
  const ok = await confirm({ title: 'Attach background music?', body: 'Picks calm, mysterious, funny or scary for each line from its faces and actions, replacing every @background-music line in story.md. The next run re-mixes the audio and reuses the rendered frames.', confirm: 'Attach music' })
  if (!ok) return
  const r = await act(() => api.attachBackgroundMusic(props.slug, props.part), 'Background music attached')
  if (r) refresh()
}

// ---- danger zone ----
const cleanReason = computed(() =>
  !has('final.mp4') || stages.value.finish !== 'done' ? 'finish not done yet: frames are still needed'
    : !d.value?.frames_bytes ? 'no frames to clean' : busy.value)
async function clean() {
  const ok = await confirm({ title: 'Delete the frames?', body: `Frees ${bytes(d.value!.frames_bytes)}. final.mp4 is kept; re-rendering needs the frames again.`, confirm: 'Delete frames', danger: true })
  if (ok && (await act(() => api.cleanFrames(props.slug, props.part), 'Frames deleted'))) refresh()
}

async function deletePart() {
  const posted = p.value?.posted.youtube || p.value?.posted.instagram
  const ok = await confirm({
    title: `Delete part ${p.value?.number}: ${p.value?.title}?`,
    body: `Deletes the whole part folder for good: story.md, voice.mp3, every video and the frames `
      + `(${bytes(d.value!.part_bytes)}). Other parts keep their numbers.${posted ? ' It is marked posted: the posted links are lost too.' : ''}`,
    confirm: 'Delete part', danger: true,
  })
  if (ok && (await act(() => api.deletePart(props.slug, props.part), `Part ${p.value?.number} deleted`))) router.push(`/series/${props.slug}`)
}

// ---- shared-element expand from the part card (FLIP: transforms only) + #section deep links ----
const header = ref<HTMLElement>()
watch(header, (el) => {
  const from = expandFrom.rect
  if (!el || !from || expandFrom.key !== `${props.slug}/${props.part}`) return
  expandFrom.rect = null
  if (reducedMotion()) return
  const to = el.getBoundingClientRect()
  animate(el, { x: [from.left - to.left, 0], y: [from.top - to.top, 0], scaleX: [from.width / to.width, 1], scaleY: [from.height / to.height, 1] }, SPRING)
})
watch(data, (v, old) => {
  if (v && !old && route.hash) goTo(route.hash.slice(1))
})
watch(() => props.part, () => { chosen.value = null })
</script>

<template>
  <ErrorCard v-if="error" :message="error" @retry="reload" />

  <div v-else-if="loading" class="space-y-6" aria-busy="true" aria-label="Loading part">
    <div class="skeleton h-44" />
    <div class="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)_19rem]"><div class="skeleton h-[720px]" /><div class="skeleton h-[720px]" /><div class="skeleton h-[720px]" /></div>
  </div>

  <div v-else-if="d && p && series" class="space-y-6" @click="onAnchor">
    <RouterLink :to="`/series/${slug}`" class="btn btn-secondary"><ArrowLeft :size="16" aria-hidden="true" /> {{ series.title }}</RouterLink>

    <!-- header: series: part, and what is running now -->
    <div ref="header" class="origin-top-left">
      <div class="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div class="min-w-0 flex-1">
          <h1 class="font-display text-4xl leading-[1.1] font-normal tracking-tight text-balance sm:text-5xl">{{ p.title || `Part ${p.number}` }}</h1>
          <p class="colhead mt-2">Part {{ String(p.number).padStart(2, '0') }} · {{ series.title }}</p>
        </div>
        <button v-if="approved('final') && has('final.mp4')" type="button" class="btn btn-primary" :disabled="exporting" @click="exportPart">
          <Download :size="16" aria-hidden="true" /> {{ exporting ? 'Exporting…' : 'Export' }}
        </button>
      </div>
      <p class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted" role="status" aria-live="polite">
        <span class="flex items-center gap-2">
          <span class="size-2 shrink-0 rounded-full" :class="busy ? 'pulse bg-blue' : failedStage ? 'bg-red' : 'bg-faint'" aria-hidden="true" />
          {{ busy ?? (failedStage ? `${failedStage.stage} failed` : 'No job running') }}
        </span>
        <span class="flex items-center gap-1.5" title="Whole part on disk, of which frames"><HardDrive :size="14" aria-hidden="true" /> <span class="num">{{ bytes(d.part_bytes) }}</span> · frames {{ bytes(d.frames_bytes) }}</span>
      </p>
      <PartStepper class="mt-6" :steps="steps" />
      <!-- the one thing to do next (lib/partNext): under the stepper, so the strip and its next move read as one -->
      <div class="tile mt-4 flex items-start gap-3 p-5" role="status" aria-live="polite">
        <CircleCheck v-if="next.kind === 'done'" :size="20" class="mt-0.5 shrink-0 text-green-ink" aria-hidden="true" />
        <CircleX v-else-if="failedStage && next.kind === 'run'" :size="20" class="mt-0.5 shrink-0 text-red-ink" aria-hidden="true" />
        <span v-else class="mt-1.5 size-2.5 shrink-0 rounded-full" :class="next.kind === 'wait' ? 'pulse bg-blue' : 'bg-amber'" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-ink">{{ next.text }}</p>
          <details v-if="next.kind === 'run'" class="mt-2 text-xs text-muted">
            <summary class="cursor-pointer">Show the {{ next.steps.length }} step{{ next.steps.length === 1 ? '' : 's' }}</summary>
            <ol class="mt-1 list-decimal space-y-0.5 pl-5"><li v-for="s in next.steps" :key="s">{{ stepName(s) }}</li></ol>
          </details>
          <div class="mt-3 flex flex-wrap gap-2 whitespace-nowrap">
            <button v-if="next.kind === 'run'" class="btn btn-primary" @click="run(next.steps)">
              <Play :size="16" aria-hidden="true" /> {{ failedStage ? 'Run again' : 'Run' }}
            </button>
            <template v-else-if="next.kind === 'voice'">
              <label class="btn btn-primary" :class="{ 'pointer-events-none opacity-50': uploading }">
                <Upload :size="16" aria-hidden="true" /> {{ uploading ? 'Uploading…' : 'Upload mp3' }}
                <input type="file" accept=".mp3,audio/mpeg" class="sr-only" :disabled="uploading" @change="uploadVoice" />
              </label>
              <button v-if="d?.tts_script" type="button" class="btn btn-secondary" @click="copyTts">
                <Copy :size="14" aria-hidden="true" /> Copy TTS script
              </button>
            </template>
            <RouterLink v-else-if="next.kind === 'cast'" :to="`/series/${slug}`" class="btn btn-primary">
              Go to the cast <ArrowRight :size="16" aria-hidden="true" />
            </RouterLink>
            <template v-else-if="next.kind === 'approve'">
              <button v-if="next.approval === 'stills'" class="btn btn-secondary" @click="zoom(src('stills-sheet.png'), 'Stills sheet')">
                View stills sheet
              </button>
              <a v-else href="#video" class="btn btn-secondary">Watch <ArrowRight :size="16" aria-hidden="true" /></a>
              <button class="btn btn-primary" @click="approve(approvalOf(next.approval))">
                <Check :size="16" aria-hidden="true" /> Approve {{ approvalOf(next.approval).label.toLowerCase() }}
              </button>
              <button class="btn btn-secondary text-red-ink" @click="reject(approvalOf(next.approval))">
                <RefreshCw :size="16" aria-hidden="true" /> Reject and render again
              </button>
            </template>
            <a v-else-if="next.kind === 'post'" href="#posting" class="btn btn-primary">Add the links <ArrowRight :size="16" aria-hidden="true" /></a>
          </div>
        </div>
      </div>
    </div>

    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <!-- middle: tabs -->
      <div class="order-1 min-w-0 space-y-6">
    <div class="sticky top-0 z-10 flex items-center border-b border-rule bg-page/90 backdrop-blur-md">
     <div class="flex min-w-0 flex-1 gap-1 overflow-x-auto" role="tablist" aria-label="Part sections">
      <button v-for="t in tabs" :id="`tab-${t.id}`" :key="t.id" type="button" role="tab" :aria-selected="tab === t.id" :aria-controls="`panel-${t.id}`"
        :tabindex="tab === t.id ? 0 : -1" class="relative shrink-0 px-4 py-3 text-sm font-semibold"
        :class="tab === t.id ? 'text-ink' : 'text-muted hover:text-ink'" @click="goTo(t.id)" @keydown="onTabKey">
        <motion.span v-if="tab === t.id" layout-id="part-tab-pill" class="absolute inset-x-2 -bottom-px h-[3px] rounded-t-sm bg-ink"
          :transition="SPRING" aria-hidden="true" />
        <span class="relative">{{ t.label }}</span>
        <template v-if="t.id === stepTab && tab !== t.id"><span class="relative ml-1.5 inline-block size-2 rounded-full bg-amber align-middle" aria-hidden="true" /><span class="sr-only"> (current step)</span></template>
      </button>
     </div>
     <!-- force-run one step -->
     <details ref="stageMenu" class="relative shrink-0" @keydown.esc="stageMenu!.open = false">
       <summary class="btn btn-secondary size-9 cursor-pointer list-none justify-center p-0" aria-label="Pipeline stages (re-run one)" title="Pipeline stages (re-run one)"><Ellipsis :size="16" aria-hidden="true" /></summary>
       <div class="absolute right-0 z-20 mt-2 w-max max-w-[min(32rem,80vw)]">
         <StageChips :stages="stages" :errors="errors" menu :disabled="busy" @rerun="(st: string) => { stageMenu!.open = false; rerun(st) }" />
       </div>
     </details>
    </div>

    <div v-show="tab === 'story'" id="panel-story" role="tabpanel" aria-labelledby="tab-story" class="space-y-6">
      <StoryTips />
      <section id="story" class="raised min-w-0 p-6">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="font-display text-lg font-semibold">Story</h3>
          <span class="text-xs text-muted">story.md</span>
          <span v-if="storyDirty" class="size-2.5 rounded-full bg-amber" title="Unsaved changes" aria-label="Unsaved changes" />
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" class="btn btn-secondary" :disabled="!series" @click="stageOpen = true"><Sparkles :size="16" aria-hidden="true" /> Stage with AI</button>
          <button type="button" class="btn btn-secondary" :disabled="!series" @click="openDirectorScript"><ExternalLink :size="16" aria-hidden="true" /> Director Script</button>
          <button type="button" class="btn" :class="storyDirty ? 'btn-primary' : 'btn-secondary'" :disabled="!storyDirty || !!busy" :title="busy ?? undefined" @click="saveStory"><Save :size="16" aria-hidden="true" /> Save</button>
          <button type="button" class="btn btn-secondary" :disabled="checking || storyDirty" :aria-describedby="storyDirty ? 'check-why' : undefined" @click="checkStory">
            <CircleCheck :size="16" aria-hidden="true" /> Check
          </button>
          <span v-if="storyDirty" id="check-why" class="text-xs text-muted">Save first: the check reads the saved file.</span>
        </div>
        <AddCastModal v-if="series" :open="addCastIds.length > 0" :slug="slug" :ids="addCastIds" :taken="series.cast.length"
          @close="addCastIds = []" @done="castAdded" />
        <AiStage v-if="series && p" :open="stageOpen" :slug="slug" :title="p.title ?? props.part" :story="storyText"
          @close="stageOpen = false" @apply="(md) => { storyText = md; toast('Staged script in the story box: Save, then Check', 'ok') }" />
        <p class="mt-1 text-xs text-muted">
          Ctrl+S saves. Later stages pick up the change on their next run.<template v-if="has('voice.mp3')"> The voice is already recorded: if the narration changes, record and upload it again.</template>
        </p>
        <div v-if="story" class="inset mt-4 p-4 text-sm" role="status" aria-label="Story check">
          <div class="flex flex-wrap items-center gap-2">
            <span class="chip" :class="story.ok ? 'chip-green' : 'chip-red'">
              {{ story.ok ? 'story ready' : `${story.problems.length} problem${story.problems.length === 1 ? '' : 's'}` }}
            </span>
            <span class="text-muted">{{ story.words }} words · about {{ story.seconds }} s of video</span>
            <button v-if="story.problems.length || story.warnings.length" class="btn btn-secondary ml-auto" title="A prompt with every issue and the story, for your AI" @click="copyStoryFix">
              <Copy :size="16" aria-hidden="true" /> Copy fix request</button>
            <button class="btn btn-secondary" :class="!(story.problems.length || story.warnings.length) && 'ml-auto'" @click="story = null">Close</button>
          </div>
          <ul v-if="grouped.groups.length" class="mt-3 space-y-2" aria-label="Missing items">
            <li v-for="g in grouped.groups" :key="g.kind + (g.owner ?? '')" class="rounded-md border border-rule p-3">
              <div class="flex flex-wrap items-center gap-2">
                <CircleX :size="16" class="shrink-0 text-red-ink" aria-label="problem" />
                <p class="font-semibold">{{ KIND_LABEL[g.kind] }}<template v-if="g.owner"> for {{ g.owner }}</template></p>
                <span class="num text-xs text-muted">{{ lines(g) ? `line ${lines(g)}` : '' }}</span>
                <button v-if="g.kind === 'cast'" class="btn btn-primary ml-auto" @click="addCastIds = g.ids">
                  <Plus :size="16" aria-hidden="true" /> Add {{ g.ids.length }} character{{ g.ids.length === 1 ? '' : 's' }}</button>
                <button v-else-if="g.kind === 'unapproved'" class="btn btn-secondary ml-auto" @click="showCast">Go to the cast</button>
                <RouterLink v-else-if="g.kind === 'look' && g.owner" class="btn btn-secondary ml-auto"
                  :to="{ path: `/series/${slug}/cast/${g.owner}`, query: { back: route.fullPath } }">Add looks to {{ g.owner }}</RouterLink>
                <a v-else-if="LIB_PAGE[g.kind] && !AI_PAGES.includes(g.kind)" :href="LIB_PAGE[g.kind]" target="_blank" rel="noopener" class="btn btn-secondary ml-auto">
                  Open {{ LIB_PAGE[g.kind]!.slice(1) }} <ExternalLink :size="14" aria-hidden="true" /></a>
              </div>
              <div class="mt-2 flex flex-wrap gap-2">
                <template v-for="id in g.ids" :key="id">
                  <a v-if="AI_PAGES.includes(g.kind)" :href="`${LIB_PAGE[g.kind]}?ai=${encodeURIComponent(id)}`" target="_blank" rel="noopener"
                    class="btn btn-secondary" :title="`Opens the ${g.kind} generator in a new tab, id ${id}`">
                    <Sparkles :size="14" aria-hidden="true" /> Make <code>{{ id }}</code> with AI</a>
                  <code v-else class="chip">{{ id }}</code>
                </template>
              </div>
            </li>
            <li v-if="grouped.groups.some((g) => AI_PAGES.includes(g.kind) || g.kind === 'look' || g.kind === 'unapproved')" class="flex justify-end">
              <button class="btn btn-secondary" :disabled="checking" @click="checkStory"><CircleCheck :size="16" aria-hidden="true" /> Check again</button>
            </li>
          </ul>
          <ul v-if="grouped.rest.length || story.warnings.length" class="mt-3 space-y-1.5">
            <li v-for="(x, i) in grouped.rest" :key="`p${i}`" class="flex items-start gap-2">
              <CircleX :size="16" class="mt-0.5 shrink-0 text-red-ink" aria-label="problem" />
              <div class="min-w-0 flex-1">
                <p><span class="num font-semibold">{{ at(x.line) }}</span> {{ x.message }}</p>
                <IssueFix v-if="x.line" v-model="storyText" :line="x.line" />
              </div>
            </li>
            <li v-for="(x, i) in story.warnings" :key="`w${i}`" class="flex items-start gap-2">
              <CircleAlert :size="16" class="mt-0.5 shrink-0 text-amber-ink" aria-label="warning" />
              <div class="min-w-0 flex-1">
                <p><span class="num font-semibold">{{ at(x.line) }}</span> {{ x.message }}</p>
                <IssueFix v-if="x.line" v-model="storyText" :line="x.line" />
              </div>
            </li>
          </ul>
        </div>
      </section>
      <!-- the series cast, editable from every part: add, edit or remove a character at any point -->
    </div>
    <!-- Director Script: both editing modes occupy the full viewport and share storyText. -->
    <StoryPainter v-if="directorOpen && directorView === 'painter'" v-model="storyText" :cast="painterCast" @keydown="onStoryKey" @close="closeDirectorScript">
      <template #actions>
        <div class="inline-flex rounded-md border border-rule p-0.5" role="group" aria-label="Director Script view">
          <button v-for="v in (['text', 'painter'] as const)" :key="v" type="button" class="rounded px-3 py-1 text-sm font-semibold"
            :class="directorView === v ? 'bg-ink text-panel' : 'text-muted hover:text-ink'" :aria-pressed="directorView === v" @click="directorView = v">
            {{ v === 'text' ? 'Text' : 'Typewriter' }}</button>
        </div>
        <span v-if="storyDirty" class="size-2.5 rounded-full bg-amber" title="Unsaved changes" aria-label="Unsaved changes" />
        <button class="btn btn-primary" :disabled="!storyDirty || !!busy" :title="busy ?? undefined" @click="saveStory"><Save :size="16" aria-hidden="true" /> Save</button>
      </template>
    </StoryPainter>
    <Teleport to="body">
      <div v-if="directorOpen && directorView === 'text'" class="fixed inset-0 z-50 flex flex-col gap-3 bg-page p-4 sm:p-6" role="dialog" aria-modal="true" aria-label="Director Script"
        @keydown.esc="closeDirectorScript">
        <header class="flex flex-wrap items-center gap-3">
          <h2 class="font-display text-2xl font-semibold">Director Script</h2>
          <div class="inline-flex rounded-md border border-rule p-0.5" role="group" aria-label="Director Script view">
            <button v-for="v in (['text', 'painter'] as const)" :key="v" type="button" class="rounded px-3 py-1 text-sm font-semibold"
              :class="directorView === v ? 'bg-ink text-panel' : 'text-muted hover:text-ink'" :aria-pressed="directorView === v" @click="directorView = v">
              {{ v === 'text' ? 'Text' : 'Typewriter' }}</button>
          </div>
          <div class="ml-auto flex items-center gap-2">
            <span v-if="storyDirty" class="size-2.5 rounded-full bg-amber" title="Unsaved changes" aria-label="Unsaved changes" />
            <button class="btn btn-primary" :disabled="!storyDirty || !!busy" :title="busy ?? undefined" @click="saveStory"><Save :size="16" aria-hidden="true" /> Save</button>
            <button type="button" class="btn btn-secondary" @click="closeDirectorScript"><X :size="16" aria-hidden="true" /> Close</button>
          </div>
        </header>
        <label class="sr-only" for="director-story-md">story.md</label>
        <div class="paper inset flex min-h-0 flex-1 overflow-hidden focus-within:border-blue">
          <div ref="gutterEl" class="select-none overflow-hidden py-5 pl-3 pr-2 text-right font-mono text-sm leading-7 text-muted" aria-hidden="true">
            <div v-for="n in storyLineCount" :key="n">{{ n }}</div>
          </div>
          <textarea id="director-story-md" v-model="storyText" wrap="off" class="min-h-0 flex-1 resize-none overflow-auto bg-transparent py-5 pr-5 pl-2 font-mono text-sm leading-7 outline-none"
            spellcheck="true" @keydown="onStoryKey" @scroll="gutterEl && (gutterEl.scrollTop = ($event.target as HTMLTextAreaElement).scrollTop)" />
        </div>
      </div>
    </Teleport>

    <div v-show="tab === 'voice'" id="panel-voice" role="tabpanel" aria-labelledby="tab-voice">
      <section id="voice" :class="{ 'next-target': focus === 'voice' }" class="raised p-6">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="font-display text-lg font-semibold">Voice</h3>
          <span class="text-xs text-muted">{{ has('voice.mp3') ? `voice.mp3 · ${d?.voice_duration?.toFixed(1) ?? '?'} s` : 'no voice.mp3 yet' }}</span>
          <div class="ml-auto inline-flex rounded-md border border-rule p-0.5" role="group" aria-label="Where the voice comes from">
            <button v-for="v in (['recorded', 'tts'] as const)" :key="v" type="button" class="rounded px-3 py-1 text-sm font-semibold"
              :class="(tts ? 'tts' : 'recorded') === v ? 'bg-ink text-panel' : 'text-muted hover:text-ink'" :aria-pressed="(tts ? 'tts' : 'recorded') === v"
              :disabled="!!busy" :title="busy ?? undefined" @click="setSource(v)">
              {{ v === 'tts' ? 'TTS' : 'Recorded' }}</button>
          </div>
          <button v-if="tts" type="button" class="btn btn-primary" :disabled="!!busy" :title="busy ?? undefined" @click="generate">
            <AudioLines :size="16" aria-hidden="true" /> {{ has('voice.mp3') && d?.tts_lines ? 'Make voice again' : 'Make voice' }}
          </button>
          <label v-else class="btn btn-secondary" :class="{ 'pointer-events-none opacity-50': !!busy || uploading }" :title="busy ?? undefined">
            <Upload :size="16" aria-hidden="true" /> {{ uploading ? 'Uploading…' : has('voice.mp3') ? 'Replace' : 'Upload mp3' }}
            <input type="file" accept=".mp3,audio/mpeg" class="sr-only" :disabled="!!busy || uploading" @change="uploadVoice" />
          </label>
        </div>
        <audio v-if="has('voice.mp3')" :key="d?.voice_duration ?? 0" :src="src('voice.mp3')" controls class="mt-4 w-full" />
        <p v-if="tts" class="mt-1 text-xs text-muted">
          Made line by line on the TTS server: the narrator's voice and each cast member's own (series page and cast editor).
          Only changed lines are made again; the voice check and timing run after.<template v-if="has('voice-recorded.mp3')"> Your recording is kept as voice-recorded.mp3.</template>
        </p>
        <p v-else class="mt-1 text-xs text-muted">An import check runs after each upload.<template v-if="d?.tts_lines"> voice.mp3 is still the TTS voice: upload a recording to replace it.</template></p>

        <div v-if="tts && d?.tts_lines?.length" class="mt-4">
          <h4 class="text-sm font-semibold">Lines <span class="num font-normal text-muted">{{ d.tts_lines.length }}</span></h4>
          <ol class="inset mt-2 max-h-96 divide-y divide-rule overflow-auto rounded-md">
            <li v-for="l in d.tts_lines" :key="`${l.line}-${l.clip}`" class="flex items-start gap-3 px-3 py-2">
              <button type="button" class="btn btn-secondary size-8 shrink-0 justify-center p-0" :aria-pressed="playingClip === l.clip"
                :aria-label="`${playingClip === l.clip ? 'Stop' : 'Play'} line ${l.line}`" @click="playLine(l.clip)">
                <component :is="playingClip === l.clip ? Pause : Play" :size="14" aria-hidden="true" />
              </button>
              <div class="min-w-0 flex-1">
                <p class="text-sm text-ink">{{ l.text }}</p>
                <p class="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted">
                  <span class="font-semibold" :class="l.speaker ? 'text-ink' : ''">{{ speakerName(l.speaker) }}</span>
                  <span>{{ l.voice }} · {{ l.speed }}×</span>
                  <span v-if="l.pause != null">@pause {{ l.pause }} s</span>
                  <span v-if="pace(l.pace)">@pace {{ pace(l.pace) }}</span>
                  <span class="num">line {{ l.line }} · {{ l.start.toFixed(1) }} s</span>
                </p>
              </div>
            </li>
          </ol>
        </div>

        <div class="mt-4">
          <div class="flex items-center gap-2">
            <h4 class="text-sm font-semibold">TTS script</h4>
            <span class="text-xs text-muted">{{ tts ? 'script-for-tts.txt: what the voice reads, speakers left out' : 'script-for-tts.txt: paste it into freetts.ai, word for word' }}</span>
            <button v-if="d?.tts_script" type="button" class="btn btn-secondary ml-auto" @click="copyTts"><Copy :size="14" aria-hidden="true" /> Copy</button>
          </div>
          <pre v-if="d?.tts_script" class="inset mt-2 max-h-80 overflow-auto rounded-md p-4 font-mono text-xs leading-5 whitespace-pre-wrap text-ink">{{ d.tts_script }}</pre>
          <p v-else class="mt-1 text-xs text-muted">None yet: running the story step (prep) writes it from story.md.</p>
        </div>
      </section>
    </div>

    <div v-show="tab === 'review'" id="panel-review" role="tabpanel" aria-labelledby="tab-review" class="space-y-6">
      <!-- @sfx suggestions: from the stills on, until the final is approved -->
      <SfxSuggestions v-if="has('stills-sheet.png') && !approved('final')" :slug="slug" :part="part" :story-md="d?.story_md" :busy="busy" @changed="refresh" />

      <!-- background music: one click scores the story with the four moods -->
      <section v-if="d?.story_md && !approved('final')" class="raised flex flex-wrap items-center gap-3 p-6" aria-labelledby="music-title">
        <span class="min-w-0 flex-1">
          <h3 id="music-title" class="font-display text-lg font-semibold">Background music</h3>
          <span class="text-sm text-muted">Calm, mysterious, funny or scary, picked line by line. Edit the <code>@background-music</code> lines after if a pick is off.</span>
        </span>
        <button type="button" class="btn btn-primary" :disabled="!!busy" :title="busy ?? undefined" @click="attachMusic"><Music :size="14" aria-hidden="true" /> Attach Background Music</button>
      </section>

      <!-- light table: the stills sheet -->
      <section v-if="show.review" id="review" :class="{ 'next-target': focus === 'review' }" class="raised p-6">
        <h3 class="font-display text-lg font-semibold">Light table</h3>
        <p class="text-sm text-muted">Click a sheet to zoom.</p>
        <div class="lighttable inset mt-4 p-8">
          <div class="flex flex-wrap items-start gap-6">
            <figure v-for="sh in [{ f: 'stills-sheet.png', t: 'Stills sheet', url: has('stills-sheet.png') ? src('stills-sheet.png') : null }]"
              :key="sh.f" class="w-60">
              <button v-if="sh.url" class="block w-full cursor-zoom-in rounded-md bg-white p-2 shadow-[var(--shadow-sheet)] transition-transform hover:-translate-y-1"
                :aria-label="`Zoom ${sh.t}`" @click="zoom(sh.url!, sh.t)">
                <img :src="sh.url" :alt="sh.t" loading="lazy" class="w-full rounded-sm" />
              </button>
              <div v-else class="grid h-40 place-items-center rounded-md border-2 border-dashed border-rule-strong text-sm text-muted">not rendered yet</div>
              <figcaption class="mt-2 text-center text-sm font-semibold">{{ sh.t }}</figcaption>
            </figure>
          </div>
        </div>
      </section>
    </div>

    <div v-show="tab === 'performance'" id="panel-performance" role="tabpanel" aria-labelledby="tab-performance" class="space-y-6">
          <!-- QA -->
          <section v-if="show.qa" id="qa" class="raised p-6">
            <div class="flex items-center gap-3">
              <h3 class="font-display text-lg font-semibold">QA</h3>
              <span v-if="qa" class="chip" :class="qa.ok ? 'chip-green' : 'chip-red'">{{ qa.ok ? 'all checks pass' : 'checks failed' }}</span>
            </div>
            <div v-if="qa" class="mt-4 grid items-center gap-6 lg:grid-cols-[1fr_260px]">
              <ul class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <li v-for="(c, name) in qa.checks" :key="name" class="flex items-start gap-2">
                  <CircleCheck v-if="c.ok" :size="18" class="mt-px shrink-0 text-green-ink" aria-label="pass" />
                  <CircleX v-else :size="18" class="mt-px shrink-0 text-red-ink" aria-label="fail" />
                  <span class="min-w-0">
                    <span class="font-semibold">{{ label(String(name)) }}</span>
                    <span class="block text-xs text-muted">{{ c.value }} · want {{ c.want }}</span>
                  </span>
                </li>
              </ul>
              <VuMeter v-if="lufs !== null" :lufs="lufs" />
            </div>
            <ul v-if="qa?.warnings?.length" class="mt-4 space-y-1.5 text-sm">
              <li v-for="(w, i) in qa.warnings" :key="i" class="flex items-start gap-2">
                <CircleAlert :size="16" class="mt-0.5 shrink-0 text-amber-ink" aria-label="warning" />
                <span>{{ w }}</span>
              </li>
            </ul>
          </section>
    </div>

    <div v-show="tab === 'publish'" id="panel-publish" role="tabpanel" aria-labelledby="tab-publish"
      class="grid items-start gap-6" :class="show.upload && show.posting && 'xl:grid-cols-2'">
      <PartCaptions v-if="show.upload" :slug="slug" :part="part" :detail="d!" :series="series" />

      <!-- posting -->
      <section v-if="show.posting" id="posting" :class="{ 'next-target': focus === 'posting' }" class="grid gap-6 sm:grid-cols-2">
        <PartPosting :slug="slug" :part="part" :posted="p.posted" :has-final="has('final.mp4')" @posted="refresh" @qr="openMobileQr" />
      </section>
    </div>
      </div>

      <!-- right: approvals, then the quiet tools (cast, redo, danger) -->
      <aside class="order-2 min-w-0 space-y-6">
          <!-- approvals -->
          <section v-if="show.approvals" id="approvals" :class="{ 'next-target': focus === 'approvals' }" class="raised p-6">
            <h3 class="font-display text-lg font-semibold">Approvals</h3>
            <div class="mt-4 flex flex-wrap gap-x-8 gap-y-4">
              <div v-for="a in APPROVALS" :key="a.key">
                <Switch v-if="approved(a.key)" :on="true" :label="a.label" :reason="null" @request="approve(a)" />
                <p v-else class="text-sm font-semibold text-muted">{{ a.label }}: not approved</p>
                <p class="mt-1 text-xs text-muted">
                  {{ approved(a.key) ? shortDate(p.approvals[a.key].approved_at) : approvalReason(a) ?? 'ready: approve it in the Next step card at the top' }}
                </p>
              </div>
            </div>
          </section>
      <details id="cast" class="raised p-6">
        <summary class="cursor-pointer list-none font-display text-lg font-semibold">Cast <span class="num text-xs font-normal text-muted">{{ series.cast.length }}</span></summary>
        <div class="mt-4"><CastPanel v-if="data" compact :series="series" :renders="data[1].cast" @changed="refresh" /></div>
      </details>
      <!-- run controls -->
      <details id="run" class="raised p-6">
        <summary class="cursor-pointer list-none font-display text-lg font-semibold">Redo a step <span class="text-xs font-normal text-muted">by hand</span></summary>
        <p class="mt-1 text-xs text-muted">The Next step card runs these for you; use them to redo one step yourself.</p>
        <div class="mt-4 grid gap-3">
          <div v-for="c in [{ cmd: 'render-stills', label: 'Render stills' }, { cmd: 'cast-sheet', label: 'Render whole cast' }]"
            :key="c.cmd" class="flex flex-col">
            <button type="button" class="btn btn-secondary justify-center" :disabled="!!why(c.cmd)" :title="why(c.cmd) ?? undefined"
              @click="run([c.cmd])">{{ c.label }}</button>
            <span v-if="why(c.cmd)" class="mt-1 text-xs text-muted">{{ why(c.cmd) }}</span>
          </div>
          <div class="flex flex-col">
            <div class="flex gap-2">
              <button class="btn btn-secondary flex-1 justify-center" :disabled="!!why('render')" :title="why('render') ?? undefined"
                @click="run([`render --workers ${workers}`])">Full render</button>
              <div class="inset flex items-center px-1" role="group" aria-label="Render workers">
                <button class="grid size-7 place-items-center rounded-sm hover:bg-panel disabled:opacity-40" aria-label="Fewer workers"
                  :disabled="workers <= 1" @click="workers--"><Minus :size="14" aria-hidden="true" /></button>
                <span class="num w-5 text-center" role="status" :aria-label="`${workers} workers`">{{ workers }}</span>
                <button class="grid size-7 place-items-center rounded-sm hover:bg-panel disabled:opacity-40" aria-label="More workers"
                  :disabled="workers >= 16" @click="workers++"><Plus :size="14" aria-hidden="true" /></button>
              </div>
            </div>
            <span class="mt-1 text-xs text-muted">{{ why('render') ?? `${workers} parallel browser${workers > 1 ? 's' : ''}` }}</span>
          </div>
        </div>
      </details>

      <!-- disk + danger zone -->
      <details id="disk" class="raised p-6">
        <summary class="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-red-ink"><HardDrive :size="16" aria-hidden="true" /> Danger zone</summary>
        <div class="mt-3 rounded-md border tint-red p-4">
          <p class="text-xs text-muted">Delete frames/ once final.mp4 is finished. Frees {{ bytes(d.frames_bytes) }}.</p>
          <button class="btn btn-secondary mt-3 text-red-ink" :disabled="!!cleanReason" :title="cleanReason ?? undefined" @click="clean">
            <Trash2 :size="16" aria-hidden="true" /> Clean frames
          </button>
          <p v-if="cleanReason" class="mt-1 text-xs text-muted">{{ cleanReason }}</p>
          <div class="mt-4 border-t border-red/30 pt-4">
            <p class="text-xs text-muted">Delete this part: story, voice, videos, everything. Cannot be undone.</p>
            <button class="btn btn-secondary mt-3 text-red-ink" :disabled="!!busy" :title="busy ?? undefined" @click="deletePart">
              <Trash2 :size="16" aria-hidden="true" /> Delete part
            </button>
          </div>
        </div>
      </details>
      </aside>
    </div>

    <div v-if="showMobileQr" class="fixed inset-0 z-50 grid place-items-center bg-[var(--scrim)] p-4" role="dialog" aria-modal="true" aria-labelledby="mobile-qr-title" @click.self="showMobileQr = false">
      <section class="raised relative w-full max-w-sm p-6 text-center">
        <button type="button" class="round-btn absolute top-3 right-3" aria-label="Close QR code" @click="showMobileQr = false"><X :size="18" /></button>
        <h2 id="mobile-qr-title" class="font-display text-xl font-semibold">Download on your phone</h2>
        <p class="mt-2 text-sm text-muted">Scan with your phone camera. The video will download as an MP4; choose Files or Save Video when prompted.</p>
        <img :src="qrUrl" alt="QR code to download the final Instagram video" class="mx-auto mt-5 size-64 rounded-md bg-white p-2" />
        <a :href="mobileDownloadUrl" class="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-blue-ink hover:underline"><Download :size="16" /> Open download link</a>
        <p class="mt-3 text-xs text-muted">Your phone must be on the same network as this computer.</p>
      </section>
    </div>
    <FloatingPlayer v-if="show.video" ref="player" :sources="sources" :wide="wide" />
  </div>
</template>

<style scoped>
/* a lightbox: the glow is the sheet colour brightening toward the centre */
.lighttable { background: radial-gradient(ellipse at 50% 40%, color-mix(in oklab, var(--color-panel) 70%, #fff8e6) 0%, var(--color-well) 75%); }
.paper {
  field-sizing: content; /* autosize, native */
  background-color: var(--color-panel);
  background-image: repeating-linear-gradient(transparent 0 27px, var(--color-rule) 27px 28px);
  background-position: 0 19px;
}
button:disabled { cursor: not-allowed; opacity: 0.55; }
.next-target { outline: 2px solid var(--color-amber); outline-offset: 4px; scroll-margin-top: 1.5rem; }
:where(section[id], div[id]) { scroll-margin-top: 4.5rem; }
</style>
