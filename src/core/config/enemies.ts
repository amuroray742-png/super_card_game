/**
 * 敌人与 BOSS（§6.4 / §6.5）。
 *
 * 合规红线：敌人**全部为非历史人物**——灵体、妖异、幻想体、器械造物。
 * 命名不得指向任何真实历史人物、族群或军队。BOSS 为原创幻象名。
 */
import type { Element, EnemyDef, Role, SkillDef } from '../model/types.ts'
import { PVE_TACTICS as P } from './economy.ts'
import { TARGET_NAMES } from './pve-skills.ts'
import { getEnemyTrait } from './traits.ts'
import { registerEnemyTemplates } from '../systems/battle.ts'

function attackSkill(name: string, ratio: number, cooldown = 0, unlockLevel = 1): SkillDef {
  return {
    id: `atk_${name}`,
    name,
    kind: cooldown > 0 ? 'battle' : 'normal',
    desc: `造成约 ${Math.round(ratio * 100)}% 攻击力的伤害。`,
    ratio,
    target: 'enemy',
    effects: [{ type: 'damage', ratio, target: 'enemy' }],
    cooldown,
    unlockStar: 1,
    unlockLevel,
  }
}

function aoeSkill(name: string, ratio: number, cooldown = 3): SkillDef {
  return {
    id: `aoe_${name}`,
    name,
    kind: 'battle',
    desc: `横扫全体敌人，造成约 ${Math.round(ratio * 100)}% 攻击力的伤害。`,
    ratio,
    target: 'allEnemies',
    effects: [{ type: 'damage', ratio, target: 'allEnemies' }],
    cooldown,
    unlockStar: 1,
    unlockLevel: 1,
  }
}

/**
 * **持续伤害战技**（敌人侧）。
 *
 * ⚠ 用途：**让敌方也能给我方挂持续伤害**。
 *   「相济：一人支援半血以下队友，搭档清除该队友最早的持续伤害」的
 *   前提是「队友身上有持续伤害」—— 而在此之前，全项目**没有任何玩法**
 *   会给友方挂 DoT（敌人技能只有伤害）⇒ 那条羁绊在真实 PvE 里**永远不触发**
 *   （实测 930 场真实战斗，友方身上的持续伤害条目 = 0）。
 *
 * ⚠ 目标作用域写 `weak`：它是**相对施法者**的敌方里血量最低的那个
 *   （`selectTargets → gridTargets → offensiveTargets`）⇒ 敌人放这个效果，
 *   命中的就是我方；**引擎不需要任何改动**，只加内容即可。
 *
 * ⚠ 为什么是**单体**而不是群体：AOE 覆盖不到「支援半血以下队友」这个前提
 *   （最需要被救的那个人必须带毒），而单体对整体血线的冲击小得多
 *   ⇒ 平衡改动更小。详见 `artifacts/bond-mechanics-fix.md` §1.2。
 *
 * ⚠ 数值全部取 `PVE_TACTICS`（铁律 #5：数值只在 `economy.ts` 一处）。
 */
function dotSkill(name: string, kind: 'poison' | 'burn', cooldown: number): SkillDef {
  return {
    id: `dot_${name}`,
    name,
    kind: 'battle',
    desc: `使${TARGET_NAMES.weak}陷入${kind === 'poison' ? '中毒' : '灼烧'}，每回合损失约 ${Math.round(P.dot * 100)}% 攻击力的生命。`,
    ratio: P.dot,
    target: 'weak',
    effects: [{ type: 'dot', kind, ratio: P.dot, turns: P.turns, target: 'weak' }],
    cooldown,
    unlockStar: 1,
    unlockLevel: 1,
  }
}

/** 预告重击的配置 */
interface WindUpSpec {
  name: string
  ratio: number
  scope: 'enemy' | 'allEnemies' | 'column' | 'middleColumn' | 'rear'
  /** 蓄力回合数 */
  turns: number
  /** 冷却回合数 */
  cooldown: number
}

/**
 * **蓄力重击**（设计稿 §4 诸葛亮 / §6.1「蓄力」）。
 *
 * ⚠ 蓄力期间会发一条 `telegraph` 预告（作用范围 + 执行时点），
 *   预告期间被施加控制效果 ⇒ **取消**这次蓄力。
 *   关卡详情页会按同一份配置显示这条规则（铁律 #27）。
 */
export function windUpSkill(spec: WindUpSpec): SkillDef {
  const scopeText = TARGET_NAMES[spec.scope]
  return {
    id: `windup_${spec.name}`,
    name: spec.name,
    kind: 'battle',
    desc: `蓄力 ${spec.turns} 回合后对${scopeText}发动重击，造成约 ${Math.round(spec.ratio * 100)}% 攻击力的伤害。蓄力期间可被打断。`,
    ratio: spec.ratio,
    target: spec.scope,
    effects: [{ type: 'damage', ratio: spec.ratio, target: spec.scope }],
    cooldown: spec.cooldown,
    unlockStar: 1,
    unlockLevel: 1,
    windUp: spec.turns,
    priority: 1,
  }
}

