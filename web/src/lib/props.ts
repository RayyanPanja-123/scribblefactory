import type { components } from '../api/types'

export type Prop = components['schemas']['Prop']
export type Hand = Prop['hand']
// angle has a server default (0): optional when writing one
export type CustomProp = Omit<components['schemas']['CustomProp'], 'angle' | 'hand_under'> & { angle?: number; hand_under?: boolean }
export type PropShape = components['schemas']['PropShape']
export type PropCatalog = components['schemas']['PropCatalog']

/** the hands a cast member holds things in: one prop per hand */
export const HANDS: Hand[] = ['left', 'right']

/** every kind a cast member can hold, with a display name: the library's props */
export const propOptions = (c: PropCatalog | null | undefined) => (c?.custom ?? []).map((p) => ({ id: p.id, name: p.name }))
