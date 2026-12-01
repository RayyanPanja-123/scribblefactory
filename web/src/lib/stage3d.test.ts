import { describe, expect, it } from 'vitest'
import { ANGLES, atLine, camLine, clampToStage, crowded, defaultSpots, orbit, orbitOf } from './stage3d'

describe('stage3d', () => {
  it('clamps drops onto the stage', () => {
    expect(clampToStage(5, 3)).toEqual({ x: 2, z: 0.6 })
    expect(clampToStage(-1.23456, -2)).toEqual({ x: -1.235, z: -0.9 })
  })
  it('flags actors closer than the validator allows', () => {
    expect(crowded([{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 0.5, z: 0 }, { id: 'c', x: 1.6, z: 0 }])).toEqual(['a', 'b'])
    expect(crowded([{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 0.2, z: -0.9 }])).toEqual([])
  })
  it('orbit and orbitOf round-trip', () => {
    const w = ANGLES.wide, o = orbitOf(w), v = orbit(w.target, o.yaw, o.pitch, o.dist, w.fov)
    v.pos.forEach((n, i) => expect(n).toBeCloseTo(w.pos[i], 5))
  })
  it('writes the directives the story check parses', () => {
    expect(camLine('close')).toBe('@cam close')
    expect(camLine({ pos: [0, 1.2, 3], target: [0, 1, 0], fov: 55 })).toBe('@cam at 0 1.2 3 look 0 1 0 fov 55')
    expect(atLine({ id: 'kai', x: -1.2, z: 0, facing: 'right' })).toBe('@at kai: -1.2 0 right')
  })
  it('stands unpinned cast where the planner does', () => {
    expect(defaultSpots(['a', 'b']).map((s) => [s.x, s.z])).toEqual([[-1, 0], [1, 0]])
    expect(defaultSpots(['a', 'b', 'c']).map((s) => [s.x, s.z])).toEqual([[-1, 0], [0, -0.45], [1, -0.9]])
    expect(defaultSpots(['a']).map((s) => s.x)).toEqual([0])
  })
})
