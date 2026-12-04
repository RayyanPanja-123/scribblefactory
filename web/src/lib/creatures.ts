// Creatures: cast bodies (library/creatures.json + the engine's built-ins, default human), the "Build with AI" prompt
// for a new drawn one and the importer for the AI's reply. The server (schema CustomCreature) still checks everything.
import type { components } from '../api/types'
// @ts-expect-error plain JS module from the engine, no types
import { BUILTIN, JOINT_OF, RIGS } from '../../../engine/page/creatures.js'
import { PTS_CHECK, aiCheck } from './aiCheck'
import { slugify } from './slug'

export type CustomCreature = components['schemas']['CustomCreature']
export type CreatureShape = components['schemas']['CreatureShape']
export type CreatureCatalog = components['schemas']['CreatureCatalog']
export type Rig = CustomCreature['rig']

export const builtinCreatures = BUILTIN as CustomCreature[]
export const rigParts = RIGS as Record<Rig, { parts: Record<string, boolean>; hands: boolean }>
export const jointOf = JOINT_OF as Record<string, string>
export const RIG_LIST: Rig[] = ['humanoid', 'bird', 'quadruped', 'biped', 'crawler']
export const DEFAULT_BUILD = { head: 1, body_w: 1, body_h: 1, leg: 1, arm: 1, head_color: '#ffffff' }
export const RIG_NOTES: Record<Rig, string> = {
  humanoid: 'a stickman with its own proportions and head colour: face, expressions, costume and hands, like every human',
  bird: 'two legs and a wing: chicken, duck, penguin, crow. Flaps when startled, pecks to eat',
  quadruped: 'four legs: cat, dog, horse, cow, pig. Hops when excited, wags its tail',
  biped: 'stands on two legs with arms, seen from the side: monkey, bear, robot, alien. Has hands (props, give, carry)',
  crawler: 'no legs: snake, worm, slug, caterpillar. The body ripples as it moves',
}

const POSES = ['idle', 'walk', 'run', 'talk', 'eat', 'cheer', 'stagger', 'lie']
/** the poses a preview shows for a rig. A biped or humanoid lies down like a stickman: the renderer tips the whole
 *  card over, so there is no lying drawing */
export const posesFor = (rig: Rig) => (rig === 'biped' || rig === 'humanoid' ? POSES.filter((a) => a !== 'lie') : POSES)

/** every creature by id: built-ins, then the library's (a custom one never shares a built-in id) */
export const allCreatures = (c: CreatureCatalog | null | undefined): CustomCreature[] => [...builtinCreatures, ...[...(c?.custom ?? [])].reverse()] // custom: newest first
export const isBuiltinCreature = (id: string) => builtinCreatures.some((c) => c.id === id)

const compact = (c: CustomCreature) => JSON.stringify(c)

const partsOf = (rig: Rig) => Object.entries(rigParts[rig].parts).map(([p, need]) => `- ${p}${need ? ' (required)' : ' (optional)'}${p === 'body' ? ': ground space' : `: around joint "${jointOf[p]}"`}`).join('\n')
const exampleBlock = (rig: Rig | null) => {
  if (rig) {
    const example = builtinCreatures.find((c) => c.rig === rig)!
    return `## Example (the built-in ${example.name.toLowerCase()}, a ${rig})
This shows the format and scale only. Do NOT copy its look: unless you were asked for a ${example.name.toLowerCase()}, nothing about yours should look like one.
\`\`\`json
${compact(example)}
\`\`\``
  }
  return `## Examples (one built-in per rig: they show the format and scale only; never copy their look)
${RIG_LIST.filter((r) => r !== 'humanoid').map((r) => builtinCreatures.find((c) => c.rig === r)).filter(Boolean).map((c) => `\`\`\`json\n${compact(c!)}\n\`\`\``).join('\n\n')}`
}

/** the teaching text for a drawn creature (bird, quadruped, biped, crawler) without a task; rig: its rig, or null when the AI chooses */
export function drawnCreatureSpec(taken: string[], rig: Rig | null, idLine = 'Choose a lowercase id (a-z, 0-9, single dashes) and a display name of at most 40 characters.', idJ = '"<id>"', nameJ = '"<display name>"'): string {
  return `## Format
{"id": ${idJ}, "name": ${nameJ}, "rig": ${rig ? JSON.stringify(rig) : '"<rig>"'}, "accent": "#rrggbb",
 "joints": {"<joint>": [x, y], ...}, "face": {"eye": [x, y], "mouth": [x, y]}, "parts": {"<part>": [<shape>, ...], ...}}

