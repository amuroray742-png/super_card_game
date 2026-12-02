import { test, expect, type Page } from '@playwright/test'
import { giveTeam, importFixture, E2E_API_BASE } from './helpers'

/**
 * **战斗重设计的四个玩家可见入口**（设计稿 §6「玩家应能看到的内容」）。
 *
 * | 入口 | 玩家应能看到的内容 |
 * |---|---|
 * | 关卡详情 | 「每 3 回合末召唤 2 个幻身」等具体规则；预告重击写明作用范围与执行时点 |
 * | 编队与预设 | 默认策略 + 可切换偏好；预计首回合顺序；「拿破仑 → 项羽 · 火生土 · 整军 15% → 18%」 |
 * | 正式战报与回放 | 展开同一次施法可见来源、受益者、效果量 |
 * | 英灵详情 | 个人特长的名称与规则描述 |
 *
 * ⚠ 用例只断言**结构与交互存在**，不依赖具体数值（战斗胜负 / 伤害随养成变化）。
 *   真正要守住的是「玩家真的看得到」——功能通了但玩家看不见，等于没做（铁律 #27）。
 */
test.setTimeout(120_000)

/** 拉服务端存档（**权威版本**，不靠 DOM 断言） */
async function pullSave(token: string): Promise<any> {
  const res = await fetch(`${E2E_API_BASE}/api/save`, {
    headers: { authorization: `Bearer ${token}` },
  })
  if (res.status === 404) return null
  const body = (await res.json()) as { payload: string }
  return JSON.parse(body.payload)
}

/** 一支带相生链的队伍：拿破仑（火）→ 项羽（土）相生 */
const TEAM = ['napoleon', 'xiangyu', 'libai', 'hanxin', 'zhugeliang', 'jeannedarc'] as const

/**
 * 造一支**能放出战技**的队伍。
 *
 * ⚠ 战技曾要 2★ 解锁（`skill.unlockStar`）⇒ 默认的 1★ 队伍永远放不出战技，
 *   也就永远没有「受益者明细」可展开（测试会空过）。
 *   **2026-12-01 起解锁门槛全部取消**（战技 / 终结技 1★ Lv1 即用）⇒
 *   这支队伍现在**即使不升星也放得出战技**；这里仍然升到 4★，
 *   是为了让「受益者明细」这类用例有稳定的战斗形态（满级战技的增益更明显）。
 */
function giveStrongTeam(save: Parameters<typeof giveTeam>[0]): void {
  giveTeam(save, TEAM, 60)
  for (const id of TEAM) save.heroes[id].star = 4
}

/** 进阵位页并等它渲染出来 */
async function gotoFormation(page: Page): Promise<void> {
  await page.goto('/#/formation')
  await expect(page.getByTestId('formation-power')).toBeVisible()
}

test.describe('入口一：编队与预设（战术偏好 + 出手顺序）', () => {
  test('战术偏好：改一项 → 服务端存档真的变了', async ({ page }) => {
    const { token } = await importFixture(page, 'tactic', (save) => {
      giveStrongTeam(save)
    })
    await gotoFormation(page)

    await page.getByTestId('formation-preset-open').click()
    const sheet = page.getByTestId('team-preset-sheet')
    await expect(sheet).toBeVisible()

    // 偏好编辑区在抽屉里（阵位页整页零滚动 ⇒ 新增内容一律进抽屉）
    const block = page.getByTestId('team-tactics')
    await expect(sheet).toContainText('战术偏好')

    // 拿破仑的炮阵有群攻 ⇒ 「群攻时机」这个开关对它可用
    const row = page.getByTestId('team-tactic-napoleon')
    await expect(row).toBeVisible()
    await expect(row).toContainText('群攻时机')

    await page.getByTestId('team-tactic-napoleon-aoe-atLeastTwo').click()

    // ⚠ 落库走服务端动作（铁律 #11）：读**服务端存档**，不读 DOM
    await expect
      .poll(async () => (await pullSave(token))?.team?.tactics?.napoleon?.aoe, { timeout: 10_000 })
      .toBe('atLeastTwo')
  })

  test('出手顺序抽屉：预计首回合顺序 + 相生支援链', async ({ page }) => {
    await importFixture(page, 'order', (save) => {
      giveStrongTeam(save)
    })
    await gotoFormation(page)

    await page.getByTestId('formation-order-open').click()
    const sheet = page.getByTestId('team-order-sheet')
    await expect(sheet).toBeVisible()

    // 顺序：每个上阵的人都要有一行
    await expect(sheet).toContainText('出手顺序')
    for (const id of TEAM) {
      await expect(page.getByTestId(`team-order-item-${id}`)).toBeVisible()
    }

    // 相生支援链：拿破仑（火）→ 项羽（土）
    const link = page.getByTestId('team-support-link-napoleon-xiangyu').filter({hasText:'整军'})
    await expect(link).toBeVisible()
    await expect(link).toContainText('×1.2')
    // 相生链写明「标称量 → 实际量」（设计稿 §6 的算例）
    await expect(link).toContainText('→')
  })
})

