<script setup>
import { useId } from 'vue'

defineProps(['treads'])
const surface = useId()
const front = useId()
</script>

<template>
  <g class="treads" aria-hidden="true">
    <defs>
      <linearGradient :id="surface" x2="95%" y2="100%">
        <stop stop-color="#42485e" />
        <stop offset=".46" stop-color="#272b40" />
        <stop offset="1" stop-color="#1b2134" />
      </linearGradient>
      <linearGradient :id="front" x2="0%" y2="100%">
        <stop stop-color="#303749" />
        <stop offset="1" stop-color="#101525" />
      </linearGradient>
    </defs>
    <g v-for="tread in treads" :key="tread.number">
      <polygon v-for="face in tread.faces" :key="face.kind" :points="face.points.map(point => point.join(',')).join(' ')"
        :class="face.kind"
        :fill="face.kind === 'tread' ? `url(#${surface})` : face.kind === 'riser' ? `url(#${front})` : '#222a3c'" />
    </g>
  </g>
</template>

<style scoped>
.treads { pointer-events: none; }
polygon { stroke: #8991b04a; stroke-width: .65; stroke-linejoin: round; }
.tread { stroke: #a4abc660; }
.riser { stroke: #060910; }
</style>
