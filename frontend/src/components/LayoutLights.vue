<script setup>
import { ref, watchEffect } from 'vue'

const props = defineProps(['width', 'height', 'rows', 'pixels'])
const canvas = ref(null)

watchEffect(() => {
  if (!canvas.value) return
  const ctx = canvas.value.getContext('2d')
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.clearRect(0, 0, props.width, props.height)
  ctx.lineWidth = 3.2
  ctx.lineCap = 'round'

  for (const { left, right, leftLed, rightLed } of props.rows) {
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
}, { flush: 'post' })
</script>

<template>
  <foreignObject :width="width" :height="height" class="virtual-lights" aria-hidden="true">
    <canvas ref="canvas" :width="width * 2" :height="height * 2" />
  </foreignObject>
</template>

<style scoped>
.virtual-lights { pointer-events: none; }
canvas { display: block; width: 100%; height: 100%; filter: drop-shadow(0 0 2px currentColor); }
</style>
