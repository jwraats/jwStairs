import exampleStaircase from '../data/example-staircase.json' with { type: 'json' }
import { getStepMarkers } from './ledPositionMarkers.js'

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

export function hasLength(step) {
  return axes.some(axis => step.left[axis] !== step.right[axis])
}

export function expandLeds(steps) {
  return steps.flatMap(step => {
    const firstLed = Math.min(step.leftLed, step.rightLed)
    const count = Math.abs(step.rightLed - step.leftLed) + 1
    return Array.from({ length: count }, (_, index) => positionForLed(step, firstLed + index))
  }).sort((a, b) => a.ledNr - b.ledNr)
}

export function positionForLed(step, ledNr) {
  const fraction = (ledNr - step.leftLed) / (step.rightLed - step.leftLed)
  const position = { ledNr, step: step.step }
  for (const axis of axes) {
    const distance = step.right[axis] - step.left[axis]
    position[axis] = Number((step.left[axis] + fraction * distance).toFixed(5))
  }
  return position
}

export function supportsPositionMarkers(steps) {
  return steps.length <= 16 && steps.every(({ leftLed, rightLed }) => Math.abs(leftLed - rightLed) >= 9)
}

export function geometryLayout(steps, unit) {
  return { version: 1, coordinateSystem: { unit }, steps }
}

export function exportLayout(steps, photos, unit = 'cm') {
  const withMarkers = supportsPositionMarkers(steps)
  return {
    version: 1,
    coordinateSystem: {
      ...coordinateSystem,
      unit,
      ...(unit === RELATIVE_UNIT && { unitDefinition: exampleStaircase.coordinateSystem.unitDefinition }),
    },
    placement: 'LEDs are equally spaced along each straight strip between its physical endpoints.',
    verification: 'A step with verified=false has estimated or unverified coordinates.',
    ledCount: steps.reduce((count, step) => count + Math.abs(step.rightLed - step.leftLed) + 1, 0),
    steps: steps.map(step => ({
      ...step,
      ...(withMarkers && {
        markers: getStepMarkers(step).map(({ ledNr, color }) => ({ ledNr, color })),
      }),
    })),
    leds: expandLeds(steps),
    photoCoordinates: 'Normalized image positions from the top left. u increases right, v increases down.',
    photos: photos.map(({ fileName, marks }) => ({ fileName, marks })),
  }
}

export function importLayout(layout, expectedSteps) {
  const unit = layout?.coordinateSystem?.unit
  if (layout?.version !== 1 || !['cm', RELATIVE_UNIT].includes(unit) ||
      !Array.isArray(layout.steps) || !layout.steps.length) {
    throw new Error('Choose a version 1 JW Stairs layout with positions in cm or bottom-strip spans.')
  }
  if (expectedSteps && layout.steps.length !== expectedSteps.length) {
    throw new Error('The layout has a different number of steps than the current wiring.')
  }

  const steps = layout.steps.map((step, index) => {
    const stepNumber = index + 1
    const { leftLed, rightLed } = step ?? {}
    if (step?.step !== stepNumber || leftLed === rightLed ||
        ![leftLed, rightLed].every(address => Number.isInteger(address) && address >= 0 && address < 2147483647)) {
      throw new Error(`Step ${stepNumber} needs two distinct LED addresses.`)
    }
    if (expectedSteps && (leftLed !== expectedSteps[index].leftLed || rightLed !== expectedSteps[index].rightLed)) {
      throw new Error(`Step ${stepNumber} does not match the current LED wiring.`)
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

  let nextAddress = 0
  const ranges = steps.map(({ leftLed, rightLed }) => [Math.min(leftLed, rightLed), Math.max(leftLed, rightLed)])
    .sort(([a], [b]) => a - b)
  for (const [start, end] of ranges) {
    if (start !== nextAddress) throw new Error('The ranges must cover each address without gaps or overlaps, starting at LED 0.')
    nextAddress = end + 1
  }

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
