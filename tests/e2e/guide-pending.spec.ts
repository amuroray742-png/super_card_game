import { test, expect, type Page } from '@playwright/test'
import type { SaveData } from '../../src/core/model/types.ts'
import { TUTORIAL_MODULES, TUTORIAL_MODULE_INDEX } from '../../src/core/config/tutorial.ts'
import { RELIC_INDEX } from '../../src/core/config/relics.ts'
import { ITEM_BY_ELEMENT } from '../../src/core/config/items.ts'
import { makeRelicUid } from '../../src/core/systems/relic.ts'
import { E2E_API_BASE, dismissOfflineReport, giveTeam, importFixture, markModulesDone } from './helpers'

/**
 * **「未完成的教学」入口**（R6 · 细化稿 §6.6）的端到端用例。
 *
 * ## 这条用例守什么
 *
 * 模块教学**只在玩家进入该模块时**触发、不主动弹窗（§6.1）
 * ⇒ 玩家长期不进那个模块，那条教学就永远悬着、他也永远不知道自己漏了什么。
 * ⇒ 营地页必须给出**兜底发现路径**：「未完成的教学」入口。
 *
 * 五条契约逐条钉住：
 *
 * 1. **有未完成教学时入口出现**，且**没有**未完成教学时**整个隐藏**（§6.6 第 2 条）；
 * 2. **清单列的是「已满足触发条件但尚未完成」的模块**，顺序与 core 模块表一致
 *    （判定走 core 的 `moduleTriggered`，表现层不自己推导）；
 * 3. **点一条直达那个模块**（带必填参数的路由也要跳得过去 ⇒ 靠模块表登记的「直达目标」）；
 * 4. **入口本身不触发任何教学**（§6.6 第 3 条）⇒ 打开清单后服务端存档里
 *    教学进度**一个字节都没变**；
 * 5. **入口永远可达**：哪怕未完成的全是「要仓库统计才触发」的那几条
 *    （统计没到位 ⇒ 清单算成空 ⇒ 入口整个隐藏 ⇒ 玩家永远打不开 ⇒ **铁律 #10 的死锁**）。
 *
 * ⚠ **走 UI，不打 `POST /api/action`**（铁律 #26）：只测动作层会漏掉界面不变量。
 * ⚠ 教学用例的夹具一律 `tutorialDone: false`（教学处于「未完成」状态）。
 */
test.setTimeout(180_000)

/** 火系队员（升星教学用） */
const FIRE_HERO = 'libai'

/**
 * **依赖服务端仓库统计**的两条教学（它们的触发谓词要仓库事实）。
 *
 * ⚠ 客户端镜像里 `save.relics` 只有**已装备**件 ⇒ 这两条**客户端算不出来**
 *   ⇒ 仓库统计没到位 ⇒ 这两条**一次都不会出现**。
 *
 * ⚠ 评审 §14 · B6：原先的第三条（强化补给）已合并进「补给线」⇒
 *   「补给线」不再依赖仓库统计（技能 / 遗物线不需要它）。
 */
const RELIC_ONLY_MODULES = ['relic_equip', 'relic_upgrade']

// ─────────────────────────── 辅助 ───────────────────────────

/**
 * 读**服务端**存档（真相；客户端镜像只是只读缓存）。
 *
 * ⚠ `GET /api/save` 的 `payload` 是**序列化后的字符串** ⇒ 要自己 `JSON.parse`。
 */
async function serverSaveOf(token: string): Promise<SaveData | null> {
  const res = await fetch(`${E2E_API_BASE}/api/save`, {
    headers: { authorization: `Bearer ${token}` },
  })
  const body = (await res.json()) as { payload?: string }
  if (!body.payload) return null
  return JSON.parse(body.payload) as SaveData
}

/** 教学进度子树的**快照**（只留「哪几条完成了」，别的一概不看） */
function doneMap(save: SaveData | null): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  for (const def of TUTORIAL_MODULES) {
    out[def.id] = save?.tutorial?.modules?.[def.id]?.done === true
  }
  return out
}

/** 造一个前置存档（教学处于「未完成」状态） */
async function pendingFixture(
  page: Page,
  prefix: string,
  mutate: (save: SaveData) => void = () => {},
): Promise<{ accountId: number; token: string }> {
  return importFixture(page, prefix, mutate, { tutorialDone: false })
}

