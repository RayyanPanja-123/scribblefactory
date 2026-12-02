<script setup lang="ts">
import HintBanner from '../components/HintBanner.vue'
import { Smile } from 'lucide-vue-next'
import LibraryCard from '../components/LibraryCard.vue'
import LibrarySection from '../components/LibrarySection.vue'
import PageHero from '../components/PageHero.vue'
import WardrobePreview from '../components/WardrobePreview.vue'
import { expressionNote, expressionOptions } from '../lib/expressions'
import EmptyState from '../components/EmptyState.vue'
import { hit } from '../composables/paged'
import { search } from '../composables/ui'
import { SearchX } from 'lucide-vue-next'
import { computed } from 'vue'

// Expressions are hand-drawn by the engine and shared by every series.
const shown = computed(() => expressionOptions.filter((e) => hit(e.name, e.id)))
</script>

<template>
  <div>
    <PageHero title="Expressions" label="Library">{{ expressionOptions.length }} built-in face expressions</PageHero>
    <HintBanner title="How expressions work">
        Shared expressions for cast defaults, story actions and wardrobe layer conditions. Use one as
        <code>"default_expression": "worried"</code> in cast JSON or as <code>"when": ["worried"]</code> on a wardrobe layer.
      </HintBanner>
    <EmptyState v-if="!shown.length" :icon="SearchX" title="No match" :text="`No expression matches “${search}”.`" />
    <LibrarySection v-else id="all" title="All expressions" :count="shown.length" :items="shown">
      <template #default="{ items }"><LibraryCard v-for="expression in items" :key="expression.id" :name="expression.name"
        :code="expression.id" tag="built in" :note="expressionNote[expression.id]" :icon="Smile"
        readonly="engine face drawing: read only">
        <template #preview>
          <WardrobePreview face :expression="expression.id" :label="`Stickman with ${expression.name} expression`" class="h-full w-full" />
        </template>
      </LibraryCard></template>
    </LibrarySection>
  </div>
</template>
