// "Run next": the CLI steps from the current stage statuses up to the next human gate. The gates are the voice
// files, the stills and the final video; the TTS voice is never run from here (it has its own button).
// Steps are job step strings (see api/main.py JOB_COMMANDS). Re-queuing an up-to-date stage is safe:
// run_stage skips it when its inputs hash the same, so once one step is planned, every later automatic step
// in the same stretch is planned too (its inputs may have changed).

export type StageStatus = 'pending' | 'running' | 'done' | 'failed'

export interface PipelineState {
  stages: Partial<Record<string, StageStatus>>
  approvals: { voice: boolean; stills: boolean; final: boolean }
  files: { voice: boolean; stillsSheet: boolean }
  castApproved: boolean // every series cast member approved (the stills render refuses otherwise)
  tts?: boolean // the part's voice comes from the TTS server (the tts stage makes voice.mp3): nothing to upload
}

export interface Plan {
  steps: string[]
  stop: string | null // the human gate the plan stops before; null = nothing left to do
}

const VOICE_STRETCH = ['import_check', 'timing']
const PLAN_STRETCH = ['shots', 'validate']
const FINISH_STRETCH = ['render', 'audio', 'finish']

export function nextSteps(s: PipelineState): Plan {
  if (Object.values(s.stages).includes('running')) return { steps: [], stop: 'a stage is running' }
  const done = (st: string) => s.stages[st] === 'done'
  const steps: string[] = []
  const chain = (stages: string[]) => { for (const st of stages) if (steps.length || !done(st)) steps.push(st === 'render' ? 'render' : `run --stage ${st}`) }

  chain(['prep'])
  if (!s.files.voice) return { steps, stop: s.tts ? 'voice.mp3: press Generate voice in the Voice tab' : 'voice.mp3: make it on freetts.ai and upload it in the Voice card' }
  chain(VOICE_STRETCH)
  if (!s.approvals.voice) return { steps, stop: 'voice approval' }

  chain(PLAN_STRETCH)
  if (!s.approvals.stills) {
    if (!s.castApproved) return { steps, stop: 'cast approval: check the cast sheet' }
    if (steps.length || !s.files.stillsSheet) steps.push('render-stills')
    return { steps, stop: 'stills approval' }
  }

  chain(FINISH_STRETCH)
  return { steps, stop: s.approvals.final ? null : 'final approval' }
}
