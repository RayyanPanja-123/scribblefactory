// A world (library/worlds.json): sets laid out on one map. The server (schema World) has the final say on every field;
// these are the shapes the editor sends and the pure helpers its map drawing and form use.
export type Place = { set: string; at: [number, number]; heading: number }
export type Landmark = { shape: 'box' | 'cyl' | 'ball' | 'mound' | 'mountain'; at: [number, number, number]; size: number[]; color: string; outline?: boolean }
export type Route = { id: string; start: string; end: string; via: [number, number][]; surface: 'road' | 'river' | 'sea'; width: number }
export type World = { id: string; name: string; use_for?: string | null; places: Place[]; landmarks?: Landmark[]; routes?: Route[]; high_ambience?: { sound: string; volume: number }[] }
export type WorldCatalog = { worlds: World[] }

export const SURFACES = { road: '#b08a5a', river: '#4a90c8', sea: '#2f6fa8' } as const
/** per landmark shape: its name and what each size value means, with a starting size */
export const LANDMARK_SHAPES: Record<Landmark['shape'], { label: string; size: string[]; start: number[] }> = {
  mountain: { label: 'Mountain', size: ['base radius', 'height'], start: [25, 30] },
  mound: { label: 'Mound (hill)', size: ['radius', 'height factor'], start: [15, 0.4] },
  box: { label: 'Box (wall, tower)', size: ['width', 'height', 'depth'], start: [10, 6, 2] },
  cyl: { label: 'Cylinder (lighthouse)', size: ['top radius', 'bottom radius', 'height'], start: [2, 3, 14] },
  ball: { label: 'Ball (tree, dome)', size: ['radius'], start: [5] },
}
export const landmarkColor: Record<Landmark['shape'], string> = { mountain: '#7a9a5a', mound: '#98a86e', box: '#a0a0a0', cyl: '#e8e0d0', ball: '#4caf50' }

/** a landmark's footprint radius on the map */
export const landmarkRadius = (l: Landmark) => (l.shape === 'box' ? Math.max(l.size[0], l.size[2]) / 2 : l.shape === 'cyl' ? Math.max(l.size[0], l.size[1]) : l.size[0])

/** "10, -20; 30, 5" -> [[10, -20], [30, 5]], or an error */
export function parseVia(text: string): { via?: [number, number][]; err?: string } {
  const parts = text.split(';').map((s) => s.trim()).filter(Boolean), via: [number, number][] = []
  for (const p of parts) {
    const n = p.split(/[,\s]+/).map(Number)
    if (n.length !== 2 || n.some((v) => !Number.isFinite(v))) return { err: `“${p}” is not “x, z”` }
    via.push([n[0], n[1]])
  }
  return { via }
}
export const formatVia = (via: [number, number][]) => via.map(([x, z]) => `${x}, ${z}`).join('; ')

/** the map's view box [x, y, w, h] (map x right, z down the page): every place, bend and landmark with a margin */
export function mapView(w: Pick<World, 'places' | 'landmarks' | 'routes'>, margin = 30): [number, number, number, number] {
  const pts: [number, number, number][] = [
    ...w.places.map((p) => [p.at[0], p.at[1], 10] as [number, number, number]),
    ...(w.routes ?? []).flatMap((r) => r.via.map((v) => [v[0], v[1], 0] as [number, number, number])),
    ...(w.landmarks ?? []).map((l) => [l.at[0], l.at[2], landmarkRadius(l)] as [number, number, number]),
  ]
  if (!pts.length) return [-50, -50, 100, 100]
  const x0 = Math.min(...pts.map((p) => p[0] - p[2])) - margin, x1 = Math.max(...pts.map((p) => p[0] + p[2])) + margin
  const z0 = Math.min(...pts.map((p) => p[1] - p[2])) - margin, z1 = Math.max(...pts.map((p) => p[1] + p[2])) + margin
  const side = Math.max(x1 - x0, z1 - z0, 60) // never squashed to a sliver
  return [(x0 + x1) / 2 - side / 2, (z0 + z1) / 2 - side / 2, side, side]
}

/** the route's polyline on the map: start place, bends, end place (missing places leave it out) */
export function routePoints(w: Pick<World, 'places'>, r: Route): [number, number][] {
  const at = (s: string) => w.places.find((p) => p.set === s)?.at
  const a = at(r.start), b = at(r.end)
  return a && b ? [a, ...r.via, b] : []
}

/** a name for a set id when the library has none: "dirt_road" -> "Dirt road" */
export const setLabel = (id: string, names: Record<string, string> = {}) => names[id] ?? id[0].toUpperCase() + id.slice(1).replace(/[_-]/g, ' ')
