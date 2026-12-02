/**
 * **战术偏好配置**（设计稿 §6）。
 *
 * 玩家在战前决定的「哪一个技能值得保留 / 什么时候放」——
 * 表现层只负责编辑，**判定一律在 core**（铁律 #2 / #4）。
 *
 * ⚠ 缺省口径：`HERO_TACTIC_DEFAULTS` 里没有的英灵 ⇒ 按**定位兜底**
 *   （见 `defaultTacticFor`），再没有 ⇒ 全局默认（群攻就绪即放、不打断）。
 */
import type { HeroDef, Role, TacticPrefs } from '../model/types.ts'

/** 每张卡的默认战术偏好。 */
export const HERO_TACTIC_DEFAULTS: Record<string, TacticPrefs> = {
  // 群攻手默认「就绪即放」；控制型默认保留控制技用于打断。
  zhugeliang: { aoe: 'ready', interrupt: true },
  hanxin: { aoe: 'ready', interrupt: false },
  napoleon: { aoe: 'ready', interrupt: false },
  jeannedarc: { aoe: 'ready', interrupt: false },
  xiangyu: { aoe: 'ready', interrupt: false },
  libai: { aoe: 'ready', interrupt: false },
  bisheng: { aoe: 'ready', interrupt: false },
}

/** 全局兜底偏好。 */
export const DEFAULT_TACTIC_PREFS: TacticPrefs = {
  aoe: 'ready',
  interrupt: false,
}

/** 按定位兜底的偏好。 */
const ROLE_TACTIC_DEFAULTS: Record<Role, TacticPrefs> = {
  猛将: { aoe: 'ready', interrupt: false },
  统帅: { aoe: 'ready', interrupt: false },
  谋士: { aoe: 'ready', interrupt: false },
  医者: { aoe: 'ready', interrupt: false },
  器者: { aoe: 'ready', interrupt: false },
}

/**
 * 取英灵的**默认**偏好（卡牌配置 → 定位兜底 → 全局兜底）。
 *
 * ⚠ 这是「卡牌默认策略」的**唯一出处**：界面显示的默认值、
 *   战斗引擎的兜底、预设的缺省行为都必须调这里。
 */
export function defaultTacticFor(def: Pick<HeroDef, 'id' | 'role'>): TacticPrefs {
  const explicit = HERO_TACTIC_DEFAULTS[def.id]
  if (explicit) return { ...explicit }
  const byRole = ROLE_TACTIC_DEFAULTS[def.role]
  if (byRole) return { ...byRole }
  return { ...DEFAULT_TACTIC_PREFS }
}

/**
 * **合并**玩家偏好与卡牌默认。
 *
 * ⚠ 缺省项按卡牌默认补齐 —— 旧档 / 旧预设没有偏好字段时，
 *   「缺省时按卡牌默认策略开战」（设计稿 §7 兼容验收）。
 */
export function resolveTacticPrefs(
  def: Pick<HeroDef, 'id' | 'role'>,
  prefs?: TacticPrefs,
): TacticPrefs {
  const base = defaultTacticFor(def)
  if (!prefs) return base
  return {
    aoe: prefs.aoe ?? base.aoe,
    interrupt: prefs.interrupt ?? base.interrupt,
  }
}

/** 偏好是否与卡牌默认不同（界面用来标「已自定义」）。 */
export function isCustomTactic(
  def: Pick<HeroDef, 'id' | 'role'>,
  prefs?: TacticPrefs,
): boolean {
  if (!prefs) return false
  const base = defaultTacticFor(def)
  return (prefs.aoe ?? base.aoe) !== base.aoe || (prefs.interrupt ?? base.interrupt) !== base.interrupt
}

/** 界面上的一个偏好开关。 */
export interface TacticOption {
  key: 'aoe' | 'interrupt'
  /** 开关标题 */
  label: string
  /** 该卡是否用得上这个开关（没有群攻就没有「群攻时机」） */
  available: boolean
  /** 开关的取值选项（仅 aoe 有两个取值） */
  choices: { value: string; label: string }[]
}

/**
 * **这张卡用得上哪些偏好开关**。
 *
 * ⚠ 判定依据是**技能配置本身**（有没有群攻 / 有没有控制技），
 *   表现层不自己判断（铁律 #3 / #4）。
 */
export function tacticOptionsFor(
  def: Pick<HeroDef, 'id' | 'role' | 'skills'>,
): TacticOption[] {
  const hasAoe = def.skills.some(isAreaSkill)
  const hasControl = def.skills.some((s) => s.effects.some((e) => e.type === 'control'))
  return [
    {
      key: 'aoe',
      label: '群攻时机',
      available: hasAoe,
      choices: [
        { value: 'ready', label: '就绪即放' },
        { value: 'atLeastTwo', label: '至少两名敌人时放' },
      ],
    },
    {
      key: 'interrupt',
      label: '为打断保留控制技',
      available: hasControl,
      choices: [],
    },
  ]
}

export function isAreaSkill(skill: HeroDef['skills'][number]): boolean {
  return skill.effects.some(e => ['allEnemies','column','middleColumn'].includes(e.target))
}
