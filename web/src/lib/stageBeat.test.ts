import { describe, expect, it } from 'vitest'
import { applyState, mergeShot, stateAt } from './stageBeat'
import { parseStory, writeStory } from './storyPaint'

const MD = `# T

@set street
@cast kai, amy
Kai walked in.
@at kai: -1 0 right
@cam at 0 1.2 3 look 0 1 0 fov 55 push_in
@do amy: eat apple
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
    expect(rows(p.beats[1])).toEqual(['do amy: eat apple', 'at amy: 1.2 -0.4 left', 'cam close push_in'])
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
  it('items and held props round-trip, a set change drops items', () => {
    const p = parseStory('# T\n\n@set street\n@cast kai\nOne.\n@item ship: saucer stage at 1.5\n@hold kai: flag\nTwo.\nThree.\n')
    const s = stateAt(p.beats, 1)
    expect(s.items).toEqual([{ tag: 'ship', object: 'saucer', x: 1.5 }])
    expect(s.holds).toEqual([{ id: 'kai', prop: 'flag', hand: 'right' }])
    expect(stateAt(p.beats, 2).items).toEqual(s.items) // an item stays until removed
    const t = stateAt(p.beats, 2)
    t.items = []
    applyState(p.beats[2], t.base, t)
    expect(rows(p.beats[2])).toEqual(['item ship: remove'])
    const u = stateAt(p.beats, 1)
    u.items = [{ tag: 'ship', object: 'saucer', x: -1 }]; u.holds = []
    applyState(p.beats[1], u.base, u)
    expect(rows(p.beats[1])).toEqual(['item ship: saucer stage at -1'])
  })
  it('walks and camera moves round-trip', () => {
    const p = parseStory('# T\n\n@set street\n@cast kai\nOne.\n@at kai: -1 0\n@to kai: 1.5 -0.2\n@cam push_in fast\nTwo.\n')
    const s = stateAt(p.beats, 1)
    expect(s.moves).toEqual([{ id: 'kai', x: 1.5, z: -0.2 }])
    expect(s.cam).toMatchObject({ preset: '', rest: ['push_in', 'fast'] })
    s.moves = [{ id: 'kai', x: 0.5, z: 0 }]
    s.cam = { ...s.cam!, preset: 'close' }
    applyState(p.beats[1], s.base, s)
    expect(rows(p.beats[1])).toEqual(['at kai: -1 0 camera', 'to kai: 0.5 0', 'cam close push_in fast'])
    s.cam = { ...s.cam!, preset: '' }
    applyState(p.beats[1], s.base, s)
    expect(rows(p.beats[1]).at(-1)).toBe('cam push_in fast')
  })
  it('looks carry over and item states ride on the place row', () => {
    const p = parseStory('# T\n\n@set street\n@cast kai\n@look kai: armor\nOne.\n@item pod: capsule stage at 1 open\nTwo.\nThree.\n')
    expect(stateAt(p.beats, 0).looks).toEqual({ kai: 'armor' })
    const s = stateAt(p.beats, 2)
    expect(s.looks).toEqual({ kai: 'armor' }) // carried
    expect(s.items).toEqual([{ tag: 'pod', object: 'capsule', x: 1, state: 'open' }])
    s.looks = {}
    s.items = [{ tag: 'pod', object: 'capsule', x: 1, state: 'closed' }]
    applyState(p.beats[2], s.base, s)
    expect(rows(p.beats[2])).toEqual(['look kai: default', 'item pod: capsule stage at 1 closed'])
    s.looks = { kai: 'armor' }
    applyState(p.beats[2], s.base, s)
    expect(rows(p.beats[2])).toEqual(['item pod: capsule stage at 1 closed']) // same as carried: no row
  })
  it('saving one shot keeps the others as saved and places a new shot after its saved neighbour', () => {
    const snap = [{ id: 1, beat: 'a0' }, { id: 2, beat: 'b0' }, { id: 3, beat: 'c0' }]
    expect(mergeShot(snap, [1, 2, 3], ['a1', 'b1', 'c1'], 1).map((s) => s.beat)).toEqual(['a0', 'b1', 'c0']) // only shot 2
    expect(mergeShot(snap, [1, 4, 2, 3], ['a1', 'new', 'b1', 'c1'], 1).map((s) => s.beat)).toEqual(['a0', 'new', 'b0', 'c0']) // new, after shot 1
    expect(mergeShot(snap, [5, 4, 1, 2, 3], ['x', 'y', 'a', 'b', 'c'], 1).map((s) => s.beat)).toEqual(['y', 'a0', 'b0', 'c0']) // nothing saved before it: first
    expect(snap.map((s) => s.beat)).toEqual(['a0', 'b0', 'c0']) // the snapshot is untouched
  })
  it('item actions round-trip as @do and leave other @do rows alone', () => {
    const p = parseStory('# T\n\n@set street\n@cast kai, amy\n@item b: bench stage at 1\nOne.\n@do kai: sit b\n@do amy: eat apple\nTwo.\n')
    const s = stateAt(p.beats, 1)
    expect(s.dos).toEqual([{ id: 'kai', action: 'sit', tag: 'b' }])
    s.dos = [{ id: 'kai', action: 'open', tag: 'b' }]
    applyState(p.beats[1], s.base, s)
    expect(rows(p.beats[1])).toEqual(['do amy: eat apple', 'do kai: open b'])
    s.dos = []
    applyState(p.beats[1], s.base, s)
    expect(rows(p.beats[1])).toEqual(['do amy: eat apple'])
  })
  it('fight rows: holds carry with hands, aimed actions and faces round-trip', () => {
    const p = parseStory(['# T', '', '@set street', '@cast jedi, sith', 'One.', '@hold jedi: saber both', 'Two.', '@do jedi: swing sith', '@face sith: angry', 'Three.', ''].join('\n'))
    const acts = ['swing']
    expect(stateAt(p.beats, 2, acts).holds).toEqual([{ id: 'jedi', prop: 'saber', hand: 'both' }]) // carried from shot 2
    const s = stateAt(p.beats, 2, acts)
    expect(s.dos).toEqual([{ id: 'jedi', action: 'swing', tag: 'sith' }])
    expect(s.faces).toEqual({ sith: 'angry' })
    s.holds = []; s.dos = []; s.faces = {}
    applyState(p.beats[2], s.base, s, acts)
    expect(rows(p.beats[2])).toEqual(['hold jedi: none']) // let go; the do / face rows are gone
    s.holds = [{ id: 'jedi', prop: 'pistol', hand: 'left' }]; s.dos = [{ id: 'sith', action: 'swing', tag: 'jedi' }]
    applyState(p.beats[2], s.base, s, acts)
    expect(rows(p.beats[2])).toEqual(['hold jedi: pistol left', 'do sith: swing jedi'])
  })
})
