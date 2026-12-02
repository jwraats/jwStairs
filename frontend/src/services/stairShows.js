// Step-aware light shows. JW.Stairs/Leds/StairShows.cs renders the same formulas on the controller,
// so a change here must be made there too.
//
// Each show colors one LED from its step (0 is the bottom), the step count, its position across the
// step (0 is the left end, 1 the right end), its address, and the show time in seconds.

const TAU = Math.PI * 2
const clamp01 = value => Math.min(1, Math.max(0, value))
const fract = value => value - Math.floor(value)
const toByte = value => Math.round(clamp01(value) * 255)
const pack = (red, green, blue) => (toByte(red) << 16) | (toByte(green) << 8) | toByte(blue)

// Integer hash shared with the controller, so random sparks and stars land on the same LEDs.
function hash(a, b) {
  let x = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) >>> 0
  x = Math.imul((x >>> 16) ^ x, 0x45d9f3b) >>> 0
  x = Math.imul((x >>> 16) ^ x, 0x45d9f3b) >>> 0
  return (((x >>> 16) ^ x) >>> 0) / 4294967296
}

function hsv(hue, saturation, value) {
  const h = fract(hue) * 6
  const sector = Math.floor(h)
  const f = h - sector
  const p = value * (1 - saturation)
  const q = value * (1 - saturation * f)
  const t = value * (1 - saturation * (1 - f))
  return [[value, t, p], [q, value, p], [p, value, t], [p, q, value], [t, p, value], [value, p, q]][sector]
}

// Steps sit about 0.15 step widths apart along the stairs, which keeps circles round on the treads.
const STEP_SPACING = 0.15

function aurora(step, steps, across, _led, time) {
  const x = across + step * 0.15
  const curtain = 0.5 + 0.5 * Math.sin(x * 6.3 + time * 0.7 + Math.sin(time * 0.3 + step * 0.5) * 2)
  const band = 0.5 + 0.5 * Math.sin(x * 2.1 - time * 0.4 + step * 0.35)
  const value = curtain * curtain * (0.3 + 0.7 * band) * 0.85
  const hue = 0.36 + 0.42 * (0.5 + 0.5 * Math.sin(time * 0.15 + step * 0.22 + across * 1.5))
  return hsv(hue, 0.85, value)
}

const ROCKET_EVERY = 0.9
const ROCKET_RISE = 0.8
const BURST_LIFE = 1.6
const BURST_STEP_SPACING = 0.08

function fireworks(step, steps, across, led, time) {
  let red = 0
  let green = 0
  let blue = 0
  const top = Math.max(1, steps - 1)
  const newest = Math.floor(time / ROCKET_EVERY)
  for (let rocket = Math.max(0, newest - 3); rocket <= newest; rocket++) {
    const age = time - rocket * ROCKET_EVERY
    const column = 0.2 + 0.6 * hash(rocket, 1)
    const target = Math.round(top * (0.45 + 0.55 * hash(rocket, 2)))
    if (age < ROCKET_RISE) {
      // A warm spark climbs to its step and leaves a short fading trail.
      const height = target * age / ROCKET_RISE
      const behind = height - step
      if (behind >= -0.5 && behind < 2.5 && Math.abs(across - column) < 0.025) {
        const glow = behind < 0.5 ? 1 : 0.5 * (1 - (behind - 0.5) / 2)
        red += glow
        green += glow * 0.75
        blue += glow * 0.35
      }
      continue
    }

    const burst = age - ROCKET_RISE
    if (burst >= BURST_LIFE) continue
    const hue = hash(rocket, 3)
    const life = burst / BURST_LIFE
    // Sparks race out fast and slow down. Steps are packed closer so a burst spans several steps.
    const radius = 0.45 * (1 - (1 - life) ** 2)
    const distance = Math.hypot(across - column, (step - target) * BURST_STEP_SPACING)
    const ring = Math.exp(-(((distance - radius) / 0.06) ** 2)) + (distance < radius ? 0.2 : 0)
    const fade = (1 - life) ** 1.5
    const twinkle = 0.55 + 0.45 * hash(led, Math.floor(time * 20))
    const flash = burst < 0.08 && step === target ? 0.6 * (1 - burst / 0.08) : 0
    const [r, g, b] = hsv(hue + distance * 0.6, 0.8, 1.3 * ring * fade * twinkle)
    red += r + flash
    green += g + flash
    blue += b + flash
  }
  return [red, green, blue]
}

function ocean(step, steps, across, led, time) {
  const height = step / Math.max(1, steps - 1)
  // Crests move from the top step toward the bottom while bending across each tread.
  const swell = Math.sin(TAU * (height * 1.5 + time * 0.35) + Math.sin(across * 3 + time) * 0.6)
  const depth = (swell + 1) / 2
  const foam = clamp01((swell - 0.8) / 0.2) ** 2 * (0.6 + 0.4 * hash(led, Math.floor(time * 12)))
  return [
    0.02 * (1 - depth) + foam * 0.9,
    0.08 + 0.4 * depth + foam * 0.9,
    0.25 + 0.4 * depth + foam * 0.9,
  ]
}

