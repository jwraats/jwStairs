<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useShowsStore } from '@/stores/shows'
import { builtInShows } from '@/services/virtualShows'
import StaircaseArtwork from '@/components/StaircaseArtwork.vue'
import ShowArtwork from '@/components/ShowArtwork.vue'
import UiIcon from '@/components/UiIcon.vue'

const store = useShowsStore()
const router = useRouter()
const colors = ref([
  { id: 'primary', label: 'Primary color', value: '#FF0000' },
  { id: 'secondary', label: 'Secondary color', value: '#000000' },
])
const percentage = ref(100)
const repeat = ref(false)
const controlsOpen = ref(false)
const colorOrder = ref('RGB')
const colorOrders = ['RGB', 'RBG', 'GRB', 'GBR', 'BRG', 'BGR']
const presets = new Map(builtInShows.map(show => [show.id, show]))
const shows = computed(() => {
  if (store.unavailable) return builtInShows.map(show => show.id)
  return [...builtInShows.filter(show => store.shows.includes(show.id)).map(show => show.id),
    ...store.shows.filter(show => !presets.has(show))]
})

function play(show) {
  if (store.unavailable) {
    router.push({ path: '/led-layout', query: { preview: show }, hash: '#simulation-title' })
    return
  }
  const options = { percentage: percentage.value, repeat: repeat.value, colorOrder: colorOrder.value }
  if (presets.get(show)?.primary) options.color = colors.value[0].value.slice(1)
  if (presets.get(show)?.secondary) options.blankColor = colors.value[1].value.slice(1)
  store.playAnimation(show, options)
}

onMounted(store.fetchShows)
</script>

