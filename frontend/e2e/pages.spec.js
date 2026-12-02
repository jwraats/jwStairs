import { test, expect } from '@playwright/test'

test.describe('JW Stairs Pages', () => {
  test('Animations page loads and displays controls', async ({ page }) => {
    await page.goto('/')
    
    // Verify the header and navigation
    await expect(page.locator('header')).toBeVisible()
    await expect(page.getByText('JW Stairs')).toBeVisible()
    await expect(page.locator('nav a[href="/"]')).toBeVisible()
    await expect(page.locator('nav a[href="/scenes"]')).toBeVisible()
    
    // Verify animation controls panel
    await expect(page.getByText('Animation Controls')).toBeVisible()
    await expect(page.getByLabel('Animation Speed')).toBeVisible()
    await expect(page.getByText('Primary Color')).toBeVisible()
    await expect(page.getByText('Color Order')).toBeVisible()
    
    // Take screenshot
    await page.screenshot({ path: 'e2e/screenshots/animations-page.png', fullPage: true })
  })

  test('Scenes page loads and displays content', async ({ page }) => {
    await page.goto('/scenes')
    
    // Verify the page header is visible
    await expect(page.getByRole('heading', { name: 'Scenes' })).toBeVisible()
    
    // Take screenshot
    await page.screenshot({ path: 'e2e/screenshots/scenes-page.png', fullPage: true })
  })

  test('Scene Detail page loads with back button', async ({ page }) => {
    await page.goto('/scenes/1')
    
    // Verify scene detail page has the back button
    await expect(page.getByText('← Back')).toBeVisible()
    
    // Take screenshot
    await page.screenshot({ path: 'e2e/screenshots/scene-detail-page.png', fullPage: true })
  })

  test('Scene details show the GIF preview and full LED count for each frame', async ({ page }) => {
    await page.route('**/scenes/42', route => {
      if (route.request().isNavigationRequest()) return route.fallback()
      return route.fulfill({ json: { id: 42, name: 'Stair lights' } })
    })
    await page.route('**/scenes/42/preview.gif', route => route.fulfill({
      contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
    }))
    await page.route('**/scenes/42/frames', route => route.abort())
    await page.route('**/scenes/42/frames/preview', route => route.fulfill({
      json: [{
        orderNr: 1,
        waitTillNextFrame: 100,
        ledCount: 710,
        leds: Array.from({ length: 10 }, (_, ledNr) => ({
          ledNr, colorRed: 255, colorGreen: 113, colorBlue: 67,
        })),
      }],
    }))

    await page.goto('/scenes/42')

    await expect(page.getByRole('heading', { name: 'Stair lights' })).toBeVisible()
    const preview = page.getByRole('img', { name: 'Simulated staircase lighting for Stair lights' })
    await expect(preview).toBeVisible()
    await page.getByRole('button', { name: 'Hide GIF preview' }).click()
    await expect(preview).toHaveCount(0)

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.reload()
    await expect(page.getByRole('button', { name: 'Show GIF preview' })).toBeVisible()
    await expect(preview).toHaveCount(0)
    await page.getByRole('button', { name: 'Show GIF preview' }).click()
    await expect(preview).toBeVisible()

    await expect(page.getByText('710 LEDs')).toBeVisible()
    await expect(page.locator('.led-dot')).toHaveCount(10)
    await expect(page.getByText('+700 more')).toBeVisible()
  })

  test('Navigation between pages works', async ({ page }) => {
    // Start at animations page
    await page.goto('/')
    await expect(page.getByText('Animation Controls')).toBeVisible()
    
    // Navigate to scenes page via nav link
    await page.click('nav a[href="/scenes"]')
    await expect(page.getByRole('heading', { name: 'Scenes' })).toBeVisible()
    
    // Take screenshot after navigation
    await page.screenshot({ path: 'e2e/screenshots/navigation-to-scenes.png', fullPage: true })
    
    // Navigate back to animations page via nav link
    await page.click('nav a[href="/"]')
    await expect(page.getByText('Animation Controls')).toBeVisible()
    
    // Take screenshot after navigation back
    await page.screenshot({ path: 'e2e/screenshots/navigation-to-animations.png', fullPage: true })
  })
})
