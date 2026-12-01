import { ref } from 'vue'

/** The search box of the Studio pages (Overview, Series, Review, Gallery); the shell clears it on every page change. */
export const search = ref('')
/** The page's second filter (Series: status, Review: kind); both filters are edited from the search button in the shell. */
export const filterOption = ref('all')

export const SPRING = { type: 'spring', stiffness: 320, damping: 30 } as const
export const STAGGER = 0.04

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function bytes(n: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= 1000 && i < units.length - 1) {
    n /= 1000
    i++
  }
  return `${n.toFixed(n >= 100 || i === 0 ? 0 : 1)} ${units[i]}`
}

export const label = (s: string) => s.replace(/_/g, ' ')


const CHIP: Record<string, string> = {
  active: 'chip-blue', complete: 'chip-green',
  done: 'chip-green', running: 'chip-blue', failed: 'chip-red',
}
/** chip class for a series status or a stage status (draft / archived / pending stay grey) */
export const statusChip = (s: string) => CHIP[s] ?? ''

/** FLIP origin for the part card -> part detail expand: the card's rect when it was clicked. */
export const expandFrom = { rect: null as DOMRect | null, key: '' }

export const shortDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'
export const today = () => new Date().toISOString().slice(0, 10)
