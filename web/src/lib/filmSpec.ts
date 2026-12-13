// The Film tab's logic (no Vue): a film as data is shots.json (docs/film-format.md); these helpers build and read the pieces
// the editor shows. The checker is the server's (film/tools/spec.mjs), so nothing here decides what is valid.

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json }
export interface KitArg { name: string; type: string; default?: Json; doc?: string; range?: [number, number] }
export interface Kit {
  src: string; status: string; kind: 'prop' | 'stage' | 'label' | 'helper'; tags: string[]; summary: string
  ctor?: { needs?: string[]; positional?: KitArg[]; options?: Record<string, Omit<KitArg, 'name'>> }
  drive?: { method: string; pass?: string; args?: KitArg[] }
  handles?: Record<string, string>; attach?: string[]
}
export interface Sentence { n: number; text: string; start: number; end: number }
export type Obj = { [k: string]: Json }
export interface Shot { id: string; from: Json; until?: Json; stage: Obj; props?: Obj[]; cast?: Obj[]; camera: Obj; post?: Obj; sfx?: Obj[]; custom?: string; [k: string]: Json | undefined }
export interface Spec { format: 1; look?: string; cast: string[]; shots: Shot[]; audio?: Obj[] }
export interface Diagnostics { errors: string[]; warnings: string[] }
export interface FilmDetail {
  spec: Spec | null; hand_written: boolean; sentences: Sentence[]; kits: Record<string, Kit>; cast: { id: string; name: string }[]
  sfx: string[]; diagnostics: Diagnostics; stills_ready: boolean; has_still: boolean
}

/** the arguments a kit's constructor takes, positional first, as one list for a form */
export function argFields(kit: Kit | undefined): (KitArg & { positional: boolean })[] {
  const c = kit?.ctor
  return [...(c?.positional ?? []).map((a) => ({ ...a, positional: true })),
    ...Object.entries(c?.options ?? {}).map(([name, o]) => ({ name, ...o, positional: false }))]
}
/** what a film may drive each frame: the driver's arguments, minus the ones the composer fills in (time, progress) */
export const driveFields = (kit: Kit | undefined): KitArg[] =>
  kit?.drive?.method === 'generic' ? [{ name: 'opacity', type: 'number', default: 1 }]
    : (kit?.drive?.args ?? []).filter((a) => a.type !== 'time' && a.type !== 'progress')

export const kitsOfKind = (kits: Record<string, Kit>, ...kinds: Kit['kind'][]) =>
  Object.entries(kits).filter(([, k]) => k.status === 'lib' && kinds.includes(k.kind)).sort(([a], [b]) => a.localeCompare(b))

/** an id not in `taken`: base, base2, base3 ... */
export function uniqueId(base: string, taken: Iterable<string>): string {
  const t = new Set(taken)
  if (!t.has(base)) return base
  let i = 2
  while (t.has(base + i)) i++
  return base + i
}

/** "s3" / "s3+0.65" / "s3-0.2" -> where it is; null for anything else (a number, "w12", "end") */
export function sentenceAnchor(a: Json | undefined): { n: number; offset: number } | null {
  const m = typeof a === 'string' ? /^s(\d+)([+-]\d*\.?\d+)?$/.exec(a) : null
  return m ? { n: +m[1], offset: m[2] ? +m[2] : 0 } : null
}
export const anchorString = (n: number, offset = 0) => `s${n}${offset ? (offset > 0 ? '+' : '-') + Math.abs(offset) : ''}`

/** the sentence a shot starts in (a plain number is looked up by time) */
export function sentenceOf(from: Json | undefined, sentences: Sentence[]): Sentence | null {
  const a = sentenceAnchor(from)
  if (a) return sentences[a.n - 1] ?? null
  if (typeof from === 'number') return [...sentences].reverse().find((s) => s.start <= from + 0.3) ?? sentences[0] ?? null
  return null
}

export const DEFAULT_CAMERA: Obj = { pos: [[0, 2, 9], [0, 2, 8]], look: [[0, 1.5, 0], [0, 1.5, 0]], fov: [46, 42], ease: 'io', drift: 0.015 }
export const DEFAULT_POST: Obj = { bloom: 0.45, sat: 1.05, vig: 0.5 }

export function newShot(id: string, from: Json, stage = 'studio'): Shot {
  return { id, from, stage: { use: stage }, props: [], cast: [], camera: structuredClone(DEFAULT_CAMERA), post: structuredClone(DEFAULT_POST) }
}
/** a first film: one shot per sentence, all on the plain studio stage, to be dressed one by one */
export function starterSpec(sentences: Sentence[], cast: string[]): Spec {
  return { format: 1, cast, shots: sentences.map((s, i) => newShot(`s${String(i + 1).padStart(2, '0')}`, i === 0 ? 0 : `s${s.n}`)), audio: [] }
}

/** text typed into a value box -> the value: a number, true/false, JSON ({"keys": ...}, [1, 2, 3]) or plain text */
export function parseLoose(text: string): Json {
  const t = text.trim()
  if (t === '') return ''
  if (/^-?\d*\.?\d+(e-?\d+)?$/i.test(t)) return Number(t)
  try { return JSON.parse(t) as Json } catch { return t }
}
export const showLoose = (v: Json | undefined): string => (v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v))

/** the checker's lines that belong to shot number i ("shots[3] s04.props[0] ..."), or to no shot when i is null */
export function diagnosticsOf(lines: string[], i: number | null): string[] {
  return lines.filter((l) => { const m = /^shots\[(\d+)\]/.exec(l); return i === null ? !m : !!m && +m[1] === i })
}

/** the film in an AI's reply: the ```json block, else the first { ... } of the message. error says what is wrong with the reply itself (the checker judges the content) */
export function parseFilmReply(reply: string): { spec?: Spec; error?: string } {
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(reply)
  let text = (fence ? fence[1] : reply).trim()
  if (!fence) { const a = text.indexOf('{'), b = text.lastIndexOf('}'); if (a >= 0 && b > a) text = text.slice(a, b + 1) }
  let v: unknown
  try { v = JSON.parse(text) } catch (e) { return { error: `That is not valid JSON (${e instanceof Error ? e.message : e}). Ask the AI for the complete film in one json block.` } }
  const o = v as { shots?: unknown }
  if (!o || typeof o !== 'object' || !Array.isArray(o.shots) || !o.shots.length) return { error: 'The JSON has no "shots" list.' }
  const spec = v as Spec
  spec.format = 1
  spec.cast = Array.isArray(spec.cast) ? spec.cast : []
  return { spec }
}

/** what to send back to the AI when the checker rejected its film */
export const fixPrompt = (spec: Spec, errors: string[]) =>
  `The film you drafted has mistakes. The checker says:\n${errors.map((e) => `- ${e}`).join('\n')}\n\nFix exactly these, change nothing else, and reply with the COMPLETE corrected film in one json block.\n\n\`\`\`json\n${JSON.stringify(spec)}\n\`\`\``
