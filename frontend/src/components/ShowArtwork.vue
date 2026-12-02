<script setup>
import { onMounted, ref, watch } from 'vue'

const props = defineProps({ show: String })
const canvas = ref(null)
const palettes = {
  rainbow: [304, 255, 202, 158, 53],
  knightrider: [343, 358, 377],
  knightrider_green: [180, 151, 110],
  knightrider_blue: [264, 221, 193],
  theatrechase: [284, 308, 339],
  colorwipe: [210, 188, 160],
  color: [15, 30, 47],
  aurora: [150, 175, 280],
  fireworks: [8, 45, 320, 200],
  ocean: [215, 195, 185],
  equalizer: [125, 75, 0],
  rainbow_stairs: [0, 60, 130, 220, 290],
  starry_night: [235, 245, 55],
}

function draw() {
  const ctx = canvas.value?.getContext('2d')
  if (!ctx) return
  const colors = palettes[props.show] || [244, 267, 300]
  const width = 520
  const height = 150
  const field = ctx.createLinearGradient(0, 0, width, height)
  field.addColorStop(0, `hsl(${colors[0]} 42% 12%)`)
  field.addColorStop(.72, `hsl(${colors[1]} 45% 16%)`)
  field.addColorStop(1, '#111321')
  ctx.fillStyle = field
  ctx.fillRect(0, 0, width, height)

  // Each thumbnail samples an LED matrix. The luminous band describes the effect.
  for (let row = 0; row < 18; row++) {
    for (let col = 0; col < 66; col++) {
      const t = col / 65
      const x = col * 8.3 - 6
      const y = row * 8.6
      let band = 8.5 + 4.7 * Math.sin(t * 7.5 + .55) - t * 1.5
      if (props.show.startsWith('knightrider')) band = 14 - 11 * t + 2 * Math.sin(t * 8)
      if (props.show === 'theatrechase') band = 8 + Math.sin(t * 13) * 4
      if (props.show === 'colorwipe') band = 17 - t * 17
      if (props.show === 'color') band = 9 + Math.cos(t * 5) * 1.5
      const distance = Math.abs(row - band)
      const glow = Math.exp(-distance * distance / 9)
      const ripple = props.show === 'theatrechase' ? .35 + .65 * Math.abs(Math.sin(col * .38)) : 1
      const pos = t * (colors.length - 1)
      const lo = Math.floor(pos)
      const hue = colors[lo] + ((colors[lo+1] ?? colors[lo]) - colors[lo]) * (pos-lo)
      const light = 16 + glow * 59 * ripple
      ctx.fillStyle = `hsl(${hue} 90% ${light}%)`
      ctx.beginPath()
      ctx.arc(x, y, 1.45 + glow * 1.35, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

onMounted(draw)
watch(() => props.show, draw)
</script>

<template><canvas ref="canvas" width="520" height="150" aria-hidden="true" /></template>

<style scoped>
canvas { width: 100%; height: 78px; object-fit: cover; display: block; }
</style>
