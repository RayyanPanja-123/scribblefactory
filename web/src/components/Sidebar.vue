<script setup lang="ts">
// The persistent sidebar (handoff rule 1): brand, four labelled groups, theme switch. Replaces the radial wheel.
import { AudioLines, Backpack, Bell, Boxes, ChevronDown, CircleHelp, ClipboardCheck, Globe2, History, Images, Layers, LayoutDashboard, Mic, Monitor, Moon, Mountain, PawPrint, PersonStanding, Send, Settings, Shirt, Smile, Sun, Users } from 'lucide-vue-next'
import { computed, ref, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'
import BrandMark from './BrandMark.vue'
import { playSplash } from '../composables/splash'
import { unreadCount } from '../composables/notifications'
import { switchTheme, theme, type Theme } from '../composables/theme'

type Link = { to: string; name: string; icon: Component; match: (n: string) => boolean; badge?: () => number }
const route = useRoute()
const groups: { title: string; collapsible?: boolean; links: Link[] }[] = [
  { title: 'Studio', links: [
    { to: '/', name: 'Overview', icon: LayoutDashboard, match: (n) => n === 'overview' },
    { to: '/series', name: 'Series', icon: Layers, match: (n) => n.startsWith('series') || n === 'part' || n === 'new-series' || n === 'new-part' || n === 'cast-edit' },
    { to: '/review', name: 'Review', icon: ClipboardCheck, match: (n) => n === 'review' },
    { to: '/gallery', name: 'Gallery', icon: Images, match: (n) => n === 'gallery' },
  ] },
  { title: 'Library', collapsible: true, links: [
    { to: '/characters', name: 'Characters', icon: Users, match: (n) => n.startsWith('character') },
    { to: '/props', name: 'Props', icon: Backpack, match: (n) => n.startsWith('prop') },
    { to: '/expressions', name: 'Expressions', icon: Smile, match: (n) => n === 'expressions' },
    { to: '/creatures', name: 'Creatures', icon: PawPrint, match: (n) => n.startsWith('creature') },
    { to: '/wardrobe', name: 'Wardrobe', icon: Shirt, match: (n) => n.startsWith('wardrobe') },
    { to: '/sets', name: 'Sets', icon: Mountain, match: (n) => n === 'sets' || n === 'sets-type' || n === 'set-edit' },
    { to: '/worlds', name: 'Worlds', icon: Globe2, match: (n) => n.startsWith('world') },
    { to: '/objects', name: 'World items', icon: Boxes, match: (n) => n.startsWith('object') },
    { to: '/actions', name: 'Actions', icon: PersonStanding, match: (n) => n.startsWith('action') },
    { to: '/voices', name: 'Voices', icon: Mic, match: (n) => n.startsWith('voice') },
    { to: '/sounds', name: 'Sounds', icon: AudioLines, match: (n) => n === 'sounds' },
  ] },
  { title: 'Publish', links: [
    { to: '/posted', name: 'Posted', icon: Send, match: (n) => n === 'posted' },
    { to: '/history', name: 'History', icon: History, match: (n) => n === 'history' },
  ] },
  { title: 'System', links: [
    { to: '/notifications', name: 'Notifications', icon: Bell, match: (n) => n === 'notifications', badge: () => unreadCount.value },
    { to: '/help', name: 'Help & tour', icon: CircleHelp, match: (n) => n === 'help' },
    { to: '/settings', name: 'Settings', icon: Settings, match: (n) => n === 'settings' || n === 'storage' },
  ] },
]
const current = computed(() => String(route.name ?? ''))

// the Library group collapses; the choice is remembered, and it always opens for the page you are on
const KEY = 'sf-lib-collapsed'
const libOpen = ref(localStorage.getItem(KEY) !== '1')
const inLibrary = computed(() => groups[1].links.some((l) => l.match(current.value)))
watch(libOpen, (o) => localStorage.setItem(KEY, o ? '0' : '1'))
const shown = (g: (typeof groups)[number]) => !g.collapsible || libOpen.value || inLibrary.value

const THEMES: { id: Theme; label: string; icon: Component }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
]
</script>