test.describe('入口二：关卡详情（机制规则）', () => {
  test('关卡详情里有「机制规则」，预告写明范围与时点', async ({ page }) => {
    await importFixture(page, 'mech', (save) => {
      giveStrongTeam(save)
    })

    // 第 31 关 = 第 1 章 BOSS（荒原巨影：护盾阶段）
    await page.goto('/#/stage/31')
    await expect(page.getByTestId('stage-detail-modal')).toBeVisible()

    await expect(page.getByTestId('stage-mechanics')).toBeVisible()
    await expect(page.getByTestId('stage-mechanics')).toContainText('护盾')
  })

  test('预告重击写明「作用范围 + 执行时点」（可打断）', async ({ page }) => {
    await importFixture(page, 'mechw', (save) => {
      giveStrongTeam(save)
    })

    // 第 124 关 = 第 4 章 BOSS（雷髓之主：落雷重击，蓄力 2 回合）
    await page.goto('/#/stage/124')
    await expect(page.getByTestId('stage-detail-modal')).toBeVisible()

    const mechanics = page.getByTestId('stage-mechanics')
    await expect(mechanics).toBeVisible()
    await expect(mechanics).toContainText('落雷重击')
    await expect(mechanics).toContainText('单体')
    await expect(mechanics).toContainText('2 回合')
    await expect(mechanics).toContainText('打断')
  })
})

test.describe('入口三：正式战报与回放（受益者明细）', () => {
  test('施法条目可展开：受益者 / 标称量 → 实际量 / 相生系数', async ({ page }) => {
    await importFixture(page, 'benef', (save) => {
      giveStrongTeam(save)
    })

    await page.goto('/#/stage/31')
    await expect(page.getByTestId('stage-detail-modal')).toBeVisible()
    await page.getByRole('button', { name: '战斗预览', exact: true }).click()
    await expect(page.locator('canvas.battle-canvas')).toBeVisible()

    // 跳到结束 ⇒ 完整战报
    await page.getByRole('button', { name: '跳过', exact: true }).click()

    // 找一条**带受益者明细**的施法行（整军这类群体增益才有）
    const expandable = page.locator('[data-testid^="log-skill-"]').first()
    await expect(expandable).toBeVisible({ timeout: 20_000 })
    await expandable.click()

    // 展开后能看到「受益者 → 标称量 → 实际量」
    const detail = page.locator('[data-testid^="log-benefits-"]').first()
    await expect(detail).toBeVisible()
    const text = await detail.innerText()
    expect(text.length).toBeGreaterThan(0)
    expect(text).toContain('→')
  })
})

test.describe('入口四：英灵详情（个人特长）', () => {
  test('英灵页有「个人特长」面板，写明规则', async ({ page }) => {
    await importFixture(page, 'trait', (save) => {
      giveStrongTeam(save)
    })

    await page.goto('/#/hero/xiangyu')
    await expect(page.getByTestId('hero-trait')).toBeVisible()
    await expect(page.getByTestId('hero-trait')).toContainText('破阵追亡')
    // 特长描述要写清触发条件（铁律 #27：规则必须在玩家眼前）
    await expect(page.getByTestId('hero-trait')).toContainText('护盾')
  })
})
