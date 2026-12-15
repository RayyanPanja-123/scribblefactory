import { computed, ref } from 'vue'

export type TourStep = { title: string; text: string; target?: string; route?: string }

// `target` is a CSS selector (shell buttons carry data-tour="..."); no target = a centred card. `route` is opened first.
export const STEPS: TourStep[] = [
  { title: 'Welcome to Scribble Factory', text: 'You write a story, we turn it into a stickman short. This one-minute tour shows where everything lives. Use the arrow keys, or Esc to leave.', route: '/' },
  { title: 'Home', text: 'The stickman always takes you back to the Overview, the page with everything that needs you.', target: '[data-tour=brand]' },
  { title: 'The sidebar', text: 'Every page is in here: Studio (series, characters, review, gallery), Library (props, creatures, wardrobe, sets, actions, sounds), Publish and System.', target: '[data-tour=menu]' },
  { title: 'Light or dark', text: 'Light, Dark or System, any time. Your choice is remembered.', target: '[data-tour=theme]' },
  { title: 'Jobs', text: 'Voice, renders and finishing run in the background. This pill shows the running job and opens the queue.', target: '[data-tour=jobs]' },
  { title: 'Start a series', text: 'A series is one story told in parts. New series is where every video begins.', target: '[data-tour=new-series]', route: '/' },
  { title: 'Help', text: 'Every stage direction you can write in story.md is explained here, with live lists of your sets, props and actions.', target: 'main h1', route: '/help' },
  { title: 'You are set', text: 'Retake this tour any time with Take the tour at the top of Help.', route: '/' },
]

const KEY = 'sf-tour-seen'
export const tourIndex = ref<number | null>(null)
export const tourStep = computed(() => (tourIndex.value === null ? null : STEPS[tourIndex.value]))
export const startTour = () => { tourIndex.value = 0 }
export const endTour = () => {
  tourIndex.value = null
  try { localStorage.setItem(KEY, '1') } catch { /* private mode: it will offer itself again next visit */ }
}
export const tourSeen = () => { try { return !!localStorage.getItem(KEY) } catch { return true } }
export const stepTour = (d: 1 | -1) => {
  if (tourIndex.value === null) return
  const n = tourIndex.value + d
  if (n >= STEPS.length) endTour()
  else if (n >= 0) tourIndex.value = n
}
