import { expect, test } from '@playwright/test'

const stepInView = (page, map) => page.getByRole('group', { name: `${map} LED map` })

async function virtualColor(map, step, end) {
  return map.locator('canvas').evaluate((canvas, { step, end }) => {
    const row = canvas.closest('svg').querySelector(`[aria-label="Step ${step}"]`)
    const marker = row.querySelector(`.${end}-end`)
    const x = Math.round(Number(marker.getAttribute('cx')) * 2)
    const y = Math.round(Number(marker.getAttribute('cy')) * 2)
    return [...canvas.getContext('2d').getImageData(x, y, 1, 1).data]
  }, { step, end })
}

test('previews saved frames on both maps using physical wiring and timing', async ({ page }) => {
  const hardwareCalls = []
  await page.route('**/animation/**', async route => {
    hardwareCalls.push(route.request().url())
    await route.abort()
  })
  await page.route('**/api/led-layout', route => route.fulfill({ status: 204 }))
  await page.route('**/scenes', route => route.fulfill({ json: [{ id: 21, name: 'Two-color test' }] }))
  await page.route('**/scenes/21/frames', route => route.fulfill({ json: [
    { orderNr: 2, waitTillNextFrame: 300, leds: [{ ledNr: 48, colorGreen: 255 }] },
    { orderNr: 1, waitTillNextFrame: 400, leds: [{ ledNr: 97, colorRed: 255 }, { ledNr: 98, colorGreen: 4 }] },
    { orderNr: 3, waitTillNextFrame: 200, leds: null },
  ] }))
  await page.clock.install()
  await page.goto('/led-layout')
  await page.getByRole('combobox', { name: 'Show', exact: true }).selectOption({ label: 'Two-color test' })
  await page.clock.pauseAt(await page.evaluate(() => new Date(Date.now() + 1000)))
  // Dispatch clicks directly while the browser clock is frozen between frame assertions.
  await page.getByRole('button', { name: 'Play preview' }).evaluate(button => button.click())
  await expect(page.getByText('Playing in this browser.')).toBeVisible()
  const top = stepInView(page, 'Top view')
  const orbit = stepInView(page, '3D view')
  await expect.poll(() => virtualColor(top, 2, 'left')).toEqual([255, 0, 0, 255])
  expect(await virtualColor(orbit, 2, 'left')).toEqual([255, 0, 0, 255])
  expect(await virtualColor(top, 2, 'right')).toEqual([0, 0, 0, 0])
  expect(await virtualColor(top, 3, 'left')).toEqual([0, 34, 0, 255])
  expect(await virtualColor(orbit, 3, 'left')).toEqual([0, 34, 0, 255])

  await page.getByRole('button', { name: 'Pause', exact: true }).evaluate(button => button.click())
  await page.clock.runFor(450)
  expect(await virtualColor(top, 2, 'right')).toEqual([0, 0, 0, 0])
  await page.getByRole('button', { name: 'Resume', exact: true }).evaluate(button => button.click())
  await page.clock.runFor(450)
  expect(await virtualColor(top, 2, 'left')).toEqual([255, 0, 0, 255])
  expect(await virtualColor(orbit, 2, 'right')).toEqual([0, 255, 0, 255])
  // Each frame of 710 LEDs adds about 21.7 ms of SPI transfer on the real controller.
  await page.clock.runFor(320)
  expect(await virtualColor(top, 2, 'left')).toEqual([0, 0, 0, 0])
  expect(await virtualColor(orbit, 3, 'left')).toEqual([0, 0, 0, 0])
  await page.clock.runFor(210)
  await expect(page.getByText('Preview finished.')).toBeVisible()
  await expect(top.locator('canvas')).toHaveCount(0)
  expect(hardwareCalls).toEqual([])
})

