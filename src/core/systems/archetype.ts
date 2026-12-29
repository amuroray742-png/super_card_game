import { ARCHETYPE_LIST } from '../config/archetypes.ts'
import { ARCHETYPE, PVE_TACTICS } from '../config/economy.ts'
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
  /** 人数够触发流派连携 */
  chained: boolean
  /** 只差一种人时，写明差哪种。一个人都没有或已成型时为空 */
  need?: 'maker' | 'user'
}

/** 队伍在各流派上的进度。成型的在前，其次是只差一种人的。 */
export function teamArchetypes(heroes: readonly HeroDef[]): TeamArchetype[] {
  return ARCHETYPE_LIST.map((a): TeamArchetype => {
    const makers = heroes.filter((h) => heroArchetypes(h).makes.includes(a.id)).map((h) => h.id)
    const users = heroes.filter((h) => heroArchetypes(h).uses.includes(a.id)).map((h) => h.id)
    const formed = makers.length > 0 && users.length > 0
    const chained = formed && makers.length + users.length >= ARCHETYPE.CHAIN_SIZE
    const need = formed || (!makers.length && !users.length) ? undefined : makers.length ? 'user' : 'maker'
    return { id: a.id, name: a.name, makers, users, formed, chained, need }
  }).sort(
    (a, b) =>
      +b.formed - +a.formed ||
      +!!b.need - +!!a.need ||
      b.makers.length + b.users.length - a.makers.length - a.users.length,
  )
}

/** 各流派留在敌人身上的状态。护盾流用的是自己身上的盾，不在此列 */
const LEFT: Record<Exclude<ArchetypeId, 'shield'>, readonly StatusEffect['kind'][]> = {
  designate: ['designate'],
  // 毕昇的墨印也是持续伤害
  dot: ['dot', 'mark'],
  stun: ['opening'],
}

/** 制造者的搭档能引爆这种状态时，状态留给搭档，别人不抢。 */
function reserved(makerId: string, source: BattleUnit, id: ArchetypeId, all: BattleUnit[]) {
  const maker = all.find((u) => u.id === makerId)
  if (!maker?.partnerId || maker.partnerId === source.id) return false
  const partner = all.find((u) => u.id === maker.partnerId)
  return !!partner && living(partner) && !!partner.detonates?.includes(id)
}

/** 目标身上能由这名利用者引爆的状态。搭档留下的优先，其次快到期的，一次只消耗一个。 */
function primed(
  source: BattleUnit,
  target: BattleUnit,
  id: ArchetypeId,
  all: BattleUnit[],
): StatusEffect | undefined {
  if (id === 'shield') return undefined
  const own = (s: StatusEffect) => +(s.sourceId === source.partnerId)
  return target.statuses
    .filter(
      (s) => LEFT[id].includes(s.kind) && s.sourceId !== source.id && !reserved(s.sourceId, source, id, all),
    )
    .sort((a, b) => own(b) - own(a) || a.turns - b.turns)[0]
}

function ready(source: BattleUnit, round: number): ArchetypeId[] {
  return source.detonatedAt === round ? [] : (source.detonates ?? [])
}

/** 利用者的单体攻击越过阵位找带状态的敌人。首领优先，其次血量比例最低。 */
export function detonationTarget(source: BattleUnit, all: BattleUnit[], round: number) {
  const ids = ready(source, round)
  if (!ids.length) return undefined
  return all
    .filter((u) => u.side !== source.side && living(u) && ids.some((id) => primed(source, u, id, all)))
    .sort((a, b) => +!!b.bossMechanic - +!!a.bossMechanic || lowestHealth(a, b))[0]
}

export interface Detonation {
  id: ArchetypeId
  maker: string
  /** 灼毒：目标身上还没跳完的持续伤害总量 */
  pending: number
}

/** 带着队友给的盾，本回合还能引爆 */
export function shieldReady(source: BattleUnit, round: number): boolean {
  return !!source.shieldFrom && source.shield > 0 && ready(source, round).includes('shield')
}

/** 取走一个可引爆的状态，并占用本回合的次数。没有可引爆的返回空。 */
export function takeDetonation(
  source: BattleUnit,
  target: BattleUnit,
  all: BattleUnit[],
  round: number,
): Detonation | undefined {
  if (!living(source) || !living(target)) return undefined
  for (const id of ready(source, round)) {
    if (id === 'shield') {
      const maker = source.shieldFrom
      if (!maker || source.shield <= 0) continue
      source.shield = 0
      source.shieldFrom = undefined
      source.detonatedAt = round
      return { id, maker, pending: 0 }
    }
    const status = primed(source, target, id, all)
    if (!status) continue
    target.statuses.splice(target.statuses.indexOf(status), 1)
    source.detonatedAt = round
    return { id, maker: status.sourceId, pending: status.value * status.turns }
  }
  return undefined
}

/** 灼毒波及的敌人：同列与邻列还站着的。 */
export function splashed(target: BattleUnit, all: BattleUnit[]): BattleUnit[] {
  return all.filter(
    (u) => u.side === target.side && u !== target && living(u) && Math.abs((u.slot % 3) - (target.slot % 3)) <= 1,
  )
}

/** 加盾，并记下是哪名队友给的。搭档给的盾还在时不改记别人。 */
export function raiseShield(source: BattleUnit, target: BattleUnit, amount: number) {
  const keep = target.shield > 0 && !!target.shieldFrom && target.shieldFrom === target.partnerId
  target.shield += amount
  if (source !== target && !keep) target.shieldFrom = source.id
}

/**
 * 单体护盾改给谁：有护盾流利用者在场时，先给还没有盾的搭档，再给盾最少的那位。
 * 原本要护的人生命不到一半时不改。
 */
export function shieldTarget(source: BattleUnit, target: BattleUnit, all: BattleUnit[]): BattleUnit {
  if (!source.makes?.includes('shield')) return target
  if (target.hp < target.maxHp * PVE_TACTICS.rescueThreshold) return target
  const users = all
    .filter((u) => u !== source && u.side === source.side && living(u) && u.detonates?.includes('shield'))
    .sort((a, b) => a.shield - b.shield || lowestHealth(a, b))
  return users.find((u) => u.id === source.partnerId && u.shield <= 0) ?? users[0] ?? target
}

/**
 * 流派连携：同流派满三人且两种人都在场时，引爆后由另一名同流派队友跟上一击。
 * 全队每回合最多一次，由攻击最高的人出手。
 */
export function chainFollower(
  source: BattleUnit,
  id: ArchetypeId,
  all: BattleUnit[],
  round: number,
  attackOf: (unit: BattleUnit) => number,
): BattleUnit | undefined {
  const team = all.filter((u) => u.side === source.side)
  if (team.some((u) => u.chainedAt === round)) return undefined
  const kin = team.filter((u) => living(u) && (u.makes?.includes(id) || u.detonates?.includes(id)))
  if (kin.length < ARCHETYPE.CHAIN_SIZE || !kin.some((u) => u.makes?.includes(id))) return undefined
  const next = kin.filter((u) => u !== source).sort((a, b) => attackOf(b) - attackOf(a) || a.slot - b.slot)[0]
  next.chainedAt = round
  return next
}
