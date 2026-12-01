import { describe, expect, it } from 'vitest'
import { drawerItems, visible } from './stageDrawer'

describe('stageDrawer', () => {
  const items = drawerItems({
    sets: { builtin: [{ id: 'street', kind: 'outdoor' }, { id: 'dirt_road' }], custom: [{ id: 'vault', name: 'Bank vault' }] },
    cast: [{ id: 'kai', name: 'Kai' }],
    props: Array.from({ length: 40 }, (_, i) => ({ id: `p${i}` })),
  })
  it('flattens every source with names', () => {
    expect(items.filter((i) => i.kind === 'set').map((i) => i.name)).toEqual(['Street', 'Dirt road', 'Bank vault'])
    expect(items.filter((i) => i.kind === 'crowd')).toHaveLength(6)
  })
  it('pages without a query, searches the whole library with one', () => {
    expect(visible(items, 'prop', '')).toMatchObject({ total: 40, shown: expect.any(Array) })
    expect(visible(items, 'prop', '').shown).toHaveLength(24)
    expect(visible(items, 'prop', 'p3').shown.map((i) => i.id)).toEqual(['p3', 'p30', 'p31', 'p32', 'p33', 'p34', 'p35', 'p36', 'p37', 'p38', 'p39'])
    expect(visible(items, 'set', 'VAULT').shown.map((i) => i.id)).toEqual(['vault'])
  })
})
