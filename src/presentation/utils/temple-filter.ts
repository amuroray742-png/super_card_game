/**
 * 圣殿页的**筛选 / 排序**纯函数（无 DOM、无 store 依赖 ⇒ 可单测）。
 *
 * ## 为什么是纯函数
 *
 * 旧版圣殿页把筛选逻辑写在组件的 `computed` 里，既没法单测，
 * 也容易出现「界面显示的结果」与「实际过滤出来的结果」两套口径。
 * 现在过滤 + 排序全部落在这里，组件只负责**取行**与**渲染**。
 *
 * ## 单一数据源
 *
 * - 定位 / 五行 / 稀有度 / 名字 / id → core 的 `HeroDef`；
 * - 等级 / 星级 → 存档里的 `HeroState`；
 * - 上阵状态 → 存档里的 `save.team.slots`（真实槽位）。
 * 表现层**不自己推导**这些字段。
 *
 * ⚠ **默认排序必须与旧版逐位一致**（稀有度 ↓ → 等级 ↓）：
 *   既有 E2E 依赖「圣殿第一个英灵 = 稀有度最高的那个」
 *   （`tests/e2e/growth.spec.ts` 的「主角是唯一 SSR」假设）。
 */
import type { Element, HeroDef, HeroState, Rarity, Role } from '../../core/model/types.ts'

/** 排序方式 */
export type TempleSort = 'rarity' | 'level' | 'star' | 'team' | 'power'

/** 上阵状态筛选 */
export type TempleStatus = 'all' | 'onTeam' | 'offTeam'

/** 筛选条件（全部维度都是「单选」） */
export interface TempleFilters {
  /** 定位 */
  role: Role | '全部'
  /** 五行 */
  element: Element | '全部'
  /** 稀有度 */
  rarity: Rarity | '全部'
  /** 上阵状态 */
  status: TempleStatus
  /** 排序 */
  sort: TempleSort
  /** 搜索词（中文名或无调拼音 id） */
  keyword: string
}

/** 列表行（把英灵定义 + 存档状态摊平成一行，过滤只看这一份） */
export interface TempleRow {
  power?: number
  id: string
  name: string
  /** 立绘路径（取 core 的 `HeroDef.portrait`，表现层不自己拼） */
  portrait: string
  role: Role
  element: Element
  rarity: Rarity
  level: number
  star: number
  /** 是否在当前编队里 */
  onTeam: boolean
}

/** 可选定位（展示顺序） */
export const TEMPLE_ROLES: Role[] = ['猛将', '统帅', '谋士', '医者', '器者']
/** 可选五行（展示顺序，与背包页一致） */
export const TEMPLE_ELEMENTS: Element[] = ['金', '木', '水', '火', '土']
/** 可选稀有度（展示顺序，由高到低） */
export const TEMPLE_RARITIES: Rarity[] = ['SSR', 'SR', 'R', 'N']

/** 默认条件（= 无筛选 + 按稀有度排） */
export const DEFAULT_TEMPLE_FILTERS: TempleFilters = {
  role: '全部',
  element: '全部',
  rarity: '全部',
  status: 'all',
  sort: 'rarity',
  keyword: '',
}

const RARITY_RANK: Record<Rarity, number> = { SSR: 3, SR: 2, R: 1, N: 0 }

/**
 * 存档 → 列表行。
 *
 * @param heroes  已拥有的英灵定义（顺序即默认排序的输入顺序）
 * @param states  存档里的英灵状态（等级 / 星级）
 * @param slots   当前编队槽位（真实槽位号 0-5）
 */
export function templeRows(
  heroes: HeroDef[],
  states: Record<string, HeroState | undefined>,
  slots: (string | null)[],
): TempleRow[] {
  const onTeam = new Set<string>()
  for (const id of slots) {
    if (id) onTeam.add(id)
  }
  return heroes.map((h) => {
    const state = states[h.id]
    return {
      id: h.id,
      name: h.name,
      portrait: h.portrait,
      role: h.role,
      element: h.element,
      rarity: h.rarity,
      level: state?.level ?? 1,
      star: state?.star ?? 1,
      onTeam: onTeam.has(h.id),
    }
  })
}

/**
 * 过滤 + 排序。
 *
 * - 条件之间是**交集**（定位 + 五行 + 稀有度 + 上阵状态）；
 * - 搜索命中**中文名**或**英灵 id**（72 个 id 全是无调拼音，如 `xiangyu`）；
 * - 排序用**稳定排序**（同键保持输入顺序）⇒ 默认排序与旧版逐位一致。
 *
 * ⚠ **泛型**：行类型原样带出去（`T extends TempleRow`）——
 *   阵位页的选人抽屉在行上挂了 `power`（战力列），过滤后不能把它抹掉。
 */
