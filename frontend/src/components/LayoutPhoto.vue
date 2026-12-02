<script setup>
import { ref, shallowRef, watch, watchEffect } from 'vue'

const props = defineProps(['photo', 'step', 'side'])
const emit = defineEmits(['mark', 'error'])
const canvas = ref(null)
const image = shallowRef(null)
const cursor = ref(null)
const failed = ref(false)

watch(() => props.photo?.blob, (blob, _, onCleanup) => {
  image.value = null
  cursor.value = null
  failed.value = false
  if (!blob) return

  const url = URL.createObjectURL(blob)
  const photo = new Image()
  photo.onload = () => { image.value = photo }
  photo.onerror = () => {
    failed.value = true
    emit('error', 'The reference photo could not be opened.')
  }
  photo.src = url
  onCleanup(() => {
    photo.onload = photo.onerror = null
    URL.revokeObjectURL(url)
  })
}, { immediate: true })

function paint(surface, withCursor = false) {
  const photo = image.value
  if (!surface || !photo) return
  surface.width = photo.naturalWidth
  surface.height = photo.naturalHeight
  const { width, height } = surface
  const ctx = surface.getContext('2d')
  ctx.drawImage(photo, 0, 0)
  const radius = Math.max(5, width / 180)
  ctx.font = `bold ${radius * 1.65}px system-ui`
  ctx.lineCap = 'round'

  for (const [step, { left, right }] of Object.entries(props.photo.marks)) {
    const color = Number(step) === props.step ? '#99f6e4' : '#fcd777'
    if (left && right) {
      ctx.beginPath()
      ctx.moveTo(left.u * width, left.v * height)
      ctx.lineTo(right.u * width, right.v * height)
      ctx.strokeStyle = '#101321'
      ctx.lineWidth = radius
      ctx.stroke()
      ctx.strokeStyle = color
      ctx.lineWidth = radius / 2.5
      ctx.stroke()
    }

    for (const [side, point] of [['L', left], ['R', right]]) {
      if (!point) continue
      const x = point.u * width
      const y = point.v * height
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.strokeStyle = '#101321'
      ctx.lineWidth = radius / 3
      ctx.stroke()
      const label = `${step}${side}`
      const labelX = Math.max(2, Math.min(x - ctx.measureText(label).width / 2,
        width - ctx.measureText(label).width - 2))
      const labelY = y < radius * 3 ? y + radius * 3 : y - radius * 1.5
      ctx.strokeText(label, labelX, labelY)
      ctx.fillText(label, labelX, labelY)
    }
  }

  if (withCursor && cursor.value) {
    ctx.beginPath()
    ctx.arc(cursor.value.u * width, cursor.value.v * height, radius * 1.6, 0, Math.PI * 2)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = radius / 2
    ctx.stroke()
  }
}

watchEffect(() => paint(canvas.value, true), { flush: 'post' })

function place(event) {
  const box = event.currentTarget.getBoundingClientRect()
  emit('mark', { u: (event.clientX - box.left) / box.width, v: (event.clientY - box.top) / box.height })
}

function moveCursor(event) {
  const point = cursor.value ?? props.photo.marks[props.step]?.[props.side] ?? { u: 0.5, v: 0.5 }
  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    emit('mark', point)
  } else if (directions[event.key]) {
    event.preventDefault()
    const [du, dv] = directions[event.key]
    const distance = event.shiftKey ? 0.05 : 0.005
    const clamp = value => Math.max(0, Math.min(1, value))
    cursor.value = { u: clamp(point.u + du * distance), v: clamp(point.v + dv * distance) }
  }
}

function annotatedPhoto() {
  if (!image.value) return Promise.resolve(null)
  const surface = document.createElement('canvas')
  paint(surface)
  return new Promise(resolve => surface.toBlob(resolve, 'image/jpeg', 0.92))
}

defineExpose({ annotatedPhoto })
</script>

<template>
  <div class="photo-scroll">
    <canvas v-if="image" ref="canvas" tabindex="0" role="img"
      :aria-label="`Staircase photo. Place the ${side} LED of step ${step}. Use arrow keys and Enter, or click the photo.`"
      @click="place" @keydown="moveCursor" @blur="cursor = null" />
    <p v-else-if="!failed" role="status">Opening reference photo…</p>
  </div>
</template>

<style scoped>
.photo-scroll { max-height: 65vh; overflow: auto; background: #111424; border-radius: 10px; }
canvas { display: block; width: 100%; height: auto; cursor: crosshair; }
canvas:focus-visible { outline: 3px solid var(--spectrum-focus-indicator-color); outline-offset: -3px; }
p { padding: 1rem; }
</style>
