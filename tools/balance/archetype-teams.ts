/** 流派强度的公共口径，报表与 tests/unit/archetype-balance.test.ts 共用。 */
import { HEROES, HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { ARCHETYPE_LIST } from '../../src/core/config/archetypes.ts'
import { STAGES, stageEncounter } from '../../src/core/config/stages.ts'
import { PARTNER_BY_HERO } from '../../src/core/config/partners.ts'
import { TRIO_LIST, type TrioDef } from '../../src/core/config/trios.ts'
import { Rng } from '../../src/core/rng.ts'
import { heroArchetypes } from '../../src/core/systems/archetype.ts'
import { runBattle } from '../../src/core/systems/battle.ts'
import { makeRelicUid } from '../../src/core/systems/relic.ts'
import { preferredSlotForRole } from '../../src/core/systems/team.ts'
import type { ArchetypeId, HeroRuntime } from '../../src/core/model/types.ts'
import { referenceGearAt, referenceRelics } from './reference-build.ts'
import '../../src/core/config/relics.ts'

/** 新号靠 SR 与 R 就该凑得出，所以只用这两档比 */
const COMMON = HEROES.filter((h) => h.rarity === 'SR' || h.rarity === 'R')
const HEALERS = ['nangdengel', 'huatuo']
const DEALERS = COMMON.filter(
  (h) => (h.role === '猛将' || h.role === '器者') && heroArchetypes(h).makes.length === 0
    && h.skills.some((s) => s.kind === 'battle' && s.effects.some((e) => e.type === 'damage')),
).map((h) => h.id)

export const BOSS_STAGES = STAGES.filter((s) => s.isBoss)

export const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length

function hero(id: string, level: number, slot: number): HeroRuntime {
  const def = HERO_INDEX.get(id)!
  const [star, skill, relic] = referenceGearAt(level)
  // 词条固定，只比阵容
  let uid = 0
  const relics = referenceRelics(relic, new Rng(777), () => makeRelicUid(++uid))
  return {
    def, relics, slot,
    state: { id, level, exp: 0, star, skillLevels: [skill, skill, skill], shards: 0, coreAwakened: star >= 4, obtainedAt: 0 },
  }
}

export function deploy(ids: readonly string[], level: number): HeroRuntime[] {
  const front = ids.filter((id) => preferredSlotForRole(HERO_INDEX.get(id)!.role) === 'front')
  const back = ids.filter((id) => !front.includes(id))
  while (front.length > 3) back.push(front.pop()!)
  while (back.length > 3) front.push(back.pop()!)
  return [...front.map((id, i) => hero(id, level, i)), ...back.map((id, i) => hero(id, level, 3 + i))]
}

/** 各首领关能扛住的最大敌方倍率的对数，按章排列。两队之差就是强度差。 */
export function bossCeilings(ids: readonly string[], seeds = 3, steps = 6): number[] {
  return BOSS_STAGES.map((stage) => {
    const allies = deploy(ids, stage.chapter * 24)
    const encounter = stageEncounter(stage)
    let lo = Math.log(0.15)
    let hi = Math.log(8)
    for (let i = 0; i < steps; i++) {
      const mid = (lo + hi) / 2
      let wins = 0
      for (let s = 0; s < seeds; s++) {
        const ctx = { mode: 'pve' as const, seed: 1000 + s * 131 + i }
        if (runBattle({ allies, ...encounter, enemyScale: stage.enemyScale * Math.exp(mid), ctx }).win) wins++
      }
      if (wins * 2 >= seeds) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  })
}

export function bossCeiling(ids: readonly string[], seeds?: number, steps?: number): number {
  return mean(bossCeilings(ids, seeds, steps))
}

/** 同等级打十章首领，全队每回合伤害的对数平均。限回合的关卡里看它就知道谁拖得久。 */
export function bossPace(ids: readonly string[], seeds = 2): number {
  let sum = 0
  for (const stage of BOSS_STAGES) {
    const allies = deploy(ids, stage.chapter * 24)
    const encounter = stageEncounter(stage)
    for (let seed = 1; seed <= seeds; seed++) {
      const r = runBattle({ allies, ...encounter, enemyScale: stage.enemyScale, ctx: { mode: 'pve', seed } })
      const damage = ids.reduce((n, id) => n + (r.damageById[id] ?? 0), 0)
      sum += Math.log(damage / r.rounds)
    }
  }
  return sum / BOSS_STAGES.length / seeds
}

const MEMBERS = new Map(
  ARCHETYPE_LIST.map((a) => [a.id, {
    makers: COMMON.filter((h) => heroArchetypes(h).makes.includes(a.id)).map((h) => h.id),
    users: COMMON.filter((h) => heroArchetypes(h).uses.includes(a.id)).map((h) => h.id),
  }]),
)

/** 抽一队：一名医者，指定人数的制造者与利用者，其余补输出。人数为 0 就是五名输出。 */
export function sampleTeams(id: ArchetypeId, makers: number, users: number, count: number): string[][] {
  const rng = new Rng(21)
  const pool = MEMBERS.get(id)!
  const others = DEALERS.filter((h) => !pool.users.includes(h))
  return Array.from({ length: count }, () => {
    const team = new Set<string>()
    const add = (from: readonly string[], n: number) => {
      const size = team.size + n
      while (team.size < size) team.add(from[Math.floor(rng.next() * from.length)])
    }
    add(HEALERS, 1)
    add(pool.makers, makers)
    add(pool.users, users)
    add(makers + users ? others : DEALERS, 6 - team.size)
    return [...team]
  })
}

export function average(teams: readonly string[][], measure: (team: string[]) => number): number {
  return teams.reduce((sum, team) => sum + measure(team), 0) / teams.length
}

export function averageCeiling(teams: readonly string[][], seeds?: number, steps?: number): number {
  return average(teams, (team) => bossCeiling(team, seeds, steps))
}

/** 一对搭档值多少：同样六个人，规则生效与不生效的差距。 */
export function partnerGain(members: readonly string[], teams: readonly string[][]): number {
  const squads = teams.map((team) => [...new Set([...members, ...team])].slice(0, 6))
  const pair = PARTNER_BY_HERO.get(members[0])!
  const linked = squads.map((team) => bossCeiling(team, 5, 7))
  members.forEach((id) => PARTNER_BY_HERO.delete(id))
  try {
    return squads.reduce((sum, team, i) => sum + linked[i] - bossCeiling(team, 5, 7), 0) / squads.length
  } finally {
    members.forEach((id) => PARTNER_BY_HERO.set(id, pair))
  }
}

/** 一组群英合击值多少，算法同上。 */
export function trioGain(trio: TrioDef, teams: readonly string[][], seeds = 5): number {
  const squads = teams.map((team) => [...new Set([...trio.members, ...team])].slice(0, 6))
  const list = TRIO_LIST as TrioDef[]
  const all = [...list]
  const linked = squads.map((team) => bossCeiling(team, seeds, 7))
  list.length = 0
  try {
    return squads.reduce((sum, team, i) => sum + linked[i] - bossCeiling(team, seeds, 7), 0) / squads.length
  } finally {
    list.push(...all)
  }
}
