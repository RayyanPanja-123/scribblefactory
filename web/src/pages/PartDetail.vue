<script setup lang="ts">
import { ArrowLeft, ArrowRight, AudioLines, Check, ChevronDown, ChevronUp,CircleAlert, CircleCheck, CircleX, Copy, Download, ExternalLink, HardDrive, Mic, Minus, Music, Pause, Play, Plus, RefreshCw, RotateCcw, Save, Sparkles, Trash2, Upload, Wrench, X } from 'lucide-vue-next'
import { animate } from 'motion-v'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, media, ttsClip, type Approval, type StoryCheck } from '../api/client'
import PartCaptions from '../components/PartCaptions.vue'
import PartPosting from '../components/PartPosting.vue'
import SfxSuggestions from '../components/SfxSuggestions.vue'
import AddCastModal from '../components/AddCastModal.vue'
import RecordVoice from '../components/RecordVoice.vue'
import AiStage from '../components/AiStage.vue'
import CastPanel from '../components/CastPanel.vue'
import FilmEditor from '../components/FilmEditor.vue'
import ErrorCard from '../components/ErrorCard.vue'
import IssueFix from '../components/IssueFix.vue'
import StageChips from '../components/StageChips.vue'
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
  const st = Object.keys(stages.value).find((k) => stages.value[k] === 'failed' && (k !== 'tts' || tts.value)) // an old tts failure means nothing on a recorded part
  return st ? { stage: st, error: errors.value[st] } : null
})
// the voice approval also counts as given when anything after it is (parts made before this gate existed)
const gates = computed(() => {
  const posted = !!(p.value?.posted.youtube || p.value?.posted.instagram)
  return { voice: approved('voice') || approved('stills') || approved('final') || posted, stills: approved('stills'), final: approved('final') }
})
const state = computed<PartState>(() => ({
  stages: stages.value as never,
  approvals: gates.value,
  files: { voice: has('voice.mp3'), stillsSheet: has('stills-sheet.png') },
  tts: tts.value,
  castApproved: !unapprovedCast.value.length,
  busy: busy.value,
  failed: failedStage.value,
  posted: { youtube: !!p.value?.posted.youtube, instagram: !!p.value?.posted.instagram },
}))
const next = computed(() => partNext(state.value))
const steps = computed(() => partSteps(state.value))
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
    const r = await act(() => api.checkStory(props.slug, props.part), 'Story validated')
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
const LIB_PAGE: Partial<Record<Group['kind'], string>> = { set: '/sets', prop: '/props', item: '/objects', action: '/actions', wardrobe: '/wardrobe', sound: '/sounds' }
const AI_PAGES = ['set', 'prop', 'action'] // these open their AI generator with the story's id (?ai=<id>)
const lines = (g: Group) => g.issues.map((i) => i.line).filter(Boolean).join(', ')
const addCastIds = ref<string[]>([])
const showCast = () => { toolsOpen.value = true }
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
async function resetToStory() {
  const ok = await confirm({ title: 'Reset to the story?', body: 'Clears every step after the story (stages and approvals). Files and posted links stay; Run next redoes the pipeline from the story.', confirm: 'Reset', danger: true })
  if (ok) await act(() => api.resetToStory(props.slug, props.part), 'Reset to the story')
  await refresh()
}
// The story is edited inline (or staged with AI).
const stageOpen = ref(false)
// A script an AI handed over through the MCP: it goes in the story box unsaved, like Stage with AI.
async function useAiDraft() {
  const md = d.value?.ai_draft
  if (md == null) return
  storyText.value = md
  toast('AI script in the story box: Save, then run the Story Validator', 'ok')
  await api.dropAiDraft(props.slug, props.part).catch(() => null) // the text is in the box already
  await refresh()
}
async function dismissAiDraft() {
  await act(() => api.dropAiDraft(props.slug, props.part), 'AI script dismissed')
  await refresh()
}
const closePanel = () => { toolsOpen.value = false; linesOpen.value = false; story.value = null }
const toolsOpen = ref(false) // the full-size tools modal: cast, redo a step, sound, QA, disk (as tabs)
const toolTab = ref('cast')
const linesOpen = ref(false) // the Voice page's lines and TTS script
const postView = ref<'captions' | 'links'>('captions')
function onStoryKey(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    e.stopPropagation() // not the page-wide Ctrl+S, which saves upload.md
    saveStory()
  }
}

