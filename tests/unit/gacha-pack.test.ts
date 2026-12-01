/**
 * 卡包配置与价格口径（§7.7 卡包）。
 *
 * 守护三件事：
 * 1. **卡包配置写歪**要在单测里就露出来（poolId / artId / 张数）；
 * 2. **价格口径只有一份** —— 卡包价 = 每抽价 × 张数，且余额不足必须拒绝；
 * 3. **付费入口只有卡包** —— 新手池只有十连包（新手保底只绑定十连）。
 */
import { describe, expect, it } from 'vitest'
import {
  PACKS,
  PACK_ART,
  PACK_ART_INDEX,
  getPack,
  getPackPool,
  packSubtitle,
  packTitle,
  visiblePacks,
  visibleShelves,
} from '../../src/core/config/packs.ts'
import { POOLS, POOL_INDEX } from '../../src/core/config/pools.ts'
import { GACHA } from '../../src/core/config/economy.ts'
import { packCost, resolvePackPayment } from '../../src/core/systems/gacha.ts'

describe('卡包 · 配置完整性', () => {
  it('每个卡包都绑定一个存在的卡池', () => {
    for (const pack of PACKS) {
      expect(POOL_INDEX.has(pack.poolId)).toBe(true)
      expect(() => getPackPool(pack)).not.toThrow()
    }
  })

  it('每个卡包都有已登记的封面', () => {
    for (const pack of PACKS) {
      expect(PACK_ART_INDEX.has(pack.artId)).toBe(true)
    }
  })

  it('封面 id 与卡包 id 都不重复', () => {
    expect(new Set(PACKS.map((p) => p.id)).size).toBe(PACKS.length)
    expect(new Set(PACK_ART.map((a) => a.id)).size).toBe(PACK_ART.length)
  })

  it('张数只能是 1 或十连', () => {
    for (const pack of PACKS) {
      expect([1, GACHA.TEN_PULL_COUNT]).toContain(pack.count)
    }
  })

  it('每个卡池至少有一个卡包（货架上买得到）', () => {
    for (const pool of POOLS) {
      expect(PACKS.some((p) => p.poolId === pool.id)).toBe(true)
    }
  })

  it('同一卡池的多个规格共用一张封面', () => {
    for (const pool of POOLS) {
      const arts = new Set(PACKS.filter((p) => p.poolId === pool.id).map((p) => p.artId))
      expect(arts.size).toBeLessThanOrEqual(1)
    }
  })

  it('新手池只有十连包（新手保底只绑定十连）', () => {
    const newbie = PACKS.filter((p) => p.poolId === 'newbie')
    expect(newbie.length).toBeGreaterThan(0)
    for (const pack of newbie) {
      expect(pack.count).toBe(GACHA.TEN_PULL_COUNT)
      expect(pack.newbieOnly).toBe(true)
    }
  })

  it('未知卡包 id 会抛错', () => {
    expect(() => getPack('pack_not_exist')).toThrow()
  })
})

describe('卡包 · 价格口径（唯一一份）', () => {
  it('卡包价 = 每抽价 × 张数', () => {
    for (const pack of PACKS) {
      expect(packCost(pack).crystals).toBe(GACHA.COST_SINGLE * pack.count)
    }
  })

  it('单包 300 / 十连包 3000（与改造前的直抽同价）', () => {
    const single = PACKS.find((p) => p.count === 1)!
    const ten = PACKS.find((p) => p.count === GACHA.TEN_PULL_COUNT)!
    expect(packCost(single).crystals).toBe(300)
    expect(packCost(ten).crystals).toBe(3000)
  })

  it('余额不足 → 拒绝（返回 null），够 → 放行', () => {
    const pack = getPack('pack_standard_ten')
    expect(resolvePackPayment(pack, 2999)).toBeNull()
    expect(resolvePackPayment(pack, 3000)).not.toBeNull()
    expect(resolvePackPayment(pack, 0)).toBeNull()
  })

  it('余额不足时不会算出负数扣费', () => {
    const pack = getPack('pack_standard_ten')
    const pay = resolvePackPayment(pack, 100)
    expect(pay).toBeNull()
  })
})

describe('卡包 · 名称口径', () => {
  it('卡包名由卡池名 + 规格派生（不在配置里另存一份）', () => {
    const pool = POOL_INDEX.get('standard')!
    expect(packTitle(pool, 10)).toBe(`${pool.name} · 十连包`)
    expect(packTitle(pool, 1)).toBe(`${pool.name} · 单包`)
  })

  it('副标题说明开几张', () => {
    expect(packSubtitle(getPack('pack_standard_single'))).toContain('1')
    expect(packSubtitle(getPack('pack_standard_ten'))).toContain(String(GACHA.TEN_PULL_COUNT))
  })
})

describe('卡包 · 货架可见性', () => {
  it('新手保底资格用掉后，新手包从货架消失', () => {
    const before = visiblePacks(false)
    const after = visiblePacks(true)
    expect(before.some((p) => p.poolId === 'newbie')).toBe(true)
    expect(after.some((p) => p.poolId === 'newbie')).toBe(false)
    expect(after.length).toBe(before.length - 1)
  })

  it('货架按卡池分组，同一卡池的规格聚在一个展位里', () => {
    const shelves = visibleShelves(false)
    expect(shelves.length).toBeGreaterThan(0)
    for (const shelf of shelves) {
      expect(shelf.packs.length).toBeGreaterThan(0)
      for (const pack of shelf.packs) {
        expect(pack.poolId).toBe(shelf.pool.id)
      }
      // 十连包排在前面
      const counts = shelf.packs.map((p) => p.count)
      expect([...counts].sort((a, b) => b - a)).toEqual(counts)
    }
  })

  it('展位的封面就是它那些卡包的封面', () => {
    for (const shelf of visibleShelves(false)) {
      for (const pack of shelf.packs) {
        expect(pack.artId).toBe(shelf.art.id)
      }
    }
  })
})
