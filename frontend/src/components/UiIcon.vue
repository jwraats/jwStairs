<script setup>
defineProps({ name: { type: String, required: true }, size: { type: Number, default: 20 } })

const paths = {
  stairs: 'M3 19h5v-5h5V9h5V4h3 M3 14h2 M8 9h2 M13 4h2',
  waves: 'M2 12h3l3-7 4 14 4-12 3 5h3',
  scenes: 'M3 8l9-5 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  layout: 'M3 4h7v7H3z M14 4h7v4h-7z M3 15h7v5H3z M14 12h7v8h-7z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z',
  display: 'M3 4h18v13H3z M8 21h8m-4-4v4',
  chevron: 'm6 9 6 6 6-6',
  arrow: 'M6 17 18 5 M7 5h11v11',
  play: 'm8 5 11 7-11 7z',
  power: 'M12 2v9 M7 5a8.2 8.2 0 1 0 10 0',
  settings: 'M3 7h8m4 0h6M3 17h3m4 0h11 M13 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M8 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  library: 'M3 4h6v16H3z M13 5l5-1 3 15-5 1z',
  edit: 'm4 16 11-11 4 4L8 20l-5 1z M13 7l4 4',
  trash: 'M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14 M10 10v6m4-6v6',
  refresh: 'M20 8a8 8 0 1 0 0 8 M20 3v5h-5',
  expand: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
  collapse: 'M9 4v5H4 M20 9h-5V4 M15 20v-5h5 M4 15h5v5',
}
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
</template>
