/**
 * **关卡机制规则文案**（设计稿 §6「关卡详情」入口）。
 *
 * ⚠ 文案由 **core 独家生成**（铁律 #4 / #27）：关卡页与战报引用同一份口径，
 *   两处各写一套中文 ⇒ 玩家看到的规则会打架。
 *
 * ⚠ 「重击若可打断，应写明预告、作用范围和执行时点」——预告必须写清这三样。
 */
import type { EnemyDef, SkillTarget } from '../model/types.ts'
import { ARCHETYPES, type ArchetypeDef } from '../config/archetypes.ts'
import { BATTLE, BOSS_COUNTER } from '../config/economy.ts'
import { TARGET_NAMES } from '../config/pve-skills.ts'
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
    const percent = (n: number) => `${+(n * 100).toFixed(1)}%`
    const counter = (effect: string) =>
      mech.counter ? `${ARCHETYPES[mech.counter].name}流引爆后，${BOSS_COUNTER.ROUNDS} 回合内${effect}。` : ''
    switch (mech.type) {
      case 'shieldPhase':
        lines.push(`护盾阶段：前 ${Math.round(mech.threshold * 100)}% 血量带护盾，护盾只挂一次，打碎后不再回复。`)
        break
      case 'enrage':
        lines.push(`狂暴：血量降到 ${percent(mech.threshold)} 以下后攻击提升 ${percent(mech.atkBonus)}。` +
          counter(`加攻减少 ${percent(1 - BOSS_COUNTER.ENRAGE_LEFT)}`))
        break
      case 'summon':
        lines.push(`召唤：每 ${mech.everyTurns} 回合末召唤 ${mech.count} 个援军，同时存活上限 ${BATTLE.MAX_LIVE_SUMMONS} 个。援军在场时，首领受到的伤害降低 ${percent(mech.guard)}。` +
          counter('首领不再减伤'))
        break
      case 'armor':
        lines.push(`${mech.name}：受到的伤害降低 ${percent(mech.ratio)}。` + counter(`${mech.name}失效`))
        break
      case 'thorns':
        lines.push(`反伤：受到伤害时反弹 ${percent(mech.ratio)}，护盾可以先挡。` + counter('不再反伤'))
        break
      case 'regen':
        lines.push(`再生：每回合恢复 ${percent(mech.ratio)} 最大生命。` + counter(`回血减少 ${percent(1 - BOSS_COUNTER.REGEN_LEFT)}`))
        break
    }
  }

  // 蓄力重击（预告）
  for (const skill of enemy.skills) {
    if (!skill.windUp || skill.windUp <= 0) continue
    lines.push(
      (skill.target === 'middleColumn' ? `${enemy.name}开场蓄力时，第 ${1 + skill.windUp} 回合贯穿中列两格。分列可少受一次命中。` :
        skill.target === 'rear' ? '越阵优先点名后排单体，同列援护可拦截。' : '') +
      `预告重击「${skill.name}」：蓄力 ${skill.windUp} 回合后对${TARGET_NAMES[skill.target]}发动，` +
        `造成约 ${Math.round(skill.ratio * 100)}% 攻击力的伤害；蓄力期间可被打断。`,
    )
  }

  return lines
}

/** 克制本关首领的流派 */
export function stageCounter(enemies: readonly EnemyDef[]): ArchetypeDef | undefined {
  const id = enemies.find((e) => e.bossMechanic?.counter)?.bossMechanic?.counter
  return id && ARCHETYPES[id]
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
