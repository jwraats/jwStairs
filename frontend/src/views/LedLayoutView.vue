<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import LayoutPhoto from '@/components/LayoutPhoto.vue'
import LayoutPreview from '@/components/LayoutPreview.vue'
import ShowSimulation from '@/components/ShowSimulation.vue'
import { getControllerLayout, playAnimation, putControllerLayout } from '@/services/api'
import {
  axes, exampleStaircase, exportLayout, geometryLayout, hasLength, importLayout, positionForLed,
  RELATIVE_UNIT, scaleLayoutToCm, sides, supportsPositionMarkers,
} from '@/services/ledLayout'
import { openLayoutStorage, readLayout, writeLayout } from '@/services/ledLayoutStorage'
import { calibrationMinutes, getStepMarkers } from '@/services/ledPositionMarkers'
import { playPositionMarkers } from '@/services/playPositionMarkers'

const route = useRoute()
const example = importLayout(exampleStaircase)
const steps = ref(example.steps)
const unit = ref(example.unit)
const measuredSpan = ref('')
const photos = shallowRef([])
const stepNumber = ref(1)
const ledAddress = ref(steps.value[0].leftLed)
const photoId = ref(null)
const side = ref('left')
const photoCanvas = ref(null)
const loading = ref(true)
const busy = ref(false)
const error = ref('')
const status = ref('')
const storageError = ref('')
const controllerBusy = ref(false)
const controllerError = ref('')
const controllerNotice = ref('')
const virtualPixels = shallowRef(null)
const simulatorStage = ref(null)
const simulatorFullscreen = ref(false)
const revision = ref(0)
const dirty = ref(false)
const markersBusy = ref(false)
const markersMessage = ref('')
const markersError = ref('')
const photoLimit = 3
let db
let disposed = false
let editCount = 0

const step = computed(() => steps.value[stepNumber.value - 1])
const markersSupported = computed(() => supportsPositionMarkers(steps.value))
const stepMarkers = computed(() => markersSupported.value ? getStepMarkers(step.value) : [])
const ledCount = computed(() => steps.value.reduce((sum, item) => sum + Math.abs(item.rightLed - item.leftLed) + 1, 0))
const selectedLed = computed(() => positionForLed(step.value, ledAddress.value))
const unitLabel = computed(() => unit.value === RELATIVE_UNIT ? 'strip spans' : 'cm')
const photo = computed(() => photos.value.find(item => item.id === photoId.value))
const verified = computed(() => steps.value.filter(item => item.verified).length)
const invalidStep = computed(() => steps.value.find(item => !hasLength(item)))
const markCount = computed(() => Object.values(photo.value?.marks ?? {})
  .reduce((count, marks) => count + Number(!!marks.left) + Number(!!marks.right), 0))

onMounted(async () => {
  try {
    db = await openLayoutStorage()
    if (disposed) {
      db.close()
      return
    }
    const saved = await readLayout(db)
    if (saved && !disposed) {
      steps.value = saved.steps
      unit.value = saved.unit ?? 'cm'
      revision.value = saved.revision ?? 0
      dirty.value = saved.dirty ?? true
      photos.value = saved.photos
      photoId.value = photos.value[0]?.id ?? null
      selectStep(1)
    }
  } catch {
    storageError.value = 'The saved layout could not be opened in this browser.'
  } finally {
    loading.value = false
  }
  if (!disposed) await loadController(false)
})

onUnmounted(() => {
  disposed = true
  db?.close()
  document.removeEventListener('fullscreenchange', syncFullscreen)
  document.removeEventListener('keydown', closeOverlay)
  if (document.fullscreenElement === simulatorStage.value) document.exitFullscreen?.()
})

// Browsers without the Fullscreen API (such as iPhone Safari) get a fixed overlay instead.
function syncFullscreen() {
  simulatorFullscreen.value = !!simulatorStage.value && document.fullscreenElement === simulatorStage.value
}
function closeOverlay(event) {
  if (event.key === 'Escape') simulatorFullscreen.value = false
}
document.addEventListener('fullscreenchange', syncFullscreen)
document.addEventListener('keydown', closeOverlay)

async function toggleFullscreen() {
  if (document.fullscreenElement) return document.exitFullscreen()
  if (simulatorFullscreen.value) {
    simulatorFullscreen.value = false
    return
  }
  try {
    if (!document.fullscreenEnabled || !simulatorStage.value?.requestFullscreen) throw new Error('Unsupported')
    await simulatorStage.value.requestFullscreen({ navigationUI: 'hide' })
  } catch {
    simulatorFullscreen.value = true
  }
}

