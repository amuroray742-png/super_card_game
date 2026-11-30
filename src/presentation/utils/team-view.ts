/**
 * 阵位页的**纯函数口径**（表现层工具，无 DOM ⇒ 可单测）。
 *
 * ## 为什么要有它
 *
 * 阵位页要显示的东西**都是战斗 / 编队事实**：槽位归属、羁绊进度、
 * 「离激活还差几人」。这些事实**只能由 core 产出**（铁律 #2 / #4 / #16），
 * 表现层**不自己推导**。
 *
 * ⚠ **单一数据源**：
 * - 槽位号 = `save.team.slots` 的**真实槽位**（0-2 前排 / 3-5 后排）；
 * - 定位 / 五行 / 稀有度 / 立绘 = core 的 `HeroDef`（`HERO_INDEX`）；
 * - 等级 / 星级 = 存档里的 `HeroState`；
 * - 羁绊进度 = core 的 `BondState`（`computeBondState` 的产物）。
 *
 * ⚠ 本文件在 `presentation/` 层，**允许**碰存档结构（铁律 #1 的零 DOM 约束
 *   只管 `src/core/`）；但它**不碰 DOM**。
 */
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import {
  FRONT_SLOTS,
  preferredSlotForRole,
  slotKind,
  TEAM_SIZE,
  type BondState,
} from '../../core/systems/team.ts'
import type { Rarity, SaveData } from '../../core/model/types.ts'

// ─────────────────────────── 羁绊进度 ───────────────────────────

/**
 * 羁绊进度摘要。
 *
 * ⚠ `need` 取 `bond.condition.count`（4 种条件类型都有这个字段）：
 *   role / element / distinctElements / rarity 都是「攒够 N 个就激活」。
 */
export interface BondProgress {
  id: string
  name: string
  /** 条件说明（core 配置表原文，表现层不自己拼） */
  desc: string
  /** 效果说明（core 配置表原文） */
  effects: string[]
  /** 当前计数 */
  count: number
  /** 激活阈值 */
  need: number
  /** 还差几个（0 = 已激活） */
  missing: number
  active: boolean
}

/**
 * 羁绊状态 → 进度摘要（**还差几人**）。
 *
 * ⚠ 铁律 #27：养成规则必须在玩家眼前 —— 只写「2」玩家不知道要几个，
 *   所以这里把 `count / need` 与「还差 N」都算出来。
 */
export function bondProgressList(states: BondState[]): BondProgress[] {
  return states.map((s) => {
    const need = s.bond.condition.count
    return {
      id: s.bond.id,
      name: s.bond.name,
      desc: s.bond.desc,
      effects: s.bond.effects.map((e) => e.desc),
      count: s.count,
      need,
      missing: Math.max(0, need - s.count),
      active: s.active,
    }
  })
}

/**
 * 离激活**最近**的那条羁绊（还差最少）。
 *
 * ⚠ 已激活的不算（玩家要的是「下一步能变强的地方」）。
 * ⚠ 没有待激活的羁绊时返回 `null`（页面据此不渲染提示行）。
 */
export function nearestBond(list: BondProgress[]): BondProgress | null {
  let best: BondProgress | null = null
  for (const b of list) {
    if (b.active || b.missing <= 0) continue
    if (!best || b.missing < best.missing) best = b
  }
  return best
}

/** 羁绊展示排序：已激活排前面，其余按「还差得少的」排前面 */
export function sortBondProgress(list: BondProgress[]): BondProgress[] {
  return list.slice().sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1
    if (a.missing !== b.missing) return a.missing - b.missing
    return a.name.localeCompare(b.name)
  })
}

// ─────────────────────────── 槽位行 ───────────────────────────

/** 一个编队槽位（行） */
export interface FormationSlotRow {
  /** 真实槽位号（0-2 前排 / 3-5 后排） */
  index: number
  kind: 'front' | 'back'
  /** 同排里的第几格（1 起） */
  order: number
  /** 槽位上的英灵（空槽为 null） */
  heroId: string | null
  /** 英灵名（空槽为 ''） */
  name: string
  /** 立绘路径（取 core 的 `HeroDef.portrait`，表现层不自己拼） */
  portrait: string
  /** 稀有度（取 core 的 `HeroDef.rarity`） */
  rarity: Rarity
  level: number
  star: number
  /** 该英灵的推荐阵位（空槽沿用该槽的排） */
  recommended: 'front' | 'back'
}

/** 槽位文案（前排 1 / 后排 2 …） */
export function slotLabel(index: number): string {
  const kind = slotKind(index)
  const order = kind === 'front' ? index + 1 : index - FRONT_SLOTS + 1
  return `${kind === 'front' ? '前排' : '后排'} ${order}`
}

/**
 * 存档 → 6 个槽位行（**按真实槽位序**，前排 3 个在前）。
 *
 * ⚠ 槽位号**不是「队伍里的第几个」**——空槽位要留在原位，
 *   否则前排的人会被当成后排（铁律 #16）。
 */
export function formationSlotRows(save: SaveData): FormationSlotRow[] {
  const out: FormationSlotRow[] = []
  for (let index = 0; index < TEAM_SIZE; index++) {
    const id = save.team.slots[index] ?? null
    const def = id ? HERO_INDEX.get(id) : undefined
    const state = id ? save.heroes[id] : undefined
    const kind = slotKind(index)
    out.push({
      index,
      kind,
      order: kind === 'front' ? index + 1 : index - FRONT_SLOTS + 1,
      heroId: id,
      name: def?.name ?? '',
      portrait: def?.portrait ?? '',
      rarity: def?.rarity ?? 'N',
      level: state?.level ?? 1,
      star: state?.star ?? 1,
      recommended: def ? preferredSlotForRole(def.role) : kind,
    })
  }
  return out
}

/** 已上阵人数 */
export function filledSlotCount(save: SaveData): number {
  return save.team.slots.filter(Boolean).length
}
