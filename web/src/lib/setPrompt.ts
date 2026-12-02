// "Build with AI" for sets: a self-contained prompt that teaches any chat AI the custom set format, and the importer
// for what it sends back. The server (schema CustomSet / SetPiece) and the engine (stage clearance) still check
// everything on save and in the preview.
import type { CustomSet, SetPiece } from './sets'
import { aiCheck } from './aiCheck'
import { slugify } from './slug'

const SIZES: Record<SetPiece['shape'], number> = { box: 3, cyl: 3, ball: 1, mound: 2 }

// the built-in office, written in the custom format: the AI copies its scale and layout
const EXAMPLE: CustomSet = { id: 'office', name: 'Office', kind: 'indoor', floor: '#4fa39b', back: '#f2bd85', lights: [], shafts: [], pieces: [
  { shape: 'box', at: [0, 2.4, -2.58], size: [2.4, 1.0, 0.06], color: '#9fd3f5', backdrop: true },
  { shape: 'box', at: [-2.0, 2.3, -2.58], size: [0.7, 0.95, 0.04], color: '#e76f51', backdrop: true },
  { shape: 'box', at: [-1.8, 0.75, -2.05], size: [1.6, 0.08, 0.8], color: '#d99a4e' },
  { shape: 'box', at: [-1.8, 1.07, -2.3], size: [0.62, 0.42, 0.05], color: '#2d3440' },
  { shape: 'box', at: [1.8, 0.75, -2.05], size: [1.6, 0.08, 0.8], color: '#d99a4e' },
  { shape: 'cyl', at: [3.0, 0.45, -2.1], size: [0.25, 0.25, 0.9], color: '#f4f4f4' },
  { shape: 'cyl', at: [-3.0, 0.2, -2.1], size: [0.25, 0.2, 0.4], color: '#c8553d' },
  { shape: 'ball', at: [-3.0, 0.75, -2.1], size: [0.45], color: '#43aa8b' },
] }
const compact = (s: CustomSet) => JSON.stringify({ ...s, pieces: undefined }).replace(/}$/, ', "pieces": [\n')
  + s.pieces!.map((p) => `  ${JSON.stringify(p)}`).join(',\n') + '\n]}'

const TEXTURES = ['bricks', 'planks', 'tiles', 'marble', 'stone', 'wood', 'straw', 'strata']

// a small outdoor set that uses what makes a set look 3D and hand-built: textured timber, a stacked haystack, layered depth
const FARM: CustomSet = { id: 'farm-yard', name: 'Farm Yard', kind: 'outdoor', floor: '#b98a56', back: '#ecd9a8', use_for: 'a dry farm: fence, hay and a barn, for talks and chases in the open', lights: [], shafts: [], pieces: [
  { shape: 'mound', at: [-24, 0, -40], size: [9, 0.4], color: '#c9a46b', backdrop: true },
  { shape: 'box', at: [0, 0.4, -9.5], size: [40, 0.8, 1.6], color: '#d9b24a', backdrop: true },
  { shape: 'box', at: [-5, 1.6, -9], size: [6, 3.2, 4], color: '#a8452f', backdrop: true, texture: 'planks' },
  { shape: 'box', at: [-5, 3.45, -9], size: [6.6, 0.3, 4.6], color: '#6b3a2a', backdrop: true },
  { shape: 'box', at: [-3, 0.62, -3.4], size: [0.16, 1.24, 0.16], color: '#8a5a32', texture: 'wood' },
  { shape: 'box', at: [0, 0.62, -3.4], size: [0.16, 1.24, 0.16], color: '#8a5a32', texture: 'wood' },
  { shape: 'box', at: [3, 0.62, -3.4], size: [0.16, 1.24, 0.16], color: '#8a5a32', texture: 'wood' },
  { shape: 'box', at: [0, 1.02, -3.34], size: [6.2, 0.12, 0.06], color: '#9a6a3c', texture: 'wood' },
  { shape: 'box', at: [0, 0.62, -3.34], size: [6.2, 0.12, 0.06], color: '#9a6a3c', texture: 'wood' },
  { shape: 'cyl', at: [3.6, 0.5, -2.6], size: [0.5, 0.65, 0.9], color: '#d8b24e', texture: 'straw' },
  { shape: 'mound', at: [3.6, 0.9, -2.6], size: [0.5, 0.85], color: '#e0bb58', texture: 'straw' },
  { shape: 'cyl', at: [-4, 1.1, -5], size: [0.1, 0.15, 2.2], color: '#7b5132', texture: 'wood' },
  { shape: 'ball', at: [-4, 2.6, -5], size: [1.1], color: '#4f9a45' },
  { shape: 'ball', at: [-3.5, 2.9, -5.2], size: [0.8], color: '#6bb35a' },
] }

