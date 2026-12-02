import { test, expect } from '@playwright/test'

test('appearance follows the system and remembers manual choices across routes and reloads', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  const root = page.locator('html')
  await expect(root).toHaveClass(/spectrum--dark/)
  await page.getByRole('button', { name: 'Light theme' }).click()
  await page.getByRole('link', { name: 'LED Layout' }).click()
  await expect(root).toHaveClass(/spectrum--light/)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Light theme' })).toHaveAttribute('aria-pressed', 'true')
  await expect(root).toHaveClass(/spectrum--light/)
  await page.getByRole('button', { name: 'System theme' }).click()
  await expect(root).toHaveClass(/spectrum--dark/)
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(root).toHaveClass(/spectrum--light/)
})

test('phone controls send the selected settings and bottom navigation fits the screen', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.route('**/shows', route => route.fulfill({ json: ['rainbow', 'theatrechase', 'A saved show'] }))
  await page.route('**/animation/**', route => route.fulfill({ status: 200 }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Dark theme' }).click()
  await page.getByRole('button', { name: 'Animation controls' }).click()
  await page.getByLabel('Animation speed').fill('40')
  await page.getByLabel('Color order').selectOption('GRB')
  await page.getByLabel('Repeat animation').check()
  await page.getByRole('button', { name: 'Animation controls' }).click()
  const pendingRequest = page.waitForRequest('**/animation/theatrechase?**')
  await page.getByRole('button', { name: 'Theatre Chase' }).click()
  const url = new URL((await pendingRequest).url())
  expect(Object.fromEntries(url.searchParams)).toEqual({
    percentage: '40', repeat: 'true', colorOrder: 'GRB', color: 'FF0000', blankColor: '000000',
  })
  await expect(page.getByRole('button', { name: 'A saved show' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('mobile-dark.png') })
  for (const name of ['Scenes', 'LED Layout', 'Animations']) {
    await page.getByRole('link', { name, exact: true }).click()
    await expect(page.locator('main h1')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await expect(page.getByRole('link', { name, exact: true })).toBeInViewport()
  }
})

test('offline shows open the matching simulator preset', async ({ page }) => {
  await page.route('**/shows', route => route.abort())
  await page.route('**/api/led-layout', route => route.fulfill({ status: 204 }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Knight Rider Green' }).click()
  await expect(page.getByRole('combobox', { name: 'Show', exact: true })).toHaveValue('knightrider_green')
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByText('Playing in this browser.')).toBeVisible()
})