async function save() {
  try {
    if (!db) throw new Error('Browser storage is unavailable.')
    await writeLayout(db, {
      steps: steps.value, photos: photos.value, unit: unit.value, revision: revision.value, dirty: dirty.value,
    })
    storageError.value = ''
  } catch {
    storageError.value = 'Changes could not be saved in this browser. Download the layout to keep a copy.'
  }
}

function selectStep(number) {
  stepNumber.value = number
  ledAddress.value = step.value.leftLed
  const marks = photo.value?.marks[number]
  side.value = marks?.left && !marks.right ? 'right' : 'left'
}

function selectLed(event) {
  const address = event.target.valueAsNumber
  const owner = Number.isInteger(address) && steps.value.find(item =>
    address >= Math.min(item.leftLed, item.rightLed) && address <= Math.max(item.leftLed, item.rightLed))
  if (!owner) {
    event.target.value = ledAddress.value
    return
  }
  selectStep(owner.step)
  ledAddress.value = address
}

function applyGeometry(layout) {
  steps.value = layout.steps
  unit.value = layout.unit
  measuredSpan.value = ''
  selectStep(Math.min(stepNumber.value, steps.value.length))
}

async function loadController(manual) {
  const editsAtStart = editCount
  controllerBusy.value = true
  controllerError.value = ''
  controllerNotice.value = ''
  try {
    const saved = await getControllerLayout(AbortSignal.timeout(7000))
    if (disposed) return
    if (!saved) {
      if (revision.value) dirty.value = true
      revision.value = 0
      if (manual) controllerNotice.value = 'The controller has no saved layout yet.'
      return
    }
    if ((!manual && dirty.value) || editsAtStart !== editCount) {
      if (saved.revision !== revision.value) {
        controllerNotice.value = 'The controller has a different saved layout. Your browser draft is open.'
      }
      return
    }
    applyGeometry(importLayout(saved.layout))
    revision.value = saved.revision
    dirty.value = false
    if (manual) controllerNotice.value = 'Loaded saved positions from the controller.'
    await save()
  } catch (reason) {
    controllerError.value = manual ? reason.message : 'Controller positions are unavailable. You can keep editing this browser draft.'
  } finally {
    controllerBusy.value = false
  }
}

async function saveController() {
  const editsAtStart = editCount
  controllerBusy.value = true
  controllerError.value = ''
  controllerNotice.value = ''
  try {
    const layout = geometryLayout(steps.value, unit.value)
    const saved = await putControllerLayout(layout, revision.value)
    if (!saved) {
      controllerError.value = 'Saved positions changed on the controller. Export this draft if needed, then load the saved positions.'
      return
    }
    revision.value = saved.revision
    dirty.value = editsAtStart !== editCount
    controllerNotice.value = 'Positions saved on the controller.'
    await save()
  } catch (reason) {
    controllerError.value = reason.message
  } finally {
    controllerBusy.value = false
  }
}

function saveGeometryEdit() {
  editCount++
  dirty.value = true
  controllerNotice.value = ''
  return save()
}

function selectPhoto(id) {
  photoId.value = id
  selectStep(stepNumber.value)
}

// Store a resized, browser-oriented copy and keep the original file on the user's device.
async function readPhoto(file) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight))
    const surface = document.createElement('canvas')
    surface.width = Math.max(1, Math.round(image.naturalWidth * scale))
    surface.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const ctx = surface.getContext('2d')
    ctx.fillStyle = '#111424'
    ctx.fillRect(0, 0, surface.width, surface.height)
    ctx.drawImage(image, 0, 0, surface.width, surface.height)
    return await new Promise(resolve => surface.toBlob(resolve, 'image/jpeg', 0.9))
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function addPhoto(event) {
  const [file] = event.target.files
  event.target.value = ''
  if (!file || busy.value || photos.value.length >= photoLimit) return

  busy.value = true
  error.value = ''
  status.value = ''
  try {
    const blob = await readPhoto(file)
    if (!blob) throw new Error('Photo encoding failed.')
    if (disposed) return
    const id = Math.max(0, ...photos.value.map(item => item.id)) + 1
    photos.value = [...photos.value, { id, fileName: `stairs-reference-${id}.jpg`, blob, marks: {} }]
    selectPhoto(id)
    await save()
  } catch {
    error.value = 'This photo could not be opened. Try a JPEG, PNG, or WebP image.'
  } finally {
    busy.value = false
  }
}