/** the whole teaching text for sets (formats, space, the look, recipes, checklists), without a task: the one-shot prompt
 *  and the builder chat guide both wrap it. taken = ids already in use */
export function setSpec(taken: string[], idLine = 'Choose a lowercase id (a-z, 0-9, single dashes) and a display name of at most 40 characters.', idJ = '"<id>"', nameJ = '"<display name>"'): string {
  return `## Format
{"id": ${idJ}, "name": ${nameJ}, "use_for": "<one line: when a story should use this set>", "kind": "indoor" | "outdoor",
 "floor": "#rrggbb", "back": "#rrggbb", "pieces": [ <piece>, ... ],
 "lights": [ <light>, ... ], "shafts": [ <shaft>, ... ], "water": true, "default_weather": {"kind": "rain", "intensity": "medium"}}

- ${idLine} The id must NOT be one of: ${taken.join(', ') || '(none yet)'}. Also never use a built-in set id (room, office, street, dirt_road, countryside, orchard, stadium).
- use_for: one clear sentence (max 200 chars) telling a story writer what this set is good for. It is shown to the story AI.
- kind: indoor = a floor and a back wall at z -2.6 ("back" is the wall colour). outdoor = a wide floor and a sky ("back" is the sky colour); actors can walk and the world scrolls past along x.
- water (optional, outdoor only): true makes the floor a sea or lake with waves, foam, ripples and reflections. Use a blue floor.
- default_weather (optional): rain | snow | fog | wind | storm, intensity light | medium | heavy: the weather every scene here starts with.
- pieces: 20 to 45 for a rich set (max 60), drawn in order. Each piece is one of:
  - {"shape": "box",   "at": [x, y, z], "size": [width, height, depth], "color": "#rrggbb"}
  - {"shape": "cyl",   "at": [x, y, z], "size": [top radius, bottom radius, height], "color": "#rrggbb"}   a cone if the radii differ, a pole if equal
  - {"shape": "ball",  "at": [x, y, z], "size": [radius], "color": "#rrggbb"}
  - {"shape": "mound", "at": [x, y, z], "size": [radius, height factor 0.1-1], "color": "#rrggbb"}   squashed half-sphere: hills, bushes, hay domes, roofs of round huts
  Optional on any piece:
  - "texture": one of ${TEXTURES.filter((t) => t !== 'strata').map((t) => `"${t}"`).join(', ')} (a pattern in the piece's own colour: wood = grain, knots and seams for fences, rails, beams, tables; planks = vertical boards for barn walls and floors; bricks; stone; tiles; marble; straw = dry stalks for hay and thatch). Textured pieces look hand-made: use them on most big surfaces. ("strata" is only for cutaway ground.)
  - "label": {"text": "BAKERY", "color": "#1c1a1a", "size": 0.3, "plate": "#f4e3b0"} on a BOX: lettering on its front face (shop sign, door plate, screen); "plate" is an inked backing colour.
  - "backdrop": true (wall pictures, windows, far hills, buildings far behind: never hidden behind an actor).
  - "outline": false (no ink outline: ONLY for flat decals on a wall or floor markings). Everything else keeps its thick black ink outline: that line is the cartoon look.
- lights (optional, up to 12): {"at": [x, 0, z], "color": "#ffcf7a", "radius": 1.5, "strength": 0.5} a glowing pool on the floor under a lamp, torch, fire, window or oven.
- shafts (optional, up to 8): {"at": [x, y, z], "color": "#fff0c2", "width": 0.8, "angle": 25, "strength": 0.3} a slanted beam from a window or lamp (y = its height) down to the floor.
- "at" is the CENTRE of the piece, so a box of height h standing on the floor has y = h / 2; a cylinder y = height / 2; a ball y = radius.

## Space (world units, about 1 unit = 1 metre)
- Floor at y = 0. Actors stand on z = 0, x between -2 and 2; they are about 1.6 tall. The camera looks from +z.
- The video is VERTICAL (9:16): the screen is narrow. In most shots you see only about x -2.5..2.5 at z -2.5, and a close shot even less. Put the pieces that matter within |x| < 3.5 at z -2..-6, and spread the rest outward and backward for width.
- STAGE CLEARANCE (hard rule, the renderer refuses otherwise): anything that reaches into |x| < 2.2 must sit entirely behind z -1.0 (its front face, z + depth/2, must be STRICTLY below -1.0: aim for -1.1 or less, exactly -1.0 is refused). This includes wide pieces CENTRED off-stage whose width spans the actors (a 34-wide pier deck or long wall reaches |x| < 2.2 too), so size them so z + depth/2 <= -1.1. Nothing may come forward of z 0.6 anywhere.
- Indoor: the back wall is at z -2.6, so furniture sits between z -2.5 and -1.0; wall pictures and windows at z about -2.55 with "backdrop": true.
- Outdoor, three depth bands (this is what makes it look 3D): NEAR z -1.5..-4 a few chunky framing pieces (a fence, a haystack, a bush, a barrel) mostly beside the actors, never a wall right behind their heads; MID z -5..-16 repeated across x -14..14 (the world scrolls and wraps that band): trees, sheds, rows, poles; FAR z -20..-60 big calm shapes with "backdrop": true (mounds, hills, a village, a mountain), lighter and bluer the farther away.
- Every number within -80..80; sizes 0..80.

## How it is drawn (design for it)
- Everything gets a thick black ink outline; shapes are flat painted colour with a marker texture. The renderer adds the lighting itself: tops are lit, sides toned, undersides and the foot of walls darker, a rim of sky light on curved forms, and the scene mood (dawn, dusk, night, tense...) tints it. Do not paint shadows or highlights; just choose mid-tone colours.
- Make things read as 3D solids: build objects from SEVERAL stacked, overlapping, different-sized pieces, not one box. A house = body box + a wider darker roof box + a door box + 2 window boxes (use "#9fd3f5", they get a glossy highlight). A tree = trunk cylinder (wood) + 2-3 overlapping balls in two greens. A haystack = a cone cylinder (straw) + a mound dome (straw) on top. A fence = square posts every 1.5 (wood) + 2 long rails (wood). A lamp post = thin cylinder + ball + a light pool in "lights".
- Use a calm light-to-mid floor and back so the black-ink actors with white heads stand out; keep the strongest colours for 2-3 focal pieces. 3-4 main colours plus floor and back.
- Nothing tiny: anything under about 0.1 units vanishes at video size. Chunky and readable.

## Examples (in this exact format)
Indoor, the built-in office:
\`\`\`json
${compact(EXAMPLE)}
\`\`\`
Outdoor, a small farm yard (textures, a stacked haystack, a fence, depth bands):
\`\`\`json
${compact(FARM)}
\`\`\`

${aiCheck([
  'List the 3-5 things that say where we are at a glance (a bakery: counter, bread shelves, oven, shop window; a farm: fence, hay, barn, windmill) and build those big and well; skip filler.',
  'Compose like a stage: the centre (x -2..2, near z 0) stays empty for the actors; key pieces frame them behind and to the sides; one clear focal piece behind the middle but not touching the actors\' heads.',
  'Outdoor: fill all three depth bands (near, mid, far). Indoor: wall (windows, pictures), furniture at two depths, and a floor feature.',
  'Pick the palette, texture the large surfaces (wood, planks, bricks, straw, stone), and add lights or shafts for any lamp, fire or window.',
  'Build each object from stacked, touching pieces (a table top resting on its legs, a ball crown sitting on a trunk), never floating or sunk.',
  'Vary heights and sizes; repeat a few motifs (posts, trees, stacks) at different scales rather than many different things.',
], [
  'Stage clearance: every piece that reaches |x| < 2.2 (wide pieces too, by their full width) has z + depth/2 <= -1.1 (exactly -1.0 is refused), and nothing comes forward of z 0.6.',
  'Pieces on the floor have y = height / 2 (a cyl uses its height, a ball its radius), so nothing sinks or floats; roofs and caps sit ON the body (y = body top + their own half height).',
  'size has the right count: box and cyl 3 values, ball 1, mound 2; colours are 6-digit hex; texture is one of the names above; label only on boxes.',
  'It has use_for, 20+ pieces (outdoor 25+), at least 3 textured pieces, thick outlines kept (outline false only on flat decals).',
])}`
}

