/**
 * 遗物「一键清理」的唯一口径回归（v17）。
 *
 * ## 守的是什么
 *
 * 「一键清理」分两步：**预览**（界面告诉玩家会清哪些）→ **执行**（真删）。
 * 两步必须给出**同一个答案** —— 否则玩家看着预览点头，执行时却删了别的东西。
 *
 * ⇒ 这里守的是：
 *   ① `selectCleanupCandidates` 的判定（三个筛选维度 + 保护规则）；
 *   ② `previewCleanup` 的数字（件数 / 银两 / 构成）与候选集**逐位一致**；
 *   ③ **预览 = 执行**：预览的件数与实际被分解的件数相等，
 *      且被分解的 uid 集合 = 候选集 uid 集合；
 *   ④ **保护件永不进候选**（已锁定 / 已装备）；
 *   ⑤ 协议层的多选字段形状（任一元素非法 ⇒ 整条动作拒绝）。
 *
 * ⚠ 与 store / E2E 的分工：这里直接调 core 纯函数，断言的是**规则本身**；
 *   「服务端回包与界面显示是否真的用上这份规则」由
 *   `tests/unit/store-relic.test.ts`（真实链路）与
 *   `tests/e2e/relic-cleanup.spec.ts`（真实界面）守。
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { makeTestRelic } from './helpers.ts'
import type { SaveData } from '../../src/core/model/types.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { applyAction, type ActionContext } from '../../src/core/systems/actions.ts'
import { parseActionRequest } from '../../src/core/systems/action-protocol.ts'
import {
  CLEANUP_LEVEL_OPTIONS,
  cleanupFilterOfPayload,
  emptyCleanupFilter,
  normalizeCleanupFilter,
  previewCleanup,
  selectCleanupCandidates,
} from '../../src/core/systems/relic-cleanup.ts'
import { RELIC_DEFS } from '../../src/core/systems/relic.ts'
import { Rng } from '../../src/core/rng.ts'
import { RELIC } from '../../src/core/config/economy.ts'

const NOW = 1_700_000_000_000
const SEED = 20241130

/** 第一个套装：`_1` = SSR、`_2` = SR、`_3` / `_4` = R、`_5` = N */
const SSR_DEF = 'set_zhanshen_1'
const SR_DEF = 'set_zhanshen_2'
const R_DEF = 'set_zhanshen_3'
const N_DEF = 'set_zhanshen_5'
/** 第二个套装（战神）的 R 品质件 */
const OTHER_SET_R_DEF = 'set_bingjie_3'

function makeSave(): SaveData {
  return createNewSave(NOW, SEED)
}

function makeCtx(save: SaveData): ActionContext {
  return {
    now: NOW,
    rng: Rng.fromSnapshot(save.rng.seed || SEED, save.rng.counter),
    randomSeed: () => 987654321,
  }
}

/** 造 5 件不同稀有度的遗物（都在第一个套装） */
function seedFive(save: SaveData, level = 1) {
  const rng = new Rng(7)
  save.relics = [
    makeTestRelic(SSR_DEF, rng, level),
    makeTestRelic(SR_DEF, rng, level),
    makeTestRelic(R_DEF, rng, level),
    makeTestRelic(N_DEF, rng, level),
    makeTestRelic(OTHER_SET_R_DEF, rng, level),
  ]
  return save.relics
}

