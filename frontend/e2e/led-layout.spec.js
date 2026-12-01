import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

async function downloadLayout(page) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download layout JSON' }).click(),
  ])
  return JSON.parse(await readFile(await file.path(), 'utf8'))
}

test('loads the right-turn example, scales it, and exports its wiring and XYZ positions', async ({ page }) => {
  await page.route('**/api/led-layout', route => route.fulfill({ status: 204 }))
  await page.goto('/led-layout')
  await page.getByRole('button', { name: 'Load staircase example' }).click()
  await expect(page.getByRole('status')).toContainText('Loaded the 14-step right-turn example.')
  const relative = await downloadLayout(page)
  expect(relative.coordinateSystem.unit).toBe('bottom_step_led_span')
  expect(relative.photos).toEqual([])
  expect(relative.steps).toHaveLength(14)
  expect(relative.steps[13].left.y).toBeGreaterThan(relative.steps[13].right.y)
  expect(relative.leds.map(led => led.ledNr)).toEqual(Array.from({ length: 710 }, (_, index) => index))

  await page.getByLabel('Measured bottom strip span (cm)').fill('80')
  await page.getByRole('button', { name: 'Scale to centimeters' }).click()
  await expect(page.getByRole('status')).toContainText('XYZ coordinates scaled to centimeters.')
  await expect(page.getByLabel('Right X (cm)')).toHaveValue('80')

  await page.reload()
  await expect(page.getByLabel('Right X (cm)')).toHaveValue('80')
  const scaled = await downloadLayout(page)
  expect(scaled.coordinateSystem.unit).toBe('cm')
  expect(scaled.leds[709].y).toBeCloseTo(relative.leds[709].y * 80, 2)
  expect(scaled.leds[48]).toMatchObject({ ledNr: 48, step: 2, x: 80 })
  expect(scaled.leds[97]).toMatchObject({ ledNr: 97, step: 2, x: 0 })
  expect(scaled.steps[1].markers.map(marker => marker.ledNr)).toEqual([97, 81, 64, 48])
})

test('creates the color marker scene once, checks it before replay, and can turn it off', async ({ page }) => {
  await page.route('**/api/led-layout', route => route.fulfill({ status: 204 }))
  const name = 'led_position_markers'
  let scene = null
  let frame = null
  const play = []
  await page.route('**/scenes', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: scene ? [scene] : [] })
    expect(route.request().postDataJSON()).toEqual({ name })
    expect(scene).toBeNull()
    scene = { id: 23, name }
    return route.fulfill({ status: 201, json: scene })
  })
  await page.route('**/scenes/23/frames/preview', route => route.fulfill({
    json: frame ? [{ orderNr: frame.orderNr, ledCount: frame.leds.length }] : [],
  }))
  await page.route('**/scenes/23/frame', route => {
    expect(frame).toBeNull()
    frame = route.request().postDataJSON()
    return route.fulfill({ status: 201, json: frame })
  })
  await page.route('**/scenes/23/frames/0', route => route.fulfill({ json: frame }))
  await page.route('**/animation/**', route => {
    const url = new URL(route.request().url())
    play.push(url.pathname + url.search)
    return route.fulfill({ status: 200 })
  })

  await page.goto('/led-layout')
  const start = page.getByRole('button', { name: 'Start color markers' })
  await start.click()
  await expect(page.getByRole('status')).toHaveText('Markers started for 15 minutes.')
  expect(frame.waitTillNextFrame).toBe(900000)
  expect(frame.leds).toHaveLength(710)
  expect(frame.leds.filter(led => led.colorRed || led.colorGreen || led.colorBlue)).toHaveLength(168)
  expect(frame.leds[97]).toMatchObject({ ledNr: 97, colorRed: 130, colorBlue: 8 })
  expect(frame.leds[48]).toMatchObject({ ledNr: 48, colorRed: 7, colorBlue: 140 })
  expect(frame.leds[659]).toMatchObject({ ledNr: 659, colorRed: 130, colorBlue: 8 })
  expect(frame.leds[709]).toMatchObject({ ledNr: 709, colorRed: 7, colorBlue: 140 })

  await start.click()
  await expect(page.getByRole('status')).toHaveText('Markers started for 15 minutes.')
  expect(play).toEqual([`/animation/${name}`, `/animation/${name}`])

  frame.leds[0].colorRed = 255
  await start.click()
  await expect(page.getByRole('alert')).toHaveText(`The controller already has a different ${name} scene.`)
  expect(play).toHaveLength(2)

  await page.getByRole('button', { name: 'Turn off stair LEDs' }).click()
  await expect(page.getByRole('status')).toHaveText('Stair LEDs turned off.')
  expect(play.at(-1)).toBe('/animation/color?color=000000')
})

test('links both views and keeps a draft when the controller has a newer layout', async ({ page, browser }) => {
  let saved = null
  const layoutApi = async route => {
    if (route.request().method() === 'GET') {
      return saved ? route.fulfill({ json: saved }) : route.fulfill({ status: 204 })
    }
    const request = route.request().postDataJSON()
    expect(Object.keys(request.layout).sort()).toEqual(['coordinateSystem', 'steps', 'version'])
    if (request.revision !== (saved?.revision ?? 0)) return route.fulfill({ status: 409 })
    saved = { revision: request.revision + 1, layout: request.layout }
    return route.fulfill({ json: saved })
  }
  await page.route('**/api/led-layout', layoutApi)
  await page.goto('/led-layout')
  const top = page.getByRole('group', { name: 'Top view LED map' })
  const orbit = page.getByRole('group', { name: '3D view LED map' })
  await expect(top).toBeVisible()
  await expect(orbit).toBeVisible()
  await top.getByRole('button', { name: 'Step 10', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(orbit.getByRole('button', { name: 'Step 10', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('LED address')).toHaveValue('505')
  await page.getByLabel('LED address').fill('48')
  await page.getByLabel('LED address').blur()
  await expect(top.getByRole('button', { name: 'Step 2', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Selected LED position')).toContainText('0.22554')

  await page.getByLabel('Right Y (strip spans)').fill('0.25')
  await page.getByRole('button', { name: 'Save positions to controller' }).click()
  await expect(page.getByText('Positions saved on the controller.')).toBeVisible()

  const other = await browser.newPage()
  try {
    await other.route('**/api/led-layout', layoutApi)
    await other.goto(new URL('/led-layout', page.url()).href)
    await expect(other.getByText('Saved on the controller · strip spans')).toBeVisible()
    await other.getByLabel('Step from the bottom').selectOption('2')
    await expect(other.getByLabel('Right Y (strip spans)')).toHaveValue('0.25')
    await other.getByLabel('Right Y (strip spans)').fill('0.30')
    await other.getByRole('button', { name: 'Save positions to controller' }).click()
    await expect(other.getByText('Positions saved on the controller.')).toBeVisible()
  } finally {
    await other.close()
  }

  await page.getByLabel('Right Y (strip spans)').fill('0.35')
  await page.getByRole('button', { name: 'Save positions to controller' }).click()
  await expect(page.getByText('Saved positions changed on the controller.', { exact: false })).toBeVisible()
  await expect(page.getByLabel('Right Y (strip spans)')).toHaveValue('0.35')
  await page.reload()
  await expect(page.getByText('The controller has a different saved layout.', { exact: false })).toBeVisible()
  await page.getByLabel('Step from the bottom').selectOption('2')
  await expect(page.getByLabel('Right Y (strip spans)')).toHaveValue('0.35')
  await page.getByRole('button', { name: 'Load saved positions' }).click()
  await expect(page.getByLabel('Right Y (strip spans)')).toHaveValue('0.3')
})
