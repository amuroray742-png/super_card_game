/**
 * **七条个人特长**（设计稿 §4）。
 *
 * ⚠ 本文件的核心使命是守住「**每条特长都被战斗代码真正读取**」——
 *   「配置齐全 ≠ 功能可用」（历史教训同铁律 #18 / #22）。
 *   写测试时才发现：拿破仑「整军续接」与诸葛亮「八阵破势」两条特长
 *   **引擎从未读取**，配置挂着却没有行为；本文件把七条逐条钉死。
 *
 * ⚠ 引擎按 `trait.kind` 分派，**禁止硬编码角色 id**（铁律 #3）——
 *   所以这里构造的是「带某个 kind 特长的单位」，不是「项羽」。
 */
import { describe, expect, it } from 'vitest'
import { simulateBattle } from '../../src/core/systems/battle.ts'
import { healThresholdOf, inheritedMarks, isRetained } from '../../src/core/systems/traits.ts'
import { HERO_TRAITS } from '../../src/core/config/traits.ts'
import { BATTLE } from '../../src/core/config/economy.ts'
import { makeBattleUnit } from './helpers.ts'
import type { BattleUnit, SkillDef, TraitDef } from '../../src/core/model/types.ts'

/** 单体普攻。 */
const single: SkillDef = {
  id: 'atk',
  name: '扑击',
  kind: 'normal',
  desc: '',
  ratio: 1,
  target: 'enemy',
  effects: [{ type: 'damage', ratio: 1, target: 'enemy' }],
  cooldown: 0,
  unlockStar: 1,
  unlockLevel: 1,
}

/** 取某条真实配置的特长（测的是**配置 + 引擎**的组合，不是手写的假特长）。 */
function traitOf(id: string): TraitDef {
  const t = HERO_TRAITS[id]
  if (!t) throw new Error(`特长缺失：${id}`)
  return t
}

describe('七条特长都挂上了配置', () => {
  it('配置齐全，且 kind 互不重复', () => {
    expect(Object.keys(HERO_TRAITS).sort()).toEqual(
      ['bisheng', 'hanxin', 'jeannedarc', 'libai', 'napoleon', 'xiangyu', 'zhugeliang'].sort(),
    )
    const kinds = Object.values(HERO_TRAITS).map((t) => t.kind)
    expect(new Set(kinds).size).toBe(kinds.length)
  })

  it('每条特长都有名称、描述与数值参数', () => {
    for (const t of Object.values(HERO_TRAITS)) {
      expect(t.name.length).toBeGreaterThan(0)
      expect(t.desc.length).toBeGreaterThan(0)
      expect(typeof t.params).toBe('object')
    }
  })
})

