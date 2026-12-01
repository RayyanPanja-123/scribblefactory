import { computed, ref, watch } from 'vue'
import { search } from './ui'

export const PAGE_SIZE = 12 // four rows of the three-column library grid

/** true when the shell's search box is empty or any of the fields contains its text (call inside a computed) */
export const hit = (...fields: (string | null | undefined)[]) => {
  const q = search.value.trim().toLowerCase()
  return !q || fields.some((f) => f?.toLowerCase().includes(q))
}

/** one page of a list: `page` is 1-based, back on 1 when the search changes, clamped when the list shrinks */
export function usePaged<T>(list: () => T[], size = PAGE_SIZE) {
  const page = ref(1)
  const pages = computed(() => Math.max(1, Math.ceil(list().length / size)))
  const shown = computed(() => list().slice((page.value - 1) * size, page.value * size))
  watch(search, () => { page.value = 1 })
  watch(pages, (n) => { if (page.value > n) page.value = n })
  return { page, pages, shown, size }
}
