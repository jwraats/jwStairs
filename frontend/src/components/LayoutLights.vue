<script setup>
import { computed, ref, watchEffect } from 'vue'

const props = defineProps(['width', 'height', 'rows', 'pixels', 'treads'])
const canvas = ref(null)
let lightLayer

const strips = computed(() => {
  if (!props.treads) return props.rows.map(row => ({ row }))
  const rowsByStep = new Map(props.rows.map(row => [row.number, row]))
  return props.treads.map(({ number, faces }) => {
    const cover = new Path2D()
    for (const { points } of faces) {
      cover.moveTo(...points[0])
      for (const point of points.slice(1)) cover.lineTo(...point)
      cover.closePath()
    }
    return { row: rowsByStep.get(number), cover }
  })
})

function drawStrips(ctx, lineWidth) {
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.clearRect(0, 0, props.width, props.height)
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'

  for (const { row: { left, right, leftLed, rightLed }, cover } of strips.value) {
    if (cover) {
      // Paint from back to front so a nearer tread masks any LEDs behind it.
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fill(cover)
      ctx.globalCompositeOperation = 'source-over'
    }
    const span = Math.abs(rightLed - leftLed)
    const direction = Math.sign(rightLed - leftLed)
    const dx = (right[0] - left[0]) / span
    const dy = (right[1] - left[1]) / span
    for (let i = 0; i <= span; i++) {
      const color = props.pixels[leftLed + i * direction]
      if (!color) continue
      const start = Math.max(0, i - 0.5)
      const end = Math.min(span, i + 0.5)
      ctx.strokeStyle = `#${color.toString(16).padStart(6, '0')}`
      ctx.beginPath()
      ctx.moveTo(left[0] + dx * start, left[1] + dy * start)
      ctx.lineTo(left[0] + dx * end, left[1] + dy * end)
      ctx.stroke()
    }
  }
}

watchEffect(() => {
  if (!canvas.value) return
  const ctx = canvas.value.getContext('2d')
  if (!ctx) return
  if (!props.treads) {
    drawStrips(ctx, 3.2)
    return
  }

  lightLayer ??= document.createElement('canvas')
  const { width, height } = canvas.value
  if (lightLayer.width !== width || lightLayer.height !== height) {
    lightLayer.width = width
    lightLayer.height = height
  }
  drawStrips(lightLayer.getContext('2d'), 2)

  // Diffuse the strip colors in two passes before adding the sharp LED cores.
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.filter = 'blur(10px) brightness(200%)'
  ctx.drawImage(lightLayer, 0, 0)
  ctx.filter = 'blur(3px) brightness(135%)'
  ctx.drawImage(lightLayer, 0, 0)
  ctx.restore()
  ctx.drawImage(lightLayer, 0, 0)
}, { flush: 'post' })
</script>

<template>
  <foreignObject :width="width" :height="height" class="virtual-lights" :class="{ 'has-bloom': treads }" aria-hidden="true">
    <canvas ref="canvas" :width="width * 2" :height="height * 2" />
  </foreignObject>
</template>

<style scoped>
.virtual-lights { pointer-events: none; }
canvas { display: block; width: 100%; height: 100%; filter: drop-shadow(0 0 2px currentColor); }
.has-bloom canvas { filter: none; }
</style>
