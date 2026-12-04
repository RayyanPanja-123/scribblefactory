// A voice preset (the voice_presets catalog): the settings of the post-TTS effect chain. The server (schema VoicePreset)
// has the final say on every field; FIELDS drives the editor form, so a new setting is one row here.
export type VoicePreset = {
  id: string
  name: string
  voice?: string | null // the voice the editor previews it with
  compressor: { threshold_db: number; ratio: number; attack_ms: number; release_ms: number }
  silence_thresh_db: number
  silence_min_ms: number
  max_pause_ms: number
  pitch_flatten_factor: number
  pitch_shift_semitones: number
  highpass_hz: number
  presence_boost_hz: number
  presence_boost_db: number
  speed_rate: number
  target_lufs: number
  true_peak_db: number
  sfx_loop_bpm: number
  sfx_repeats: number
}
export type VoicePresetCatalog = { presets: VoicePreset[] }
export type Field = { key: string; label: string; unit: string; min: number; max: number; step: number; hint?: string }
type Flat = Exclude<keyof VoicePreset, 'id' | 'name' | 'compressor'>

export const GROUPS: { title: string; fields: Field[] }[] = [
  { title: 'Compression (levels the syllables)', fields: [
    { key: 'compressor.threshold_db', label: 'Threshold', unit: 'dB', min: -60, max: 0, step: 1 },
    { key: 'compressor.ratio', label: 'Ratio', unit: ': 1', min: 1, max: 20, step: 0.5 },
    { key: 'compressor.attack_ms', label: 'Attack', unit: 'ms', min: 0.01, max: 2000, step: 1 },
    { key: 'compressor.release_ms', label: 'Release', unit: 'ms', min: 0.01, max: 9000, step: 5 },
  ] },
  { title: 'Pauses (rapid-fire pacing)', fields: [
    { key: 'silence_thresh_db', label: 'Silence below', unit: 'dB', min: -90, max: -10, step: 1 },
    { key: 'silence_min_ms', label: 'Only pauses longer than', unit: 'ms', min: 10, max: 2000, step: 10 },
    { key: 'max_pause_ms', label: 'Cut them down to', unit: 'ms', min: 0, max: 1000, step: 5 },
  ] },
  { title: 'Pitch', fields: [
    { key: 'pitch_flatten_factor', label: 'Flatten intonation', unit: '0 to 1', min: 0, max: 1, step: 0.05, hint: '1 is a monotone' },
    { key: 'pitch_shift_semitones', label: 'Shift', unit: 'semitones', min: -12, max: 12, step: 0.5 },
  ] },
  { title: 'Tone', fields: [
    { key: 'highpass_hz', label: 'High-pass', unit: 'Hz', min: 0, max: 500, step: 5 },
    { key: 'presence_boost_hz', label: 'Presence at', unit: 'Hz', min: 500, max: 10000, step: 100 },
    { key: 'presence_boost_db', label: 'Presence boost', unit: 'dB', min: -12, max: 12, step: 0.5 },
  ] },
  { title: 'Speed and loudness', fields: [
    { key: 'speed_rate', label: 'Speed', unit: '×', min: 0.5, max: 2, step: 0.01, hint: 'pitch unchanged' },
    { key: 'target_lufs', label: 'Loudness target', unit: 'LUFS', min: -30, max: -6, step: 0.5 },
    { key: 'true_peak_db', label: 'True-peak limit', unit: 'dBTP', min: -6, max: 0, step: 0.5 },
  ] },
  { title: 'SFX tail (when a sound is appended)', fields: [
    { key: 'sfx_loop_bpm', label: 'Beat', unit: 'BPM', min: 40, max: 300, step: 1 },
    { key: 'sfx_repeats', label: 'Repeats', unit: '×', min: 1, max: 16, step: 1 },
  ] },
]

export const blankPreset = (): VoicePreset => ({
  id: '', name: '', voice: null, compressor: { threshold_db: -18, ratio: 4, attack_ms: 5, release_ms: 50 },
  silence_thresh_db: -38, silence_min_ms: 100, max_pause_ms: 30, pitch_flatten_factor: 0.5, pitch_shift_semitones: 2,
  highpass_hz: 90, presence_boost_hz: 2800, presence_boost_db: 3, speed_rate: 1.18, target_lufs: -14, true_peak_db: -1,
  sfx_loop_bpm: 142, sfx_repeats: 3,
})

/** a field by its key: "compressor.ratio" or "speed_rate" */
export function getField(p: VoicePreset, key: string): number {
  const [a, b] = key.split('.')
  return b ? (p.compressor as Record<string, number>)[b]! : (p[a as Flat] as number)
}
export function setField(p: VoicePreset, key: string, v: number): void {
  const [a, b] = key.split('.')
  if (b) (p.compressor as Record<string, number>)[b] = v
  else (p as unknown as Record<string, number>)[a!] = v
}
/** keys of the fields whose value is outside the range the server accepts (or not a number) */
export const outOfRange = (p: VoicePreset): string[] => GROUPS.flatMap((g) => g.fields)
  .filter((f) => { const v = getField(p, f.key); return !Number.isFinite(v) || v < f.min || v > f.max }).map((f) => f.key)
