import { describe, expect, it } from 'vitest'
import { fixPrompt, parseFilmReply, anchorString, argFields, diagnosticsOf, driveFields, kitsOfKind, newShot, parseLoose, sentenceAnchor, sentenceOf, showLoose, starterSpec, uniqueId, type Kit } from './filmSpec'

const kit = (o: Partial<Kit>): Kit => ({ src: 'kits.js', status: 'lib', kind: 'prop', tags: [], summary: '', ...o })
const SENT = [{ n: 1, text: 'One.', start: 0, end: 1 }, { n: 2, text: 'Two.', start: 2, end: 3 }, { n: 3, text: 'Three.', start: 4, end: 5 }]

describe('film spec helpers', () => {
  it('lists constructor arguments, positional first, and the drive arguments the composer does not fill', () => {
    const k = kit({ ctor: { positional: [{ name: 'h', type: 'number', default: 1 }], options: { col: { type: 'color', default: '#fff' } } },
      drive: { method: 'at', args: [{ name: 't', type: 'time' }, { name: 'on', type: 'number' }, { name: 'u', type: 'progress' }] } })
    expect(argFields(k).map((a) => [a.name, a.positional])).toEqual([['h', true], ['col', false]])
    expect(driveFields(k).map((a) => a.name)).toEqual(['on'])
    expect(driveFields(kit({ drive: { method: 'generic' } })).map((a) => a.name)).toEqual(['opacity'])
    expect(argFields(undefined)).toEqual([])
  })
  it('offers only catalog kits that exist as code', () => {
    const kits = { b: kit({}), a: kit({}), x: kit({ status: 'to-extract' }), s: kit({ kind: 'stage' }), h: kit({ kind: 'helper' }) }
    expect(kitsOfKind(kits, 'prop', 'label').map(([n]) => n)).toEqual(['a', 'b'])
    expect(kitsOfKind(kits, 'stage').map(([n]) => n)).toEqual(['s'])
  })
  it('makes unique ids', () => {
    expect(uniqueId('mast', ['a'])).toBe('mast')
    expect(uniqueId('mast', ['mast', 'mast2'])).toBe('mast3')
  })
  it('reads and writes sentence anchors', () => {
    expect(sentenceAnchor('s3+0.65')).toEqual({ n: 3, offset: 0.65 })
    expect(sentenceAnchor('s3-0.2')).toEqual({ n: 3, offset: -0.2 })
    expect(sentenceAnchor('s3')).toEqual({ n: 3, offset: 0 })
    expect(sentenceAnchor('w12')).toBeNull()
    expect(sentenceAnchor(0)).toBeNull()
    expect(anchorString(3)).toBe('s3')
    expect(anchorString(3, 0.65)).toBe('s3+0.65')
    expect(anchorString(3, -0.2)).toBe('s3-0.2')
  })
  it('finds the sentence a shot starts in', () => {
    expect(sentenceOf('s2+1', SENT)?.n).toBe(2)
    expect(sentenceOf(0, SENT)?.n).toBe(1)
    expect(sentenceOf(4.1, SENT)?.n).toBe(3)
    expect(sentenceOf('s9', SENT)).toBeNull()
  })
  it('starts a film with one plain shot per sentence', () => {
    const s = starterSpec(SENT, ['you'])
    expect(s.shots.map((x) => x.from)).toEqual([0, 's2', 's3'])
    expect(s.shots.map((x) => x.id)).toEqual(['s01', 's02', 's03'])
    expect(newShot('a', 0).camera).not.toBe(newShot('b', 0).camera) // each shot owns its camera
  })
  it('turns typed text into values', () => {
    expect(parseLoose('1.5')).toBe(1.5)
    expect(parseLoose('-2')).toBe(-2)
    expect(parseLoose('[1, 2, 3]')).toEqual([1, 2, 3])
    expect(parseLoose('{"keys": [[0, 0], [1, 1]]}')).toEqual({ keys: [[0, 0], [1, 1]] })
    expect(parseLoose('#ffe14a')).toBe('#ffe14a')
    expect(parseLoose('true')).toBe(true)
    expect(showLoose([1, 2])).toBe('[1,2]')
    expect(showLoose('hi')).toBe('hi')
    expect(showLoose(undefined)).toBe('')
  })
  it('sorts the checker output by shot', () => {
    const lines = ['shots[0] a.props[0]: bad', 'shots[1] b: worse', 'audio[0]: odd']
    expect(diagnosticsOf(lines, 1)).toEqual(['shots[1] b: worse'])
    expect(diagnosticsOf(lines, null)).toEqual(['audio[0]: odd'])
  })
})

describe('an AI reply', () => {
  const film = '{"format":1,"cast":["you"],"shots":[{"id":"a","from":0,"stage":{"use":"studio"},"camera":{}}]}'
  it('is picked out of a json block or a whole message', () => {
    expect(parseFilmReply('Here you go:\n```json\n' + film + '\n```\nEnjoy').spec?.shots).toHaveLength(1)
    expect(parseFilmReply('Sure! ' + film + ' hope it helps').spec?.cast).toEqual(['you'])
    expect(parseFilmReply('```\n' + film + '\n```').spec).toBeTruthy()
  })
  it('says what is wrong with a reply that is not a film', () => {
    expect(parseFilmReply('no json here').error).toMatch(/not valid JSON/)
    expect(parseFilmReply('{"a": 1}').error).toMatch(/no "shots"/)
    expect(parseFilmReply('```json\n{"shots": [}\n```').error).toMatch(/not valid JSON/)
  })
  it('fills in format and cast', () => {
    const s = parseFilmReply('{"shots":[{"id":"a"}]}').spec!
    expect(s.format).toBe(1)
    expect(s.cast).toEqual([])
  })
  it('asks for a fix with the errors and the film', () => {
    const t = fixPrompt({ format: 1, cast: [], shots: [] }, ['shots[0] a: bad kit'])
    expect(t).toContain('- shots[0] a: bad kit')
    expect(t).toContain('```json')
  })
})
