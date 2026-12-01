/**
 * **关卡机制规则文案**（设计稿 §6「关卡详情」入口）。
 *
 * ⚠ 文案由 **core 独家生成**（铁律 #4 / #27）：关卡页与战报引用同一份口径，
 *   两处各写一套中文 ⇒ 玩家看到的规则会打架。
 *
 * ⚠ 「重击若可打断，应写明预告、作用范围和执行时点」——预告必须写清这三样。
 */
import type { EnemyDef, SkillTarget } from '../model/types.ts'
import { BATTLE } from '../config/economy.ts'

/** 作用范围的中文名。 */
function scopeText(scope: SkillTarget): string {
  switch (scope) {
    case 'enemy':
      return '单体'
    case 'allEnemies':
      return '全体敌人'
    case 'ally':
      return '单个友方'
    case 'allAllies':
      return '全体友方'
    case 'self':
      return '自身'
  }
}

/**
 * **单个敌人的机制规则**（逐条）。
 *
 * @returns 规则文案列表；没有机制时返回空数组。
 */
export function describeEnemyMechanics(enemy: EnemyDef): string[] {
  const lines: string[] = []

  // BOSS 机制
  const mech = enemy.bossMechanic
  if (mech) {
    switch (mech.type) {
      case 'shieldPhase':
        lines.push(`护盾阶段：前 ${Math.round(mech.threshold * 100)}% 血量带护盾，护盾只挂一次，打碎后不再回复。`)
        break
      case 'enrage':
        lines.push(`狂暴：血量降到 ${Math.round(mech.threshold * 100)}% 以下后攻击提升 ${Math.round(mech.atkBonus * 100)}%。`)
        break
      case 'summon':
        lines.push(`召唤：每 ${mech.everyTurns} 回合末召唤 ${mech.count} 个援军，同时存活上限 ${BATTLE.MAX_LIVE_SUMMONS} 个。`)
        break
      case 'elementImmunity':
        lines.push(`属性免疫：免疫${mech.element}系攻击。`)
        break
      case 'thorns':
        lines.push(`反伤：受到伤害时反弹 ${Math.round(mech.ratio * 100)}%。`)
        break
      case 'regen':
        lines.push(`再生：每回合恢复 ${Math.round(mech.ratio * 100)}% 最大生命。`)
        break
    }
  }

  // 蓄力重击（预告）
  for (const skill of enemy.skills) {
    if (!skill.windUp || skill.windUp <= 0) continue
    lines.push(
      `预告重击「${skill.name}」：蓄力 ${skill.windUp} 回合后对${scopeText(skill.target)}发动，` +
        `造成约 ${Math.round(skill.ratio * 100)}% 攻击力的伤害；蓄力期间可被打断。`,
    )
  }

  return lines
}

/**
 * **整个关卡的机制规则**（去重后的汇总）。
 *
 * @param enemies 本关出现的敌人定义
 */
export function describeStageMechanics(enemies: EnemyDef[]): string[] {
  const seen = new Set<string>()
  const lines: string[] = []
  for (const enemy of enemies) {
    for (const line of describeEnemyMechanics(enemy)) {
      if (seen.has(line)) continue
      seen.add(line)
      lines.push(line)
    }
  }
  return lines
}
