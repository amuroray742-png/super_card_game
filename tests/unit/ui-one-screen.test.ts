/**
 * 推征页「一屏可达」的**静态**守护（AGENTS.md 铁律 #68）。
 *
 * ## 为什么要单测守「布局」
 *
 * 「一屏」是个**版面契约**，不是功能：单测跑不出像素，
 * E2E 能跑但慢且脆（改个字号就红一片）。
 * 所以这里守**结构层面的因**——那些「一长出来就必然把页面撑到第二屏」的块，
 * 一旦被重新塞回推征页模板，测试立刻红。
 *
 * 配套的**果**（真机上有没有滚动）由
 * `tests/e2e/expedition-one-screen.spec.ts` 在 360×640 视口下量。
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import {
  DEFAULT_TEMPLE_FILTERS,
  filterTempleRows,
  parseTempleQuery,
  templeQuery,
  templeRows,
} from '../../src/presentation/utils/temple-filter.ts'
import {
  bondProgressList,
  formationSlotRows,
  nearestBond,
  slotLabel,
  sortBondProgress,
} from '../../src/presentation/utils/team-view.ts'
import type { HeroState } from '../../src/core/model/types.ts'

const EXPEDITION = fileURLToPath(
  new URL('../../src/presentation/views/ExpeditionView.vue', import.meta.url),
)
const GLOBAL_CSS = fileURLToPath(
  new URL('../../src/presentation/styles/global.css', import.meta.url),
)

/** 取出 `<template>` 段并去掉 HTML 注释 */
function templateTextOf(source: string): string {
  const start = source.indexOf('<template>')
  if (start < 0) return ''
  const end = source.lastIndexOf('</template>')
  const body = source.slice(start, end < 0 ? undefined : end)
  return body.replace(/<!--[\s\S]*?-->/g, '')
}

/** 去掉 CSS 注释（注释里提到旧写法不算数） */
function stripCssComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '')
}

describe('推征页：一屏可达（AGENTS.md 铁律 #68）', () => {
  it('推征页模板里不得再渲染「会长出第二屏」的老结构', () => {
    const tpl = templateTextOf(readFileSync(EXPEDITION, 'utf-8'))

    // 这些块都已下沉到二级页 / 抽屉 / 底栏标签页
    const relocated: Record<string, string> = {
      'stage-grid': '关卡网格已下沉到 L2 `/stages`',
      'team-row': '编队概览已下沉到底栏「阵位」',
      'chan-card': '通道明细已改成一行式摘要（明细在抽屉里）',
      'bonds': '羁绊标签已下沉到 L2 `/stages`',
    }
    for (const [marker, reason] of Object.entries(relocated)) {
      expect(tpl, `推征页不该再渲染 ${marker} —— ${reason}`).not.toContain(marker)
    }
  })

  it('`.page` 不得为底栏预留叠底空间（底栏是 flex 兄弟节点，不叠内容）', () => {
    const css = stripCssComments(readFileSync(GLOBAL_CSS, 'utf-8'))
    const rule = /\.page\s*\{([^}]*)\}/.exec(css)
    expect(rule, 'global.css 里找不到 `.page` 规则（路径写错了？）').toBeTruthy()
    expect(
      rule![1],
      '`.page` 又开始用 `var(--tab-h)` 预留底栏了 ⇒ 每个页面底部又多了 66~78px 死区',
    ).not.toContain('var(--tab-h)')
  })

  it('全局样式里留着覆盖层 / 抽屉 / 通道行 / 关卡网格的底座', () => {
    const css = readFileSync(GLOBAL_CSS, 'utf-8')
    for (const cls of ['.overlay', '.sheet-mask', '.chan-row', '.stage-grid']) {
      expect(css, `全局样式里少了 ${cls}`).toContain(cls)
    }
  })

  it('战斗回放组件已经是全屏覆盖层（不再内联插在页面里）', () => {
    const replay = readFileSync(
      fileURLToPath(new URL('../../src/presentation/components/ChallengeReplay.vue', import.meta.url)),
      'utf-8',
    )
    expect(replay, '回放组件里找不到 `.overlay`（说明还是内联面板）').toContain('class="overlay"')
    // 旧的内联面板写法：`<section class="panel" data-testid="challenge-replay">`
    expect(replay, '回放组件还在用内联 `<section class="panel">`').not.toContain(
      '<section class="panel" data-testid="challenge-replay"',
    )
  })
})

