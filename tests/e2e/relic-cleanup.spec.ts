/**
 * **遗物「一键清理」三段式**（背包页 · v17）。
 *
 * ## 这条用例守什么
 *
 * 旧版那个「一键清理 1 级」是**一点即执行**：条件写死、没有预览、没有确认
 * ⇒ 误触即损失遗物。v17 改成：
 *
 * ```
 * ① 选条件（草稿）→ ② 预览（服务端算）→ ③ 二次确认 → 才执行
 * ```
 *
 * ⚠ **稀有度是「≤ 阈值」**（与等级上限同构）：`≤R` 命中 **R + N**，
 *   `≤SR` 命中 SR + R + N，「不限」= 全清。
 *   （旧版是「精确匹配」的多选：勾 R 只清 R，要清 R+N 得手动勾两档。）
 *
 * 这里守的是**三道闸门都真的在**：
 *   ① 没有预览时，「清理 N 件」是**禁用**的；
 *   ② 改任一筛选条件 ⇒ **预览立即作废**（防止「预览 A 条件、执行 B 条件」）；
 *   ③ 二次确认框**取消 ⇒ 仓库一个字节都没变**；**确认 ⇒ 仓库真的少了**。
 *
 * ⚠ 仓库事实一律**问服务端**（`GET /api/relics` 的 total）——
 *   客户端镜像里只有已装备遗物，从 DOM 上刮数字会读到 0（铁律 #8 / #16）。
 */
import { test, expect, type Page } from '@playwright/test'
import type { SaveData } from '../../src/core/model/types.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { RELIC_INDEX } from '../../src/core/config/relics.ts'
import { makeRelicUid } from '../../src/core/systems/relic.ts'
import { RELIC } from '../../src/core/config/economy.ts'
import { E2E_API_BASE, dismissOfflineReport, giveTeam, importFixture } from './helpers'

test.use({ viewport: { width: 360, height: 640 } })

test.setTimeout(120_000)

/**
 * 前置遗物（**确定**的构成，断言才能写死数字）。
 *
 * | 遗物 | 套装 | 稀有度 | 等级 | 状态 |
 * |---|---|---|---|---|
 * | zhanshen_1 | 战神 | SSR | 1 | 可清 |
 * | zhanshen_2 | 战神 | SR | 1 | 可清 |
 * | zhanshen_3 | 战神 | R | 1 | 可清 |
 * | zhanshen_4 | 战神 | R | 1 | 可清 |
 * | zhanshen_5 | 战神 | N | 1 | **锁定** |
 * | bingjie_3 | 冰界 | R | 1 | **已装备** |
 * | zhanshen_1(L20) | 战神 | SSR | 20 | 可清（等级 > 1 ⇒ 默认条件不命中） |
 *
 * ⇒ 默认条件（等级 ≤1、稀有度不限、套装不限）下：**命中 4 件、跳过 2 件**。
 */
const FIXTURE_RELICS = [
  { defId: 'set_zhanshen_1', level: 1 },
  { defId: 'set_zhanshen_2', level: 1 },
  { defId: 'set_zhanshen_3', level: 1 },
  { defId: 'set_zhanshen_4', level: 1 },
  { defId: 'set_zhanshen_5', level: 1 },
  { defId: 'set_bingjie_3', level: 1 },
  { defId: 'set_zhanshen_1', level: 20 },
] as const

/** 前置存档（走 `save.import`，不碰数据库） */
function seedCleanupFixture(save: SaveData): void {
  // 一名英灵（用来挂「已装备」那件遗物）
  giveTeam(save, ['xiangyu'], 30)

  save.relics = FIXTURE_RELICS.map((r, index) => {
    const def = RELIC_INDEX.get(r.defId)
    return {
      uid: makeRelicUid(index + 1),
      defId: r.defId,
      level: r.level,
      // ⚠ 导入校验要求副词条与词条池**逐字段相等**（stat/kind/zone/value）
      subStats: (def?.subStatPool ?? []).slice(0, 2),
      locked: false,
    }
  })
  save.relicSeq = save.relics.length

  // 第 5 件锁定
  save.relics[4].locked = true
  // 第 6 件（冰界 R）已装备给 xiangyu
  save.equipped['xiangyu#0'] = { heroId: 'xiangyu', relicId: save.relics[5].uid }
}

