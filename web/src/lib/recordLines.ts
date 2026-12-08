// Record narration (the fullscreen reader): pure helpers. The component renders them, recordLines.test.ts pins them.

export type LineStatus = 'none' | 'taken' | 'approved' | 'changed' | 'silent'
export type WordState = 'ok' | 'wrong' | 'missed'
export interface TakeReport {
  tip: string
  wps: number | null
  words: { text: string; state: WordState }[]
  timings?: [number, number][] // per word: when it was really said (the replay's glow)
}
export interface RecLine { line: number; text: string; speaker: string | null; status: LineStatus; duration?: number | null; report?: TakeReport | null }

export const TARGET_WPS = 2.6 // the server's calm-read pace (pipeline/scribble/recording.py)

/** the first line still to record (not approved, not silent), else -1 */
export function firstOpen(lines: RecLine[]): number {
  return lines.findIndex((l) => l.status !== 'approved' && l.status !== 'silent')
}

/** the lines the reader steps through: silent lines are skipped */
export const recordable = (lines: RecLine[]) => lines.filter((l) => l.status !== 'silent')

/** vowel groups: a rough syllable count, at least 1 */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '').replace(/e$/, '')
  return Math.max(1, (w.match(/[aeiouy]+/g) ?? []).length)
}

/** when each word is lit (seconds from the start of the take): a steady read, longer words longer, a breath at a comma
 * and a longer one at a full stop. wps: the pace to read at (TARGET_WPS by default; the last take's own, if any). */
export function wordTimes(words: string[], wps = TARGET_WPS): number[] {
  const syl = 0.38 / 1.5 * (TARGET_WPS / Math.min(4, Math.max(1.2, wps))) // 1.5 syllables is an average word
  let t = 0
  return words.map((w) => {
    const at = t
    t += syllables(w) * syl + (/[.!?]$/.test(w) ? 0.3 : /[,;:]$/.test(w) ? 0.15 : 0)
    return at
  })
}

/** index of the last word lit by now (-1: none yet) */
export function litAt(times: number[], now: number): number {
  let n = -1
  for (let i = 0; i < times.length && times[i] <= now; i++) n = i
  return n
}

/** index of the last word lit by now in a replay: the real word times when the server had them, else the paced ones */
export function replayWords(r: TakeReport, words: string[]): number[] {
  return r.timings && r.timings.length === words.length ? r.timings.map((t) => t[0]) : wordTimes(words, r.wps ?? TARGET_WPS)
}
