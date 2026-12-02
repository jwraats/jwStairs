<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import UiIcon from '@/components/UiIcon.vue'
import { getFrames, getScenes } from '@/services/api'
import { builtInPlayback, builtInShows, readShowFrames, scenePlayback } from '@/services/virtualShows'

const route = useRoute()
const heading = ref(null)
const props = defineProps(['ledCount', 'steps', 'initialShow', 'fullscreen'])
const emit = defineEmits(['frame', 'toggle-fullscreen'])
const savedScenes = shallowRef([])
const imported = shallowRef(null)
const selection = ref(builtInShows.some(show => show.id === props.initialShow) ? props.initialShow : 'rainbow')
const firstColor = ref('#66d7df')
const secondColor = ref('#000000')
const speed = ref(1)
const repeat = ref(false)
const state = ref('idle')
const error = ref('')
const savedUnavailable = ref(false)
const builtIn = computed(() => builtInShows.find(show => show.id === selection.value))
const settingsInUse = computed(() => ['loading', 'playing', 'paused'].includes(state.value))
const sceneListRequest = new AbortController()
let loadRequest
let animateId
let renderer
let frame
let elapsed = 0
let previousTime = 0
let importNumber = 0

onMounted(async () => {
  if (route.hash === '#simulation-title') heading.value?.focus()
  try {
    savedScenes.value = await getScenes(AbortSignal.any([sceneListRequest.signal, AbortSignal.timeout(7000)]))
  } catch {
    if (!sceneListRequest.signal.aborted) savedUnavailable.value = true
  }
})

onUnmounted(() => {
  sceneListRequest.abort()
  importNumber++
  stop()
})

function stop() {
  loadRequest?.abort()
  cancelAnimationFrame(animateId)
  state.value = 'idle'
  error.value = ''
  renderer = null
  frame = null
  elapsed = 0
  emit('frame', null)
}

watch([selection, () => props.ledCount], stop)

function tick(time) {
  const now = Math.max(time, previousTime)
  elapsed += (now - previousTime) * speed.value
  previousTime = now
  const next = renderer(elapsed)
  if (next === null) {
    state.value = 'finished'
    frame = null
    emit('frame', null)
    return
  }
  if (next !== frame) {
    frame = next
    emit('frame', next)
  }
  animateId = requestAnimationFrame(tick)
}

function resume() {
  state.value = 'playing'
  previousTime = performance.now()
  tick(previousTime)
}

function pause() {
  cancelAnimationFrame(animateId)
  state.value = 'paused'
}

async function play() {
  if (state.value === 'paused') return resume()
  stop()
  if (builtIn.value) {
    renderer = builtInPlayback(builtIn.value.id, props.ledCount, firstColor.value, secondColor.value, props.steps)
    return resume()
  }

  const request = new AbortController()
  loadRequest = request
  state.value = 'loading'
  try {
    const frames = selection.value === 'import'
      ? imported.value.frames
      : await getFrames(selection.value.slice(6), AbortSignal.any([request.signal, AbortSignal.timeout(12000)]))
    if (request.signal.aborted) return
    renderer = scenePlayback(frames, props.ledCount, repeat.value)
    resume()
  } catch (reason) {
    if (request.signal.aborted) return
    state.value = 'idle'
    error.value = reason.message
  } finally {
    if (loadRequest === request) loadRequest = undefined
  }
}

async function importShow(event) {
  const [file] = event.target.files
  event.target.value = ''
  if (!file) return

  const currentImport = ++importNumber
  try {
    const frames = readShowFrames(JSON.parse(await file.text()))
    if (currentImport !== importNumber) return
    stop()
    imported.value = { name: file.name, frames }
    selection.value = 'import'
  } catch (reason) {
    if (currentImport === importNumber) error.value = reason instanceof SyntaxError ? 'The file does not contain valid JSON.' : reason.message
  }
}
</script>

<template>
  <section class="simulation" aria-labelledby="simulation-title">
    <h3 id="simulation-title" ref="heading" tabindex="-1">Show simulator</h3>
    <div class="controls">
      <label class="show-picker">Show
        <select v-model="selection">
          <optgroup label="Built-in shows">
            <option v-for="show in builtInShows" :key="show.id" :value="show.id">{{ show.name }}</option>
          </optgroup>
          <optgroup v-if="savedScenes.length" label="Saved scenes">
            <option v-for="scene in savedScenes" :key="scene.id" :value="`scene:${scene.id}`">{{ scene.name }}</option>
          </optgroup>
          <option v-if="imported" value="import">{{ imported.name }}</option>
        </select>
      </label>
      <label v-if="builtIn?.primary">Primary color <input v-model="firstColor" type="color" :disabled="settingsInUse" /></label>
      <label v-if="builtIn?.secondary">Secondary color <input v-model="secondColor" type="color" :disabled="settingsInUse" /></label>
      <label>Speed
        <select v-model.number="speed">
          <option :value="0.25">0.25×</option>
          <option :value="0.5">0.5×</option>
          <option :value="1">1×</option>
          <option :value="1.5">1.5×</option>
          <option :value="2">2×</option>
        </select>
      </label>
      <label v-if="!builtIn" class="loop"><input v-model="repeat" type="checkbox" :disabled="settingsInUse" /> Loop</label>
      <div class="actions">
        <button v-if="state === 'playing'" type="button" class="primary" @click="pause">Pause</button>
        <button v-else type="button" class="primary" :disabled="state === 'loading'" @click="play">
          {{ state === 'paused' ? 'Resume' : state === 'loading' ? 'Loading frames…' : 'Play preview' }}
        </button>
        <button type="button" :disabled="!settingsInUse" @click="stop">Stop preview</button>
        <label class="file-button"><input type="file" accept="application/json,.json" @change="importShow" />Import show JSON</label>
        <button type="button" :aria-pressed="!!fullscreen" @click="emit('toggle-fullscreen')">
          <UiIcon :name="fullscreen ? 'collapse' : 'expand'" :size="17" />{{ fullscreen ? 'Exit full screen' : 'Full screen' }}
        </button>
      </div>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-else class="hint" aria-live="polite">
      {{ state === 'playing' ? 'Playing in this browser.' : state === 'paused' ? 'Preview paused.' :
        state === 'finished' ? 'Preview finished.' : savedUnavailable ? 'Offline preview available for built-in shows and imported frames.' :
        'Preview a show in this browser.' }}
    </p>
  </section>
</template>

<style scoped>
.simulation { padding: 0.8rem 0 1rem; }
h3 { font-size: 1.05rem; margin-bottom: 0.55rem; }
.controls, .actions { display: flex; flex-wrap: wrap; align-items: end; gap: 0.6rem; }
.controls > label { display: grid; gap: 0.2rem; color: var(--muted); font-size: 0.875rem; }
.controls > .loop { display: flex; align-items: center; gap: 0.4rem; min-height: 2.2rem; }
.show-picker { flex: 1 1 12rem; max-width: 22rem; min-width: 0; }
input[type='color'] { min-height: 44px; padding: 3px; border: 1px solid var(--field-line); border-radius: 6px; background: var(--surface); }
input:disabled { opacity: 0.55; cursor: default; }
.hint, .error { margin-top: 0.35rem; font-size: 0.875rem; }
.hint { color: var(--muted); }
</style>
