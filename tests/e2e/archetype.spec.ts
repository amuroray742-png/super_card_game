import { test, expect } from '@playwright/test'
import type { BattleResult } from '../../src/core/model/types.ts'
import { giveTeam, importFixture, waitForAction } from './helpers'

/** 流派从英灵页、阵位页到战斗的完整链路。规则见 artifacts/archetype-design.md。 */
test.setTimeout(120_000)

test('英灵页写明分工和能配合的人，阵位页写明还差谁', async ({ page }) => {
  await importFixture(page, 'archetype-ui', (save) => {
    giveTeam(save, ['suqin', 'zhangfei', 'libai'])
    save.team.slots[1] = null
  })

  await page.goto('/#/hero/suqin')
  const maker = page.getByTestId('archetype-designate')
  await expect(maker.getByTestId('archetype-status')).toHaveText('制造者')
  await expect(maker.locator('[data-member="zhangfei"]')).toHaveClass('owned')
  await page.goto('/#/hero/zhangfei')
  await expect(maker.getByTestId('archetype-status')).toHaveText('利用者')
  await expect(maker).toContainText('每回合一次')
  await expect(maker.locator('[data-member="suqin"]')).toHaveClass('team')
  // 不属于任何流派的队员不显示
  await page.goto('/#/hero/libai')
  await expect(page.getByTestId('hero-skills')).toContainText('逐影收锋')
  await expect(maker).toHaveCount(0)

  await page.goto('/#/formation')
  const hint = page.getByTestId('formation-archetype-hint')
  await expect(hint).toContainText('标定流还差一名利用者')
  await expect(hint).toContainText('可以换上张飞')
  await page.getByTestId('formation-slot-1').click()
  await expect(page.getByTestId('team-pick-row-zhangfei')).toContainText('标定利用')
  await page.getByTestId('team-pick-row-zhangfei').click()
  await expect(hint).toContainText('已成标定流')

  await hint.click()
  const sheet = page.getByTestId('team-bond-sheet')
  await expect(sheet.getByTestId('archetype-status')).toHaveText('已成型')
  await expect(sheet.locator('[data-member="zhangfei"]')).toHaveClass('team')
})

test('实战打出引爆，画面、战报和结算都看得见', async ({ page }) => {
  await importFixture(page, 'archetype-battle', (save) => {
    giveTeam(save, ['zhangfei', 'zhenghe', 'xuxiake', 'suqin'], 55)
    save.campaign.clearedStage = 30
  })
  await page.goto('/#/expedition')
  await expect(page.getByTestId('stage-detail-open')).toBeVisible()
  const body = await waitForAction(page, 'campaign.challenge', {
    trigger: () => page.getByTestId('campaign-challenge').click(),
  })
  const { log } = body.replay as BattleResult
  const blasts = log.filter((e) => e.detonate && e.kind === 'tactic')
  expect(blasts.length).toBeGreaterThan(0)
  const users = new Set(blasts.map((e) => e.actorId + '@' + e.round))
  expect(users.size, '同一人一回合只能引爆一次').toBe(blasts.length)

  const panel = page.getByTestId('challenge-replay')
  await expect(panel.locator('canvas.battle-canvas')).toHaveAttribute('data-blast', 'designate', { timeout: 40_000 })
  await panel.getByTestId('battle-skip').click()
  await expect(panel.locator('.log-line.blast').filter({ hasText: blasts[0].text }).first()).toBeVisible()
  await expect(panel.getByTestId('battle-highlight')).toContainText('引爆')
})
