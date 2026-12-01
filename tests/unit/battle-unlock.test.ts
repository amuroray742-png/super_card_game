/**
 * **技能解锁资格**（设计稿 §2）。
 *
 * ⚠ 为什么必须单测（历史教训）：
 *   选招函数曾拿**技能自身等级**去比 `unlockLevel: 30`，
 *   而技能等级上限只有 20 ⇒ 终极技是**死代码**，满养成英灵也永远放不出来。
 *   这类缺陷「配置齐全、功能不可用」，静态校验与战力模型都看不出来，
 *   只有把资格判定单独钉死才守得住。
 *
 * 判定口径：
 * - PvE：**星级 + 等级**；
 * - 竞技：**只用星级**（竞技把等级归一化掉了，用等级会让竞技里永远放不出终极技）；
 * - 资格位在**单位构建时**算好（`BattleUnit.unlocked`），战斗循环只读它
 *   ⇒ 战斗内部仍不读 `hero.level`（铁律 #2）。
 */
import { describe, expect, it } from 'vitest'
import { buildAllyUnits, skillUnlocked } from '../../src/core/systems/battle.ts'
import { arenaContext } from '../../src/core/systems/arena.ts'
import { HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { makeHero } from './helpers.ts'
import type { SkillDef } from '../../src/core/model/types.ts'

/** 取某英灵的终极技（配置要求 4★ + Lv30）。 */
function ultimateOf(id: string): SkillDef {
  const def = HERO_INDEX.get(id)
  if (!def) throw new Error(`未知英灵：${id}`)
  const ult = def.skills.find((s) => s.kind === 'ultimate')
  if (!ult) throw new Error(`${id} 没有终极技`)
  return ult
}

/** 取某英灵的普攻。 */
function normalOf(id: string): SkillDef {
  const def = HERO_INDEX.get(id)
  if (!def) throw new Error(`未知英灵：${id}`)
  const normal = def.skills.find((s) => s.kind === 'normal')
  if (!normal) throw new Error(`${id} 没有普攻`)
  return normal
}

describe('技能解锁资格 · PvE（星级 + 等级）', () => {
  it('星级与等级都达标才解锁', () => {
    const ult = ultimateOf('xiangyu')
    expect(skillUnlocked(ult, 4, 30, 'pve')).toBe(true)
  })

  it('等级不够 ⇒ 不解锁（哪怕星级够）', () => {
    const ult = ultimateOf('xiangyu')
    expect(skillUnlocked(ult, 4, 29, 'pve')).toBe(false)
  })

  it('星级不够 ⇒ 不解锁（哪怕等级够）', () => {
    const ult = ultimateOf('xiangyu')
    expect(skillUnlocked(ult, 3, 240, 'pve')).toBe(false)
  })

  it('普攻 1★ Lv1 就绪（新手一进场就能出手）', () => {
    const normal = normalOf('xiangyu')
    expect(skillUnlocked(normal, 1, 1, 'pve')).toBe(true)
  })

  it('技能等级不参与资格判定（只参与强度）', () => {
    // `skillUnlocked` 的入参里根本没有「技能等级」——
    // 技能等级上限 20，永远低于终极技的 30 ⇒ 用它判定等于永远不解锁。
    const ult = ultimateOf('xiangyu')
    expect(skillUnlocked(ult, 4, 30, 'pve')).toBe(true)
    expect(ult.unlockLevel).toBeGreaterThan(20)
  })
})

describe('技能解锁资格 · 竞技（只用星级）', () => {
  it('等级不足也解锁（竞技把等级归一化掉了）', () => {
    const ult = ultimateOf('xiangyu')
    expect(skillUnlocked(ult, 4, 1, 'arena')).toBe(true)
  })

  it('星级不足仍不解锁', () => {
    const ult = ultimateOf('xiangyu')
    expect(skillUnlocked(ult, 3, 240, 'arena')).toBe(false)
  })
})

describe('资格位在单位构建时算好', () => {
  it('解锁位长度与技能数一致', () => {
    const hero = makeHero('xiangyu', { level: 60, star: 3 })
    const units = buildAllyUnits([hero], { mode: 'pve', seed: 1 })
    expect(units[0].unlocked.length).toBe(units[0].skills.length)
  })

  it('Lv1 1★ 的英灵：普攻开、终极技关', () => {
    const hero = makeHero('xiangyu', { level: 1, star: 1 })
    const units = buildAllyUnits([hero], { mode: 'pve', seed: 1 })
    const unit = units[0]
    expect(unit.unlocked[0]).toBe(true)
    expect(unit.unlocked[2]).toBe(false)
  })

  it('满养成：三个技能全部解锁', () => {
    const hero = makeHero('xiangyu', { level: 240, star: 6 })
    const units = buildAllyUnits([hero], { mode: 'pve', seed: 1 })
    expect(units[0].unlocked.every(Boolean)).toBe(true)
  })

  it('竞技构建：等级归一化后终极技仍可用', () => {
    // 竞技运行时对象用 `level: 1`（`core/systems/arena.ts`）——
    // 若竞技也用等级判定，终极技在竞技里永远是死的。
    const hero = makeHero('xiangyu', { level: 1, star: 4 })
    const units = buildAllyUnits([hero], arenaContext(1))
    expect(units[0].unlocked[2]).toBe(true)
  })
})
