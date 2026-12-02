/**
 * **编队页要显示的战斗事实**（设计稿 §6「编队与预设」入口）。
 *
 * ⚠ 表现层**只渲染**这里产出的事实，**不得自行推导**
 *   （铁律 #2 / #4 / #16）——预览与实战必须是同一套口径。
 *
 * ## 三件事
 *
 * 1. **预计首回合顺序**：与 `runBattle` 共用 `computeTurnOrder`（同一份排序规则）；
 * 2. **换装影响**：换一件速度遗物后，谁的先后顺序变了；
 * 3. **相生支援链**：谁支援谁、相生把效果量从多少抬到多少。
 */
import type {
  BattleContext,
  BattleUnit,
  EnemyDef,
  Element,
  RelicInstance,
  SaveData,
} from '../model/types.ts'
import { buildAllyUnits, buildEnemyUnits, computeTurnOrder, effectiveRatio, previewOpeningAction } from './battle.ts'
import { buildHeroRuntime, buildPveContext, buildTeam } from './derive.ts'
import { getEquippedRelics } from './loadout.ts'
import { getHeroPassiveMods } from './growth.ts'
import { getHeroSetMods } from './relic.ts'
import { resolveStats, supportFactor } from './stats.ts'
import { BOARD_SLOTS, COLUMNS, gridTargets } from './battle-grid.ts'
import { TARGET_NAMES } from '../config/pve-skills.ts'
import { BATTLE } from '../config/economy.ts'

/** 顺序预览里的一项。 */
export interface TurnOrderEntry {
  id: string
  name: string
  /** 有效速度（与实战同一口径：含 buff / debuff） */
  spd: number
  /** 真实编队槽位（0-2 前排 / 3-5 后排） */
  slot: number
  /** 前排 / 后排 */
  row: 'front' | 'back'
}

/**
 * **预计首回合顺序**。
 *
 * ⚠ 与 `runBattle` 的首回合顺序**必须一致**——同一个 `computeTurnOrder`。
 *
 * @param relicOverrides 假设换装后的遗物槽（英灵 id → 6 槽），用于「换装前 / 后」对比。
 */
export function previewTeamOrder(
  save: SaveData,
  relicOverrides?: Record<string, (RelicInstance | null)[]>,
): TurnOrderEntry[] {
  const ctx: BattleContext = buildPveContext(save)
  const heroes = buildTeam(save)
  const adjusted = heroes.map((hero) => {
    const override = relicOverrides?.[hero.def.id]
    if (!override) return hero
    return { ...hero, relics: override }
  })
  const units = buildAllyUnits(adjusted, ctx)
  const order = computeTurnOrder(units, true)
  return order.map((u) => ({
    id: u.id,
    name: u.name,
    spd: Math.round(u.stats.spd * 10) / 10,
    slot: u.slot,
    row: u.slot < 3 ? 'front' : 'back',
  }))
}

/**
 * **换装影响**：谁与谁的相对顺序变了。
 *
 * ⚠ 只在**两个人互换**时报告（真实情况就是换一件速度遗物），
 *   顺序整体平移不算「受影响的人」。
 */
export function orderImpact(
  before: TurnOrderEntry[],
  after: TurnOrderEntry[],
): { changed: boolean; swapped: [string, string] | null } {
  if (before.length !== after.length) return { changed: false, swapped: null }
  const beforeIndex = new Map(before.map((e, i) => [e.id, i]))
  for (let i = 0; i < after.length; i++) {
    const prev = beforeIndex.get(after[i].id)
    if (prev === undefined || prev === i) continue
    const other = before[prev]
    if (!other) continue
    return { changed: true, swapped: [after[i].id, other.id] }
  }
  return { changed: false, swapped: null }
}

/**
 * **相生支援链**：谁支援谁、相生把效果量抬到多少。
 *
 * ⚠ 口径与战斗里**完全一致**（`supportFactor` + 逐受益者判断），
 *   竞技不吃相生 ⇒ 这里只对 PvE 产出（设计稿 §7）。
 */
export interface SupportLink {
  sourceId: string
  sourceName: string
  sourceElement: Element
  targetId: string
  targetName: string
  targetElement: Element
  /** 相生系数（1.2） */
  factor: number
  /** 技能名 */
  skillName: string
  /** 标称效果量 */
  baseAmount: number
  /** 实际效果量 */
  amount: number
  /** 口径：点数或百分比 */
  unit: 'point' | 'percent'
}

/**
 * 列出编队里的**相生支援链**（只列真正相生的，省得界面全是无效信息）。
 */
