<script setup lang="ts">
import { BookOpenText } from 'lucide-vue-next'
import { toast } from '../composables/feedback'
import { BUILDERS, buildBuilderGuide, type BuilderKind } from '../lib/builderGuide'

// Copies the dedicated builder guide: paste it once at the start of a chat with any AI, and that chat becomes a
// builder that asks what you want and keeps building (and revising) items in the same conversation.
const props = defineProps<{ kind: BuilderKind; taken: string[]; sets?: string[] }>()
async function copy() {
  try {
    await navigator.clipboard.writeText(buildBuilderGuide(props.kind, props.taken, props.sets))
    toast(`${BUILDERS[props.kind].title} guide copied: paste it at the start of a new AI chat`, 'ok')
  } catch { toast('Could not copy the guide. Allow clipboard access and try again.', 'error') }
}
</script>

<template>
  <button type="button" class="btn btn-secondary" :title="`Paste this at the start of a new AI chat: that chat becomes a ${BUILDERS[kind].title} that asks what you want to build`" @click="copy">
    <BookOpenText :size="16" aria-hidden="true" /> Copy {{ BUILDERS[kind].title }} guide
  </button>
</template>