test('runs built-in effects and imported show JSON without a controller', async ({ page }) => {
  await page.route('**/api/led-layout', route => route.abort())
  await page.route('**/scenes', route => route.abort())
  await page.goto('/led-layout')
  await expect(page.getByText('Offline preview available for built-in shows and imported frames.')).toBeVisible()
  const top = stepInView(page, 'Top view')
  const showPicker = page.getByRole('combobox', { name: 'Show', exact: true })
  await showPicker.selectOption('color')
  await page.getByLabel('Primary color').fill('#0000ff')
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect.poll(() => virtualColor(top, 1, 'right')).toEqual([0, 0, 255, 255])
  await page.getByRole('button', { name: 'Stop preview' }).click()
  await expect(top.locator('canvas')).toHaveCount(0)

  await page.getByLabel('Import show JSON').setInputFiles({
    name: 'local-show.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ frames: [
      { orderNr: 1, waitTillNextFrame: 1000, leds: [{ ledNr: 709, colorGreen: 255 }] },
    ] })),
  })
  await expect(showPicker).toHaveValue('import')
  await page.getByRole('checkbox', { name: 'Loop' }).check()
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect.poll(() => virtualColor(top, 14, 'right')).toEqual([0, 255, 0, 255])
})

test('projects solid treads from the editable layout and rotates them with the LEDs', async ({ page }) => {
  await page.route('**/api/led-layout', route => route.fulfill({ status: 204 }))
  await page.route('**/scenes', route => route.fulfill({ json: [] }))
  await page.goto('/led-layout')

  const orbit = stepInView(page, '3D view')
  const treads = orbit.locator('polygon.tread')
  const points = () => treads.evaluateAll(faces => faces.map(face => face.getAttribute('points')))
  await expect(treads).toHaveCount(14)
  const initial = await points()
  await page.getByRole('slider', { name: 'Rotate 3D view' }).fill('-36')
  await expect.poll(points).not.toEqual(initial)
  const rotated = await points()

  await page.getByLabel('Step from the bottom').selectOption('2')
  await page.getByLabel('Right Y (strip spans)').fill('0.85')
  await page.getByLabel('Right Y (strip spans)').blur()
  await expect.poll(points).not.toEqual(rotated)
  await expect(orbit.getByRole('button', { name: 'Step 2', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await page.getByLabel('Staircase view projection').selectOption('front')
  await expect(stepInView(page, 'Front view')).toBeVisible()
  await expect(stepInView(page, 'Top view')).toBeVisible()
})

test('shows dim LEDs as lit, like the physical WS2812B strip', async ({ page }) => {
  await page.route('**/api/led-layout', route => route.abort())
  await page.route('**/scenes', route => route.abort())
  await page.goto('/led-layout')
  await page.getByLabel('Import show JSON').setInputFiles({
    name: 'dim-show.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ frames: [
      { orderNr: 1, waitTillNextFrame: 1000, leds: [{ ledNr: 0, colorRed: 15 }, { ledNr: 47, colorBlue: 128 }] },
    ] })),
  })
  await page.getByRole('checkbox', { name: 'Loop' }).check()
  await page.getByRole('button', { name: 'Play preview' }).click()
  const top = stepInView(page, 'Top view')
  // The sRGB transfer function maps linear levels 15 and 128 to 69 and 188.
  await expect.poll(() => virtualColor(top, 1, 'left')).toEqual([69, 0, 0, 255])
  expect(await virtualColor(top, 1, 'right')).toEqual([0, 0, 188, 255])
})

async function virtualColorAlong(map, step, fraction) {
  return map.locator('canvas').evaluate((canvas, { step, fraction }) => {
    const row = canvas.closest('svg').querySelector(`[aria-label="Step ${step}"]`)
    const [left, right] = ['left', 'right'].map(end => row.querySelector(`.${end}-end`))
      .map(marker => ['cx', 'cy'].map(name => Number(marker.getAttribute(name))))
    const x = Math.round((left[0] + (right[0] - left[0]) * fraction) * 2)
    const y = Math.round((left[1] + (right[1] - left[1]) * fraction) * 2)
    return [...canvas.getContext('2d').getImageData(x, y, 1, 1).data]
  }, { step, fraction })
}

