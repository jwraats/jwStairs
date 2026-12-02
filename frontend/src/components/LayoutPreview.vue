<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import LayoutLights from '@/components/LayoutLights.vue'
import StairTreads from '@/components/StairTreads.vue'
import { projectTreads } from '@/services/stairTreads'

const props = defineProps(['steps', 'activeStep', 'activeLed', 'pixels', 'fullscreen'])
const emit = defineEmits(['select'])
const angle = ref(20)
const secondaryView = ref('orbit')
const width = 480
const height = 340

// Render the light canvas at the screen's real resolution so full screen stays sharp.
const viewportWidth = ref(window.innerWidth)
const updateViewport = () => { viewportWidth.value = window.innerWidth }
onMounted(() => window.addEventListener('resize', updateViewport))
onUnmounted(() => window.removeEventListener('resize', updateViewport))
const resolution = computed(() => props.fullscreen
  ? Math.min(6, Math.max(2, Math.ceil(viewportWidth.value * (window.devicePixelRatio || 1) / width)))
  : 2)

const projections = computed(() => {
  const radians = angle.value * Math.PI / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  return {
    top: ({ x, y }) => [x, -y],
    orbit: ({ x, y, z }) => {
      const depth = x * sin - y * cos
      return [x * cos + y * sin, depth * 0.42 - z * 0.908, depth * 0.908 + z * 0.42]
    },
    front: ({ x, z }) => [x, -z],
    side: ({ y, z }) => [y, -z],
  }
})

function makeDiagram(view, title, labels) {
  const project = projections.value[view]
  const points = props.steps.flatMap(step => [project(step.left), project(step.right)])
  const treads = view === 'orbit' ? projectTreads(props.steps, project) : null
  const bounds = treads ? treads.flatMap(tread => tread.bounds) : points
  const xs = bounds.map(([x]) => x)
  const ys = bounds.map(([, y]) => y)
  const lowX = Math.min(...xs)
  const lowY = Math.min(...ys)
  const highX = Math.max(...xs)
  const highY = Math.max(...ys)
  const inset = treads ? 32 : 46
  const scale = Math.min((width - 100) / ((highX - lowX) || 1), (height - inset) / ((highY - lowY) || 1))
  const place = ([x, y]) => [width / 2 + (x - (lowX + highX) / 2) * scale,
    height / 2 + (y - (lowY + highY) / 2) * scale]
  const rows = props.steps.map((step, index) => {
    const [left, right] = points.slice(index * 2, index * 2 + 2).map(place)
    const isTurn = Math.abs(step.right.y - step.left.y) > 0.1 * Math.abs(step.right.x - step.left.x)
    const showNumber = step.step === props.activeStep || index === 0 || index === props.steps.length - 1 || index % 2 === 0
    return { number: step.step, left, right, leftLed: step.leftLed, rightLed: step.rightLed, isTurn, showNumber }
  })

  return {
    view, title, labels, rows,
    activeLed: props.activeLed && place(project(props.activeLed)),
    edges: treads ? [] : ['left', 'right'].map(side => rows.map(row => row[side].join(',')).join(' ')),
    treads: treads?.map(({ number, faces }) => ({
      number,
      faces: faces.map(face => ({ ...face, points: face.points.map(place) })),
    })),
  }
}

const diagrams = computed(() => {
  const primary = secondaryView.value === 'orbit'
    ? makeDiagram('orbit', '3D view', { vertical: 'Z+' })
    : makeDiagram(secondaryView.value, secondaryView.value === 'front' ? 'Front view' : 'Side view', {
      horizontal: secondaryView.value === 'front' ? 'X+' : 'Y+', vertical: 'Z+',
    })
  // Full screen shows only the staircase view so it can fill the display.
  return props.fullscreen ? [primary] : [primary, makeDiagram('top', 'Top view', { horizontal: 'X+', vertical: 'Y+' })]
})
</script>

