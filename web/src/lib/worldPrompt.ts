// "Build with AI" for worlds: the spec that teaches any chat AI the world format (the same text feeds the builder guide),
// and the importer for what it sends back. The server (schema World) checks every field on save.
import type { Landmark, Place, Route, World } from './worlds'
import { slugify } from './slug'

/** taken = world ids already in the library; sets = the sets a place can be, "id (Name)" */
export function worldSpec(taken: string[], sets: string[] = []): string {
  return `## Format
{"id": "<id>", "name": "<display name, max 40 chars>", "use_for": "<one line: when a story should use this world>",
 "places": [ {"set": "<set id>", "at": [x, z], "heading": 0}, ... ],
 "routes": [ {"id": "<route id>", "start": "<set id>", "end": "<set id>", "via": [[x, z], ...], "surface": "road" | "river" | "sea", "width": 3}, ... ],
 "landmarks": [ {"shape": "mountain", "at": [x, 0, z], "size": [base radius, height], "color": "#rrggbb"}, ... ]}

- A world links existing sets into ONE map. Each place is a set (each set at most once, 1 to 12 places); the story films one place at a time and the others stand around it, so it can travel between them (\`@go <place> via <route>\`) and fly over all of it (\`@cam wide ascend on world\`).
- The id must NOT be one of: ${taken.join(', ') || '(none yet)'}. Lowercase a-z, 0-9 and single dashes.
- Sets you can use as places (use the id before the bracket): ${sets.join(', ') || '(none)'}. Never invent a set id.
- Map axes (top view): x grows to the right (east), z grows toward the camera (south, down the page). Everything stays within -400..400 on both axes. "at" of a place is its stage centre.
- Places must be at least 20 units apart; a good world spaces them 60 to 200 apart so the walk between them reads as a journey (a walk moves at about 1.5 units/s, so 120 units is about 80 seconds of walking). Closer than 60 feels like neighbours; farther than 250 is a long trip.
- heading (-180..180): degrees a place is turned about its centre. Leave 0 unless a place should face another way; the filmed place always faces the camera.
- routes: optional. A route joins two different places (start, end are place sets), runs through the "via" bends (up to 6, [x, z] each) and is drawn on the ground; a story names it with \`@go <place> via <route id>\`. Give it a lowercase-dash id, surface road (brown track), river (blue) or sea (deep blue), width 1-30 (road 3-5, river 6-12, sea 10-30). Without via, it is a straight line; add bends so roads wind and rivers curve. Without routes a story can still @go (straight line).
- landmarks: optional, 0 to 40 scenery pieces that belong to the map, not to a place. shape mountain (size [base radius, height], e.g. [25, 30]: the colour is the grass skirt), box (size [w, h, d]), cyl (size [top radius, bottom radius, height]), ball (size [radius]), mound (size [radius, height factor]). at is [x, y, z] with y 0 on the ground. Keep every landmark at least 9 units from every place centre. Sizes are 0..300. Use them for what stories point at from the sky: a mountain range between two cities, a wall, a lighthouse, a lake.

## How to design it well
1. Lay places out like a real map of the story: start from the geography the user describes (a coast, a river valley, three cities along a road) and keep the relative directions right (the sea to the west is at negative x).
2. One route per journey the story will make, with bends. Put a river or sea route where the story crosses water.
3. Add 3 to 8 landmarks that make the sky view read as a place (mountains behind, a wall, a forest mound), away from the routes' line.
4. Name the world and each route so a story writer can use them: id "roman-empire", routes "via-appia", "tiber".

## Example
\`\`\`json
{"id": "river-valley", "name": "River Valley", "use_for": "a journey from a farm village down the river to a stadium town",
 "places": [ {"set": "countryside", "at": [0, 0]}, {"set": "orchard", "at": [90, 20]}, {"set": "stadium", "at": [60, 150], "heading": 180} ],
 "routes": [ {"id": "orchard-road", "start": "countryside", "end": "orchard", "via": [[45, -15]], "surface": "road", "width": 4},
             {"id": "stadium-river", "start": "orchard", "end": "stadium", "via": [[100, 80], [80, 120]], "surface": "river", "width": 8} ],
 "landmarks": [ {"shape": "mountain", "at": [-40, 0, -90], "size": [30, 36], "color": "#7a9a5a"}, {"shape": "mound", "at": [140, 0, 60], "size": [18, 0.4], "color": "#98a86e"} ]}
\`\`\`

## Check before you reply
${[
  'Every place set is in the list above and used once; every route start / end is a place set of this world.',
  'Places are 20+ units apart (ideally 60+); all numbers are within -400..400; no landmark is within 9 units of a place centre.',
  'Route ids are lowercase with dashes and unique; via has at most 6 bends; landmark sizes have the right count (mountain 2, box 3, cyl 3, ball 1, mound 2).',
  'It has use_for, and the id is not in the taken list.',
].map((c) => `- ${c}`).join('\n')}`
}

export function buildWorldPrompt(name: string, taken: string[], sets: string[], details = ''): string {
  const thing = name.trim() || 'a world'
  const brief = details.trim() ? `\n\nWhat it should be: ${details.trim()}` : ''
  return `You are designing a world (a map linking sets into places) for a 3D cartoon renderer with stick-figure actors. Design: **${thing}**.${brief}

Reply with ONE JSON object in a \`\`\`json code block and nothing else.

${worldSpec(taken, sets)}

Now design **${thing}** and reply with only its JSON object.`
}

const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number')

/** the AI's reply (raw JSON, a fenced block, or JSON inside other text; {"worlds": [...]} takes the first) -> a world, or an error */
export function importWorld(text: string): { world?: World; error?: string } {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1]
  const raw = fenced ?? text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)
  let j: unknown
  try { j = JSON.parse(raw) } catch (e) { return { error: `Not valid JSON: ${(e as Error).message}` } }
  const w = (Array.isArray((j as { worlds?: unknown })?.worlds) ? (j as { worlds: unknown[] }).worlds[0] : j) as Partial<World>
  if (!w || typeof w !== 'object' || !Array.isArray(w.places) || !w.places.length) return { error: 'Expected an object with a "places" array.' }
  const places: Place[] = []
  for (const [i, p] of (w.places as Partial<Place>[]).entries()) {
    if (typeof p?.set !== 'string' || !pair(p.at)) return { error: `Place #${i + 1}: needs "set" (a set id) and "at" as [x, z].` }
    places.push({ set: p.set, at: p.at, heading: typeof p.heading === 'number' ? p.heading : 0 })
  }
  const routes: Route[] = []
  for (const [i, r] of ((Array.isArray(w.routes) ? w.routes : []) as Partial<Route>[]).entries()) {
    if (typeof r?.id !== 'string' || typeof r.start !== 'string' || typeof r.end !== 'string') return { error: `Route #${i + 1}: needs "id", "start" and "end".` }
    routes.push({ id: r.id, start: r.start, end: r.end, via: (Array.isArray(r.via) ? r.via : []).filter(pair), surface: r.surface === 'river' || r.surface === 'sea' ? r.surface : 'road', width: typeof r.width === 'number' ? r.width : 3 })
  }
  const name = typeof w.name === 'string' && w.name.trim() ? w.name.trim().slice(0, 40) : 'New world'
  return { world: { id: slugify(typeof w.id === 'string' ? w.id : name) || 'world', name, places, routes,
    landmarks: (Array.isArray(w.landmarks) ? w.landmarks : []) as Landmark[], // passed through: the server checks every field
    ...(typeof w.use_for === 'string' && w.use_for.trim() ? { use_for: w.use_for.trim().slice(0, 200) } : {}) } }
}
