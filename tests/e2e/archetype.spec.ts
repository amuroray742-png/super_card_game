import { test, expect } from '@playwright/test'
import type { BattleResult } from '../../src/core/model/types.ts'
import { giveTeam, importFixture, waitForAction } from './helpers'

/** 流派从英灵页、阵位页到战斗的完整链路。规则见 artifacts/archetype-design.md。 */
test.setTimeout(120_000)

test('英灵页写明分工和能配合的人，阵位页写明还差谁', async ({ page }) => {
  await importFixture(page, 'archetype-ui', (save) => {
    // 除了苏秦，场上五人都不属于任何流派
    giveTeam(save, ['suqin', 'huatuo', 'nangdengel', 'xuanzang', 'elizabeth', 'likui', 'zhangfei', 'libai'])
    save.team.slots.length = 6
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
  const hint = page.getByTestId('formation-hint')
  await expect(hint).toContainText('标定流还差一名利用者')
  await page.getByTestId('formation-slot-1').click()
  await expect(page.getByTestId('team-pick-row-zhangfei')).toContainText('标定利用')
  await page.getByTestId('team-pick-row-zhangfei').click()
  await expect(hint).toContainText('已成标定流')

  await expect(hint).toHaveAttribute('data-kind', 'archetype')
  await hint.click()
  const sheet = page.getByTestId('team-bond-sheet')
  await expect(sheet.getByTestId('archetype-designate').getByTestId('archetype-status')).toHaveText('已成型，再上一人可连携')
  await expect(sheet.getByTestId('archetype-designate').locator('[data-member="zhangfei"]')).toHaveClass('team')
  await expect(sheet).toContainText('同一流派上阵满 3 人')
})

test('一键编队先凑流派核心，确认框写明凑成了哪一套', async ({ page }) => {
  // 只有张飞和苏秦能凑成一套，南丁格尔保队
  const ids = ['xiangyu', 'libai', 'zhangfei', 'suqin', 'nangdengel', 'huatuo', 'xuanzang']
  await importFixture(page, 'archetype-auto', (save) => {
    giveTeam(save, ids.slice(0, 6))
    giveTeam(save, ids.slice(6), 60, [0])
    save.team.slots = [null, null, null, null, null, null]
  })
  await page.goto('/#/formation')
  await page.getByTestId('formation-autofill').click()
  await expect(page.getByTestId('formation-autofill-archetype')).toContainText('已成标定流')
  await page.getByTestId('formation-autofill-apply').click()
  await expect(page.getByTestId('formation-hint')).toContainText('已成标定流')
})

/** 两名制造者加两名利用者，凑得出连携 */
const SQUADS = {
  designate: ['zhangfei', 'zhenghe', 'xuxiake', 'suqin'],
  dot: ['wentianxiang', 'zhouyu', 'tiandan', 'cailun'],
  stun: ['xiangyu', 'fankuai', 'yuanchonghuan', 'fuhao'],
  shield: ['caocao', 'guoziyi', 'zhaoyun', 'mayuan'],
}
for (const [id, team] of Object.entries(SQUADS))
test(`${id} 实战打出引爆和连携，画面、战报和结算都看得见`, async ({ page }) => {
  await importFixture(page, 'archetype-' + id, (save) => {
    giveTeam(save, team, 55)
    save.campaign.clearedStage = 30
  })
  await page.goto('/#/expedition')
  await expect(page.getByTestId('stage-detail-open')).toBeVisible()
  const body = await waitForAction(page, 'campaign.challenge', {
    trigger: () => page.getByTestId('campaign-challenge').click(),
  })
  const { log } = body.replay as BattleResult
  const blasts = log.filter((e) => e.detonate && e.kind === 'tactic')
  expect(new Set(blasts.map((e) => e.detonate!.archetype))).toEqual(new Set([id]))
  const chains = log.filter((e) => e.chain && e.kind === 'followup')
  expect(chains.length).toBeGreaterThan(0)
  expect(new Set(chains.map((e) => e.round)).size, '全队每回合最多连携一次').toBe(chains.length)
  const users = new Set(blasts.map((e) => e.actorId + '@' + e.round))
  expect(users.size, '同一人一回合只能引爆一次').toBe(blasts.length)

  const panel = page.getByTestId('challenge-replay')
  await expect(panel.locator('canvas.battle-canvas')).toHaveAttribute('data-blast', id, { timeout: 40_000 })
  await panel.getByTestId('battle-skip').click()
  await expect(panel.locator('.log-line.blast').filter({ hasText: blasts[0].text }).first()).toBeVisible()
  await expect(panel.getByTestId('battle-highlight')).toContainText('连携')
})