function equalizer(step, steps, across, _led, time) {
  // Each step is a bar that grows from the middle, with a shared kick on every beat at 120 BPM.
  const beat = Math.exp(-fract(time * 2) * 4)
  const wobble = Math.abs(Math.sin(time * (2 + hash(step, 4) * 3) + hash(step, 5) * 6))
  const level = clamp01(0.1 + 0.55 * wobble * (0.65 + 0.35 * Math.sin(time * 0.9 + step * 0.7)) + 0.35 * beat)
  const offset = Math.abs(across - 0.5) * 2
  if (Math.abs(offset - level) < 0.035) return [0.9, 0.9, 0.9]
  if (offset > level) return [0, 0, 0]
  return hsv(0.33 * (1 - offset), 1, 0.85)
}

function rainbowStairs(step, steps, across, _led, time) {
  // Every step holds one color while the colors climb, and a glint sweeps across each step in turn.
  const hue = fract((step - time * 2) / Math.max(steps, 7))
  const glintCenter = fract(time * 0.6 - step * 0.06) * 1.6 - 0.3
  const glint = Math.exp(-(((across - glintCenter) / 0.06) ** 2))
  const [r, g, b] = hsv(hue, 1, 0.7)
  return [r + glint * (1 - r), g + glint * (1 - g), b + glint * (1 - b)]
}

const METEOR_EVERY = 4
const METEOR_LIFE = 1.2
const METEOR_DROP = 0.35

function starryNight(step, steps, across, led, time) {
  const height = step / Math.max(1, steps - 1)
  let red = 0.004
  let green = 0.01 + 0.015 * (1 - height)
  let blue = 0.06 + 0.04 * (1 - height)
  if (hash(led, 6) < 0.12) {
    const sparkle = (0.5 + 0.5 * Math.sin(time * (1 + 2 * hash(led, 7)) + hash(led, 8) * TAU)) ** 3
    const warmth = hash(led, 9)
    red += sparkle * (0.6 + 0.3 * warmth)
    green += sparkle * 0.7
    blue += sparkle * (0.9 - 0.3 * warmth)
  }

  // A shooting star crosses the stairs diagonally from an upper step every few seconds.
  const meteor = Math.floor(time / METEOR_EVERY)
  const age = time - meteor * METEOR_EVERY
  if (age < METEOR_LIFE) {
    const direction = hash(meteor, 10) < 0.5 ? -1 : 1
    const progress = age / METEOR_LIFE
    const startAcross = direction > 0 ? 0.05 : 0.95
    const headAcross = startAcross + direction * progress * 0.9
    const headHeight = (steps - 1) * (1 - progress * METEOR_DROP) * STEP_SPACING
    // Measure along the trail behind the head: 0 at the head and 1 at the end of the tail.
    const dirX = direction * 0.9
    const dirY = -(steps - 1) * METEOR_DROP * STEP_SPACING
    const length = Math.hypot(dirX, dirY)
    const dx = across - headAcross
    const dy = step * STEP_SPACING - headHeight
    const along = -(dx * dirX + dy * dirY) / length / 0.5
    const aside = Math.abs(dx * dirY - dy * dirX) / length
    if (along >= -0.04 && along <= 1 && aside < 0.05) {
      const glow = 1.4 * (1 - Math.max(0, along)) ** 2 * (1 - progress * 0.4)
      red += glow
      green += glow
      blue += glow * 0.85
    }
  }
  return [red, green, blue]
}

export const stairShowEffects = {
  aurora,
  fireworks,
  ocean,
  equalizer,
  rainbow_stairs: rainbowStairs,
  starry_night: starryNight,
}

export const stairShows = [
  { id: 'aurora', name: 'Aurora' },
  { id: 'fireworks', name: 'Fireworks' },
  { id: 'ocean', name: 'Ocean Waves' },
  { id: 'equalizer', name: 'Equalizer' },
  { id: 'rainbow_stairs', name: 'Rainbow Stairs' },
  { id: 'starry_night', name: 'Starry Night' },
]

/** Milliseconds the controller waits between stair show frames, on top of the SPI transfer. */
export const STAIR_SHOW_DELAY_MS = 15

/**
 * Returns the LEDs of each step from left to right. Without a layout the strip counts as one step,
 * matching the controller before a layout has been saved.
 */
export function stairRows(steps, count) {
  const usable = steps?.filter(step => Number.isInteger(step?.leftLed) && Number.isInteger(step?.rightLed) &&
    step.leftLed !== step.rightLed && step.leftLed >= 0 && step.rightLed >= 0 &&
    step.leftLed < count && step.rightLed < count)
  const rows = usable?.length === steps?.length && usable.length ? usable : [{ leftLed: 0, rightLed: count - 1 }]
  return rows.map(({ leftLed, rightLed }) => {
    const direction = Math.sign(rightLed - leftLed) || 1
    return Array.from({ length: Math.abs(rightLed - leftLed) + 1 }, (_, i) => leftLed + i * direction)
  })
}

/** Renders one frame of a stair show into a 0xRRGGBB pixel array. */
export function renderStairShow(show, rows, count, seconds, pixels = new Uint32Array(count)) {
  const effect = stairShowEffects[show]
  pixels.fill(0)
  rows.forEach((leds, step) => {
    const last = Math.max(1, leds.length - 1)
    leds.forEach((led, index) => {
      const [red, green, blue] = effect(step, rows.length, index / last, led, seconds)
      pixels[led] = pack(red, green, blue)
    })
  })
  return pixels
}
