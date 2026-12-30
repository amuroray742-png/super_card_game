import { test, expect, type Locator } from '@playwright/test'
import { openFormationMore, giveTeam, importFixture } from './helpers'

/**
 * **卡牌功能优化**（2026-12-01）：两项玩家可见的改动。
 *
 * 1. **卡面补显示暴击率与暴击伤害** —— 英灵详情页与圣殿速览抽屉
 *    由「四维」扩为「六维」（攻 / 防 / 血 / 速 + 暴击 / 暴伤）。
 *    ⚠ 暴击 / 暴伤在 `Stats` 里是**小数**（0.07 / 0.6），
 *      展示必须走百分比口径（`formatPercent`）⇒ 断言形如 `7.0%`。
 * 2. **战技 / 终结技不再有解锁门槛** —— 1★ Lv1 即拥有三个技能。
 *    ⇒ 这里用**1★ 的队伍**做实战探针：门槛取消前这支队只能放普攻。
 *
 * ⚠ 断言前必须等目标**渲染出来**（铁律 #13）：SPA 走 hash 路由，
 *   `page.goto('/#/xxx')` 是同文档导航 ⇒ `networkidle` 立刻满足但 Vue 还没渲染。
 */
test.setTimeout(120_000)

const TEAM = ['napoleon', 'xiangyu', 'libai', 'hanxin', 'zhugeliang', 'jeannedarc'] as const

/** **1★** 的队伍（等级给到 60，保证能活过终极技的 3 格蓄力） */
function giveRookieTeam(save: Parameters<typeof giveTeam>[0]): void {
  giveTeam(save, TEAM, 60)
}

test.describe('卡面六维（暴击 / 暴伤）', () => {
  test('英灵详情页的属性面板显示暴击与暴伤，百分比带一位小数', async ({ page }) => {
    await importFixture(page, 'stat', (save) => {
      giveRookieTeam(save)
    })

    await page.goto('/#/hero/xiangyu')
    const grid = page.getByTestId('hero-stat-grid')
    await expect(grid).toBeVisible()

    // 六项都在
    for (const key of ['atk', 'def', 'hp', 'spd', 'crit', 'cdmg']) {
      await expect(grid.locator(`[data-stat="${key}"]`)).toBeVisible()
    }
    await expect(grid.locator('[data-stat="crit"]')).toContainText('暴击')
    await expect(grid.locator('[data-stat="cdmg"]')).toContainText('暴伤')

    // ⚠ 百分比口径：形如 7.0%（一位小数），**不是** "0"（formatNumber 会地板成 0）
    await expect(grid.locator('[data-stat="crit"] b')).toHaveText(/^\d+\.\d%$/)
    await expect(grid.locator('[data-stat="cdmg"] b')).toHaveText(/^\d+\.\d%$/)
  })

  test('速览抽屉显示同样的六维，且数值与详情页一致', async ({ page }) => {
    await importFixture(page, 'peek', (save) => {
      giveRookieTeam(save)
    })

    // 详情页
    await page.goto('/#/hero/xiangyu')
    const grid = page.getByTestId('hero-stat-grid')
    await expect(grid).toBeVisible()
    const detailCrit = await grid.locator('[data-stat="crit"] b').innerText()
    const detailCdmg = await grid.locator('[data-stat="cdmg"] b').innerText()

    // 圣殿 → 速览抽屉（点卡片先开抽屉，不直接跳页）
    await page.goto('/#/temple')
    await page.getByTestId('temple-hero-xiangyu').click()
    const sheet = page.getByTestId('temple-peek-sheet')
    await expect(sheet).toBeVisible()
    const peekGrid = page.getByTestId('peek-stat-grid')
    await expect(peekGrid).toBeVisible()

    await expect(peekGrid.locator('[data-stat="crit"]')).toContainText('暴击')
    await expect(peekGrid.locator('[data-stat="cdmg"]')).toContainText('暴伤')
    // ⚠ 同一份口径（`heroFinalStats`）⇒ 两处数值必须逐字相同
    expect(await peekGrid.locator('[data-stat="crit"] b').innerText()).toBe(detailCrit)
    expect(await peekGrid.locator('[data-stat="cdmg"] b').innerText()).toBe(detailCdmg)
  })
})

test.describe('窄机型（360px）不溢出', () => {
  test('360px 视口下六宫格与速览抽屉都不横向溢出', async ({ page }) => {
    // ⚠ 窄机型才是布局的真考场：360px 比默认的 393px（Pixel 5）还窄 33px。
    //   「六项能不能全放下」只在最窄机型上验得出来。
    await page.setViewportSize({ width: 360, height: 800 })
    await importFixture(page, 'narrow', (save) => {
      giveRookieTeam(save)
    })

    await page.goto('/#/hero/xiangyu')
    const grid = page.getByTestId('hero-stat-grid')
    await expect(grid).toBeVisible()
    const detailOverflow = await grid.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(detailOverflow, '详情页属性六宫格横向溢出').toBeLessThanOrEqual(1)
    await expectSixCellsInViewport(grid, '.stat-cell', 360)

    // 速览抽屉同理
    await page.goto('/#/temple')
    await page.getByTestId('temple-hero-xiangyu').click()
    const peekGrid = page.getByTestId('peek-stat-grid')
    await expect(peekGrid).toBeVisible()
    const peekOverflow = await peekGrid.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(peekOverflow, '速览抽屉属性六宫格横向溢出').toBeLessThanOrEqual(1)
    await expectSixCellsInViewport(peekGrid, '.peek-stat', 360)
  })
})