/** 进营地页并等列表渲染出来 */
async function gotoTemple(page: Page): Promise<void> {
  await page.goto('/#/temple')
  await expect(page.getByTestId('temple-owned-count')).toBeVisible()
  await dismissOfflineReport(page)
  await expect(page.locator('.hero-cell').first()).toBeVisible()
}

/**
 * 往存档里塞一件遗物（**未装备**）。
 *
 * ⚠ 导入校验要求副词条与词条池**逐字段相等**（`stat` / `kind` / `zone` / `value`）
 *   ⇒ 这里直接抄 `def.subStatPool` 的前两条。
 */
function giveRelic(save: SaveData, defId = 'set_zhanshen_1', level = 1): void {
  const def = RELIC_INDEX.get(defId)
  const uid = makeRelicUid(save.relics.length + 1)
  save.relics = [
    ...save.relics,
    {
      uid,
      defId,
      level,
      subStats: (def?.subStatPool ?? []).slice(0, 2),
      locked: false,
    },
  ]
  save.relicSeq = save.relics.length
}

// ─────────────────────────── 1 · 入口的出现与隐藏 ───────────────────────────

test.describe('未完成的教学 · 入口', () => {
  test('没有未完成的教学时，入口**整个隐藏**', async ({ page }) => {
    // ⚠ 默认夹具把 18 条教学全标成「已完成」⇒ 清单为空 ⇒ 入口不该出现
    await importFixture(page, 'gpHidden', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
    })

    await gotoTemple(page)
    await expect(page.getByTestId('guide-pending-entry')).toHaveCount(0)
  })

  test('有待完成的教学时：入口出现、角标是**圆点**（条数在可访问名与抽屉里），清单按模块表顺序', async ({ page }) => {
    await pendingFixture(page, 'gpList', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
    })

    await gotoTemple(page)

    const entry = page.getByTestId('guide-pending-entry')
    await expect(entry).toBeVisible()
    // ⚠ 可见文案取**短名**「教学」（360px 的概览行塞不下全称 ⇒ 会把 CTA 折行）
    //   ⇒ **全称必须留在可访问名里**（读屏 / 长按提示都拿得到）
    await expect(entry).toHaveAttribute('aria-label', /未完成的教学/)

    // ⚠ 评审 §14 · B5：角标是**圆点**，不是计数 ——
    //   一个大数字在概览行里和「今日可领补给」「可打首领」这类**真目标**抢显著度，
    //   而且它提醒的是**没做完的事**（玩家悔恨感）。
    await expect(page.getByTestId('guide-pending-dot')).toBeVisible()
    await expect(page.getByTestId('guide-pending-count')).toHaveCount(0)
    // ⚠ 入口的**可见文字**里不许再出现条数
    expect((await entry.innerText()).trim(), '可见文字里还有条数（角标没改成圆点）').not.toMatch(/\d/)

    await entry.click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()

    const rows = page.locator('.pending-row')
    const count = await rows.count()
    expect(count, '清单是空的 ⇒ 入口不该出现').toBeGreaterThan(0)

    // ⚠ **条数没有丢**：在可访问名里，也在**抽屉头部**里（清单内部仍显示条数）
    //   —— 与清单行数**同一份口径**，不许两处各算一套
    const label = await entry.getAttribute('aria-label')
    expect(label, '可访问名里没有条数').toContain(`${count} 条`)
    await expect(page.locator('.pending-total')).toContainText(`${count} 条`)

    // ⚠ 顺序必须与 **core 模块表**一致（唯一一份顺序口径）
    const order: string[] = TUTORIAL_MODULES.map((d) => d.id)
    const rendered: string[] = []
    for (const row of await rows.all()) {
      const testid = await row.getAttribute('data-testid')
      const id = testid?.replace('guide-pending-item-', '') ?? ''
      rendered.push(id)
    }
    expect(rendered.length).toBe(count)
    const positions = rendered.map((id) => order.indexOf(id))
    for (const p of positions) expect(p, '清单里有不在模块表里的模块').toBeGreaterThanOrEqual(0)
    for (let i = 1; i < positions.length; i += 1) {
      expect(positions[i], '清单顺序与模块表不一致').toBeGreaterThan(positions[i - 1])
    }

    // 标题取 **core 模块表**（唯一一份；用例里不另写一遍文案）
    const def = TUTORIAL_MODULE_INDEX.get('temple_roster')
    expect(def, '「营地名册」不在模块表里').toBeTruthy()
    await expect(page.getByTestId('guide-pending-item-temple_roster')).toContainText(def!.title)
  })

  test('打开清单**不触发**任何教学（服务端存档一个字节都没变）', async ({ page }) => {
    const { token } = await pendingFixture(page, 'gpNoTrigger', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
    })

    await gotoTemple(page)
    const before = doneMap(await serverSaveOf(token))

    await page.getByTestId('guide-pending-entry').click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()
    await page.getByTestId('guide-pending-close').click()
    await expect(page.getByTestId('guide-pending-sheet')).toHaveCount(0)

    // ⚠ 入口**不是「进入模块」** ⇒ 教学进度不许有任何变化
    expect(doneMap(await serverSaveOf(token))).toEqual(before)
    expect(before.temple_roster, '夹具本该让「营地名册」处于未完成').toBe(false)
  })

  test('遗物两条是**唯一**未完成时，入口**仍然出现**（不许因为仓库统计没到位就整个隐藏）', async ({ page }) => {
    await pendingFixture(page, 'gpRelicOnly', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      giveRelic(save)
      save.items.relicStoneTier1 = 5
      // ⚠ 只留遗物三条未完成 ⇒ 清单里只剩它们
      //   ⇒ 入口的可见性**完全依赖服务端仓库统计**（客户端镜像里只有已装备件）
      //   ⇒ 仓库统计没到位 ⇒ 清单算成空 ⇒ 入口**整个隐藏**
      //      ⇒ 玩家永远打不开清单 ⇒ 统计也就永远拉不到（铁律 #10 的死锁）。
      markModulesDone(
        save,
        TUTORIAL_MODULES.map((d) => d.id).filter((id) => !RELIC_ONLY_MODULES.includes(id)),
      )
    })

    await gotoTemple(page)
    await expect(page.getByTestId('guide-pending-entry')).toBeVisible()

    await page.getByTestId('guide-pending-entry').click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()
    // 遗物两条的触发谓词要**服务端仓库统计** ⇒ 统计到位了它们才在清单里
    await expect(page.getByTestId('guide-pending-item-relic_equip')).toBeVisible()
    await expect(page.getByTestId('guide-pending-item-relic_upgrade')).toBeVisible()
  })
})