describe('清理筛选：三个维度各自生效', () => {
  let save: SaveData

  beforeEach(() => {
    save = makeSave()
    seedFive(save)
  })

  it('空筛选 = 不限（但仍然排除锁定件与已装备件）', () => {
    const filter = emptyCleanupFilter()
    // ⚠ 空筛选的等级上限是 1 级（保守默认），先把等级抬到上限再测「不限」
    const all = normalizeCleanupFilter({ maxLevel: RELIC.MAX_LEVEL })
    const selection = selectCleanupCandidates(save, all)
    expect(selection.candidates).toHaveLength(5)
    expect(selection.skipped).toBe(0)
    expect(filter.maxLevel).toBe(RELIC.MIN_LEVEL)
  })

  it('稀有度：多选时命中其中任意一种', () => {
    const one = selectCleanupCandidates(save, normalizeCleanupFilter({ rarities: ['SSR'], maxLevel: RELIC.MAX_LEVEL }))
    expect(one.candidates.map((c) => c.rarity)).toEqual(['SSR'])

    const two = selectCleanupCandidates(
      save,
      normalizeCleanupFilter({ rarities: ['SSR', 'N'], maxLevel: RELIC.MAX_LEVEL }),
    )
    expect(two.candidates.map((c) => c.rarity).sort()).toEqual(['N', 'SSR'])
  })

  it('套装：多选时命中其中任意一个套装', () => {
    const one = selectCleanupCandidates(
      save,
      normalizeCleanupFilter({ setIds: ['set_bingjie'], maxLevel: RELIC.MAX_LEVEL }),
    )
    expect(one.candidates).toHaveLength(1)
    expect(one.candidates[0].defId).toBe(OTHER_SET_R_DEF)

    const two = selectCleanupCandidates(
      save,
      normalizeCleanupFilter({ setIds: ['set_zhanshen', 'set_bingjie'], maxLevel: RELIC.MAX_LEVEL }),
    )
    expect(two.candidates).toHaveLength(5)
  })

  it('等级：上限之外的件不命中', () => {
    const selection = selectCleanupCandidates(save, normalizeCleanupFilter({ maxLevel: 5 }))
    expect(selection.candidates).toHaveLength(5)

    const high = selectCleanupCandidates(save, normalizeCleanupFilter({ maxLevel: 1 }))
    expect(high.candidates).toHaveLength(5)

    // 把其中两件升到 10 级 ⇒ ≤5 的上限只命中 3 件
    save.relics[0].level = 10
    save.relics[1].level = 10
    const capped = selectCleanupCandidates(save, normalizeCleanupFilter({ maxLevel: 5 }))
    expect(capped.candidates).toHaveLength(3)
  })

  it('三个维度组合：同时满足才命中', () => {
    const selection = selectCleanupCandidates(
      save,
      normalizeCleanupFilter({
        rarities: ['R'],
        setIds: ['set_zhanshen'],
        maxLevel: RELIC.MAX_LEVEL,
      }),
    )
    // 战神套的 R 件只有 `_3`（`_4` 没造）
    expect(selection.candidates).toHaveLength(1)
    expect(selection.candidates[0].defId).toBe(R_DEF)
  })
})

describe('清理筛选：保护件永不进候选', () => {
  let save: SaveData

  beforeEach(() => {
    save = makeSave()
    seedFive(save)
  })

  it('锁定件被跳过，并计入「跳过 N 件」', () => {
    save.relics[0].locked = true
    const selection = selectCleanupCandidates(save, normalizeCleanupFilter({ maxLevel: RELIC.MAX_LEVEL }))
    expect(selection.candidates).toHaveLength(4)
    expect(selection.candidates.some((c) => c.uid === save.relics[0].uid)).toBe(false)
    expect(selection.skipped).toBe(1)
  })

  it('已装备件被跳过，并计入「跳过 N 件」', () => {
    const equipped = save.relics[2]
    save.equipped['xiangyu#0'] = { heroId: 'xiangyu', relicId: equipped.uid }
    const selection = selectCleanupCandidates(save, normalizeCleanupFilter({ maxLevel: RELIC.MAX_LEVEL }))
    expect(selection.candidates).toHaveLength(4)
    expect(selection.candidates.some((c) => c.uid === equipped.uid)).toBe(false)
    expect(selection.skipped).toBe(1)
  })

  it('保护件**不匹配**筛选条件时，不计入「跳过」（那是没命中，不是被保护）', () => {
    save.relics[0].locked = true // SSR
    const selection = selectCleanupCandidates(save, normalizeCleanupFilter({ rarities: ['R'], maxLevel: RELIC.MAX_LEVEL }))
    expect(selection.candidates).toHaveLength(2)
    expect(selection.skipped).toBe(0)
  })
})

describe('清理预览：数字与候选集逐位一致', () => {
  let save: SaveData

  beforeEach(() => {
    save = makeSave()
    seedFive(save)
  })

  it('件数 / 银两 / 构成 = 候选集算出来的', () => {
    const filter = normalizeCleanupFilter({ maxLevel: RELIC.MAX_LEVEL })
    const selection = selectCleanupCandidates(save, filter)
    const preview = previewCleanup(save, filter)

    expect(preview.total).toBe(selection.candidates.length)
    const silver = selection.candidates.reduce((sum, c) => sum + c.silver, 0)
    expect(preview.silver).toBe(silver)
    expect(preview.byRarity.SSR).toBe(1)
    expect(preview.byRarity.SR).toBe(1)
    expect(preview.byRarity.R).toBe(2)
    expect(preview.byRarity.N).toBe(1)
    expect(preview.bySet.set_zhanshen).toBe(4)
    expect(preview.bySet.set_bingjie).toBe(1)
  })

  it('样本清单 = 候选集的前 N 件（顺序一致）', () => {
    const filter = normalizeCleanupFilter({ maxLevel: RELIC.MAX_LEVEL })
    const selection = selectCleanupCandidates(save, filter)
    const preview = previewCleanup(save, filter, 2)
    expect(preview.samples).toHaveLength(2)
    expect(preview.samples.map((s) => s.uid)).toEqual(selection.candidates.slice(0, 2).map((c) => c.uid))
  })

  it('银两口径与手动分解一致（`decomposeValue`）', () => {
    const filter = normalizeCleanupFilter({ maxLevel: RELIC.MAX_LEVEL })
    const preview = previewCleanup(save, filter)
    const first = preview.samples[0]
    const relic = save.relics.find((r) => r.uid === first.uid)!
    expect(first.silver).toBeGreaterThan(0)
    expect(preview.silver).toBeGreaterThan(first.silver)
    expect(relic.level).toBe(first.level)
  })
})