<template>
  <div class="diagrams" :class="{ fullscreen }">
    <figure v-for="diagram in diagrams" :key="diagram.view" class="diagram" :class="{ 'staircase-stage': diagram.treads }">
      <figcaption class="diagram-heading">
        <h3>{{ diagram.title }}</h3>
        <select v-if="diagram.view !== 'top'" v-model="secondaryView" aria-label="Staircase view projection">
          <option value="orbit">3D</option>
          <option value="front">Front · XZ</option>
          <option value="side">Side · YZ</option>
        </select>
      </figcaption>
      <svg :viewBox="`0 0 ${width} ${height}`" role="group" :aria-label="`${diagram.title} LED map`" :class="{ simulating: pixels }">
        <g v-if="!diagram.treads" aria-hidden="true">
          <line v-for="row in 6" :key="row" class="grid-line" x1="10" :x2="width - 10"
            :y1="row * 50" :y2="row * 50" />
          <polyline v-for="(edge, index) in diagram.edges" :key="index" :points="edge" class="edge" />
          <path :d="diagram.labels.horizontal ? 'M34 296 V264 M34 296 H66' : 'M34 296 V264'" class="axes" />
          <text x="34" y="258" text-anchor="middle" class="axis-label">{{ diagram.labels.vertical }}</text>
          <text v-if="diagram.labels.horizontal" x="72" y="300" class="axis-label">{{ diagram.labels.horizontal }}</text>
        </g>
        <StairTreads v-else :treads="diagram.treads" />
        <g v-for="row in diagram.rows" :key="row.number" class="strip"
          :class="{ turn: row.isTurn, active: row.number === activeStep }"
          tabindex="0" role="button" :aria-label="`Step ${row.number}`" :aria-pressed="row.number === activeStep"
          @click="emit('select', row.number)" @keydown.enter.prevent="emit('select', row.number)"
          @keydown.space.prevent="emit('select', row.number)">
          <line class="hit-area" :x1="row.left[0]" :y1="row.left[1]" :x2="row.right[0]" :y2="row.right[1]" />
          <line class="strip-line" :x1="row.left[0]" :y1="row.left[1]" :x2="row.right[0]" :y2="row.right[1]" />
          <circle class="left-end" :cx="row.left[0]" :cy="row.left[1]" r="3.5" />
          <circle class="right-end" :cx="row.right[0]" :cy="row.right[1]" r="3.5" />
          <text v-if="row.showNumber" class="step-number" :x="row.left[0] - 11" :y="row.left[1] + 4"
            text-anchor="end">{{ row.number }}</text>
        </g>
        <LayoutLights v-if="pixels" :width="width" :height="height" :rows="diagram.rows" :pixels="pixels"
          :treads="diagram.treads" :resolution="resolution" />
        <circle v-if="diagram.activeLed" class="selected-led" aria-hidden="true"
          :cx="diagram.activeLed[0]" :cy="diagram.activeLed[1]" r="5" />
      </svg>
      <label v-if="diagram.view === 'orbit'" class="orbit">
        Rotate 3D view <input v-model.number="angle" type="range" min="-180" max="180" />
      </label>
    </figure>
  </div>
  <div v-if="!fullscreen" class="legend">
    <span><i class="left-end" />Left when walking up</span>
    <span><i class="right-end" />Right when walking up</span>
    <span v-if="activeLed"><i class="legend-led" />LED {{ activeLed.ledNr }}</span>
  </div>
</template>

<style scoped>
.diagrams { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.diagram { min-width: 0; border-radius: 10px; padding: 0.7rem 0.9rem; background: #172238; color: #e7eefb; }
.staircase-stage { background: #151929; }
.staircase-stage > svg {
  border-radius: 7px;
  background: radial-gradient(ellipse at 68% 32%, #31294465, transparent 64%),
    radial-gradient(#8b90b22b .75px, transparent 1px) 0 0 / 14px 14px,
    radial-gradient(ellipse at 34% 75%, #193144, #101320 71%);
}
.diagram-heading { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; min-height: 2rem; }
h3 { font-size: 1.05rem; }
select { color-scheme: dark; max-width: 55%; border: 1px solid #495a75; border-radius: 6px; background: #142037; color: #e7eefb; padding: 0.25rem 0.4rem; }
svg { display: block; width: 100%; max-height: 375px; }
.grid-line { stroke: #2b3a52; }
.edge { fill: none; stroke: #526882; stroke-width: 1.5; }
.axes { fill: none; stroke: #afbdd5; }
.axis-label, .step-number { fill: #c8d6ed; font-size: 12px; pointer-events: none; }
.step-number { paint-order: stroke; stroke: #172238; stroke-width: 3px; }
.strip { cursor: pointer; }
.hit-area { stroke: transparent; stroke-width: 15; }
.strip-line { stroke: #65d7df; stroke-width: 3.2; stroke-linecap: round; }
.turn .strip-line { stroke: #b29cf8; }
.strip:hover .strip-line, .strip:focus-visible .strip-line, .strip.active .strip-line { stroke: #f0f7ff; stroke-width: 4; }
.left-end { fill: #f27b8a; background: #f27b8a; }
.right-end { fill: #8aafff; background: #8aafff; }
.selected-led { fill: #f3fbff; stroke: #19273f; stroke-width: 2; pointer-events: none; }
.simulating .strip-line { stroke: #34425b; }
.simulating .strip.active .strip-line { stroke: #536884; }
.simulating .left-end, .simulating .right-end { opacity: 0.5; }
.simulating .selected-led { fill: none; stroke: #edf5ff; stroke-width: 1.2; }
.staircase-stage .strip-line { stroke: #6f809b; stroke-width: 1.7; }
.staircase-stage .strip:hover .strip-line, .staircase-stage .strip:focus-visible .strip-line,
.staircase-stage .strip.active .strip-line { stroke: #f0f7ff; stroke-width: 2.5; }
.staircase-stage .simulating .strip:not(:hover, :focus-visible) :is(.strip-line, .step-number, .left-end, .right-end) { opacity: 0; }
.staircase-stage .simulating .selected-led { opacity: .65; }
.orbit, .legend { display: flex; flex-wrap: wrap; align-items: center; gap: 0.7rem; font-size: 0.875rem; color: #c2cde1; }
.orbit input { flex: 1; accent-color: #9deff2; }
.legend { color: var(--muted); margin-top: 0.75rem; column-gap: 1.1rem; }
.legend span { display: inline-flex; gap: 0.4rem; align-items: center; }
.legend i { width: 0.55rem; height: 0.55rem; border-radius: 100%; }
.legend-led { background: var(--ink); }
.diagrams.fullscreen { grid-template: minmax(0, 1fr) / minmax(0, 1fr); flex: 1; min-height: 0; }
.fullscreen .diagram { display: flex; flex-direction: column; min-height: 0; }
.fullscreen svg { flex: 1; min-height: 0; max-height: none; }
@media (max-width: 650px) { .diagrams { grid-template-columns: minmax(0, 1fr); } }
</style>