// ─────────────────────────── 2 · 点击直达 ───────────────────────────

test.describe('未完成的教学 · 点击直达', () => {
  test('点「队员升星」⇒ 落到队员详情页（带参数的路由也跳得过去）', async ({ page }) => {
    await pendingFixture(page, 'gpJump', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      // ⚠ 「队员升星」的触发谓词要**同名碎片够** ⇒ 不给碎片这条根本不在清单里
      save.player.shards[FIRE_HERO] = 20
    })

    await gotoTemple(page)
    await page.getByTestId('guide-pending-entry').click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()

    await page.getByTestId('guide-pending-item-hero_star').click()

    // ⚠ `/hero/:id` **带必填参数** ⇒ 光有路由名跳不过去 ⇒ 靠模块表登记的「直达目标」
    await expect(page).toHaveURL(new RegExp(`/#/hero/${FIRE_HERO}$`))
    await expect(page.getByTestId('upgrade-star')).toBeVisible()

    // 抽屉关掉了（它贴底、盖住一整块 ⇒ 留着会挡住目标页面）
    await expect(page.getByTestId('guide-pending-sheet')).toHaveCount(0)
  })

  test('点「遗物强化」⇒ 落到遗物仓库（仓库走服务端分页，没有单件 uid 可跳）', async ({ page }) => {
    await pendingFixture(page, 'gpRelic', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      // ⚠ 「遗物强化」的触发谓词要「仓库里**有可强化的遗物**」
      //   ⇒ 光有遗物不够，还得有强化石（`canUpgradeRelic` 要材料 + 银两都够）
      giveRelic(save)
      save.items.relicStoneTier1 = 5
    })

    await gotoTemple(page)
    await page.getByTestId('guide-pending-entry').click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()

    // ⚠ **落地提示**（评审 §14 · B9）：这条的锚点在**遗物详情抽屉**里，
    //   而直达目标是仓库 ⇒ 清单里就得告诉玩家「到了那儿要点什么」
    const def = TUTORIAL_MODULE_INDEX.get('relic_upgrade')
    expect(def?.landingHint, '「遗物强化」没有登记落地提示').toBeTruthy()
    await expect(page.getByTestId('guide-pending-landing-relic_upgrade')).toContainText(def!.landingHint!)

    // ⚠ 仓库走**服务端分页**、客户端镜像里只有已装备件 ⇒ 没有单件 uid 可跳
    //   ⇒ 直达目标落在「遗物仓库」（背包页的遗物分类）
    await page.getByTestId('guide-pending-item-relic_upgrade').click()
    await expect(page).toHaveURL(/#\/forge\?tab=relics/)

    // ⚠ 落地后提示的必须是**玩家点的那一条**（不是同页的「遗物装备与仓库」）
    //   并带上落地提示 ⇒ 玩家知道「打开任意一件遗物就能看到报价」
    await expect(page.getByTestId('guide-narrative')).toContainText(def!.narrative)
    await expect(page.getByTestId('guide-landing')).toContainText(def!.landingHint!)
  })

  test('点「技能升级」⇒ 落地后提示的是**那一条**（不串成同页的「队员升星」）', async ({ page }) => {
    await pendingFixture(page, 'gpFocus', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      // ⚠ 故意让**同页承载多条**教学成立：
      //   队员详情页同时承载「队员升星 / 技能升级 / 训练进阶」
      //   ⇒ 引导层默认按模块表顺序挑「锚点指得到」的那一条
      //   ⇒ 不修的话，点「技能升级」会看到「队员升星」（**点 A 弹出 B**）
      save.player.shards[FIRE_HERO] = 20
      save.items[ITEM_BY_ELEMENT.火] = 30
    })

    await gotoTemple(page)
    await page.getByTestId('guide-pending-entry').click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()

    await page.getByTestId('guide-pending-item-skill_upgrade').click()
    await expect(page).toHaveURL(new RegExp(`/#/hero/${FIRE_HERO}$`))

    // ⚠ 落地后提示的必须是**玩家点的那一条**
    const def = TUTORIAL_MODULE_INDEX.get('skill_upgrade')
    expect(def, '「技能升级」不在模块表里').toBeTruthy()
    await expect(page.getByTestId('guide-narrative')).toContainText(def!.narrative)
    const anchorId = await page.getByTestId('guide-highlight').getAttribute('data-guide-anchor-id')
    expect(def!.anchors, `指针落在了别的锚点上：${anchorId}`).toContain(anchorId)
  })
})