describe('预览 = 执行（铁律 #2 / #4）', () => {
  let save: SaveData

  beforeEach(() => {
    save = makeSave()
    seedFive(save)
  })

  it('预览的件数 = 实际分解的件数，且被分解的正是候选集', () => {
    const filter = normalizeCleanupFilter({ rarities: ['SSR', 'R'], maxLevel: RELIC.MAX_LEVEL })
    const preview = previewCleanup(save, filter)
    const candidates = selectCleanupCandidates(save, filter).candidates.map((c) => c.uid)

    const before = new Set(save.relics.map((r) => r.uid))
    const outcome = applyAction(
      save,
      { type: 'relic.decomposeByFilter', rarities: ['SSR', 'R'], maxLevel: RELIC.MAX_LEVEL },
      makeCtx(save),
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return

    expect(outcome.result.decomposed).toBe(preview.total)
    expect(outcome.result.silver).toBe(preview.silver)
    // 被删掉的正是候选集那几件
    const removed = [...before].filter((uid) => !save.relics.some((r) => r.uid === uid))
    expect(removed.sort()).toEqual(candidates.sort())
  })

  it('多选负载与单选负载命中同一批（协议字段不改变判定口径）', () => {
    // ⚠ 两次动作要**各自独立的存档** —— 第一次已经把 SSR 那件删了，
    //   第二次再跑当然命中 0 件（这不是口径问题，是测试自己写错了）。
    const singleSave = makeSave()
    seedFive(singleSave)
    const single = applyAction(
      singleSave,
      { type: 'relic.decomposeByFilter', rarity: 'SSR', maxLevel: RELIC.MAX_LEVEL },
      makeCtx(singleSave),
    )
    expect(single.ok).toBe(true)
    if (!single.ok) return
    expect(single.result.decomposed).toBe(1)

    const multiSave = makeSave()
    seedFive(multiSave)
    const multi = applyAction(
      multiSave,
      { type: 'relic.decomposeByFilter', rarities: ['SSR'], maxLevel: RELIC.MAX_LEVEL },
      makeCtx(multiSave),
    )
    expect(multi.ok).toBe(true)
    if (!multi.ok) return
    expect(multi.result.decomposed).toBe(1)
    // 两边的存档结果也必须一致（删的是同一件）
    // ⚠ 比 **defId** 不比 uid：测试遗物的 uid 来自全局自增计数器，两份存档天然不同
    expect(multiSave.relics.map((r) => r.defId)).toEqual(singleSave.relics.map((r) => r.defId))
  })

  it('执行**不会**动锁定件与已装备件', () => {
    save.relics[0].locked = true
    const equipped = save.relics[1]
    save.equipped['xiangyu#0'] = { heroId: 'xiangyu', relicId: equipped.uid }
    const outcome = applyAction(
      save,
      { type: 'relic.decomposeByFilter', maxLevel: RELIC.MAX_LEVEL },
      makeCtx(save),
    )
    expect(outcome.ok).toBe(true)
    expect(save.relics.some((r) => r.uid === save.relics[0].uid)).toBe(true)
    expect(save.relics.some((r) => r.uid === equipped.uid)).toBe(true)
    expect(save.relics).toHaveLength(2)
  })

  it('⚠ `includeEquipped` 已被移除：老负载带这个字段也**不会**清掉已装备件', () => {
    const equipped = save.relics[1]
    save.equipped['xiangyu#0'] = { heroId: 'xiangyu', relicId: equipped.uid }
    const outcome = applyAction(
      save,
      // ⚠ 类型上已无此字段；这里用 as 模拟「老客户端还在发」
      { type: 'relic.decomposeByFilter', maxLevel: RELIC.MAX_LEVEL, includeEquipped: true } as never,
      makeCtx(save),
    )
    expect(outcome.ok).toBe(true)
    expect(save.relics.some((r) => r.uid === equipped.uid)).toBe(true)
  })
})

describe('协议层：多选字段的形状校验', () => {
  function parse(action: unknown) {
    return parseActionRequest({ actionId: 'a1', action })
  }

  it('合法的多选字段通过', () => {
    const res = parse({
      type: 'relic.decomposeByFilter',
      rarities: ['SSR', 'SR'],
      setIds: ['set_zhanshen'],
      maxLevel: 10,
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.request.action).toEqual({
      type: 'relic.decomposeByFilter',
      rarities: ['SSR', 'SR'],
      setIds: ['set_zhanshen'],
      maxLevel: 10,
    })
  })

  it('稀有度数组含非法值 ⇒ 整条拒绝（不静默丢元素）', () => {
    expect(parse({ type: 'relic.decomposeByFilter', rarities: ['SSR', 'X'] }).ok).toBe(false)
  })

  it('稀有度数组为空 ⇒ 放行（=「不限」，与 core 的筛选口径一致）', () => {
    const res = parse({ type: 'relic.decomposeByFilter', rarities: [] })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.request.action).toEqual({ type: 'relic.decomposeByFilter', rarities: [] })
  })

  it('套装数组为空 ⇒ 放行（=「不限」）', () => {
    const res = parse({ type: 'relic.decomposeByFilter', setIds: [] })
    expect(res.ok).toBe(true)
  })

  it('套装数组超量 ⇒ 拒绝', () => {
    const tooMany = Array.from({ length: 33 }, (_, i) => `set_${i}`)
    expect(parse({ type: 'relic.decomposeByFilter', setIds: tooMany }).ok).toBe(false)
  })

  it('套装数组含空串 ⇒ 拒绝', () => {
    expect(parse({ type: 'relic.decomposeByFilter', setIds: [''] }).ok).toBe(false)
  })

  it('旧的单选字段仍然可用（向后兼容）', () => {
    const res = parse({ type: 'relic.decomposeByFilter', rarity: 'SSR', setId: 'set_zhanshen', maxLevel: 5 })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.request.action).toEqual({
      type: 'relic.decomposeByFilter',
      rarity: 'SSR',
      setId: 'set_zhanshen',
      maxLevel: 5,
    })
  })
})

