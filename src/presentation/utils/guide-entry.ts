import { FIRST_RELIC_STAGE } from '../../core/systems/dungeons.ts'
import type { TutorialModuleEntry } from '../../core/config/tutorial.ts'

/**
 * 「未完成的教学」的**直达目标**解析（细化稿 §6.6 的「点击直达」）。
 *
 * ## 为什么需要它
 *
 * `route` 只是 vue-router 的**路由名**。静态路由（`/expedition`、`/temple`……）
 * 直接跳就行；但 `/hero/:id` 与 `/relic/:uid` 这类**带必填参数**的路由，
 * 光有路由名**跳不过去**（vue-router 会因缺参数报错）⇒
 * 这几条教学要在模块表里登记「参数从哪来」（`TutorialModuleDef.entry`）。
 *
 * ## 口径
 *
 * - **路由参数是页面层的事**：core 不知道路由表 ⇒ 这份解析在表现层（铁律 #1）。
 * - **新增模块只加配置**（铁律 #3）：这里只认 `entry.kind` 这两个取值；
 *   加一条用静态路由的模块 ⇒ 模块表里什么都不用填。
 */
export interface GuideEntryModule {
  /** 入口路由名（vue-router 的 name） */
  route: string
  /** 直达目标登记（带参数的路由才有） */
  entry?: TutorialModuleEntry
}

/**
 * 解析「点这一条 ⇒ 去哪」。
 *
 * @param module 模块的路由信息（路由名 + 直达登记）
 * @param firstOwnedHeroId 第一个已拥有队员的 id（`firstHero` 口径用；没有 ⇒ 退回名册页）
 * @returns 传给 `router.push` 的目标（路径字符串或 `{ name }`）
 */
export function guideEntryTarget(
  module: GuideEntryModule,
  firstOwnedHeroId: string | undefined,
): string | { name: string } {
  switch (module.entry?.kind) {
    case 'firstHero':
      // ⚠ 队员类教学的锚点（升星 / 技能升级 / 训练进阶）都在**队员详情页**
      //   ⇒ 落到第一个已拥有队员的详情页；没有队员时这些教学本就不会触发
      //   （触发谓词要求「持有队员」）⇒ 退回名册页兜底。
      return firstOwnedHeroId ? `/hero/${firstOwnedHeroId}` : { name: 'temple' }
    case 'relicWarehouse':
      // ⚠ 遗物详情页要一件具体遗物的 uid，而仓库走**服务端分页**、客户端镜像里只有已装备件
      //   ⇒ 落到遗物仓库（背包页的「遗物」分类），由引导卡指向「打开遗物」。
      return '/forge?tab=relics'
    default:
      return { name: module.route }
  }
}

/** 直接定位入门关的挑战按钮，跳过套装与概率表。 */
export const firstRelicRoute = { path: '/dungeon', query: { kind: 'relic', stage: FIRST_RELIC_STAGE.id } }
