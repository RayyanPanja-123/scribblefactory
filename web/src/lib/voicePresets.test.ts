import { describe, expect, it } from 'vitest'
import { blankPreset, getField, outOfRange, setField } from './voicePresets'

describe('voicePresets', () => {
  it('reads and writes nested and flat fields', () => {
    const p = blankPreset()
    setField(p, 'compressor.ratio', 6)
    setField(p, 'speed_rate', 1.3)
    expect([getField(p, 'compressor.ratio'), p.compressor.ratio, getField(p, 'speed_rate')]).toEqual([6, 6, 1.3])
  })
  it('flags values the server would refuse', () => {
    const p = blankPreset()
    expect(outOfRange(p)).toEqual([])
    setField(p, 'speed_rate', 9)
    setField(p, 'compressor.ratio', NaN)
    expect(outOfRange(p)).toEqual(['compressor.ratio', 'speed_rate'])
  })
})