/**
 * **背包页一屏化 v14** 的静态守护（AGENTS.md 铁律 #69）。
 *
 * ## 为什么背包页的口径与推征页不同
 *
 * 推征页是「一屏决策页」⇒ 整页不许有纵向滚动。
 * 背包页是**列表型**页面（仓库 60 件、碎片按英灵分堆）⇒ 列表可以滚，
 * 但**主操作必须在首屏**（E2E 在 360×640 上量）。
 *
 * 所以这里守的是**结构层面的因**：
 * 那些「一长出来就必然把主操作挤出首屏」的块，不许回流。
 */
describe('背包页：主操作在首屏（AGENTS.md 铁律 #69）', () => {
  const BACKPACK = fileURLToPath(
    new URL('../../src/presentation/views/BackpackView.vue', import.meta.url),
  )
  const WAREHOUSE = fileURLToPath(
    new URL('../../src/presentation/components/RelicWarehouse.vue', import.meta.url),
  )
  const DETAIL_CONTENT = fileURLToPath(
    new URL('../../src/presentation/components/RelicDetailContent.vue', import.meta.url),
  )
  const DETAIL_SHEET = fileURLToPath(
    new URL('../../src/presentation/components/RelicDetailSheet.vue', import.meta.url),
  )
  const DETAIL_VIEW = fileURLToPath(
    new URL('../../src/presentation/views/RelicDetailView.vue', import.meta.url),
  )

  it('套装进度 / 保底进度 / 套装效果不许回流到背包页与仓库页', () => {
    // 这三块合计 ≈ 2160px，是旧版把遗物网格挤到第三屏的元凶
    const relocated: Record<string, string> = {
      套装进度: '已下沉到 L2「套装与保底」',
      保底进度: '已下沉到 L2「套装与保底」',
      套装效果: '已下沉到 L2「套装与保底」',
    }
    for (const [file, label] of [
      [BACKPACK, '背包页'],
      [WAREHOUSE, '遗物仓库'],
    ] as const) {
      const tpl = templateTextOf(readFileSync(file, 'utf-8'))
      for (const [marker, reason] of Object.entries(relocated)) {
        expect(tpl, `${label}不该再渲染「${marker}」—— ${reason}`).not.toContain(marker)
      }
    }
  })

  it('遗物详情不许再做成页内面板（必须在抽屉组件里）', () => {
    const tpl = templateTextOf(readFileSync(WAREHOUSE, 'utf-8'))
    // 「强化 +N」按钮属于抽屉（`RelicDetailSheet`），不在仓库模板里
    expect(
      tpl,
      '遗物详情又回到页内面板了 ⇒ 「强化 +N」排在网格下方，手机上要滚 3 屏才摸得到',
    ).not.toContain('relic-upgrade')
    // 仓库只负责「点开抽屉」
    expect(tpl, '仓库模板里找不到遗物详情抽屉的接线').toContain('RelicDetailSheet')
  })

  it('「可使用的英灵」不许再平铺成整列列表', () => {
    const tpl = templateTextOf(readFileSync(BACKPACK, 'utf-8'))
    // 旧写法：直接遍历 ownedHeroes 铺一整列（随玩家拥有量线性变长）
    expect(
      tpl,
      '「可使用的英灵」又变回整列列表了 ⇒ 它应当收进抽屉，L1 只留一行摘要',
    ).not.toContain('v-for="hero in store.ownedHeroes"')
    // 摘要入口必须还在（养成链路要够得着，铁律 #27）
    expect(tpl, '「可使用的英灵」抽屉的入口不见了').toContain('backpack-usable-heroes-open')
  })

  it('经验书分类不许再把英灵平铺成 chip（旧版是长度不设限的 chip 列表，吃掉首屏）', () => {
    const tpl = templateTextOf(readFileSync(BACKPACK, 'utf-8'))
    expect(
      tpl,
      '经验书分类又把英灵平铺成 chip 了 ⇒ 应当是「当前英灵 + 换」按钮 + 抽屉',
    ).not.toMatch(/v-for="hero in[^>]*class="chip"/)
    expect(tpl, '换人入口不见了').toContain('backpack-feed-pick-hero')
  })

  it('遗物详情**只有一份 UI**：抽屉与 `/relic/:uid` 页共用同一个内容组件', () => {
    const content = readFileSync(DETAIL_CONTENT, 'utf-8')
    expect(content, '共用内容组件里找不到强化按钮').toContain('relic-upgrade')
    expect(content, '共用内容组件里找不到锁定按钮').toContain('relic-lock')

    // 两处都引用它（历史上两处各写一套：页面有分解没装备，仓库有装备没分解）
    expect(
      readFileSync(DETAIL_SHEET, 'utf-8'),
      '抽屉没有引用共用的内容组件',
    ).toContain('RelicDetailContent')
    expect(
      readFileSync(DETAIL_VIEW, 'utf-8'),
      '`/relic/:uid` 详情页没有引用共用的内容组件 ⇒ 又写出第二套 UI 了',
    ).toContain('RelicDetailContent')
  })

  it('全局样式里留着吸顶 / 吸底条 / 抽屉选择行 / 横滚筛选行的底座', () => {
    const css = readFileSync(GLOBAL_CSS, 'utf-8')
    for (const cls of ['.sticky-top', '.sticky-bar', '.picker-row', '.scroll-row']) {
      expect(css, `全局样式里少了 ${cls}`).toContain(cls)
    }
  })
})

/**
 * **圣殿页交互优化 v15** 的静态守护（AGENTS.md 铁律 #70）。
 *
 * ## 为什么圣殿页也要守
 *
 * 圣殿是**列表型**页面（英灵随拥有量线性变长），口径同铁律 #69：
 * 列表可滚，但**主操作必须在首屏**。
 *
 * 旧版圣殿页是「收藏概览 / 每日 / 筛选」三块面板纵向堆叠在英灵网格上方
 * ⇒ 页面叫「圣殿」，**首屏却看不到英灵**。
 * 所以这里守**结构层面的因**：那些一长出来就把网格挤到首屏之外的块，不许回流。
 */
describe('圣殿页：主操作在首屏 + 速览抽屉（AGENTS.md 铁律 #70）', () => {
  const TEMPLE = fileURLToPath(
    new URL('../../src/presentation/views/TempleView.vue', import.meta.url),
  )
  const PEEK = fileURLToPath(
    new URL('../../src/presentation/components/HeroPeekSheet.vue', import.meta.url),
  )
  const FILTER = fileURLToPath(
    new URL('../../src/presentation/components/TempleFilterSheet.vue', import.meta.url),
  )
  const DETAIL = fileURLToPath(
    new URL('../../src/presentation/views/HeroDetailView.vue', import.meta.url),
  )

  it('圣殿页不得再渲染「三面板 + 页内筛选」的老结构', () => {
    const tpl = templateTextOf(readFileSync(TEMPLE, 'utf-8'))

    expect(tpl, '圣殿页又有 `.page-title` 了（底栏已经标明「圣殿」）').not.toContain('page-title')
    expect(
      tpl,
      '筛选又回到页内了 ⇒ 17 个 chip 会把英灵网格挤到首屏之外',
    ).not.toContain('class="chips"')
    expect(tpl, '搜索框又回到页内了').not.toContain('class="search"')
    expect(
      tpl,
      '老版的三块面板（收藏概览 / 每日 / 筛选）又回来了',
    ).not.toContain('<section class="panel">')
  })

  it('圣殿页必须接上两个抽屉、共用口径工具与滚动位置记忆', () => {
    const src = readFileSync(TEMPLE, 'utf-8')
    expect(src, '筛选抽屉没接线').toContain('TempleFilterSheet')
    expect(src, '速览抽屉没接线').toContain('HeroPeekSheet')
    expect(src, '筛选/排序没走纯函数工具').toContain('utils/temple-filter.ts')
    expect(src, '返回时没恢复滚动位置').toContain('utils/scroll-memory.ts')
  })

  it('速览抽屉与英灵详情页共用**同一份**属性口径（不许各写一套）', () => {
    // v14 的教训：遗物详情曾有两套 UI（页面有分解没装备、仓库有装备没分解）
    expect(readFileSync(PEEK, 'utf-8'), '速览抽屉没有引用共用的口径工具').toContain(
      "from '../utils/hero-view.ts'",
    )
    expect(
      readFileSync(DETAIL, 'utf-8'),
      '英灵详情页没有引用共用的口径工具 ⇒ 又写出第二套属性算法',
    ).toContain("from '../utils/hero-view.ts'")
  })

  it('两个抽屉都要有**固定底栏**（主操作不许被内容顶出可视区）', () => {
    expect(readFileSync(FILTER, 'utf-8'), '筛选抽屉缺固定底栏').toContain('sheet-foot')
    expect(readFileSync(PEEK, 'utf-8'), '速览抽屉缺固定底栏').toContain('sheet-foot')
    // 「查看详情」是速览抽屉的主操作，必须在底栏里
    expect(readFileSync(PEEK, 'utf-8')).toContain('temple-peek-detail')
  })

  it('全局样式里留着抽屉「列变体」与圣殿页的底座', () => {
    const css = readFileSync(GLOBAL_CSS, 'utf-8')
    for (const cls of ['.sheet-col', '.sheet-body', '.sheet-foot', '.hero-grid-tight']) {
      expect(css, `全局样式里少了 ${cls}`).toContain(cls)
    }
    // ⚠ `.sheet` 不能被改成「固定底栏」版 —— 遗物抽屉依赖它整体滚动
    const sheet = /\.sheet\s*\{([^}]*)\}/.exec(stripCssComments(css))
    expect(sheet, 'global.css 里找不到 `.sheet` 规则').toBeTruthy()
    expect(sheet![1], '`.sheet` 被改成列布局了 ⇒ 遗物抽屉会回归').not.toContain('flex-direction')
  })
})