function removePhoto() {
  photos.value = photos.value.filter(item => item.id !== photoId.value)
  selectPhoto(photos.value[0]?.id ?? null)
  save()
}

function updateMarks(marks) {
  photos.value = photos.value.map(item => item === photo.value ? { ...item, marks } : item)
  save()
}

function placeMark(point) {
  const number = stepNumber.value
  const marks = { ...photo.value.marks[number], [side.value]: point }
  updateMarks({ ...photo.value.marks, [number]: marks })
  if (!marks.left || !marks.right) {
    side.value = marks.left ? 'right' : 'left'
  } else {
    const next = steps.value.find(item => item.step > number &&
      sides.some(side => !photo.value.marks[item.step]?.[side]))
    if (next) selectStep(next.step)
  }
}

function clearMark() {
  const marks = { ...photo.value.marks }
  const current = { ...marks[stepNumber.value] }
  delete current[side.value]
  if (Object.keys(current).length) marks[stepNumber.value] = current
  else delete marks[stepNumber.value]
  updateMarks(marks)
}

function setCoordinate(endpoint, axis, event) {
  const input = event.target
  const value = input.valueAsNumber
  if (!input.validity.valid || !Number.isFinite(value)) {
    input.value = step.value[endpoint][axis]
    return
  }
  if (step.value[endpoint][axis] === value) return
  step.value[endpoint][axis] = value
  step.value.verified = false
  saveGeometryEdit()
}

async function setLayout(layout, message, expectedSteps) {
  applyGeometry(importLayout(layout, expectedSteps))
  status.value = message
  await saveGeometryEdit()
}

async function loadExample() {
  error.value = ''
  await setLayout(exampleStaircase, 'Loaded the 14-step right-turn example.')
}

async function applyScale() {
  error.value = ''
  status.value = ''
  try {
    steps.value = scaleLayoutToCm(steps.value, measuredSpan.value)
    unit.value = 'cm'
    status.value = 'XYZ coordinates scaled to centimeters. Check the estimated endpoints before marking them verified.'
    await saveGeometryEdit()
  } catch (reason) {
    error.value = reason.message
  }
}

async function switchMarkers(on) {
  markersBusy.value = true
  markersMessage.value = ''
  markersError.value = ''
  try {
    if (on) await playPositionMarkers(steps.value)
    else await playAnimation('color', { color: '000000' })
    markersMessage.value = on ? `Markers started for ${calibrationMinutes} minutes.` : 'Stair LEDs turned off.'
  } catch (reason) {
    markersError.value = reason.message
  } finally {
    markersBusy.value = false
  }
}

