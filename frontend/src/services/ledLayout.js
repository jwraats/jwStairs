import exampleStaircase from '../data/example-staircase.json' with { type: 'json' }
import { getStepMarkers } from './ledPositionMarkers.js'

const edges = exampleStaircase.steps.map(({ leftLed, rightLed }) => [leftLed, rightLed])

export const axes = ['x', 'y', 'z']
export const sides = ['left', 'right']
export const RELATIVE_UNIT = 'bottom_step_led_span'
export { exampleStaircase }
const coordinateSystem = {
  origin: 'Physical left LED of step 1',
  x: 'Toward the right when standing at the bottom looking up the first flight',
  y: 'Away from the bottom along the first flight',
  z: 'Upward',
}

export function starterSteps() {
  return edges.map(([leftLed, rightLed], index) => {
    const position = { x: 0, y: index * 24, z: index * 18 }
    return {
      step: index + 1,
      leftLed,
      rightLed,
      left: position,
      right: { ...position, x: Math.round(Math.abs(rightLed - leftLed) * 100 / 60) },
      verified: false,
    }
  })
}

export function hasLength(step) {
  return axes.some(axis => step.left[axis] !== step.right[axis])
}

export function expandLeds(steps) {
  return steps.flatMap(step => {
    const intervals = Math.abs(step.rightLed - step.leftLed)
    const firstLed = Math.min(step.leftLed, step.rightLed)
    return Array.from({ length: intervals + 1 }, (_, index) => {
      const ledNr = firstLed + index
      const fraction = Math.abs(ledNr - step.leftLed) / intervals
      const led = { ledNr, step: step.step }
      for (const axis of axes) {
        const distance = step.right[axis] - step.left[axis]
        led[axis] = Number((step.left[axis] + fraction * distance).toFixed(5))
      }
      return led
    })
  })
}

export function exportLayout(steps, photos, unit = 'cm') {
  return {
    version: 1,
    coordinateSystem: {
      ...coordinateSystem,
      unit,
      ...(unit === RELATIVE_UNIT && { unitDefinition: exampleStaircase.coordinateSystem.unitDefinition }),
    },
    placement: 'LEDs are equally spaced along each straight strip between its physical endpoints.',
    verification: 'A step with verified=false has estimated or unverified coordinates.',
    ledCount: edges.at(-1)[1] + 1,
    steps: steps.map(step => ({
      ...step,
      markers: getStepMarkers(step).map(({ ledNr, color }) => ({ ledNr, color })),
    })),
    leds: expandLeds(steps),
    photoCoordinates: 'Normalized image positions from the top left. u increases right, v increases down.',
    photos: photos.map(({ fileName, marks }) => ({ fileName, marks })),
  }
}

export function importLayout(layout) {
  const unit = layout?.coordinateSystem?.unit
  if (layout?.version !== 1 || !['cm', RELATIVE_UNIT].includes(unit) ||
      !Array.isArray(layout.steps) || layout.steps.length !== edges.length) {
    throw new Error('Choose a version 1 JW Stairs layout with 14 steps and coordinates in cm or bottom-strip spans.')
  }

  const steps = edges.map(([leftLed, rightLed], index) => {
    const stepNumber = index + 1
    const step = layout.steps[index]
    if (step?.step !== stepNumber || step.leftLed !== leftLed || step.rightLed !== rightLed) {
      throw new Error(`Step ${stepNumber} does not match the documented LED wiring.`)
    }

    const result = { step: stepNumber, leftLed, rightLed, verified: step.verified === true }
    for (const side of sides) {
      const point = step[side]
      if (!axes.every(axis => Number.isFinite(point?.[axis]) && Math.abs(point[axis]) <= 100000)) {
        throw new Error(`Step ${stepNumber} needs finite X, Y, and Z coordinates.`)
      }
      result[side] = { x: point.x, y: point.y, z: point.z }
    }

    if (stepNumber === 1 && axes.some(axis => result.left[axis] !== 0)) {
      throw new Error('The left LED of step 1 must stay at the origin (0, 0, 0).')
    }
    if (!hasLength(result)) {
      throw new Error(`Step ${stepNumber} needs two distinct endpoints.`)
    }
    return result
  })

  if (unit === RELATIVE_UNIT && Math.abs(Math.hypot(...Object.values(steps[0].right)) - 1) > 0.001) {
    throw new Error('A relative layout must use one bottom-strip span for step 1.')
  }

  return { steps, unit }
}

export function scaleLayoutToCm(steps, measuredSpan) {
  const { left, right } = steps[0]
  const modelSpan = Math.hypot(...axes.map(axis => right[axis] - left[axis]))
  const scale = measuredSpan / modelSpan
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error('Enter a positive bottom-strip measurement and check the endpoints on step 1.')
  }

  const scaled = steps.map(step => ({
    ...step,
    left: Object.fromEntries(axes.map(axis => [axis, step.left[axis] * scale])),
    right: Object.fromEntries(axes.map(axis => [axis, step.right[axis] * scale])),
    verified: false,
  }))
  if (scaled.some(step => !hasLength(step) || sides.some(side => axes.some(axis => Math.abs(step[side][axis]) > 100000)))) {
    throw new Error('The measured span puts one or more endpoints outside the supported coordinate range.')
  }
  return scaled
}