test('dims LEDs hidden behind a nearer tread instead of switching them off', async ({ page }) => {
  await page.route('**/api/led-layout', route => route.fulfill({ status: 204 }))
  await page.route('**/scenes', route => route.fulfill({ json: [] }))
  await page.goto('/led-layout')
  // In the default view, the tread of step 13 overlaps the middle of step 12 (LEDs 560-609) in the turn.
  const step12 = Array.from({ length: 50 }, (_, i) => ({ ledNr: 560 + i, colorRed: 255, colorGreen: 255, colorBlue: 255 }))
  await page.getByLabel('Import show JSON').setInputFiles({
    name: 'step-12.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ frames: [{ orderNr: 1, waitTillNextFrame: 1000, leds: step12 }] })),
  })
  await page.getByRole('checkbox', { name: 'Loop' }).check()
  await page.getByRole('button', { name: 'Play preview' }).click()
  const orbit = stepInView(page, '3D view')
  await expect.poll(() => virtualColorAlong(orbit, 12, 0)).toEqual([255, 255, 255, 255])
  const hidden = await virtualColorAlong(orbit, 12, 31 / 49)
  expect(hidden[3]).toBeGreaterThan(20)
  expect(hidden[3]).toBeLessThan(255)
})

test('opens the simulator in full screen and closes it again', async ({ page }) => {
  await page.route('**/api/led-layout', route => route.fulfill({ status: 204 }))
  await page.route('**/scenes', route => route.fulfill({ json: [] }))
  await page.goto('/led-layout')
  await page.getByRole('button', { name: 'Full screen', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Exit full screen' })).toHaveAttribute('aria-pressed', 'true')
  await expect(stepInView(page, '3D view')).toBeVisible()
  await expect(stepInView(page, 'Top view')).toHaveCount(0)
  const box = await stepInView(page, '3D view').boundingBox()
  expect(box.width).toBeGreaterThan(page.viewportSize().width * 0.8)

  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByText('Playing in this browser.')).toBeVisible()
  await page.getByRole('button', { name: 'Exit full screen' }).click()
  await expect(page.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible()
  await expect(stepInView(page, 'Top view')).toBeVisible()
})

test('lights each physical step as one row in the stair shows', async ({ page }) => {
  await page.route('**/api/led-layout', route => route.fulfill({ status: 204 }))
  await page.route('**/scenes', route => route.fulfill({ json: [] }))
  await page.clock.install()
  await page.goto('/led-layout')
  await page.getByRole('combobox', { name: 'Show', exact: true }).selectOption({ label: 'Rainbow Stairs' })
  await page.clock.pauseAt(await page.evaluate(() => new Date(Date.now() + 1000)))
  await page.getByRole('button', { name: 'Play preview' }).evaluate(button => button.click())
  const top = stepInView(page, 'Top view')
  const orbit = stepInView(page, '3D view')

  // At the start the bottom step is red and the sixth step is green, along the whole tread.
  await expect.poll(() => virtualColor(top, 1, 'left')).not.toEqual([0, 0, 0, 0])
  const [red, green, blue] = await virtualColor(top, 1, 'left')
  expect(red).toBeGreaterThan(green + 100)
  expect(red).toBeGreaterThan(blue + 100)
  expect(await virtualColor(top, 1, 'right')).toEqual(await virtualColor(top, 1, 'left'))
  const sixth = await virtualColor(orbit, 6, 'right')
  expect(sixth[1]).toBeGreaterThan(sixth[0] + 100)
  // Step 2 is wired right to left, yet both of its ends still share one color.
  expect(await virtualColor(top, 2, 'left')).toEqual(await virtualColor(top, 2, 'right'))
  expect(await virtualColor(top, 2, 'left')).not.toEqual(await virtualColor(top, 1, 'left'))
})
