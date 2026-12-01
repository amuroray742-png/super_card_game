/**
 * **技能解锁资格**（设计稿 §2 · 2026-12 起改为「无门槛」）。
 *
 * ## 口径变更
 *
 * 战技原为 2★ + Lv10、终极技原为 4★ + Lv30 ⇒ 新号在主线前段只能放普攻，
 * 「配置齐全、功能不可用」。2026-12 起**星级与等级门槛全部取消**：
 * 任何英灵 1★ Lv1 即拥有普攻 / 战技 / 终极技。
 *
 * ⚠ **门槛是配置，不是逻辑**：`skillUnlocked()` 仍按 `unlockStar` / `unlockLevel`
 *   判定（资格位在单位构建期算好，铁律 #73）⇒ 要恢复门槛只改
 *   `core/config/skills.ts` 的两个数字，**不动判定函数**。
 *
 * ## 为什么必须单测（历史教训）
 *
 * 选招函数曾拿**技能自身等级**去比 `unlockLevel: 30`，
 * 而技能等级上限只有 20 ⇒ 终极技是**死代码**，满养成英灵也永远放不出来。
 * 这类缺陷「配置齐全、功能不可用」，静态校验与战力模型都看不出来，
 * 只有把资格判定单独钉死才守得住。
 */
import { describe, expect, it } from 'vitest'
import {
  buildAllyUnits,
  buildEnemyUnits,
  skillUnlocked,
} from '../../src/core/systems/battle.ts'
import { arenaContext } from '../../src/core/systems/arena.ts'
import { HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { getEnemy } from '../../src/core/config/enemies.ts'
import { BATTLE } from '../../src/core/config/economy.ts'
import { makeHero } from './helpers.ts'
import type { SkillDef } from '../../src/core/model/types.ts'

/** 取某英灵的终极技。 */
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

/** 取某英灵的战技。 */
function battleSkillOf(id: string): SkillDef {
  const def = HERO_INDEX.get(id)
  if (!def) throw new Error(`未知英灵：${id}`)
  const sk = def.skills.find((s) => s.kind === 'battle')
  if (!sk) throw new Error(`${id} 没有战技`)
  return sk
}

describe('技能解锁资格 · 无门槛（PvE 与竞技同一口径）', () => {
  it('1★ Lv1 的英灵：三个技能全部解锁', () => {
    const ult = ultimateOf('xiangyu')
    const war = battleSkillOf('xiangyu')
    const normal = normalOf('xiangyu')
    expect(skillUnlocked(normal, 1, 1, 'pve')).toBe(true)
    expect(skillUnlocked(war, 1, 1, 'pve')).toBe(true)
    expect(skillUnlocked(ult, 1, 1, 'pve')).toBe(true)
  })

  it('竞技与 PvE 判定一致（同一份配置，不分模式）', () => {
    const ult = ultimateOf('xiangyu')
    expect(skillUnlocked(ult, 1, 1, 'arena')).toBe(true)
    expect(skillUnlocked(ult, 1, 1, 'pve')).toBe(true)
  })

  it('星级 / 等级再低也不会锁死技能', () => {
    const ult = ultimateOf('xiangyu')
    expect(skillUnlocked(ult, 1, 1, 'pve')).toBe(true)
    expect(skillUnlocked(ult, 1, 1, 'arena')).toBe(true)
  })

  it('技能等级不参与资格判定（只参与强度）', () => {
    // `skillUnlocked` 的入参里根本没有「技能等级」——
    // 技能等级上限 20，永远低于任何解锁等级 ⇒ 用它判定等于永远不解锁。
    const ult = ultimateOf('xiangyu')
    expect(skillUnlocked(ult, 1, 1, 'pve')).toBe(true)
  })

  it('配置表里不再有任何技能的解锁门槛（防手滑加回来）', () => {
    // ⚠ 这一条是本轮改动的**回归闸门**：门槛是配置，不是逻辑。
    //   将来若有人想给某个技能加门槛，必须同时改这条断言（并重跑标定）。
    for (const def of HERO_INDEX.values()) {
      for (const skill of def.skills) {
        expect(
          skill.unlockStar,
          `${def.id} 的「${skill.name}」仍有星级门槛 ${skill.unlockStar}`,
        ).toBe(1)
        expect(
          skill.unlockLevel,
          `${def.id} 的「${skill.name}」仍有等级门槛 ${skill.unlockLevel}`,
        ).toBe(1)
      }
    }
  })

  it('星级被动（2★–6★）的门槛不受影响', () => {
    // ⚠ 取消的是**技能**门槛，不是**被动**门槛——
    //   被动才是养成深度的锚点，被动门槛被误删的话养成线就塌了。
    const def = HERO_INDEX.get('xiangyu')
    if (!def) throw new Error('未知英灵：xiangyu')
    const stars = def.passives.map((p) => p.unlockStar)
    expect(stars).toEqual([2, 3, 4, 5, 6])
  })
})

describe('资格位在单位构建时算好', () => {
  it('解锁位长度与技能数一致', () => {
    const hero = makeHero('xiangyu', { level: 60, star: 3 })
    const units = buildAllyUnits([hero], { mode: 'pve', seed: 1 })
    expect(units[0].unlocked.length).toBe(units[0].skills.length)
  })

  it('Lv1 1★ 的英灵：三个技能全开', () => {
    const hero = makeHero('xiangyu', { level: 1, star: 1 })
    const units = buildAllyUnits([hero], { mode: 'pve', seed: 1 })
    const unit = units[0]
    expect(unit.unlocked.length).toBe(3)
    expect(unit.unlocked.every(Boolean)).toBe(true)
  })

  it('满养成：三个技能全部解锁', () => {
    const hero = makeHero('xiangyu', { level: 240, star: 6 })
    const units = buildAllyUnits([hero], { mode: 'pve', seed: 1 })
    expect(units[0].unlocked.every(Boolean)).toBe(true)
  })

  it('竞技构建：1★ 阵容也能放出终极技', () => {
    // 竞技运行时对象用 `level: 1`（`core/systems/arena.ts`）——
    // 门槛取消后，竞技里的技能可用性与 PvE 完全对齐。
    const hero = makeHero('xiangyu', { level: 1, star: 1 })
    const units = buildAllyUnits([hero], arenaContext(1))
    expect(units[0].unlocked.every(Boolean)).toBe(true)
  })
})

describe('敌人技能等级与「解锁条件」解耦', () => {
  it('敌人技能等级恒为 BATTLE.ENEMY_SKILL_LEVEL', () => {
    // ⚠ 历史上这里取的是 `skill.unlockLevel`（**解锁条件**）——
    //   将来若给敌人配 `unlockLevel: 20` 想表达「更强的敌人」，
    //   会静默给它加 +38% 技能强度。两个语义必须分开。
    const units = buildEnemyUnits([getEnemy('wanderer')], 1, 0)
    expect(units[0].skillLevels).toEqual(
      getEnemy('wanderer').skills.map(() => BATTLE.ENEMY_SKILL_LEVEL),
    )
  })

  it('当前取值必须为 1（与解耦前等价 ⇒ 敌人强度零变化）', () => {
    expect(BATTLE.ENEMY_SKILL_LEVEL).toBe(1)
    for (const id of ['wanderer', 'sand_mirage', 'boss_storm', 'boss_abyss']) {
      const def = getEnemy(id)
      for (const skill of def.skills) {
        expect(skill.unlockLevel, `${id} 的「${skill.name}」解锁等级不是 1`).toBe(1)
      }
    }
  })
})
