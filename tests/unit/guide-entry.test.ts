/**
 * 「未完成的教学」**直达目标**的单测（细化稿 §6.6 的「点击直达」）。
 *
 * ## 守什么
 *
 * 1. **配置守卫**：路由表里**带必填参数**的路由（`/hero/:id`、`/relic/:uid`……）
 *    光有路由名**跳不过去**（vue-router 缺参会抛错）⇒
 *    模块表里必须登记「直达目标」（`TutorialModuleDef.entry`），
 *    否则玩家点一下就跳到一个坏路由。
 * 2. **配置自洽**：登记的直达方式必须与该模块的入口路由**对得上**
 *    （`firstHero` 只能配在队员页、`relicWarehouse` 只能配在遗物页）
 *    ⇒ 配错了也能被钉住，而不是点进去才发现落错地方。
 * 3. **解析口径**：三种取值各解析成什么目标。
 *
 * ⚠ **新增模块只加配置**（铁律 #3）：这里守的是「配置齐不齐」，
 *   解析逻辑只有 `guideEntryTarget` 一处。
 */
import { describe, expect, it } from 'vitest'
import { TUTORIAL_MODULES } from '../../src/core/config/tutorial.ts'
import { guideEntryTarget } from '../../src/presentation/utils/guide-entry.ts'

/**
 * 路由表里**带必填参数**的路由名。
 *
 * ⚠ 与 `src/presentation/router.ts` 一一对应：
 *   `/hero/:id` → `hero`；`/relic/:uid` → `relic`；`/stage/:id` → `stage`；
 *   `/gacha/:poolId` → `gacha-pool`。
 */
const PARAM_ROUTES = new Set(['hero', 'relic', 'stage', 'gacha-pool'])

describe('「未完成的教学」直达目标（细化稿 §6.6）', () => {
  it('带必填参数的路由必须登记「直达目标」', () => {
    for (const def of TUTORIAL_MODULES) {
      if (!PARAM_ROUTES.has(def.route)) continue
      expect(
        def.entry,
        `模块 ${def.id} 的入口路由 ${def.route} 带必填参数，却没登记直达目标 ⇒ 点一下就跳不过去`,
      ).toBeTruthy()
    }
  })

  it('登记的直达方式必须与入口路由对得上', () => {
    for (const def of TUTORIAL_MODULES) {
      const entry = def.entry
      if (!entry) continue
      if (entry.kind === 'firstHero') {
        expect(def.route, `模块 ${def.id} 用「第一个队员」当直达目标，入口路由却不是队员页`).toBe('hero')
      }
      if (entry.kind === 'relicWarehouse') {
        expect(def.route, `模块 ${def.id} 用「遗物仓库」当直达目标，入口路由却不是遗物页`).toBe('relic')
      }
    }
  })

  it('firstHero：落到第一个已拥有队员的详情页', () => {
    expect(guideEntryTarget({ route: 'hero', entry: { kind: 'firstHero' } }, 'libai')).toBe('/hero/libai')
  })

  it('firstHero：一个队员都没有时退回名册页（不跳到坏链接）', () => {
    expect(guideEntryTarget({ route: 'hero', entry: { kind: 'firstHero' } }, undefined)).toEqual({
      name: 'temple',
    })
  })

  it('relicWarehouse：落到遗物仓库（背包页的「遗物」分类）', () => {
    expect(guideEntryTarget({ route: 'relic', entry: { kind: 'relicWarehouse' } }, 'libai')).toBe(
      '/forge?tab=relics',
    )
  })

  it('没登记直达目标：按路由名跳（静态路由）', () => {
    expect(guideEntryTarget({ route: 'dungeon' }, 'libai')).toEqual({ name: 'dungeon' })
  })
})
