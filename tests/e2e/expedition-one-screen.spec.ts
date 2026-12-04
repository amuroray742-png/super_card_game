import { test, expect, type Page } from '@playwright/test'
import { dismissOfflineReport, giveTeam, importFixture, waitForAction } from './helpers'

/**
 * **推征页「一屏可达」**（AGENTS.md 铁律 #68）。
 *
 * ## 这条用例守什么
 *
 * 旧版推征页是 7 块纵向堆叠（主线面板 / 四张通道卡 / 副本入口 / 31 格关卡网格 /
 * 编队概览），实测约 1490px —— 而 360×640 机型的可视内容区只有 534px，
 * 于是「全部领取」这个每日高频按钮落在**第 2 屏中部**。
 *
 * 现在 L1 是**一屏**：当前关卡主卡 + 挂机四行摘要 + 副本入口行；
 * 低频信息下沉到带返回按钮的二级页（页面深度 ≤ 3 级）。
 *
 * ## 为什么用 360×640 这个最窄最矮的视口
 *
 * 「能不能一屏放下」只在**最不利机型**上验得出来：
 * 360×800 比 360×640 多 160px，430×932 又多 226px ——
 * 在宽机型上通过，在窄机型上照样滚。
 *
 * ⚠ 断言一律用 locator 的自动等待（`expect(...).toBeVisible()`）：
 *   SPA 走 hash 路由，同文档导航时 `networkidle` 立刻满足但组件还没挂载
 *   （AGENTS.md 铁律 #13）。
 */
test.use({ viewport: { width: 360, height: 640 } })

test.setTimeout(120_000)

/** 一支能打的队伍（等级只影响能否打赢，不影响布局） */
const TEAM = ['hanxin', 'luban', 'zhugeliang', 'libai', 'xiangyu', 'chengjisihan'] as const

/**
 * 一支**凑得出完整搭档**的队伍（`xiangyu` + `fankuai` = 羁绊「破阵」，恰好 1 条）。
 *
 * ⚠ 量羁绊相关版面时**不能**用上面的 `TEAM`：关卡一览页的羁绊行是
 *   `v-if="activeBonds.length"`，而 `TEAM` 里没有任何一对搭档同时在场
 *   （`xiangyu` 缺 `fankuai`、`libai` 缺 `caiwenji`、`chengjisihan` 缺 `alexander` …）
 *   ⇒ 羁绊行不渲染 ⇒ 量到的是「无羁绊」的**乐观值**，版面缺口会静默消失。
 */
const TEAM_WITH_BOND = ['hanxin', 'luban', 'zhugeliang', 'libai', 'xiangyu', 'fankuai'] as const

/** 内容区滚动容器的溢出量（0 = 没有纵向滚动） */
async function bodyOverflow(page: Page): Promise<number> {
  return page
    .locator('.body')
    .evaluate((el) => (el as HTMLElement).scrollHeight - (el as HTMLElement).clientHeight)
}

/** 元素底边是否落在首屏内 */
async function bottomInFirstScreen(page: Page, testId: string): Promise<boolean> {
  const box = await page.getByTestId(testId).boundingBox()
  if (!box) return false
  return box.y + box.height <= 640
}

/** 关卡一览页的版面量测结果（口径与 `tools/capture/screenshot.ts --stages-one-screen` 一致） */
interface StagesLayout {
  /** `.body` 的纵向溢出量（0 = 没有纵向滚动） */
  overflow: number
  /** 内容区可视高度（360×640 下是 534px = 640 − 顶栏 48 − 底栏 58） */
  clientHeight: number
  /** 末块底边到内容区底边的余量（负数 = 还缺这么多像素） */
  slack: number
  /** `.page` 每一块的类名 / 高度 / 底边（按纵向顺序） */
  blocks: { cls: string; height: number; bottom: number }[]
}

/**
 * 量一次关卡一览页的版面（溢出量 + 余量 + 逐块几何）。
 *
 * ⚠ 余量**不能**靠 `scrollHeight - clientHeight` 推算：内容比容器矮时它恒为 0，
 *   只有已经溢出才看得出问题 ⇒ 余量按「内容区底边 − 末块底边 − `.page` 下内边距」量。
 * ⚠ `page.evaluate` 回调里**不得定义具名函数**（`const f = () => {}`）——
 *   esbuild `keepNames` 会注入 `__name`，页面里没有它 ⇒ `ReferenceError`。
 */