/**
 * 圣殿页**筛选 / 排序口径**的纯函数测试（AGENTS.md 铁律 #70）。
 *
 * 过滤与排序全在 `presentation/utils/temple-filter.ts`（纯函数，可单测）——
 * 组件只负责摆 chip 与渲染，不自己写过滤逻辑。
 */
describe('圣殿页：筛选 / 排序口径（纯函数）', () => {
  const rows = templeRows(
    HEROES.filter((h) => ['xiangyu', 'hanxin', 'libai', 'zhugeliang', 'sunwu', 'tesla'].includes(h.id)),
    {
      xiangyu: { ...createHeroState('xiangyu', 1), level: 40, star: 3 },
      hanxin: { ...createHeroState('hanxin', 1), level: 40, star: 2 },
      libai: { ...createHeroState('libai', 1), level: 55, star: 1 },
      zhugeliang: { ...createHeroState('zhugeliang', 1), level: 20, star: 4 },
      sunwu: { ...createHeroState('sunwu', 1), level: 55, star: 2 },
      tesla: { ...createHeroState('tesla', 1), level: 10, star: 6 },
    } as Record<string, HeroState>,
    ['xiangyu', 'hanxin'],
  )

  it('多条件之间是**交集**', () => {
    const out = filterTempleRows(rows, {
      ...DEFAULT_TEMPLE_FILTERS,
      role: '猛将',
      rarity: 'SSR',
    })
    // 项羽（猛将 / SSR）、李白（猛将 / SSR）⇒ 命中 2 位；韩信是统帅 ⇒ 不命中
    // ⚠ 顺序按默认排序（稀有度↓ → 等级↓）：李白 Lv55 在项羽 Lv40 之前
    expect(out.map((r) => r.id)).toEqual(['libai', 'xiangyu'])
  })

  it('搜索命中**中文名**或**拼音 id**（id 就是无调拼音）', () => {
    expect(filterTempleRows(rows, { ...DEFAULT_TEMPLE_FILTERS, keyword: 'xiangyu' }).map((r) => r.id)).toEqual([
      'xiangyu',
    ])
    expect(filterTempleRows(rows, { ...DEFAULT_TEMPLE_FILTERS, keyword: '项羽' }).map((r) => r.id)).toEqual([
      'xiangyu',
    ])
    expect(filterTempleRows(rows, { ...DEFAULT_TEMPLE_FILTERS, keyword: 'tesla' }).map((r) => r.id)).toEqual([
      'tesla',
    ])
  })

  it('默认排序 = 稀有度↓ + 等级↓（与旧版逐位一致，既有 E2E 依赖它）', () => {
    const out = filterTempleRows(rows, DEFAULT_TEMPLE_FILTERS)
    const ranks = out.map((r) => r.rarity)
    // 稀有度必须单调不增
    const order = ['SSR', 'SR', 'R', 'N']
    for (let i = 1; i < ranks.length; i++) {
      expect(order.indexOf(ranks[i - 1])).toBeLessThanOrEqual(order.indexOf(ranks[i]))
    }
  })

  it('排序稳定：同键的行保持输入顺序（不因排序而抖动）', () => {
    const out = filterTempleRows(rows, { ...DEFAULT_TEMPLE_FILTERS, sort: 'level' })
    // 等级 55 的两位（李白 / 孙武）必须保持输入顺序
    const lv55 = out.filter((r) => r.level === 55).map((r) => r.id)
    expect(lv55).toEqual(['libai', 'sunwu'])
  })

  it('「上阵优先」把编队里的人排在前面', () => {
    const out = filterTempleRows(rows, { ...DEFAULT_TEMPLE_FILTERS, sort: 'team' })
    expect(out[0].id).toBe('xiangyu')
    expect(out[1].id).toBe('hanxin')
    expect(out.filter((r) => r.onTeam).length).toBe(2)
  })

  it('上阵状态筛选（上阵中 / 未上阵）', () => {
    const on = filterTempleRows(rows, { ...DEFAULT_TEMPLE_FILTERS, status: 'onTeam' })
    expect(on.map((r) => r.id)).toEqual(['xiangyu', 'hanxin'])
    const off = filterTempleRows(rows, { ...DEFAULT_TEMPLE_FILTERS, status: 'offTeam' })
    expect(off.length).toBe(4)
  })

  it('URL query：只输出非默认值；非法值回落默认', () => {
    expect(templeQuery(DEFAULT_TEMPLE_FILTERS)).toEqual({})
    expect(templeQuery({ ...DEFAULT_TEMPLE_FILTERS, role: '猛将', sort: 'level' })).toEqual({
      role: '猛将',
      sort: 'level',
    })
    const parsed = parseTempleQuery({ role: '猛将', element: '???', rarity: 'SSR', sort: 'nope' })
    expect(parsed.role).toBe('猛将')
    expect(parsed.element).toBe('全部')
    expect(parsed.rarity).toBe('SSR')
    expect(parsed.sort).toBe('rarity')
  })
})

