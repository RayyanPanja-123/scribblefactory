import type { ObjectPiece, WorldObject } from './objects'
import { aiCheck } from './aiCheck'
import { slugify } from './slug'

const sizes: Record<ObjectPiece['shape'], number> = { box: 3, cyl: 3, ball: 1, mound: 2 }
const CAPS = ['move', 'carry', 'enter', 'ride', 'open', 'close', 'break', 'steal', 'remove', 'sit', 'push']
const CATS = ['vehicle', 'container', 'furniture', 'equipment', 'debris', 'sky', 'env', 'scifi', 'other']
const hex = (v: unknown, fallback: string) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback
const nums = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number')

const BARREL = { id: 'barrel', name: 'Barrel', category: 'container', capabilities: ['carry'], carry_mode: 'two-hand', pieces: [
  { shape: 'cyl', at: [0, 0.45, 0], size: [0.38, 0.38, 0.9], color: '#8a5a32', texture: 'wood' },
  { shape: 'cyl', at: [0, 0.2, 0], size: [0.4, 0.4, 0.09], color: '#3a3a40' },
  { shape: 'cyl', at: [0, 0.7, 0], size: [0.4, 0.4, 0.09], color: '#3a3a40' },
  { shape: 'cyl', at: [0, 0.91, 0], size: [0.34, 0.34, 0.04], color: '#a47244', texture: 'wood' },
] }
const CAMPFIRE = { id: 'campfire', name: 'Campfire', category: 'env', capabilities: [], carry_mode: 'none', look: 'card', size: 0.9, layer: 'stage',
  states: ['lit', 'out'],
  anims: [{ kind: 'pulse', amp: 0.06, hz: 2, when: ['lit'] }],
  emitters: [{ kind: 'fire', at: [0, 0.15], when: ['lit'], scale: 1 }, { kind: 'smoke', at: [0, 0.5], when: ['out'], scale: 0.7 }],
  shapes: [
    { shape: 'circle', pts: [[-250, -55]], r: 60, fill: '#8d8d96', width: 9 },
    { shape: 'circle', pts: [[250, -55]], r: 60, fill: '#8d8d96', width: 9 },
    { shape: 'rect', pts: [[-210, -110], [210, -50]], fill: '#7a4a24', width: 9 },
    { shape: 'rect', pts: [[-150, -170], [150, -110]], fill: '#8a5a32', width: 9 },
    { shape: 'poly', pts: [[-120, -170], [-60, -330], [-20, -250], [20, -430], [80, -280], [130, -340], [140, -170]], fill: '#f08a24', width: 8, when: ['lit'] },
    { shape: 'poly', pts: [[-60, -170], [-10, -280], [20, -220], [60, -170]], fill: '#ffd24a', width: 0, when: ['lit'] },
  ] }
const WAGON = { id: 'wagon', name: 'Wagon', category: 'vehicle', capabilities: ['enter', 'move'], carry_mode: 'none', look: 'card', size: 1.7, layer: 'stage',
  seats: [[-0.15, 0.55], [0.35, 0.55]], clip_y: 0.6,
  shapes: [
    { shape: 'rect', pts: [[-420, -330], [420, -150]], fill: '$main', width: 9 },
    { shape: 'rect', pts: [[-420, -330], [-380, -520]], fill: '$main', width: 9, layer: 'back' },
    { shape: 'rect', pts: [[-420, -250], [420, -215]], fill: '$accent', width: 0 },
    { shape: 'circle', pts: [[-250, -100]], r: 100, fill: '#4a3424', width: 10 },
    { shape: 'circle', pts: [[250, -100]], r: 100, fill: '#4a3424', width: 10 },
    { shape: 'circle', pts: [[-250, -100]], r: 30, fill: '#cdb48a', width: 6 },
    { shape: 'circle', pts: [[250, -100]], r: 30, fill: '#cdb48a', width: 6 },
  ], params: { main: '#a8452f', accent: '#e0bb58' } }
const json = (o: unknown) => '```json\n' + JSON.stringify(o) + '\n```'

/** the whole teaching text for World Items (the two looks, every field, interactions, checklists), without a task: the
 *  one-shot prompt and the builder chat guide both wrap it. taken = ids already in use */
