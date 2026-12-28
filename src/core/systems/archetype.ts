import { ARCHETYPE_LIST, ARCHETYPES } from '../config/archetypes.ts'
import type { ArchetypeId, BattleUnit, HeroDef, StatusEffect } from '../model/types.ts'
import { living, lowestHealth } from './battle-grid.ts'

export interface HeroArchetypes {
  makes: ArchetypeId[]
  uses: ArchetypeId[]
}

export function heroArchetypes(hero: Pick<HeroDef, 'skills' | 'detonates'>): HeroArchetypes {
  const effects = hero.skills.find((s) => s.kind === 'battle')?.effects ?? []
  return {
    makes: ARCHETYPE_LIST.filter((a) => effects.some(a.madeBy)).map((a) => a.id),
    uses: hero.detonates ?? [],
  }
}

export interface TeamArchetype {
  id: ArchetypeId
  name: string
  makers: string[]
  users: string[]
  /** 制造者和利用者都在场 */
  formed: boolean
  /** 只差一种人时，写明差哪种。一个人都没有或已成型时为空 */
  need?: 'maker' | 'user'
}

/** 队伍在各流派上的进度。成型的在前，其次是只差一种人的。 */
export function teamArchetypes(heroes: readonly HeroDef[]): TeamArchetype[] {
  return ARCHETYPE_LIST.map((a): TeamArchetype => {
    const makers = heroes.filter((h) => heroArchetypes(h).makes.includes(a.id)).map((h) => h.id)
    const users = heroes.filter((h) => heroArchetypes(h).uses.includes(a.id)).map((h) => h.id)
    const formed = makers.length > 0 && users.length > 0
    const need = formed || (!makers.length && !users.length) ? undefined : makers.length ? 'user' : 'maker'
    return { id: a.id, name: a.name, makers, users, formed, need }
  }).sort(
    (a, b) =>
      +b.formed - +a.formed ||
      +!!b.need - +!!a.need ||
      b.makers.length + b.users.length - a.makers.length - a.users.length,
  )
}

/** 目标身上能由这名利用者引爆的状态。多人标定时先用快到期的，一次只消耗一个。 */
function primed(source: BattleUnit, target: BattleUnit, id: ArchetypeId): StatusEffect | undefined {
  return target.statuses
    .filter((s) => s.kind === id && s.sourceId !== source.id)
    .sort((a, b) => a.turns - b.turns)[0]
}

function ready(source: BattleUnit, round: number): ArchetypeId[] {
  return source.detonatedAt === round ? [] : (source.detonates ?? [])
}

/** 利用者的单体攻击越过阵位找带状态的敌人。首领优先，其次血量比例最低。 */
export function detonationTarget(source: BattleUnit, all: BattleUnit[], round: number) {
  const ids = ready(source, round)
  if (!ids.length) return undefined
  return all
    .filter((u) => u.side !== source.side && living(u) && ids.some((id) => primed(source, u, id)))
    .sort((a, b) => +!!b.bossMechanic - +!!a.bossMechanic || lowestHealth(a, b))[0]
}

/** 取走一个可引爆的状态，并占用本回合的次数。没有可引爆的返回空。 */
export function takeDetonation(source: BattleUnit, target: BattleUnit, round: number) {
  if (!living(source) || !living(target)) return undefined
  for (const id of ready(source, round)) {
    const status = primed(source, target, id)
    if (!status) continue
    target.statuses.splice(target.statuses.indexOf(status), 1)
    source.detonatedAt = round
    return { archetype: ARCHETYPES[id], maker: status.sourceId }
  }
  return undefined
}