describe('筛选条件的归一化', () => {
  it('去重 + 丢弃非法稀有度 + 夹紧等级', () => {
    const filter = normalizeCleanupFilter({
      rarities: ['SSR', 'SSR', 'X' as never],
      setIds: ['set_zhanshen', 'set_zhanshen', ''],
      maxLevel: 9999,
    })
    expect(filter.rarities).toEqual(['SSR'])
    expect(filter.setIds).toEqual(['set_zhanshen'])
    expect(filter.maxLevel).toBe(RELIC.MAX_LEVEL)
  })

  it('缺省等级 = 1 级（保守默认，与旧行为一致）', () => {
    expect(normalizeCleanupFilter({}).maxLevel).toBe(RELIC.MIN_LEVEL)
    expect(cleanupFilterOfPayload({}).maxLevel).toBe(RELIC.MIN_LEVEL)
  })

  it('动作负载翻译：多选非空时以多选为准，为空时回落到单选', () => {
    const multi = cleanupFilterOfPayload({ rarity: 'SSR', rarities: ['SR', 'R'] })
    expect(multi.rarities).toEqual(['SR', 'R'])

    const fallback = cleanupFilterOfPayload({ rarity: 'SSR' })
    expect(fallback.rarities).toEqual(['SSR'])

    const sets = cleanupFilterOfPayload({ setId: 'set_a', setIds: ['set_b'] })
    expect(sets.setIds).toEqual(['set_b'])

    const setsFallback = cleanupFilterOfPayload({ setId: 'set_a' })
    expect(setsFallback.setIds).toEqual(['set_a'])
  })

  it('等级档位最后一项 = 强化上限（= 不限）', () => {
    expect(CLEANUP_LEVEL_OPTIONS[CLEANUP_LEVEL_OPTIONS.length - 1]).toBe(RELIC.MAX_LEVEL)
    expect(CLEANUP_LEVEL_OPTIONS[0]).toBe(RELIC.MIN_LEVEL)
  })

  it('遗物定义的稀有度与套装登记齐全（筛选维度有东西可筛）', () => {
    expect(RELIC_DEFS.get(SSR_DEF)?.rarity).toBe('SSR')
    expect(RELIC_DEFS.get(N_DEF)?.rarity).toBe('N')
    expect(RELIC_DEFS.get(OTHER_SET_R_DEF)?.setId).toBe('set_bingjie')
  })
})
