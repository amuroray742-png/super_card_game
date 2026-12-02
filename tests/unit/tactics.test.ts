/**
 * **战术偏好**（设计稿 §6 / §7）。
 *
 * 玩家在战前决定的「哪一个技能值得保留 / 什么时候放」：
 * - **群攻时机**：就绪即放 / 至少两名敌人时放；
 * - **为打断保留控制技**：把控制技留给仍在蓄力的敌人。
 *
 * ⚠ 缺省口径：旧档 / 旧预设没有偏好字段 ⇒ **按卡牌默认策略开战**
 *   （`core/config/tactics.ts` 的 `HERO_TACTIC_DEFAULTS`）。
 * ⚠ 判定一律在 core（铁律 #2 / #4），表现层只负责编辑。
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TACTIC_PREFS,
  defaultTacticFor,
  isCustomTactic,
  resolveTacticPrefs,
  tacticOptionsFor,
} from '../../src/core/config/tactics.ts'
import { HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { simulateBattle } from '../../src/core/systems/battle.ts'
import { makeBattleUnit } from './helpers.ts'
import type { SkillDef } from '../../src/core/model/types.ts'

describe('默认偏好', () => {
  it('七张原型卡各自声明了默认策略', () => {
    for (const id of ['zhugeliang', 'hanxin', 'napoleon', 'jeannedarc', 'xiangyu', 'libai', 'bisheng']) {
      const def = HERO_INDEX.get(id)!
      const prefs = defaultTacticFor(def)
      expect(prefs.aoe).toBe('ready')
      expect(typeof prefs.interrupt).toBe('boolean')
    }
    // 诸葛亮默认保留控制技用于打断
    expect(defaultTacticFor(HERO_INDEX.get('zhugeliang')!).interrupt).toBe(true)
  })

  it('没有卡牌默认值时按定位兜底', () => {
    const def = HERO_INDEX.get('caiwenji')!
    expect(defaultTacticFor(def)).toEqual({ aoe: 'ready', interrupt: false })
  })

  it('全局兜底存在且合法', () => {
    expect(DEFAULT_TACTIC_PREFS.aoe).toBe('ready')
    expect(DEFAULT_TACTIC_PREFS.interrupt).toBe(false)
  })
})

describe('偏好合并', () => {
  it('没有偏好 ⇒ 用卡牌默认', () => {
    const def = HERO_INDEX.get('zhugeliang')!
    expect(resolveTacticPrefs(def, undefined)).toEqual(defaultTacticFor(def))
  })

  it('部分偏好 ⇒ 缺省项按卡牌默认补齐', () => {
    const def = HERO_INDEX.get('zhugeliang')!
    const merged = resolveTacticPrefs(def, { aoe: 'atLeastTwo' })
    expect(merged.aoe).toBe('atLeastTwo')
    expect(merged.interrupt).toBe(true) // 卡牌默认
  })

  it('「已自定义」判定', () => {
    const def = HERO_INDEX.get('zhugeliang')!
    expect(isCustomTactic(def, undefined)).toBe(false)
    expect(isCustomTactic(def, { aoe: 'ready', interrupt: true })).toBe(false)
    expect(isCustomTactic(def, { aoe: 'atLeastTwo', interrupt: true })).toBe(true)
  })
})

describe('开关可用性（由技能配置决定）', () => {
  it('有贯列攻击 ⇒ 「群攻时机」可用', () => {
    const def = HERO_INDEX.get('zhouyu')!
    const options = tacticOptionsFor(def)
    const aoe = options.find((o) => o.key === 'aoe')!
    expect(aoe.available).toBe(true)
    expect(aoe.choices.map((c) => c.value)).toEqual(['ready', 'atLeastTwo'])
  })

  it('没有群攻 ⇒ 「群攻时机」不可用', () => {
    // 贞德的战技是单体治疗、终极技是全体友方支援 ⇒ 整张卡**没有群攻**
    const def = HERO_INDEX.get('jeannedarc')!
    const options = tacticOptionsFor(def)
    expect(options.find((o) => o.key === 'aoe')!.available).toBe(false)
  })

  it('有控制技 ⇒ 「为打断保留控制技」可用', () => {
    const def = HERO_INDEX.get('zhugeliang')!
    const options = tacticOptionsFor(def)
    expect(options.find((o) => o.key === 'interrupt')!.available).toBe(true)
  })

  it('没有控制技 ⇒ 该开关不可用', () => {
    const def = HERO_INDEX.get('xiangyu')!
    const options = tacticOptionsFor(def)
    expect(options.find((o) => o.key === 'interrupt')!.available).toBe(false)
  })
})

describe('偏好真的影响战斗', () => {
  const aoeSkill: SkillDef = {
    id: 'aoe',
    name: '横扫',
    kind: 'battle',
    desc: '',
    ratio: 1,
    target: 'allEnemies',
    effects: [{ type: 'damage', ratio: 1, target: 'allEnemies' }],
    cooldown: 0,
    unlockStar: 1,
    unlockLevel: 1,
  }

  const normal: SkillDef = {
    id: 'normal',
    name: '普攻',
    kind: 'normal',
    desc: '',
    ratio: 1,
    target: 'enemy',
    effects: [{ type: 'damage', ratio: 1, target: 'enemy' }],
    cooldown: 0,
    unlockStar: 1,
    unlockLevel: 1,
  }

  /** 场上只剩一个敌人时的战斗。 */
  function oneEnemyLeft(aoe: 'ready' | 'atLeastTwo') {
    const hero = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '群攻手',
      skills: [normal, aoeSkill],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const foe = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '独苗',
      skills: [],
      stats: { atk: 0, def: 0, hp: 10000000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 10000000,
      maxHp: 10000000,
    })
    return simulateBattle([hero], [foe], { mode: 'pve', seed: 5 }, 5, undefined, 1, {
      a_hero: { aoe, interrupt: false },
    })
  }

  it('「就绪即放」⇒ 场上有 1 个敌人也放群攻', () => {
    const result = oneEnemyLeft('ready')
    expect(result.log.some((e) => e.kind === 'skill' && e.text.includes('横扫'))).toBe(true)
  })

  it('「至少两名敌人时放」⇒ 场上有 1 个敌人时**保留**群攻', () => {
    const result = oneEnemyLeft('atLeastTwo')
    expect(result.log.some((e) => e.kind === 'skill' && e.text.includes('横扫'))).toBe(false)
    // 改用普攻
    expect(result.log.some((e) => e.kind === 'skill' && e.text.includes('普攻'))).toBe(true)
  })
})
