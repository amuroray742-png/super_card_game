import { test, expect, type Page } from '@playwright/test'
import { dismissOfflineReport, importFixture, E2E_API_BASE } from './helpers'
import { applyFormationFixture } from '../../tools/capture/formation-fixture.ts'
import { HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { preferredSlotForRole } from '../../src/core/systems/team.ts'

/**
 * **阵位页「整页零滚动」**（AGENTS.md 铁律 #71）。
 *
 * ## 这条用例守什么
 *
 * 阵位是**决策型**页面（内容固定：6 槽 + 羁绊 + 预设）⇒
 * **整页不许有纵向滚动**（铁律 #68 的口径）。
 *
 * 旧版阵位页是「总览 / 前排 / 后排 / 羁绊（12 条全平铺）/ 预设」五块面板
 * 纵向堆叠 ⇒ 羁绊约 660px，页面被拉到三屏以上，而**编队这个主操作**
 * 只在第一屏；选人还是一个 72 行平铺的居中弹窗。
 *
 * 另外守的是本轮新增的两条动作语义：
 * - **交换两个槽位后两个人都还在**（逐槽增量语义会在这里丢人）；
 * - 编队改动**真的落到了服务端**（不靠 DOM 断言）。
 *
 * ## 首屏判定口径
 *
 * 视口 360×640 − 顶栏 48 − 底栏 58 = **内容区 534px**；
 * 底栏是 `.body` 的 flex 兄弟节点（**不叠内容**）⇒ 首屏底边 = **582px**。
 * 断言「在首屏内」= `boundingBox().y + height ≤ 582`。
 */
test.use({ viewport: { width: 360, height: 640 } })

test.setTimeout(120_000)

/** 首屏内容区的底边（视口高 − 底栏高） */
const FIRST_SCREEN_BOTTOM = 640 - 58

/** 拉服务端存档（**权威版本**，不靠 DOM 断言） */
async function pullSave(token: string): Promise<any> {
  const res = await fetch(`${E2E_API_BASE}/api/save`, {
    headers: { authorization: `Bearer ${token}` },
  })
  if (res.status === 404) return null
  const body = (await res.json()) as { payload: string }
  return JSON.parse(body.payload)
}

/** 导入前置存档（24 位英灵 + 1 套预设；`teamCount` 控制上阵人数） */
async function importFormationFixture(
  page: Page,
  prefix: string,
  teamCount?: number,
): Promise<{ accountId: number; token: string }> {
  return importFixture(page, prefix, (save) =>
    applyFormationFixture(save, Date.now(), teamCount === undefined ? {} : { teamCount }),
  )
}

/** 元素底边是否落在首屏内 */
async function inFirstScreen(page: Page, testId: string): Promise<boolean> {
  const box = await page.getByTestId(testId).boundingBox()
  if (!box) return false
  return box.y + box.height <= FIRST_SCREEN_BOTTOM
}

/** 进阵位页并等它渲染出来 */
async function gotoFormation(page: Page): Promise<void> {
  await page.goto('/#/formation')
  await expect(page.getByTestId('formation-power')).toBeVisible()
  await dismissOfflineReport(page)
}

test.describe('阵位页：整页零滚动 + 三个抽屉', () => {
  test('整页零滚动：内容区装得下 360×640 的可视高度', async ({ page }) => {
    await importFormationFixture(page, 'tmpzero')
    await gotoFormation(page)

    const box = await page.evaluate(() => {
      const el = document.querySelector('.body') as HTMLElement | null
      if (!el) return null
      return { scroll: el.scrollHeight, client: el.clientHeight }
    })
    expect(box, '找不到内容区滚动容器 `.body`').not.toBeNull()
    expect(
      box!.scroll,
      `阵位页出现纵向滚动（内容 ${box!.scroll}px > 可视 ${box!.client}px）⇒ 决策型页面的版面契约破了`,
    ).toBeLessThanOrEqual(box!.client + 1)
  })

  test('概览行 / 操作行 / 6 个槽位都在首屏内', async ({ page }) => {
    await importFormationFixture(page, 'tmpfirst')
    await gotoFormation(page)

    for (const id of [
      'formation-power',
      'formation-team-count',
      'formation-bond-open',
      'formation-charge-hint',
      'formation-autofill',
      'formation-preset-open',
      'formation-order-open',
      'formation-expedition',
    ]) {
      expect(await inFirstScreen(page, id), `「${id}」落在首屏之外`).toBe(true)
    }
    for (let i = 0; i < 6; i++) {
      expect(await inFirstScreen(page, `formation-slot-${i}`), `第 ${i + 1} 槽落在首屏之外`).toBe(true)
    }
  })

  test('点槽位 → 选人抽屉：有战力列，搜索能收敛到 1 行', async ({ page }) => {
    await importFormationFixture(page, 'tmppick', 2)
    await gotoFormation(page)

    await page.getByTestId('formation-slot-2').click()
    const sheet = page.getByTestId('team-picker-sheet')
    await expect(sheet).toBeVisible()

    // ⚠ 旧版的选人列表**不显示战力** ⇒ 玩家无从比较
    await expect(page.getByTestId('team-pick-power').first()).toBeVisible()
    // 推荐阵位也要写出来（core 的 `preferredSlotForRole`）
    await expect(sheet).toContainText('推荐')

    // 搜索命中拼音 id
    await page.getByTestId('team-picker-search').fill('xiangyu')
    await expect(page.locator('.formation-pick-row')).toHaveCount(1)
    await expect(page.locator('.formation-pick-row').first()).toContainText('项羽')
  })

  test('选人后**服务端存档**里的槽位真的换了人', async ({ page }) => {
    const { token } = await importFormationFixture(page, 'tmpplace', 2)
    await gotoFormation(page)

    await page.getByTestId('formation-slot-2').click()
    await expect(page.getByTestId('team-picker-sheet')).toBeVisible()
    await page.getByTestId('team-picker-search').fill('tesla')
    await expect(page.locator('.formation-pick-row')).toHaveCount(1)
    await page.locator('.formation-pick-row').first().click()

    // 抽屉收起
    await expect(page.getByTestId('team-picker-sheet')).toHaveCount(0)

    const save = await pullSave(token)
    expect(save.team.slots[2], '服务端存档里的槽位没换人').toBe('tesla')
    expect(save.team.slots.filter(Boolean)).toHaveLength(3)
  })

  test('一键编队 → 确认框 → 6 槽满，且前后排按定位偏好分', async ({ page }) => {
    const { token } = await importFormationFixture(page, 'tmpauto', 0)
    await gotoFormation(page)

    await expect(page.getByTestId('formation-team-count')).toContainText('上阵 0 / 6')

    await page.getByTestId('formation-autofill').click()
    await expect(page.getByTestId('formation-autofill-dialog')).toBeVisible()
    await page.getByTestId('formation-autofill-apply').click()
    await expect(page.getByTestId('formation-autofill-dialog')).toHaveCount(0)

    const save = await pullSave(token)
    const slots: (string | null)[] = save.team.slots
    expect(slots.filter(Boolean)).toHaveLength(6)

    // 前排 3 位必须是「前排偏好」的定位，后排 3 位必须是「后排偏好」的
    const front = slots.slice(0, 3).filter((id): id is string => id !== null)
    const back = slots.slice(3).filter((id): id is string => id !== null)
    expect(front).toHaveLength(3)
    expect(back).toHaveLength(3)
    for (const id of front) {
      expect(preferredSlotForRole(HERO_INDEX.get(id)!.role), `${id} 不该在前排`).toBe('front')
    }
    for (const id of back) {
      expect(preferredSlotForRole(HERO_INDEX.get(id)!.role), `${id} 不该在后排`).toBe('back')
    }
  })

  test('羁绊写清「还差几个」（铁律 #27：养成规则必须在玩家眼前）', async ({ page }) => {
    await importFormationFixture(page, 'tmpbond')
    await gotoFormation(page)

    // 页面上就有一条提示
    const hint = page.getByTestId('formation-bond-hint')
    await expect(hint).toBeVisible()
    await expect(hint).toContainText('还差')

    await page.getByTestId('formation-bond-open').click()
    const sheet = page.getByTestId('team-bond-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('还差')
    // 前置队伍 3 猛将 ⇒ 百战之师（4 猛将）还差 1
    await expect(sheet).toContainText('百战之师')
  })

  test('预设抽屉：应用预设 → 槽位逐位还原（读服务端存档）', async ({ page }) => {
    const { token } = await importFormationFixture(page, 'tmppreset', 2)
    await gotoFormation(page)

    await page.getByTestId('formation-preset-open').click()
    const sheet = page.getByTestId('team-preset-sheet')
    await expect(sheet).toBeVisible()
    // 预设要写出战力（旧版只有「N/6 槽」）
    await expect(sheet).toContainText('战力')

    await page.locator('[data-testid^="team-preset-apply-"]').first().click()
    await expect(page.getByTestId('team-preset-sheet')).toHaveCount(0)

    const save = await pullSave(token)
    expect(save.team.slots).toEqual([
      'hanxin',
      'xiangyu',
      'libai',
      'turing',
      'zuchongzhi',
      'nangdengel',
    ])
  })

  test('交换两个槽位后**两个人都还在**（增量语义会在这里丢人）', async ({ page }) => {
    const { token } = await importFormationFixture(page, 'tmpswap')
    await gotoFormation(page)

    await page.getByTestId('formation-slot-0').click()
    await expect(page.getByTestId('team-picker-sheet')).toBeVisible()
    await page.getByTestId('team-picker-swap-1').click()
    await expect(page.getByTestId('team-picker-sheet')).toHaveCount(0)

    const save = await pullSave(token)
    expect(save.team.slots[0]).toBe('hanxin')
    expect(save.team.slots[1]).toBe('xiangyu')
    expect(save.team.slots.filter(Boolean), '交换之后少了人').toHaveLength(6)
  })
})