export function previewSupportLinks(save: SaveData): SupportLink[] {
  const links: SupportLink[] = []
  const heroes = buildTeam(save)
  if (heroes.length < 2) return links
  const ctx = buildPveContext(save)

  const units = buildAllyUnits(heroes,ctx)
  for (const source of heroes) {
    // ⚠ 最大生命一律经 `resolveStats` 取（属性解析单一入口，铁律 #2）
    const srcStats = resolveStats(source, ctx, {
      passives: getHeroPassiveMods(source),
      setMods: getHeroSetMods(source),
    })
    for (const skill of source.def.skills) {
      for (const effect of skill.effects) {
        if (effect.type !== 'heal' && effect.type !== 'shield' && effect.type !== 'buff') continue
        const caster = units.find(u => u.id === source.def.id)!
        const recipients = gridTargets(caster,units,effect.target)
        for (const target of heroes) {
          if (target.def.id === source.def.id || !recipients.some(u => u.id === target.def.id)) continue
          const factor = supportFactor(source.def.element, target.def.element)
          if (factor <= 1) continue
          let baseAmount = 0
          let unit: 'point' | 'percent' = 'point'
          if (effect.type === 'buff') {
            baseAmount = effect.value
            unit = 'percent'
          } else {
            const level = source.state.skillLevels[source.def.skills.indexOf(skill)] ?? 1
            const ratio = effectiveRatio(skill,level,ctx) * (skill.perEffectRatio ? effect.ratio : 1)
            baseAmount = Math.round(srcStats.hp * ratio)
            unit = 'point'
          }
          links.push({
            sourceId: source.def.id,
            sourceName: source.def.name,
            sourceElement: source.def.element,
            targetId: target.def.id,
            targetName: target.def.name,
            targetElement: target.def.element,
            factor,
            skillName: skill.name,
            baseAmount,
            amount: unit === 'percent' ? baseAmount * factor : Math.round(baseAmount * factor),
            unit,
          })
        }
      }
    }
  }
  return links
}

/**
 * **「换装后」的假设遗物槽**（遗物抽屉里预览用）。
 *
 * ⚠ 只改一件，其余照旧 ⇒ 界面要能说清「只动了这一件」。
 */
export function hypotheticalRelics(
  save: SaveData,
  heroId: string,
  slot: number,
  relic: RelicInstance | null,
): (RelicInstance | null)[] {
  const current = getEquippedRelics(save, heroId)
  const next = [...current]
  next[slot] = relic
  return next
}

/** 取某英灵的运行时（界面用）。 */
export function heroRuntimeOf(save: SaveData, heroId: string) {
  return buildHeroRuntime(save, heroId)
}

/**
 * 蓄力上限（**core 口径的转发**）。
 *
 * ⚠ **2026-12 更正**：原注释写「界面显示『蓄力 2/3』用」，但阵位页**从来没接**它——
 *   阵位页是**开战前**的页面，而蓄力是**每场战斗内**的状态（每场从 0 开始），
 *   那里**没有真实进度可显示**。阵位页现在显示的是**规则摘要**
 *   （`core/utils/charge.ts` 的 `chargeRuleText`）。
 *
 *   本导出保留给将来的「战斗预览」用；⚠ 引用它的地方必须真的接上，
 *   别再留「注释说接线了、实际没接」的坑。
 */
export const ULTIMATE_CHARGE_MAX = BATTLE.ULTIMATE_CHARGE_MAX

export function previewGuardLinks(save: SaveData) {
  const team = buildTeam(save)
  return team.filter(hero => hero.slot < 3 && (hero.def.trait?.kind === 'columnGuard' ||
    hero.def.skills.some(skill => skill.effects.some(e => e.type === 'cover' || e.type === 'coverWounded')))).map(hero => {
    const rearSlot = hero.slot + 3
    const rear = team.find(candidate => candidate.slot === rearSlot)
    const timing = hero.def.trait?.kind === 'columnGuard' ? '' : '施放援护后'
    const threshold = hero.def.skills.some(skill => skill.effects.some(e => e.type === 'coverWounded')) ? '（半血以下）' : ''
    return {front:hero.slot, rear:rearSlot, text: hero.def.name + timing + '可替' +
      (rear?.def.name ?? '同列后排') + threshold + '挡一次单体攻击'}
  })
}

export function previewDanger(save: SaveData, enemies: EnemyDef[], slots: number[]) {
  const ctx = buildPveContext(save)
  const allies = buildAllyUnits(buildTeam(save),ctx)
  const threats = buildEnemyUnits(enemies,1,0,{slots})
  const all = [...allies,...threats]
  return threats.flatMap(enemy => {
    const skill = previewOpeningAction(enemy,all,ctx)
    if (!skill) return []
    const scope = skill.effects.find(effect => effect.type === 'damage')?.target ?? skill.target
    const targets = gridTargets(enemy,all,scope)
    const column = scope === 'middleColumn' ? 1 : scope === 'column' && targets.length ? targets[0].slot % 3 : undefined
    const marked = column === undefined ? targets.map(u => u.slot) : BOARD_SLOTS.filter(slot => slot % 3 === column)
    return {
      id:enemy.id, name:enemy.name, scope:TARGET_NAMES[scope], round:1+(skill.windUp ?? 0),
      cells:BOARD_SLOTS.map(slot => ({slot, label:(slot < 3 ? '前' : '后') + COLUMNS[slot % 3], danger:marked.includes(slot)})),
    }
  })
}
