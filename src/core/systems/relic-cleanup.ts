/**
 * 遗物「一键清理」的**唯一口径**（v17 · 背包页一键清理重构）。
 *
 * ## 为什么单独成文件
 *
 * 「一键清理」要同时回答两个问题：
 *   ① **会清理哪些遗物**（判定）——服务端执行要用；
 *   ② **会清理多少件、返还多少银两**（预览）——界面要用。
 * 这两个答案必须**永远一致**，否则玩家看到的预览和实际结果对不上
 * （铁律 #4 / #26：「同一件事写两条路径必然对不上」）。
 *
 * ⇒ 这里导出**一份** `selectCleanupCandidates()`，动作层与预览层都调它。
 * 动作层不再内联自己的过滤谓词。
 *
 * ## 保护规则（结构保证，不是界面默认）
 *
 * **锁定件与已装备件永不进入候选集。**
 * 旧的动作负载里有个 `includeEquipped` 开关（一条「能清掉玩家特意装上的遗物」
 * 的旁路），界面从没用过 —— v17 把它从协议里**删掉**，让这条规则从
 * 「默认行为」升级为**结构保证**（铁律 #10 的同款思路：危险动作要结构上做不出）。
 *
 * ## 纯逻辑
 *
 * 本模块**零 DOM / 零平台 API**（铁律 #1）：时间不读、随机不读，
 * 只吃 `save` 与 `filter`，可以在 Node 下单测。
 */
import type { Rarity, RelicInstance, SaveData } from '../model/types.ts'
import { RARITY_ORDER } from '../model/types.ts'
import { RARITY_RANK, RELIC } from '../config/economy.ts'
import { RELIC_DEFS, decomposeValue } from './relic.ts'
import { equippedRelicIds } from './inventory.ts'

/**
 * 预览清单最多展示多少件。
 *
 * ⚠ 仓库上限 3000 件（`RELIC.INVENTORY_CAP`），全列出来会把抽屉撑到几千行。
 * 这个数字**服务端与客户端共用一份**（服务端算样本、界面按样本渲染）。
 */
export const CLEANUP_PREVIEW_SAMPLE_LIMIT = 24

/**
 * 界面用的**等级上限档位**（`RELIC.MAX_LEVEL` = 不限）。
 *
 * ⚠ 数值只此一份（服务端与界面共用），界面只负责把数字写成「≤10 / 不限」的文案。
 * ⚠ 这是**筛选预设**，不是经济数值 —— 改它不会影响任何产出或消耗。
 */
export const CLEANUP_LEVEL_OPTIONS: readonly number[] = [
  1,
  5,
  10,
  20,
  50,
  100,
  RELIC.MAX_LEVEL,
]

/**
 * 界面用的**稀有度上限档位**（**`≤` 语义**，与等级上限同构）。
 *
 * ⚠ 顺序 = 从**最保守**到最激进（N → R → SR → SSR）：
 *   `≤N` 只清 N、`≤R` 清 R+N、`≤SR` 清 SR+R+N、`≤SSR` 全清。
 * ⚠ 档位只此一份；界面负责把 `SSR` 写成「不限」（`≤SSR` 等价于不限）。
 */
export const CLEANUP_RARITY_OPTIONS: readonly Rarity[] = ['N', 'R', 'SR', 'SSR']

/** 遗物清理的筛选条件（**多选**）。 */
export interface RelicCleanupFilter {
  /**
   * **稀有度上限**（`≤` 语义）。
   *
   * ⚠ `null` = **不限**（所有稀有度）。
   * ⚠ 阈值语义：`≤R` 命中 **R + N**、`≤SR` 命中 **SR + R + N**、
   *   `≤SSR` 命中全部 —— 与「等级上限」**完全同构**，
   *   于是「清垃圾」是一句话说得清的条件（「等级 ≤5 且稀有度 ≤R」）。
   *   （旧版是「精确匹配」的多选：勾 R 只清 R，勾 R+N 才清两档 ——
   *   玩家要表达「R 和 N」得手动勾两档。）
   */
  maxRarity: Rarity | null
  /** 命中的套装 id（**空数组 = 不限**） */
  setIds: string[]
  /**
   * 等级上限。
   *
   * ⚠ `RELIC.MAX_LEVEL`（200）= **不限**（遗物等级不会超过它）。
   * ⚠ 缺省时取 `RELIC.MIN_LEVEL`（1）——**保守默认**：不带条件就只清 1 级废件，
   *   与 v17 之前 `relic.decomposeByFilter` 的默认行为**逐位相同**（向后兼容）。
   */
  maxLevel: number
}