- ${idLine} The id must NOT be one of: ${taken.join(', ') || '(none yet)'}.
${rig ? `- Parts of a ${rig}:\n${partsOf(rig)}` : `- rig: how it moves, one of bird, quadruped, biped, crawler (a person-like stickman body is the separate "humanoid" format at the end). The parts you may draw depend on the rig:\n${RIG_LIST.filter((r) => r !== 'humanoid').map((r) => `  ${r} (${RIG_NOTES[r]}):\n${partsOf(r).replace(/^/gm, '  ')}`).join('\n')}`}
- joints: one per part you draw (besides body), named as above, plus "hip"${rig === 'crawler' ? ' (not used by a crawler)' : rig ? '' : ' (a crawler does not use hip)'}. Each joint is where that part attaches, in ground space. No unused joints.
- stump (optional): a short neck stump with a dark red cut on top, drawn instead of the head for a headless character.
- face: eye = a dot that blinks, mouth = opens while it talks (hidden when shut), both in the head's space (in body space if there is no head). Animals have only eyes and a mouth: no eyebrows, no expressions.

Each shape is one of (1 to 60 per part, drawn in order, later on top):
- {"shape": "rect",    "pts": [[x0, y0], [x1, y1]], "fill": "$main", "width": 8}
- {"shape": "circle",  "pts": [[cx, cy]], "r": 40, "fill": "$main", "width": 10}
- {"shape": "ellipse", "pts": [[cx, cy]], "r": 120, "ry": 50, "rot": 0, "fill": "$main", "width": 10}   r = x radius, ry = y radius, rot = degrees clockwise
- {"shape": "poly",    "pts": [[x, y], [x, y], [x, y], ...], "fill": "$accent", "width": 8}   3 to 40 points, closed
- {"shape": "line",    "pts": [[x, y], [x, y], ...], "fill": "#e8a33a", "width": 9}   open stroke; fill is its colour (default black)

- fill: "$main" (the character's colour, chosen per story: use it for fur / feathers / skin), "$accent" (its second colour, else your "accent"), a fixed "#rrggbb" for things that never change colour (a beak, hooves, a red comb), or null for outline only.
- width: black ink outline, 0 to 40: 10-12 for the body, 6-9 for limbs and details, 0 for spots with no outline.
- A tail or a thin limb as a coloured stroke with an ink edge: a black line first (width w + 10), then the same line with "fill": "$main" and width w.

## Coordinate space (canvas px)
- Side view, facing RIGHT (+x is forward). y goes DOWN: negative y is up. The ground is y = 0.
- body: in ground space, around (0, 0) = the ground under the creature's middle.
- every other part: around its own joint at (0, 0), drawn at rest: legs and arms hang straight DOWN from the joint (+y), the foot at y = the joint's height above the ground (so it just touches the ground), a head / neck rises from the neck joint, a tail trails back (-x), a wing lies along the body.
- The rig rotates each part about its joint (legs swing, the head pecks or nods, wings flap, the tail wags), so draw each part around its joint, not where it would be in ground space.
- Scale: a person is about 950 px tall. Keep real proportions roughly (a cat ~250 tall, a horse ~900). The card is x -512..512, y up to -1000. Legs: the hip / shoulder joint y is minus the leg length.

## Style
Flat, bold, readable cartoon: few simple shapes, flat fills, thick black outlines, no gradients, no tiny details. The renderer adds a hand-drawn wobble. Big shapes first, details on top.

${exampleBlock(rig)}

${aiCheck([
  'Name what makes this animal recognisable in silhouette (a horse: long neck and head, mane, deep chest, a bushy tail; a giraffe: the neck; a pig: round body, snout, curly tail) and exaggerate exactly that.',
  'Fix the proportions before drawing, from the real animal: total height, body length and depth, leg length. Legs are usually about as long as the body is deep (a horse) or shorter (a cat, a dog, a pig); long thin stilts look wrong.',
  'Body first: one big chunky shape. Then each part around its joint, with the joint INSIDE the body so every part tucks under it (the body is drawn on top and hides the seam).',
  'Give limbs thickness: a tapered shape 40-60 wide for a big animal, with a thigh / shoulder bulge at the top, and a foot, hoof or paw at the bottom.',
  'A furry or hairy tail is a filled poly that widens and flows (a horse tail hangs down in a long tuft), not a thin stick; only thin tails (a rat, a cat) are strokes.',
  'Colours: "$main" for the coat, "$accent" for the second colour (mane, spots, belly, ears), fixed colours only for beaks, hooves, horns.',
], [
  PTS_CHECK,
  'Feet touch the ground: for each leg, joint y + the leg drawing\'s lowest y = 0 (the leg ends exactly at the ground).',
  'Every joint sits inside or on the edge of the body shape, and there is a joint for every part you drew.',
  'The total height matches the real animal at a person = 950 scale, and everything fits x -512..512, y -1000..0.',
  'The eye and mouth are on the head, in the head\'s space (around the neck joint), where the face actually is.',
])}`
}

/** the teaching text for a humanoid body (a build, no drawing) without a task */
export function humanoidSpec(taken: string[], idLine = 'Choose a lowercase id (a-z, 0-9, single dashes) and a display name of at most 40 characters.', idJ = '"<id>"', nameJ = '"<display name>"'): string {
  return `## Format
{"id": ${idJ}, "name": ${nameJ}, "rig": "humanoid",
 "build": {"head": 1, "body_w": 1, "body_h": 1, "leg": 1, "arm": 1, "head_color": "#ffffff"}}

- ${idLine} The id must NOT be one of: ${taken.join(', ') || '(none yet)'}.
- build: factors of the standard stickman (1 = a normal human), each 0.7 to 1.3: head (head size), body_w (body
  width), body_h (body height), leg (leg length), arm (arm length). Push them toward the edges for a clear silhouette
  (a giant: legs and body 1.3, small head; a child: big head, short legs). head_color: the skin, "#rrggbb".
- No parts, joints or face: the renderer draws the stickman itself, with face, expressions, costume and hands.
  Clothes are not part of the body: they come from each cast member's costume.

${aiCheck([
  'Decide the one thing the silhouette should say (huge, tiny, lanky, stocky, big-headed) and push the one or two factors that say it hardest.',
  'Keep the rest near 1 so the contrast reads; changing everything a little reads as nothing.',
  'Pick a head_color that reads clearly against black ink and a light background (skin tones, or a bold colour for an alien / robot).',
], [
  'Every build factor is a number from 0.7 to 1.3; head_color is a 6-digit hex.',
])}`
}

/** the whole text a builder chat needs for creatures: every rig, the drawn format and the humanoid build */
export const creatureSpec = (taken: string[]) => drawnCreatureSpec(taken, null) + '\n\n---\n\n# Humanoid bodies (rig "humanoid"): a person-like stickman, no drawing\n' + humanoidSpec(taken).replace('## Format', '## Humanoid format')

/** the prompt for a creature called "name" on rig: paste it into any AI chat. taken = ids already in use */
export function buildCreaturePrompt(name: string, rig: Rig, taken: string[], details = '', id = ''): string {
  const thing = name.trim() || 'an animal'
  id = slugify(id || thing) || 'creature'
  const brief = details.trim() ? `\n\nWhat it should look like: ${details.trim()}` : ''
  if (rig === 'humanoid') {
    return `You are designing a humanoid body for a hand-drawn stick-figure video renderer. Design: **${thing}** (${RIG_NOTES.humanoid}).${brief}

Reply with ONE JSON object in a \`\`\`json code block and nothing else.

${humanoidSpec(taken, 'Use exactly this id and name.', JSON.stringify(id), JSON.stringify(name.trim().slice(0, 40) || 'New humanoid'))}

Now design **${thing}**${brief ? ` (${details.trim()})` : ''} and reply with only its JSON object.`
  }
  return `You are drawing a cartoon character (an animal, a person, a robot…) for a hand-drawn stick-figure video renderer. Design: **${thing}**, on the **${rig}** rig (${RIG_NOTES[rig]}).${brief}

Reply with ONE JSON object in a \`\`\`json code block and nothing else.

${drawnCreatureSpec(taken, rig, 'Use exactly this id and name.', JSON.stringify(id), JSON.stringify(name.trim().slice(0, 40) || 'New creature'))}

Now design **${thing}** from scratch${brief ? ` (${details.trim()})` : ''} and reply with only its JSON object.`
}