/**
 * **阵位页交互优化 v16** 的静态守护（AGENTS.md 铁律 #71）。
 *
 * ## 为什么阵位页的口径与圣殿页不同
 *
 * 圣殿是**列表型**页面（英灵随拥有量线性变长）⇒ 列表可滚，主操作在首屏。
 * 阵位页是**决策型**页面（内容固定：6 槽 + 羁绊 + 预设）⇒
 * **整页不许有纵向滚动**（铁律 #68 的口径）。
 *
 * 旧版阵位页把「总览 / 前排 / 后排 / 羁绊（12 条全平铺）/ 预设」五块面板
 * 纵向堆叠 ⇒ 羁绊约 660px，页面被拉到三屏以上，而**编队这个主操作**
 * 挤在第一屏。所以这里守**结构层面的因**：那些一长出来就必然把页面
 * 撑出第二屏的块，不许回流。
 */
describe('阵位页：整页零滚动 + 三个抽屉（AGENTS.md 铁律 #71）', () => {
  const FORMATION = fileURLToPath(
    new URL('../../src/presentation/views/FormationView.vue', import.meta.url),
  )
  const PICKER = fileURLToPath(
    new URL('../../src/presentation/components/TeamPickerSheet.vue', import.meta.url),
  )
  const BOND = fileURLToPath(
    new URL('../../src/presentation/components/TeamBondSheet.vue', import.meta.url),
  )
  const PRESET = fileURLToPath(
    new URL('../../src/presentation/components/TeamPresetSheet.vue', import.meta.url),
  )

  it('阵位页不得再渲染「五面板 + 平铺选人」的老结构', () => {
    const tpl = templateTextOf(readFileSync(FORMATION, 'utf-8'))

    expect(tpl, '阵位页又有 `.page-title` 了（底栏已经标明「阵位」）').not.toContain('page-title')
    expect(
      tpl,
      '阵位页又用回 `<section class="panel">` 堆面板了 ⇒ 羁绊那 660px 会把页面拉到三屏',
    ).not.toContain('<section class="panel">')
    expect(
      tpl,
      '选人又变回「全部英灵平铺」了 ⇒ 满图鉴 72 行，玩家翻十几屏也找不到人',
    ).not.toContain('v-for="hero in store.ownedHeroes"')
  })

  it('阵位页必须接上三个抽屉与共用口径工具', () => {
    const src = readFileSync(FORMATION, 'utf-8')
    expect(src, '选人抽屉没接线').toContain('TeamPickerSheet')
    expect(src, '羁绊抽屉没接线').toContain('TeamBondSheet')
    expect(src, '预设抽屉没接线').toContain('TeamPresetSheet')
    expect(src, '槽位 / 羁绊口径没走纯函数工具').toContain('utils/team-view.ts')
    expect(src, '自动编队方案没走 core 的纯函数').toContain('planAutoTeam')
  })

  it('选人抽屉必须复用**圣殿同一份**筛选口径与战力口径（不许各写一套）', () => {
    const picker = readFileSync(PICKER, 'utf-8')
    expect(picker, '选人抽屉没有引用共用的筛选口径').toContain("from '../utils/temple-filter.ts'")
    expect(picker, '选人抽屉没有引用共用的战力口径').toContain("from '../utils/hero-view.ts'")
  })

  it('三个抽屉都要有**固定底栏**（主操作不许被内容顶出可视区）', () => {
    expect(readFileSync(PICKER, 'utf-8'), '选人抽屉缺固定底栏').toContain('sheet-foot')
    expect(readFileSync(BOND, 'utf-8'), '羁绊抽屉缺固定底栏').toContain('sheet-foot')
    expect(readFileSync(PRESET, 'utf-8'), '预设抽屉缺固定底栏').toContain('sheet-foot')
  })

  it('全局样式里留着阵位页的底座，且 `.sheet` 仍是「整体滚动」版', () => {
    const css = readFileSync(GLOBAL_CSS, 'utf-8')
    for (const cls of [
      '.formation-head',
      '.formation-actions',
      '.formation-slots',
      '.formation-slot',
      '.formation-hint',
      '.formation-pick-row',
    ]) {
      expect(css, `全局样式里少了 ${cls}`).toContain(cls)
    }
    // ⚠ `.sheet` 不能被改成「固定底栏」版 —— 遗物抽屉依赖它整体滚动
    const sheet = /\.sheet\s*\{([^}]*)\}/.exec(stripCssComments(css))
    expect(sheet, 'global.css 里找不到 `.sheet` 规则').toBeTruthy()
    expect(sheet![1], '`.sheet` 被改成列布局了 ⇒ 遗物抽屉会回归').not.toContain('flex-direction')
  })
})