function download(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function downloadLayout() {
  const json = JSON.stringify(exportLayout(steps.value, photos.value, unit.value), null, 2)
  download(new Blob([json], { type: 'application/json' }), 'jwstairs-led-layout.json')
}

async function downloadPhoto() {
  const fileName = photo.value.fileName
  const blob = await photoCanvas.value.annotatedPhoto()
  if (blob) download(blob, fileName)
  else error.value = 'The annotated photo is unavailable. Try again once the photo has opened.'
}

async function uploadLayout(event) {
  const [file] = event.target.files
  event.target.value = ''
  if (!file || busy.value) return

  busy.value = true
  error.value = ''
  status.value = ''
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error('The layout JSON must be under 2 MB.')
    const layout = JSON.parse(await file.text())
    if (disposed) return
    await setLayout(layout, 'XYZ coordinates imported.', steps.value)
  } catch (reason) {
    error.value = reason instanceof SyntaxError ? 'The file does not contain valid JSON.' : reason.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="layout-view">
    <div class="intro">
      <div>
        <h1>LED Layout</h1>
        <p>Map your staircase in 3D and share the LED positions for custom shows.</p>
      </div>
      <p class="summary"><strong>{{ verified }}/{{ steps.length }}</strong> steps verified · {{ ledCount }} LEDs</p>
    </div>

    <p v-if="loading" role="status">Loading layout…</p>
    <template v-else>
      <p v-if="storageError" class="notice" role="alert">{{ storageError }}</p>
      <p v-if="error" class="notice" role="alert">{{ error }}</p>
      <p v-if="status" class="status" role="status">{{ status }}</p>

      <section class="panel spatial-map" aria-labelledby="preview-heading">
        <div class="panel-heading">
          <div>
            <h2 id="preview-heading">Staircase LED map</h2>
            <p class="caption">{{ dirty ? 'Browser draft' : revision ? 'Saved on the controller' : 'Staircase example' }} · {{ unitLabel }}</p>
          </div>
          <div class="export-actions">
            <button type="button" class="primary" :disabled="controllerBusy || !!invalidStep" @click="saveController">Save positions to controller</button>
            <button type="button" :disabled="controllerBusy" @click="loadController(true)">Load saved positions</button>
          </div>
        </div>
        <p v-if="controllerError" class="notice" aria-live="polite">{{ controllerError }}</p>
        <p v-if="controllerNotice" class="status" aria-live="polite">{{ controllerNotice }}</p>
        <div ref="simulatorStage" class="simulator-stage" :class="{ fullscreen: simulatorFullscreen }">
          <ShowSimulation :initial-show="route.query.preview" :led-count="ledCount" :steps="steps" :fullscreen="simulatorFullscreen"
            @frame="virtualPixels = $event" @toggle-fullscreen="toggleFullscreen" />
          <LayoutPreview :steps="steps" :active-step="stepNumber" :active-led="selectedLed"
            :pixels="virtualPixels" :fullscreen="simulatorFullscreen" @select="selectStep" />
        </div>
        <div class="led-inspector">
          <label for="led-address">LED address</label>
          <input id="led-address" type="number" min="0" :max="ledCount - 1" :value="ledAddress" @change="selectLed" />
          <dl aria-label="Selected LED position">
            <template v-for="axis in axes" :key="axis">
              <dt>{{ axis.toUpperCase() }}</dt><dd>{{ selectedLed[axis] }}</dd>
            </template>
          </dl>
        </div>
      </section>

      <section v-if="markersSupported" class="panel marker-panel" aria-labelledby="marker-heading">
        <div>
          <h2 id="marker-heading">Color markers for photos</h2>
          <p>Red and blue mark the left and right ends when walking up. Two colors in between identify the step. Photograph from the bottom and from the landing with some steps visible in both views.</p>
          <div class="export-actions">
            <button type="button" class="primary" :disabled="markersBusy" @click="switchMarkers(true)">Start color markers</button>
            <button type="button" :disabled="markersBusy" @click="switchMarkers(false)">Turn off stair LEDs</button>
          </div>
          <p v-if="markersError" class="notice" role="alert">{{ markersError }}</p>
          <p v-if="markersMessage" class="status" role="status">{{ markersMessage }}</p>
        </div>
        <div>
          <h3>Step {{ stepNumber }} markers</h3>
          <ul class="marker-list">
            <li v-for="marker in stepMarkers" :key="marker.ledNr">
              <span class="swatch" :style="{ backgroundColor: `rgb(${marker.rgb.join(',')})` }" />
              {{ marker.color }} <span>LED {{ marker.ledNr }}</span>
            </li>
          </ul>
        </div>
      </section>

      <div class="workspace">
        <section class="panel calibration" aria-labelledby="calibration-heading">
          <div class="panel-heading">
            <h2 id="calibration-heading">Step calibration</h2>
            <span class="tag" :class="{ verified: step.verified }">{{ step.verified ? 'Verified' : 'Unverified' }}</span>
          </div>
          <label for="stair-step">Step from the bottom</label>
          <div class="step-select">
            <button type="button" aria-label="Previous step" :disabled="stepNumber === 1"
              @click="selectStep(stepNumber - 1)">‹</button>
            <select id="stair-step" :value="stepNumber" @change="selectStep(Number($event.target.value))">
              <option v-for="item in steps" :key="item.step" :value="item.step">
                Step {{ item.step }}{{ item.step === 1 ? ' · Bottom' : item.step === steps.length ? ' · Top' : '' }}
              </option>
            </select>
            <button type="button" aria-label="Next step" :disabled="stepNumber === steps.length"
              @click="selectStep(stepNumber + 1)">›</button>
          </div>

          <p>Start at step 1’s left LED. Looking up the first flight, X goes right, Y goes forward, and Z goes up. Keep these axes fixed through the turn.</p>
          <form v-if="unit === RELATIVE_UNIT" class="scale-form" @submit.prevent="applyScale">
            <p>One unit is the distance between the red and blue LEDs on the bottom strip.</p>
            <label for="bottom-span">Measured bottom strip span (cm)</label>
            <div class="export-actions">
              <input id="bottom-span" v-model.number="measuredSpan" type="number" step="any" min="0" required />
              <button type="submit">Scale to centimeters</button>
            </div>
          </form>
          <fieldset v-for="endpoint in sides" :key="endpoint">
            <legend>{{ endpoint === 'left' ? 'Left' : 'Right' }} endpoint <span>· LED {{ step[`${endpoint}Led`] }}</span></legend>
            <div class="coordinates">
              <label v-for="axis in axes" :key="axis">
                {{ axis.toUpperCase() }} ({{ unitLabel }})
                <input :value="step[endpoint][axis]" type="number" step="any" min="-100000" max="100000"
                  :aria-label="`${endpoint === 'left' ? 'Left' : 'Right'} ${axis.toUpperCase()} (${unitLabel})`"
                  :readonly="stepNumber === 1 && (endpoint === 'left' || unit === RELATIVE_UNIT)"
                  @change="setCoordinate(endpoint, axis, $event)" />
              </label>
            </div>
          </fieldset>
          <p v-if="!hasLength(step)" class="notice" role="alert">These endpoints need distinct XYZ positions.</p>
          <label class="verify"><input v-model="step.verified" type="checkbox" :disabled="!hasLength(step) || unit === RELATIVE_UNIT" @change="saveGeometryEdit" />
            I’ve checked these XYZ measurements</label>
        </section>

        <section class="panel reference" aria-labelledby="reference-heading">
          <div class="panel-heading">
            <h2 id="reference-heading">Reference photos</h2>
            <label v-if="photos.length < photoLimit" class="file-button">
              <input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/bmp" :disabled="busy" @change="addPhoto" />
              {{ busy ? 'Working…' : 'Add photo' }}
            </label>
          </div>

          <template v-if="photo">
            <div class="photo-tools">
              <label>Photo <select :value="photoId" @change="selectPhoto(Number($event.target.value))">
                <option v-for="item in photos" :key="item.id" :value="item.id">Photo {{ item.id }}</option>
              </select></label>
              <span>{{ markCount }}/{{ steps.length * 2 }} endpoints marked</span>
              <button type="button" @click="removePhoto">Remove photo</button>
            </div>
            <p class="caption">Select a side as seen while walking up that step, then tap the first or last LED under the front edge. Skip endpoints hidden in this view.</p>
            <div class="photo-tools">
              <strong>Step {{ stepNumber }}</strong>
              <button v-for="endpoint in sides" :key="endpoint" type="button" :aria-pressed="side === endpoint"
                @click="side = endpoint">{{ endpoint === 'left' ? 'Left LED' : 'Right LED' }}{{ photo.marks[stepNumber]?.[endpoint] ? ' ✓' : '' }}</button>
              <button type="button" :disabled="!photo.marks[stepNumber]?.[side]" @click="clearMark">Clear mark</button>
            </div>
            <LayoutPhoto ref="photoCanvas" :photo="photo" :step="stepNumber" :side="side"
              @mark="placeMark" @error="error = $event" />
          </template>
          <p v-else class="photo-empty">Take a photo from the bottom with the LED strips visible. You can add up to three angles to cover the turn or any hidden strips.</p>
        </section>

        <section class="panel share" aria-labelledby="share-heading">
          <h2 id="share-heading">Share for show design</h2>
          <p>Share the layout JSON and each annotated photo with your AI assistant. The JSON maps every LED address to XYZ and identifies which steps you’ve verified.</p>
          <p class="caption">The 14-step example shows the right-hand turn. Loading it replaces the current XYZ coordinates.</p>
          <p v-if="invalidStep" class="notice">Fix the endpoints on step {{ invalidStep.step }} to download the layout.</p>
          <div class="export-actions">
            <button type="button" class="primary" :disabled="!!invalidStep" @click="downloadLayout">Download layout JSON</button>
            <button type="button" :disabled="busy" @click="loadExample">Load staircase example</button>
            <button v-if="photo" type="button" @click="downloadPhoto">Download annotated photo</button>
            <label class="file-button">
              <input type="file" accept="application/json,.json" :disabled="busy" @change="uploadLayout" />
              Import XYZ from JSON
            </label>
          </div>
          <p class="caption">Photos and drafts stay in this browser. Save positions to share the XYZ map through the controller.</p>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.layout-view { max-width: 1260px; margin: auto; }
.intro { display: flex; justify-content: space-between; align-items: end; gap: 1rem; margin-bottom: 1.4rem; }
.intro h1 { font-size: clamp(1.7rem, 3vw, 2.45rem); line-height: 1.2; margin-bottom: 0.35rem; }
p { color: var(--muted); }
.summary { flex-shrink: 0; color: var(--ink); }
.summary strong { color: var(--accent); }
.workspace { display: grid; grid-template-columns: minmax(295px, 0.76fr) minmax(0, 1.24fr); gap: 1rem; align-items: start; }
.panel h2 { font-size: 1.2rem; margin: 0 0 0.65rem; color: var(--ink); }
.spatial-map { margin-bottom: 1rem; }
.simulator-stage.fullscreen {
  position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column;
  padding: clamp(0.6rem, 2vw, 1.2rem); background: var(--bg); overflow: auto;
}
.led-inspector, .led-inspector dl { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.5rem; }
.led-inspector { margin-top: 0.8rem; align-items: center; gap: 0.65rem; }
.led-inspector input { width: 5.5rem; }
.led-inspector dl { margin: 0; font-size: 0.875rem; font-variant-numeric: tabular-nums; }
.led-inspector dt { color: var(--muted); }
.led-inspector dd { margin: 0 0.5rem 0 0; }
.marker-panel { display: grid; grid-template-columns: minmax(0, 1fr) minmax(185px, 0.32fr); gap: 1.4rem; margin: 1rem 0; }
.marker-panel h3 { font-size: 1rem; margin-bottom: 0.4rem; }
.marker-list { padding: 0; list-style: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.35rem 0.6rem; font-size: 0.875rem; }
.marker-list li { display: flex; align-items: center; flex-wrap: wrap; gap: 0.3rem; }
.marker-list li span:last-child { color: var(--muted); }
.swatch { display: inline-block; flex: 0 0 0.7rem; height: 0.7rem; border-radius: 50%; }
.scale-form { margin-top: 0.7rem; }
.scale-form input { width: 7rem; }
.panel-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.55rem; margin-bottom: 0.6rem; }
.panel-heading h2 { margin: 0; }
.tag { border-radius: 99px; padding: 0.15rem 0.55rem; background: var(--well); color: var(--muted); font-size: 0.8rem; }
.tag.verified { background: var(--tint); color: var(--success); }
.step-select, .coordinates { display: grid; gap: 0.5rem; }
.step-select { grid-template-columns: 44px minmax(0,1fr) 44px; margin: 0.3rem 0 0.75rem; }
.step-select button { font-size: 1.2rem; line-height: 1; }
.calibration p, .photo-empty { font-size: 0.9rem; }
.coordinates { grid-template-columns: repeat(3, minmax(0, 1fr)); }
fieldset { min-width: 0; margin: 0.7rem 0; border: 1px solid var(--line); border-radius: 8px; padding: 0.5rem; }
legend { padding: 0 0.3rem; }
legend span, label { color: var(--muted); font-size: 0.875rem; }
.coordinates input { display: block; width: 100%; margin-top: 0.15rem; }

input[readonly] { color: var(--muted); }
input[type='checkbox'] { accent-color: var(--accent); }
.verify { display: flex; gap: 0.5rem; align-items: center; }
.reference { grid-column: 2; grid-row: 1 / span 2; }
.share { grid-column: 1; grid-row: 2; }
.photo-tools, .export-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; margin: 0.6rem 0; }
.photo-tools span { color: var(--muted); font-size: 0.875rem; }
.photo-empty { padding: 1rem; background: var(--bg); border-radius: 10px; }
.caption { font-size: 0.875rem; margin-top: 0.55rem; }

button[aria-pressed="true"] { color: var(--accent); border-color: var(--accent); background: var(--tint); }


.notice { color: var(--danger); margin: 0.4rem 0; }
.status { color: var(--accent); margin: 0.4rem 0; }

@media (max-width: 770px) {
  .intro { flex-direction: column; align-items: start; gap: 0.5rem; }
  .workspace, .marker-panel { grid-template-columns: minmax(0, 1fr); }
  .reference, .share { grid-column: auto; grid-row: auto; }
}
</style>