/** the AI's reply (raw JSON, a fenced block, or JSON inside other text; a {"creatures": [...]} file takes the first)
 *  -> a creature to load into the editor, or an error message. The server checks the rest on save. */
export function importCreature(text: string): { creature?: CustomCreature; error?: string } {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1]
  const raw = fenced ?? text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)
  let j: unknown
  try {
    j = JSON.parse(raw)
  } catch (e) {
    return { error: `Not valid JSON: ${(e as Error).message}` }
  }
  const c = (Array.isArray((j as { creatures?: unknown })?.creatures) ? (j as { creatures: unknown[] }).creatures[0] : j) as Partial<CustomCreature>
  if (!c || typeof c !== 'object') return { error: 'Expected a JSON object.' }
  if (!RIG_LIST.includes(c.rig as Rig)) return { error: `"rig" must be one of ${RIG_LIST.join(', ')}.` }
  const name = typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 40) : 'New creature'
  const id = slugify(typeof c.id === 'string' ? c.id : name) || 'creature'
  if (c.rig === 'humanoid') {
    return { creature: { id, name, rig: 'humanoid', accent: c.accent ?? '#3a2a1e', joints: {}, face: {}, parts: {},
      build: { ...DEFAULT_BUILD, ...(c.build ?? {}) } } as CustomCreature }
  }
  if (!c.parts || typeof c.parts !== 'object' || !c.parts.body) return { error: 'Expected an object with "parts" including "body".' }
  return { creature: { id, name, rig: c.rig as Rig,
    accent: c.accent ?? '#3a2a1e', wobble: c.wobble ?? 0, jelly: c.jelly ?? 0, joints: c.joints ?? {}, face: c.face ?? {}, parts: c.parts } as CustomCreature }
}
