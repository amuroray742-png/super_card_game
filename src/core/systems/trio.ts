import { TRIO_LIST, type TrioDef } from '../config/trios.ts'
import { TRIO } from '../config/economy.ts'
import type { BattleUnit } from '../model/types.ts'
import { gridTargets, living } from './battle-grid.ts'

export interface TeamTrio {
  trio: TrioDef
  units: BattleUnit[]
}

/** 上阵的人里凑齐了哪几组 */
export function teamTrios(heroIds: readonly string[]): TrioDef[] {
  return TRIO_LIST.filter((t) => t.members.every((id) => heroIds.includes(id)))
}

/** 本场还没放过的合击，每回合最多取走一组。竞技不启用。 */
export class BattleTrios {
  private waiting: TeamTrio[]
  constructor(allies: readonly BattleUnit[]) {
    this.waiting = teamTrios(allies.map((u) => u.id)).map((trio) => ({
      trio,
      units: trio.members.map((id) => allies.find((u) => u.id === id)!),
    }))
  }
  next(round: number): TeamTrio | undefined {
    if (round < TRIO.ROUND) return
    const i = this.waiting.findIndex((t) => t.units.every(living))
    return i < 0 ? undefined : this.waiting.splice(i, 1)[0]
  }
}

/** 三人依次出手打谁。群攻时一人对付一名敌人，敌人不足三名就轮着打，保证三人都出手。 */
export function trioStrikes({ trio, units }: TeamTrio, all: BattleUnit[]) {
  const aims = gridTargets(units[0], all, trio.target)
  const hits = aims.length && aims.length * Math.ceil(units.length / aims.length)
  return Array.from({ length: hits }, (_, i) => ({
    source: units[i % units.length],
    target: aims[i % aims.length],
  }))
}
