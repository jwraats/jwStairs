import { addFrame, createScene, getFrame, getFramePreviews, getScenes, playAnimation } from './api'
import { calibrationScene, positionMarkerFrame } from './ledPositionMarkers'

function sameFrame(saved, expected) {
  const pixels = new Map(saved.leds.map(led => [led.ledNr, led]))
  return saved.waitTillNextFrame === expected.waitTillNextFrame &&
    saved.leds.length === expected.leds.length &&
    expected.leds.every(led => Object.entries(led).every(([key, value]) => pixels.get(led.ledNr)?.[key] === value))
}

export async function playPositionMarkers(steps) {
  const frame = positionMarkerFrame(steps)
  const scenes = await getScenes()
  const matches = scenes.filter(scene => scene.name === calibrationScene)
  if (matches.length > 1) throw new Error(`Multiple scenes are named ${calibrationScene}.`)

  const scene = matches[0] ?? await createScene(calibrationScene)
  const previews = await getFramePreviews(scene.id)
  if (!previews.length) {
    try {
      await addFrame(scene.id, frame)
    } catch (error) {
      // Another request may have saved the frame while this request was in flight.
      const saved = await getFrame(scene.id, frame.orderNr).catch(() => null)
      if (!saved || !sameFrame(saved, frame)) throw error
    }
  } else if (previews.length !== 1 || previews[0].orderNr !== frame.orderNr ||
      !sameFrame(await getFrame(scene.id, frame.orderNr), frame)) {
    throw new Error(`The controller already has a different ${calibrationScene} scene.`)
  }
  await playAnimation(calibrationScene)
}
