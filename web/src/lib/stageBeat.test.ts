import { describe, expect, it } from 'vitest'
import { applyState, stateAt } from './stageBeat'
import { parseStory, writeStory } from './storyPaint'

const MD = `# T

@set street
@cast kai, amy
Kai walked in.
@at kai: -1 0 right
@cam at 0 1.2 3 look 0 1 0 fov 55 push_in
@do amy: wave
Amy waved.
@crowd cheer 6
They cheered.
`
const rows = (b: { rows: { name: string; arg: string }[] }) => b.rows.map((r) => `${r.name} ${r.arg}`)

describe('stageBeat', () => {
  it('reads the stage out of a beat', () => {
    const p = parseStory(MD), s = stateAt(p.beats, 1)
    expect(s.setId).toBe('street')
    expect(s.cast).toEqual(['kai', 'amy'])
    expect(s.placed).toEqual([{ id: 'kai', x: -1, z: 0, facing: 'right' }])
    expect(s.cam).toMatchObject({ preset: null, rest: ['push_in'], view: { fov: 55 } })
    expect(stateAt(p.beats, 2).crowd).toEqual({ mood: 'cheer', n: 6 })
    expect(stateAt(p.beats, 2).placed).toEqual([]) // @at belongs to its own beat
  })
  it('writes back only what changed and keeps unmanaged rows', () => {
    const p = parseStory(MD), s = stateAt(p.beats, 1)
    s.placed = [{ id: 'amy', x: 1.2, z: -0.4, facing: 'left' }]
    s.cam = { preset: 'close', view: s.cam!.view, rest: ['push_in'] }
    applyState(p.beats[1], s.base, s)
    expect(rows(p.beats[1])).toEqual(['do amy: wave', 'at amy: 1.2 -0.4 left', 'cam close push_in'])
    expect(writeStory(p)).toContain('@set street')
  })
  it('a new set and crowd go in the beat, an unchanged one writes nothing new', () => {
    const p = parseStory('# T\n\n@set street\n@cast kai\nOne.\nTwo.\n'), s = stateAt(p.beats, 1)
    s.setId = 'room'; s.crowd = { mood: 'gasp', n: 4 }
    applyState(p.beats[1], s.base, s)
    expect(rows(p.beats[1])).toEqual(['set room', 'crowd gasp 4'])
    const t = stateAt(p.beats, 1)
    applyState(p.beats[1], t.base, t)
    expect(rows(p.beats[1])).toEqual(['set room', 'crowd gasp 4'])
  })
})
