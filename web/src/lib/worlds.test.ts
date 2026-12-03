import { describe, expect, it } from 'vitest'
import { formatVia, mapView, parseVia, routePoints, setLabel } from './worlds'

describe('worlds', () => {
  it('parses and formats route bends', () => {
    expect(parseVia('10, -20; 30 5')).toEqual({ via: [[10, -20], [30, 5]] })
    expect(parseVia('')).toEqual({ via: [] })
    expect(parseVia('10; 3').err).toMatch(/not “x, z”/)
    expect(parseVia('a, b').err).toBeTruthy()
    expect(formatVia([[10, -20], [30, 5]])).toBe('10, -20; 30, 5')
  })
  it('fits every place and landmark in a square view', () => {
    const w = { places: [{ set: 'a', at: [0, 0] as [number, number], heading: 0 }, { set: 'b', at: [100, 40] as [number, number], heading: 0 }],
      landmarks: [{ shape: 'ball' as const, at: [-80, 0, 20] as [number, number, number], size: [10], color: '#fff' }] }
    const [x, z, wd, ht] = mapView(w)
    expect(wd).toBe(ht)
    expect(x).toBeLessThanOrEqual(-90 - 30)
    expect(x + wd).toBeGreaterThanOrEqual(110 + 30)
    expect(z).toBeLessThanOrEqual(0)
    expect(mapView({ places: [] })).toEqual([-50, -50, 100, 100])
  })
  it('joins a route from its start place through its bends to its end', () => {
    const w = { places: [{ set: 'a', at: [0, 0] as [number, number], heading: 0 }, { set: 'b', at: [50, 0] as [number, number], heading: 0 }] }
    expect(routePoints(w, { id: 'r', start: 'a', end: 'b', via: [[25, 10]], surface: 'road', width: 3 })).toEqual([[0, 0], [25, 10], [50, 0]])
    expect(routePoints(w, { id: 'r', start: 'a', end: 'zz', via: [], surface: 'road', width: 3 })).toEqual([])
  })
  it('names a set', () => {
    expect(setLabel('dirt_road')).toBe('Dirt road')
    expect(setLabel('x', { x: 'The X' })).toBe('The X')
  })
})

describe('landmark shapes', () => {
  it('start sizes have the number of values the server expects', async () => {
    const { LANDMARK_SHAPES } = await import('./worlds')
    const need = { mountain: 2, mound: 2, box: 3, cyl: 3, ball: 1 }
    for (const [k, s] of Object.entries(LANDMARK_SHAPES)) {
      expect(s.size).toHaveLength(need[k as keyof typeof need])
      expect(s.start).toHaveLength(need[k as keyof typeof need])
    }
  })
})
