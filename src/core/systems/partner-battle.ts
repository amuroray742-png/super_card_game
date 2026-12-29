import type { BattleLogEntry, BattleUnit, SkillDef, StatusEffect } from '../model/types.ts'
import { PARTNER_BY_HERO, type PartnerDef } from '../config/partners.ts'
import { TRIOS } from '../config/trios.ts'
import { ARCHETYPE_PARTNER as A } from '../config/economy.ts'
import { formatNumber } from '../utils/format.ts'
import { living } from './battle-grid.ts'
import { raiseShield, type Detonation } from './archetype.ts'
import type { TraitEnv } from './traits.ts'

interface Link {
  pair: PartnerDef
  partner: BattleUnit
}

/** 主线指定搭档。两人都在场才生效，每对每回合最多一次。 */
export class BattlePartners {
  private links = new Map<BattleUnit, Link>()
  private used = new Map<PartnerDef, number>()
  private units: BattleUnit[]
  constructor(units: BattleUnit[]) {
    this.units = units
    for (const unit of units) {
      const pair = PARTNER_BY_HERO.get(unit.id)
      if (!pair) continue
      const partner = units.find((u) => u !== unit && u.side === unit.side && pair.members.includes(u.id))
      if (!partner) continue
      this.links.set(unit, { pair, partner })
      unit.partnerId = partner.id
    }
  }
  private ready(actor: BattleUnit, round: number) {
    const link = this.links.get(actor)
    if (link && living(actor) && living(link.partner) && this.used.get(link.pair) !== round) return link
  }
  private trigger(actor: BattleUnit, link: Link, target: BattleUnit, env: TraitEnv, effect: string, extra?: Partial<BattleLogEntry>) {
    this.used.set(link.pair, env.round)
    env.push({
      round: env.round,
      kind: 'tactic',
      actorId: actor.id,
      targetId: target.id,
      amount: 0,
      text: `${actor.name}与${link.partner.name}触发「${link.pair.name}」，${effect}`,
      bond: { name: link.pair.name, initiator: actor.id, partner: link.partner.id },
      ...extra,
    })
  }
  /** 引爆结算之后调用。只有状态恰好来自搭档时才触发。 */
  detonated(actor: BattleUnit, target: BattleUnit, { id, maker }: Detonation, env: TraitEnv) {
    const link = this.ready(actor, env.round)
    if (!link || link.pair.rule !== id || link.partner.id !== maker) return
    const { partner } = link
    switch (id) {
      case 'designate':
        if (!living(target)) return
        this.trigger(actor, link, target, env, `${partner.name}指出要害，${actor.name}再补一击`)
        env.dealDamage(actor, target, A.STRIKE)
        return
      case 'dot':
        if (!living(target)) return
        affect(target, { kind: 'debuff', stat: 'def', value: A.CORRODE, turns: A.TURNS, sourceId: partner.id })
        this.trigger(actor, link, target, env, `腐蚀${target.name}的防御`)
        return
      case 'stun':
        for (const u of [actor, partner]) u.charge = Math.min(u.chargeMax, u.charge + A.CHARGE)
        this.trigger(actor, link, partner, env, `两人各得 ${A.CHARGE} 格蓄力`, {
          // 出手的人由技能条目写明，这里只写搭档
          chargeGain: { id: partner.id, cur: partner.charge, max: partner.chargeMax },
        })
        return
      case 'shield': {
        this.trigger(actor, link, actor, env, `${partner.name}补上护盾`)
        const amount = Math.max(1, Math.round(partner.maxHp * A.SHIELD))
        // 补的盾撑过敌人这一轮，下回合还能引爆
        raiseShield(partner, actor, amount)
        env.push({
          round: env.round,
          kind: 'shield',
          actorId: partner.id,
          targetId: actor.id,
          amount,
          shieldState: { remaining: actor.shield, raised: true },
          text: `${partner.name}为${actor.name}补盾 ${amount}`,
        })
      }
    }
  }