/**
 * 服务端仓库件数（**直接问接口**，不导航页面）。
 *
 * ⚠ 不能用 `relicTotal(page)`：它会「先离开铸造页再回来」，
 *   导航会把抽屉关掉 ⇒ 后面就点不到「清理」了。
 */
async function serverTotal(token: string): Promise<number> {
  const res = await fetch(`${E2E_API_BASE}/api/relics?page=1&size=1`, {
    headers: { authorization: `Bearer ${token}` },
  })
  const body = (await res.json()) as { total: number }
  return body.total
}

/** 打开背包的遗物分类并拉起清理抽屉 */
async function openCleanupSheet(page: Page): Promise<void> {
  await page.goto('/#/forge?tab=relics')
  await expect(page.getByTestId('relic-open').first()).toBeVisible()
  await dismissOfflineReport(page)
  await page.getByTestId('relic-cleanup-open').click()
  await expect(page.getByTestId('relic-cleanup-sheet')).toBeVisible()
}

test.describe('遗物一键清理：条件 → 预览 → 二次确认', () => {
  test('没有预览时，「清理 N 件」是禁用的（不能一点就删）', async ({ page }) => {
    const { token } = await importFixture(page, 'clnpick', seedCleanupFixture)
    await openCleanupSheet(page)

    const run = page.getByTestId('relic-cleanup-run')
    await expect(run).toBeVisible()
    await expect(run).toBeDisabled()
    // 还没预览 ⇒ 预览区不存在
    await expect(page.getByTestId('relic-cleanup-result')).toHaveCount(0)

    expect(await serverTotal(token)).toBe(FIXTURE_RELICS.length)
  })

  test('预览给出件数 / 返还银两 / 稀有度构成 / 跳过提示', async ({ page }) => {
    await importFixture(page, 'clnprev', seedCleanupFixture)
    await openCleanupSheet(page)

    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-result')).toBeVisible()

    // 默认条件（等级 ≤1）：命中 4 件、跳过 2 件（锁定 1 + 已装备 1）
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('4')
    await expect(page.getByTestId('relic-cleanup-skipped')).toContainText('2')
    // 稀有度构成：SSR 1 · SR 1 · R 2（N 那件被锁了，不在里面）
    await expect(page.getByTestId('relic-cleanup-rarity-breakdown')).toContainText('SSR 1')
    await expect(page.getByTestId('relic-cleanup-rarity-breakdown')).toContainText('SR 1')
    await expect(page.getByTestId('relic-cleanup-rarity-breakdown')).toContainText('R 2')
    // 返还银两必须大于 0（分解只返银两）
    await expect(page.getByTestId('relic-cleanup-silver')).not.toHaveText('0')

    // 预览出来后「清理」才可点
    await expect(page.getByTestId('relic-cleanup-run')).toBeEnabled()
    await expect(page.getByTestId('relic-cleanup-run')).toContainText('清理 4 件')
  })

  test('稀有度是「≤ 阈值」：≤R 命中 R 与 N（不是只命中 R）', async ({ page }) => {
    await importFixture(page, 'clnrty', seedCleanupFixture)
    await openCleanupSheet(page)

    // ≤N ⇒ 只剩战神那件 N，但它**被锁定** ⇒ 命中 0 件、跳过 1 件
    await page.getByTestId('relic-cleanup-rarity-N').click()
    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('0')
    await expect(page.getByTestId('relic-cleanup-skipped')).toContainText('1')

    // ≤R ⇒ **R 与 N 都命中**（N 那件被锁 ⇒ 不进候选，但计入跳过）
    await page.getByTestId('relic-cleanup-rarity-R').click()
    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('2')
    // 冰界那件 R 已装备 + 战神那件 N 已锁定 ⇒ 两件都被保护跳过
    await expect(page.getByTestId('relic-cleanup-skipped')).toContainText('2')
    // 构成里只有 R（**没有 N**：N 那件被保护，不进候选）
    await expect(page.getByTestId('relic-cleanup-rarity-breakdown')).toContainText('R 2')

    // ≤SR ⇒ SR 也进来 ⇒ 3 件
    await page.getByTestId('relic-cleanup-rarity-SR').click()
    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('3')

    // 「不限」⇒ 回到 4 件
    await page.getByTestId('relic-cleanup-rarity-all').click()
    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('4')
  })

  test('改任一筛选条件 ⇒ 预览立即作废（必须重新预览）', async ({ page }) => {
    await importFixture(page, 'clninv', seedCleanupFixture)
    await openCleanupSheet(page)

    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('4')

    // 改成「稀有度 ≤R」⇒ 预览作废
    await page.getByTestId('relic-cleanup-rarity-R').click()
    await expect(page.getByTestId('relic-cleanup-result')).toHaveCount(0)
    await expect(page.getByTestId('relic-cleanup-run')).toBeDisabled()

    // 重新预览 ⇒ 件数变成 2（战神那两件 R；Lv20 那件被等级上限挡住）
    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('2')

    // 改等级上限（不限）⇒ 预览再次作废
    await page.getByTestId(`relic-cleanup-level-${RELIC.MAX_LEVEL}`).click()
    await expect(page.getByTestId('relic-cleanup-result')).toHaveCount(0)
    await expect(page.getByTestId('relic-cleanup-run')).toBeDisabled()
  })

  test('二次确认点「取消」⇒ 仓库一个字节都没变', async ({ page }) => {
    const { token } = await importFixture(page, 'clnccl', seedCleanupFixture)
    await openCleanupSheet(page)

    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('4')

    await page.getByTestId('relic-cleanup-run').click()
    await expect(page.getByTestId('relic-cleanup-confirm')).toBeVisible()
    await expect(page.getByTestId('relic-cleanup-confirm-count')).toHaveText('4')

    await page.getByTestId('relic-cleanup-confirm-cancel').click()
    await expect(page.getByTestId('relic-cleanup-confirm')).toHaveCount(0)

    // 仓库一件都没少
    expect(await serverTotal(token)).toBe(FIXTURE_RELICS.length)
  })

  test('二次确认点「确认清理」⇒ 仓库真的少了（且锁定件 / 已装备件还在）', async ({ page }) => {
    const { token } = await importFixture(page, 'clnrun', seedCleanupFixture)
    await openCleanupSheet(page)

    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('4')

    await page.getByTestId('relic-cleanup-run').click()
    await expect(page.getByTestId('relic-cleanup-confirm')).toBeVisible()
    await page.getByTestId('relic-cleanup-confirm-run').click()

    // 抽屉自己关掉
    await expect(page.getByTestId('relic-cleanup-sheet')).toHaveCount(0)

    // 命中 4 件被清掉，锁定件与已装备件留下 ⇒ 7 - 4 = 3
    expect(await serverTotal(token)).toBe(FIXTURE_RELICS.length - 4)

    // 剩下的 3 件 = 锁定的 N + 已装备的冰界 R + Lv20 的 SSR
    const res = await fetch(`${E2E_API_BASE}/api/relics?page=1&size=20`, {
      headers: { authorization: `Bearer ${token}` },
    })
    const body = (await res.json()) as {
      items: { defId: string; level: number; locked: boolean }[]
    }
    expect(body.items).toHaveLength(3)
    expect(body.items.filter((r) => r.locked)).toHaveLength(1)
    expect(body.items.map((r) => r.level).sort()).toEqual([1, 1, 20])
  })

  test('套装筛选：只清选中的那个套装', async ({ page }) => {
    const { token } = await importFixture(page, 'clnset', seedCleanupFixture)
    await openCleanupSheet(page)

    // 只勾「冰界」⇒ 冰界那件是**已装备** ⇒ 命中 0 件（保护件不进候选）
    await page.getByTestId('relic-cleanup-set-set_bingjie').click()
    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('0')
    // 命中 0 件 ⇒ 「清理」不可点
    await expect(page.getByTestId('relic-cleanup-run')).toBeDisabled()

    // 勾「战神」⇒ 战神里 4 件可清（1 件锁定）
    await page.getByTestId('relic-cleanup-set-set_zhanshen').click()
    await page.getByTestId('relic-cleanup-preview').click()
    await expect(page.getByTestId('relic-cleanup-count')).toHaveText('4')
    expect(await serverTotal(token)).toBe(FIXTURE_RELICS.length)
  })
})
