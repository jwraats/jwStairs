<script setup>
import { computed, ref, watchEffect } from 'vue'
import { expandLeds } from '@/services/ledLayout'

const props = defineProps(['steps', 'activeStep'])
const canvas = ref(null)
const view = ref('orbit')
const angle = ref(30)
const leds = computed(() => expandLeds(props.steps))
const views = [
  { value: 'orbit', label: '3D' }, { value: 'top', label: 'Top · XY' },
  { value: 'front', label: 'Front · XZ' }, { value: 'side', label: 'Side · YZ' },
]

function projector() {
  if (view.value === 'top') return ({ x, y }) => [x, -y]
  if (view.value === 'front') return ({ x, z }) => [x, -z]
  if (view.value === 'side') return ({ y, z }) => [y, -z]

  const radians = angle.value * Math.PI / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  return ({ x, y, z }) => [x * cos + y * sin, (x * sin - y * cos) * 0.46 - z * 0.89]
}

watchEffect(() => {
  if (!canvas.value) return
  const { width, height } = canvas.value
  const ctx = canvas.value.getContext('2d')
  const project = projector()
  const points = leds.value.map(led => project(led))
  const x = points.map(point => point[0])
  const y = points.map(point => point[1])
  const centerX = (Math.min(...x) + Math.max(...x)) / 2
  const centerY = (Math.min(...y) + Math.max(...y)) / 2
  const scale = Math.min((width - 100) / Math.max(1, Math.max(...x) - Math.min(...x)),
    (height - 82) / Math.max(1, Math.max(...y) - Math.min(...y)))
  const toCanvas = ([x, y]) => [width / 2 + (x - centerX) * scale, height / 2 + (y - centerY) * scale]

  ctx.clearRect(0, 0, width, height)
  ctx.beginPath()
  for (let x = 0; x <= width; x += 32) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
  }
  for (let y = 0; y <= height; y += 32) {
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
  }
  ctx.strokeStyle = '#262b40'
  ctx.stroke()

  const active = []
  leds.value.forEach((led, index) => {
    const [x, y] = toCanvas(points[index])
    if (led.step === props.activeStep) {
      active.push([x, y])
    } else {
      ctx.fillStyle = props.steps[led.step - 1].verified ? '#9aebcb' : '#8b94be'
      ctx.beginPath()
      ctx.arc(x, y, 1.65, 0, Math.PI * 2)
      ctx.fill()
    }
  })

  ctx.fillStyle = '#99f6e4'
  for (const [x, y] of active) {
    ctx.beginPath()
    ctx.arc(x, y, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }

  const selected = props.steps[props.activeStep - 1]
  ctx.font = 'bold 15px system-ui'
  ctx.textAlign = 'center'
  for (const [label, point] of [['L', selected.left], ['R', selected.right]]) {
    const [x, y] = toCanvas(project(point))
    ctx.fillText(`${selected.step}${label}`, x, y - 10)
  }
}, { flush: 'post' })
</script>

<template>
  <div class="preview-buttons" role="group" aria-label="Preview view">
    <button v-for="option in views" :key="option.value" type="button"
      :aria-pressed="view === option.value" @click="view = option.value">{{ option.label }}</button>
  </div>
  <canvas ref="canvas" width="720" height="448" role="img"
    :aria-label="`LED layout with step ${activeStep} highlighted`" />
  <label v-if="view === 'orbit'" class="orbit">
    Rotate view <input v-model.number="angle" type="range" min="-180" max="180" />
  </label>
</template>

<style scoped>
.preview-buttons { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.7rem; }
button { padding: 0.3rem 0.65rem; border: 1px solid #484e6b; border-radius: 6px; background: #20243b; color: #e2e8f0; cursor: pointer; }
button[aria-pressed="true"] { color: #b7faeb; border-color: #5aae9e; background: #203d41; }
canvas { display: block; width: 100%; height: auto; background: #111424; border-radius: 10px; }
.orbit { display: flex; align-items: center; flex-wrap: wrap; gap: 0.7rem; margin-top: 0.55rem; font-size: 0.875rem; color: #bbc4d7; }
input { flex: 1; accent-color: #99f6e4; }
</style>
