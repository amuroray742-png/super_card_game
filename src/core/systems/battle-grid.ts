import type { BattleUnit, SkillTarget } from '../model/types.ts'

export const FRONT_SLOTS = 3
export const TEAM_SIZE = FRONT_SLOTS * 2
export const COLUMNS = ['左列', '中列', '右列'] as const
export const BOARD_SLOTS = [0, 1, 2, 3, 4, 5] as const
export function enemyPositions(count: number): number[] {
  if (count === 1) return [1]
  if (count === 2) return [0, 2]
  return BOARD_SLOTS.slice(0, count)
}
export function living(unit: BattleUnit) {
  return unit.alive && unit.hp > 0
}
export function lowestHealth(a: BattleUnit, b: BattleUnit) {
  return a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot
}
export function singleOffensive(scope: SkillTarget) {
  return [
    'enemy',
    'rear',
    'weak',
    'shielded',
    'charging',
    'exposed',
    'openLane',
    'flank',
    'attacker',
    'repeatCaster',
    'sniper',
  ].includes(scope)
}
/** 只帮一名队友的目标范围 */
export function singleSupport(scope: SkillTarget) {
  return [
    'ally',
    'endangered',
    'threatened',
    'alternatingColumn',
    'frontUnshielded',
    'lostShield',
    'otherColumn',
    'controlled',
    'poisoned',
  ].includes(scope)
}
export function threatenedUnits(enemy: BattleUnit, all: BattleUnit[]): BattleUnit[] {
  const skill = enemy.skills[enemy.chargingSkillIndex]
  if (!skill) return []
  const foes = all.filter((u) => u.side !== enemy.side && living(u))
  return offensiveTargets(enemy, foes, skill.target, enemy.lockedColumn)
}
function offensiveTargets(unit: BattleUnit, foes: BattleUnit[], scope: SkillTarget, locked?: number) {
  const column = unit.slot % 3
  const ordered = foes
    .slice()
    .sort((a, b) => Math.abs((a.slot % 3) - column) - Math.abs((b.slot % 3) - column) || a.slot - b.slot)
  const first = ordered[0]
  if (!first) return []
  switch (scope) {
    case 'column':
    case 'middleColumn': {
      const col = locked ?? (scope === 'middleColumn' ? 1 : first.slot % 3)
      return ordered.filter((u) => u.slot % 3 === col)
    }
    case 'allEnemies':
      return foes
    case 'weak':
      return [foes.slice().sort(lowestHealth)[0]]
    case 'rear':
      return [ordered.find((u) => u.slot >= 3) ?? first]
    case 'shielded':
      return [
        ordered.find(
          (u) => u.shield > 0 || (u.bossMechanic?.type === 'shieldPhase' && !u.shieldPhaseUsed),
        ) ?? first,
      ]
    case 'sniper':
      return [
        ordered.find((u) => u.skills[u.chargingSkillIndex]?.target === 'rear') ??
          ordered.find((u) => u.slot >= 3) ??
          first,
      ]
    case 'attacker':
      return ordered.filter((u) => u.id === unit.lastAttackerId)
    case 'repeatCaster':
      return [
        ordered.find((u) => (u.windUpCount ?? 0) > 1 && u.chargingSkillIndex >= 0) ??
          ordered.find((u) => u.chargingSkillIndex >= 0) ??
          first,
      ]
    case 'charging':
      return [ordered.find((u) => u.chargingSkillIndex >= 0) ?? first]
    case 'exposed':
      return [
        ordered.find((u) =>
          u.statuses.some((s) => s.kind === 'designate' || (s.kind === 'debuff' && s.stat === 'def')),
        ) ?? first,
      ]
    case 'openLane':
      return [ordered.find((u) => u.slot >= 3 && !foes.some((f) => f.slot === u.slot - 3)) ?? first]
    case 'flank':
      return [ordered.find((u) => u.slot % 3 !== column) ?? first]
    default:
      return [foes.find((u) => u.bossMechanic) ?? first]
  }
}

export function gridTargets(unit: BattleUnit, all: BattleUnit[], scope: SkillTarget): BattleUnit[] {
  const friends = all.filter((u) => u.side === unit.side && living(u)).sort(lowestHealth)
  const foes = all.filter((u) => u.side !== unit.side && living(u))
  const same = friends.filter((u) => u.slot % 3 === unit.slot % 3)
  const lowest = friends.slice(0, 1)
  switch (scope) {
    case 'self':
      return living(unit) ? [unit] : []
    case 'ally':
      return lowest
    case 'allAllies':
      return friends
    case 'allyColumn':
      return same
    case 'alternatingColumn':
      return [same.find((u) => u.slot !== unit.lastShieldSlot) ?? same[0]].filter(Boolean)
    case 'frontUnshielded': {
      const front = friends.filter((u) => u.slot < 3)
      return [front.find((u) => u.shield === 0) ?? front[0] ?? friends[0]].filter(Boolean)
    }
    case 'lostShield':
      return friends
        .slice()
        .sort((a, b) => (b.lostShieldAt ?? -1) - (a.lostShieldAt ?? -1) || lowestHealth(a, b))
        .slice(0, 1)
    case 'sniped': {
      const sniper = foes.find((u) => u.skills[u.chargingSkillIndex]?.target === 'rear')
      return sniper
        ? threatenedUnits(sniper, all).sort(lowestHealth).slice(0, 1)
        : friends.filter((u) => u.slot >= 3).slice(0, 1)
    }
    case 'endangered':
      return same.slice(0, 1)
    case 'otherColumn': {
      const other = friends.find((u) => u.slot % 3 !== unit.slot % 3)
      return other ? [other] : lowest
    }
    case 'rearAllies':
      return friends.filter((u) => u.slot >= 3)
    case 'frontAllies':
      return friends.filter((u) => u.slot < 3)
    case 'woundedColumn':
      return friends.filter((u) => u.slot % 3 === lowest[0]?.slot % 3)
    case 'poisoned':
    case 'controlled': {
      const best = friends.find((unit) =>
        unit.statuses.some((status) =>
          scope === 'controlled' ? status.kind === 'control' : status.dotKind === 'poison',
        ),
      )
      return best ? [best] : lowest
    }
    case 'pressuredColumn':
    case 'threatened': {
      const threatened = foes.flatMap((e) => threatenedUnits(e, all)).sort(lowestHealth)
      const target = threatened[0] ?? lowest[0]
      if (!target) return []
      return scope === 'threatened' ? [target] : friends.filter((u) => u.slot % 3 === target.slot % 3)
    }
    default:
      return offensiveTargets(unit, foes, scope, unit.lockedColumn)
  }
}
