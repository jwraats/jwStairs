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
    { orderNr: 1, waitTillNextFrame: 400, leds: [{ ledNr: 97, colorRed: 255 }] },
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

  await page.getByRole('button', { name: 'Pause', exact: true }).evaluate(button => button.click())
  await page.clock.runFor(450)
  expect(await virtualColor(top, 2, 'right')).toEqual([0, 0, 0, 0])
  await page.getByRole('button', { name: 'Resume', exact: true }).evaluate(button => button.click())
  await page.clock.runFor(450)
  expect(await virtualColor(top, 2, 'left')).toEqual([255, 0, 0, 255])
  expect(await virtualColor(orbit, 2, 'right')).toEqual([0, 255, 0, 255])
  await page.clock.runFor(300)
  expect(await virtualColor(top, 2, 'left')).toEqual([0, 0, 0, 0])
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
