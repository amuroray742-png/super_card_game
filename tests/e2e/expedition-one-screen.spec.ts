import { equipRelic } from '../../src/core/systems/loadout.ts'
import { nextRelicUid } from '../../src/core/systems/relic.ts'
import { FIRST_RELIC_STAGE } from '../../src/core/systems/dungeons.ts'
import { test, expect, type Page } from '@playwright/test'
import { dismissOfflineReport, dismissReplay, giveTeam, importFixture, markModulesDone, postAction, waitForAction } from './helpers'

/**
 * **推征页「一屏可达」**（AGENTS.md 铁律 #68）。
 *
 * ## 这条用例守什么
 *
 * 旧版推征页是 7 块纵向堆叠（主线面板 / 四张通道卡 / 副本入口 / 31 格关卡网格 /
 * 编队概览），实测约 1490px —— 而 360×640 机型的可视内容区只有 534px，
 * 于是「全部领取」这个每日高频按钮落在**第 2 屏中部**。
 *
 * 现在 L1 是**一屏**：当前关卡主卡 + 成长建议 + 副本入口行 + 挂机四行摘要；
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
  test('360×640 下 L1 没有纵向滚动，关键操作都在首屏内', async ({ page }) => {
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

    // ② 关键操作必须都在首屏内
    for (const id of ['campaign-challenge', 'idle-claim-all', 'stage-stage-list', 'dungeon-entry-relic', 'dungeon-entry-skill', 'dungeon-entry-enhance', 'tip-go']) {
      await expect(page.getByTestId(id), `${id} 不可见`).toBeVisible()
      expect(await bottomInFirstScreen(page, id), `${id} 落在首屏之外`).toBe(true)
    }
  })

  test('首领关写明克制它的流派，点进关卡能看到当前队伍的情况，不把主按钮挤出首屏', async ({ page }) => {
    await importFixture(page, 'onecounter', (save) => {
      giveTeam(save, TEAM, 80)
      save.campaign.clearedStage = 92
    })
    await page.goto('/#/expedition')
    await expect(page.getByTestId('stage-counter-tag')).toHaveText(/标定流克制首领/)
    expect(await bodyOverflow(page)).toBe(0)
    expect(await bottomInFirstScreen(page, 'campaign-challenge')).toBe(true)
    await page.getByTestId('stage-detail-open').click()
    await expect(page.getByTestId('stage-counter')).toContainText('当前队伍')
  })

  test('训练提示选中出战队员与进阶手册，确认使用后再退出提示', async ({ page }) => {
    await importFixture(page, 'trainhint', save => {
      giveTeam(save, TEAM, 1)
      save.campaign.clearedStage = 2
      markModulesDone(save, ['main_idle'])
    }, { tutorialDone: false })
    await page.goto('/#/expedition')
    await expect(page.getByTestId('expedition-tip')).toHaveAttribute('data-tip', 'train')
    await page.getByTestId('tip-go').click()
    await expect(page.getByTestId('backpack-feed')).toContainText('进阶训练手册')
    const book = page.locator('[data-guide-anchor="backpack-item"]')
    await expect(book).toContainText('进阶训练手册')
    await book.click()
    await waitForAction(page, 'tutorial.ack', { trigger: () => page.getByTestId('guide-ack-backpack_items').click() })
    await page.getByTestId('backpack-item-info-ok').click()
    await expect(page.getByTestId('backpack-feed')).toBeEnabled()
    await waitForAction(page, 'hero.feedBooks', { trigger: () => page.getByTestId('backpack-feed').click() })
    await page.goto('/#/expedition')
    await expect(page.getByTestId('campaign-challenge')).toBeVisible()
    await expect(page.getByTestId('expedition-tip')).toHaveCount(0)
  })

  test('第 5 关直接进入简易遗窟，领取首件、装备到出战队员并显示实际战力', async ({ page }) => {
    const { token } = await importFixture(page, 'firstgear', (save) => {
      giveTeam(save, TEAM, 60)
      save.campaign.clearedStage = 5
      save.settings.skipAnim = true
    }, { tutorialDone: false })
    await page.goto('/#/expedition')
    await expect(page.getByTestId('expedition-tip')).toHaveAttribute('data-tip', 'relic')
    // 未领过挂机收益时，原有挂机教学和新建议同时出现，仍要能操作。
    await expect(page.getByTestId('guide-card')).toBeVisible()
    expect(await bodyOverflow(page)).toBe(0)
    for (const id of ['tip-go', 'campaign-challenge', 'dungeon-entry-relic', 'dungeon-entry-skill', 'dungeon-entry-enhance', 'idle-claim-all']) {
      await page.getByTestId(id).click({ trial: true, timeout: 3000 })
    }
    await page.getByTestId('tip-go').click()
    const challenge = page.getByTestId(`dungeon-challenge-${FIRST_RELIC_STAGE.id}`)
    await expect(challenge).toBeInViewport({ ratio: 1 })
    await expect(challenge).toHaveAttribute('data-intro-challenge', '')
    const response = await waitForAction(page, 'dungeon.challenge', { trigger: () => challenge.click() })
    const { firstRelic } = response.result as { firstRelic: { uid: string } }
    // 重放玩家刚刚发出的挑战，确认结算仍指向同一件，且没有重复入库。
    const repeated = await postAction(token, response.actionId, { type: 'dungeon.challenge', stageId: FIRST_RELIC_STAGE.id })
    expect(repeated.replayed).toBe(true)
    expect(repeated.result).toEqual(response.result)
    expect(JSON.parse((repeated.save as { payload: string }).payload).relicSeq).toBe(1)
    await expect(page.getByTestId('first-relic')).toBeVisible()
    await page.getByTestId('first-relic-equip').click()
    await expect(page).toHaveURL(new RegExp('/relic/' + firstRelic.uid + '$'))
    await page.getByTestId('relic-equip').click()
    await waitForAction(page, 'relic.equip', {
      trigger: () => page.getByTestId(`relic-picker-hero-${TEAM[0]}`).click(),
    })
    await expect(page.getByTestId('equip-power')).toContainText(/战力 .+ → .+/)
    await page.goto('/#/expedition')
    await expect(page.getByTestId('dungeon-entry-relic')).toBeVisible()
    await expect(page.getByTestId('expedition-tip')).toHaveCount(0)
  })

  for (const [stage, tip] of [[8, 'enhance'], [12, 'skill'], [15, 'sets']] as const) {
    test(`装备后通关第 ${stage} 关，建议入口直达对应内容`, async ({ page }) => {
      await importFixture(page, 'geartip', save => {
        giveTeam(save, TEAM, 60)
        save.campaign.clearedStage = stage
        const uid = nextRelicUid(save)
        save.relics.push({ uid, defId: FIRST_RELIC_STAGE.relicPool![0]!, level: 1, locked: false, subStats: [] })
        equipRelic(save, TEAM[0], 0, uid)
      })
      await page.goto('/#/expedition')
      await expect(page.getByTestId('expedition-tip')).toHaveAttribute('data-tip', tip)
      await page.getByTestId('tip-go').click()
      if (tip === 'sets') {
        await expect(page.locator('[data-testid^="relic-set-row-"]').first()).toBeVisible()
      } else {
        const challenge = page.locator(`[data-guide-anchor="dungeon-challenge-${tip}"]`)
        await expect(challenge).toBeInViewport({ ratio: 1 })
        await expect(challenge).toBeEnabled()
      }
    })
  }

  test('连续推关的结算可暂缓提示，不阻塞下一关', async ({ page }) => {
    await importFixture(page, 'nexttip', save => {
      giveTeam(save, TEAM, 60)
      save.campaign.clearedStage = 4
      save.settings.skipAnim = true
    })
    await page.goto('/#/expedition')
    await page.getByTestId('campaign-challenge').click()
    const replay = page.getByTestId('challenge-replay')
    await expect(replay.getByTestId('expedition-tip')).toHaveAttribute('data-tip', 'relic')
    await replay.getByTestId('tip-later').click()
    await replay.getByTestId('challenge-next-stage').click()
    await expect(replay.getByTestId('challenge-next-stage')).toBeVisible()
    await dismissReplay(page)
    await expect(page.getByTestId('expedition-tip')).toHaveCount(0)
    await expect(page.getByTestId('dungeon-entry-relic')).toBeEnabled()
  })

  test('第 20 关仍未拿遗物，推荐和获取提示保留，窄屏与常用机型都不溢出', async ({ page }) => {
    await importFixture(page, 'lategear', save => {
      giveTeam(save, TEAM, 60)
      save.campaign.clearedStage = 20
    })
    await page.goto('/#/expedition')
    await expect(page.getByTestId('tip-go')).toContainText('获取遗物')
    await expect(page.getByTestId('dungeon-entry-relic')).toContainText('推荐')
    for (const [width, height] of [[360, 640], [375, 667], [360, 711], [360, 760], [390, 844], [430, 932]]) {
      await page.setViewportSize({ width, height })
      expect(await bodyOverflow(page), `${width}x${height}`).toBe(0)
      const body = page.locator('.body')
      expect(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
      for (const id of ['campaign-challenge', 'tip-go', 'dungeon-entry-relic', 'dungeon-entry-skill', 'dungeon-entry-enhance', 'idle-claim-all']) {
        await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 })
      }
    }
  })

  test('主线战败后仍可直接挑战入门遗窟', async ({ page }) => {
    await importFixture(page, 'defeatgear', save => {
      giveTeam(save, [TEAM[0]], 1)
      save.campaign.clearedStage = 20
      save.settings.skipAnim = true
    })
    await page.goto('/#/expedition')
    await page.getByTestId('campaign-challenge').click()
    const replay = page.getByTestId('challenge-replay')
    await expect(replay.getByTestId('challenge-retry')).toBeVisible()
    await expect(replay.getByTestId('tip-go')).toContainText('获取遗物')
    await replay.getByTestId('tip-go').click()
    await expect(page.getByTestId(`dungeon-challenge-${FIRST_RELIC_STAGE.id}`)).toBeInViewport({ ratio: 1 })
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
 * 360×640 下分别验证浏览和选关模式。选关模式需要额外容纳挂机说明。
 * 章节切换原先占两行，带羁绊时会溢出 21px。记录各块尺寸并守住两种模式。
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

  test('记录两种模式的余量并验证浏览模式', async ({ page }) => {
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

  test('选关模式下挂机说明与羁绊可同时显示且无需滚动', async ({ page }) => {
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
