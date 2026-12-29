import { test, expect, type Page } from '@playwright/test'
import { dismissOfflineReport, giveTeam, importFixture } from './helpers'

/**
 * iPhone 底部横条（安全区）。
 *
 * 用 Chromium 的安全区模拟造出 34px 横条，量底栏和贴着底栏的弹层。
 * 没有横条的机型由各页的「一屏」用例守着（首屏底边 582 = 640 − 58）。
 */
const HEIGHT = 844
const INSET = 34
/** 横条上沿：可点的东西都要在它上面 */
const SAFE_BOTTOM = HEIGHT - INSET

test.use({ viewport: { width: 390, height: HEIGHT } })

async function showHomeIndicator(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: INSET, bottomMax: INSET } })
}

async function rect(page: Page, selector: string): Promise<{ top: number; bottom: number }> {
  const box = await page.locator(selector).first().boundingBox()
  expect(box, `页面上没有 ${selector}`).toBeTruthy()
  return { top: box!.y, bottom: box!.y + box!.height }
}

test('底栏让出横条，按钮全在横条上面，背景铺到屏幕底', async ({ page }) => {
  await importFixture(page, 'safebar', (save) => giveTeam(save, ['xiangyu'], 30))
  await showHomeIndicator(page)
  await page.goto('/#/temple')
  await expect(page.locator('.hero-cell').first()).toBeVisible()
  await dismissOfflineReport(page)

  const bar = await rect(page, 'nav.tabs')
  expect(bar.bottom).toBeCloseTo(HEIGHT, 0)
  expect(bar.top).toBeCloseTo(SAFE_BOTTOM - 58, 0)
  for (const tab of await page.locator('nav.tabs .tab').all()) {
    const box = (await tab.boundingBox())!
    expect(box.y + box.height, '底栏按钮伸进了横条').toBeLessThanOrEqual(SAFE_BOTTOM + 0.5)
    expect(box.height, '底栏按钮被压矮了').toBeGreaterThan(50)
  }
  expect((await rect(page, 'main.body')).bottom, '内容区和底栏没接上').toBeCloseTo(bar.top, 0)
})

test('抽屉停在底栏上沿', async ({ page }) => {
  await importFixture(page, 'safesheet', (save) => giveTeam(save, ['xiangyu'], 30))
  await showHomeIndicator(page)
  await page.goto('/#/temple')
  await page.locator('.hero-cell').first().click()
  await expect(page.getByTestId('temple-peek-sheet')).toBeVisible()

  expect((await rect(page, '.sheet-mask')).bottom).toBeCloseTo(SAFE_BOTTOM - 58, 0)
  expect((await rect(page, '[data-testid="temple-peek-sheet"]')).bottom).toBeLessThanOrEqual(SAFE_BOTTOM - 57.5)
})

test('引导卡贴在底栏上面，要避让时正好停在目标上方 8px', async ({ page }) => {
  await importFixture(page, 'safeguide', (save) => giveTeam(save, ['xiangyu'], 30), { tutorialDone: false })
  await showHomeIndicator(page)

  // 营地页的目标在上半屏，卡片不用避让
  await page.goto('/#/temple')
  await expect(page.getByTestId('guide-highlight')).toBeVisible()
  await expect.poll(async () => (await rect(page, '.guide-card')).bottom).toBeCloseTo(SAFE_BOTTOM - 58 - 8, 0)

  // 远征页的「全部领取」在卡片原来的位置上，卡片要抬到它上面
  await page.goto('/#/expedition')
  await expect(page.locator('[data-guide-anchor-id="idle-claim-all"]')).toBeVisible()
  await expect
    .poll(async () => (await rect(page, '.guide-highlight')).top - (await rect(page, '.guide-card')).bottom)
    .toBeCloseTo(8, 0)
})