  /** 战技或终结技帮到队友之后调用。 */
  assisted(actor: BattleUnit, skill: SkillDef, env: TraitEnv) {
    const link = this.ready(actor, env.round)
    if (!link || link.pair.rule !== 'support' || skill.kind === 'normal' || !skill.effects.some(helps)) return
    const { partner } = link
    const target = this.units
      .filter((u) => u.side === actor.side && living(u))
      .sort((a, b) => b.stats.atk - a.stats.atk || a.slot - b.slot)[0]
    affect(target, { kind: 'buff', stat: 'atk', value: A.HEARTEN, turns: A.TURNS, sourceId: partner.id })
    this.trigger(actor, link, target, env, `${partner.name}鼓舞${target.name}`)
  }
}

/** 同一人给的同种加成只刷新，不叠加 */
function affect(target: BattleUnit, status: StatusEffect) {
  const old = target.statuses.find(
    (s) => s.kind === status.kind && s.stat === status.stat && s.sourceId === status.sourceId,
  )
  if (old) Object.assign(old, { turns: Math.max(old.turns, status.turns), value: Math.max(old.value, status.value) })
  else target.statuses.push(status)
}

/** 这个效果是在帮队友，而不是只顾自己或打敌人 */
function helps(effect: SkillDef['effects'][number]) {
  return (
    ['heal', 'shield', 'buff', 'cleanse', 'renew', 'extend', 'volley'].includes(effect.type) &&
    effect.target !== 'self'
  )
}

export function cleanse(unit: BattleUnit, poisonOnly = false) {
  const i = unit.statuses.findIndex(
    (s: StatusEffect) => (s.kind === 'dot' || s.kind === 'mark') && (!poisonOnly || s.dotKind === 'poison'),
  )
  if (i < 0) return false
  unit.statuses.splice(i, 1)
  return true
}

/** 带标记的伤害合计。打在护盾上的也算，全额吸收时 amount 就是吸收量 */
function dealt(log: BattleLogEntry[], mark: (e: BattleLogEntry) => unknown) {
  return log
    .filter((e) => e.kind === 'damage' && mark(e))
    .reduce((sum, e) => sum + e.amount + (e.absorbed ? 0 : (e.shieldState?.absorbed ?? 0)), 0)
}

export function tacticalHighlight(log: BattleLogEntry[], units: BattleUnit[]): string | undefined {
  const trios = log
    .filter((e) => e.trio && e.kind === 'tactic')
    .map(({ trio }) => `合击「${TRIOS[trio!].name}」打出 ${formatNumber(dealt(log, (e) => e.trio === trio))} 点伤害`)
  const count = log.filter((e) => e.detonate && e.kind === 'tactic').length
  if (count) {
    const total = dealt(log, (e) => e.detonate)
    const chains = log.filter((e) => e.chain && e.kind === 'followup').length
    const eased = log.filter((e) => e.bossCue === 'eased').length
    return (
      `引爆 ${count} 次，共打出 ${formatNumber(total)} 点伤害` +
      (chains ? `，连携 ${chains} 次` : '') +
      (eased ? `，克制首领 ${eased} 次` : '') +
      trios.map((text) => '，' + text).join('')
    )
  }
  if (trios.length) return trios.join('，')
  const bond = log.find((e) => e.bond)
  if (bond) return bond.text
  const guard = log.find((e) => e.kind === 'guard')
  if (guard) {
    const total = log.filter(
      (e) => e.kind === 'guard' && e.actorId === guard.actorId && e.targetId === guard.targetId,
    ).length
    return `${units.find((u) => u.id === guard.actorId)?.name}替${units.find((u) => u.id === guard.targetId)?.name}挡下了 ${total} 次单体攻击`
  }
  return log.find((e) => e.impact && ['column', 'middleColumn', 'rear'].includes(e.impact.scope))?.text
}