interface EnemySpec {
  id: string
  name: string
  element: Element
  role: Role
  atk: number
  def: number
  hp: number
  spd: number
  cover?: boolean
  aoe?: boolean
  /** 给敌方挂持续伤害的战技（让**我方**也会带持续伤害 ⇒ 支撑「相济」等羁绊） */
  dot?: { name: string; kind: 'poison' | 'burn' }
  /** 预告重击 */
  windUp?: WindUpSpec
  mechanic?: EnemyDef['bossMechanic']
}

const SPECS: EnemySpec[] = [
  // 第 1 章 荒原之息
  { id: 'wanderer', name: '裂隙游荡者', element: '水', role: '猛将', atk: 30, def: 12, hp: 520, spd: 92 },
  { id: 'dust_shade', name: '黄沙之影', element: '土', role: '谋士', atk: 26, def: 10, hp: 480, spd: 98, windUp: { name: '流沙贯阵', scope: 'middleColumn', turns: P.tutorialWindUp, ratio: P.tutorialStrike, cooldown: P.tutorialCooldown } },
  { id: 'boss_wasteland', name: '荒原巨影', element: '土', role: '统帅', atk: 38, def: 18, hp: 2400, spd: 96, aoe: true, mechanic: { type: 'shieldPhase', threshold: 0.3 } },

  // 第 2 章 沙海回响
  { id: 'sand_mirage', name: '蜃楼幻身', element: '水', role: '谋士', atk: 38, def: 14, hp: 640, spd: 100, aoe: true },
  { id: 'burrower', name: '掘沙兽', element: '土', role: '猛将', atk: 44, def: 18, hp: 720, spd: 88 },
  { id: 'boss_mirage', name: '沙海之蜃', element: '水', role: '谋士', atk: 46, def: 22, hp: 3400, spd: 104, aoe: true, mechanic: { type: 'summon', everyTurns: 3, enemyId: 'sand_mirage', count: 2, guard: 0.42, counter: 'dot' } },

  // 第 3 章 潮汐遗构
  { id: 'tide_construct', name: '潮汐遗构', element: '水', role: '器者', atk: 42, def: 22, hp: 780, spd: 95, windUp: { name: '潮压贯列', scope: 'column', turns: P.tutorialWindUp, ratio: P.tutorialStrike, cooldown: P.tutorialCooldown } },
  { id: 'brine_wisp', name: '盐雾浮体', element: '水', role: '谋士', atk: 40, def: 16, hp: 700, spd: 104, aoe: true },
  { id: 'boss_tide', name: '潮汐主宰', element: '水', role: '统帅', atk: 52, def: 28, hp: 4600, spd: 100, aoe: true, mechanic: { type: 'regen', ratio: 0.018, counter: 'designate' } },

  // 第 4 章 雷壑
  { id: 'spark_wisp', name: '电芒游丝', element: '火', role: '谋士', atk: 52, def: 18, hp: 720, spd: 112, dot: { name: '电弧灼烧', kind: 'burn' } },
  { id: 'storm_golem', name: '雷髓巨像', element: '火', role: '猛将', atk: 60, def: 30, hp: 960, spd: 86 },
  { id: 'boss_storm', name: '雷髓之主', element: '火', role: '猛将', atk: 64, def: 32, hp: 5800, spd: 104, aoe: true, mechanic: { type: 'enrage', threshold: 0.6, atkBonus: 1.9, counter: 'stun' }, windUp: { name: '落雷重击', ratio: 2.2, scope: 'enemy', turns: 2, cooldown: 4 } },

  // 第 5 章 幽林
  { id: 'thorn_beast', name: '荆棘裂兽', element: '木', role: '猛将', atk: 62, def: 34, hp: 1080, spd: 92 },
  { id: 'spore_drake', name: '孢雾翼', element: '木', role: '谋士', atk: 56, def: 24, hp: 940, spd: 106, aoe: true, dot: { name: '孢子毒雾', kind: 'poison' }, windUp: { name: '飞翼点袭', scope: 'rear', turns: P.tutorialWindUp, ratio: P.tutorialStrike, cooldown: P.tutorialCooldown } },
  { id: 'boss_grove', name: '万木之影', element: '木', role: '统帅', atk: 68, def: 38, hp: 7000, spd: 98, aoe: true, mechanic: { type: 'thorns', ratio: 0.84, counter: 'shield' } },

  // 第 6 章 熔火地脉
  { id: 'magma_hound', name: '熔岩猎犬', element: '火', role: '猛将', atk: 76, def: 32, hp: 1180, spd: 106 },
  { id: 'forge_sprite', name: '炉心造物', element: '火', role: '器者', atk: 70, def: 28, hp: 1020, spd: 110, aoe: true },
  { id: 'boss_magma', name: '熔心巨像', element: '火', role: '统帅', atk: 82, def: 44, hp: 8400, spd: 100, aoe: true, mechanic: { type: 'armor', name: '重甲', ratio: 0.34, counter: 'shield' } },

  // 第 7 章 霜寂山原
  { id: 'frost_wraith', name: '霜寂幽影', element: '水', role: '谋士', atk: 78, def: 36, hp: 1220, spd: 116 },
  { id: 'ice_guard', cover: true, name: '冻岩守卫', element: '水', role: '猛将', atk: 84, def: 48, hp: 1440, spd: 88, windUp: { name: '碎岩重击', ratio: 1.8, scope: 'enemy', turns: 2, cooldown: 4 } },
  { id: 'boss_frost', name: '霜寂之主', element: '水', role: '统帅', atk: 92, def: 52, hp: 10200, spd: 104, aoe: true, mechanic: { type: 'armor', name: '冰甲', ratio: 0.3, counter: 'designate' } },

  // 第 8 章 织梦之境
  { id: 'dream_weaver', name: '织梦丝影', element: '木', role: '谋士', atk: 88, def: 38, hp: 1300, spd: 120, aoe: true },
  { id: 'illusion', name: '镜中幻象', element: '金', role: '猛将', atk: 96, def: 42, hp: 1400, spd: 112 },
  { id: 'boss_dream', name: '织梦者', element: '木', role: '谋士', atk: 104, def: 54, hp: 12400, spd: 118, aoe: true, mechanic: { type: 'summon', everyTurns: 4, enemyId: 'dream_weaver', count: 2, guard: 0.43, counter: 'dot' } },

  // 第 9 章 沉渊
  { id: 'abyss_lurker', name: '深渊潜伏者', element: '水', role: '猛将', atk: 110, def: 50, hp: 1560, spd: 104, windUp: { name: '潜影越阵', scope: 'rear', turns: P.tutorialWindUp, ratio: P.tutorialStrike, cooldown: P.tutorialCooldown } },
  { id: 'void_echo', name: '虚空回响', element: '金', role: '谋士', atk: 102, def: 44, hp: 1440, spd: 124, aoe: true, windUp: { name: '虚空震荡', ratio: 1.6, scope: 'allEnemies', turns: 2, cooldown: 4 } },
  { id: 'boss_abyss', name: '沉渊之瞳', element: '水', role: '统帅', atk: 118, def: 62, hp: 14800, spd: 112, aoe: true, mechanic: { type: 'enrage', threshold: 0.5, atkBonus: 1.9, counter: 'stun' }, windUp: { name: '沉渊凝视', ratio: 1.8, scope: 'allEnemies', turns: 2, cooldown: 4 } },

  // 第 10 章 星陨
  { id: 'star_shard', name: '星屑残片', element: '金', role: '器者', atk: 116, def: 54, hp: 1680, spd: 118, windUp: { name: '碎星贯阵', scope: 'column', turns: P.tutorialWindUp, ratio: P.tutorialStrike, cooldown: P.tutorialCooldown } },
  { id: 'void_mirror', name: '虚像之镜', element: '金', role: '谋士', atk: 112, def: 50, hp: 1600, spd: 126, aoe: true },
  { id: 'boss_star', name: '星陨幻象', element: '金', role: '统帅', atk: 132, def: 70, hp: 18000, spd: 120, aoe: true, mechanic: { type: 'shieldPhase', threshold: 0.25 } },
]

