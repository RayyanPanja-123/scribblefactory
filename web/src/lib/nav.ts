// The app's pages as the sidebar groups them (also the Jump to list). Badges are added by the sidebar.
import { AudioLines, Backpack, Bell, Boxes, CircleHelp, ClipboardCheck, Globe2, History, Images, Layers, LayoutDashboard, Mic, Mountain, PawPrint, PersonStanding, Send, Settings, Shirt, Smile, Users } from 'lucide-vue-next'
import type { Component } from 'vue'

export type Link = { to: string; name: string; icon: Component; match: (n: string) => boolean }
export const NAV: { title: string; collapsible?: boolean; links: Link[] }[] = [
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
    { to: '/notifications', name: 'Notifications', icon: Bell, match: (n) => n === 'notifications' },
    { to: '/help', name: 'Help & tour', icon: CircleHelp, match: (n) => n === 'help' },
    { to: '/settings', name: 'Settings', icon: Settings, match: (n) => n === 'settings' || n === 'storage' },
  ] },
]
