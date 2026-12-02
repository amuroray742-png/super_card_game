/**
 * 养成系统（§5.4）回归测试。
 *
 * 重点覆盖三个曾经出错的地方：
 *   1. skillLevelCap 的等级门槛（曾恒等于 20，等于没有门槛）
 *   2. expToNext 的境界间经验缩放（expScale）
 *   3. 境界突破链路（曾只有配置没有实现，英灵实测卡死在 Lv60）
 *
 * ⚠ **实施修正（技能材料阀门）**：技能上限公式已改成**单调**两段式
 *   （旧公式有境界回落 ⇒ Lv61~70 / Lv121~130 / Lv181~190 三段纯冻结），
 *   且淬炼段（Lv21 起）的**成本递增 + 收益递减**。
 */
import { describe, it, expect } from 'vitest'
import {
  expToNext,
  totalExpToReach,
  skillLevelCap,
  skillEffectPct,
  skillUpCost,
  skillMaterialPrice,
  skillMaterialCostBetween,
  starUpCost,
  applyExp,
  applyRealmBreak,
  atRealmGate,
  canBreakRealm,
  createHeroState,
  realmBreakCost,
} from '../../src/core/systems/growth.ts'
import { getRealm } from '../../src/core/systems/stats.ts'
import { LEVEL, REALMS, SKILL, STAR } from '../../src/core/config/economy.ts'

describe('技能等级上限（单调两段式）', () => {
  it('Lv1~43 的上限与旧公式逐位一致（早期手感零变化 · R6）', () => {
    // 旧公式 = min(20, 等级 - 境界起点 + 1 + 10)，凡阶内等价于 min(20, 等级 + 10)
    const oldCap = (level: number) => {
      const realm = getRealm(level)
      return Math.min(SKILL.BASE_MAX_LEVEL, level - realm.minLevel + 1 + 10)
    }
    for (let lv = 1; lv <= 43; lv++) {
      expect(skillLevelCap(lv), `Lv${lv} 的上限应与旧公式一致`).toBe(oldCap(lv))
    }
  })

  it('境界切换**不再**让上限回落（三段冻结期消失）', () => {
    for (const realm of REALMS) {
      const before = skillLevelCap(realm.minLevel - 1)
      const after = skillLevelCap(realm.minLevel)
      expect(after, `${realm.id} 起点不应让上限回落`).toBeGreaterThanOrEqual(before)
    }
  })

  it('境界内推进时上限逐步解锁', () => {
    expect(skillLevelCap(1)).toBe(11)
    expect(skillLevelCap(10)).toBe(SKILL.BASE_MAX_LEVEL)
    expect(skillLevelCap(10)).toBeLessThanOrEqual(SKILL.MAX_LEVEL)
  })

  it('上限全程单调不减（任何等级都回不去）', () => {
    let prev = skillLevelCap(LEVEL.MIN)
    for (let lv = LEVEL.MIN + 1; lv <= LEVEL.MAX; lv++) {
      const cap = skillLevelCap(lv)
      expect(cap, `Lv${lv} 的上限不应低于 Lv${lv - 1}`).toBeGreaterThanOrEqual(prev)
      prev = cap
    }
  })

  it('上限永不超过 MAX_LEVEL，且 Lv1 不能满技能', () => {
    for (let lv = LEVEL.MIN; lv <= LEVEL.MAX; lv++) {
      const cap = skillLevelCap(lv)
      expect(cap).toBeGreaterThan(0)
      expect(cap).toBeLessThanOrEqual(SKILL.MAX_LEVEL)
    }
    expect(skillLevelCap(LEVEL.MIN)).toBeLessThan(SKILL.MAX_LEVEL)
  })

  it('淬炼段从 Lv44 起打开，Lv160 到护栏上限', () => {
    expect(skillLevelCap(43)).toBe(SKILL.BASE_MAX_LEVEL)
    expect(skillLevelCap(SKILL.CAP_OPEN_LEVEL + SKILL.CAP_STEP)).toBe(SKILL.BASE_MAX_LEVEL + 1)
    expect(skillLevelCap(160)).toBe(SKILL.MAX_LEVEL)
  })
})