/** 一件「会被清理」的遗物 + 它的分解返还。 */
export interface RelicCleanupCandidate {
  uid: string
  defId: string
  /** 稀有度（取自遗物定义；定义缺失时按 `N` 计） */
  rarity: Rarity
  /** 套装 id（取自遗物定义；定义缺失时为空串） */
  setId: string
  level: number
  /** 分解返还的银两（`decomposeValue` 口径 —— 与手动分解**同一把尺**） */
  silver: number
}

/** 筛选结果。 */
export interface RelicCleanupSelection {
  /** 会被清理的遗物（按 `save.relics` 原序） */
  candidates: RelicCleanupCandidate[]
  /** 命中筛选条件、但**受保护**（已锁定 / 已装备）而跳过的件数 */
  skipped: number
}

/** 清理预览（服务端回包；界面只读它，不自己算）。 */
export interface RelicCleanupPreview {
  /** 命中件数 */
  total: number
  /** 合计返还银两 */
  silver: number
  /** 按稀有度分组的件数 */
  byRarity: Record<Rarity, number>
  /** 按套装分组的件数（套装 id → 件数） */
  bySet: Record<string, number>
  /** 受保护而跳过的件数（已锁定 / 已装备） */
  skipped: number
  /** 样本清单（按清理顺序，最多 `CLEANUP_PREVIEW_SAMPLE_LIMIT` 件） */
  samples: RelicCleanupCandidate[]
}

/** 空预览（账号还没有存档时用）。 */
export function emptyCleanupPreview(): RelicCleanupPreview {
  return {
    total: 0,
    silver: 0,
    byRarity: { SSR: 0, SR: 0, R: 0, N: 0 },
    bySet: {},
    skipped: 0,
    samples: [],
  }
}

/** 空筛选条件（稀有度不限 / 套装不限 / 等级 ≤1 级）。 */
export function emptyCleanupFilter(): RelicCleanupFilter {
  return { maxRarity: null, setIds: [], maxLevel: RELIC.MIN_LEVEL }
}

/**
 * 归一化筛选条件：去重、丢弃非法值、把等级夹到合法区间。
 *
 * ⚠ **非法值不报错、直接丢弃**：筛选条件来自界面与查询串，
 *   丢一个非法套装 id 不该让整次清理失败（那反而更危险 —— 玩家以为清的是 A）。
 */
export function normalizeCleanupFilter(raw: {
  maxRarity?: Rarity | null
  setIds?: readonly (string | undefined)[]
  maxLevel?: number | null
}): RelicCleanupFilter {
  const rarity = raw.maxRarity
  const maxRarity =
    typeof rarity === 'string' && RARITY_ORDER.includes(rarity) ? rarity : null
  const setIds: string[] = []
  for (const s of raw.setIds ?? []) {
    if (!s || s.length > 64) continue
    if (!setIds.includes(s)) setIds.push(s)
  }
  const level = raw.maxLevel
  const maxLevel =
    typeof level === 'number' && Number.isSafeInteger(level)
      ? Math.max(RELIC.MIN_LEVEL, Math.min(RELIC.MAX_LEVEL, level))
      : RELIC.MIN_LEVEL
  return { maxRarity, setIds, maxLevel }
}

/**
 * **候选集**：唯一判定「哪些遗物会被清理」。
 *
 * 判定顺序：
 *   ① 筛选维度（稀有度 / 套装 / 等级上限）；
 *   ② 保护规则（已锁定 / 已装备 → 跳过并计数）。
 *
 * ⚠ 顺序很重要：**先筛后保护** ⇒ `skipped` 统计的是
 *   「本来会被清、但因为受保护而没清」的件数，玩家才知道数字为什么对不上。
 *
 * ⚠ 顺序 = `save.relics` 的原序（服务端载入时是**等级高→低**），
 *   与仓库列表的默认排序一致 ⇒ 预览样本与玩家自己在仓库里看到的顺序相同。
 */
