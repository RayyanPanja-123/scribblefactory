import { describe, expect, it } from 'vitest'
import { placeCard } from './tourPlace'

const card = { width: 300, height: 150 }
describe('placeCard', () => {
  it('no target: centred', () => expect(placeCard(null, card, 1000, 800)).toEqual({ left: 350, top: 325 }))
  it('below the target when it fits', () => {
    expect(placeCard({ left: 100, top: 20, width: 40, height: 40 }, card, 1000, 800)).toEqual({ left: 12, top: 74 })
  })
  it('above when there is no room below (bottom-right button)', () => {
    const p = placeCard({ left: 940, top: 740, width: 48, height: 48 }, card, 1000, 800)
    expect(p.top).toBe(740 - 14 - 150)
    expect(p.left).toBe(1000 - 300 - 12) // clamped inside the viewport
  })
  it('never leaves the viewport horizontally', () => {
    expect(placeCard({ left: 0, top: 10, width: 10, height: 10 }, card, 1000, 800).left).toBe(12)
  })
})
