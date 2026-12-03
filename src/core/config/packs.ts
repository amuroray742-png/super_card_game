/**
 * 卡包配置（§7.7 卡包）。
 *
 * **卡包 = 卡池的实体化**：一个卡包绑定一个卡池、若干张卡、一张封面。
 * 玩家花钱买的是「包」，不是「池」——付费入口因此只有一条（铁律 #4）。
 *
 * ⚠ **数据驱动**（铁律 #3）：新增卡包 / 新增卡池只加配置，系统逻辑遍历配置表，
 *   禁止在业务代码里硬编码 packId。
 * ⚠ **名称只有一个出处**：卡包名由 `packTitle(pool, count)` 派生，
 *   本表**不重复存一份名字**（否则两处各写一份必然对不上——铁律 #8 的教训）。
 */
import type { PackArtDef, PackDef, PoolDef } from '../model/types.ts'
import { GACHA } from './economy.ts'
import { POOL_INDEX } from './pools.ts'

// ─────────────────────────── 封面 ───────────────────────────

/**
 * 卡包封面（程序化 SVG）。
 *
 * ⚠ 配色**同时**是开包时光爆 / 放射光束 / 镭射的主色 ⇒
 *   每个卡包有己的仪式色调。这是「不同卡包 = 不同卡池」在视觉上的落点。
 */
export const PACK_ART: readonly PackArtDef[] = [
  {
    id: 'art_newbie',
    palette: { base: '#6d1f22', edge: '#c79a4e', seal: '#f3d489' },
    sigil: '初',
  },
  {
    id: 'art_standard',
    palette: { base: '#4a3a18', edge: '#c8a951', seal: '#f0d89a' },
    sigil: '援',
  },
  {
    id: 'art_china',
    palette: { base: '#1e3a34', edge: '#6fae9a', seal: '#c04a3c' },
    sigil: '华',
  },
  {
    id: 'art_world',
    palette: { base: '#1b2440', edge: '#8fa8d8', seal: '#dfe7f6' },
    sigil: '寰',
  },
]

export const PACK_ART_INDEX = new Map(PACK_ART.map((a) => [a.id, a]))

// ─────────────────────────── 卡包 ───────────────────────────

/**
 * 卡包清单。
 *
 * - 新手池**只有十连包**：新手保底只绑定十连（`gacha.ts` 的
 *   `count === GACHA.TEN_PULL_COUNT` 判定），做单包会让保底语义含混。
 * - 其余三池各有单包与十连包两种规格，共用同一张封面。
 */
export const PACKS: readonly PackDef[] = [
  {
    id: 'pack_newbie_ten',
    poolId: 'newbie',
    count: 10,
    artId: 'art_newbie',
    order: 0,
    newbieOnly: true,
  },
  {
    id: 'pack_standard_ten',
    poolId: 'standard',
    count: 10,
    artId: 'art_standard',
    order: 10,
  },
  {
    id: 'pack_standard_single',
    poolId: 'standard',
    count: 1,
    artId: 'art_standard',
    order: 11,
  },
  {
    id: 'pack_china_ten',
    poolId: 'china',
    count: 10,
    artId: 'art_china',
    order: 20,
  },
  {
    id: 'pack_china_single',
    poolId: 'china',
    count: 1,
    artId: 'art_china',
    order: 21,
  },
  {
    id: 'pack_world_ten',
    poolId: 'world',
    count: 10,
    artId: 'art_world',
    order: 30,
  },
  {
    id: 'pack_world_single',
    poolId: 'world',
    count: 1,
    artId: 'art_world',
    order: 31,
  },
]

export const PACK_INDEX = new Map(PACKS.map((p) => [p.id, p]))

/** 取卡包定义（未知 id → null，调用方决定错误码） */
export function findPack(id: string): PackDef | null {
  return PACK_INDEX.get(id) ?? null
}

/** 取卡包定义（未知 id 直接抛错，与 `getPool` 同风格） */
export function getPack(id: string): PackDef {
  const pack = PACK_INDEX.get(id)
  if (!pack) throw new Error(`未知卡包：${id}`)
  return pack
}

/** 取卡包绑定的卡池（配置错了会抛错——配置校验应先拦下） */
export function getPackPool(pack: PackDef): PoolDef {
  const pool = POOL_INDEX.get(pack.poolId)
  if (!pool) throw new Error(`卡包 ${pack.id} 绑定的卡池不存在：${pack.poolId}`)
  return pool
}

/**
 * 卡包名称（**唯一口径**，铁律 #8）。
 *
 * 卡包名不单独配置 —— 由卡池名 + 规格派生，避免「卡池改名忘了改卡包名」。
 */
export function packTitle(pool: PoolDef, count: 1 | 10): string {
  return count === GACHA.TEN_PULL_COUNT ? `${pool.name} · 十连包` : `${pool.name} · 单包`
}

/** 卡包副标题（规格说明，同一出处） */
export function packSubtitle(pack: PackDef): string {
  return pack.count === GACHA.TEN_PULL_COUNT
    ? `十连包 · 联络 ${GACHA.TEN_PULL_COUNT} 次`
    : '单包 · 联络 1 次'
}

/**
 * 货架可见的卡包（按 `order` 排序）。
 *
 * @param newbieUsed 新手保底资格是否已用（用掉后新手包从货架消失）
 */
export function visiblePacks(newbieUsed: boolean): PackDef[] {
  return PACKS.filter((p) => !(p.newbieOnly && newbieUsed)).sort((a, b) => a.order - b.order)
}

/**
 * 货架上的一个**卡池展位**（封面卡）。
 *
 * ⚠ 同一卡池的多个规格（单包 / 十连包）**共用一张封面**，
 *   所以展位是按卡池分组的，不是按卡包。
 *   （配置校验会挡住「同一卡池用了不同封面」这种写歪的情况。）
 */
export interface PoolShelf {
  pool: PoolDef
  /** 封面定义 */
  art: PackArtDef
  /** 该卡池的可用规格（十连在前） */
  packs: PackDef[]
}

/**
 * 货架可见的卡池展位（按首个卡包的 `order` 排序）。
 *
 * @param newbieUsed 新手保底资格是否已用
 */
export function visibleShelves(newbieUsed: boolean): PoolShelf[] {
  const packs = visiblePacks(newbieUsed)
  const out: PoolShelf[] = []
  for (const pack of packs) {
    const existing = out.find((s) => s.pool.id === pack.poolId)
    if (existing) {
      existing.packs.push(pack)
      continue
    }
    const pool = POOL_INDEX.get(pack.poolId)
    const art = PACK_ART_INDEX.get(pack.artId)
    if (!pool || !art) continue
    out.push({ pool, art, packs: [pack] })
  }
  // 十连包排前面（更贵的规格先看到）
  for (const shelf of out) {
    shelf.packs.sort((a, b) => b.count - a.count)
  }
  return out
}