/**
 * 阵位页的**槽位 / 羁绊口径**（纯函数）。
 *
 * ⚠ 这些是「战斗 / 编队事实」⇒ 只能由 core 产出，表现层不自己推导
 *   （铁律 #2 / #4 / #16）。
 */
describe('阵位页：槽位与羁绊口径（纯函数）', () => {
  const states = {
    xiangyu: { ...createHeroState('xiangyu', 1), level: 40, star: 3 },
    hanxin: { ...createHeroState('hanxin', 1), level: 40, star: 2 },
    libai: { ...createHeroState('libai', 1), level: 55, star: 1 },
  } as Record<string, HeroState>

  it('槽位行按**真实槽位**排（空槽留在原位，前排不会被当成后排）', () => {
    const save = {
      team: { slots: ['xiangyu', null, null, 'libai', null, null], presets: [] },
      heroes: states,
    } as never

    const rows = formationSlotRows(save)
    expect(rows).toHaveLength(6)
    expect(rows[0].kind).toBe('front')
    expect(rows[1].heroId).toBe(null)
    expect(rows[3].kind).toBe('back')
    expect(rows[3].heroId).toBe('libai')
    // 槽位文案：前排 1 / 后排 1
    expect(slotLabel(0)).toBe('前排 1')
    expect(slotLabel(3)).toBe('后排 1')
  })

  it('羁绊进度写清「还差几个」（铁律 #27：规则必须在玩家眼前）', () => {
    const list = bondProgressList([
      {
        bond: {
          id: 'b1',
          name: '百战之师',
          desc: '编入 4 名猛将，全队攻击提升',
          condition: { type: 'role', role: '猛将', count: 4 },
          effects: [],
        },
        count: 2,
        active: false,
      },
      {
        bond: {
          id: 'b2',
          name: '王者之师',
          desc: '编入 2 名统帅',
          condition: { type: 'role', role: '统帅', count: 2 },
          effects: [],
        },
        count: 2,
        active: true,
      },
    ])

    expect(list[0].count).toBe(2)
    expect(list[0].need).toBe(4)
    expect(list[0].missing).toBe(2)
    expect(list[1].missing).toBe(0)
    expect(list[1].active).toBe(true)
  })

  it('「离激活最近」只认未激活的羁绊；已激活的排前面', () => {
    const list = bondProgressList([
      {
        bond: {
          id: 'b1',
          name: '远',
          desc: '',
          condition: { type: 'role', role: '猛将', count: 4 },
          effects: [],
        },
        count: 1,
        active: false,
      },
      {
        bond: {
          id: 'b2',
          name: '近',
          desc: '',
          condition: { type: 'role', role: '统帅', count: 2 },
          effects: [],
        },
        count: 1,
        active: false,
      },
      {
        bond: {
          id: 'b3',
          name: '已激活',
          desc: '',
          condition: { type: 'rarity', rarity: 'N', count: 6 },
          effects: [],
        },
        count: 6,
        active: true,
      },
    ])

    expect(nearestBond(list)?.id).toBe('b2')
    // 已激活的排前面，其余按「还差得少的」排前面
    expect(sortBondProgress(list).map((b) => b.id)).toEqual(['b3', 'b2', 'b1'])
    expect(nearestBond(list.filter((b) => b.active))).toBeNull()
  })
})

