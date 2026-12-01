import { reactive } from 'vue'

/** The page's "how this works" note: HintBanner registers itself here, PageHero shows the info button, the click opens it. */
export const hint = reactive({ count: 0, open: false })
