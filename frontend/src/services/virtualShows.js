import { frameTransferMs } from './ledLight.js'
import { renderStairShow, STAIR_SHOW_DELAY_MS, stairRows, stairShowEffects, stairShows } from './stairShows.js'

export const builtInShows = [
  { id: 'rainbow', name: 'Rainbow' },
  { id: 'knightrider', name: 'Knight Rider' },
  { id: 'knightrider_green', name: 'Knight Rider Green' },
  { id: 'knightrider_blue', name: 'Knight Rider Blue' },
  { id: 'theatrechase', name: 'Theatre Chase', primary: true, secondary: true },
  { id: 'colorwipe', name: 'Color Wipe', primary: true },
  { id: 'color', name: 'Solid Color', primary: true },
  ...stairShows,
]

const scanChannels = { knightrider: 16, knightrider_green: 8, knightrider_blue: 0 }
const scanTail = 15
const channel = value => Math.max(0, Math.min(255, Number(value) || 0))
const rgb = (red, green, blue) => (channel(red) << 16) | (channel(green) << 8) | channel(blue)

function rainbowColor(position) {
  if (position < 85) return rgb(position * 3, 255 - position * 3, 0)
  if (position < 170) return rgb(255 - (position - 85) * 3, 0, (position - 85) * 3)
  return rgb(0, (position - 170) * 3, 255 - (position - 170) * 3)
}

export function builtInPlayback(show, count, primary, secondary, steps) {
  if (stairShowEffects[show]) return stairShowPlayback(show, count, steps)
  const first = Number.parseInt(primary.slice(1), 16)
  const second = Number.parseInt(secondary.slice(1), 16)
  let previousTick = -1
  let pixels
  // The controller sends a frame and only then waits, so each step lasts the delay plus the transfer.
  const scan = scanChannels[show]
  const stepMs = (scan !== undefined ? 10 : 25) + frameTransferMs(count)

  return elapsed => {
    const step = Math.floor(elapsed / stepMs)
    const tick = show === 'color' ? 0 : show === 'colorwipe' ? Math.min(step, count - 1) : step
    if (tick === previousTick) return pixels
    previousTick = tick

    pixels = new Uint32Array(count)
    if (scan !== undefined) {
      const length = count + scanTail
      const phase = tick % (length * 2)
      const descending = phase >= length
      const head = descending ? count - 1 - (phase - length) : phase
      for (let tail = 0; tail < scanTail; tail++) {
        const address = head + (descending ? tail : -tail)
        if (address >= 0 && address < count) pixels[address] = ((scanTail - tail) * 15) << scan
      }
    } else if (show === 'rainbow') {
      for (let i = 0; i < count; i++) pixels[i] = rainbowColor((tick % 255 + i) & 255)
    } else if (show === 'theatrechase') {
      for (let i = 0; i < count; i++) pixels[i] = i % 3 === tick % 3 ? first : second
    } else {
      pixels.fill(first, 0, show === 'colorwipe' ? Math.min(count, tick + 1) : count)
    }
    return pixels
  }
}

function stairShowPlayback(show, count, steps) {
  const rows = stairRows(steps, count)
  const stepMs = STAIR_SHOW_DELAY_MS + frameTransferMs(count)
  let previousTick = -1
  let pixels
  return elapsed => {
    const tick = Math.floor(elapsed / stepMs)
    if (tick !== previousTick) {
      previousTick = tick
      pixels = renderStairShow(show, rows, count, tick * stepMs / 1000)
    }
    return pixels
  }
}

export function readShowFrames(payload) {
  const frames = Array.isArray(payload) ? payload : payload?.frames
  if (!Array.isArray(frames) || !frames.length) throw new Error('This show has no animation frames.')
  if (!frames.every(frame => Number.isInteger(frame?.orderNr) &&
      Number.isInteger(frame.waitTillNextFrame) && frame.waitTillNextFrame >= 0 &&
      (frame.leds == null || Array.isArray(frame.leds)))) {
    throw new Error('Choose a scene frame JSON file with frame order numbers, delays, and LED colors.')
  }
  return [...frames].sort((a, b) => a.orderNr - b.orderNr)
}

export function scenePlayback(payload, count, repeat) {
  const frames = readShowFrames(payload)
  // Each frame is visible once its SPI transfer finishes and stays until the next one has been sent.
  const transfer = frameTransferMs(count)
  let end = 0
  const cues = frames.map(({ waitTillNextFrame, leds }) => {
    const start = end
    end += transfer + waitTillNextFrame
    return { start, leds }
  })

  function apply(pixels, leds) {
    if (leds === null) pixels.fill(0)
    for (const led of leds ?? []) {
      const address = led?.ledNr
      if (Number.isInteger(address) && address >= 0 && address < count) {
        pixels[address] = rgb(led.colorRed, led.colorGreen, led.colorBlue)
      }
    }
  }

  // Sparse frames preserve the last value of each LED, including at the loop boundary.
  const loopStart = new Uint32Array(count)
  if (repeat) for (const frame of cues) apply(loopStart, frame.leds)

  // Hold a zero-duration show briefly so its final frame can be inspected.
  const duration = end || 100
  const pixels = new Uint32Array(count)
  let cycle = -1
  let next = 0
  let published
  return elapsed => {
    if (!repeat && elapsed >= duration) return null
    const currentCycle = Math.floor(elapsed / duration)
    if (currentCycle !== cycle) {
      if (currentCycle) pixels.set(loopStart)
      else pixels.fill(0)
      next = 0
      cycle = currentCycle
      published = undefined
    }
    const withinCycle = elapsed % duration
    while (next < cues.length && cues[next].start <= withinCycle) {
      apply(pixels, cues[next++].leds)
      published = undefined
    }
    return published ??= pixels.slice()
  }
}
