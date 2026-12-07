// "Run next": ONE pipeline step per click, then a human approval before the next one unlocks. Nothing chains
// (Story -> Voice -> Plan shots -> Stills -> Final), and the TTS voice is never run from here: it has its own button.
// Steps are job step strings (see api/main.py JOB_COMMANDS). Re-queuing an up-to-date stage is safe:
// run_stage skips it when its inputs hash the same.

export type StageStatus = 'pending' | 'running' | 'done' | 'failed'

export interface PipelineState {
  stages: Partial<Record<string, StageStatus>>
  approvals: { story: boolean; voice: boolean; plan: boolean; stills: boolean; final: boolean }
  files: { voice: boolean; stillsSheet: boolean }
  castApproved: boolean // every series cast member approved (the stills render refuses otherwise)
  tts?: boolean // the part's voice comes from the TTS server (the tts stage makes voice.mp3): nothing to upload
}

export interface Plan {
  steps: string[]
  stop: string | null // the human gate the plan stops before; null = nothing left to do
}

export const GATE_STAGES: Record<'story' | 'voice' | 'plan', string[]> = { story: ['prep'], voice: ['import_check', 'timing'], plan: ['shots', 'validate'] }
const FINISH_STRETCH = ['render', 'audio', 'finish']

export function nextSteps(s: PipelineState): Plan {
  if (Object.values(s.stages).includes('running')) return { steps: [], stop: 'a stage is running' }
  const todo = (stages: string[]) => stages.filter((st) => s.stages[st] !== 'done').map((st) => (st === 'render' ? 'render' : `run --stage ${st}`))
  // one step: run what is not done, else wait for its approval
  const gate = (name: 'story' | 'voice' | 'plan'): Plan | null => {
    if (s.approvals[name]) return null
    return { steps: todo(GATE_STAGES[name]), stop: `${name} approval` }
  }

  const story = gate('story')
  if (story) return story
  if (!s.files.voice) return { steps: [], stop: s.tts ? 'voice.mp3: press Generate voice in the Voice tab' : 'voice.mp3: make it on freetts.ai and upload it in the Voice card' }
  const voice = gate('voice')
  if (voice) return voice
  const plan = gate('plan')
  if (plan) return plan

  if (!s.approvals.stills) {
    if (!s.castApproved) return { steps: [], stop: 'cast approval: check the cast sheet' }
    return { steps: s.files.stillsSheet ? [] : ['render-stills'], stop: 'stills approval' }
  }
  return { steps: s.approvals.final ? [] : todo(FINISH_STRETCH), stop: s.approvals.final ? null : 'final approval' }
}
