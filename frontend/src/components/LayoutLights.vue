<script setup>
import { computed, ref, watchEffect } from 'vue'
import { displayColor } from '@/services/ledLight'

const props = defineProps({
  width: Number,
  height: Number,
  rows: Array,
  pixels: Object,
  treads: Array,
  // Canvas pixels per SVG unit. Full screen raises it so the light stays sharp on large displays.
  resolution: { type: Number, default: 2 },
})
const canvas = ref(null)
let glowLayer
let coreLayer

// The strip sits under each step's nosing, so a nearer tread hides the LED itself but not all of its
// light. Treads therefore dim the LEDs behind them instead of erasing them.
const CORE_OCCLUSION = 0.75
const GLOW_OCCLUSION = 0.45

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

function drawStrips(ctx, lineWidth, occlusion) {
  ctx.setTransform(props.resolution, 0, 0, props.resolution, 0, 0)
  ctx.clearRect(0, 0, props.width, props.height)
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'

  for (const { row: { left, right, leftLed, rightLed }, cover } of strips.value) {
    if (cover) {
      // Paint from back to front so a nearer tread shades any LEDs behind it.
      ctx.globalCompositeOperation = 'destination-out'
      ctx.globalAlpha = occlusion
      ctx.fill(cover)
      ctx.globalAlpha = 1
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
      ctx.strokeStyle = displayColor(color)
      ctx.beginPath()
      ctx.moveTo(left[0] + dx * start, left[1] + dy * start)
      ctx.lineTo(left[0] + dx * end, left[1] + dy * end)
      ctx.stroke()
    }
  }
}

function layer(existing, width, height) {
  const target = existing ?? document.createElement('canvas')
  if (target.width !== width || target.height !== height) {
    target.width = width
    target.height = height
  }
  return target
}

watchEffect(() => {
  if (!canvas.value) return
  const ctx = canvas.value.getContext('2d')
  if (!ctx) return
  if (!props.treads) {
    drawStrips(ctx, 3.2, 1)
    return
  }

  const { width, height } = canvas.value
  glowLayer = layer(glowLayer, width, height)
  coreLayer = layer(coreLayer, width, height)
  drawStrips(glowLayer.getContext('2d'), 2, GLOW_OCCLUSION)
  drawStrips(coreLayer.getContext('2d'), 2, CORE_OCCLUSION)

  // Diffuse the strip colors in two passes before adding the sharp LED cores.
  const scale = props.resolution / 2
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.filter = `blur(${10 * scale}px) brightness(200%)`
  ctx.drawImage(glowLayer, 0, 0)
  ctx.filter = `blur(${3 * scale}px) brightness(135%)`
  ctx.drawImage(glowLayer, 0, 0)
  ctx.restore()
  ctx.drawImage(coreLayer, 0, 0)
}, { flush: 'post' })
</script>

<template>
  <foreignObject :width="width" :height="height" class="virtual-lights" :class="{ 'has-bloom': treads }" aria-hidden="true">
    <canvas ref="canvas" :width="width * resolution" :height="height * resolution" />
  </foreignObject>
</template>

<style scoped>
.virtual-lights { pointer-events: none; }
canvas { display: block; width: 100%; height: 100%; filter: drop-shadow(0 0 2px currentColor); }
.has-bloom canvas { filter: none; }
</style>
