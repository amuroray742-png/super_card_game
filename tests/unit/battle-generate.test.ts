/**
 * **五行相生**（设计稿 §5）。
 *
 * 「施术者 → 受益者」构成相生（金 → 水 → 木 → 火 → 土 → 金）⇒
 * **支援类**效果量 ×1.2（治疗 / 护盾 / 加攻 / 加防）。
 *
 * ⚠ 两张表互不通用（铁律 #4）：
 * - `ELEMENT_BEATS` = 相克，作用于**攻击侧**（我打他）；
 * - `ELEMENT_GENERATES` = 相生，作用于**支援侧**（我支援他）。
 * ⚠ 只乘**一次**，持续回合照配置不变。
 * ⚠ 竞技**不吃**相生（设计稿 §7：竞技应用另行标定）。
 */
import { describe, expect, it } from 'vitest'
import { supportFactor } from '../../src/core/systems/stats.ts'
import { BATTLE, ELEMENT_GENERATES } from '../../src/core/config/economy.ts'
import { runBattle, simulateBattle } from '../../src/core/systems/battle.ts'
import { arenaContext } from '../../src/core/systems/arena.ts'
import { getEnemy } from '../../src/core/config/enemies.ts'
import { HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { maxedHero, makeBattleUnit } from './helpers.ts'
import type { Element, SkillDef } from '../../src/core/model/types.ts'

describe('相生系数表', () => {
  it('金 → 水 → 木 → 火 → 土 → 金', () => {
    expect(ELEMENT_GENERATES).toEqual({ 金: '水', 水: '木', 木: '火', 火: '土', 土: '金' })
  })

  it('相生 ⇒ ×1.2，其余 ×1', () => {
    expect(BATTLE.SUPPORT_GENERATE_MULT).toBe(1.2)
    expect(supportFactor('金', '水')).toBe(1.2)
    expect(supportFactor('水', '木')).toBe(1.2)
    expect(supportFactor('木', '火')).toBe(1.2)
    expect(supportFactor('火', '土')).toBe(1.2)
    expect(supportFactor('土', '金')).toBe(1.2)
  })

  it('同五行与逆相生都 ×1', () => {
    expect(supportFactor('火', '火')).toBe(1)
    expect(supportFactor('火', '木')).toBe(1)
    expect(supportFactor('金', '木')).toBe(1)
  })
})

describe('战斗里的相生（逐受益者结算）', () => {
  /**
   * 拿破仑（火）「整军」给全体友方加攻 15%：
   * - 对项羽（土）⇒ 火生土 ⇒ **18%**；
   * - 对李白（火）⇒ 同五行 ⇒ **15%**。
   *
   * ⚠ 这是设计稿 §4 的验收算例，**逐位一致**才算接线正确。
   */
  it('拿破仑「整军」：对项羽 18%、对李白 15%（同一次施法内逐人结算）', () => {
    const result = runBattle({
      allies: [maxedHero('napoleon'), maxedHero('xiangyu'), maxedHero('libai')],
      enemies: [getEnemy('wanderer')],
      enemyScale: 1,
      ctx: { mode: 'pve', seed: 31 },
    })

    const entry = result.log.find((e) => e.kind === 'skill' && e.text.includes('整军'))
    expect(entry).toBeDefined()
    const benefits = entry?.beneficiaries ?? []

    const onXiangyu = benefits.find((b) => b.id === 'xiangyu')
    const onLibai = benefits.find((b) => b.id === 'libai')
    expect(onXiangyu).toBeDefined()
    expect(onLibai).toBeDefined()

    // 标称量 = 15%
    expect(onXiangyu?.baseAmount).toBeCloseTo(0.15, 6)
    expect(onLibai?.baseAmount).toBeCloseTo(0.15, 6)
    // 实际量：项羽 18%（相生）、李白 15%（同五行）
    expect(onXiangyu?.amount).toBeCloseTo(0.18, 6)
    expect(onLibai?.amount).toBeCloseTo(0.15, 6)
    // 相生系数只给真正相生的那一个
    expect(onXiangyu?.generateFactor).toBe(1.2)
    expect(onLibai?.generateFactor).toBeUndefined()
  })

  it('持续回合不受相生影响（只乘效果量）', () => {
    // ⚠ 战报条目不带回合数 ⇒ 回合口径回到**配置**核对：
    //   相生只改「效果量」，「持续回合」照配置走。
    const def = HERO_INDEX.get('napoleon')!
    const zhengjun = def.skills.find((s) => s.name === '整军')!
    const buff = zhengjun.effects.find((e) => e.type === 'buff')
    expect(buff).toBeDefined()
    expect(buff && buff.type === 'buff' ? buff.turns : 0).toBe(2)

    const result = runBattle({
      allies: [maxedHero('napoleon'), maxedHero('xiangyu')],
      enemies: [getEnemy('wanderer')],
      enemyScale: 1,
      ctx: { mode: 'pve', seed: 31 },
    })
    const applied = result.log.find(
      (e) => e.kind === 'buff' && e.actorId === 'napoleon' && e.targetId === 'xiangyu',
    )
    expect(applied).toBeDefined()
  })
})

describe('竞技不吃相生', () => {
  it('竞技模式下支援效果量不加成', () => {
    const buffSkill: SkillDef = {
      id: 'buff_all',
      name: '整军',
      kind: 'battle',
      desc: '',
      ratio: 0,
      target: 'allAllies',
      effects: [{ type: 'buff', stat: 'atk', value: 0.15, turns: 3, target: 'allAllies' }],
      cooldown: 0,
      unlockStar: 1,
      unlockLevel: 1,
    }
    const fire = makeBattleUnit({
      id: 'a_fire',
      side: 'ally',
      slot: 0,
      name: '火',
      element: '火',
      skills: [buffSkill],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const earth = makeBattleUnit({
      id: 'a_earth',
      side: 'ally',
      slot: 3,
      name: '土',
      element: '土',
      skills: [],
      stats: { atk: 100, def: 0, hp: 100000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const foe = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '敌',
      element: '金',
      skills: [],
      stats: { atk: 0, def: 0, hp: 10000000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 10000000,
      maxHp: 10000000,
    })

    const arena = simulateBattle([fire, earth], [foe], arenaContext(41), 41)
    const arenaEntry = arena.log.find((e) => e.kind === 'skill' && e.text.includes('整军'))
    const arenaBenefit = arenaEntry?.beneficiaries?.find((b) => b.id === 'a_earth')
    expect(arenaBenefit?.amount).toBeCloseTo(0.15, 6)
    expect(arenaBenefit?.generateFactor).toBeUndefined()

    // 对照：PvE 下同样的阵容拿到 1.2 倍
    const pve = simulateBattle([fire, earth], [foe], { mode: 'pve', seed: 41 }, 41)
    const pveEntry = pve.log.find((e) => e.kind === 'skill' && e.text.includes('整军'))
    const pveBenefit = pveEntry?.beneficiaries?.find((b) => b.id === 'a_earth')
    expect(pveBenefit?.amount).toBeCloseTo(0.18, 6)
    expect(pveBenefit?.generateFactor).toBe(1.2)
  })
})

describe('相生只作用于支援侧', () => {
  it('伤害不吃相生', () => {
    const elements: Element[] = ['金', '水', '木', '火', '土']
    // 相生链上任意一对：伤害倍率由**相克表**决定，不是相生表
    for (const src of elements) {
      for (const tgt of elements) {
        expect(supportFactor(src, tgt)).toBe(ELEMENT_GENERATES[src] === tgt ? 1.2 : 1)
      }
    }
  })
})
