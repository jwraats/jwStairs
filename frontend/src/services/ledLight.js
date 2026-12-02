// Models how the physical WS2812B strip behaves so the browser preview matches the stairs.

// The backend drives the strip over SPI at 2.4 MHz with 3 SPI bits per data bit (BitmapImageNeo3),
// so each LED costs 24 * 3 bits and every frame ends with 120 zero bytes to latch the colors.
const SPI_BITS_PER_MS = 2400
const SPI_BITS_PER_LED = 24 * 3
const RESET_BITS = 120 * 8

/** Milliseconds the controller spends sending one frame before it starts waiting for the next. */
export function frameTransferMs(ledCount) {
  return (Math.max(0, ledCount) * SPI_BITS_PER_LED + RESET_BITS) / SPI_BITS_PER_MS
}

// A WS2812B channel emits light linearly with its PWM duty cycle, while a screen applies the sRGB
// curve. Without this correction a value like 15/255 renders almost black even though the real
// LED glows clearly, so dim fades and tails looked switched off in the simulator.
const DISPLAY_GAMMA = 1 / 2.2
const displayLevels = Uint8Array.from({ length: 256 }, (_, value) =>
  Math.round(255 * (value / 255) ** DISPLAY_GAMMA))

/** Converts a 0xRRGGBB value sent to the strip into the screen color that emits the same light. */
export function displayColor(rgb) {
  const red = displayLevels[(rgb >> 16) & 255]
  const green = displayLevels[(rgb >> 8) & 255]
  const blue = displayLevels[rgb & 255]
  return `#${((red << 16) | (green << 8) | blue).toString(16).padStart(6, '0')}`
}
