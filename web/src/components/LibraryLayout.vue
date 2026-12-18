<script setup lang="ts" generic="T extends { id: string; name: string }">
// Handoff pattern A+B: a list rail (thumbnail, name, mono tag, usage) beside the editor pane. The selection lives in the
// URL (/<base>/:id, a child route shown by the RouterView below). Items with `to: null` are read-only (built in): they
// open the `readonly` slot instead. Pages `provide('libraryRefresh', refresh)` so the editor can reload the rail.
import { computed, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { search } from '../composables/ui'

const props = defineProps<{
  items: (T & { sub?: string; meta?: string; to?: string | null })[]
  base: string; label: string; newTo?: string; empty?: string
}>()
provide('inPane', true) // an editor's PageHero then shrinks to a section heading
const route = useRoute()
const router = useRouter()
const peek = ref('') // a read-only item chosen in the rail
const selected = computed(() => String(route.params.id ?? '') || peek.value)
watch(() => route.params.id, (id) => { if (id) peek.value = '' })
const peeked = computed(() => (peek.value && !route.params.id ? props.items.find((i) => i.id === peek.value) : undefined))
const pick = (i: { id: string }) => { peek.value = i.id; if (route.params.id) router.push(props.base) }
const linkOf = (i: { id: string; to?: string | null }) => (i.to === undefined ? `${props.base}/${i.id}` : i.to)
</script>

<template>
  <div class="card flex flex-wrap overflow-hidden">
    <ul :aria-label="label" class="m-0 flex max-h-[calc(100dvh-14rem)] min-w-60 flex-[0_1_300px] list-none flex-col gap-0.5 overflow-y-auto border-r border-rule bg-well p-1.5">
      <li v-if="!items.length" class="p-3 text-sm text-muted">{{ search ? `Nothing matches “${search}”.` : empty ?? 'Nothing here yet.' }}</li>
      <li v-for="o in items" :key="o.id">
        <component :is="linkOf(o) ? 'RouterLink' : 'button'" v-bind="linkOf(o) ? { to: linkOf(o) } : { type: 'button' }"
          class="flex w-full items-center gap-2.5 rounded-lg p-2 text-left text-ink no-underline hover:bg-[var(--raised)]"
          :class="{ 'bg-[var(--raised)] shadow-[var(--shadow)]': selected === o.id }" :aria-current="selected === o.id ? 'page' : undefined"
          @click="!linkOf(o) && pick(o)">
          <span class="drawing grid size-9 shrink-0 place-items-center overflow-hidden rounded-[7px]" aria-hidden="true"><slot name="thumb" :item="o" /></span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-sm" :class="selected === o.id ? 'font-semibold' : 'font-medium'">{{ o.name }}</span>
            <code class="truncate font-mono text-[11px] text-muted">{{ o.sub ?? o.id }}</code>
          </span>
          <span v-if="o.meta" class="text-[11px] text-muted">{{ o.meta }}</span>
        </component>
      </li>
    </ul>
    <section class="min-w-0 flex-[1_1_420px] p-5" :aria-label="`Edit ${label.toLowerCase()}`">
      <slot name="before" :id="selected" />
      <slot v-if="peeked" name="readonly" :item="peeked" />
      <!-- keyed by id: the editors read their form once, so another item must be a fresh editor -->
      <RouterView v-else v-slot="{ Component, route: r }"><component :is="Component" :key="String(r.params.id)" /></RouterView>
      <p v-if="!selected" class="py-16 text-center text-sm text-muted">Pick one on the left to edit it<template v-if="newTo">, or <RouterLink :to="newTo" class="underline">make a new one</RouterLink></template>.</p>
    </section>
  </div>
</template>
