/** 战斗评价和结算数据。只读战斗结果，不发奖励，不进存档。 */
import { BATTLE_REVIEW } from '../config/economy.ts'
import type { BattleResult, BattleUnitRosterEntry } from '../model/types.ts'
import { formatPercent } from '../utils/format.ts'

export type ReviewKind = keyof typeof BATTLE_REVIEW.GOALS
export type BattleGrade = 'S' | 'A' | 'B' | 'C'

/** 达成几项就是第几档 */
const GRADES: readonly [BattleGrade, string][] = [
  ['C', '艰难取胜'],
  ['B', '顺利过关'],
  ['A', '干净利落'],
  ['S', '势如破竹'],
]

export interface UnitReport {
  id: string
  defId: string
  name: string
  alive: boolean
  mvp: boolean
  damage: number
  taken: number
  healed: number
}

export interface BattleReview {
  /** 只有胜利才评级 */
  grade?: BattleGrade
  verdict: string
  /** 战败的原因和差距 */
  reason?: string
  goals: { text: string; met: boolean }[]
  /** 我方每名队员，伤害高的在前 */
  units: UnitReport[]
  damage: number
  damagePerRound: number
  /** 敌方伤害最高的一个 */
  threat?: { name: string; damage: number }
}

/** 天梯和竞技场各有一套目标，其余按有没有首领区分 */
export function reviewBattle(battle: BattleResult, duel?: 'arena' | 'ladder'): BattleReview {
  const side = (s: BattleUnitRosterEntry['side']) => battle.roster.filter((u) => u.side === s)
  const allies = side('ally')
  const enemies = side('enemy')
  const dealt = (u: BattleUnitRosterEntry) => battle.damageById[u.id] ?? 0
  const units = allies
    .map((u) => ({
      id: u.id,
      defId: u.defId,
      name: u.name,
      alive: battle.survivors.includes(u.id),
      mvp: u.id === battle.allyMvpId,
      damage: dealt(u),
      taken: battle.takenById?.[u.id] ?? 0,
      healed: battle.healById[u.id] ?? 0,
    }))
    .sort((a, b) => b.damage - a.damage)
  const damage = units.reduce((sum, u) => sum + u.damage, 0)
  const top = [...enemies].sort((a, b) => dealt(b) - dealt(a))[0]
  const data = {
    units,
    damage,
    damagePerRound: damage / Math.max(1, battle.rounds),
    threat: top && dealt(top) > 0 ? { name: top.name, damage: dealt(top) } : undefined,
  }
  if (!battle.win) return { ...data, goals: [], ...loss(battle, enemies) }

  const kind: ReviewKind = duel ?? (enemies.some((u) => u.mechanic) ? 'boss' : 'normal')
  const { lost, rounds } = BATTLE_REVIEW.GOALS[kind]
  const goals = [
    { text: lost ? `最多阵亡 ${lost} 人` : '全员存活', met: allies.length - battle.survivors.length <= lost },
    ...rounds.map((n) => ({ text: `${n} 回合内获胜`, met: battle.rounds <= n })),
  ]
  const [grade, verdict] = GRADES[goals.filter((g) => g.met).length]
  return { ...data, grade, verdict, goals }
}

function loss(battle: BattleResult, enemies: BattleUnitRosterEntry[]): Pick<BattleReview, 'verdict' | 'reason'> {
  const hp = enemies.reduce((sum, u) => sum + (battle.hpById[u.id] ?? 0), 0)
  if (hp <= 0) return { verdict: '同归于尽', reason: `第 ${battle.rounds} 回合双方同时倒下，累计伤害不及对手` }
  // 召来的援军不算进总量，否则打得越久看着差距越小
  const max = enemies.filter((u) => u.appearRound === 1).reduce((sum, u) => sum + u.maxHp, 0)
  const left = Math.max(0.001, Math.min(1, hp / max))
  const verdict = left <= BATTLE_REVIEW.LOSS_CLOSE ? '只差一点' : left <= BATTLE_REVIEW.LOSS_FAR ? '还差一截' : '差距较大'
  const how = battle.survivors.length ? `${battle.rounds} 回合用尽` : `第 ${battle.rounds} 回合全员倒下`
  return { verdict, reason: `${how}，敌方还剩 ${formatPercent(left)} 生命` }
}