// ─────────────────────────── 3 · 窄机型版面 ───────────────────────────

test.describe('未完成的教学 · 窄机型', () => {
  test.use({ viewport: { width: 360, height: 640 } })

  test('入口出现时，概览行不横向溢出，「前往招募」不折行且仍在首屏内', async ({ page }) => {
    await pendingFixture(page, 'gpNarrow', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
    })

    await gotoTemple(page)
    await expect(page.getByTestId('guide-pending-entry')).toBeVisible()

    // ⚠ 概览行是**吸顶**的一行 ⇒ 加一个入口不许把行撑破（横向溢出 ⇒
    //   「前往招募」被推出屏幕外 ⇒ 核心循环入口消失，铁律 #10）
    const overview = await page.evaluate(() => {
      const row = document.querySelector('.temple-overview')
      const gacha = Array.from(document.querySelectorAll('button')).find(
        (el) => el.textContent?.trim() === '前往招募',
      )
      const rect = gacha?.getBoundingClientRect()
      return {
        overflow: row ? row.scrollWidth - row.clientWidth : -1,
        gachaHeight: rect ? rect.height : -1,
        gachaBottom: rect ? rect.bottom : -1,
      }
    })
    expect(overview.overflow, '概览行横向溢出了').toBeLessThanOrEqual(0)
    // ⚠ flex 子项默认可压缩 ⇒ 文字会**折行**（不是被裁 ⇒ 量高度才量得出来）
    expect(overview.gachaHeight, '「前往招募」被压成两行了（CTA 破相）').toBeLessThanOrEqual(36)

    // 「前往招募」必须还在首屏内（视口 640 − 底栏 58 = 582）
    expect(overview.gachaBottom, '「前往招募」落在首屏之外').toBeLessThanOrEqual(582)
  })
})
