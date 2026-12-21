import { test, expect } from '@playwright/test'
import { importFixture, dismissOfflineReport } from './helpers'
import { applyTempleFixture } from '../../tools/capture/temple-fixture.ts'
import { buildBackpackFixture } from '../../tools/capture/relic-fixture.ts'
import { EXP_BOOK } from '../../src/core/config/economy.ts'
import { getHero } from '../../src/core/config/heroes/index.ts'
import { formatNumber } from '../../src/core/utils/format.ts'
import { buildTeamPower, teamPowerOfSlots } from '../../src/core/systems/derive.ts'

test.use({ viewport: { width: 360, height: 640 } })
test.setTimeout(45000)

test('营地按战力排序，顺序切换英灵和大招试映后保留名册', async ({ page }) => {
  await importFixture(page, 'p21camp', (save) => applyTempleFixture(save))
  await page.goto('/#/temple')
  await expect(page.getByTestId('temple-filter-open')).toBeVisible()
  await dismissOfflineReport(page)
  await page.getByTestId('temple-filter-open').click()
  await page.getByTestId('temple-filter-sort-power').click()
  await page.getByTestId('temple-filter-apply').click()
  await expect(page).toHaveURL(/sort=power/)
  const cells = page.locator('.hero-cell-tight')
  await expect(cells.first()).toContainText('战力')
  const first = await cells.first().getAttribute('title')
  const second = await cells.nth(1).getAttribute('title')
  await cells.first().click()
  await page.getByTestId('temple-peek-detail').click()
  await expect(page.locator('.head h1')).toHaveText(first!)
  await page.getByRole('button', { name: '查看完整立绘' }).click()
  await expect(page.getByRole('dialog', { name: '完整立绘' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '下一位队员' }).click()
  await expect(page.locator('.head h1')).toHaveText(second!)
  const actions: string[] = []
  page.on('request', (req) => {
    if (req.url().endsWith('/api/action')) actions.push(req.postDataJSON().action.type)
  })
  await page.getByTestId('hero-preview').click()
  await expect(page.getByTestId('gate-close')).toBeVisible()
  await expect(page.locator('.gate-stage canvas.battle-canvas')).toBeVisible()
  await expect(page.getByTestId('gate-close')).toHaveCount(0, { timeout: 20000 })
  await expect(page.locator('.head h1')).toHaveText(second!)
  expect(actions.filter((a) => a !== 'idle.heartbeat')).toEqual([])
  for (const key of ['skills', 'relics', 'growth']) {
    await page.getByTestId('hero-tab-' + key).click()
    await expect(page.locator('[data-part="' + key + '"]')).toBeInViewport()
  }
  await page.goBack()
  await expect(cells.first()).toHaveAttribute('title', first!)
  await expect(page).toHaveURL(/sort=power/)
})

test('小屏六个像素阵位和卡面对应相同的队员，切换后仍能换人', async ({ page }) => {
  let candidate = ''
  let expected = ''
  await importFixture(page, 'p21army', (save) => {
    applyTempleFixture(save)
    const slots = save.team.slots.slice()
    candidate = Object.keys(save.heroes).find((id) => !slots.includes(id))!
    slots[slots.length - 1] = candidate
    const delta = Math.floor(teamPowerOfSlots(save, slots)) - Math.floor(buildTeamPower(save))
    expected = (delta > 0 ? '+' : delta < 0 ? '−' : '') + formatNumber(Math.abs(delta))
  })
  await page.goto('/#/formation')
  const slots = page.locator('.formation-slot')
  await expect(slots.locator('.hero-pixel')).toHaveCount(6)
  await dismissOfflineReport(page)
  const names = await slots.allTextContents()
  await page.getByTestId('formation-view').click()
  await expect(slots.locator('.formation-slot-portrait')).toHaveCount(6)
  expect(await slots.allTextContents()).toEqual(names)
  await expect(slots.last()).toBeInViewport({ ratio: 1 })
  await slots.last().click()
  await expect(page.getByTestId('team-pick-power').first()).toBeVisible()
  const row = page.getByTestId('team-pick-row-' + candidate)
  await expect(row.getByTestId('team-delta')).toHaveText('编队 ' + expected)
  await row.click()
  await expect(slots.last()).toContainText(getHero(candidate).name)
  await page.reload()
  await expect(slots.last()).toContainText(getHero(candidate).name)
})

test('训练前显示的预计战力与服务端结算一致', async ({ page }) => {
  let hero = ''
  await importFixture(page, 'p21feed', (save) => {
    applyTempleFixture(save)
    hero = save.team.slots[0]!
    save.heroes[hero]!.level = 1
    save.items[EXP_BOOK.small.id] = 1
  })
  await page.goto('/#/hero/' + hero)
  await expect(page.getByTestId('hero-tab-growth')).toBeVisible()
  await dismissOfflineReport(page)
  await page.getByTestId('hero-tab-growth').click()
  await page.getByRole('button', { name: '训练升级' }).click()
  const estimate = page.getByTestId('feed-comparison').locator('b').first()
  await expect(estimate).toBeInViewport()
  const after = (await estimate.innerText()).replace('→', '').trim()
  await page.getByTestId('feed-books').click()
  await expect(page.locator('.head .power b')).toHaveText(after)
  await page.reload()
  await expect(page.locator('.head .power b')).toHaveText(after)
})

test('遗物推荐展示个人和编队试算，勾选批量条完整显示', async ({ page }) => {
  await importFixture(page, 'p21bag', (save) => Object.assign(save, buildBackpackFixture()))
  await page.goto('/#/forge?tab=relics')
  const check = page.getByTestId('relic-check').first()
  await expect(check).toBeVisible()
  await dismissOfflineReport(page)
  await check.check()
  await expect(page.locator('.relic-cell.checked')).toHaveCount(1)
  await expect(page.getByTestId('relic-batch-decompose')).toBeInViewport({ ratio: 1 })
  await check.uncheck()
  await page.getByTestId('relic-open').first().click()
  await page.getByTestId('relic-equip').click()
  const best = page.locator('.picker-row.suggested')
  await expect(best).toHaveCount(1)
  await expect(best.getByTestId('relic-fit')).toContainText('编队 +')
  await expect(best.getByTestId('relic-fit')).toContainText('个人')
  expect(await best.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await best.click()
  await expect(page.getByTestId('relic-picker-back')).toHaveCount(0)
})
