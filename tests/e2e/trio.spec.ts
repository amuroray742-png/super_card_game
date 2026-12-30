import { test, expect, type Page } from '@playwright/test'
import { TRIOS } from '../../src/core/config/trios.ts'
import type { BattleResult } from '../../src/core/model/types.ts'
import { giveTeam, importFixture, openFormationMore, waitForAction } from './helpers'

/** 群英合击从阵位页、英灵页到战斗的完整链路。规则见 artifacts/archetype-design.md。 */
test.setTimeout(120_000)

/** 三人特写之后接出手。两段都短，逐帧等才不会错过 */
async function watchTrio(page: Page) {
  for (const phase of ['cutin', 'strike'])
    await page.waitForFunction(
      (phase) => document.querySelector('canvas.battle-canvas')?.getAttribute('data-trio') === phase,
      phase,
      { timeout: 40_000 },
    )
}

test('选人列表标出合击，羁绊抽屉写明是否凑齐，队员页列出同组的人', async ({ page }) => {
  await importFixture(page, 'trioui', (save) => {
    giveTeam(save, ['fankuai', 'zhangliang', 'xiangyu', 'libai'])
    save.team.slots[2] = null
  })
  await page.goto('/#/formation')
  const trio = page.getByTestId('trio-hongmen')
  await openFormationMore(page, 'bond-open')
  await expect(trio.getByTestId('trio-status')).toHaveText('还差 1 位')
  await page.getByTestId('team-bond-close').click()
  await page.getByTestId('formation-slot-2').click()
  await expect(page.getByTestId('team-pick-row-libai')).not.toContainText('合击')
  await expect(page.getByTestId('team-pick-row-xiangyu')).toContainText('合击 鸿门宴')
  await page.getByTestId('team-pick-row-xiangyu').click()
  await expect(page.getByTestId('team-picker-sheet')).toHaveCount(0)

  await openFormationMore(page, 'bond-open')
  await expect(trio.getByTestId('trio-status')).toHaveText('已凑齐')
  await expect(trio.locator('[data-member="xiangyu"]')).toHaveClass('team')
  await expect(page.getByTestId('trio-chibi').getByTestId('trio-status')).toHaveText('还差 3 位')

  await page.goto('/#/hero/xiangyu')
  const line = page.getByTestId('hero-trio')
  await expect(line).toContainText('樊哙、张良（已持有 2 / 2）')
  await line.locator('summary').click()
  await expect(line).toContainText(TRIOS.hongmen.desc)
  await page.goto('/#/hero/libai')
  await expect(page.getByTestId('hero-skills')).toContainText('逐影收锋')
  await expect(line).toHaveCount(0)
})

/** 两组一队，三队覆盖全部六组 */
const SQUADS = [['hongmen', 'chibi'], ['mobei', 'shuhan'], ['xila', 'tianwen']] as const
for (const [first, second] of SQUADS)
test(`${TRIOS[first].name}和${TRIOS[second].name}在实战里依次放出，画面、战报和结算都看得见`, async ({ page }) => {
  await importFixture(page, 'trio' + first, (save) => {
    giveTeam(save, [...TRIOS[first].members, ...TRIOS[second].members], 54)
    save.campaign.clearedStage = 30
  })
  await page.goto('/#/expedition')
  await expect(page.getByTestId('stage-detail-open')).toBeVisible()
  const body = await waitForAction(page, 'campaign.challenge', {
    trigger: () => page.getByTestId('campaign-challenge').click(),
  })
  const { log } = body.replay as BattleResult
  const calls = log.filter((e) => e.trio && e.kind === 'tactic')
  // 先放哪组按登记顺序，两组各一次且不在同一回合
  expect(new Set(calls.map((e) => e.trio))).toEqual(new Set([first, second]))
  expect(calls).toHaveLength(2)
  expect(calls[0].round).not.toBe(calls[1].round)

  const panel = page.getByTestId('challenge-replay')
  await watchTrio(page)
  await panel.getByTestId('battle-skip').click()
  await expect(panel.locator('.log-line.trio').filter({ hasText: calls[0].text })).toBeVisible()
  for (const id of [first, second]) {
    await expect(panel.getByTestId('battle-highlight')).toContainText(`合击「${TRIOS[id].name}」打出`)
  }
})

test('少一人就没有合击', async ({ page }) => {
  await importFixture(page, 'trioshort', (save) => {
    giveTeam(save, ['fankuai', 'zhangliang', 'libai', 'zhouyu', 'caocao', 'huatuo'], 54)
    save.campaign.clearedStage = 30
  })
  await page.goto('/#/expedition')
  await expect(page.getByTestId('stage-detail-open')).toBeVisible()
  const body = await waitForAction(page, 'campaign.challenge', {
    trigger: () => page.getByTestId('campaign-challenge').click(),
  })
  const { log, win } = body.replay as BattleResult
  expect(win).toBe(true)
  expect(log.at(-1)!.round).toBeGreaterThan(2)
  expect(log.some((e) => e.trio)).toBe(false)
})

test('设置页可以从合击前开始试映', async ({ page }) => {
  await importFixture(page, 'triodemo', () => {})
  await page.goto('/#/settings')
  await page.getByTestId('gate-demo-feast').click()
  await watchTrio(page)
})
