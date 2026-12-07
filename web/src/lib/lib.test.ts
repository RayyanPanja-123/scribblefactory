import { describe, expect, it } from 'vitest'
import { backoff, connectStream, type EventSourceLike } from './events'
import { nextSteps, type PipelineState } from './nextSteps'
import { jobFraction, parseProgress } from './progress'
import { buildPrompt, importProp } from './propPrompt'
import { seriesNext, type SeriesState } from './seriesNext'

const ALL = ['prep', 'import_check', 'timing', 'shots', 'validate', 'render', 'audio', 'finish']
const NONE = { story: false, voice: false, plan: false, stills: false, final: false }
const GATES = { ...NONE, story: true, voice: true, plan: true } // the three step approvals given
function state(doneUpto: number, over: Partial<PipelineState> = {}): PipelineState {
  return {
    stages: Object.fromEntries(ALL.map((s, i) => [s, i < doneUpto ? 'done' : 'pending'])),
    approvals: NONE,
    files: { voice: true, stillsSheet: false },
    castApproved: true,
    ...over,
  }
}

describe('nextSteps', () => {
  const S = { ...NONE, story: true }
  const V = { ...S, voice: true }
  it('fresh part: reads the story and stops for its approval (nothing chains)', () => {
    expect(nextSteps(state(0))).toEqual({ steps: ['run --stage prep'], stop: 'story approval' })
    expect(nextSteps(state(1))).toEqual({ steps: [], stop: 'story approval' })
  })
  it('story approved, no voice yet: waits for the voice', () => {
    const p = nextSteps(state(1, { approvals: S, files: { voice: false, stillsSheet: false } }))
    expect(p.steps).toEqual([])
    expect(p.stop).toMatch(/voice\.mp3/)
  })
  it('voice step: check and time the voice, then its own approval', () => {
    expect(nextSteps(state(1, { approvals: S }))).toEqual({ steps: ['run --stage import_check', 'run --stage timing'], stop: 'voice approval' })
    expect(nextSteps(state(3, { approvals: S }))).toEqual({ steps: [], stop: 'voice approval' })
  })
  it('a failed stage restarts only its own step', () => {
    const s = state(3, { approvals: S })
    s.stages.timing = 'failed'
    expect(nextSteps(s)).toEqual({ steps: ['run --stage timing'], stop: 'voice approval' })
  })
  it('plan step: shots and validate, then its own approval', () => {
    expect(nextSteps(state(3, { approvals: V }))).toEqual({ steps: ['run --stage shots', 'run --stage validate'], stop: 'plan approval' })
    expect(nextSteps(state(5, { approvals: V }))).toEqual({ steps: [], stop: 'plan approval' })
  })
  it('unapproved cast stops before the stills render', () => {
    expect(nextSteps(state(5, { approvals: GATES, castApproved: false }))).toEqual({ steps: [], stop: 'cast approval: check the cast sheet' })
  })
  it('stills: rendered once, then waits at the gate', () => {
    expect(nextSteps(state(5, { approvals: GATES }))).toEqual({ steps: ['render-stills'], stop: 'stills approval' })
    const files = { voice: true, stillsSheet: true }
    expect(nextSteps(state(5, { approvals: GATES, files }))).toEqual({ steps: [], stop: 'stills approval' })
  })
  it('stills approved: the final step, stops at final approval', () => {
    expect(nextSteps(state(5, { approvals: { ...GATES, stills: true } }))).toEqual({
      steps: ['render', 'run --stage audio', 'run --stage finish'], stop: 'final approval',
    })
  })
  it('render done, audio failed: resumes at audio', () => {
    const s = state(6, { approvals: { ...GATES, stills: true } })
    s.stages.audio = 'failed'
    expect(nextSteps(s).steps).toEqual(['run --stage audio', 'run --stage finish'])
  })
  it('everything done and approved: nothing left', () => {
    expect(nextSteps(state(8, { approvals: { ...GATES, stills: true, final: true } }))).toEqual({ steps: [], stop: null })
  })
  it('a running stage blocks planning', () => {
    const s = state(3)
    s.stages.shots = 'running'
    expect(nextSteps(s).steps).toEqual([])
  })
})

