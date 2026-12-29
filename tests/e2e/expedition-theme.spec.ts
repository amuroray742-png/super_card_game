import { test, expect } from '@playwright/test'
import { giveTeam, importFixture } from './helpers.ts'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { STAGES } from '../../src/core/config/stages.ts'
import { expeditionArt } from '../../src/core/config/art.ts'

test.use({ viewport: { width: 360, height: 640 } })
for (const stage of [STAGES[1], STAGES.at(-1)!]) {
  test('远征画卷与战力建议 · ' + stage.name, async ({ page }) => {
    await importFixture(page, 'road', save => {
      save.campaign.clearedStage = stage.id - 1
      giveTeam(save, HEROES.slice(0, 6).map(h => h.id), 1)
      save.player.silver = 987654321
      save.player.crystals = 1234567
    })
    await page.goto('/#/expedition')
    await expect(page.getByTestId('stage-detail-open')).toContainText(stage.name)
    expect(await page.locator('.stage').evaluate(el => getComputedStyle(el, '::before').backgroundImage)).toContain(expeditionArt(stage.id))
    await expect(page.getByTestId('idle-claim-all')).toBeInViewport({ ratio: 1 })
    // 通关第 1 章后多一个「营地」
    await expect(page.locator('.tabs svg')).toHaveCount(stage.id > 31 ? 6 : 5)
    await page.getByTestId('power-guidance').click()
    const advice = page.getByRole('dialog', { name: '队伍战力与成长建议' })
    await expect(advice).toContainText(Math.ceil(stage.powerRequired).toLocaleString('zh-CN'))
    await advice.getByRole('button', { name: '调整阵位' }).click()
    await expect(page.getByTestId('formation-power')).toBeVisible()
    await page.getByRole('button', { name: '邮件中心' }).click()
    await expect(page.getByTestId('mailbox')).toBeVisible()
    expect(await page.locator('.top').evaluate(el => el.clientHeight)).toBeLessThanOrEqual(48)
    expect(await page.locator('.res-bar').evaluate(el => el.scrollWidth === el.clientWidth)).toBe(true)
  })
}
