<script setup>
import { ref } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import UiIcon from './components/UiIcon.vue'
import { getTheme, setTheme } from './theme'

const route = useRoute()
const preference = ref(getTheme())
const themes = [
  { value: 'system', icon: 'display', label: 'System theme' },
  { value: 'light', icon: 'sun', label: 'Light theme' },
  { value: 'dark', icon: 'moon', label: 'Dark theme' },
]
const pages = [
  { to: '/', label: 'Animations', icon: 'waves' },
  { to: '/scenes', label: 'Scenes', icon: 'scenes' },
  { to: '/led-layout', label: 'LED Layout', icon: 'layout' },
]

function chooseTheme(value) {
  preference.value = value
  setTheme(value)
}
</script>

<template>
  <a class="skip-link" href="#workspace">Skip to content</a>
  <header class="app-header">
    <div class="topbar">
      <RouterLink class="brand" to="/" aria-label="JW Stairs home">
        <span class="brand-mark"><UiIcon name="stairs" :size="26" /></span>
        JW Stairs
      </RouterLink>
      <nav class="main-nav" aria-label="Main navigation">
        <RouterLink v-for="page in pages" :key="page.to" :to="page.to"
          :class="{ 'router-link-active': page.to === '/scenes' && route.name === 'scene-detail' }">
          <UiIcon :name="page.icon" :size="18" />{{ page.label }}
        </RouterLink>
      </nav>
      <div class="theme-switch" role="group" aria-label="Appearance">
        <button v-for="theme in themes" :key="theme.value" :aria-label="theme.label" :title="theme.label"
          :aria-pressed="preference === theme.value" @click="chooseTheme(theme.value)">
          <UiIcon :name="theme.icon" :size="17" />
        </button>
      </div>
    </div>
  </header>
  <main id="workspace" class="main-content" tabindex="-1">
    <RouterView />
  </main>
</template>
