// Light / Dark / System. "system" leaves data-theme off so the CSS follows prefers-color-scheme.
// index.html applies the stored choice before first paint, so there is no flash.
import { ref, watch } from 'vue'

export type Theme = 'light' | 'dark' | 'system'
const KEY = 'sf-theme'

function stored(): Theme {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

export const theme = ref<Theme>(stored())
const apply = (t: Theme) => {
  if (t === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
}
export const isDark = () => document.documentElement.dataset.theme === 'dark' || (theme.value === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)

// switch with a circle that grows from the clicked element (View Transitions; plain switch where unsupported or reduced motion)
export function switchTheme(next: Theme, from?: Element | null) {
  if (next === theme.value) return
  const swap = () => { apply(next); theme.value = next }
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return swap()
  const r = from?.getBoundingClientRect()
  const x = r ? r.left + r.width / 2 : innerWidth / 2
  const y = r ? r.top + r.height / 2 : 0
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  document.startViewTransition(swap).ready.then(() =>
    document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 650, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
    )).catch(() => {})
}
watch(theme, (t) => {
  apply(t)
  try {
    if (t === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, t)
  } catch { /* private mode: the choice lasts this tab only */ }
}, { immediate: true })
