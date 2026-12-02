<script setup>
import { onMounted, ref } from 'vue'
import { exampleStaircase } from '@/services/ledLayout'

const canvas = ref(null)

onMounted(() => {
  const width = 620
  const height = 270
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  canvas.value.width = width * ratio
  canvas.value.height = height * ratio
  const ctx = canvas.value.getContext('2d')
  if (!ctx) return
  ctx.scale(ratio, ratio)

  function face(points, fill, stroke) {
    ctx.beginPath()
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = .65; ctx.stroke() }
  }

  // Project the stepped profile obliquely to keep every light strip visible.
  for (let i = exampleStaircase.steps.length - 1; i >= 0; i--) {
    const x = 70 + i * 18
    const y = 201 - i * 14
    const hue = 172 + i * 7.6
    const top = ctx.createLinearGradient(x, y, x + 180, y + 42)
    top.addColorStop(0, `hsl(${hue} 34% 26%)`)
    top.addColorStop(.55, `hsl(${hue} 27% 18%)`)
    top.addColorStop(1, '#22293f')
    face([[x,y],[x+19,y-7],[x+199,y+35],[x+180,y+42]], top, '#7580a755')
    face([[x,y],[x+180,y+42],[x+180,y+50],[x,y+8]], '#12182c')
    face([[x+180,y+42],[x+199,y+35],[x+199,y+43],[x+180,y+50]], '#303248', '#7a81ae44')

    const strip = ctx.createLinearGradient(x, y, x + 180, y + 42)
    strip.addColorStop(0, `hsl(${hue} 100% 68%)`)
    strip.addColorStop(.52, `hsl(${hue+8} 100% 86%)`)
    strip.addColorStop(1, `hsl(${hue+16} 100% 63%)`)
    ctx.save()
    ctx.shadowColor = `hsl(${hue} 100% 61%)`
    ctx.shadowBlur = 12
    ctx.strokeStyle = strip
    ctx.lineWidth = 2.8
    ctx.beginPath()
    ctx.moveTo(x+2, y+1.5)
    ctx.lineTo(x+178, y+43)
    ctx.stroke()
    ctx.restore()
    // Individual emitters give the strip a fine-grained edge at full resolution.
    ctx.fillStyle = 'rgba(255,255,255,.62)'
    for (let led = 0; led < 46; led++) ctx.fillRect(x+3+led*3.85, y+1+led*.9, 1.1, 1)
  }
})
</script>

<template><canvas ref="canvas" class="stair-art" aria-hidden="true" /></template>

<style scoped>
.stair-art { display: block; width: 100%; height: 100%; object-fit: contain; }
</style>