export function selectCleanupCandidates(
  save: SaveData,
  filter: RelicCleanupFilter,
): RelicCleanupSelection {
  const equipped = equippedRelicIds(save)
  const maxRank = filter.maxRarity === null ? Infinity : RARITY_RANK[filter.maxRarity]
  const setIdSet = new Set(filter.setIds)
  const candidates: RelicCleanupCandidate[] = []
  let skipped = 0

  for (const relic of save.relics) {
    const def = RELIC_DEFS.get(relic.defId)
    const rarity = def?.rarity ?? 'N'
    const setId = def?.setId ?? ''
    // ① 筛选维度
    // ⚠ 稀有度是**上限**（`≤`）语义：`≤R` 命中 R 与 N。
    if (maxRank !== Infinity && RARITY_RANK[rarity] > maxRank) continue
    if (setIdSet.size > 0 && !setIdSet.has(setId)) continue
    if (relic.level > filter.maxLevel) continue
    // ② 保护规则
    if (relic.locked || equipped.has(relic.uid)) {
      skipped += 1
      continue
    }
    candidates.push({
      uid: relic.uid,
      defId: relic.defId,
      rarity,
      setId,
      level: relic.level,
      silver: decomposeValue(relic).silver,
    })
  }
  return { candidates, skipped }
}

/**
 * 清理预览（= 执行之前的那份真相）。
 *
 * ⚠ 与服务端执行 `relic.decomposeByFilter` **共用 `selectCleanupCandidates`**
 *   ⇒ 预览 = 执行（铁律 #2 / #4）。
 */
export function previewCleanup(
  save: SaveData,
  filter: RelicCleanupFilter,
  sampleLimit: number = CLEANUP_PREVIEW_SAMPLE_LIMIT,
): RelicCleanupPreview {
  const { candidates, skipped } = selectCleanupCandidates(save, filter)
  const byRarity: Record<Rarity, number> = { SSR: 0, SR: 0, R: 0, N: 0 }
  const bySet: Record<string, number> = {}
  let silver = 0
  for (const c of candidates) {
    byRarity[c.rarity] += 1
    bySet[c.setId] = (bySet[c.setId] ?? 0) + 1
    silver += c.silver
  }
  return {
    total: candidates.length,
    silver,
    byRarity,
    bySet,
    skipped,
    samples: candidates.slice(0, Math.max(0, Math.trunc(sampleLimit))),
  }
}

/**
 * 动作负载 → 筛选条件。
 *
 * ⚠ `rarity` 是**稀有度上限**（`≤` 语义）：`rarity: 'R'` 命中 **R + N**。
 *   （旧版的 `rarity` 是「精确匹配」，v17.1 起改成上限语义 ——
 *   与 `maxLevel` 同构，「清垃圾」才是一句话说得清的条件。）
 * ⚠ 旧的 `rarities[]`（多选精确匹配）已**移除**：它是 v17 刚引入的字段、
 *   没有任何外部使用者，留着只会让「空 = 不限」在两层有两种含义（铁律 #4）。
 */
export function cleanupFilterOfPayload(payload: {
  rarity?: Rarity
  setId?: string
  setIds?: readonly string[]
  maxLevel?: number
}): RelicCleanupFilter {
  const setIds =
    payload.setIds && payload.setIds.length > 0
      ? payload.setIds
      : payload.setId
        ? [payload.setId]
        : []
  return normalizeCleanupFilter({
    maxRarity: payload.rarity ?? null,
    setIds,
    maxLevel: payload.maxLevel,
  })
}

/** 候选集里有没有东西（界面用它决定「清理」按钮要不要给）。 */
export function hasCleanupCandidates(selection: RelicCleanupSelection): boolean {
  return selection.candidates.length > 0
}

/** 遗物是否受保护（已锁定或已装备）—— 界面提示用。 */
export function isProtectedRelic(save: SaveData, relic: RelicInstance): boolean {
  return relic.locked || equippedRelicIds(save).has(relic.uid)
}
