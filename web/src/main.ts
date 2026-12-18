import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/kalam/400.css'
import App from './App.vue'
import './style.css'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: () => import('./pages/Overview.vue'), meta: { full: true } },
    // Retain old bookmarks while the Story Writer UI is retired.
    { path: '/story-writer', redirect: '/new-series' },
    { path: '/story-writer/review', redirect: '/new-series' },
    { path: '/series', name: 'series', component: () => import('./pages/SeriesList.vue') },
    { path: '/new-series', name: 'new-series', component: () => import('./pages/NewSeries.vue') },
    { path: '/series/:slug/new-part', name: 'new-part', component: () => import('./pages/NewPart.vue'), props: true },
    { path: '/series/:slug', name: 'series-detail', component: () => import('./pages/SeriesDetail.vue'), props: true },
    { path: '/series/:slug/cast/:id', name: 'cast-edit', component: () => import('./pages/CastEditor.vue'), props: true },
    { path: '/series/:slug/:part', name: 'part', component: () => import('./pages/PartDetail.vue'), props: true, meta: { full: true } },
    { path: '/review', name: 'review', component: () => import('./pages/Review.vue') },
    { path: '/gallery', name: 'gallery', component: () => import('./pages/Gallery.vue') },
    { path: '/notifications', name: 'notifications', component: () => import('./pages/Notifications.vue') },
    { path: '/characters', component: () => import('./pages/Characters.vue'), children: [
      { path: '', name: 'characters', component: { render: () => null } },
      { path: ':id', name: 'character-edit', component: () => import('./pages/CastEditor.vue'), props: true },
    ] },
    { path: '/creatures', component: () => import('./pages/Creatures.vue'), children: [
      { path: '', name: 'creatures', component: { render: () => null } },
      { path: ':id', name: 'creature-edit', component: () => import('./pages/CreatureEditor.vue'), props: true },
    ] },
    // list rail + editor pane (handoff pattern B): the editor is a child route shown in the list page's right pane
    { path: '/props', component: () => import('./pages/Props.vue'), children: [
      { path: '', name: 'props', component: { render: () => null } },
      { path: ':id', name: 'prop-edit', component: () => import('./pages/PropEditor.vue'), props: true },
    ] },
    { path: '/expressions', name: 'expressions', component: () => import('./pages/Expressions.vue') },
    { path: '/wardrobe', component: () => import('./pages/Wardrobe.vue'), children: [
      { path: '', name: 'wardrobe', component: { render: () => null } },
      { path: 'type/:slot', name: 'wardrobe-type', component: { render: () => null } },
      { path: ':id', name: 'wardrobe-edit', component: () => import('./pages/WardrobeEditor.vue'), props: true },
    ] },
    { path: '/sets', component: () => import('./pages/Sets.vue'), children: [
      { path: '', name: 'sets', component: { render: () => null } },
      { path: 'type/:kind', name: 'sets-type', component: { render: () => null } },
      { path: ':id', name: 'set-edit', component: () => import('./pages/SetEditor.vue'), props: true },
    ] },
    { path: '/worlds', component: () => import('./pages/Worlds.vue'), children: [
      { path: '', name: 'worlds', component: { render: () => null } },
      { path: ':id', name: 'world-edit', component: () => import('./pages/WorldEditor.vue'), props: true },
    ] },
    { path: '/objects', component: () => import('./pages/Objects.vue'), children: [
      { path: '', name: 'objects', component: { render: () => null } },
      { path: ':id', name: 'object-edit', component: () => import('./pages/ObjectEditor.vue'), props: true },
    ] },
    { path: '/voices', component: () => import('./pages/VoicePresets.vue'), children: [
      { path: '', name: 'voices', component: { render: () => null } },
      { path: ':id', name: 'voice-edit', component: () => import('./pages/VoicePresetEditor.vue'), props: true },
    ] },
    { path: '/sounds', name: 'sounds', component: () => import('./pages/Sounds.vue') },
    { path: '/actions', component: () => import('./pages/Actions.vue'), children: [
      { path: '', name: 'actions', component: { render: () => null } },
      { path: ':id', name: 'action-edit', component: () => import('./pages/ActionEditor.vue'), props: true },
    ] },
    { path: '/help', name: 'help', component: () => import('./pages/Help.vue') },
    { path: '/posted', name: 'posted', component: () => import('./pages/Posted.vue') },
    { path: '/storage', name: 'storage', component: () => import('./pages/Storage.vue') },
    { path: '/history', name: 'history', component: () => import('./pages/History.vue') },
    { path: '/settings', name: 'settings', component: () => import('./pages/Settings.vue') },
  ],
})

createApp(App).use(router).mount('#app')
