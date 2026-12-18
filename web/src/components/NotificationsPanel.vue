<script setup lang="ts">
// The bell's 380px right drawer: the latest notices, "See all" goes to System > Notifications. Opening it marks them read.
import { ArrowUpRight, X } from 'lucide-vue-next'
import { nextTick, ref, watch } from 'vue'
import { markNotificationsRead, notifications } from '../composables/notifications'
import { bellOpen } from '../composables/ui'

const close = ref<HTMLButtonElement>()
let opener: HTMLElement | null = null
watch(bellOpen, async (o) => {
  if (o) { opener = document.activeElement as HTMLElement | null; await nextTick(); close.value?.focus() }
  else { markNotificationsRead(); opener?.focus() }
})
</script>

<template>
  <Teleport to="body">
    <div v-if="bellOpen" class="fixed inset-0 z-50" @keydown.esc="bellOpen = false">
      <div class="absolute inset-0 bg-[var(--scrim)]" aria-hidden="true" @click="bellOpen = false" />
      <aside class="raised absolute inset-y-0 right-0 flex w-[min(380px,100vw)] flex-col !rounded-r-none p-5" role="dialog" aria-modal="true" aria-label="Notifications">
        <div class="flex items-center gap-2 pb-3">
          <h2 class="flex-1 text-lg font-bold">Notifications</h2>
          <button ref="close" type="button" class="round-btn" aria-label="Close" @click="bellOpen = false"><X :size="18" aria-hidden="true" /></button>
        </div>
        <ul class="m-0 min-h-0 flex-1 list-none space-y-3 overflow-y-auto p-0">
          <li v-if="!notifications.length" class="text-sm text-muted">You're all caught up.</li>
          <li v-for="n in notifications.slice(0, 8)" :key="n.id" class="rounded-[10px] border border-rule bg-[var(--raised)] p-3">
            <p class="text-sm font-semibold">{{ n.title }}</p>
            <p class="mt-1 text-[13px] leading-relaxed text-muted">{{ n.message }}</p>
            <RouterLink :to="n.href" class="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--bl-t)]" @click="bellOpen = false">Open <code class="font-mono text-xs">{{ n.slug }}</code> <ArrowUpRight :size="14" aria-hidden="true" /></RouterLink>
          </li>
        </ul>
        <RouterLink to="/notifications" class="btn btn-secondary mt-3 justify-center" @click="bellOpen = false">See all</RouterLink>
      </aside>
    </div>
  </Teleport>
</template>