describe('技能淬炼段（成本递增 + 收益递减）', () => {
  it('标准段单价恒定，淬炼段按 COST_GROWTH 指数递增', () => {
    expect(skillMaterialPrice(SKILL.OVER_SEGMENT_START)).toBe(SKILL.MATERIAL_PER_LEVEL)
    expect(skillMaterialPrice(SKILL.OVER_SEGMENT_START + 1)).toBe(
      Math.round(SKILL.MATERIAL_PER_LEVEL * SKILL.COST_GROWTH),
    )
    for (let lv = SKILL.OVER_SEGMENT_START + 1; lv <= SKILL.MAX_LEVEL; lv++) {
      expect(skillMaterialPrice(lv)).toBeGreaterThan(skillMaterialPrice(lv - 1))
    }
  })

  it('单次升级消耗走 skillUpCost（与单价口径一致）', () => {
    expect(skillUpCost(19, '金')?.material).toBe(SKILL.MATERIAL_PER_LEVEL)
    expect(skillUpCost(20, '金')?.material).toBe(skillMaterialPrice(21))
    expect(skillUpCost(SKILL.MAX_LEVEL, '金')).toBeNull()
  })

  it('区间累计消耗 = 逐级单价之和（不是「级数 × 常数」）', () => {
    let sum = 0
    for (let lv = SKILL.MIN_LEVEL; lv < SKILL.MAX_LEVEL; lv++) sum += skillMaterialPrice(lv + 1)
    expect(skillMaterialCostBetween(SKILL.MIN_LEVEL, SKILL.MAX_LEVEL)).toBe(sum)
    // 淬炼段的单价远高于标准段 ⇒ 用常数算会低估一个数量级
    expect(skillMaterialCostBetween(SKILL.MIN_LEVEL, SKILL.MAX_LEVEL)).toBeGreaterThan(
      (SKILL.MAX_LEVEL - SKILL.MIN_LEVEL) * SKILL.MATERIAL_PER_LEVEL * 5,
    )
  })

  it('收益递减：标准段 +2%/级，淬炼段 +0.5%/级', () => {
    expect(skillEffectPct(SKILL.OVER_SEGMENT_START)).toBeCloseTo(
      (SKILL.OVER_SEGMENT_START - 1) * SKILL.PCT_PER_LEVEL,
      10,
    )
    expect(skillEffectPct(SKILL.OVER_SEGMENT_START + 1) - skillEffectPct(SKILL.OVER_SEGMENT_START)).toBeCloseTo(
      SKILL.PCT_PER_LEVEL_OVER,
      10,
    )
    // 淬炼段的每级收益必须低于标准段
    expect(SKILL.PCT_PER_LEVEL_OVER).toBeLessThan(SKILL.PCT_PER_LEVEL)
  })
})

describe('经验曲线', () => {
  it('同一境界内单调递增', () => {
    for (const realm of REALMS) {
      const start = realm.minLevel
      const end = Math.min(realm.maxLevel, start + 20)
      for (let lv = start; lv < end; lv++) {
        expect(expToNext(lv + 1)).toBeGreaterThan(expToNext(lv))
      }
    }
  })

  it('境界切换后经验需求向上跳升（门槛生效，不存在断崖）', () => {
    for (const realm of REALMS) {
      if (realm.minLevel <= LEVEL.MIN) continue
      const prevLast = expToNext(realm.minLevel - 1)
      const first = expToNext(realm.minLevel)
      // 境界切换必须是**向上**台阶
      expect(first).toBeGreaterThan(prevLast)
      // 且不能出现断崖式下跌（原实现会骤降 77 倍）
      expect(first).toBeGreaterThan(prevLast * 0.5)
    }
  })

  it('累计经验单调递增且为正', () => {
    let prev = 0
    for (const lv of [10, 60, 61, 120, 121, 180, 181, LEVEL.MAX]) {
      const total = totalExpToReach(lv)
      expect(total).toBeGreaterThan(prev)
      prev = total
    }
    expect(totalExpToReach(LEVEL.MIN)).toBe(0)
  })

  it('单人满级经验与关卡经验投放同量级', () => {
    const perHero = totalExpToReach(LEVEL.MAX)
    // 应落在百万量级（不是几千，也不是百亿）
    expect(perHero).toBeGreaterThan(1e6)
    expect(perHero).toBeLessThan(1e9)
  })
})

