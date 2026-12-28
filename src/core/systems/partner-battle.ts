import type { BattleLogEntry, BattleUnit, StatusEffect } from '../model/types.ts'
import { PARTNER_BY_HERO, type PartnerDef, type PartnerRule } from '../config/partners.ts'
import { PVE_TACTICS as P } from '../config/economy.ts'
import { formatNumber } from '../utils/format.ts'
import { living, lowestHealth } from './battle-grid.ts'
import type { DamageOutcome, TraitEnv } from './traits.ts'

interface Link {
  pair: PartnerDef
  partner: BattleUnit
}
export class BattlePartners {
  private links = new Map<BattleUnit, Link>()
  private used = new Map<PartnerDef, number>()
  private hits = new Map<BattleUnit, BattleUnit>()
  private openings = new Map<BattleUnit, Set<BattleUnit>>()
  private sightings = new Map<BattleUnit, BattleUnit>()
  private units: BattleUnit[]
  constructor(units: BattleUnit[]) {
    this.units = units
    for (const unit of units) {
      const pair = PARTNER_BY_HERO.get(unit.id)
      if (!pair) continue
      const partner = units.find((u) => u !== unit && u.side === unit.side && pair.members.includes(u.id))
      if (partner) this.links.set(unit, { pair, partner })
    }
  }
  private ready(actor: BattleUnit, rule: PartnerRule, round: number) {
    const link = this.links.get(actor)
    if (
      link?.pair.rule === rule &&
      living(actor) &&
      living(link.partner) &&
      this.used.get(link.pair) !== round
    )
      return link
  }
  private trigger(actor: BattleUnit, link: Link, target: BattleUnit, env: TraitEnv, effect: string) {
    this.used.set(link.pair, env.round)
    env.push({
      round: env.round,
      kind: 'tactic',
      actorId: actor.id,
      targetId: target.id,
      amount: 0,
      text: `${actor.name}与${link.partner.name}触发「${link.pair.name}」，${effect}`,
      bond: { name: link.pair.name, initiator: actor.id, partner: link.partner.id },
    })
  }
  private restore(actor: BattleUnit, target: BattleUnit, env: TraitEnv, kind: 'heal' | 'shield') {
    const base = Math.round(actor.maxHp * (kind === 'heal' ? P.linkHeal : P.linkShield))
    const amount = kind === 'heal' ? Math.min(base, target.maxHp - target.hp) : base
    if (kind === 'heal') {
      target.hp += amount
      env.healById[actor.id] = (env.healById[actor.id] ?? 0) + amount
    } else target.shield += amount
    env.push({
      round: env.round,
      kind,
      actorId: actor.id,
      targetId: target.id,
      amount,
      ...(kind === 'shield' ? { shieldState: { remaining: target.shield, raised: true } } : {}),
      text: `${actor.name}为${target.name}${kind === 'heal' ? '回复生命' : '补盾'} ${amount}`,
    })
  }
  weakenDefense(actor: BattleUnit, target: BattleUnit) {
    const targets = this.openings.get(actor) ?? new Set<BattleUnit>()
    targets.add(target)
    this.openings.set(actor, targets)
  }
  designate(actor: BattleUnit, target: BattleUnit) {
    this.sightings.set(actor, target)
  }
  aim(actor: BattleUnit, env: TraitEnv) {
    const link = this.ready(actor, 'sight', env.round)
    if (!link) return
    const target = this.sightings.get(link.partner)
    if (
      !target ||
      !living(target) ||
      !target.statuses.some((s) => s.kind === 'designate' && s.sourceId === link.partner.id)
    )
      return
    this.sightings.delete(link.partner)
    this.trigger(actor, link, target, env, `循标攻击${target.name}`)
    return target
  }
  hit(actor: BattleUnit, target: BattleUnit, outcome: DamageOutcome, env: TraitEnv) {
    if (outcome.shieldBroken) {
      const defend = this.ready(target, 'defend', env.round)
      if (defend) {
        this.trigger(target, defend, target, env, '失盾后获得交防')
        this.restore(defend.partner, target, env, 'shield')
      }
      const link = this.ready(actor, 'break', env.round)
      if (link && living(target)) {
        target.suppressNextHit = true
        this.trigger(actor, link, target, env, `压制${target.name}的下一击`)
      }
    }
    if (outcome.killed && target.slot < 3) {
      const link = this.ready(actor, 'ride', env.round)
      const rear = this.units.find((u) => u.side === target.side && u.slot === target.slot + 3 && living(u))
      if (link && rear) {
        this.trigger(actor, link, rear, env, `追击暴露的${rear.name}`)
        env.dealDamage(link.partner, rear, P.linkStrike)
      }
    }
    if (!living(target)) return
    const encircle = this.ready(actor, 'encircle', env.round)
    if (
      encircle &&
      actor.slot % 3 !== encircle.partner.slot % 3 &&
      this.hits.get(encircle.partner) === target
    ) {
      this.hits.delete(encircle.partner)
      target.denyNextGuard = true
      this.trigger(actor, encircle, target, env, `封住${target.name}的下一次援护`)
    }
    this.hits.set(actor, target)
    const print = this.ready(actor, 'print', env.round)
    if (print) {
      const ink = target.statuses.find(
        (s) => (s.kind === 'dot' || s.kind === 'mark') && s.sourceId === print.partner.id,
      )
      const next = this.units
        .filter(
          (u) => u.side === target.side && living(u) && Math.abs((u.slot % 3) - (target.slot % 3)) === 1,
        )
        .sort((a, b) => a.slot - b.slot)[0]
      if (ink && next) {
        next.statuses.push({
          kind: 'dot',
          sourceId: actor.id,
          turns: 1,
          value: ink.value,
          dotKind: ink.dotKind,
        })
        this.trigger(actor, print, next, env, `将一跳持续伤害拓给${next.name}`)
      }
    }
    const exploit = this.ready(actor, 'exploit', env.round)
    if (
      exploit &&
      this.openings.get(exploit.partner)?.has(target) &&
      target.statuses.some(
        (s) => s.kind === 'debuff' && s.stat === 'def' && s.sourceId === exploit.partner.id,
      )
    ) {
      this.openings.get(exploit.partner)?.delete(target)
      this.trigger(
        actor,
        exploit,
        target,
        env,
        `${exploit.partner.name}削弱${target.name}的防御，${actor.name}追加轻击`,
      )
      env.dealDamage(actor, target, P.linkStrike)
    }
  }
  support(actor: BattleUnit, target: BattleUnit, before: number, healed: boolean, env: TraitEnv) {
    const triage = healed && this.ready(actor, 'triage', env.round)
    if (triage) {
      const other = this.units
        .filter((u) => u.side === actor.side && u !== target && living(u) && u.hp < u.maxHp)
        .sort(lowestHealth)[0]
      if (other) {
        this.trigger(actor, triage, other, env, `接诊${other.name}`)
        this.restore(triage.partner, other, env, 'heal')
      }
    }
    const aid = this.ready(actor, 'aid', env.round)
    if (aid && before < target.maxHp * P.rescueThreshold && cleanse(target))
      this.trigger(actor, aid, target, env, `净化${target.name}`)
  }
  interrupt(actor: BattleUnit, threatened: BattleUnit[], env: TraitEnv) {
    const link = this.ready(actor, 'interrupt', env.round)
    const target = threatened.filter(living).sort(lowestHealth)[0]
    if (link && target) {
      this.trigger(actor, link, target, env, `掩护${target.name}`)
      this.restore(link.partner, target, env, 'shield')
    }
  }
  column(victims: BattleUnit[], env: TraitEnv) {
    for (const actor of victims) {
      const link = this.ready(actor, 'divert', env.round)
      if (!link || !victims.includes(link.partner)) continue
      const target = [actor, link.partner].sort(lowestHealth)[0]
      if (target.hp >= target.maxHp) continue
      this.trigger(actor, link, target, env, `救护${target.name}`)
      this.restore(target === actor ? link.partner : actor, target, env, 'heal')
    }
  }
  ultimate(actor: BattleUnit, env: TraitEnv) {
    const link = this.ready(actor, 'command', env.round)
    if (!link || link.partner.commandReady) return
    link.partner.commandReady = true
    this.trigger(actor, link, link.partner, env, '传令准备下一次战技')
  }
}
export function cleanse(unit: BattleUnit, poisonOnly = false) {
  const i = unit.statuses.findIndex(
    (s: StatusEffect) => (s.kind === 'dot' || s.kind === 'mark') && (!poisonOnly || s.dotKind === 'poison'),
  )
  if (i < 0) return false
  unit.statuses.splice(i, 1)
  return true
}

export function tacticalHighlight(log: BattleLogEntry[], units: BattleUnit[]): string | undefined {
  const blasts = log.filter((e) => e.detonate && e.kind === 'damage')
  if (blasts.length) {
    // 打在护盾上的也算，全额吸收时 amount 就是吸收量
    const total = blasts.reduce((sum, e) => sum + e.amount + (e.absorbed ? 0 : (e.shieldState?.absorbed ?? 0)), 0)
    return `引爆 ${blasts.length} 次，共打出 ${formatNumber(total)} 点伤害`
  }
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
