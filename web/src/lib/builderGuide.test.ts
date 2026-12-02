import { describe, expect, it } from 'vitest'
import { buildBuilderGuide } from './builderGuide'
import { buildObjectPrompt, importObject } from './objectPrompt'
import { buildSetPrompt, importSet } from './setPrompt'

const json = (text: string, n = 0) => [...text.matchAll(/```json\n([\s\S]*?)\n```/g)][n][1]

describe('builder guides', () => {
  it('each guide makes the chat ask first, lists the taken ids and carries the full spec', () => {
    for (const k of ['set', 'prop', 'item'] as const) {
      const g = buildBuilderGuide(k, ['taken-one'])
      expect(g).toContain('How this chat works')
      expect(g).toContain('Do NOT write any JSON in that first reply')
      expect(g).toContain('taken-one')
      expect(g).toContain('Check before you reply')
    }
    expect(buildBuilderGuide('set', [])).toContain('"texture"')
    expect(buildBuilderGuide('item', [])).toContain('look "card"')
  })
  it('the one-shot prompts share the same spec and fix the id', () => {
    expect(buildSetPrompt('Hay Barn', ['room'])).toContain('"id": "hay-barn", "name": "Hay Barn"')
    expect(buildObjectPrompt('Camp Fire', [])).toContain('"id": "camp-fire"')
  })
})

describe('the examples in the guides import cleanly', () => {
  it('the outdoor set example keeps its textures and use_for', () => {
    const r = importSet(json(buildBuilderGuide('set', []), 1))
    expect(r.error).toBeUndefined()
    expect(r.set!.use_for).toContain('farm')
    expect(r.set!.pieces!.filter((p) => p.texture).length).toBeGreaterThan(5)
  })
  it('a card example keeps its shapes, states, anims, emitters', () => {
    const g = buildBuilderGuide('item', [])
    const fire = importObject('```json\n' + json(g, 1) + '\n```')
    expect(fire.error).toBeUndefined()
    expect(fire.object).toMatchObject({ look: 'card', states: ['lit', 'out'] })
    expect(fire.object!.emitters).toHaveLength(2)
    expect(fire.object!.shapes!.length).toBeGreaterThan(4)
    const wagon = importObject('```json\n' + json(g, 2) + '\n```')
    expect(wagon.object).toMatchObject({ seats: [[-0.15, 0.55], [0.35, 0.55]], clip_y: 0.6, params: { main: '#a8452f' } })
  })
  it('a pieces item keeps textures', () => {
    const r = importObject('```json\n' + json(buildBuilderGuide('item', []), 0) + '\n```')
    expect(r.object!.pieces[0]).toMatchObject({ texture: 'wood' })
    expect(r.object!.carry_mode).toBe('two-hand')
  })
})