<template>
  <nav aria-label="Main navigation" class="side">
    <RouterLink to="/" data-tour="brand" class="brand" aria-label="Scribble Factory, overview" @click="playSplash">
      <BrandMark class="size-9" />
      <span class="grid leading-tight"><b class="text-[15px]">Scribble Factory</b><span class="font-display text-[13px] text-faint">stick-figure studio</span></span>
    </RouterLink>

    <div data-tour="menu" class="min-h-0 flex-1 overflow-auto px-2 pb-2">
      <section v-for="g in groups" :key="g.title" class="mt-1">
        <div class="flex items-center justify-between px-2.5 pt-1.5 pb-0.5">
          <h2 class="text-[11px] font-bold tracking-[.08em] text-faint uppercase">{{ g.title }}</h2>
          <button v-if="g.collapsible" type="button" class="grid size-6 place-items-center rounded-md text-faint hover:text-ink" :aria-expanded="shown(g)"
            :aria-label="`${libOpen ? 'Collapse' : 'Expand'} ${g.title}`" :disabled="inLibrary && !libOpen" @click="libOpen = !libOpen">
            <ChevronDown :size="16" aria-hidden="true" :class="{ '-rotate-90': !shown(g) }" class="transition-transform" />
          </button>
        </div>
        <ul v-if="shown(g)" class="m-0 grid list-none gap-px p-0">
          <li v-for="l in g.links" :key="l.to">
            <RouterLink :to="l.to" class="item" :class="{ on: l.match(current) }" :aria-current="l.match(current) ? 'page' : undefined">
              <component :is="l.icon" :size="18" aria-hidden="true" :class="l.match(current) ? 'text-[var(--or)]' : 'text-faint'" />
              <span class="flex-1">{{ l.name }}</span>
              <span v-if="l.badge?.()" class="badge">{{ l.badge() }}<span class="sr-only"> unread</span></span>
            </RouterLink>
          </li>
        </ul>
      </section>
    </div>

    <div class="border-t border-rule px-3 py-2.5">
      <div role="radiogroup" aria-label="Theme" data-tour="theme" class="grid grid-cols-3 gap-0.5 rounded-[9px] border border-rule bg-well p-[3px]">
        <button v-for="t in THEMES" :key="t.id" type="button" role="radio" :aria-checked="theme === t.id"
          class="flex h-[30px] items-center justify-center gap-1 rounded-[7px] text-xs font-medium"
          :class="theme === t.id ? 'bg-[var(--raised)] text-ink shadow-[var(--shadow)]' : 'text-muted hover:text-ink'"
          @click="switchTheme(t.id, $event.currentTarget as HTMLElement)">
          <component :is="t.icon" :size="14" aria-hidden="true" />{{ t.label }}
        </button>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.side { position: fixed; inset: 0 auto 0 0; width: var(--sidebar-w); z-index: 30; display: flex; flex-direction: column; background: var(--side); border-right: 1px solid var(--line); }
.brand { display: flex; align-items: center; gap: 10px; padding: 14px 16px 10px; color: var(--ink); text-decoration: none; }
.item { display: flex; align-items: center; gap: 10px; height: 30px; padding: 0 10px; border-radius: 7px; font-size: 14px; font-weight: 500; color: var(--ink-2); text-decoration: none; }
.item:hover { color: var(--ink); background: color-mix(in oklab, var(--raised) 55%, transparent); }
.item.on { background: var(--raised); color: var(--ink); font-weight: 600; box-shadow: var(--shadow); }
.badge { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--or-bg); color: var(--or-on); font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
/* large tablets: a 76px rail with the label under each icon, never tooltips only */
@media (max-width: 1179px) {
  .side { --sidebar-w: 76px; }
  .brand > span, .side h2 { display: none; }
  .brand { justify-content: center; padding: 14px 0 10px; }
  .item { flex-direction: column; height: auto; gap: 2px; padding: 6px 2px; font-size: 10.5px; text-align: center; }
  .item .badge { position: absolute; top: 2px; right: 6px; }
  .item { position: relative; }
}
</style>
