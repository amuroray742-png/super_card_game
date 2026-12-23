/**
 * 营地经营的节奏模拟，走真实动作链。`camp.ts` 出报表，单测复用同一份玩法。
 *
 * 模拟玩家每次上线：全部收取 → 交付 → 按委托安排加工 → 派驻 → 有余力就升级。
 */
import { CAMP_BUILDINGS, CAMP_GOOD_IDS } from '../../src/core/config/camp.ts'
import { EXP_BOOK_ITEM_EXP, type ItemId } from '../../src/core/config/items.ts'
import { CAMP } from '../../src/core/config/economy.ts'
import { STAGES_PER_CHAPTER } from '../../src/core/config/stages.ts'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import type { RewardBundle, SaveData } from '../../src/core/model/types.ts'
import { Rng } from '../../src/core/rng.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { applyAction, type ActionContext, type GameAction } from '../../src/core/systems/actions.ts'
import {
  autoCampPosts,
  campUpgradeCost,
  deliverableOrders,
  hasGoods,
  ordersNeed,
  suggestJobs,
} from '../../src/core/systems/camp.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { completeAllTutorials } from './tutorial-done.ts'

const DAY = 86_400_000
/** 北京时间周一上午 9 点 */
export const MONDAY = Date.UTC(2026, 11, 21, 1)

export interface CampPlan {
  days: number
  chapter: number
  /** 一周里哪几天上线，0 = 周一 */
  weekdays: readonly number[]
  staffed: boolean
  upgrade: boolean
  seed?: number
}

export interface CampReport {
  save: SaveData
  /** 每周获得的裂隙结晶 */
  crystals: number[]
  /** 每周交付数 */
  delivered: number[]
  /** 每天升级次数 */
  upgrades: number[]
  /** 单日训练手册折算经验的最大值 */
  maxDailyExp: number
  silverEarned: number
  silverSpent: number
  /** 全部升满的日子，未满为 null */
  maxedOnDay: number | null
}

export function simulateCamp(plan: CampPlan): CampReport {
  const save = createNewSave(MONDAY, 1)
  save.campaign.clearedStage = plan.chapter * STAGES_PER_CHAPTER
  save.player.silver = 1e15
  for (const hero of HEROES.slice(0, 24)) save.heroes[hero.id] = createHeroState(hero.id, MONDAY)
  completeAllTutorials(save)

  const rng = new Rng(plan.seed ?? 7)
  const ctx: ActionContext = { now: MONDAY, rng, randomSeed: () => rng.nextSeed() }
  const act = (action: GameAction) => {
    const out = applyAction(save, action as never, ctx)
    return out.ok ? out.result : null
  }
  const report: CampReport = {
    save, crystals: [], delivered: [], upgrades: [], maxDailyExp: 0, silverEarned: 0, silverSpent: 0, maxedOnDay: null,
  }
  act({ type: 'camp.open' })

  for (let day = 0; day < plan.days; day++) {
    ctx.now = MONDAY + day * DAY
    const week = Math.floor(day / 7)
    report.crystals[week] ??= 0
    report.delivered[week] ??= 0
    report.upgrades[day] = 0
    if (!plan.weekdays.includes(day % 7)) continue

    act({ type: 'camp.collect' })
    const ids = deliverableOrders(save.camp)
    if (ids.length > 0) {
      const rewards = act({ type: 'camp.deliver', orderIds: ids }) as RewardBundle
      report.crystals[week] += rewards.crystals ?? 0
      report.delivered[week] += ids.length
      report.silverEarned += rewards.silver ?? 0
      const exp = Object.entries(rewards.items ?? {})
        .reduce((sum, [id, n]) => sum + (EXP_BOOK_ITEM_EXP[id as ItemId] ?? 0) * n, 0)
      report.maxDailyExp = Math.max(report.maxDailyExp, exp)
    }
    for (const def of CAMP_BUILDINGS) {
      if (def.kind !== 'workshop') continue
      const jobs = suggestJobs(save.camp, def.id)
      if (jobs.length > 0) act({ type: 'camp.craft', buildingId: def.id, jobs })
    }
    for (let again = plan.upgrade; again;) {
      const next = [...CAMP_BUILDINGS]
        .sort((a, b) => save.camp.buildings[a.id].level - save.camp.buildings[b.id].level)
        .find((def) => {
          const cost = campUpgradeCost(save, def.id)
          if (!cost) return false
          // 留出未交委托直接要的原料
          const reserve = ordersNeed(save.camp, save.camp.orders.map((o) => o.id))
          const need = Object.fromEntries(CAMP_GOOD_IDS.map((id) =>
            [id, cost.goods[id] ? cost.goods[id] + (reserve[id] ?? 0) : 0]))
          return hasGoods(save.camp.goods, need)
        })
      again = next !== undefined
      if (!next) break
      report.silverSpent += campUpgradeCost(save, next.id)!.silver
      act({ type: 'camp.upgrade', buildingId: next.id })
      report.upgrades[day]++
    }
    if (plan.staffed) act({ type: 'camp.assign', posts: autoCampPosts(save) })
    if (report.maxedOnDay === null && CAMP_BUILDINGS.every((b) => save.camp.buildings[b.id].level === CAMP.MAX_LEVEL)) {
      report.maxedOnDay = day + 1
    }
  }
  return report
}