async function measureStagesLayout(page: Page): Promise<StagesLayout | null> {
  return page.evaluate(() => {
    const body = document.querySelector('.body') as HTMLElement | null
    const pageEl = document.querySelector('.page') as HTMLElement | null
    if (!body || !pageEl) return null
    const bodyBottom = body.getBoundingClientRect().bottom
    const padBottom = parseFloat(getComputedStyle(pageEl).paddingBottom) || 0
    const blocks = Array.from(pageEl.children).map((el) => {
      const rect = (el as HTMLElement).getBoundingClientRect()
      return {
        cls: String((el as HTMLElement).className || el.tagName.toLowerCase()).slice(0, 32),
        height: Math.round(rect.height),
        bottom: Math.round(rect.bottom),
      }
    })
    const last = blocks.length > 0 ? blocks[blocks.length - 1] : null
    return {
      overflow: body.scrollHeight - body.clientHeight,
      clientHeight: body.clientHeight,
      slack: last ? Math.round(bodyBottom - last.bottom - padBottom) : -1,
      blocks,
    }
  })
}

test.describe('推征页：一屏可达', () => {
  test('360×640 下 L1 没有纵向滚动，三个关键 CTA 都在首屏内', async ({ page }) => {
    await importFixture(page, 'onescreen', (save) => {
      giveTeam(save, TEAM, 60)
      save.campaign.clearedStage = 5
    })

    await page.goto('/#/expedition')
    await expect(page.getByTestId('campaign-challenge')).toBeVisible()
    await dismissOfflineReport(page)

    // ① L1 不许有纵向滚动
    const overflow = await bodyOverflow(page)
    expect(overflow, `推征页在 360×640 下出现了 ${overflow}px 的纵向滚动`).toBeLessThanOrEqual(4)

    // ② 三个关键 CTA 必须都在首屏内
    for (const id of ['campaign-challenge', 'idle-claim-all', 'stage-stage-list']) {
      await expect(page.getByTestId(id), `${id} 不可见`).toBeVisible()
      expect(await bottomInFirstScreen(page, id), `${id} 落在首屏之外`).toBe(true)
    }
  })

  test('通道行点得动：主线 → 选关模式，三个副本 → 副本页', async ({ page }) => {
    await importFixture(page, 'onechan', (save) => {
      giveTeam(save, TEAM, 60)
      save.campaign.clearedStage = 5
    })
    await page.goto('/#/expedition')
    await expect(page.getByTestId('idle-channel-main')).toBeVisible()

    // ① 主线通道 → 关卡一览的「选关模式」
    await page.getByTestId('idle-channel-main').click()
    // ⚠ **必须等路由真的切过去**：不能用 `toBeVisible()` 等「关卡 ›」按钮——
    //   推征页上也有一个同 testid 的按钮，等它等于什么都没等（导航还没发生）。
    await expect(page).toHaveURL(/#\/stages/)
    await expect(page).toHaveURL(/pick=main/)
    await expect(page.locator('.stage-grid')).toBeVisible()

    // ② 技能副本通道 → 副本页对应 tab
    await page.goto('/#/expedition')
    await expect(page.getByTestId('idle-channel-skill')).toBeVisible()
    await page.getByTestId('idle-channel-skill').click()
    await expect(page).toHaveURL(/kind=skill/)
    await expect(page.getByTestId('dungeon-kind-skill')).toBeVisible()
  })

  test('二级页有返回按钮，返回后回到推征页', async ({ page }) => {
    await importFixture(page, 'oneback', (save) => {
      giveTeam(save, TEAM, 60)
      save.campaign.clearedStage = 5
    })
    await page.goto('/#/expedition')
    await expect(page.getByTestId('stage-stage-list')).toBeVisible()

    await page.getByTestId('stage-stage-list').click()
    await expect(page.locator('.stage-grid')).toBeVisible()

    // ⚠ 二级页**同样一屏**：31 格网格塞进去后不能把页面撑出第二屏
    const overflow = await bodyOverflow(page)
    expect(overflow, `关卡一览页出现了 ${overflow}px 的纵向滚动`).toBeLessThanOrEqual(4)

    // 返回按钮来自 App.vue 的 `.top-back`（非标签页路由自动带）
    const back = page.locator('.top-back')
    await expect(back).toBeVisible()
    await back.click()
    await expect(page.getByTestId('campaign-challenge')).toBeVisible()
  })

  test('挂机「详情 ›」开抽屉：四条通道的明细与规则都在里面', async ({ page }) => {
    await importFixture(page, 'onesheet', (save) => {
      giveTeam(save, TEAM, 60)
      save.campaign.clearedStage = 5
    })
    await page.goto('/#/expedition')
    await expect(page.getByTestId('idle-detail-open')).toBeVisible()

    await page.getByTestId('idle-detail-open').click()
    const sheet = page.getByTestId('idle-detail')
    await expect(sheet).toBeVisible()

    // 四条通道的明细都在抽屉里（「每次产出」是一屏化时被挤掉的那部分信息）
    for (const kind of ['main', 'skill', 'enhance', 'relic']) {
      await expect(page.getByTestId(`idle-detail-${kind}`)).toContainText('每次产出')
    }
    // 挂机规则也在
    await expect(sheet).toContainText('不跑战斗')

    await page.getByTestId('idle-detail-close').click()
    await expect(sheet).toHaveCount(0)
  })

  test('战斗回放是覆盖层：关掉后主卡位置一个字都不动', async ({ page }) => {
    await importFixture(page, 'oneoverlay', (save) => {
      giveTeam(save, TEAM, 60)
      save.campaign.clearedStage = 5
    })
    await page.goto('/#/expedition')
    await expect(page.getByTestId('campaign-challenge')).toBeVisible()
    await dismissOfflineReport(page)

    const before = await page.getByTestId('campaign-challenge').boundingBox()
    expect(before).toBeTruthy()

    // 挑战 → 覆盖层升起
    await waitForAction(page, 'campaign.challenge', {
      trigger: async () => {
        await page.getByTestId('campaign-challenge').click()
      },
    })
    const overlay = page.getByTestId('challenge-replay')
    await expect(overlay).toBeVisible({ timeout: 10_000 })

    // 覆盖层期间底下的页面**不能滚**（锁住了）
    expect(await bodyOverflow(page), '覆盖层打开时底下页面还能滚').toBeLessThanOrEqual(4)

    // 关掉覆盖层 → 底下页面的位置必须原样
    await page.getByTestId('challenge-replay-close').click()
    await expect(overlay).toHaveCount(0)

    const after = await page.getByTestId('campaign-challenge').boundingBox()
    expect(after).toBeTruthy()
    expect(
      Math.abs((after?.y ?? 0) - (before?.y ?? 0)),
      '关掉覆盖层后主卡位置变了 ⇒ 覆盖层没有真正做到「关掉后回到原位」',
    ).toBeLessThanOrEqual(1)
  })
})

/**
 * **关卡一览页的版面余量量测**（360×640，含一条已知缺口）。
 *
 * ## 为什么单独开一组
 *
 * 铁律 #68 只把**浏览模式**的二级页纳入一屏契约（上面「二级页有返回按钮」那条），
 * **选关模式**（`/stages?pick=main`）多一段 36px 的说明文字，此前从没被量过。
 * 2026-12-04 实测：选关模式 + 羁绊行在场时，360×640 下**溢出约 21px** ——
 * 缺口记录见 `artifacts/chapter1-narrative-feedback-design.md` §8.4。
 *
 * ## 两条用例的分工
 *
 * - 第 1 条**只量不判**：把两个模式的溢出量 / 余量 / 逐块几何打进日志与报告注解，
 *   让缺口**可见**，但不让全套 E2E 变红；
 * - 第 2 条是**契约断言**（溢出 ≤ 4px），标成 `fixme`：版面修法还没拍板，
 *   修好之后把 `test.fixme` 改回 `test` 即可。
 *
 * ⚠ 量这一组**必须**用 `TEAM_WITH_BOND`：凑不出完整搭档时羁绊行不渲染，
 *   量到的是「无羁绊」的乐观值，缺口会静默消失（历史教训）。
 */
test.describe('关卡一览：版面余量量测', () => {
  /** 羁绊行（`v-if="activeBonds.length"`，模板上没挂 testid ⇒ 按文案定位） */
  const bondRow = (page: Page) => page.locator('.page > div.tiny.muted', { hasText: '当前羁绊：' })

  const MODES = [
    { key: 'browse', hash: '#/stages' },
    { key: 'pick', hash: '#/stages?pick=main' },
  ] as const

  test('只量不判：浏览 / 选关两个模式的溢出量与余量留档', async ({ page }) => {
    await importFixture(page, 'stlayout', (save) => {
      giveTeam(save, TEAM_WITH_BOND, 60)
      save.campaign.clearedStage = 5
    })

    const measured: Partial<Record<(typeof MODES)[number]['key'], StagesLayout>> = {}

    for (const mode of MODES) {
      await page.goto(`/${mode.hash}`)
      // ⚠ hash 导航是**同文档导航**：`networkidle` 立刻满足但组件还没挂载，
      //   必须等目标元素真的渲染出来再量（AGENTS.md 铁律 #13）。
      await expect(page.locator('.stage-grid')).toBeVisible()
      if (mode.key === 'pick') {
        // 可挂徽标只在选关模式出现 —— 防止「量到的其实是浏览模式」
        await expect(page.locator('.stage-cell .s-pick').first()).toBeVisible()
      }
      // ⚠ 羁绊行是 `v-if`：它没渲染时量到的是「无羁绊」的乐观值，本次量测作废
      await expect(bondRow(page), '羁绊行没渲染 ⇒ 队伍凑不出完整搭档，本次量测作废').toBeVisible()
      const tags = await bondRow(page).locator('.tag').count()
      expect(tags, '羁绊行里没有羁绊标签').toBeGreaterThanOrEqual(1)

      const m = await measureStagesLayout(page)
      if (!m) throw new Error('找不到内容区滚动容器 `.body` 或 `.page`')
      measured[mode.key] = m

      const tag = `[关卡一览 · ${mode.key}]`
      const verdict = m.overflow > 4 ? `破契约（溢出 ${m.overflow}px）` : `未破契约（溢出 ${m.overflow}px）`
      console.log(`${tag} ${verdict} · 余量 ${m.slack}px · 内容区 ${m.clientHeight}px · 羁绊 ${tags} 条`)
      for (const b of m.blocks) console.log(`${tag}   块 ${b.cls}：高 ${b.height}px · 底 ${b.bottom}px`)
      test.info().annotations.push({
        type: `版面量测 · ${mode.key}`,
        description: `溢出 ${m.overflow}px · 余量 ${m.slack}px · 内容区 ${m.clientHeight}px · 逐块 ${m.blocks
          .map((b) => `${b.cls}(${b.height})`)
          .join(' / ')}`,
      })
    }

    // 浏览模式 + 羁绊行今天**没破**契约：把基线钉住（改版面时别把浏览模式弄坏）
    const browse = measured.browse
    if (!browse) throw new Error('浏览模式没量到')
    expect(browse.overflow, `浏览模式 + 羁绊行出现了 ${browse.overflow}px 的纵向滚动`).toBeLessThanOrEqual(4)
  })

  test.fixme('契约：选关模式 + 羁绊行不许有纵向滚动（缺口已量出 · 版面修法待拍）', async ({ page }) => {
    await importFixture(page, 'stpick', (save) => {
      giveTeam(save, TEAM_WITH_BOND, 60)
      save.campaign.clearedStage = 5
    })
    await page.goto('/#/stages?pick=main')
    await expect(page.locator('.stage-cell .s-pick').first()).toBeVisible()
    await expect(bondRow(page), '羁绊行没渲染 ⇒ 队伍凑不出完整搭档，本次量测作废').toBeVisible()

    const m = await measureStagesLayout(page)
    if (!m) throw new Error('找不到内容区滚动容器 `.body` 或 `.page`')
    expect(
      m.overflow,
      `选关模式 + 羁绊行在 360×640 下出现了 ${m.overflow}px 的纵向滚动（缺口见 artifacts/chapter1-narrative-feedback-design.md §8.4）`,
    ).toBeLessThanOrEqual(4)
  })
})