describe('项羽 · 破阵追亡（shieldBreakFollowup）', () => {
  it('本次直接命中击碎护盾 ⇒ 对同一目标追加一次追击', () => {
    const hero = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '破阵者',
      trait: traitOf('xiangyu'),
      skills: [single],
      stats: { atk: 1000, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const foe = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '带盾的',
      skills: [single],
      stats: { atk: 0, def: 0, hp: 100000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
      shield: 50,
    })
    const result = simulateBattle([hero], [foe], { mode: 'pve', seed: 3 }, 3)

    const followup = result.log.find((e) => e.kind === 'followup' && e.actorId === 'a_hero')
    expect(followup).toBeDefined()
    expect(followup?.targetId).toBe('foe#0')
    // 追击造成了额外伤害
    const hits = result.log.filter((e) => e.kind === 'damage' && e.actorId === 'a_hero')
    expect(hits.length).toBeGreaterThanOrEqual(2)
  })

  it('没有击碎护盾就不追击', () => {
    const hero = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '破阵者',
      trait: traitOf('xiangyu'),
      skills: [single],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const foe = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '无盾的',
      skills: [single],
      stats: { atk: 0, def: 0, hp: 100000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const result = simulateBattle([hero], [foe], { mode: 'pve', seed: 3 }, 3)
    expect(result.log.some((e) => e.kind === 'followup' && e.actorId === 'a_hero')).toBe(false)
  })
})

describe('李白 · 转剑他处（executeRedirect）', () => {
  it('单体攻击完成击败 ⇒ 转击另一名存活敌人', () => {
    const hero = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '转击者',
      trait: traitOf('libai'),
      skills: [single],
      stats: { atk: 1000, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    // 血量最低的那个会被优先打（目标选择按最低血）
    const weak = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '脆皮',
      skills: [single],
      stats: { atk: 0, def: 0, hp: 200, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 200,
      maxHp: 200,
    })
    const tough = makeBattleUnit({
      id: 'foe#1',
      side: 'enemy',
      slot: 1,
      name: '肉盾',
      skills: [single],
      stats: { atk: 0, def: 0, hp: 100000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const result = simulateBattle([hero], [weak, tough], { mode: 'pve', seed: 3 }, 3)

    const followup = result.log.find((e) => e.kind === 'followup' && e.actorId === 'a_hero')
    expect(followup).toBeDefined()
    expect(followup?.targetId).toBe('foe#1')
  })

  it('只有一个目标时没有转击对象', () => {
    const hero = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '转击者',
      trait: traitOf('libai'),
      skills: [single],
      stats: { atk: 1000, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const only = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '孤狼',
      skills: [single],
      stats: { atk: 0, def: 0, hp: 200, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 200,
      maxHp: 200,
    })
    const result = simulateBattle([hero], [only], { mode: 'pve', seed: 3 }, 3)
    expect(result.log.some((e) => e.kind === 'followup' && e.actorId === 'a_hero')).toBe(false)
  })
})

describe('韩信 · 同列相护（columnGuard）', () => {
  it('敌方单体直接攻击指向同列后排队友 ⇒ 改由前排的韩信承受', () => {
    const hanxin = makeBattleUnit({
      id: 'a_guard',
      side: 'ally',
      slot: 0, // 前排
      name: '援护者',
      trait: traitOf('hanxin'),
      skills: [],
      stats: { atk: 0, def: 0, hp: 100000, spd: 150, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const back = makeBattleUnit({
      id: 'a_back',
      side: 'ally',
      slot: 3, // 后排，与 slot 0 同列（slot % 3 === 0）
      name: '后排',
      skills: [],
      stats: { atk: 0, def: 0, hp: 1000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 1000,
      maxHp: 100000,
    })
    const foe = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '射手',
      skills: [{ ...single, target: 'rear', effects: [{ type:'damage',ratio:1,target:'rear' }] }],
      stats: { atk: 100, def: 0, hp: 100000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const result = simulateBattle([hanxin, back], [foe], { mode: 'pve', seed: 3 }, 3)

    const guard = result.log.find((e) => e.kind === 'guard')
    expect(guard).toBeDefined()
    expect(guard?.actorId).toBe('a_guard')
    expect(guard?.targetId).toBe('a_back')
    // 伤害落在韩信身上
    const hit = result.log.find((e) => e.kind === 'damage' && e.actorId === 'foe#0')
    expect(hit?.targetId).toBe('a_guard')
  })

  it('不同列 ⇒ 不改判', () => {
    const hanxin = makeBattleUnit({
      id: 'a_guard',
      side: 'ally',
      slot: 0,
      name: '援护者',
      trait: traitOf('hanxin'),
      skills: [],
      stats: { atk: 0, def: 0, hp: 100000, spd: 150, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const back = makeBattleUnit({
      id: 'a_back',
      side: 'ally',
      slot: 5, // 与 slot 0 不同列
      name: '后排',
      skills: [],
      stats: { atk: 0, def: 0, hp: 1000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 1000,
      maxHp: 100000,
    })
    const foe = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '射手',
      skills: [{ ...single, target: 'rear', effects: [{ type:'damage',ratio:1,target:'rear' }] }],
      stats: { atk: 100, def: 0, hp: 100000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const result = simulateBattle([hanxin, back], [foe], { mode: 'pve', seed: 3 }, 3)
    expect(result.log.some((e) => e.kind === 'guard')).toBe(false)
  })
})

describe('拿破仑 · 整军续接（buffRetain）', () => {
  const buffSkill: SkillDef = {
    ...single,
    id: 'buff_all',
    name: '整军',
    kind: 'battle',
    ratio: 0,
    target: 'allAllies',
    effects: [{ type: 'buff', stat: 'atk', value: 0.15, turns: 2, target: 'allAllies' }],
    cooldown: 0,
  }

  it('同源效果仍在持续 ⇒ 续接（保留效果量 + 刷新时长），而不是叠加', () => {
    const hero = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '统帅',
      trait: traitOf('napoleon'),
      skills: [buffSkill],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const mate = makeBattleUnit({
      id: 'a_mate',
      side: 'ally',
      slot: 3,
      name: '队友',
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
      skills: [],
      stats: { atk: 0, def: 0, hp: 10000000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 10000000,
      maxHp: 10000000,
    })
    const result = simulateBattle([hero, mate], [foe], { mode: 'pve', seed: 3 }, 3)

    // 第二次施法被记为「续接」
    const renew = result.log.find((e) => e.kind === 'buff' && e.text.includes('续接'))
    expect(renew).toBeDefined()
    // 续接后时长 = 配置时长 + keepTurns
    const keep = traitOf('napoleon').params.keepTurns ?? 0
    expect(renew?.text).toContain(`${2 + keep} 回合`)
  })

  it('没有这个特长的英灵不产生「续接」', () => {
    const hero = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '普通统帅',
      skills: [buffSkill],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const mate = makeBattleUnit({
      id: 'a_mate',
      side: 'ally',
      slot: 3,
      name: '队友',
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
      skills: [],
      stats: { atk: 0, def: 0, hp: 10000000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 10000000,
      maxHp: 10000000,
    })
    const result = simulateBattle([hero, mate], [foe], { mode: 'pve', seed: 3 }, 3)
    expect(result.log.some((e) => e.kind === 'buff' && e.text.includes('续接'))).toBe(false)
  })

  it('同源判定口径：同来源 + 同属性 + 同类型', () => {
    const unit = makeBattleUnit({
      id: 'u',
      side: 'ally',
      slot: 0,
      name: 'u',
      statuses: [{ kind: 'buff', stat: 'atk', value: 0.15, turns: 2, sourceId: 'a_hero' }],
    })
    expect(isRetained(unit, 'buff', 'atk', 'a_hero')).toBe(true)
    expect(isRetained(unit, 'buff', 'def', 'a_hero')).toBe(false)
    expect(isRetained(unit, 'buff', 'atk', 'a_other')).toBe(false)
    expect(isRetained(unit, 'debuff', 'atk', 'a_hero')).toBe(false)
  })
})

describe('诸葛亮 · 八阵破势（interrupt）', () => {
  const controlSkill: SkillDef = {
    ...single,
    id: 'control',
    name: '震慑',
    kind: 'battle',
    ratio: 0,
    target: 'enemy',
    effects: [{ type: 'control', kind: 'stun', turns: 1, target: 'enemy' }],
    cooldown: 0,
  }

  /** 蓄力 2 回合的重击。 */
  const windUp: SkillDef = {
    ...single,
    id: 'heavy',
    name: '重击',
    kind: 'battle',
    ratio: 2,
    windUp: 2,
    cooldown: 4,
    effects: [{ type: 'damage', ratio: 2, target: 'enemy' }],
  }

  function scenario(trait: TraitDef | undefined) {
    const zhuge = makeBattleUnit({
      id: 'a_zhuge',
      side: 'ally',
      slot: 3,
      name: '谋士',
      trait,
      skills: [controlSkill],
      // ⚠ **比蓄力怪慢**：谋士先手会在敌人开始蓄力之前就把控制技放掉，
      //   测的就不是「留给蓄力中的敌人」了。
      stats: { atk: 100, def: 0, hp: 100000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const boss = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '蓄力怪',
      skills: [windUp],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    return simulateBattle([zhuge], [boss], { mode: 'pve', seed: 3 }, 3, undefined, 1, {
      a_zhuge: { interrupt: true },
    })
  }

  it('蓄力已满门槛 ⇒ 控制技留给蓄力中的敌人（打断）', () => {
    const result = scenario(traitOf('zhugeliang'))
    expect(result.log.some((e) => e.kind === 'telegraph')).toBe(true)
    expect(result.log.some((e) => e.kind === 'interrupt')).toBe(true)
  })

  it('敌人刚开始蓄力（未达门槛）⇒ 不打断', () => {
    // 门槛 = 1 回合：第 1 回合敌人刚开始蓄力（elapsed = 0）⇒ 不值得打断
    const result = scenario(traitOf('zhugeliang'))
    const telegraph = result.log.find((e) => e.kind === 'telegraph')
    const interrupt = result.log.find((e) => e.kind === 'interrupt')
    // 打断必须发生在**预告之后**（蓄力已进行过至少一轮）
    expect(telegraph).toBeDefined()
    expect(interrupt).toBeDefined()
    expect(interrupt!.round).toBeGreaterThan(telegraph!.round)
  })

  it('没有这个特长的英灵 ⇒ 有蓄力就打断（通用规则）', () => {
    const result = scenario(undefined)
    const telegraph = result.log.find((e) => e.kind === 'telegraph')
    const interrupt = result.log.find((e) => e.kind === 'interrupt')
    expect(telegraph).toBeDefined()
    expect(interrupt).toBeDefined()
    // 通用规则不设门槛 ⇒ 预告当回合就能打断
    expect(interrupt!.round).toBe(telegraph!.round)
  })
})

describe('圣女贞德 · 圣旗护佑（healThreshold）', () => {
  it('没有自定义阈值时用全局治疗线', () => {
    const unit = makeBattleUnit({ id: 'u', side: 'ally', slot: 0, name: 'u' })
    expect(healThresholdOf(unit)).toBe(BATTLE.HEAL_HP_THRESHOLD)
  })

  it('特长可覆盖治疗线', () => {
    const unit = makeBattleUnit({
      id: 'u',
      side: 'ally',
      slot: 0,
      name: 'u',
      trait: { kind: 'healThreshold', name: 'x', desc: '', params: { healThreshold: 0.5 } },
    })
    expect(healThresholdOf(unit)).toBe(0.5)
  })

  it('贞德的配置走全局治疗线（0 = 用全局）', () => {
    const unit = makeBattleUnit({
      id: 'u',
      side: 'ally',
      slot: 0,
      name: 'u',
      trait: traitOf('jeannedarc'),
    })
    expect(healThresholdOf(unit)).toBe(BATTLE.HEAL_HP_THRESHOLD)
  })
})

describe('毕昇 · 活字传墨（markSpread）', () => {
  it('带该特长的持续伤害落为「墨印」，并可随召唤物扩散', () => {
    const bisheng = makeBattleUnit({
      id: 'a_bisheng',
      side: 'ally',
      slot: 3,
      name: '书匠',
      trait: traitOf('bisheng'),
      skills: [],
      stats: { atk: 100, def: 0, hp: 100000, spd: 100, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const boss = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '本体',
      skills: [],
      stats: { atk: 0, def: 0, hp: 100000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
      statuses: [
        { kind: 'mark', value: 10, turns: 3, dotKind: 'poison', sourceId: 'a_bisheng' },
      ],
    })
    const add = makeBattleUnit({
      id: 'foe#1',
      side: 'enemy',
      slot: 1,
      name: '援军',
      skills: [],
      stats: { atk: 0, def: 0, hp: 100000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })

    const marks = inheritedMarks(boss, [bisheng, boss, add])
    expect(marks.length).toBe(1)
    expect(marks[0].kind).toBe('mark')
    expect(marks[0].sourceId).toBe('a_bisheng')
    expect(marks[0].markFrom).toBe(boss.id)
  })

  it('墨印来源没有该特长 ⇒ 不扩散', () => {
    const plain = makeBattleUnit({
      id: 'a_plain',
      side: 'ally',
      slot: 3,
      name: '普通',
      skills: [],
      stats: { atk: 100, def: 0, hp: 100000, spd: 100, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const boss = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '本体',
      skills: [],
      stats: { atk: 0, def: 0, hp: 100000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
      statuses: [
        { kind: 'mark', value: 10, turns: 3, dotKind: 'poison', sourceId: 'a_plain' },
      ],
    })
    expect(inheritedMarks(boss, [plain, boss]).length).toBe(0)
  })
})

describe('特长单位不带配置时行为回落通用规则', () => {
  it('没有 trait 的单位不会被当成有特长', () => {
    const unit: BattleUnit = makeBattleUnit({ id: 'u', side: 'ally', slot: 0, name: 'u' })
    expect(unit.trait).toBeUndefined()
  })
})