/** the prompt for a set called "name": paste it into any AI chat; taken = set names already in use; details = what it
 *  should look like (optional); id = the id the story already uses (default: from the name) */
export function buildSetPrompt(name: string, taken: string[], details = '', id = ''): string {
  const thing = name.trim() || 'a set'
  id = slugify(id || thing) || 'set'
  const title = name.trim() ? JSON.stringify(name.trim().slice(0, 40)) : '"<display name, max 40 chars>"'
  const brief = details.trim() ? `\n\nWhat it should look like: ${details.trim()}` : ''
  return `You are designing a set (a scene location) for a 3D cartoon renderer with stick-figure actors. Design: **${thing}**.${brief}

Reply with ONE JSON object in a \`\`\`json code block and nothing else.

${setSpec(taken, `Use exactly this id and name.`, JSON.stringify(id), title)}

Now design **${thing}** and reply with only its JSON object.`
}

const hex = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback)
const nums = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number')

/** the AI's reply (raw JSON, a fenced block, or JSON inside other text; a {"sets": [...]} file takes the first) ->
 *  a set to load into the editor, or an error message */
export function importSet(text: string): { set?: CustomSet; error?: string } {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1]
  const raw = fenced ?? text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)
  let j: unknown
  try {
    j = JSON.parse(raw)
  } catch (e) {
    return { error: `Not valid JSON: ${(e as Error).message}` }
  }
  const s = (Array.isArray((j as { sets?: unknown })?.sets) ? (j as { sets: unknown[] }).sets[0] : j) as Partial<CustomSet>
  if (!s || typeof s !== 'object' || !Array.isArray(s.pieces)) return { error: 'Expected an object with a "pieces" array.' }
  const pieces: SetPiece[] = []
  for (const [i, p] of (s.pieces as Partial<SetPiece>[]).entries()) {
    const n = SIZES[p?.shape as SetPiece['shape']]
    if (!n || !nums(p.at, 3) || !nums(p.size, n)) {
      return { error: `Piece #${i + 1}: needs "shape" (box, cyl, ball, mound), "at" as [x, y, z] and "size" with ${n ?? 'the right number of'} values.` }
    }
    pieces.push({ shape: p.shape!, at: p.at!, size: p.size!, color: hex(p.color, '#999999'),
      ...(p.backdrop ? { backdrop: true } : {}), ...(p.outline === false ? { outline: false } : {}),
      ...(typeof p.texture === 'string' && TEXTURES.includes(p.texture) ? { texture: p.texture as SetPiece['texture'] } : {}),
      ...(p.shape === 'box' && p.label && typeof p.label === 'object' ? { label: p.label } : {}) })
  }
  const name = typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 40) : 'New set'
  const list = <T,>(v: unknown, max: number) => (Array.isArray(v) ? (v.slice(0, max) as T[]) : [])
  return { set: { id: slugify(typeof s.id === 'string' ? s.id : name) || 'set', name, kind: s.kind === 'outdoor' ? 'outdoor' : 'indoor',
    floor: hex(s.floor, '#d9c7a3'), back: hex(s.back, '#f6e7c8'), pieces,
    // the rest is passed through as the AI wrote it: the server checks every field on save
    lights: list(s.lights, 12), shafts: list(s.shafts, 8),
    ...(typeof s.use_for === 'string' && s.use_for.trim() ? { use_for: s.use_for.trim().slice(0, 200) } : {}),
    ...(s.water === true && s.kind === 'outdoor' ? { water: true } : {}),
    ...(s.default_weather && typeof s.default_weather === 'object' ? { default_weather: s.default_weather } : {}) } }
}
