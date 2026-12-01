<script setup lang="ts">
// One library item as every library page lists it: the engine's own drawing, name, id (as a story or cast writes
// it), who uses it. Edit / JSON / Delete for custom items appear on hover or focus (always on touch screens).
import { Braces, Copy, CopyPlus, Pencil, Trash2 } from 'lucide-vue-next'
import type { Component } from 'vue'
import { copyJson, toast } from '../composables/feedback'

// tall: the drawing sits on top, full width and large (galleries where the drawing is the point)
const props = defineProps<{
  name: string; code: string; tag: string; note?: string; tall?: boolean
  users?: { slug: string; name: string; detail?: string }[]; usedBy?: string; unused?: string; icon?: Component
  editTo?: string; editLabel?: string; deletable?: boolean; readonly?: string
  json?: unknown // the item as stored: shows Copy JSON
  cta?: boolean // actions always visible, with icons and labels, and a Copy id button for every card
  duplicateTo?: string // a Duplicate button to this route; such a card has no Copy id / JSON buttons, and clicking its drawing copies the id
}>()
async function copyId() {
  try { await navigator.clipboard.writeText(props.code); toast(`Copied ${props.code}`, 'ok') } catch { toast('Could not copy to the clipboard', 'error') }
}
defineEmits<{ delete: [] }>()
</script>

<template>
  <li class="inset group flex gap-4 rounded-md p-4" :class="{ 'flex-col': tall }">
    <div class="shrink-0" :class="[tall ? 'h-56 w-full' : 'h-32 w-20', duplicateTo && 'cursor-copy']" :title="duplicateTo ? `Click to copy the id ${code}` : undefined"
      @click="duplicateTo && copyId()"><slot name="preview" /></div>
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <p class="font-semibold">{{ name }}</p>
      <p class="text-xs text-muted"><code>{{ code }}</code> · {{ tag }}</p>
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
      <div v-if="cta" class="mt-auto flex flex-wrap gap-2 pt-3">
        <RouterLink v-if="editTo" :to="editTo" class="btn btn-primary"><Pencil :size="16" aria-hidden="true" /> {{ editLabel ?? 'Edit' }}</RouterLink>
        <RouterLink v-if="duplicateTo" :to="duplicateTo" class="btn btn-secondary"><CopyPlus :size="16" aria-hidden="true" /> Duplicate</RouterLink>
        <template v-else>
          <button type="button" class="btn btn-secondary" :title="`Copy the id ${code} to use in a story`" @click="copyId"><Copy :size="16" aria-hidden="true" /> Copy id</button>
          <button v-if="json" type="button" class="btn btn-secondary" :aria-label="`Copy ${name} JSON`" @click="copyJson(json, name)"><Braces :size="16" aria-hidden="true" /> JSON</button>
        </template>
        <button v-if="deletable" type="button" class="btn btn-secondary text-red-ink" :aria-label="`Delete ${name}`" @click="$emit('delete')"><Trash2 :size="16" aria-hidden="true" /> Delete</button>
      </div>
      <div v-else-if="editTo || deletable || json"
        class="mt-auto flex flex-wrap gap-2 pt-2 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100">
        <RouterLink v-if="editTo" :to="editTo" class="btn btn-secondary">{{ editLabel ?? 'Edit' }}</RouterLink>
        <button v-if="json" type="button" class="btn btn-secondary" :aria-label="`Copy ${name} JSON`" title="Copy JSON" @click="copyJson(json, name)"><Braces :size="16" aria-hidden="true" /> JSON</button>
        <button v-if="deletable" type="button" class="btn btn-secondary text-red-ink" :aria-label="`Delete ${name}`" @click="$emit('delete')"><Trash2 :size="16" aria-hidden="true" /></button>
      </div>
    </div>
  </li>
</template>