export function itemSpec(taken: string[], idLine = 'Choose a lowercase id (a-z, 0-9, single dashes) and a display name of at most 40 characters.', idJ = '"<id>"', nameJ = '"<display name>"'): string {
  return `## What a World Item is
A reusable scene thing that a story places and uses: a planet, a saucer, a barrel, a campfire, a car, a door, a bench, a crystal. A story puts one on stage with \`@item tag: <id>\`, switches its states (\`@item tag: state lit\`), flies or moves it (\`@do tag: fly left\`), lets cast members use it (\`@do bob: open tag\`, \`sit\`, \`push\`, \`pickup\`, \`enter\`, \`drive\`) and removes it. There are TWO looks; choose the right one:
- look "card" (the default choice for anything that has states, animates, moves a lot, gives off particles, sits in the sky or far background, or looks best as a clean drawing): a hand-inked 2D drawing on a camera-facing card.
- look "pieces" (3D, built from boxes / cylinders / balls): only for solid, chunky, mostly static things seen from the front: a crate, a barrel, a table, a simple statue. 3-12 pieces.

## Format (shared)
{"id": ${idJ}, "name": ${nameJ}, "category": "vehicle|container|furniture|equipment|debris|sky|env|scifi|other", "capabilities": [...], "carry_mode": "none|one-hand|two-hand|vehicle", ...look fields...}
- ${idLine} The id must NOT be one of: ${taken.join(', ') || '(none yet)'}.
- capabilities (only these, only what the story needs): move, carry, enter, ride, open, close, break, steal, remove, sit, push.
- carry_mode: one-hand (a lantern), two-hand (a barrel, a crate), vehicle, or none. A carry capability needs a carry_mode other than none, and the other way round.
- Capability rules (a card is refused otherwise): carry needs "prop" (the id of a library prop the hand holds after pickup; ask me for it, or use a known one); enter needs "seats"; sit needs anchors.seat; open and close need the states "open" and "closed".

## look "pieces"
Add "pieces": 3 to 12 chunky primitives, each {"shape": "box|cyl|ball|mound", "at": [x, y, z], "size": [...], "color": "#rrggbb"} plus optional "texture" (${'"bricks", "planks", "tiles", "marble", "stone", "wood", "straw"'}) and "outline": false. box and cyl take 3 sizes (cyl: top radius, bottom radius, height), ball 1, mound 2 (radius, height factor). Coordinates within -4..4, the object centred on x = 0, z = 0 with its bottom on y = 0 (a piece of height h standing on the ground has y = h / 2). Pieces stack and overlap; nothing floats. They get thick ink outlines, textured surfaces and lighting from the renderer; make 3D solids from several pieces (a barrel: a wood cylinder, two darker hoops slightly wider, a lid).

## look "card" (drawn)
Add: "look": "card", then either "draw" (a built-in drawing: planet, saucer, pod, bench, crystal, sun, plant; tune it with "params": {"main": "#rrggbb", "accent": "#rrggbb", "rings": 0-3 (planet), "stalks": 1-6 (plant)}) or "shapes" (your own ink drawing, below). Prefer your own shapes unless a built-in is exactly what is needed.
- "size": the card's height in world units (an actor is 1.6): a campfire 0.9, a car 1.7, a planet in the sky 4-12. The card is SQUARE: width = size. Your drawing's 1000 px of canvas height is shown "size" units tall, so draw the object to fill most of it.
- "layer": "sky" (far behind everything, haze-free, barely moves: planets, sun, moon), "back" (distant, hazed), "mid" (scenery behind the stage: a house, a windmill), "stage" (right beside the actors: a campfire, a car, a door, a bench), "front" (in front of the whole cast: a judge's table, a rail, a foreground plant).
- Items that must sit together (a toaster on a table, a slice in a toaster, a sun over a skyline) share one "layer" and one "size", each drawn at its own place inside the card (offset its shapes: the toaster's base on the table top), and the story gives them the same "at": different layers have different depths, so they drift apart and change scale. A "sky" card is far away and shows tiny: for a big sun or moon that must be seen, use "back" with a large size (4-6) and draw it high in the card.
- A floating thing (a blown-up toaster, hovering toast) is drawn high in its card and lifted by its state, not placed in the air by the story. Every shape point must stay within -1024..1024 px or the item is refused.
- "shapes" (up to 60, drawn in order, later on top), canvas px with the ground contact point at (0, 0); x -512..512, y up is NEGATIVE: the top of a tall object is about y -900. (A sky or back card's point (0, 0) is its middle: centre the drawing around it, y -500..500.) Each shape: {"shape": "rect|circle|ellipse|line|poly", "pts": [...], "r"?, "ry"?, "rot"?, "fill": "#rrggbb" | "$main" | "$accent" | null, "width": 0-40, "when"?: ["state"], "layer"?: "back"|"front"}
  - rect: 2 opposite corners; circle: [[cx, cy]] with r; ellipse: [[cx, cy]] with r (x radius), ry, rot (degrees); line: 2-40 points, "fill" is its colour; poly: 3-40 points, closed.
  - "$main" / "$accent": the item's tint colours (a story may recolour a car); give defaults in "params": {"main": "#...", "accent": "#..."}. Use $main for the big body and $accent for trim.
  - "when": ["lit"] shows the shape only in those states. "layer": "back" draws behind the riders seated in the item (seat backs), "front" (default) over them.
  - width: ink outline 7-10 for the body, 4-6 for details, 0 for shading bands and highlights.
- "states": up to 8 state names (lowercase, dashes; the first is the default; never "remove" or "state"). Use them for a real change in look: lit / out, open / closed, flying / landed, whole / broken. Shapes and animations use "when" to follow a state.
- "anims" (up to 6; a pure loop in time): {"kind": "rotate|sway|bob|drift|pulse|blink|flow", "amp": n, "hz": n, "when"?: [states]}. rotate: spins amp degrees per second; sway: tilts +-amp degrees about its base (hz cycles/s); bob: rises and falls +-amp world units; drift: wanders +-amp units sideways; pulse: grows and shrinks by amp share (0-0.9); blink: fades by amp share (0-1); flow: scrolls a planet's bands. Small, slow amounts look best (bob 0.1, sway 3-6).
- "sounds" (up to 4; optional): {"sound": "<an id from the library's SOUNDS list>", "volume": 0-1, "when"?: [states], "every"?: 0.3-30, "burst"?: "sparks|hit|smoke|fire|explode"}. Without "every" the sound is a bed that loops quietly while the item is in one of its "when" states (a lit forge crackling, a running engine). With "every" it is a cue every that many seconds while it is (a ticking clock, an anvil), and "burst" throws that effect from the item on the same beat (every 1.2 s a hit that also throws sparks). Only use sound ids the library has; leave it out when none fits.
- "emitters" (up to 4; particles): {"kind": "fire|smoke|sparks|trail", "at": [x, y], "when"?: [states], "scale": 0.2-5}; at = world units from the base point, x toward the item's front, y up. fire for flames, smoke over a chimney or a dead fire, sparks for welding or a broken wire, trail behind a flying ship.
- Interaction points (world units from the base point; x toward the front, y up): "anchors": {"handle": [x, y] (what open / close / push reach for), "seat": [x, y] (where sit puts the hips), "pickup": [x, y]}; "seats": [[x, y], ...] up to 4, front to back (enter: where riders sit, hips); "clip_y": riders are drawn only above this height (the panel line; their legs are inside); "prop": the prop id held after pickup.

## Examples (in this exact format)
A built barrel:
${json(BARREL)}
A drawn campfire with states, an animation and particles:
${json(CAMPFIRE)}
A drawn wagon riders can enter (seats, clip line, recolourable):
${json(WAGON)}

${aiCheck([
  'Decide card or pieces first: states, particles, animation, flying, sky or far scenery means card; a solid prop to carry or stack means pieces.',
  'Name the 2-4 features that make it recognisable and build the silhouette from big shapes; add details, shading bands (width 0, darker shade) and one highlight.',
  'List the states and interactions the story needs, then add exactly the fields that make them play (seats, anchors, states, emitters); not more.',
  'Use 2-3 clear colours; for a recolourable thing use $main and $accent with defaults in params.',
  'Check scale: the size field against a 1.6 tall actor, and the drawing filling the card.',
], [
  'Card: either draw or shapes; shapes use px (x -512..512, y -1000..24, up is negative) with the ground contact at (0, 0); ellipse has r and ry; circle only r; every "when" names a state in "states".',
  'The capability rules hold: carry needs carry_mode and prop; enter needs seats; sit needs anchors.seat; open/close need states "open" and "closed".',
  'Pieces: "at" is [x, y, z], bottom on y = 0, size counts 3/3/1/2, colours 6-digit hex, max 12 pieces; a card has NO pieces and a pieces item has no shapes, states, anims or emitters.',
  'The id is lowercase, not in the taken list, and the JSON has no keys besides the ones described.',
])}`
}