describe('parseProgress', () => {
  it('reads the last chunk line', () => {
    expect(parseProgress(['webgl: x', 'chunk 1/4 done (frames 0-149, 30 fps)', 'chunk 3/4 done (frames 300-449)'])).toBe(0.75)
  })
  it('reads resume and frame counters', () => {
    expect(parseProgress(['resuming: 2/8 chunk(s) already done'])).toBe(0.25)
    expect(parseProgress(['frame 45/90'])).toBe(0.5)
  })
  it('null without countable progress, and ignores zero totals', () => {
    expect(parseProgress(['prep: running', 'prep: done'])).toBeNull()
    expect(parseProgress(['chunk 0/0'])).toBeNull()
    expect(parseProgress([])).toBeNull()
  })
  it('job fraction combines finished steps and the current one', () => {
    expect(jobFraction(1, 4, 0.5)).toBe(0.375)
    expect(jobFraction(0, 2, null)).toBe(0)
    expect(jobFraction(null, 2, 0.5)).toBe(0)
  })
})

class FakeES implements EventSourceLike {
  static all: FakeES[] = []
  onopen: ((e: Event) => void) | null = null
  onerror: ((e: Event) => void) | null = null
  listeners: Record<string, (e: MessageEvent) => void> = {}
  closed = false
  constructor(public url: string) {
    FakeES.all.push(this)
  }
  addEventListener(t: string, fn: (e: MessageEvent) => void) {
    this.listeners[t] = fn
  }
  close() {
    this.closed = true
  }
  emit(t: string, data: string) {
    this.listeners[t]?.({ data } as MessageEvent)
  }
}

describe('connectStream', () => {
  it('backoff doubles from 1 s and caps at 30 s', () => {
    expect([0, 1, 2, 3, 4, 5, 10].map(backoff)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000])
  })
  it('delivers parsed events, reconnects with backoff, resets after a good open', () => {
    FakeES.all = []
    const timers: [() => void, number][] = []
    const got: unknown[] = []
    const opens: boolean[] = []
    const stop = connectStream({
      url: '/api/events', types: ['job-output'], create: (u) => new FakeES(u),
      setTimer: (fn, ms) => timers.push([fn, ms]),
      onEvent: (t, d) => got.push([t, d]), onOpen: (r) => opens.push(r),
    })
    const first = FakeES.all[0]
    first.onopen!(new Event('open'))
    first.emit('job-output', '{"line":"hi"}')
    first.emit('job-output', 'not json')
    expect(got).toEqual([['job-output', { line: 'hi' }]])

    first.onerror!(new Event('error'))
    expect(first.closed).toBe(true)
    expect(timers.map((t) => t[1])).toEqual([1000])
    timers[0][0]() // retry 1 fails too
    FakeES.all[1].onerror!(new Event('error'))
    expect(timers.map((t) => t[1])).toEqual([1000, 2000])
    timers[1][0]() // retry 2 opens: reported as a reconnect, backoff resets
    FakeES.all[2].onopen!(new Event('open'))
    expect(opens).toEqual([false, true])
    FakeES.all[2].onerror!(new Event('error'))
    expect(timers.at(-1)![1]).toBe(1000)

    stop()
    timers.at(-1)![0]() // a retry due after stop does nothing
    expect(FakeES.all).toHaveLength(3)
  })
})

import { shortPaths } from './paths'

describe('shortPaths', () => {
  it('shortens Windows and POSIX library paths to …/<series>/<part>/…', () => {
    const win = String.raw`s33: 82 ms -> C:\Users\me\AppData\Local\Temp\scribble-demo-x1\great-emu-war\part-07\frames\stills\s33.png [travel]`
    expect(shortPaths(win)).toBe('s33: 82 ms -> …/great-emu-war/part-07/frames/stills/s33.png [travel]')
    expect(shortPaths('stills sheet: /home/me/library/marathon-1904/part-01/stills-sheet.png'))
      .toBe('stills sheet: …/marathon-1904/part-01/stills-sheet.png')
    expect(shortPaths(String.raw`preview: D:\lib\cat\part-12`)).toBe('preview: …/cat/part-12')
  })
  it('leaves other text alone', () => {
    for (const s of ['prep: done', 'chunk 3/4 done (frames 300-449)', 'words: 2, estimated duration: 0.8 s'])
      expect(shortPaths(s)).toBe(s)
  })
})

