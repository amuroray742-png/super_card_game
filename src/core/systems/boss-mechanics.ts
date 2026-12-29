/** 首领机制，以及流派引爆后的克制。规则见 artifacts/archetype-design.md。 */
import { BATTLE, BOSS_COUNTER } from '../config/economy.ts'
import type { ArchetypeId, BattleLogEntry, BattleUnit, BossMechanic } from '../model/types.ts'
import { living } from './battle-grid.ts'

export interface BossHooks {
  round: number
  push: (entry: BattleLogEntry) => void
  healById: Record<string, number>
}

const percent = (n: number) => `${Math.round(n * 100)}%`

/** 机制正被克制 */
export function bossEased(boss: BattleUnit, round: number): boolean {
  return (boss.easedUntil ?? 0) >= round
}

function sheltered(boss: BattleUnit, all: readonly BattleUnit[]) {
  return all.some((u) => u.summoned && u.side === boss.side && living(u))
}

/** 首领减免的伤害比例：重甲、冰甲，或援军在场时的庇护。被克制时为 0。 */
export function bossGuard(boss: BattleUnit, all: readonly BattleUnit[], round: number): number {
  const mech = boss.bossMechanic
  if (!mech || bossEased(boss, round)) return 0
  if (mech.type === 'armor') return mech.ratio
  return mech.type === 'summon' && sheltered(boss, all) ? mech.guard : 0
}

const rage = (boss: BattleUnit) =>
  boss.statuses.find((s) => s.kind === 'buff' && s.stat === 'atk' && s.sourceId === boss.id)

/** 被克制时和恢复时的战报。没有克制关系的护盾阶段不会走到。 */
function describe(mech: BossMechanic, name: string): { eased: string; back: string } {
  const turns = `${BOSS_COUNTER.ROUNDS} 回合内`
  switch (mech.type) {
    case 'armor':
      return { eased: `${name}的${mech.name}碎裂，${turns}不再减伤`, back: `${name}重新凝起${mech.name}` }
    case 'summon':
      return { eased: `${name}失去援军庇护，${turns}不再减伤`, back: `援军重新护住${name}` }
    case 'regen':
      return {
        eased: `${name}的再生被压住，${turns}回血减少 ${percent(1 - BOSS_COUNTER.REGEN_LEFT)}`,
        back: `${name}恢复再生`,
      }
    case 'enrage':
      return {
        eased: `${name}的狂暴被压住，${turns}加攻减少 ${percent(1 - BOSS_COUNTER.ENRAGE_LEFT)}`,
        back: `${name}再度狂暴`,
      }
    default:
      return { eased: `${name}的荆棘被压平，${turns}不再反伤`, back: `${name}重新竖起荆棘` }
  }
}

/** 对口流派引爆后，机制减弱或失效，全队受益。机制还没起作用时不算。 */
export function counterBoss(
  source: BattleUnit,
  boss: BattleUnit,
  id: ArchetypeId,
  all: readonly BattleUnit[],
  hooks: BossHooks,
) {
  const mech = boss.bossMechanic
  if (!mech || mech.counter !== id) return
  if (mech.type === 'enrage' && !rage(boss)) return
  if (mech.type === 'summon' && !sheltered(boss, all)) return
  const extended = bossEased(boss, hooks.round)
  boss.easedUntil = hooks.round + BOSS_COUNTER.ROUNDS - 1
  if (extended) return
  if (mech.type === 'enrage') rage(boss)!.value = mech.atkBonus * BOSS_COUNTER.ENRAGE_LEFT
  hooks.push({
    round: hooks.round,
    kind: 'tactic',
    actorId: source.id,
    targetId: boss.id,
    amount: 0,
    bossCue: 'eased',
    text: describe(mech, boss.name).eased,
  })
}

/** 回合末：再生、狂暴，然后是克制到期。 */
export function settleBoss(boss: BattleUnit, all: readonly BattleUnit[], hooks: BossHooks) {
  const mech = boss.bossMechanic
  if (!mech || !boss.alive) return
  const entry = { round: hooks.round, actorId: boss.id, targetId: boss.id }
  const eased = bossEased(boss, hooks.round)
  if (mech.type === 'regen') {
    const amount = Math.max(1, Math.round(boss.maxHp * mech.ratio * (eased ? BOSS_COUNTER.REGEN_LEFT : 1)))
    const restored = Math.min(boss.maxHp - boss.hp, amount)
    if (restored > 0) {
      boss.hp += restored
      hooks.healById[boss.id] = (hooks.healById[boss.id] ?? 0) + restored
      hooks.push({
        ...entry,
        kind: 'heal',
        amount: restored,
        bossCue: 'regen',
        text: `${boss.name} 再生，恢复 ${Math.round(restored)} 点生命`,
      })
    }
  }
  if (mech.type === 'enrage' && boss.hp <= boss.maxHp * mech.threshold && !rage(boss)) {
    boss.statuses.push({
      kind: 'buff',
      stat: 'atk',
      value: mech.atkBonus,
      turns: BATTLE.MAX_ROUNDS,
      sourceId: boss.id,
    })
    hooks.push({
      ...entry,
      kind: 'buff',
      amount: mech.atkBonus,
      bossCue: 'enrage',
      text: `${boss.name} 进入狂暴状态，攻击提升 ${percent(mech.atkBonus)}`,
    })
  }
  if (boss.easedUntil !== hooks.round) return
  if (mech.type === 'enrage') rage(boss)!.value = mech.atkBonus
  const alone = mech.type === 'summon' && !sheltered(boss, all)
  hooks.push({
    ...entry,
    kind: 'tactic',
    amount: 0,
    bossCue: 'restored',
    text: alone ? `${boss.name}可以再次得到援军庇护` : describe(mech, boss.name).back,
  })
}