/** 断言六格都在视口内（横向不裁切） */
async function expectSixCellsInViewport(
  grid: Locator,
  cellSelector: string,
  viewportWidth: number,
): Promise<void> {
  const boxes = await grid.locator(cellSelector).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right }
    }),
  )
  expect(boxes, '六宫格应当是六格').toHaveLength(6)
  for (const b of boxes) {
    expect(b.left, '格子左侧被裁掉').toBeGreaterThanOrEqual(-1)
    expect(b.right, '格子右侧被裁掉').toBeLessThanOrEqual(viewportWidth + 1)
  }
}

test.describe('技能不再有解锁门槛', () => {
  test('技能面板不再写「解锁：X★ · LvY」，改显等级上限', async ({ page }) => {
    await importFixture(page, 'unlock', (save) => {
      giveRookieTeam(save)
    })

    await page.goto('/#/hero/xiangyu')
    const skills = page.getByTestId('hero-skills')
    await expect(skills).toBeVisible()

    // 门槛已取消 ⇒ 不再有「解锁：」这行
    await expect(skills).not.toContainText('解锁：')
    // 真正会挡住玩家的是**等级上限**
    await expect(skills).toContainText('等级上限')
    // 终结技没有冷却 ⇒ 写「蓄满释放」而不是「冷却 0 回合」
    await expect(skills).toContainText('蓄满释放')
  })

  test('1★ 的队伍也能放出战技与终结技（不只是文案改了）', async ({ page }) => {
    await importFixture(page, 'nogate', (save) => {
      giveRookieTeam(save)
    })

    // 第 31 关 = 第 1 章 BOSS（够肉 ⇒ 能活到终极技蓄满 3 格）
    await page.goto('/#/stage/31')
    await expect(page.getByTestId('stage-detail-modal')).toBeVisible()
    await page.getByRole('button', { name: '战斗预览', exact: true }).click()
    await expect(page.locator('canvas.battle-canvas')).toBeVisible()

    // 跳到结束 ⇒ 完整战报
    await page.getByRole('button', { name: '跳过', exact: true }).click()

    const log = page.getByTestId('battle-log-list')
    await expect(log).toBeVisible()
    // 项羽的战技 / 终极技：门槛取消前，1★ 队伍**永远放不出**这两个
    await expect(log).toContainText('横扫', { timeout: 30_000 })
    await expect(log).toContainText('力拔千钧', { timeout: 30_000 })
  })
})

test.describe('英灵详情的主线搭档', () => {
  test('显示指定搭档与当前编队的激活状态，与阵位页一致', async ({ page }) => {
    await importFixture(page, 'pair', (save) => {
      // 项羽和樊哙同时上阵；韩信的搭档张良只持有；李白的搭档蔡文姬未持有
      giveTeam(save, ['xiangyu', 'fankuai', 'hanxin', 'libai', 'zhangliang'])
      save.team.slots[4] = null
      delete save.heroes.caiwenji
    })

    const cases = [
      { id: 'xiangyu', pair: 'xiangyu_fankuai', name: '破阵', tag: '已激活', partner: '樊哙 · 已上阵' },
      { id: 'hanxin', pair: 'hanxin_zhangliang', name: '合围', tag: '1 / 2', partner: '张良 · 已持有，待上阵' },
      { id: 'libai', pair: 'libai_caiwenji', name: '乘隙', tag: '1 / 2', partner: '蔡文姬 · 未持有' },
      // 本人不在编队里也没有招募，同样看得到搭档
      { id: 'caiwenji', pair: 'libai_caiwenji', name: '乘隙', tag: '1 / 2', partner: '李白 · 已上阵' },
    ]
    for (const c of cases) {
      await page.goto('/#/hero/' + c.id)
      const panel = page.locator('[data-part="bonds"]')
      await expect(panel.getByTestId('team-bond-progress-' + c.pair)).toHaveText(c.tag)
      // 每位英灵只有一条搭档，不再混入竞技场的职业、五行羁绊
      await expect(panel.getByTestId('bond-line')).toHaveCount(1)
      await expect(panel).toContainText(c.name)
      await expect(panel).toContainText(c.partner)
      if (c.tag === '已激活') await expect(panel).not.toContainText('还差')
      else await expect(panel).toContainText('还差 1 位上阵')
    }

    await page.goto('/#/formation')
    await openFormationMore(page, 'bond-open')
    const sheet = page.getByTestId('team-bond-sheet')
    for (const c of cases) {
      await expect(sheet.getByTestId('team-bond-progress-' + c.pair)).toHaveText(c.tag)
    }
  })
})
