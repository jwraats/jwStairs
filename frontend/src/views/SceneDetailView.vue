<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import UiIcon from '@/components/UiIcon.vue'
import { scenePreviewUrl } from '@/services/api'
import { useScenesStore } from '@/stores/scenes'
import { useShowsStore } from '@/stores/shows'

const route = useRoute()
const router = useRouter()
const scenesStore = useScenesStore()
const showsStore = useShowsStore()

const sceneId = computed(() => parseInt(route.params.id))
const previewVisible = ref(false)
const previewState = ref('loading')

function togglePreview() {
  previewVisible.value = !previewVisible.value || previewState.value === 'error'
  previewState.value = 'loading'
}

async function playScene() {
  if (scenesStore.currentScene) {
    await showsStore.playAnimation(scenesStore.currentScene.name, { 
      repeat: false, 
      percentage: 100 
    })
  }
}

function goBack() {
  router.push('/scenes')
}

watch(sceneId, (id, _, onCleanup) => {
  previewVisible.value = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  previewState.value = 'loading'
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  scenesStore.fetchScene(id, controller.signal)
}, { immediate: true })
</script>

<template>
  <div class="scene-detail-view">
    <header class="page-header">
      <button class="btn-back" @click="goBack">← Back</button>
      <div v-if="scenesStore.currentScene" class="header-content">
        <h1>{{ scenesStore.currentScene.name }}</h1>
        <button class="btn btn-primary" @click="playScene">
          <UiIcon name="play" :size="16" /> Play scene
        </button>
      </div>
    </header>

    <p v-if="showsStore.error" class="error" role="alert">Couldn’t play the scene. {{ showsStore.error }}</p>
    <div v-if="scenesStore.loading" class="loading">
      Loading scene...
    </div>
    
    <div v-else-if="scenesStore.error" class="error">
      Error: {{ scenesStore.error }}
    </div>
    
    <div v-else-if="scenesStore.currentScene" class="scene-content">
      <section v-if="scenesStore.currentFrames.length" class="surface" aria-labelledby="scene-preview-title">
        <div class="preview-header">
          <h2 id="scene-preview-title">Show preview</h2>
          <button class="btn" @click="togglePreview">
            {{ previewState === 'error' ? 'Retry GIF preview' : previewVisible ? 'Hide GIF preview' : 'Show GIF preview' }}
          </button>
        </div>
        <p v-if="previewVisible && previewState === 'loading'" class="hint" role="status">Loading preview…</p>
        <p v-if="previewState === 'error'" class="hint" role="status">The GIF preview is unavailable.</p>
        <img
          v-if="previewVisible && previewState !== 'error'"
          v-show="previewState === 'ready'"
          class="scene-preview"
          :src="scenePreviewUrl(sceneId)"
          :alt="`Simulated staircase lighting for ${scenesStore.currentScene.name}`"
          width="416"
          height="300"
          @load="previewState = 'ready'"
          @error="previewState = 'error'"
        />
      </section>

      <section class="surface">
        <h2>Scene Information</h2>
        <div class="info-grid">
          <div class="info-item">
            <span class="info-label">ID</span>
            <span class="info-value">{{ scenesStore.currentScene.id }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">Name</span>
            <span class="info-value">{{ scenesStore.currentScene.name }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">Frames</span>
            <span class="info-value">{{ scenesStore.currentFrames.length }}</span>
          </div>
        </div>
      </section>

      <section class="surface">
        <h2>Frames</h2>
        
        <div v-if="scenesStore.currentFrames.length === 0" class="empty-state">
          <p>No frames in this scene yet.</p>
          <p class="hint">Use the API to add frames to this scene.</p>
        </div>
        
        <div v-else class="frames-list">
          <div 
            v-for="frame in scenesStore.currentFrames" 
            :key="frame.orderNr" 
            class="frame-card"
          >
            <div class="frame-header">
              <span class="frame-order">Frame {{ frame.orderNr }}</span>
              <span class="frame-delay">{{ frame.waitTillNextFrame }}ms delay</span>
            </div>
            <div class="frame-leds">
              <span class="led-count">{{ frame.ledCount }} LEDs</span>
              <div class="led-preview">
                <div 
                  v-for="(led, idx) in frame.leds"
                  :key="idx"
                  class="led-dot"
                  :style="{
                    backgroundColor: `rgb(${led.colorRed}, ${led.colorGreen}, ${led.colorBlue})`
                  }"
                  :title="`LED ${led.ledNr}: RGB(${led.colorRed}, ${led.colorGreen}, ${led.colorBlue})`"
                ></div>
                <span v-if="frame.ledCount > frame.leds.length" class="more-leds">
                  +{{ frame.ledCount - frame.leds.length }} more
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.scene-detail-view { max-width: 1000px; margin: auto; }
.page-header { display: grid; justify-content: stretch; }
.btn-back { justify-self: start; }
.header-content, .frame-header, .frame-leds, .led-preview { display: flex; align-items: center; flex-wrap: wrap; gap: .65rem; }
.header-content, .frame-header { justify-content: space-between; }
.header-content h1, .info-value { overflow-wrap: anywhere; }
.scene-content, .frames-list { display: grid; gap: 1rem; }
h2 { margin-bottom: 1rem; }
.preview-header { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: .65rem; }
.preview-header h2 { margin-bottom: 0; }
.preview-header + .hint, .scene-preview { margin-top: .85rem; }
.scene-preview { display: block; width: min(100%, 416px); height: auto; margin-inline: auto; border-radius: 8px; }
.info-grid { display: grid; gap: .75rem; grid-template-columns: repeat(auto-fit,minmax(120px,1fr)); }
.info-item, .frame-card { background: var(--bg); padding: 1rem; border-radius: 8px; }
.info-label, .frame-delay, .led-count, .more-leds, .hint { color: var(--muted); font-size: .85rem; }
.info-label { display: block; margin-bottom: .35rem; }
.info-value, .frame-order { font-weight: 600; }
.frame-header { margin-bottom: .75rem; }
.led-preview { gap: 4px; }
.led-dot { width: 17px; height: 17px; border: 1px solid #80808070; border-radius: 50%; }
</style>