/**
 * **遗物「一键清理」重构 v17** 的静态守护（AGENTS.md 铁律 #72）。
 *
 * ## 为什么守「危险操作三段式」
 *
 * 旧版那个「一键清理 1 级」是**一点即执行**：条件写死、没有预览、没有确认
 * ⇒ 误触即损失遗物。而仓库上限 3000 件，玩家真正需要的是
 * 「按稀有度 / 套装 / 等级批量清垃圾」——所以它必须变成三段式：
 *
 * ```
 * ① 选条件（草稿）→ ② 预览（服务端算）→ ③ 二次确认 → 才执行
 * ```
 *
 * 这里守**因**（那些「一长出来就必然能一点即删」的结构），
 * 「果」由 `tests/e2e/relic-cleanup.spec.ts` 在真实界面上量。
 */
describe('遗物一键清理：条件 → 预览 → 二次确认（AGENTS.md 铁律 #72）', () => {
  const WAREHOUSE = fileURLToPath(
    new URL('../../src/presentation/components/RelicWarehouse.vue', import.meta.url),
  )
  const CLEANUP = fileURLToPath(
    new URL('../../src/presentation/components/RelicCleanupSheet.vue', import.meta.url),
  )

  it('仓库页不许再出现「一点即执行」的一键清理入口', () => {
    const source = readFileSync(WAREHOUSE, 'utf-8')
    // ⚠ 只看**模板**：脚本里的注释会提到「旧版那个一键清理 1 级」，
    //   那是留痕，不是界面上的入口。
    const tpl = templateTextOf(source)
    expect(
      tpl,
      '「一键清理 1 级」这种一点即执行的入口又回来了 ⇒ 误触即损失遗物',
    ).not.toContain('一键清理 1 级')
    expect(
      tpl,
      '旧的一键清理按钮（relic-decompose-junk）还在 ⇒ 旧路径没退役',
    ).not.toContain('relic-decompose-junk')
    // 新的入口必须是**开抽屉**，不是直接执行
    expect(tpl, '仓库页找不到「一键清理」抽屉入口').toContain('relic-cleanup-open')
    expect(tpl, '仓库页没有接线清理抽屉').toContain('RelicCleanupSheet')
    // 执行路径只存在于抽屉里：仓库组件自己不许直接调清理动作
    expect(
      source,
      '仓库组件直接调了清理动作 ⇒ 又变回「一点即执行」',
    ).not.toContain('decomposeByFilter')
  })

  it('清理抽屉必须走 `.sheet-col`（主体滚动 + 底栏固定）', () => {
    const source = readFileSync(CLEANUP, 'utf-8')
    expect(source, '清理抽屉没用 `.sheet-col`').toContain('sheet-col')
    expect(source, '清理抽屉没有固定底栏（主操作会被内容顶出可视区）').toContain('sheet-foot')
    expect(source, '清理抽屉没有打开时锁滚动').toContain('lockBodyScroll')
  })

  it('清理抽屉必须有「预览」与「二次确认」两道闸门', () => {
    const source = readFileSync(CLEANUP, 'utf-8')
    // ① 预览：必须问服务端（客户端镜像里只有已装备遗物）
    expect(source, '清理抽屉没有预览按钮').toContain('relic-cleanup-preview')
    expect(source, '清理抽屉没调用服务端的预览接口').toContain('previewRelicCleanup')
    // ② 二次确认：必须用 `.dialog`，且确认按钮另起一个 testid
    expect(source, '清理抽屉没有二次确认框').toContain('relic-cleanup-confirm')
    expect(source, '清理抽屉没有「确认清理」按钮').toContain('relic-cleanup-confirm-run')
    expect(source, '二次确认框没有用 `.dialog` 底座').toContain('class="dialog"')
    // 执行前必须先经过确认框
    expect(source, '执行动作没有挂在二次确认上').toContain('runCleanup')
  })

  it('改条件 ⇒ 预览作废（预览与执行必须是同一批条件）', () => {
    const source = readFileSync(CLEANUP, 'utf-8')
    expect(source, '找不到「预览作废」的逻辑').toContain('invalidate')
    expect(source, '改条件没有让预览失效 ⇒ 可能「预览 A 条件、执行 B 条件」').toContain(
      'preview.value = null',
    )
  })

  it('二次确认遮罩的 z-index 必须高于抽屉遮罩（否则按钮点不到）', () => {
    const css = stripCssComments(readFileSync(GLOBAL_CSS, 'utf-8'))
    const block = /\.cleanup-confirm-mask\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
    expect(block, '全局样式里少了 `.cleanup-confirm-mask`').not.toBe('')
    const z = Number(/z-index:\s*(\d+)/.exec(block)?.[1] ?? 0)
    const sheetZ = Number(/\.sheet-mask\s*\{[^}]*z-index:\s*(\d+)/.exec(css)?.[1] ?? 0)
    expect(sheetZ, '读不到 `.sheet-mask` 的 z-index').toBeGreaterThan(0)
    expect(
      z,
      `二次确认遮罩的 z-index（${z}）必须高于抽屉遮罩（${sheetZ}）`,
    ).toBeGreaterThan(sheetZ)
  })
})
