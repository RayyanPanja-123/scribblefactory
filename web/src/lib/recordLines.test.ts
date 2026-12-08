import { describe, expect, it } from 'vitest'
import { firstOpen, litAt, recordable, replayWords, syllables, wordTimes, type RecLine } from './recordLines'

const L = (line: number, status: RecLine['status']): RecLine => ({ line, text: 'x', speaker: null, status })

describe('recordLines', () => {
  it('resumes at the first line that is not approved, skipping silent ones', () => {
    expect(firstOpen([L(1, 'approved'), L(2, 'silent'), L(3, 'changed'), L(4, 'none')])).toBe(2)
    expect(firstOpen([L(1, 'approved'), L(2, 'silent')])).toBe(-1)
    expect(recordable([L(1, 'none'), L(2, 'silent')])).toHaveLength(1)
  })
  it('counts syllables roughly, at least one', () => {
    expect(syllables('sea')).toBe(1)
    expect(syllables('emperor')).toBe(3)
    expect(syllables('...')).toBe(1)
  })
  it('lights words in order, longer words and sentence ends taking longer, faster when asked', () => {
    const t = wordTimes(['The', 'emperor', 'marched.', 'And'])
    expect(t[0]).toBe(0)
    expect(t[2] - t[1]).toBeGreaterThan(t[1] - t[0])
    expect(t[3] - t[2]).toBeGreaterThan(wordTimes(['marched', 'And'])[1]) // the full stop adds a breath
    expect(wordTimes(['a', 'b'], 5)[1]).toBeLessThan(wordTimes(['a', 'b'], 2)[1])
    expect(litAt(t, -1)).toBe(-1)
    expect(litAt(t, t[2] + 0.01)).toBe(2)
  })
  it('replays with the real word times when they fit the line', () => {
    const r = { tip: '', wps: 2, words: [], timings: [[0.1, 0.3], [0.4, 0.9]] as [number, number][] }
    expect(replayWords(r, ['a', 'b'])).toEqual([0.1, 0.4])
    expect(replayWords(r, ['a', 'b', 'c'])).toHaveLength(3) // a mismatch: the paced times
  })
})