export function buildObjectPrompt(name: string, taken: string[], details = '') {
  const thing = name.trim() || 'a world object'
  const id = slugify(thing) || 'world-object'
  return `Design a reusable World Item for a stick-figure cartoon renderer: ${thing}.${details.trim() ? `\nDescription: ${details.trim()}` : ''}

Reply with ONE JSON object in a \`\`\`json code block and nothing else.

${itemSpec(taken, `Use exactly this id and name.`, JSON.stringify(id), JSON.stringify(name.trim().slice(0, 40) || '<name>'))}

Now design **${thing}** and reply with only its JSON object.`
}

const pass = <T,>(v: unknown, max: number): T[] => (Array.isArray(v) ? (v.slice(0, max) as T[]) : [])

export function importObject(text: string): { object?: WorldObject; error?: string } {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1]
  const raw = fenced ?? text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)
  let j: unknown
  try { j = JSON.parse(raw) } catch (e) { return { error: `Not valid JSON: ${(e as Error).message}` } }
  const o = (Array.isArray((j as { objects?: unknown })?.objects) ? (j as { objects: unknown[] }).objects[0] : j) as Partial<WorldObject>
  const card = o?.look === 'card'
  if (!o || typeof o !== 'object' || (card ? !o.draw && !(Array.isArray(o.shapes) && o.shapes.length) : !Array.isArray(o.pieces) || !o.pieces.length)) {
    return { error: card ? 'A card needs "draw" (a built-in drawing) or a non-empty "shapes" array.' : 'Expected an object with a non-empty pieces array.' }
  }
  const pieces: ObjectPiece[] = []
  for (const [i, p] of (card ? [] : (o.pieces as Partial<ObjectPiece>[])).entries()) {
    const n = sizes[p.shape as ObjectPiece['shape']]
    if (!n || !nums(p.at, 3) || !nums(p.size, n)) return { error: `Piece #${i + 1} has invalid shape, at, or size.` }
    pieces.push({ shape: p.shape!, at: p.at!, size: p.size!, color: hex(p.color, '#8a5a32'),
      ...(typeof (p as { texture?: unknown }).texture === 'string' ? { texture: (p as { texture: string }).texture } : {}),
      ...(p.outline === false ? { outline: false } : {}) } as ObjectPiece)
  }
  const capabilities = (Array.isArray(o.capabilities) ? o.capabilities : []).filter((x): x is WorldObject['capabilities'][number] => CAPS.includes(String(x)))
  const carry_mode = ['none', 'one-hand', 'two-hand', 'vehicle'].includes(String(o.carry_mode)) ? o.carry_mode! : 'none'
  if (carry_mode !== 'none' && !capabilities.includes('carry')) capabilities.push('carry')
  const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 40) : 'New World Item'
  const base = { id: slugify(typeof o.id === 'string' ? o.id : name) || 'world-object', name, category: CATS.includes(String(o.category)) ? o.category! : 'other', capabilities, carry_mode, pieces }
  if (!card) return { object: base as WorldObject }
  // a card: the drawing and behaviour fields are passed through as the AI wrote them; the server checks each on save
  const keep = Object.fromEntries((['draw', 'size', 'layer', 'clip_y', 'prop', 'params', 'anchors'] as const).filter((k) => o[k] != null).map((k) => [k, o[k]]))
  return { object: { ...base, look: 'card', ...keep, shapes: pass(o.shapes, 60), states: pass(o.states, 8), anims: pass(o.anims, 6),
    emitters: pass(o.emitters, 4), sounds: pass(o.sounds, 4), seats: pass(o.seats, 4) } as WorldObject }
}
