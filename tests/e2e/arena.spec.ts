/**
 * 竞技结算幂等（**同一个挑战号只结算一次**）。
 *
 * 端到端走**真实后端**（真实 SQLite + 真实动作层），验的是：
 *
 * 1. **同一挑战号不重复结算**：同一个 `challengeId` 发两次（actionId 不同）
 *    ⇒ 对战分只涨一次，回包里带 `replayed` 标记；
 * 2. **换挑战号正常结算**：上一场的凭据不挡新挑战；
 * 3. **界面连点**：连点两下「发起挑战」⇒ 只发一个请求、只结算一次。
 *
 * ## 为什么要有这条
 *
 * 传输层的 `actionId` 客户端每次发请求都新生成 ⇒ 挡不住「玩家连点两下」。
 * 挑战号（`challengeId`）是**业务层**的挑战身份：同一次挑战重发多少次都只结算一次。
 */
import { expect, test } from '@playwright/test'
import {
  E2E_API_BASE,
  cachedSaveOf,
  giveTeam,
  importFixture,
  postAction,
} from './helpers.ts'

/** 拉服务端存档（权威版本） */
async function pullSave(accessToken: string): Promise<any> {
  const res = await fetch(`${E2E_API_BASE}/api/save`, {
    headers: { authorization: `Bearer ${accessToken}` },
  })
  if (res.status === 404) return null
  const body = (await res.json()) as { payload: string }
  return JSON.parse(body.payload)
}

/** 一支能进竞技的队伍（竞技只读星级 / 技能 / 套装，与等级无关） */
const TEAM = ['xiangyu', 'hanxin', 'libai', 'fanli', 'zhangliang', 'zhugeliang']

test.describe('竞技结算幂等', () => {
  test('同一个挑战号发两次 ⇒ 只结算一次（对战分只涨一次）', async ({ page }) => {
    const { token } = await importFixture(page, 'arena', (save) => {
      giveTeam(save, TEAM, 60)
    })

    const first = await postAction(token, 'a-first', {
      type: 'arena.settle',
      challengeId: 'e2e-challenge-1',
    })
    expect(first.ok).toBe(true)

    const mid = await pullSave(token)
    const pointsAfterFirst = mid.arena.pvpPoints
    expect(pointsAfterFirst).toBeGreaterThan(0)

    // ⚠ **actionId 不同**（这正是「连点两下」的样子），挑战号相同
    const second = await postAction(token, 'a-second', {
      type: 'arena.settle',
      challengeId: 'e2e-challenge-1',
    })
    expect(second.ok).toBe(true)

    const after = await pullSave(token)
    // ⚠ 对战分**没有**再涨一次
    expect(after.arena.pvpPoints).toBe(pointsAfterFirst)
    // ⚠ 回包里带 `replayed` 标记（界面据此告诉玩家「未重复计分」）
    expect((second.result as { replayed?: boolean })?.replayed).toBe(true)
    expect((first.result as { replayed?: boolean })?.replayed).toBeUndefined()
  })

  test('换挑战号 ⇒ 正常结算（上一场的凭据不挡新挑战）', async ({ page }) => {
    const { token } = await importFixture(page, 'arena', (save) => {
      giveTeam(save, TEAM, 60)
    })

    await postAction(token, 'a-c1', { type: 'arena.settle', challengeId: 'e2e-challenge-a' })
    const mid = await pullSave(token)
    const pointsAfterFirst = mid.arena.pvpPoints

    const second = await postAction(token, 'a-c2', {
      type: 'arena.settle',
      challengeId: 'e2e-challenge-b',
    })
    expect(second.ok).toBe(true)

    const after = await pullSave(token)
    expect(after.arena.pvpPoints).toBeGreaterThan(pointsAfterFirst)
    expect((second.result as { replayed?: boolean })?.replayed).toBeUndefined()
  })

  test('请求还在飞时再点一下 ⇒ 只发一个请求、只结算一次', async ({ page }) => {
    const { accountId, token } = await importFixture(page, 'arena', (save) => {
      giveTeam(save, TEAM, 60)
    })

    // ⚠ 数一数**真正发出去的**竞技结算请求（心跳也走 /api/action，按负载区分）
    let settleRequests = 0
    page.on('request', (req) => {
      if (req.method() !== 'POST' || !req.url().includes('/api/action')) return
      if ((req.postData() ?? '').includes('arena.settle')) settleRequests++
    })

    // ⚠ 把竞技结算的**响应**拖慢 1.5 秒 ⇒ 第一下点击必然还在飞，
    //   第二下点击就落在「请求在飞」这个窗口里（不然本地往返只要十几毫秒，
    //   第一下早就结算完了，第二下会被当成**新挑战**——那是另一种情况，见下一条）。
    await page.route('**/api/action', async (route) => {
      if ((route.request().postData() ?? '').includes('arena.settle')) {
        await new Promise((resolve) => setTimeout(resolve, 1_500))
      }
      await route.continue()
    })

    await page.goto('/#/arena')
    await page.waitForLoadState('networkidle')
    const button = page.getByTestId('arena-challenge')
    await expect(button).toBeVisible()

    const before = await pullSave(token)
    await button.dispatchEvent('click')
    // ⚠ 按钮在请求期间是禁用的（界面层第一道防线）
    await expect(button).toBeDisabled()
    // ⚠ 用 `dispatchEvent` 再点一下：它**绕过 disabled**，
    //   模拟「脚本 / 回车键 / 手快」这类真实存在的重复触发。
    //   （普通 `click()` 会等按钮重新可用 ⇒ 那是第二次挑战，不是连点。）
    await button.dispatchEvent('click')

    await page.getByTestId('battle-skip').click()
    await expect(page.getByTestId('arena-result')).toBeVisible({ timeout: 15_000 })
    const after = await pullSave(token)
    // ⚠ 界面层的第一道防线：请求期间按钮禁用 ⇒ 连点**只发一个请求**
    expect(settleRequests, '连点两下不应发出第二个竞技结算请求').toBe(1)
    // ⚠ 一次结算 = 胜 +20 / 负 +5；连点两下会变成 +40 / +10（甚至 +25）
    const delta = after.arena.pvpPoints - before.arena.pvpPoints
    expect([5, 20], `连点两下只应结算一次（实际对战分 +${delta}）`).toContain(delta)

    // 客户端缓存与服务端一致（没有第二场挑战混进来）
    const cached = await cachedSaveOf(page, accountId)
    expect(cached?.arena?.pvpPoints).toBe(after.arena.pvpPoints)
  })

  test('结算完立刻再点一下 ⇒ 不重复计分（连点保护窗口内复用同一个挑战号）', async ({ page }) => {
    const { token } = await importFixture(page, 'arena', (save) => {
      giveTeam(save, TEAM, 60)
      save.settings.skipAnim = true
    })

    await page.goto('/#/arena')
    await page.waitForLoadState('networkidle')
    const button = page.getByTestId('arena-challenge')
    await expect(button).toBeVisible()

    const before = await pullSave(token)
    await button.dispatchEvent('click')
    // ⚠ 等结果面板出现 ⇒ 服务端已结算、客户端已记下「连点保护窗口」
    await expect(page.getByTestId('arena-result')).toBeVisible({ timeout: 15_000 })
    const mid = await pullSave(token)
    expect(mid.arena.pvpPoints).toBeGreaterThan(before.arena.pvpPoints)

    // ⚠ 窗口内（1 秒）立刻再点 ⇒ 复用同一个挑战号 ⇒ 服务端**回放**，
    //   对战分**不再涨**（界面会写明「已结算过 · 未重复计分」）
    await button.dispatchEvent('click')
    await expect(page.getByTestId('arena-result')).toContainText('未重复计分', { timeout: 15_000 })

    const after = await pullSave(token)
    expect(after.arena.pvpPoints, '连点保护窗口内的第二次点击不应重复计分').toBe(mid.arena.pvpPoints)
  })
})

