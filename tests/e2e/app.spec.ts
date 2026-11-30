import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { join } from 'path'

let electronApp: ElectronApplication
let page: Page

test.describe('FormEase Phase 1 Foundation E2E', () => {
  test.beforeAll(async () => {
    const cleanEnv = { ...process.env, PLAYWRIGHT_TEST: '1' }
    delete cleanEnv.ELECTRON_RUN_AS_NODE

    electronApp = await electron.launch({
      args: [join(__dirname, '../../dist/main/index.js')],
      env: cleanEnv,
    })
    page = await electronApp.firstWindow()
    await page.waitForLoadState('domcontentloaded')
  })

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close()
    }
  })

  test('1. Application startup, security & version display', async () => {
    await expect(page.getByTestId('sidebar')).toBeVisible()
    await expect(page.getByTestId('topbar-title')).toHaveText('Dashboard')

    // App version badge is populated via IPC
    const versionBadge = page.getByTestId('app-version-badge')
    await expect(versionBadge).toBeVisible()
    await expect(versionBadge).toContainText('v1.0.0')

    // Security: no Node.js access in renderer
    const hasNodeGlobals = await page.evaluate(() => ({
      hasRequire: typeof (window as unknown as Record<string, unknown>).require !== 'undefined',
      hasProcess: typeof (window as unknown as Record<string, unknown>).process !== 'undefined',
      hasApi: typeof window.api !== 'undefined',
    }))
    expect(hasNodeGlobals.hasRequire).toBe(false)
    expect(hasNodeGlobals.hasProcess).toBe(false)
    expect(hasNodeGlobals.hasApi).toBe(true)
  })

  test('2. Sidebar navigation across planned and implemented modules', async () => {
    await page.getByRole('link', { name: 'Resize Studio' }).click()
    await expect(page.getByTestId('topbar-title')).toHaveText('Resize Studio')
    await expect(page.getByText('Drop an image to begin')).toBeVisible()

    await page.getByRole('link', { name: 'Form Preparation' }).click()
    await expect(page.getByTestId('topbar-title')).toHaveText('Form Preparation')
    await expect(page.getByText('Step 1: Select Application Preset')).toBeVisible()

    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page.getByTestId('topbar-title')).toHaveText('Settings')
    await expect(page.getByTestId('settings-heading')).toHaveText('Settings')
  })

  test('3. Theme switching (light / dark / system)', async () => {
    await page.getByTestId('settings-theme-dark').click()
    const isDarkAfterDarkClick = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    )
    expect(isDarkAfterDarkClick).toBe(true)

    await page.getByTestId('settings-theme-light').click()
    const isDarkAfterLightClick = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    )
    expect(isDarkAfterLightClick).toBe(false)

    await page.getByTestId('settings-theme-system').click()
  })

  test('4. Language switching (en -> hi -> bn -> en)', async () => {
    // Switch to Hindi
    await page.getByTestId('settings-lang-hi').click()
    await expect(page.getByTestId('settings-heading')).toHaveText('सेटिंग्स')
    await expect(page.getByTestId('topbar-title')).toHaveText('सेटिंग्स')

    // Switch to Bengali
    await page.getByTestId('settings-lang-bn').click()
    await expect(page.getByTestId('settings-heading')).toHaveText('সেটিংস')
    await expect(page.getByTestId('topbar-title')).toHaveText('সেটিংস')

    // Switch back to English
    await page.getByTestId('settings-lang-en').click()
    await expect(page.getByTestId('settings-heading')).toHaveText('Settings')
  })

  test('5. Window resizing respects minimum bounds and keeps layout intact', async () => {
    await electronApp.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.setSize(1024, 640)
    })

    const sizeSmall = await electronApp.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      return win.getSize()
    })
    expect(sizeSmall[0]).toBeGreaterThanOrEqual(1024)
    expect(sizeSmall[1]).toBeGreaterThanOrEqual(600)
    await expect(page.getByTestId('sidebar')).toBeVisible()

    await electronApp.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.setSize(1280, 800)
    })
  })
})