// ---- voice ----
const recordOpen = ref(false) // Record narration: the fullscreen reader
const recLines = ref<{ done: number; total: number; steady: 'off' | 'light' | 'strong' } | null>(null) // approved / to record, shown on the Voice tab
async function loadRecProgress() {
  try {
    const r = await api.recording(props.slug, props.part)
    const l = r.lines.filter((x) => x.status !== 'silent')
    recLines.value = { done: l.filter((x) => x.status === 'approved').length, total: l.length, steady: r.steady }
  } catch { recLines.value = null } // no script yet, or a TTS part
}
watch(() => [props.slug, props.part, tts.value], loadRecProgress, { immediate: true })
async function setSteady(e: Event) {
  const steady = (e.target as HTMLSelectElement).value as 'off' | 'light' | 'strong'
  if (await act(() => api.recordingSettings(props.slug, props.part, { steady }), 'Steady my voice: ' + steady)) loadRecProgress()
}
async function startOver() {
  if (!await confirm({ title: 'Start the recording over?', body: 'Every recorded take and the room tone are deleted. voice.mp3 is kept until you compile a new one.', confirm: 'Start over', danger: true })) return
  if (await act(() => api.recordingStartOver(props.slug, props.part), 'Recording cleared')) loadRecProgress()
}
function recordClosed(compiled: boolean) {
  recordOpen.value = false
  if (compiled) toast('Making the voice from your recording: watch the job drawer')
  loadRecProgress()
  refresh()
}
const uploading = ref(false)
const exporting = ref(false)
async function uploadVoice(e: Event) {
  const input = e.target as HTMLInputElement
  // several files are joined in file-name order (a picker gives no reliable order): name them 1, 2, 3 or a, b, c
  const files = [...(input.files ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  input.value = '' // same file can be picked again
  if (!files.length) return
  const many = files.length > 1
  const replace = has('voice.mp3')
  if (replace && !await confirm({ title: 'Replace voice.mp3?', body: 'The current recording is overwritten. Stages after it will need re-running.', confirm: 'Replace', danger: true })) return
  if (many && !await confirm({ title: `Join ${files.length} files into one voice?`, body: `In this order: ${files.map((f) => f.name).join(', ')}`, confirm: 'Join' })) return
  uploading.value = true
  try {
    const send = many ? () => api.uploadVoiceFiles(props.slug, props.part, files, replace) : () => api.uploadVoice(props.slug, props.part, files[0], replace)
    if (await act(send, many ? `${files.length} files joined into voice.mp3` : 'voice.mp3 uploaded')) {
      refresh() // no auto-run: checking the voice is the next step, started by Run
    }
  } finally {
    uploading.value = false
  }
}

// ---- engine: stick (the story engine) or film (a bespoke Three.js film built by hand in film/) ----
const engine = computed(() => p.value?.engine ?? 'stick')
async function setEngine(e: 'stick' | 'film') {
  if (e === engine.value) return
  const ok = await act(() => api.setEngine(props.slug, props.part, e), e === 'film' ? 'Engine: film (built by hand in film/)' : 'Engine: stick')
  if (ok) refresh()
}

// ---- TTS voice: made line by line on the TTS server (the tts stage), the recording kept as voice-recorded.mp3 ----
async function setSource(source: 'recorded' | 'tts') {
  if (source === (tts.value ? 'tts' : 'recorded')) return
  const ok = await act(() => api.setVoiceSource(props.slug, props.part, source),
    source === 'tts' ? 'Voice: made with TTS from now on' : 'Voice: recorded from now on')
  if (ok) refresh()
}
const generate = () => run(['run --stage tts']) // the voice is only ever made on this click, never as part of Run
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
const show = computed(() => ({
  video: sources.value.length > 0,
  review: has('stills-sheet.png'),
  qa: !!qa.value,
  upload: has('final.mp4') || approved('final'),
  posting: approved('final') || !!p.value?.posted.youtube || !!p.value?.posted.instagram,
}))
// stills sheet: one big image, the floating arrows page through it
const sheetEl = ref<HTMLElement | null>(null)
const scrollSheet = (dir: number) => sheetEl.value?.scrollBy({ top: dir * sheetEl.value.clientHeight * 0.8, behavior: 'smooth' })

// ---- tabs: Story, Voice, Stills, Performance, Socials. The later ones show up once they have something in them ----
type Tab = 'story' | 'voice' | 'film' | 'review' | 'performance' | 'publish'
// one page per step; a step opens once it has something to show
const tabs = computed(() => ([
  { id: 'story', label: 'Story', ok: true, step: 'story' },
  { id: 'voice', label: 'Voice', ok: true, step: 'voice' },
  { id: 'film', label: 'Film', ok: engine.value === 'film', step: 'plan' },
  { id: 'review', label: 'Stills', ok: show.value.review, step: 'stills' },
  { id: 'performance', label: 'Final', ok: show.value.video || show.value.qa, step: 'final' },
  { id: 'publish', label: 'Post', ok: show.value.upload || show.value.posting, step: 'post' },
] as { id: Tab; label: string; ok: boolean; step: string }[]).map((t) => ({ ...t, status: steps.value.find((x) => x.key === t.step)?.status })))
const nextTab = computed(() => tabs.value.slice(tabs.value.findIndex((t) => t.id === tab.value) + 1).find((t) => t.ok))
// the tab where the current step (lib/partSteps) happens
const STEP_TAB: Record<string, Tab> = { story: 'story', voice: 'voice', plan: 'story', stills: 'review', final: 'performance', post: 'publish' }
const stepTab = computed<Tab>(() => {
  const t = STEP_TAB[steps.value.find((x) => x.status !== 'done')?.key ?? 'post']
  return t === 'story' && engine.value === 'film' && steps.value.find((x) => x.status !== 'done')?.key === 'plan' ? 'film' : t // a film part is planned on the Film tab
})
const chosen = ref<Tab | null>(null)
const tab = computed<Tab>(() => {
  const want = chosen.value ?? stepTab.value
  return tabs.value.some((t) => t.id === want && t.ok) ? want : 'story'
})
// every in-page link (#voice, #posting, ...) opens its tab, then scrolls to that section
const TAB_OF: Record<string, Tab> = { story: 'story', voice: 'voice', video: 'performance', review: 'review', qa: 'performance',
  sfx: 'review', upload: 'publish', posting: 'publish', publish: 'publish' }
const RAIL = ['approvals', 'run', 'disk', 'cast'] // these live in the tools drawer
function goTo(id: string) {
  if (TAB_OF[id]) chosen.value = TAB_OF[id]
  else if (RAIL.includes(id)) toolsOpen.value = true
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
  const ids = tabs.value.filter((t) => t.ok).map((t) => t.id)
  const next = ids[(ids.indexOf(tab.value) + k + ids.length) % ids.length]
  chosen.value = next
  nextTick(() => document.getElementById(`tab-${next}`)?.focus())
}

// ---- approvals ----
type Review = 'stills' | 'final'
const APPROVALS: { key: Review; label: string; file: string }[] = [
  { key: 'stills', label: 'Stills', file: 'stills-sheet.png' },
  { key: 'final', label: 'Final', file: 'final.mp4' },
]
function approvalReason(a: (typeof APPROVALS)[number]): string | null {
  if (!has(a.file)) return `no ${a.file} yet`
  if (a.key === 'final' && stages.value.finish !== 'done') return 'finish not done yet'
  return busy.value
}
async function approveVoice() {
  if (!(await confirm({ title: 'Approve the voice?', body: 'Approvals are kept for good. The shot plan is built from this voice: listen to it to the end first.', confirm: 'Approve voice' }))) return
  if (await act(() => api.approve(props.slug, props.part, 'voice'), 'Voice approved')) refresh()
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
// a reject redoes only that one step (the steps before it stay approved): no chain, nothing runs past a gate
const REDO: Record<Review, { steps: string[]; body: string }> = {
  stills: { steps: ['render-stills'],
    body: 'Renders a new stills sheet from the approved shot plan. To change the shots, fix the story, cast, sets or props and reset to the story first.' },
  final: { steps: ['render --force', 'run --stage audio --force', 'run --stage finish --force'],
    body: 'Deletes every frame and renders the whole video again, then the sound and final.mp4. This is the slow one.' },
}
// Render video: the Final step on demand (every frame again, then the sound and final.mp4). Needs the stills approved.
async function renderVideo() {
  const ok = await confirm({ title: 'Render the whole video again?', body: 'Deletes every frame and renders them again, then the sound and final.mp4. Nothing before it is redone.', confirm: 'Render video', danger: true })
  if (ok) await run([`render --force --workers ${workers.value}`, 'run --stage audio --force', 'run --stage finish --force'])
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

  <div v-else-if="loading" aria-busy="true" aria-label="Loading part" class="flex h-[calc(100dvh-var(--topbar-h))] flex-col">
    <div class="space-y-3 border-b border-rule-strong px-6 pt-3"><div class="skeleton h-4 w-24 !rounded" /><div class="skeleton h-8 w-80 max-w-full" /><div class="flex gap-2 pb-1"><div v-for="i in 6" :key="i" class="skeleton h-9 w-24" /></div></div>
    <div class="min-h-0 flex-1 p-5"><div class="skeleton h-full" /></div>
    <div class="flex items-center justify-between border-t border-rule-strong px-6 py-3"><div class="skeleton h-5 w-64" /><div class="skeleton h-10 w-32" /></div>
  </div>

  <!-- one screen, one task: header (title, steps, tools), the page of the current step, one action bar. The page itself never scrolls. -->
  <div v-else-if="d && p && series" class="flex h-[calc(100dvh-var(--topbar-h))] flex-col overflow-hidden" @click="onAnchor">
    <header ref="header" class="flex shrink-0 origin-top-left flex-col gap-2 border-b border-rule-strong bg-[var(--desk)] px-6 pt-3">
      <RouterLink :to="`/series/${slug}`" class="inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-[var(--bl-t)] no-underline hover:underline" :aria-label="`Back to ${series.title}`"><ArrowLeft :size="14" aria-hidden="true" /> {{ series.title }}</RouterLink>
      <div class="flex flex-wrap items-center gap-4">
        <div class="flex min-w-0 flex-[1_1_360px] flex-wrap items-baseline gap-3">
          <h1 class="truncate text-[26px] leading-tight font-bold tracking-tight">{{ p.title || `Part ${p.number}` }}</h1>
          <span class="text-sm text-muted">Part {{ p.number }}</span>
          <code class="rounded bg-well px-1.5 py-0.5 font-mono text-xs text-muted">{{ slug }}/{{ part }}</code>
        </div>
        <div class="flex items-center gap-2.5">
          <span id="engine-label" class="text-[13px] text-muted">Engine</span>
          <div role="radiogroup" aria-labelledby="engine-label" class="flex gap-0.5 rounded-[9px] border border-rule bg-well p-[3px]"
            title="Stick: the story engine. Film: a bespoke Three.js film built by hand in film/ (docs/film-engine.md)">
            <button v-for="e in (['stick', 'film'] as const)" :key="e" type="button" role="radio" :aria-checked="engine === e" :disabled="!!busy"
              class="h-[30px] rounded-[7px] px-3.5 text-[13px] capitalize" :class="engine === e ? 'bg-[var(--raised)] font-semibold text-ink shadow-[var(--shadow)]' : 'font-medium text-muted hover:text-ink'" @click="setEngine(e)">{{ e }}</button>
          </div>
          <button type="button" class="btn btn-secondary !min-h-9 !px-3 text-[13px]" aria-haspopup="dialog" @click="toolsOpen = true"><Wrench :size="16" aria-hidden="true" /> Part tools</button>
        </div>
      </div>
      <div class="-mb-px flex min-w-0 gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none]" role="tablist" aria-label="Part steps">
        <button v-for="(t, i) in tabs" :id="`tab-${t.id}`" :key="t.id" type="button" role="tab" :aria-selected="tab === t.id" :aria-controls="`panel-${t.id}`" :aria-disabled="!t.ok" :disabled="!t.ok"
          :tabindex="tab === t.id ? 0 : -1" class="relative flex h-[46px] shrink-0 items-center gap-2 px-3.5 text-sm"
          :class="[tab === t.id ? 'font-bold text-ink' : 'font-medium text-muted hover:text-ink', !t.ok && 'opacity-50']" @click="chosen = t.id" @keydown="onTabKey">
          <span class="grid size-[22px] place-items-center rounded-full border text-[11px] font-bold"
            :class="t.status === 'done' ? 'border-[var(--ink-2)] bg-[var(--ink-2)] text-[var(--sheet)]' : t.id === stepTab ? 'border-[var(--or)] text-[var(--or-t)]' : 'border-rule-strong text-muted'">
            <Check v-if="t.status === 'done'" :size="12" :stroke-width="3.2" aria-label="done" /><template v-else>{{ i + 1 }}</template>
          </span>
          {{ t.label }}
          <span v-if="t.id === stepTab && tab !== t.id" class="sr-only">(current step)</span>
          <svg v-if="tab === t.id" class="absolute inset-x-0 -bottom-0.5 h-2 w-full" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><path d="M2 5.2C18 3.1 34 6.4 51 4.4S83 3 98 5" fill="none" stroke="var(--or)" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke" /></svg>
        </button>
      </div>
    </header>

    <!-- the page of the current step -->
    <section :id="`panel-${tab}`" role="tabpanel" :aria-labelledby="`tab-${tab}`" class="flex min-h-0 flex-1 flex-col" :class="tab === 'film' ? '' : 'p-5'">
      <!-- Story: just the text -->
      <div v-if="tab === 'story'" class="card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div class="flex flex-wrap items-center gap-2 px-5 py-3">
          <h2 class="font-display text-xl font-semibold">Story</h2>
          <span v-if="storyDirty" class="size-2.5 rounded-full bg-amber" title="Unsaved changes" aria-label="Unsaved changes" />
          <div class="ml-auto flex gap-2">
            <button type="button" class="btn btn-secondary" :disabled="!series" @click="stageOpen = true"><Sparkles :size="16" aria-hidden="true" /> Stage with AI</button>
          </div>
        </div>
        <div v-if="d?.ai_draft" class="inset mx-5 mb-3 flex flex-wrap items-center gap-2 p-3 text-sm" role="status">
          <Sparkles :size="16" aria-hidden="true" />
          <span class="font-semibold">From AI</span>
          <span class="text-muted">A script is waiting ({{ d.ai_draft.split('\n').length }} lines). Nothing is saved yet.</span>
          <div class="ml-auto flex gap-2">
            <button type="button" class="btn btn-secondary" @click="dismissAiDraft">Dismiss</button>
            <button type="button" class="btn btn-primary" @click="useAiDraft">Put in story box</button>
          </div>
        </div>
        <label class="sr-only" for="story-md">story.md</label>
        <div class="paper flex min-h-0 flex-1 overflow-hidden border-t border-rule-strong">
          <div ref="gutterEl" class="select-none overflow-hidden py-5 pl-3 pr-2 text-right font-mono text-sm leading-7 text-muted" aria-hidden="true">
            <div v-for="n in storyLineCount" :key="n">{{ n }}</div>
          </div>
          <textarea id="story-md" v-model="storyText" wrap="off" class="min-h-0 flex-1 resize-none overflow-auto bg-transparent py-5 pr-5 pl-2 font-mono text-sm leading-7 outline-none"
            spellcheck="true" @keydown="onStoryKey" @scroll="gutterEl && (gutterEl.scrollTop = ($event.target as HTMLTextAreaElement).scrollTop)" />
        </div>
      </div>

      <!-- Film: the part's film as data (only for the film engine) -->
      <FilmEditor v-else-if="tab === 'film'" :slug="slug" :part="part" :locked="busy ?? (approved('final') ? 'The final is approved: a change here would no longer match it' : null)" />

      <!-- Voice: where it comes from, the one button, the player -->
      <div v-else-if="tab === 'voice'" class="card flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        <aside class="flex shrink-0 flex-col gap-5 border-b border-rule p-5 md:w-72 md:overflow-y-auto md:border-b-0 md:border-r" aria-label="Voice settings">
          <div class="inline-flex gap-0.5 self-start rounded-[9px] border border-rule bg-well p-[3px]" role="group" aria-label="Where the voice comes from">
            <button v-for="v in (['recorded', 'tts'] as const)" :key="v" type="button" class="h-[30px] rounded-[7px] px-3.5 text-[13px] font-semibold"
              :class="(tts ? 'tts' : 'recorded') === v ? 'bg-[var(--raised)] text-ink shadow-[var(--shadow)]' : 'font-medium text-muted hover:text-ink'" :aria-pressed="(tts ? 'tts' : 'recorded') === v"
              :disabled="!!busy" :title="busy ?? undefined" @click="setSource(v)">{{ v === 'tts' ? 'TTS' : 'Recorded' }}</button>
          </div>
          <div class="grid gap-2">
            <button v-if="tts" type="button" class="btn btn-primary w-full justify-center" :disabled="!!busy" :title="busy ?? undefined" @click="generate">
              <AudioLines :size="16" aria-hidden="true" /> {{ has('voice.mp3') && d?.tts_lines ? 'Make voice again' : 'Make voice' }}
            </button>
            <template v-else>
              <button type="button" class="btn w-full justify-center" :class="has('voice.mp3') ? 'btn-secondary' : 'btn-primary'" :disabled="!!busy || !recLines?.total" :title="busy ?? (recLines?.total ? undefined : 'Read the story first: the lines come from it')" @click="recordOpen = true">
                <Mic :size="16" aria-hidden="true" /> {{ recLines?.done ? 'Continue recording' : 'Record narration' }}
              </button>
              <label class="btn btn-secondary w-full justify-center" :class="{ 'pointer-events-none opacity-50': !!busy || uploading }" :title="busy ?? undefined">
                <Upload :size="16" aria-hidden="true" /> {{ uploading ? 'Uploading…' : has('voice.mp3') ? 'Replace mp3' : 'Upload mp3' }}
                <input type="file" accept=".mp3,audio/mpeg" multiple class="sr-only" :disabled="!!busy || uploading" @change="uploadVoice" />
              </label>
            </template>
          </div>
          <div v-if="!tts && recLines?.total" class="grid gap-3 rounded-lg border border-rule bg-well p-3 text-sm">
            <div class="grid gap-1.5">
              <div class="flex justify-between text-xs text-muted"><span>Recording</span><span>{{ recLines.done }} of {{ recLines.total }} approved</span></div>
              <div class="h-1.5 overflow-hidden rounded-full bg-rule" role="progressbar" :aria-valuenow="recLines.done" aria-valuemin="0" :aria-valuemax="recLines.total">
                <div class="h-full rounded-full bg-blue transition-[width]" :style="{ width: (100 * recLines.done / recLines.total) + '%' }" />
              </div>
            </div>
            <label class="flex items-center justify-between gap-2 text-muted" title="Smooths a shaky or nervous voice when the recording is compiled">Steady my voice
              <select class="rounded border border-rule bg-transparent px-2 py-1 text-ink" :value="recLines.steady" :disabled="!!busy" @change="setSteady">
                <option value="off">Off</option><option value="light">Light</option><option value="strong">Strong</option>
              </select>
            </label>
            <button v-if="recLines.done" type="button" class="self-start font-semibold text-blue-ink hover:underline" :disabled="!!busy" @click="startOver">Start over</button>
          </div>
          <button type="button" class="self-start text-sm font-semibold text-blue-ink hover:underline" @click="linesOpen = true">Lines and TTS script</button>
        </aside>
        <div class="grid min-h-0 flex-1 content-center justify-items-center gap-5 p-6 text-center">
          <div class="grid justify-items-center gap-2">
            <span class="grid size-14 place-items-center rounded-full bg-well text-faint"><Mic :size="28" aria-hidden="true" /></span>
            <h2 class="font-display text-2xl font-semibold">Voice</h2>
            <p class="text-sm text-muted">{{ has('voice.mp3') ? `voice.mp3 · ${d?.voice_duration?.toFixed(1) ?? '?'} s` : tts ? 'No voice yet: make it from the story lines' : 'No voice yet: record it or upload an mp3' }}</p>
            <span v-if="approved('voice')" class="chip chip-green"><Check :size="14" aria-hidden="true" /> Voice approved</span>
          </div>
          <audio v-if="has('voice.mp3')" :key="d?.voice_duration ?? 0" :src="src('voice.mp3')" controls class="w-full max-w-xl" />
        </div>
      </div>

      <!-- Stills: the sheet, as large as the screen allows -->
      <div v-else-if="tab === 'review'" class="card relative min-h-0 flex-1 overflow-hidden">
        <div ref="sheetEl" class="absolute inset-0 overflow-y-auto p-3">
          <img v-if="has('stills-sheet.png')" :src="src('stills-sheet.png')" alt="Stills sheet" class="block h-auto w-full cursor-zoom-in rounded-sm" @click="zoom(src('stills-sheet.png'), 'Stills sheet')" />
        </div>
        <div class="absolute right-5 top-1/2 flex -translate-y-1/2 flex-col gap-2">
          <button v-for="dir in [-1, 1]" :key="dir" type="button" class="btn btn-primary !rounded-full !p-2 shadow-lg" :aria-label="dir < 0 ? 'Scroll up' : 'Scroll down'" @click="scrollSheet(dir)">
            <ChevronUp v-if="dir < 0" :size="20" aria-hidden="true" /><ChevronDown v-else :size="20" aria-hidden="true" />
          </button>
        </div>
      </div>

      <!-- Final: the video -->
      <div v-else-if="tab === 'performance'" class="relative min-h-0 flex-1">
        <video v-if="sources[0]" :key="sources[0].src" :src="sources[0].src" controls playsinline class="absolute inset-0 size-full rounded-md bg-black object-contain" />
      </div>

      <!-- Post: captions, then links -->
      <template v-else-if="tab === 'publish'">
        <div v-if="show.upload && show.posting" class="mb-3 inline-flex gap-0.5 self-start rounded-[9px] border border-rule bg-well p-[3px]" role="group" aria-label="Post">
          <button v-for="v in (['captions', 'links'] as const)" :key="v" type="button" class="h-[30px] rounded-[7px] px-3.5 text-[13px] font-semibold"
            :class="postView === v ? 'bg-[var(--raised)] text-ink shadow-[var(--shadow)]' : 'font-medium text-muted hover:text-ink'" :aria-pressed="postView === v" @click="postView = v">{{ v === 'captions' ? 'Captions' : 'Links' }}</button>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto">
          <PartCaptions v-if="show.upload && (postView === 'captions' || !show.posting)" :slug="slug" :part="part" :detail="d!" :series="series" />
          <PartPosting v-else-if="show.posting" :slug="slug" :part="part" :posted="p.posted" :has-final="has('final.mp4')" @posted="refresh" @qr="openMobileQr" />
        </div>
      </template>
    </section>

    <!-- the one action bar -->
    <footer class="flex shrink-0 flex-wrap items-center gap-3 border-t border-rule-strong bg-panel px-6 py-3" role="status" aria-live="polite">
      <span class="size-2.5 shrink-0 rounded-full" :class="busy ? 'pulse bg-blue' : failedStage ? 'bg-red' : next.kind === 'done' ? 'bg-faint' : 'bg-amber'" aria-hidden="true" />
      <p class="min-w-0 flex-1 basis-60 text-sm font-medium text-ink" :title="next.text">{{ busy ?? (failedStage ? `${failedStage.stage} failed: ${failedStage.error ?? ''}` : next.text) }}</p>
      <div class="flex flex-wrap gap-2 whitespace-nowrap">
        <button v-if="next.kind === 'run'" class="btn btn-primary" :title="next.steps.map(stepName).join(' → ')" @click="run(next.steps)">
          <Play :size="16" aria-hidden="true" /> {{ failedStage ? 'Run again' : 'Run' }}
        </button>
        <template v-if="tab === 'story'">
          <button type="button" class="btn" :class="storyDirty ? 'btn-primary' : 'btn-secondary'" :disabled="!storyDirty || !!busy" :title="busy ?? undefined" @click="saveStory"><Save :size="16" aria-hidden="true" /> Save</button>
          <button type="button" class="btn btn-secondary" :disabled="checking || storyDirty" :title="storyDirty ? 'Save first: the Story Validator reads the saved file' : undefined" @click="checkStory"><CircleCheck :size="16" aria-hidden="true" /> Story Validator</button>
          <button type="button" class="btn btn-secondary" :disabled="!!busy" @click="resetToStory"><RotateCcw :size="16" aria-hidden="true" /> Reset to story</button>
        </template>
        <button v-if="next.kind === 'approve' && next.approval === 'voice'" class="btn btn-primary" :disabled="!!busy" :title="busy ?? undefined" @click="approveVoice">
          <Check :size="16" aria-hidden="true" /> Approve voice
        </button>
        <template v-for="a in APPROVALS.filter((x) => (tab === 'review' ? x.key === 'stills' : tab === 'performance' && x.key === 'final'))" :key="a.key">
          <span v-if="approved(a.key)" class="chip chip-green"><Check :size="14" aria-hidden="true" /> {{ a.label }} approved {{ shortDate(p.approvals[a.key].approved_at) }}</span>
          <template v-else-if="has(a.file)">
            <button class="btn btn-secondary text-red-ink" :disabled="!!busy" :title="busy ?? undefined" @click="reject(a)"><RefreshCw :size="16" aria-hidden="true" /> Reject</button>
            <button class="btn btn-primary" :disabled="!!approvalReason(a)" :title="approvalReason(a) ?? undefined" @click="approve(a)"><Check :size="16" aria-hidden="true" /> Approve {{ a.label.toLowerCase() }}</button>
          </template>
        </template>
        <button v-if="(tab === 'performance' || tab === 'publish') && approved('final') && has('final.mp4')" type="button" class="btn btn-secondary" :disabled="exporting" @click="exportPart">
          <Download :size="16" aria-hidden="true" /> {{ exporting ? 'Exporting…' : 'Export' }}
        </button>
        <button v-if="nextTab" type="button" class="btn btn-secondary" @click="chosen = nextTab.id">{{ nextTab.label }} <ArrowRight :size="16" aria-hidden="true" /></button>
      </div>
    </footer>

    <AddCastModal :open="addCastIds.length > 0" :slug="slug" :ids="addCastIds" :taken="series.cast.length" @close="addCastIds = []" @done="castAdded" />
    <AiStage :open="stageOpen" :slug="slug" :title="p.title ?? props.part" :story="storyText" @close="stageOpen = false"
      @apply="(md) => { storyText = md; toast('Staged script in the story box: Save, then run the Story Validator', 'ok') }" />

    <!-- the side drawer: everything that is not the one task. One panel at a time. -->
    <Teleport to="body">
      <div v-if="toolsOpen || linesOpen || story" class="fixed inset-0 z-50" @keydown.esc="closePanel">
        <div class="absolute inset-0 bg-[var(--scrim)]" aria-hidden="true" @click="closePanel" />
        <aside class="raised absolute inset-y-0 right-0 flex w-[min(52rem,100vw)] flex-col !rounded-r-none p-5 sm:p-6" role="dialog" aria-modal="true" :aria-label="toolsOpen ? 'Tools' : linesOpen ? 'Voice lines' : 'Story check'">
          <div class="flex items-center gap-2 pb-3">
            <h2 class="font-display text-2xl font-semibold">{{ toolsOpen ? 'Tools' : linesOpen ? 'Voice lines' : 'Story check' }}</h2>
            <button type="button" class="round-btn ml-auto" aria-label="Close" @click="closePanel"><X :size="18" aria-hidden="true" /></button>
          </div>
          <div v-if="toolsOpen" role="tablist" aria-label="Tools" class="mb-4 flex gap-6 overflow-x-auto border-b border-rule">
            <button v-for="t in [{ id: 'cast', label: `Cast (${series.cast.length})` }, { id: 'redo', label: 'Redo a step' }, ...(has('stills-sheet.png') || d?.story_md ? [{ id: 'sound', label: 'Sound' }] : []), ...(qa ? [{ id: 'qa', label: 'QA' }] : []), { id: 'disk', label: 'Disk and danger' }]"
              :key="t.id" type="button" role="tab" :aria-selected="toolTab === t.id" class="-mb-px shrink-0 border-b-2 pb-3 text-[0.6875rem] tracking-[0.1em] uppercase transition-colors"
              :class="toolTab === t.id ? 'border-amber font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'" @click="toolTab = t.id">{{ t.label }}</button>
          </div>
          <div class="min-h-0 flex-1 space-y-4 overflow-y-auto">
            <template v-if="toolsOpen">
              <div v-if="toolTab === 'cast'">
                <div><CastPanel v-if="data" compact :series="series" :renders="data[1].cast" @changed="refresh" /></div>
              </div>
              <div v-if="toolTab === 'redo'" class="space-y-8">
                <section>
                  <h3 class="colhead mb-3">Pipeline steps</h3>
                  <StageChips :stages="stages" :errors="errors" menu :disabled="busy" @rerun="(st: string) => { closePanel(); rerun(st) }" />
                </section>
                <section>
                  <h3 class="colhead mb-3">Render</h3>
                  <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div v-for="c in [{ cmd: 'render-stills', label: 'Render stills', about: 'Draws a new stills sheet from the approved shot plan.' }, { cmd: 'cast-sheet', label: 'Render whole cast', about: 'Draws every cast member\'s pose sheet again.' }]" :key="c.cmd" class="inset flex flex-col gap-3 p-4">
                      <p class="font-display text-lg font-semibold">{{ c.label }}</p>
                      <p class="flex-1 text-sm text-muted">{{ why(c.cmd) ?? c.about }}</p>
                      <button type="button" class="btn btn-secondary justify-center" :disabled="!!why(c.cmd)" :title="why(c.cmd) ?? undefined" @click="closePanel(); run([c.cmd])"><RefreshCw :size="14" aria-hidden="true" /> {{ c.label }}</button>
                    </div>
                    <div class="inset flex flex-col gap-3 p-4">
                      <p class="font-display text-lg font-semibold">Render video</p>
                      <p class="flex-1 text-sm text-muted">{{ why('render') ?? `From scratch, ${workers} parallel browser${workers > 1 ? 's' : ''}.` }}</p>
                      <div class="flex gap-2">
                        <button class="btn btn-secondary flex-1 justify-center" :disabled="!!why('render')" :title="why('render') ?? undefined" @click="closePanel(); renderVideo()"><Play :size="14" aria-hidden="true" /> Render video</button>
                        <div class="inset flex items-center px-1" role="group" aria-label="Render workers">
                          <button class="grid size-7 place-items-center rounded-sm hover:bg-panel disabled:opacity-40" aria-label="Fewer workers" :disabled="workers <= 1" @click="workers--"><Minus :size="14" aria-hidden="true" /></button>
                          <span class="num w-5 text-center" role="status" :aria-label="`${workers} workers`">{{ workers }}</span>
                          <button class="grid size-7 place-items-center rounded-sm hover:bg-panel disabled:opacity-40" aria-label="More workers" :disabled="workers >= 16" @click="workers++"><Plus :size="14" aria-hidden="true" /></button>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
              <div v-if="toolTab === 'sound'">
                <SfxSuggestions v-if="has('stills-sheet.png') && !approved('final')" class="mt-3" :slug="slug" :part="part" :story-md="d?.story_md" :busy="busy" @changed="refresh" />
                <div v-if="d?.story_md && !approved('final')" class="inset mt-4 flex flex-wrap items-center gap-3 p-4">
                  <div class="min-w-0 flex-1">
                    <p class="font-display text-lg font-semibold">Background music</p>
                    <p class="text-sm text-muted">Picked line by line from the faces and actions.</p>
                  </div>
                  <button type="button" class="btn btn-primary" :disabled="!!busy" :title="busy ?? undefined" @click="attachMusic"><Music :size="14" aria-hidden="true" /> Attach music</button>
                </div>
              </div>
              <div v-if="qa && toolTab === 'qa'" class="space-y-4">
                <p class="flex items-center gap-2"><span class="chip" :class="qa.ok ? 'chip-green' : 'chip-red'">{{ qa.ok ? 'all checks pass' : 'checks failed' }}</span></p>
                <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <li v-for="(c, name) in qa.checks" :key="name" class="inset flex items-start gap-3 p-4">
                    <CircleCheck v-if="c.ok" :size="20" class="mt-px shrink-0 text-green-ink" aria-label="pass" />
                    <CircleX v-else :size="20" class="mt-px shrink-0 text-red-ink" aria-label="fail" />
                    <span class="min-w-0"><span class="block font-semibold">{{ label(String(name)) }}</span><span class="block text-sm text-muted">{{ c.value }} · want {{ c.want }}</span></span>
                  </li>
                  <li v-for="(w, i) in qa.warnings ?? []" :key="`w${i}`" class="inset flex items-start gap-3 p-4 text-sm"><CircleAlert :size="20" class="shrink-0 text-amber-ink" aria-label="warning" /><span>{{ w }}</span></li>
                </ul>
                <VuMeter v-if="lufs !== null" :lufs="lufs" />
              </div>
              <div v-if="toolTab === 'disk'" class="space-y-4">
                <p class="flex items-center gap-2 text-sm text-muted"><HardDrive :size="16" aria-hidden="true" /> <span class="num">{{ bytes(d.part_bytes) }} · frames {{ bytes(d.frames_bytes) }}</span></p>
                <div class="grid gap-3 sm:grid-cols-2">
                  <div class="inset flex flex-col gap-3 p-4">
                    <p class="font-display text-lg font-semibold">Clean frames</p>
                    <p class="flex-1 text-sm text-muted">{{ cleanReason ?? `Delete frames/ once final.mp4 is finished. Frees ${bytes(d.frames_bytes)}.` }}</p>
                    <button class="btn btn-secondary justify-center text-red-ink" :disabled="!!cleanReason" :title="cleanReason ?? undefined" @click="clean"><Trash2 :size="16" aria-hidden="true" /> Clean frames</button>
                  </div>
                  <div class="inset tint-red flex flex-col gap-3 p-4">
                    <p class="font-display text-lg font-semibold text-red-ink">Delete this part</p>
                    <p class="flex-1 text-sm text-muted">Story, voice, videos, everything. Cannot be undone.</p>
                    <button class="btn btn-secondary justify-center text-red-ink" :disabled="!!busy" :title="busy ?? undefined" @click="deletePart"><Trash2 :size="16" aria-hidden="true" /> Delete part</button>
                  </div>
                </div>
              </div>
            </template>

            <template v-else-if="linesOpen">
              <p v-if="tts" class="text-xs text-muted">Made line by line on the TTS server: the narrator's voice and each cast member's own. Only changed lines are made again.<template v-if="has('voice-recorded.mp3')"> Your recording is kept as voice-recorded.mp3.</template></p>
              <p v-else class="text-xs text-muted">An import check runs after each upload.<template v-if="d?.tts_lines"> voice.mp3 is still the TTS voice: upload a recording to replace it.</template></p>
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
            </template>

            <template v-else-if="story">
        <div class="text-sm" role="status" aria-label="Story check">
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
              <button class="btn btn-secondary" :disabled="checking" @click="checkStory"><CircleCheck :size="16" aria-hidden="true" /> Validate again</button>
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
            </template>
          </div>
        </aside>
      </div>
    </Teleport>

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
    <RecordVoice v-if="recordOpen" :slug="slug" :part="part" @close="recordClosed" />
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
</style>
