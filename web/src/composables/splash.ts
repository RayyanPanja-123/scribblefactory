import { ref } from 'vue'

// The opening splash: shown once per session on load, and again whenever the brand mark is clicked.
export const splashOpen = ref(false)
export const playSplash = () => { splashOpen.value = true }
