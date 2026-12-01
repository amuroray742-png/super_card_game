import { test, expect } from '@playwright/test'
import { giveTeam, importFixture } from './helpers'

/**
 * **终结技蓄力可见化**（2026-12-01）。
 *
 * 蓄力机制此前「只有 core 知道、玩家看不见」：
 *
 * - 战报：core 的 `entry.charge` 产了但**没人消费**；
 * - 阵位页：`formation-preview.ts` 导出了上限，注释写着「界面显示『蓄力 2/3』用」，
 *   但**从来没接**；
 * - 画布：单位绘制里没有任何蓄力元素。
 *
 * 本文件守住四处可见性：**技能说明 / 战报 / 阵位页 / 战斗画面**。
 *
 * ⚠ 断言前必须等目标**渲染出来**（铁律 #13）：SPA 走 hash 路由，
 *   `page.goto('/#/xxx')` 是同文档导航 ⇒ `networkidle` 立刻满足但 Vue 还没渲染。
 * ⚠ 战报 / 画布的数值都是 **core 给的**（铁律 #16）——
 *   这里只断言「显示出来了且口径一致」，不自己算蓄力。
 */
test.setTimeout(120_000)

const TEAM = ['napoleon', 'xiangyu', 'libai', 'hanxin', 'zhugeliang', 'jeannedarc'] as const

/** 队伍（等级给到 60，保证能活过终结技的 3 格蓄力） */
function giveTeam60(save: Parameters<typeof giveTeam>[0]): void {
  giveTeam(save, TEAM, 60)
}

test.describe('技能说明里的蓄力口径', () => {
  test('普攻 / 战技写明产几格，终结技写明要几格才能放', async ({ page }) => {
    await importFixture(page, 'desc', (save) => {
      giveTeam60(save)
    })

    await page.goto('/#/hero/xiangyu')
    const skills = page.getByTestId('hero-skills')
    await expect(skills).toBeVisible()

    const blocks = skills.locator('.skill')
    await expect(blocks).toHaveCount(3)

    // 普攻：产 1 格
    await expect(blocks.nth(0)).toContainText('使用后蓄力 +1 格')
    // 战技：产 1 格
    await expect(blocks.nth(1)).toContainText('使用后蓄力 +1 格')
    // 终结技：需求 3 格
    await expect(blocks.nth(2)).toContainText('蓄满 3 格后可释放')
  })

  test('普攻不再被误写成「蓄满释放」（那是终结技才有的）', async ({ page }) => {
    await importFixture(page, 'normalmeta', (save) => {
      giveTeam60(save)
    })

    await page.goto('/#/hero/xiangyu')
    const skills = page.getByTestId('hero-skills')
    await expect(skills).toBeVisible()

    const blocks = skills.locator('.skill')
    await expect(blocks).toHaveCount(3)

    // 普攻：只写「无冷却」，不写「蓄满释放」
    await expect(blocks.nth(0)).toContainText('无冷却')
    await expect(blocks.nth(0)).not.toContainText('蓄满释放')
    // 终结技才有「蓄满释放」
    await expect(blocks.nth(2)).toContainText('蓄满释放')
  })
})

test.describe('阵位页的蓄力规则', () => {
  test('阵位页有一行规则摘要（终结技要几格、什么行动产格）', async ({ page }) => {
    await importFixture(page, 'formhint', (save) => {
      giveTeam60(save)
    })

    await page.goto('/#/formation')
    const hint = page.getByTestId('formation-charge-hint')
    await expect(hint).toBeVisible()
    await expect(hint).toContainText('蓄满 3 格')
    await expect(hint).toContainText('+1 格')
  })
})

test.describe('战报里的蓄力进度', () => {
  test('技能条目带「蓄力 x/3」角标，释放终结技的那条不带', async ({ page }) => {
    await importFixture(page, 'logcharge', (save) => {
      giveTeam60(save)
    })

    // 第 31 关 = 第 1 章 BOSS（够肉 ⇒ 能活到终结技蓄满 3 格）
    await page.goto('/#/stage/31')
    await expect(page.getByTestId('stage-detail-modal')).toBeVisible()
    await page.getByRole('button', { name: '战斗预览', exact: true }).click()
    await expect(page.locator('canvas.battle-canvas')).toBeVisible()

    // 跳到结束 ⇒ 完整战报
    await page.getByRole('button', { name: '跳过', exact: true }).click()

    const log = page.getByTestId('battle-log-list')
    await expect(log).toBeVisible()

    // 蓄力角标：一路推到 3 格
    const chips = log.locator('.log-charge')
    await expect(chips.first()).toBeVisible({ timeout: 30_000 })
    await expect(chips.filter({ hasText: '蓄力 1/3' }).first()).toBeVisible({ timeout: 30_000 })
    await expect(chips.filter({ hasText: '蓄力 3/3' }).first()).toBeVisible({ timeout: 30_000 })

    // ⚠ 释放终结技的那一条**不带**角标（此时蓄力已清零，
    //   显示「蓄力 0/3」会让玩家误以为「终结技放不出来」）
    const ultimateLine = log.locator('.log-line', { hasText: '力拔千钧' }).first()
    await expect(ultimateLine).toBeVisible({ timeout: 30_000 })
    await expect(ultimateLine.locator('.log-charge')).toHaveCount(0)
  })
})

test.describe('战斗画面的蓄力点', () => {
  test('画布带蓄力进度（core 给的 id:cur/max），随演出推进出现', async ({ page }) => {
    await importFixture(page, 'canvascharge', (save) => {
      giveTeam60(save)
    })

    await page.goto('/#/stage/31')
    await expect(page.getByTestId('stage-detail-modal')).toBeVisible()
    await page.getByRole('button', { name: '战斗预览', exact: true }).click()

    const canvas = page.locator('canvas.battle-canvas')
    await expect(canvas).toBeVisible()

    // 蓄力点行由 `projectState` 推导 ⇒ 有人出手后就该出现
    await expect
      .poll(async () => (await canvas.getAttribute('data-charges')) ?? '', { timeout: 30_000 })
      .toMatch(/:\d+\/\d+/)
  })
})