test.describe('竞技羁绊显示', () => {
  test('写明已激活和还差几人，换阵后跟着变，不列不起作用的效果', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    // 4 名猛将加 2 名谋士，五行俱全
    await importFixture(page, 'arbond', (save) => {
      giveTeam(save, ['xiangyu', 'libai', 'alexander', 'yuefei', 'turing', 'xuanwenjun'])
    })
    await page.goto('/#/arena')
    const box = page.getByTestId('arena-bonds')
    await expect(box).toContainText('已激活 3 / 11')
    const active = page.getByTestId('arena-bond-active')
    await expect(active).toHaveCount(3)
    await expect(active.filter({ hasText: '百战之师' })).toContainText('全队攻击 +9.0%')
    await expect(page.getByTestId('arena-bond-nearest')).toContainText('还差 1 名')
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)

    await page.getByTestId('arena-bond-open').click()
    const sheet = page.getByTestId('team-bond-sheet')
    await expect(sheet.getByTestId('bond-line')).toHaveCount(11)
    await expect(sheet.getByTestId('team-bond-progress-hundred_warriors')).toHaveText('已激活')
    await expect(sheet.getByTestId('team-bond-progress-strategy')).toHaveText('2 / 3')
    await expect(sheet).toContainText('还差 1 名谋士')
    await expect(sheet).not.toContainText(/奇械百工|冷却|治疗|异常/)
    await page.getByTestId('team-bond-close').click()
    await expect(sheet).toHaveCount(0)

    // 撤下一名猛将，百战之师与众志成城一起失效
    await page.goto('/#/formation')
    await page.getByTestId('formation-slot-0').click()
    await page.getByTestId('team-picker-clear-slot').click()
    await page.goto('/#/arena')
    await expect(active.filter({ hasText: '百战之师' })).toHaveCount(0)
    await expect(active.filter({ hasText: '众志成城' })).toHaveCount(0)
    await page.getByTestId('arena-bond-open').click()
    await expect(sheet).toContainText('还差 1 名猛将')
  })
})
