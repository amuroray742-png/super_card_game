import { FIRST_RELIC_STAGE } from '../../core/systems/dungeons.ts'
import type { TutorialModuleEntry } from '../../core/config/tutorial.ts'

/** 从「未完成的引导」点一条去哪。队员类引导去第一位队员的详情页，遗物类去仓库。 */
export function guideEntryTarget(
  module: { route: string; entry?: TutorialModuleEntry },
  firstOwnedHeroId: string | undefined,
): string | { name: string } {
  switch (module.entry?.kind) {
    case 'firstHero':
      return firstOwnedHeroId ? `/hero/${firstOwnedHeroId}` : { name: 'temple' }
    case 'relicWarehouse':
      return '/forge?tab=relics'
    default:
      return { name: module.route }
  }
}

/** 直接定位入门关的挑战按钮，跳过套装与概率表。 */
export const firstRelicRoute = { path: '/dungeon', query: { kind: 'relic', stage: FIRST_RELIC_STAGE.id } }
