/**
 * 卡池配置（§7.1）。
 *
 * 概率全部引用 economy.BASE_RATES —— 公示与抽卡执行共用同一数据源（合规硬要求）。
 */
import type { PoolDef, Rarity } from '../model/types.ts'
import { BASE_RATES } from './economy.ts'
import { HEROES } from './heroes/index.ts'

const RATES = { ...BASE_RATES }

/** 常驻池：全部英灵 */
export const POOL_STANDARD: PoolDef = {
  id: 'standard',
  name: '常驻招募',
  desc: '常驻联络范围覆盖所有可招募人物。各卡池共用保底计数。',
  heroIds: HEROES.map((h) => h.id),
  rates: RATES,
}

/** 纪元池 · 诸子百家：SR 及以上中国史英灵 */
export const POOL_CHINA: PoolDef = {
  id: 'china',
  name: '华夏招募',
  desc: '收录 SR 及以上的中国历史人物。与常驻招募共用保底计数。',
  heroIds: [],
  selection: { rarity: ['SSR', 'SR'], region: ['中国'] },
  rates: RATES,
}

/** 纪元池 · 寰宇纪年：SR 及以上全球英灵 */
export const POOL_WORLD: PoolDef = {
  id: 'world',
  name: '全球招募',
  desc: '收录 SR 及以上的全球历史人物。与常驻招募共用保底计数。',
  heroIds: [],
  selection: { rarity: ['SSR', 'SR'], region: ['中国', '马其顿', '罗马', '迦太基', '古希腊', '法国', '英国', '英格兰', '美国', '意大利', '波兰', '蒙古', '法兰西', '中世纪', '近代', '文艺复兴'] },
  rates: RATES,
}

/**
 * **新手池的保底说明**（**唯一一份**）。
 *
 * ⚠ **为什么单独抽出来**：货架卡池文案（`POOL_NEWBIE.desc`）与
 *   **开场第 1 步的引导说明**都要讲同一条保底规则
 *   ⇒ 两处各写一遍就可能对不上（铁律 #4「单一数据源」/ 铁律 #8）。
 * ⚠ 规则本身在 `POOL_NEWBIE.guaranteedHeroId` 与 `gacha.ts` 的替换逻辑里
 *   ⇒ 这里只是**它的一句话表述**，不是规则的第二处定义。
 */
export const NEWBIE_GUARANTEE_TEXT = '首次十连享 1 位传说队员保底。'

/** 新手池：首次可见，10 连保底 1 位指定 SSR */
export const POOL_NEWBIE: PoolDef = {
  id: 'newbie',
  name: '新手招募',
  desc: `仅在首次抽卡时可见。${NEWBIE_GUARANTEE_TEXT}`,
  heroIds: [],
  selection: { rarity: ['SSR', 'SR', 'R', 'N'] },
  rates: RATES,
  guaranteedHeroId: 'xiangyu',
  newbieOnly: true,
}

export const POOLS: readonly PoolDef[] = [POOL_STANDARD, POOL_CHINA, POOL_WORLD, POOL_NEWBIE]

export const POOL_INDEX = new Map(POOLS.map((p) => [p.id, p]))

export function getPool(id: string): PoolDef {
  const pool = POOL_INDEX.get(id)
  if (!pool) throw new Error(`未知卡池：${id}`)
  return pool
}

/**
 * 解析卡池实际可抽取的英灵 id 列表。
 * 显式 heroIds 优先；否则按 selection 规则动态选取（数据驱动，零硬编码）。
 */
export function resolvePoolHeroIds(pool: PoolDef): string[] {
  if (pool.heroIds.length > 0) return pool.heroIds
  const sel = pool.selection
  if (!sel) return []
  return HEROES.filter((h) => {
    if (sel.rarity && !sel.rarity.includes(h.rarity)) return false
    if (sel.region && !sel.region.includes(h.region)) return false
    return true
  }).map((h) => h.id)
}

/** 按稀有度把英灵 id 分组 */
export function groupByRarity(heroIds: string[]): Record<Rarity, string[]> {
  const groups: Record<Rarity, string[]> = { SSR: [], SR: [], R: [], N: [] }
  for (const id of heroIds) {
    const hero = HEROES.find((h) => h.id === id)
    if (!hero) continue
    groups[hero.rarity].push(id)
  }
  return groups
}