export function filterTempleRows<T extends TempleRow>(rows: T[], filters: TempleFilters): T[] {
  const kw = filters.keyword.trim().toLowerCase()
  const out = rows.filter((row) => {
    if (filters.role !== '全部' && row.role !== filters.role) return false
    if (filters.element !== '全部' && row.element !== filters.element) return false
    if (filters.rarity !== '全部' && row.rarity !== filters.rarity) return false
    if (filters.status === 'onTeam' && !row.onTeam) return false
    if (filters.status === 'offTeam' && row.onTeam) return false
    if (kw && !row.name.includes(kw) && !row.id.toLowerCase().includes(kw)) return false
    return true
  })

  const byRarity = (a: TempleRow, b: TempleRow) => RARITY_RANK[b.rarity] - RARITY_RANK[a.rarity]
  const byLevel = (a: TempleRow, b: TempleRow) => b.level - a.level

  switch (filters.sort) {
    case 'power':
      return out.sort((a, b) => (b.power ?? 0) - (a.power ?? 0) || byLevel(a, b) || byRarity(a, b))
    case 'level':
      return out.sort((a, b) => byLevel(a, b) || byRarity(a, b))
    case 'star':
      return out.sort((a, b) => b.star - a.star || byLevel(a, b) || byRarity(a, b))
    case 'team':
      return out.sort((a, b) => Number(b.onTeam) - Number(a.onTeam) || byRarity(a, b) || byLevel(a, b))
    case 'rarity':
    default:
      return out.sort((a, b) => byRarity(a, b) || byLevel(a, b))
  }
}

/** 当前有生效条件的筛选维度数（筛选按钮上的角标；不含排序与搜索词） */
export function activeFilterCount(filters: TempleFilters): number {
  let n = 0
  if (filters.role !== DEFAULT_TEMPLE_FILTERS.role) n += 1
  if (filters.element !== DEFAULT_TEMPLE_FILTERS.element) n += 1
  if (filters.rarity !== DEFAULT_TEMPLE_FILTERS.rarity) n += 1
  if (filters.status !== DEFAULT_TEMPLE_FILTERS.status) n += 1
  return n
}

/** 条件是否已是「什么都没筛」（用于「清除全部」按钮的禁用态） */
export function isDefaultFilters(filters: TempleFilters): boolean {
  return (
    activeFilterCount(filters) === 0 &&
    filters.sort === DEFAULT_TEMPLE_FILTERS.sort &&
    filters.keyword.trim() === ''
  )
}

/** 定位 / 五行 / 稀有度 的合法值（解析 URL 时用） */
function pick<T extends string>(raw: string | undefined, allowed: readonly T[], fallback: T): T {
  return raw !== undefined && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

/**
 * URL query → 筛选条件。
 *
 * ⚠ 筛选条件放 URL 的原因：从英灵详情页**返回**时组件会重建，
 *   条件若存在组件内部就会全丢（玩家回到「未筛选」列表，找不到刚才看的那一批）。
 */
export function parseTempleQuery(query: Record<string, unknown>): TempleFilters {
  const first = (key: string): string | undefined => {
    const raw = query[key]
    if (typeof raw === 'string') return raw
    if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0]
    return undefined
  }
  const status = first('status')
  return {
    role: pick(first('role'), TEMPLE_ROLES, '全部' as Role),
    element: pick(first('element'), TEMPLE_ELEMENTS, '全部' as Element),
    rarity: pick(first('rarity'), TEMPLE_RARITIES, '全部' as Rarity),
    status:
      status === 'onTeam' || status === 'offTeam' ? status : DEFAULT_TEMPLE_FILTERS.status,
    sort: pick(first('sort'), ['rarity', 'level', 'star', 'team', 'power'] as const, DEFAULT_TEMPLE_FILTERS.sort),
    keyword: first('q') ?? '',
  }
}

/**
 * 筛选条件 → URL query（**只输出非默认值**，URL 短一点）。
 *
 * ⚠ 用 `router.replace` 写回（不产生历史条目）——
 *   否则玩家每点一次筛选就多一条返回记录，手机上会退半天退不回列表。
 */
export function templeQuery(filters: TempleFilters): Record<string, string> {
  const out: Record<string, string> = {}
  if (filters.role !== DEFAULT_TEMPLE_FILTERS.role) out.role = filters.role
  if (filters.element !== DEFAULT_TEMPLE_FILTERS.element) out.element = filters.element
  if (filters.rarity !== DEFAULT_TEMPLE_FILTERS.rarity) out.rarity = filters.rarity
  if (filters.status !== DEFAULT_TEMPLE_FILTERS.status) out.status = filters.status
  if (filters.sort !== DEFAULT_TEMPLE_FILTERS.sort) out.sort = filters.sort
  if (filters.keyword.trim() !== '') out.q = filters.keyword.trim()
  return out
}
