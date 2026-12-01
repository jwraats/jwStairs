const palette = [
  { color: 'Amber', rgb: [128, 78, 2] },
  { color: 'Green', rgb: [12, 119, 10] },
  { color: 'Cyan', rgb: [5, 105, 124] },
  { color: 'Magenta', rgb: [120, 10, 109] },
]

export const calibrationScene = 'led_position_markers'
export const calibrationMinutes = 15

export function getStepMarkers({ step, leftLed, rightLed }) {
  const index = step - 1
  const span = rightLed - leftLed
  const direction = Math.sign(span)
  const middleLeft = leftLed + Math.round(span / 3)
  const middleRight = leftLed + Math.round(span * 2 / 3)
  return [
    { ledNr: leftLed, color: 'Red', rgb: [130, 4, 8], neighbors: [leftLed + direction, leftLed + 2 * direction] },
    { ledNr: middleLeft, ...palette[Math.floor(index / 4)], neighbors: [middleLeft - 1, middleLeft + 1] },
    { ledNr: middleRight, ...palette[index % 4], neighbors: [middleRight - 1, middleRight + 1] },
    { ledNr: rightLed, color: 'Blue', rgb: [7, 28, 140], neighbors: [rightLed - direction, rightLed - 2 * direction] },
  ]
}

export function positionMarkerFrame(steps) {
  const ledCount = Math.max(...steps.flatMap(({ leftLed, rightLed }) => [leftLed, rightLed])) + 1
  const leds = Array.from({ length: ledCount }, (_, ledNr) => ({
    ledNr, colorRed: 0, colorGreen: 0, colorBlue: 0, colorAlpha: 0,
  }))

  for (const step of steps) {
    for (const { ledNr, rgb, neighbors } of getStepMarkers(step)) {
      const [red, green, blue] = rgb
      Object.assign(leds[ledNr], { colorRed: red, colorGreen: green, colorBlue: blue })
      for (const index of neighbors) {
        Object.assign(leds[index], {
          colorRed: Math.round(red * 0.4),
          colorGreen: Math.round(green * 0.4),
          colorBlue: Math.round(blue * 0.4),
        })
      }
    }
  }

  return { orderNr: 0, waitTillNextFrame: calibrationMinutes * 60 * 1000, leds }
}
