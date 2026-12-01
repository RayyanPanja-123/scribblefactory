// The Stage Builder drawer's data: every library item as one flat, searchable, draggable list (components/stage/LibraryDrawer.vue).
export type DragKind = 'set' | 'cast' | 'creature' | 'crowd' | 'prop' | 'item' | 'sfx'
export interface DrawerItem { kind: DragKind; id: string; name: string; hint?: string }
export const GROUPS: { kind: DragKind; title: string }[] = [
  { kind: 'set', title: 'Sets' }, { kind: 'cast', title: 'Cast' }, { kind: 'crowd', title: 'Crowds' },
  { kind: 'creature', title: 'Creatures' }, { kind: 'prop', title: 'Props' }, { kind: 'item', title: 'World items' }, { kind: 'sfx', title: 'Sounds' },
]
export const CROWD_MOODS = ['cheer', 'angry', 'gasp', 'salute', 'neutral', 'fight'] // @crowd <mood>
export const DRAG_TYPE = 'application/x-stage-item'
export const PAGE = 12 // items shown when a group opens, until "show more" (search matches the whole library)

interface Named { id: string; name?: string }
export interface DrawerSources {
  sets?: { builtin?: { id: string; kind?: string }[]; custom?: Named[] } | null
  cast?: Named[] | null
  creatures?: Named[] | null
  props?: Named[] | null
  objects?: Named[] | null
  sounds?: Named[] | null
}

const title = (id: string) => id[0].toUpperCase() + id.slice(1).replace(/[_-]/g, ' ')

export function drawerItems(s: DrawerSources): DrawerItem[] {
  const mk = (kind: DragKind, list: Named[] | null | undefined, hint?: string) =>
    (list ?? []).map((n): DrawerItem => ({ kind, id: n.id, name: n.name || title(n.id), hint }))
  return [
    ...(s.sets?.builtin ?? []).map((b): DrawerItem => ({ kind: 'set', id: b.id, name: title(b.id), hint: b.kind })),
    ...mk('set', s.sets?.custom),
    ...mk('cast', s.cast),
    ...CROWD_MOODS.map((m): DrawerItem => ({ kind: 'crowd', id: m, name: title(m) + ' crowd' })),
    ...mk('creature', s.creatures),
    ...mk('prop', s.props),
    ...mk('item', s.objects),
    ...mk('sfx', s.sounds),
  ]
}

/** one group's items for `query` (matches id or name, case-insensitive); with no query only the first `limit` */
export function visible(items: DrawerItem[], kind: DragKind, query: string, limit = PAGE) {
  const q = query.trim().toLowerCase()
  const all = items.filter((i) => i.kind === kind && (!q || i.id.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)))
  return { shown: q ? all : all.slice(0, limit), total: all.length }
}