describe('build with AI', () => {
  it('prompt names the thing, a suggested id, the taken ids and the format', () => {
    const p = buildPrompt('Water Gun', ['apple', 'torch'])
    expect(p).toContain('**Water Gun**')
    expect(p).toContain('"id": "water-gun"')
    expect(p).toContain('NOT be one of: apple, torch')
    expect(p).toContain('"shape": "circle"')
  })
  it('imports a fenced reply, a props file, and rejects junk', () => {
    const reply = 'Sure!\n```json\n{"id": "Gun!", "name": "Gun", "shapes": [{"shape": "rect", "pts": [[0,-10],[80,10]], "fill": "#333333"}, {"shape": "circle", "pts": [[0,0]], "r": 5}]}\n```\nEnjoy.'
    const { prop } = importProp(reply)
    expect(prop?.id).toBe('gun')
    expect(prop?.shapes).toEqual([
      { shape: 'rect', pts: [[0, -10], [80, 10]], r: null, fill: '#333333', width: 8 },
      { shape: 'circle', pts: [[0, 0]], r: 5, fill: null, width: 8 },
    ])
    expect(importProp('{"props": [{"name": "Flag", "shapes": [{"shape": "line", "pts": [[0,0],[0,-90]]}]}]}').prop?.id).toBe('flag')
    expect(importProp('no json here').error).toMatch(/Not valid JSON/)
    expect(importProp('{"shapes": [{"shape": "star", "pts": [[0,0]]}]}').error).toMatch(/Shape #1/)
  })
})

describe('seriesNext', () => {
  const part = (n: number, over = {}) => ({ id: `part-0${n}`, number: n, waiting: [], finished: false, started: false, ...over })
  const s = (over: Partial<SeriesState> = {}): SeriesState =>
    ({ cast: 3, castApproved: 3, castCurrent: 3, sheetRendering: false, parts: [part(1)], ...over })

  it('walks the series pipeline in order', () => {
    expect(seriesNext(s({ cast: 0 })).kind).toBe('add-cast')
    expect(seriesNext(s({ castCurrent: 0, parts: [] })).kind).toBe('render-sheet') // the cast renders without a part
    expect(seriesNext(s({ castCurrent: 0 })).text).toMatch(/^Render the cast/)
    expect(seriesNext(s({ castCurrent: 0, sheetRendering: true })).kind).toBe('wait')
    expect(seriesNext(s({ castCurrent: 2 })).text).toMatch(/^1 of 3 cast is new or changed/) // even with everyone approved
    expect(seriesNext(s({ castApproved: 0 })).text).toMatch(/^None of the 3 cast are approved yet\./)
    expect(seriesNext(s({ castApproved: 1 })).text).toMatch(/^2 of 3 cast still need approval/)
    expect(seriesNext(s({ castApproved: 2 })).text).toMatch(/^1 of 3 cast still needs approval/)
    expect(seriesNext(s({ parts: [] })).kind).toBe('add-part')
  })

  it('points at the first part that waits, else the first unfinished one', () => {
    const parts = [part(1, { finished: true, started: true }), part(2, { started: true }), part(3, { waiting: ['stills', 'final'] })]
    expect(seriesNext(s({ parts }))).toEqual({ kind: 'open-part', part: 'part-03', action: 'Review', text: 'Part 3 is waiting for you: stills, final video.' })
    expect(seriesNext(s({ parts: parts.slice(0, 2) }))).toMatchObject({ part: 'part-02', action: 'Continue' })
    expect(seriesNext(s({ parts: [part(1)] }))).toMatchObject({ action: 'Start' })
    expect(seriesNext(s({ parts: [parts[0]] })).kind).toBe('done')
  })
})

import { partNext, type PartState } from './partNext'

describe('partNext', () => {
  const ALL_OK = { ...GATES, stills: true, final: true }
  const p = (doneUpto: number, over: Partial<PartState> = {}): PartState => ({
    ...state(doneUpto), busy: null, failed: null, posted: { youtube: false, instagram: false }, ...over,
  })
  it('walks the part from story to posted, one approval at a time', () => {
    expect(partNext(p(0, { busy: 'job 3 is running' })).kind).toBe('wait')
    expect(partNext(p(0))).toMatchObject({ kind: 'run', steps: ['run --stage prep'] })
    expect(partNext(p(1))).toMatchObject({ kind: 'approve', approval: 'story' })
    expect(partNext(p(1, { approvals: { ...NONE, story: true }, files: { voice: false, stillsSheet: false } })).kind).toBe('voice')
    expect(partNext(p(1, { approvals: { ...NONE, story: true } }))).toMatchObject({ kind: 'run', steps: ['run --stage import_check', 'run --stage timing'] })
    expect(partNext(p(3, { approvals: { ...NONE, story: true } }))).toMatchObject({ kind: 'approve', approval: 'voice' })
    expect(partNext(p(5, { approvals: { ...NONE, story: true, voice: true } }))).toMatchObject({ kind: 'approve', approval: 'plan' })
    expect(partNext(p(5, { approvals: GATES, castApproved: false })).kind).toBe('cast')
    expect(partNext(p(5, { approvals: GATES }))).toMatchObject({ kind: 'run', steps: ['render-stills'] })
    expect(partNext(p(5, { approvals: GATES, files: { voice: true, stillsSheet: true } }))).toMatchObject({ kind: 'approve', approval: 'stills' })
    expect(partNext(p(5, { approvals: { ...GATES, stills: true }, files: { voice: true, stillsSheet: true } }))).toMatchObject({ kind: 'run', steps: ['render', 'run --stage audio', 'run --stage finish'] })
    expect(partNext(p(8, { approvals: { ...ALL_OK, final: false } }))).toMatchObject({ approval: 'final' })
    expect(partNext(p(8, { approvals: ALL_OK })).kind).toBe('post')
    expect(partNext(p(8, { approvals: ALL_OK, posted: { youtube: true, instagram: false } })))
      .toEqual({ kind: 'done', text: 'Posted. Add the Instagram link if it goes up there too.' })
  })
  it('a failed stage says so and offers the re-run', () => {
    const s = p(2, { approvals: { ...NONE, story: true }, failed: { stage: 'timing', error: 'no phrases' } })
    expect(partNext(s)).toMatchObject({ kind: 'run', text: expect.stringMatching(/^timing failed: no phrases\./) })
  })
  it('stepper: done steps, one current step, the rest to do', () => {
    const at = (s: PartState) => partSteps(s).map((x) => `${x.key}:${x.status}`).join(' ')
    expect(at(p(0))).toMatch(/^story:current voice:todo/)
    expect(at(p(1))).toMatch(/^story:review/)
    expect(at(p(5, { approvals: GATES }))).toMatch(/^story:done voice:done plan:done stills:current final:todo/)
    expect(at(p(5, { approvals: GATES, files: { voice: true, stillsSheet: true } }))).toContain('stills:review')
    expect(at(p(5, { approvals: GATES, busy: 'job 1' }))).toContain('stills:running')
    expect(at(p(2, { approvals: { ...NONE, story: true }, stages: { ...state(2).stages, timing: 'failed' } }))).toContain('voice:failed')
    expect(at(p(8, { approvals: ALL_OK, posted: { youtube: true, instagram: false } })))
      .not.toMatch(/current|todo/)
  })
})

import { partSteps } from './partSteps'

import { buildSetPrompt, importSet } from './setPrompt'

describe('build a set with AI', () => {
  it('prompt names the thing, a suggested id, the taken ids and the stage rule', () => {
    const p = buildSetPrompt('Beach Bar', ['room', 'kitchen'])
    expect(p).toContain('**Beach Bar**')
    expect(p).toContain('"id": "beach-bar"')
    expect(p).toContain('NOT be one of: room, kitchen')
    expect(p).toContain('STAGE CLEARANCE')
  })
  it('prompt takes the name, the details and a story id separately', () => {
    const p = buildSetPrompt('Corner Bakery', ['room'], 'glass counter, bread shelves', 'bakery')
    expect(p).toContain('"id": "bakery", "name": "Corner Bakery"')
    expect(p).toContain('What it should look like: glass counter, bread shelves')
    expect(buildPrompt('Baguette', []).includes('What it should look like')).toBe(false)
  })
  it('imports a fenced reply, a sets file, and rejects junk', () => {
    const reply = 'Here:\n```json\n{"id": "Beach!", "name": "Beach", "kind": "outdoor", "floor": "#f2d8a0", "back": "nope", "pieces": [{"shape": "ball", "at": [3, 1, -3], "size": [0.5], "color": "#43aa8b", "backdrop": true}]}\n```'
    const { set } = importSet(reply)
    expect(set).toEqual({ id: 'beach', name: 'Beach', kind: 'outdoor', floor: '#f2d8a0', back: '#f6e7c8', lights: [], shafts: [],
      pieces: [{ shape: 'ball', at: [3, 1, -3], size: [0.5], color: '#43aa8b', backdrop: true }] })
    expect(importSet('{"sets": [{"name": "Den", "pieces": []}]}').set).toMatchObject({ id: 'den', kind: 'indoor' })
    expect(importSet('no json here').error).toMatch(/Not valid JSON/)
    expect(importSet('{"pieces": [{"shape": "box", "at": [0, 0, -2], "size": [1, 1]}]}').error).toMatch(/Piece #1/)
  })
})

describe('creature prompt', () => {
  it('teaches the chosen rig with its parts and a built-in example, and avoids taken ids', async () => {
    const { buildCreaturePrompt } = await import('./creatures')
    const p = buildCreaturePrompt('Dog', 'quadruped', ['cat', 'horse'], 'floppy ears')
    expect(p).toContain('"id": "dog"')
    expect(p).toContain('leg_front (required)')
    expect(p).toContain('must NOT be one of: cat, horse')
    expect(p).toContain('floppy ears')
    expect(p).toContain('"id":"cat"') // the built-in quadruped as the example
  })
  it('imports a fenced reply, a {"creatures": [...]} file, and refuses a bad rig', async () => {
    const { importCreature } = await import('./creatures')
    const body = '"parts": {"body": [{"shape": "circle", "pts": [[0, -50]], "r": 40, "fill": "$main"}]}'
    const { creature } = importCreature(`Here:\n\`\`\`json\n{"id": "Blob Fish", "name": "Blob", "rig": "crawler", ${body}}\n\`\`\``)
    expect(creature?.id).toBe('blob-fish')
    expect(creature?.accent).toBe('#3a2a1e')
    expect(importCreature(`{"creatures": [{"name": "Worm", "rig": "crawler", ${body}}]}`).creature?.id).toBe('worm')
    expect(importCreature(`{"name": "X", "rig": "fish", ${body}}`).error).toMatch(/rig/)
    expect(importCreature('{"name": "X", "rig": "bird"}').error).toMatch(/body/)
  })
  it('a humanoid is a build, not a drawing: its own prompt, imported without parts', async () => {
    const { buildCreaturePrompt, importCreature } = await import('./creatures')
    const p = buildCreaturePrompt('Giant', 'humanoid', ['human'], 'very tall')
    expect(p).toContain('"build"')
    expect(p).not.toContain('Coordinate space')
    const { creature } = importCreature('```json\n{"id": "giant", "name": "Giant", "rig": "humanoid", "build": {"leg": 1.3, "head_color": "#c68e5a"}}\n```')
    expect(creature).toMatchObject({ rig: 'humanoid', parts: {}, joints: {}, build: { leg: 1.3, head: 1, head_color: '#c68e5a' } })
  })
})

describe('action prompt', () => {
  it('teaches the keyframe format, avoids taken ids and passes the brief', async () => {
    const { buildActionPrompt } = await import('./actionPrompt')
    const p = buildActionPrompt('Bow', ['wave', 'salute'], 'deep, slow')
    expect(p).toContain('"id": "bow"')
    expect(p).toContain('must NOT be one of: wave, salute')
    expect(p).toContain('deep, slow')
    expect(p).toContain('"id":"salute"') // an example in the exact format
  })
  it('imports a fenced reply (keys sorted, gaps filled), an {"actions": [...]} file, and refuses bad keys', async () => {
    const { importAction } = await import('./actionPrompt')
    const { action } = importAction('Sure!\n```json\n{"id": "Deep Bow", "name": "Bow", "duration": 2, "loop": false, "keys": [{"t": 0.6, "lean": 25}, {"t": 0}]}\n```')
    expect(action).toMatchObject({ id: 'deep-bow', duration: 2, loop: false })
    expect(action?.keys.map((k) => k.t)).toEqual([0, 0.6])
    expect(action?.keys[0]).toEqual({ t: 0, arms: null, legs: null, knees: null, lean: 0, ease: 'in-out', snap: false, prop_turn: 0, prop_move: null })
    expect(importAction('{"actions": [{"name": "Clap", "keys": [{"t": 0}]}]}').action).toMatchObject({ id: 'clap', loop: true, duration: 1.5 })
    expect(importAction('{"keys": [{"t": 0, "legs": [-100, 6]}]}').error).toMatch(/Key #1: "legs"/)
    expect(importAction('{"keys": [{"t": 0, "legs": [0, 90], "knees": [90, 200]}]}').error).toMatch(/Key #1: "knees"/)
    expect(importAction('{"keys": [{"t": 0, "arms": [[200, -190], [360, 90]]}]}').action?.keys[0].arms).toEqual([[-160, 170], [0, 90]]) // rotations wrap
    expect(importAction('{"keys": [{"t": 0, "arms": [[1, 2, 3], [0, 0]]}]}').error).toMatch(/"arms"/)
    expect(importAction('{"keys": [{"t": 2}]}').error).toMatch(/"t"/)
    expect(importAction('{"facing": "side", "keys": [{"t": 0, "arms": [[60, -30], [90, 0]]}]}').error).toMatch(/elbow only bends forward/)
    expect(importAction('{"facing": "camera", "keys": [{"t": 0, "arms": [[-60, -30], [60, 30]]}]}').action).toBeTruthy()
    expect(importAction('{"name": "X"}').error).toMatch(/keys/)
  })
})

describe('needsYou', async () => {
  const { needsYou } = await import('./partSteps')
  it('circles review cells and the creator-owned current step only', () => {
    expect(needsYou({ key: 'stills', status: 'review' })).toBe(true)
    expect(needsYou({ key: 'voice', status: 'current' })).toBe(true)
    expect(needsYou({ key: 'plan', status: 'current' })).toBe(false) // a job does it
    expect(needsYou({ key: 'post', status: 'done' })).toBe(false)
  })
})

import { slugify } from './slug'

describe('slugify', () => {
  it('makes a library id from a name', () => {
    expect(slugify('  Café Chair!! ')).toBe('cafe-chair')
    expect(slugify('--Big  Red--Hat--')).toBe('big-red-hat')
    expect(slugify('!!!')).toBe('')
  })
})

describe('nextSteps with a TTS voice', () => {
  const base = { stages: {}, approvals: { ...NONE, story: true }, files: { voice: false, stillsSheet: false }, castApproved: true }
  it('never makes the voice by itself: it waits for the Generate voice button', () => {
    expect(nextSteps({ ...base, tts: true })).toEqual({ steps: [], stop: expect.stringMatching(/Generate voice/) })
    expect(nextSteps(base).stop).toMatch(/^voice\.mp3/)
  })
  it('a voice that exists is checked and timed, and tts is never planned', () => {
    const p = nextSteps({ ...base, tts: true, files: { voice: true, stillsSheet: false } })
    expect(p.steps).toEqual(['run --stage import_check', 'run --stage timing'])
  })
})

describe('parseProgress for the tts step', () => {
  it('counts lines as their voice arrives', () => {
    expect(parseProgress(['tts: 0 of 10 lines cached, fetching 10 from http://x', 'line 4/10'])).toBe(0.4)
    expect(parseProgress(['The skeleton line 4/10 of the story is long'])).toBeNull() // only the tts progress line
  })
})
