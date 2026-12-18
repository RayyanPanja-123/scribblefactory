import { ref } from 'vue'
import { api } from '../api/client'

/** How many things wait on the creator (the sidebar's Review badge); refreshed with the notifications. */
export const waitingCount = ref(0)
export async function refreshWaiting() {
  try { waitingCount.value = (await api.overview()).waiting.length } catch { /* keep the last count */ }
}
