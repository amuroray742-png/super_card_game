import type { BattleUnit, HeroRuntime, HeroState, SaveData } from '../../src/core/model/types.ts'
import { HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { TUTORIAL_MODULES } from '../../src/core/config/tutorial.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { generateRelic, makeRelicUid } from '../../src/core/systems/relic.ts'
import { BATTLE } from '../../src/core/config/economy.ts'
import { Rng } from '../../src/core/rng.ts'
import '../../src/core/config/relics.ts'

/**
 * **把全部模块教学标记为「已完成」**（玩法单测的前置存档口径）。
 *
 * ⚠ **为什么需要它**：P2 起，教学未完成时**相关玩法动作会被 core 真的拒收**
 *   （`isActionRestricted`，铁律 #11：只有服务端能拦）。
 *   而触发谓词是**存档状态**谓词（「有遗物」「有队员」「主线有可结算次数」……），
 *   玩法单测造的前置存档几乎总会**恰好触发**某条教学
 *   ⇒ 不标掉教学，用例会挂在「动作被教学挡住」上，而不是挂在它真正要测的东西上。
 *
 * ⚠ **只给玩法用例用**：教学本身的用例不要调它（那会绕过被测逻辑）。
 * ⚠ 这里改的是**内存里的存档对象**，不经过导入路径
 *   （`save.import` 会按导入后的现状**重新推导**教学状态，不接受客户端上传的进度）。
 */
export function markTutorialDone(save: SaveData): void {
  const state = save.tutorial ?? (save.tutorial = { openingStep: 4, modules: {} })
  state.openingStep = 4
  for (const def of TUTORIAL_MODULES) {
    state.modules[def.id] = { started: true, done: true }
  }
}

/**
 * 测试用的遗物 uid 自增器。
 *
 * 遗物 uid 现在必须由**存档内**计数器派生（`nextRelicUid(save)`），
 * 入存档的路径一律走那里；测试与模拟场景不入存档，用本计数器保证唯一。
 */
let testRelicSeq = 0

/** 构造一件测试用遗物（uid 唯一） */
export function makeTestRelic(
  defId: string,
  rng: Rng,
  level = 1,
): ReturnType<typeof generateRelic> {
  testRelicSeq += 1
  return generateRelic(defId, rng, level, makeRelicUid(testRelicSeq))
}

/** 重置测试遗物 uid 计数器（各测试文件互不干扰） */
export function resetTestRelicSeq(): void {
  testRelicSeq = 0
}

/** 构造一个用于测试的英灵运行时对象 */
export function makeHero(
  id: string,
  overrides: Partial<HeroState> = {},
  slot = 0,
): HeroRuntime {
  const def = HERO_INDEX.get(id)
  if (!def) throw new Error(`未知英灵：${id}`)
  const base = createHeroState(id, 0)
  const state: HeroState = { ...base, ...overrides }
  if (overrides.skillLevels) state.skillLevels = [...overrides.skillLevels]
  return { def, state, relics: [], slot }
}

/**
 * 构造一支队伍。
 *
 * slot 按顺序分配（0-2 前排 / 3-5 后排），
 * 便于测试「同血时前排先挨打」这类与站位相关的规则。
 */
export function makeTeam(
  ids: string[],
  overrides: Partial<HeroState> = {},
): HeroRuntime[] {
  return ids.map((id, i) => makeHero(id, overrides, i))
}

/** 满养成英灵（240 级 / 6★ / 满技能 / 6 件满强化遗物） */
export function maxedHero(id: string): HeroRuntime {
  const hero = makeHero(id, {
    level: 240,
    star: 6,
    skillLevels: [20, 20, 20],
    coreAwakened: true,
  })
  const rng = new Rng(0x5ac0 + id.length)
  hero.relics = [
    makeTestRelic('set_zhanshen_1', rng, 60),
    makeTestRelic('set_zhanshen_2', rng, 60),
    makeTestRelic('set_zhanshen_3', rng, 60),
    makeTestRelic('set_zhanshen_4', rng, 60),
    makeTestRelic('set_zhanshen_5', rng, 60),
    makeTestRelic('set_zhanshen_1', rng, 60),
  ]
  return hero
}

/** 裸装英灵（1 级 / 1★） */
export function nakedHero(id: string): HeroRuntime {
  return makeHero(id, { level: 1, star: 1, skillLevels: [1, 1, 1] })
}

/**
 * 构造一个测试用战斗单位。
 *
 * ⚠ 战斗单位现在带**技能解锁位 / 蓄力状态 / 蓄力中技能**等字段
 *   （设计稿 §2 / §6.4）。测试里手写这些字段容易漏 ⇒ 统一走这个工厂，
 *   默认值与 `battle.ts` 的装配一致。
 */
export function makeBattleUnit(partial: Partial<BattleUnit> & { id: string }): BattleUnit {
  const skills = partial.skills ?? []
  const base: BattleUnit = {
    id: partial.id,
    side: 'ally',
    slot: 0,
    name: partial.id,
    element: '金',
    role: '猛将',
    stats: {
      atk: 100, def: 0, hp: 1000, spd: 100, crit: 0, cdmg: 0,
      dodge: 0, hit: 1, res: 0,
    },
    skills,
    skillLevels: skills.map(() => 1),
    alive: true,
    hp: 1000,
    maxHp: 1000,
    shield: 0,
    statuses: [],
    cooldowns: skills.map(() => 0),
    unlocked: skills.map(() => true),
    charge: 0,
    chargeMax: BATTLE.ULTIMATE_CHARGE_MAX,
    chargingSkillIndex: -1,
    chargeTurns: 0,
  }
  return { ...base, ...partial }
}