<template>
  <div class="animations-view">
    <section class="studio-banner" aria-labelledby="studio-title">
      <div class="banner-art"><StaircaseArtwork /></div>
      <div class="banner-copy">
        <span class="overline"><span class="signal" aria-hidden="true"><i/><i/><i/><i/></span> LED controller</span>
        <h1 id="studio-title">Animation studio</h1>
        <p>Choose a show and fine-tune your staircase lighting.</p>
        <RouterLink class="sim-link" to="/led-layout#simulation-title">Open simulator <UiIcon name="arrow" :size="15" /></RouterLink>
      </div>
    </section>

    <div class="studio-grid">
      <section class="shows-panel" aria-labelledby="shows-title">
        <div class="section-heading">
          <h2 id="shows-title" class="heading-icon"><UiIcon name="library" />Available shows</h2>
          <span v-if="!store.loading" class="count">{{ shows.length }} {{ shows.length === 1 ? 'show' : 'shows' }}</span>
        </div>
        <p v-if="store.error" class="error" role="alert">Couldn’t send the command. {{ store.error }}</p>
        <p v-if="store.unavailable" class="offline" role="status">
          Controller offline. Select a show to preview it.
          <button @click="store.fetchShows" :disabled="store.loading"><UiIcon name="refresh" :size="14" />Retry</button>
        </p>
        <p v-if="store.loading" class="loading" role="status">Loading shows…</p>
        <p v-else-if="!shows.length" class="empty-state">No shows available on this controller.</p>
        <div v-else class="shows-grid">
          <button v-for="show in shows" :key="show" class="show-card"
            :class="{ active: !store.unavailable && store.currentShow === show }"
            :aria-current="!store.unavailable && store.currentShow === show ? 'true' : undefined"
            :disabled="store.sending" @click="play(show)">
            <ShowArtwork :show="show" />
            <span class="card-info">
              <span class="show-name">{{ presets.get(show)?.name || show }}</span>
              <span class="play-icon"><UiIcon :name="store.unavailable ? 'arrow' : 'play'" :size="15" /></span>
            </span>
          </button>
        </div>
      </section>

      <section class="controls-panel surface" aria-labelledby="controls-title">
        <div class="controls-heading">
          <h2 id="controls-title" class="heading-icon"><UiIcon name="settings" />Animation controls</h2>
          <button class="controls-toggle" aria-labelledby="controls-title" aria-controls="playback-settings"
            :aria-expanded="controlsOpen" @click="controlsOpen = !controlsOpen">
            <UiIcon name="chevron" :size="18" />
          </button>
        </div>
        <div id="playback-settings" class="controls-body" :class="{ expanded: controlsOpen }">
          <div class="speed-field">
            <div class="field-line">
              <label for="animation-speed">Animation speed</label>
              <output for="animation-speed">{{ percentage }}%</output>
            </div>
            <input id="animation-speed" v-model.number="percentage" class="slider" type="range" min="1" max="100" />
          </div>
          <div class="color-fields">
            <div v-for="field in colors" :key="field.id">
              <label :for="field.id" :title="field.id === 'secondary' ? 'Used by Theatre Chase' : undefined">{{ field.label }}</label>
              <div class="color-field">
                <span class="swatch" :style="{ backgroundColor: field.value }"></span>
                <span>{{ field.value.toUpperCase() }}</span>
                <input :id="field.id" v-model="field.value" type="color" />
              </div>
            </div>
          </div>
          <div class="order-field">
            <label for="color-order">Color order</label>
            <select id="color-order" v-model="colorOrder" class="select-input">
              <option v-for="order in colorOrders" :key="order" :value="order">{{ order }}</option>
            </select>
          </div>
          <label class="repeat-field">
            Repeat animation <input v-model="repeat" type="checkbox" class="switch" />
          </label>
          <button class="btn btn-danger" :disabled="store.sending"
            @click="store.playAnimation('color', { color: '000000', percentage: 100 })">
            <UiIcon name="power" :size="17" />Turn off LEDs
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.studio-banner { isolation: isolate; position: relative; overflow: hidden; display: flex; align-items: center; min-height: 239px; border-radius: 17px; background: radial-gradient(ellipse at 71% 75%,#1d3344,transparent 42%), radial-gradient(ellipse at 86% 22%,#332c50,transparent 50%),#141524; color: #fff; }
.banner-art { position: absolute; z-index: -1; inset: 0 0 0 43%; background-image: radial-gradient(#8b90b22b .8px,transparent 1px); background-size: 15px 15px; mask-image: linear-gradient(90deg,transparent,#000 12%); }
.banner-copy { padding: clamp(1.5rem,3.8vw,3rem); }
.overline { display: flex; gap: .55rem; align-items: center; color: #d3cbf2; font: 600 .68rem var(--mono); letter-spacing: .14em; text-transform: uppercase; }
.signal { display: inline-flex; align-items: center; gap: 2px; height: 14px; }
.signal i { width: 2px; background: #bda5ff; height: 5px; }
.signal i:nth-child(2) { height: 12px; }
.signal i:nth-child(3) { height: 8px; }
.banner-copy h1 { margin: .55rem 0 .45rem; line-height: 1.07; font-size: clamp(2.4rem,4.3vw,3.85rem); font-weight: 610; }
.banner-copy p { color: #d1d1e0; font-size: .97rem; }
.sim-link { display: inline-flex; gap: .65rem; align-items: center; padding: .5rem .85rem; margin-top: 1.15rem; min-height: 38px; border: 1px solid #ffffff3d; background: #ffffff0a; border-radius: 7px; color: #eeebfc; font-size: .83rem; font-weight: 550; }
.sim-link:hover { background: #ffffff18; }
.studio-grid { display: grid; grid-template-columns: minmax(0,1fr) minmax(277px,30%); align-items: start; gap: clamp(1.1rem,2.4vw,2rem); margin-top: clamp(1.25rem,2.5vw,2rem); }
.shows-panel .section-heading { min-height: 32px; margin-bottom: .95rem; }
.count { font: .74rem var(--mono); color: var(--muted); }
.shows-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: .85rem; }
.show-card { text-align: left; padding: 0; min-width: 0; overflow: hidden; background: var(--surface); border: 1px solid var(--line); border-radius: 11px; }
.show-card:hover, .show-card.active { border-color: var(--accent); box-shadow: 0 2px 8px #2c184b15; }
.card-info { display: flex; align-items: center; justify-content: space-between; gap: .35rem; padding: .7rem .75rem; min-height: 51px; }
.show-name { font-size: .875rem; font-weight: 640; letter-spacing: -.02em; overflow-wrap: anywhere; }
.play-icon { flex-shrink: 0; display: grid; place-items: center; height: 24px; width: 24px; border-radius: 50%; background: var(--well); color: var(--muted); }
.show-card:hover .play-icon, .show-card.active .play-icon { background: var(--tint); color: var(--accent); }
.offline { display: flex; align-items: center; justify-content: space-between; gap: .5rem; color: var(--muted); font-size: .81rem; margin: -.25rem 0 .75rem; }
.offline button { border: 0; background: transparent; color: var(--accent); font-weight: 600; display: inline-flex; align-items: center; gap: .3rem; min-height: 30px; }
.controls-body { display: grid; gap: 1rem; margin-top: 1.15rem; }
.controls-toggle { display: none; }
.controls-panel h2 { font-size: 1.08rem; margin-bottom: .2rem; }
.controls-panel label { font-size: .82rem; font-weight: 570; }
.field-line, .repeat-field { display: flex; justify-content: space-between; align-items: center; }
output { font: 600 .75rem var(--mono); border-radius: 4px; background: var(--tint); color: var(--accent); padding: .2rem .4rem; }
.slider { width: 100%; margin: .35rem 0 0; min-height: 26px; cursor: pointer; }
.color-fields { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .6rem; }
.color-field, .select-input { width: 100%; margin-top: .35rem; }
.color-field { position: relative; display: flex; gap: .45rem; align-items: center; min-height: 42px; padding: .45rem .55rem; border: 1px solid var(--field-line); border-radius: 7px; font: .76rem var(--mono); }
.color-field .swatch { width: 18px; height: 18px; border: 1px solid #80808070; border-radius: 5px; }
.color-field input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.color-field:focus-within { outline: 3px solid var(--spectrum-focus-indicator-color); }
.repeat-field { min-height: 44px; cursor: pointer; }
.switch { appearance: none; width: 35px; height: 21px; padding: 3px; margin: 0; border: 0; border-radius: 15px; background: var(--spectrum-gray-500); cursor: pointer; }
.switch::before { content: ''; display: block; width: 15px; height: 15px; border-radius: 50%; background: white; }
.switch:checked { background: var(--accent); }
.switch:checked::before { transform: translateX(14px); }
.btn-danger { width: 100%; }
@media (max-width: 1030px) { .shows-grid { grid-template-columns: repeat(2,minmax(0,1fr)); } }
@media (max-width: 760px) {
  .studio-grid { grid-template-columns: minmax(0,1fr); }
  .banner-copy { width: 64%; }
  .banner-art { left: 45%; right: -8%; }
  .controls-panel { order: -1; padding-block: .4rem; }
  .controls-heading { position: relative; display: flex; align-items: center; min-height: 44px; }
  .controls-heading h2 { margin: 0; }
  .controls-toggle { display: flex; align-items: center; justify-content: flex-end; color: var(--muted); position: absolute; inset: 0; width: 100%; background: transparent; border: 0; }
  .controls-toggle[aria-expanded=true] svg { transform: rotate(180deg); }
  .controls-body { display: none; }
  .controls-body.expanded { display: grid; margin: .6rem 0; }
  .offline button, .sim-link, .color-field { min-height: 44px; }
}
@media (max-width: 500px) {
  .studio-banner { min-height: 275px; align-items: flex-start; }
  .banner-copy { padding: 1.25rem; width: 100%; }
  .banner-copy h1 { font-size: 2.45rem; }
  .banner-copy p { max-width: 24ch; font-size: .87rem; }
  .banner-art { inset: auto -12% -2% 25%; height: 53%; }
  .sim-link { margin-top: .85rem; }
  .shows-grid { gap: .65rem; }
  .card-info { padding: .55rem; }
}
</style>
