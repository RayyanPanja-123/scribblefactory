// The expression vocabulary shared by cast editing, wardrobe conditions and previews.
// Expressions are engine-drawn, so this is a read-only library of built-ins rather than
// user-authored JSON assets.
export const EXPRESSIONS = ['neutral', 'happy', 'grin', 'cheer', 'laughing', 'giggle', 'excited', 'proud', 'smug', 'smirk', 'cool', 'cheeky', 'cheeky_grin', 'wink', 'love', 'smitten', 'starstruck', 'content', 'relieved', 'sad', 'crying', 'sobbing', 'heartbroken', 'pleading', 'pout', 'worried', 'nervous', 'scared', 'terrified', 'guilty', 'embarrassed', 'shy', 'surprised', 'startled', 'shocked', 'angry', 'furious', 'gritted', 'grumpy', 'annoyed', 'unimpressed', 'jealous', 'disgusted', 'sick', 'evil', 'sly', 'crazy', 'suspicious', 'confused', 'thinking', 'determined', 'deadpan', 'bored', 'sleepy', 'exhausted', 'defeated', 'facepalm_ready', 'dizzy', 'drunk', 'knocked_out', 'dead', 'blank'] as const
export type Expression = typeof EXPRESSIONS[number]

export const expressionOptions = EXPRESSIONS.map((id) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
}))

export const expressionNote: Record<Expression, string> = {
  neutral: 'calm baseline', happy: 'smile', cheer: 'big smile', sad: 'downturned mouth', angry: 'furrowed brows',
  surprised: 'wide eyes and open mouth', sleepy: 'half-closed eyes', cheeky: 'lopsided grin',
  exhausted: 'drooping lids', worried: 'raised inner brows', dead: 'X eyes',
  smug: 'one brow up, smirk', proud: 'half-closed eyes, soft smile', love: 'heart eyes', excited: 'huge eyes, open grin',
  relieved: 'closed eyes, small exhale', laughing: 'squeezed eyes, open mouth', wink: 'one eye closed',
  furious: 'heavy brows, gritted teeth', annoyed: 'half lids, one brow low', disgusted: 'squint, wavy mouth',
  crying: 'tear drops', scared: 'tiny pupils, jagged mouth', embarrassed: 'blush, looking away', jealous: 'side-eye, tight frown',
  guilty: 'eyes down', confused: 'uneven brows, squiggle mouth', thinking: 'eyes up, mouth to one side',
  suspicious: 'narrow eyes', shocked: 'tiny pupils, huge open mouth', deadpan: 'dot eyes, straight mouth',
  bored: 'half lids, flat mouth', facepalm_ready: 'eyes closed, tired frown', dizzy: 'spiral eyes',
  drunk: 'wobbly eyes, goofy grin', knocked_out: '> < eyes, tongue out', evil: 'angled brows, wide grin',
  grin: 'toothy smile',
  giggle: 'squeezed eyes, small open laugh',
  smirk: 'one brow up, lopsided smirk',
  cool: 'sunglasses and a grin',
  cheeky_grin: 'closed happy eyes, wide grin',
  smitten: 'shiny eyes, blush, soft smile',
  starstruck: 'gold sparkle eyes, open grin',
  content: 'closed happy eyes, soft smile',
  sobbing: 'squeezed eyes, tear streams, open mouth',
  heartbroken: 'shiny eyes, one tear, wobbly mouth',
  pleading: 'big shiny eyes, wobbly mouth',
  pout: 'looking away, tiny pout',
  nervous: 'sweat drop, wavy mouth, looking away',
  terrified: 'tiny pupils, sweat drops, wide mouth',
  shy: 'blush, eyes down, tiny smile',
  startled: 'wide eyes, small round mouth',
  gritted: 'small eyes, gritted teeth, sweat drop',
  grumpy: 'half lids, big frown, anger vein',
  unimpressed: 'half lids, one brow up, slanted mouth',
  sly: 'narrow eyes, sideways smirk',
  defeated: 'closed eyes, drooping brows, small frown',
  crazy: 'mismatched pupils, big teeth', blank: 'empty eyes, no mouth', sick: 'green tint, droopy eyes', determined: 'brows low and set, firm straight mouth'
}
