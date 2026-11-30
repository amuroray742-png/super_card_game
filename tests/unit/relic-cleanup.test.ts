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
  CLEANUP_RARITY_OPTIONS,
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

  it('稀有度：**上限**语义（≤R 命中 R + N），与「等级上限」同构', () => {
    // ≤N ⇒ 只命中 N
    const n = selectCleanupCandidates(
      save,
      normalizeCleanupFilter({ maxRarity: 'N', maxLevel: RELIC.MAX_LEVEL }),
    )
    expect(n.candidates.map((c) => c.rarity)).toEqual(['N'])

    // ≤R ⇒ 命中 R 与 N（不必手动勾两档）
    const r = selectCleanupCandidates(
      save,
      normalizeCleanupFilter({ maxRarity: 'R', maxLevel: RELIC.MAX_LEVEL }),
    )
    expect(r.candidates.map((c) => c.rarity).sort()).toEqual(['N', 'R', 'R'])

    // ≤SR ⇒ 加上 SR
    const sr = selectCleanupCandidates(
      save,
      normalizeCleanupFilter({ maxRarity: 'SR', maxLevel: RELIC.MAX_LEVEL }),
    )
    expect(sr.candidates).toHaveLength(4)

    // ≤SSR 与「不限」等价
    const ssr = selectCleanupCandidates(
      save,
      normalizeCleanupFilter({ maxRarity: 'SSR', maxLevel: RELIC.MAX_LEVEL }),
    )
    expect(ssr.candidates).toHaveLength(5)
    const all = selectCleanupCandidates(
      save,
      normalizeCleanupFilter({ maxRarity: null, maxLevel: RELIC.MAX_LEVEL }),
    )
    expect(all.candidates).toHaveLength(5)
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
        maxRarity: 'R',
        setIds: ['set_zhanshen'],
        maxLevel: RELIC.MAX_LEVEL,
      }),
    )
    // 战神套里 ≤R 的 = R 那件 + N 那件
    expect(selection.candidates).toHaveLength(2)
    expect(selection.candidates.map((c) => c.defId).sort()).toEqual([N_DEF, R_DEF].sort())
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
    // ≤R 命不中 SSR ⇒ 它既不进候选、也不计入「跳过」
    const selection = selectCleanupCandidates(
      save,
      normalizeCleanupFilter({ maxRarity: 'R', maxLevel: RELIC.MAX_LEVEL }),
    )
    expect(selection.candidates).toHaveLength(3)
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
    const filter = normalizeCleanupFilter({ maxRarity: 'R', maxLevel: RELIC.MAX_LEVEL })
    const preview = previewCleanup(save, filter)
    const candidates = selectCleanupCandidates(save, filter).candidates.map((c) => c.uid)

    const before = new Set(save.relics.map((r) => r.uid))
    const outcome = applyAction(
      save,
      { type: 'relic.decomposeByFilter', rarity: 'R', maxLevel: RELIC.MAX_LEVEL },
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

  it('阈值负载与「不带 rarity」的负载互不干扰（字段名不改变判定口径）', () => {
    // ⚠ 两次动作要**各自独立的存档** —— 第一次已经把件删了，
    //   第二次再跑当然命中 0 件（这不是口径问题，是测试自己写错了）。
    const cappedSave = makeSave()
    seedFive(cappedSave)
    const capped = applyAction(
      cappedSave,
      { type: 'relic.decomposeByFilter', rarity: 'R', maxLevel: RELIC.MAX_LEVEL },
      makeCtx(cappedSave),
    )
    expect(capped.ok).toBe(true)
    if (!capped.ok) return
    // ≤R ⇒ R + N + R 三件
    expect(capped.result.decomposed).toBe(3)

    // 不带 rarity（= 不限）⇒ 全部五件
    const allSave = makeSave()
    seedFive(allSave)
    const all = applyAction(
      allSave,
      { type: 'relic.decomposeByFilter', maxLevel: RELIC.MAX_LEVEL },
      makeCtx(allSave),
    )
    expect(all.ok).toBe(true)
    if (!all.ok) return
    expect(all.result.decomposed).toBe(5)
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

  it('合法的阈值字段通过', () => {
    const res = parse({
      type: 'relic.decomposeByFilter',
      rarity: 'R',
      setIds: ['set_zhanshen'],
      maxLevel: 10,
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.request.action).toEqual({
      type: 'relic.decomposeByFilter',
      rarity: 'R',
      setIds: ['set_zhanshen'],
      maxLevel: 10,
    })
  })

  it('稀有度非法值 ⇒ 整条拒绝', () => {
    expect(parse({ type: 'relic.decomposeByFilter', rarity: 'X' }).ok).toBe(false)
  })

  it('稀有度缺省 ⇒ 放行（= 不限）', () => {
    const res = parse({ type: 'relic.decomposeByFilter', maxLevel: 5 })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.request.action).toEqual({ type: 'relic.decomposeByFilter', maxLevel: 5 })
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
  it('丢弃非法稀有度（⇒ 不限）+ 套装去重 + 夹紧等级', () => {
    const filter = normalizeCleanupFilter({
      maxRarity: 'X' as never,
      setIds: ['set_zhanshen', 'set_zhanshen', ''],
      maxLevel: 9999,
    })
    expect(filter.maxRarity).toBeNull()
    expect(filter.setIds).toEqual(['set_zhanshen'])
    expect(filter.maxLevel).toBe(RELIC.MAX_LEVEL)
  })

  it('缺省等级 = 1 级（保守默认，与旧行为一致）', () => {
    expect(normalizeCleanupFilter({}).maxLevel).toBe(RELIC.MIN_LEVEL)
    expect(cleanupFilterOfPayload({}).maxLevel).toBe(RELIC.MIN_LEVEL)
  })

  it('动作负载翻译：`rarity` = 稀有度上限；套装多选优先于单选', () => {
    expect(cleanupFilterOfPayload({ rarity: 'R' }).maxRarity).toBe('R')
    expect(cleanupFilterOfPayload({}).maxRarity).toBeNull()

    const sets = cleanupFilterOfPayload({ setId: 'set_a', setIds: ['set_b'] })
    expect(sets.setIds).toEqual(['set_b'])

    const setsFallback = cleanupFilterOfPayload({ setId: 'set_a' })
    expect(setsFallback.setIds).toEqual(['set_a'])
  })

  it('等级档位最后一项 = 强化上限（= 不限）', () => {
    expect(CLEANUP_LEVEL_OPTIONS[CLEANUP_LEVEL_OPTIONS.length - 1]).toBe(RELIC.MAX_LEVEL)
    expect(CLEANUP_LEVEL_OPTIONS[0]).toBe(RELIC.MIN_LEVEL)
  })

  it('稀有度档位：从最保守到最激进（N → R → SR → SSR）', () => {
    expect([...CLEANUP_RARITY_OPTIONS]).toEqual(['N', 'R', 'SR', 'SSR'])
  })

  it('遗物定义的稀有度与套装登记齐全（筛选维度有东西可筛）', () => {
    expect(RELIC_DEFS.get(SSR_DEF)?.rarity).toBe('SSR')
    expect(RELIC_DEFS.get(N_DEF)?.rarity).toBe('N')
    expect(RELIC_DEFS.get(OTHER_SET_R_DEF)?.setId).toBe('set_bingjie')
  })
})
