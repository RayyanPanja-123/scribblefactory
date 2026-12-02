<script setup lang="ts">
// One library item as every library page lists it (six to a row): the engine's own drawing fills the card, a ⋮ button
// in its top-right corner opens the actions (Edit / Copy id / JSON / Delete), and name, id and users sit underneath.
import { Braces, Copy, Ellipsis, Pencil, Trash2 } from 'lucide-vue-next'
import { ref, type Component } from 'vue'
import { copyJson, toast } from '../composables/feedback'

const props = defineProps<{
  name: string; code: string; tag: string; note?: string
  users?: { slug: string; name: string; detail?: string }[]; usedBy?: string; unused?: string; icon?: Component
  editTo?: string; editLabel?: string; deletable?: boolean; readonly?: string
  json?: unknown // the item as stored: shows Copy JSON
}>()
const menu = ref<HTMLDetailsElement>()
const close = () => { if (menu.value) menu.value.open = false }
async function copyId() {
  close()
  try { await navigator.clipboard.writeText(props.code); toast(`Copied ${props.code}`, 'ok') } catch { toast('Could not copy to the clipboard', 'error') }
}
defineEmits<{ delete: [] }>()
</script>

<template>
  <li class="inset group flex min-w-0 flex-col gap-2 rounded-md p-2">
    <div class="relative aspect-[3/4] w-full">
      <div class="h-full w-full"><slot name="preview" /></div>
      <details ref="menu" class="absolute right-1 top-1 z-10" @focusout="(e) => { if (!menu?.contains(e.relatedTarget as Node)) close() }">
        <summary class="round-btn cursor-pointer list-none" :aria-label="`Actions for ${name}`"><Ellipsis :size="18" aria-hidden="true" /></summary>
        <div class="raised absolute right-0 z-20 mt-1 flex w-40 flex-col p-1 text-sm">
          <RouterLink v-if="editTo" :to="editTo" class="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-well"><Pencil :size="16" aria-hidden="true" /> {{ editLabel ?? 'Edit' }}</RouterLink>
          <button type="button" class="flex items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-well" :title="`Copy the id ${code} to use in a story`" @click="copyId"><Copy :size="16" aria-hidden="true" /> Copy id</button>
          <button v-if="json" type="button" class="flex items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-well" @click="close(); copyJson(json, name)"><Braces :size="16" aria-hidden="true" /> Copy JSON</button>
          <button v-if="deletable" type="button" class="flex items-center gap-2 rounded-md px-3 py-2 text-left text-red-ink hover:bg-well" @click="close(); $emit('delete')"><Trash2 :size="16" aria-hidden="true" /> Delete</button>
        </div>
      </details>
    </div>
    <div class="flex min-w-0 flex-col gap-0.5 px-1 pb-1">
      <p class="truncate font-semibold" :title="name">{{ name }}</p>
      <p class="truncate text-xs text-muted" :title="code"><code>{{ code }}</code> · {{ tag }}</p>
      <p v-if="note" class="text-xs text-muted">{{ note }}</p>
      <template v-if="users">
        <p v-if="users.length" class="text-xs">
          {{ usedBy ?? 'used by' }} <template v-for="(u, i) in users.slice(0, 2)" :key="`${u.slug}/${u.name}/${u.detail}/${i}`"><template v-if="i">, </template>
            <RouterLink :to="`/series/${u.slug}`" class="font-semibold hover:underline">{{ u.name }}</RouterLink><span v-if="u.detail" class="text-muted"> ({{ u.detail }})</span></template>
          <span v-if="users.length > 2" class="text-muted"> +{{ users.length - 2 }} more</span>
        </p>
        <p v-else class="flex items-center gap-1 text-xs text-muted"><component :is="icon" v-if="icon" :size="12" aria-hidden="true" /> {{ unused ?? 'nobody uses it' }}</p>
      </template>
      <p v-if="!editTo && !deletable && readonly" class="text-xs text-muted">{{ readonly }}</p>
    </div>
  </li>
</template>