function buildEnemy(spec: EnemySpec): EnemyDef {
  const skills: SkillDef[] = [attackSkill('撕咬', 1.0)]
  if (spec.cover) skills.push({ ...attackSkill('冰垒援护',1,P.cooldown), effects: [
    {type:'cover',target:'self'}, {type:'shield',ratio:P.shield,target:'self'}, {type:'damage',ratio:1,target:'enemy'},
  ], perEffectRatio:true })
  if (spec.aoe) skills.push(aoeSkill('横扫', 1.35, 3))
  if (spec.windUp) skills.push(windUpSkill(spec.windUp))
  // ⚠ **放在最后**：战技的选取规则是「第一个可用的战技」，
  //   排前面会把群攻 / 蓄力重击顶掉（那两条各自扛着关卡机制，机制空转＝隐形 bug）。
  if (spec.dot) skills.push(dotSkill(spec.dot.name, spec.dot.kind, P.cooldown))
  return {
    id: spec.id,
    name: spec.name,
    element: spec.element,
    role: spec.role,
    baseStats: { atk: spec.atk, def: spec.def, hp: spec.hp, spd: spec.spd, crit: 0.05, cdmg: 0.5 },
    skills,
    // ⚠ 敌方特长走**同一张表**（`config/traits.ts` 的 `ENEMY_TRAITS`），
    //   不在敌人配置里另写一份（铁律 #3 / #4）。
    trait: getEnemyTrait(spec.id),
    bossMechanic: spec.mechanic,
  }
}

export const ENEMIES: readonly EnemyDef[] = SPECS.map(buildEnemy)

export const ENEMY_INDEX = new Map(ENEMIES.map((e) => [e.id, e]))

// 加载即注册，供召唤机制查找模板
registerEnemyTemplates(ENEMIES)

export function getEnemy(id: string): EnemyDef {
  const enemy = ENEMY_INDEX.get(id)
  if (!enemy) throw new Error(`未知敌人：${id}`)
  return enemy
}
