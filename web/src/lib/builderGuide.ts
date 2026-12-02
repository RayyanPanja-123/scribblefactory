// The dedicated builder chats: one guide per library item kind, pasted ONCE at the start of a chat with any AI. The AI
// then asks what to build, builds it, and keeps building (revisions, more items) in the same chat. The guide's
// knowledge is the same spec the one-shot "Generate with AI" prompts use (setSpec / propSpec / itemSpec): one place
// teaches the formats, so the two never drift apart.
import { itemSpec } from './objectPrompt'
import { propSpec } from './propPrompt'
import { setSpec } from './setPrompt'

export type BuilderKind = 'set' | 'prop' | 'item'

export const BUILDERS: Record<BuilderKind, { title: string; noun: string; plural: string }> = {
  set: { title: 'Set Builder', noun: 'set', plural: 'sets' },
  prop: { title: 'Prop Builder', noun: 'prop', plural: 'props' },
  item: { title: 'World Item Builder', noun: 'World Item', plural: 'World Items' },
}

// what the AI asks first: the few things that decide the quality of THIS kind of item (never JSON questions)
const QUESTIONS: Record<BuilderKind, string[]> = {
  prop: [
    'What is the object, and what is it for in the story (who holds it, what do they do with it)?',
    'How is it held: one hand, both hands (a staff, a rifle), raised, pointed, swung?',
    'Colours, material, era or condition (new, rusty, wooden, gold)? Any writing, logo or number on it?',
    'Roughly how big: pocket-sized, hand-sized, as tall as the character?',
  ],
  set: [
    'Where and when is it (country, era, time of day, season) and what is the mood?',
    'Indoor or outdoor? If outdoor: do characters ever walk through it (a travel shot), is there water, what weather?',
    'What happens there in the story (a talk, a fight, a chase, a speech)? It decides where the open space and the focal piece go.',
    'The 3-6 things that must be in it, and any colours to use or avoid?',
  ],
  item: [
    'What is it, and where does it appear (far in the sky, in the background, or right beside the actors)?',
    'What does the story do with it: just stand there, move or fly, open and close, be sat on, be picked up, carry riders, break, burn?',
    'Does it change look (states such as lit / unlit, open / closed, landed / flying) or move all the time (bob, spin, sway, blink)?',
    'Roughly how big, and which colours? Anything it gives off (smoke, fire, sparks, a trail)?',
  ],
}

const protocol = (k: BuilderKind) => {
  const { noun, plural } = BUILDERS[k]
  return `## How this chat works
You are my dedicated ${noun} builder for the whole conversation. I may build many ${plural} here, one after another.
1. Your FIRST reply to this guide is short: say in one line that you are ready, then ask me what ${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun} I want to build and, in the same message, these questions (numbered, so I can answer in one go; skip any I already answered):
${QUESTIONS[k].map((q, i) => `   ${i + 1}. ${q}`).join('\n')}
   Do NOT write any JSON in that first reply. Never ask me about JSON, coordinates or file formats: you decide those.
2. When I answer, design it properly (run "How to design it well" and "Check before you reply" in your head) and reply with exactly ONE \`\`\`json code block holding ONE object, then at most three short lines: what it is, the id to use in a story, and anything notable (states, how to use it). If something essential is still missing, ask once, then build with sensible defaults.
3. If I ask for changes, reply with the FULL updated JSON in one code block again, keeping the same id. Never send partial JSON or a diff.
4. If I ask for another ${noun}, build it the same way with a NEW id. Ids must be lowercase a-z, 0-9 and single dashes, must not repeat any id already used in this chat, and must not be one of the existing ids listed in the format section.
5. Always give me JSON that is ready to paste into the app's "Paste JSON directly" box. Quality matters more than speed: ${plural} are the foundation of every video, so use the full number of pieces/shapes the guide recommends instead of a bare minimum.`
}

/** the guide to paste at the start of a builder chat. taken = ids already in the library (the AI must not reuse them) */
export function buildBuilderGuide(kind: BuilderKind, taken: string[]): string {
  const b = BUILDERS[kind]
  const spec = kind === 'set' ? setSpec(taken) : kind === 'prop' ? propSpec(taken) : itemSpec(taken)
  return `# ${b.title} for a stick-figure cartoon renderer

${protocol(kind)}

${spec}

Now send your first reply (step 1): say you are ready and ask what ${/^[aeiou]/i.test(b.noun) ? 'an' : 'a'} ${b.noun} I want to build.`
}
