import { describe, expect, it } from 'vitest'
import { buildActionPrompt } from './actionPrompt'
import { buildBuilderGuide } from './builderGuide'
import { buildCreaturePrompt } from './creatures'
import { buildWardrobePrompt } from './wardrobe'
import { buildObjectPrompt, importObject } from './objectPrompt'
import { buildSetPrompt, importSet } from './setPrompt'

const json = (text: string, n = 0) => [...text.matchAll(/```json\n([\s\S]*?)\n```/g)][n][1]

describe('builder guides', () => {
  it('each guide makes the chat ask first, lists the taken ids and carries the full spec', () => {
    for (const k of ['set', 'prop', 'item', 'wardrobe', 'creature', 'action'] as const) {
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

describe('the wardrobe, creature and action guides', () => {
  it('teach every slot, every rig and the angle rules', () => {
    const w = buildBuilderGuide('wardrobe', ['cap'])
    for (const slot of ['hair', 'facial_hair', 'headwear', 'top', 'legwear', 'footwear', 'back', 'accessory', 'face']) expect(w).toContain(slot)
    expect(w).toContain('"slot": "<slot>"')
    const c = buildBuilderGuide('creature', ['cat'])
    for (const rig of ['bird', 'quadruped', 'biped', 'crawler', 'humanoid']) expect(c).toContain(rig)
    expect(c).toContain('Humanoid format')
    expect(buildBuilderGuide('action', ['wave'])).toContain('Angles (degrees')
  })
  it('the one-shot prompts still fix the id', () => {
    expect(buildWardrobePrompt('Red Hat', 'headwear', [])).toContain('"id": "red_hat", "name": "Red Hat", "slot": "headwear"')
    expect(buildCreaturePrompt('Goose', 'bird', [])).toContain('"id": "goose", "name": "Goose", "rig": "bird"')
    expect(buildActionPrompt('Bow', [])).toContain('"id": "bow", "name": "Bow"')
  })
})

describe('the world builder', () => {
  it('lists the usable sets and its example imports cleanly', async () => {
    const { importWorld } = await import('./worldPrompt')
    const g = buildBuilderGuide('world', ['rome'], ['countryside (Countryside)', 'orchard'])
    expect(g).toContain('How this chat works')
    expect(g).toContain('rome')
    expect(g).toContain('countryside (Countryside)')
    const r = importWorld(json(g, 0))
    expect(r.error).toBeUndefined()
    expect(r.world).toMatchObject({ id: 'river-valley' })
    expect(r.world!.places).toHaveLength(3)
    expect(r.world!.routes![1]).toMatchObject({ surface: 'river', via: [[100, 80], [80, 120]] })
    expect(importWorld('{"places": [{"set": 1}]}').error).toMatch(/Place #1/)
    expect(importWorld('nope').error).toMatch(/Not valid JSON/)
  })
})