describe('境界突破（境界门槛）', () => {
  it('门槛停在各境界末级', () => {
    expect(atRealmGate(60)).toBe(true)
    expect(atRealmGate(59)).toBe(false)
    expect(atRealmGate(120)).toBe(true)
    expect(atRealmGate(121)).toBe(false)
    expect(atRealmGate(180)).toBe(true)
    // 最高境界没有下一境界，不存在门槛
    expect(atRealmGate(LEVEL.MAX)).toBe(false)
  })

  it('突破消耗是银两，且逐境界递增', () => {
    const c1 = realmBreakCost(60)!
    const c2 = realmBreakCost(120)!
    const c3 = realmBreakCost(180)!
    // ⚠ 资源/背包版本 v10：英灵印记退役 → 境界突破改扣银两（设计稿 §2）
    expect(c1.silver).toBeGreaterThan(0)
    expect(c2.silver).toBeGreaterThan(c1.silver)
    expect(c3.silver).toBeGreaterThan(c2.silver)
    // 突破后进入新境界的第 1 级
    expect(c1.targetLevel).toBe(61)
    expect(c2.targetLevel).toBe(121)
    expect(c3.targetLevel).toBe(181)
  })

  it('最高境界没有突破消耗；起始境界有消耗但未到门槛不能突破', () => {
    // 最高境界没有下一个境界 → 无突破消耗
    expect(realmBreakCost(LEVEL.MAX)).toBeNull()
    // 起始境界有「进入名阶」的消耗，但等级还没到门槛，不能突破
    expect(realmBreakCost(LEVEL.MIN)).not.toBeNull()
    expect(canBreakRealm(LEVEL.MIN, 9999)).toBe(false)
  })

  it('银两不足时不能突破', () => {
    const cost = realmBreakCost(60)!
    expect(canBreakRealm(60, cost.silver)).toBe(true)
    expect(canBreakRealm(60, cost.silver - 1)).toBe(false)
  })

  it('未到门槛时不能突破', () => {
    expect(canBreakRealm(59, 9999)).toBe(false)
  })

  it('突破后等级跨入新境界，境界乘区随之生效', () => {
    const hero = createHeroState('probe', 0)
    hero.level = 60
    expect(getRealm(hero.level).id).toBe('mortal')
    expect(applyRealmBreak(hero)).toBe(true)
    expect(hero.level).toBe(61)
    expect(getRealm(hero.level).id).toBe('famed')
  })

  it('★ 回归：喂经验 + 突破可以一路到 Lv240', () => {
    // ⚠ 历史 bug：境界突破只有配置没有实现，applyExp 的硬上限把英灵卡死在 Lv60，
    //   实测喂多少经验都不再升级（玩家经验池喂干也白喂）。
    const hero = createHeroState('probe', 0)
    let guard = 0
    while (hero.level < LEVEL.MAX && guard++ < 10_000) {
      applyExp(hero, 1_000_000)
      if (atRealmGate(hero.level)) {
        expect(applyRealmBreak(hero)).toBe(true)
      }
    }
    expect(hero.level).toBe(LEVEL.MAX)
  })

  it('卡在门槛时经验不丢，突破后立即兑现', () => {
    const hero = createHeroState('probe', 0)
    hero.level = 59
    // ⚠ 喂的经验要**远超**跨过 Lv59→Lv60 的消耗，且剩余量仍够再触发一次
    //   「撞门槛」的判定（等级成本随 roadmap P1-2 的 EXP_BASE 重标定而变）。
    const res = applyExp(hero, 100_000)
    // Lv59 → Lv60 后卡住
    expect(hero.level).toBe(60)
    expect(res.blockedByRealm).toBe(true)
    // 没用完的经验存在英灵身上
    const banked = hero.exp
    expect(banked).toBeGreaterThan(0)

    applyRealmBreak(hero)
    expect(hero.level).toBe(61)
    // 突破后立即把存下来的经验兑现成等级
    const after = applyExp(hero, 0)
    expect(after.levelsGained).toBeGreaterThan(0)
    expect(hero.level).toBeGreaterThan(61)
  })
})

describe('星级与技能强度', () => {
  it('升星消耗随星级递增且有上限', () => {
    let prevShards = 0
    for (let s = STAR.MIN; s < STAR.MAX; s++) {
      const cost = starUpCost(s)
      expect(cost).not.toBeNull()
      expect(cost!.shards).toBeGreaterThanOrEqual(prevShards)
      prevShards = cost!.shards
    }
    expect(starUpCost(STAR.MAX)).toBeNull()
  })

  it('技能效果强度在满级封顶', () => {
    expect(skillEffectPct(SKILL.MIN_LEVEL)).toBe(0)
    // ⚠ **实施修正（技能材料阀门）**：满级 = 标准段 + 淬炼段两段累加，
    //   不再是「(MAX-1) × 常数」。
    expect(skillEffectPct(SKILL.MAX_LEVEL)).toBeCloseTo(
      (SKILL.OVER_SEGMENT_START - 1) * SKILL.PCT_PER_LEVEL +
        (SKILL.MAX_LEVEL - SKILL.OVER_SEGMENT_START) * SKILL.PCT_PER_LEVEL_OVER,
      10,
    )
    // 超出上限不再增长
    expect(skillEffectPct(999)).toBeCloseTo(skillEffectPct(SKILL.MAX_LEVEL), 10)
  })

  it('Lv20 的技能效果与改动前一致（主线倍率 ×1.38 · R6）', () => {
    expect(skillEffectPct(20)).toBeCloseTo(19 * 0.02, 10)
    expect(1 + skillEffectPct(20)).toBeCloseTo(1.38, 10)
  })

  it('Lv50 的技能效果 ×1.53（相对 +10.9%）', () => {
    expect(1 + skillEffectPct(50)).toBeCloseTo(1.53, 10)
  })
})
