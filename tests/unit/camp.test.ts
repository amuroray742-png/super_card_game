import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { campBuildingArt, campCityArt, campDecorLayer } from '../../src/core/config/art.ts'
import { CAMP_BUILDINGS, CAMP_BUILDING_INDEX, CAMP_ORDER_INDEX, CAMP_STORIES } from '../../src/core/config/camp.ts'
import { CAMP } from '../../src/core/config/economy.ts'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { STAGES_PER_CHAPTER } from '../../src/core/config/stages.ts'
import type { SaveData } from '../../src/core/model/types.ts'
import { Rng } from '../../src/core/rng.ts'
import { validateImportedSave } from '../../src/core/save/import-validation.ts'
import { exportSave } from '../../src/core/save/serialize.ts'
import { createNewSave, migrate, normalizeSave } from '../../src/core/save/schema.ts'
import { applyAction, type ActionContext, type GameAction } from '../../src/core/systems/actions.ts'
import {
  autoCampPosts,
  campAlert,
  campCityLook,
  campCityProgress,
  campMatch,
  campPerDay,
  campPosts,
  campReady,
  campUpgradeCost,
  deliverableOrders,
  freeWork,
  ordersNeed,
  rollCamp,
  suggestJobs,
  validCampPosts,
} from '../../src/core/systems/camp.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { chapterDailyExp } from '../../src/core/systems/camp.ts'
import { MONDAY, simulateCamp } from '../../tools/balance/camp-sim.ts'
import { markTutorialDone } from './helpers.ts'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

function setup(open = true) {
  const save = createNewSave(MONDAY, 1)
  save.campaign.clearedStage = STAGES_PER_CHAPTER
  save.player.silver = 1e9
  for (const h of HEROES.slice(0, 20)) save.heroes[h.id] = createHeroState(h.id, MONDAY)
  markTutorialDone(save)
  const rng = new Rng(3)
  const ctx: ActionContext = { now: MONDAY, rng, randomSeed: () => rng.nextSeed() }
  const act = (action: GameAction) => applyAction(save, action as never, ctx)
  if (open) expect(act({ type: 'camp.open' }).ok).toBe(true)
  return { save, ctx, act }
}

const fill = (save: SaveData, n = 10_000) => {
  save.camp.goods = { campGrain: n, campWood: n, campRation: n, campHotMeal: n }
}

describe('开放', () => {
  it('通关第 1 章前拒绝，开放后给起始物资和第一批委托，不能重复开放', () => {
    const { save, act } = setup(false)
    save.campaign.clearedStage = STAGES_PER_CHAPTER - 1
    expect(act({ type: 'camp.open' })).toMatchObject({ ok: false, code: 'CAMP_LOCKED' })
    expect(act({ type: 'camp.collect' })).toMatchObject({ ok: false, code: 'CAMP_LOCKED' })
    save.campaign.clearedStage = STAGES_PER_CHAPTER
    expect(act({ type: 'camp.open' }).ok).toBe(true)
    expect(save.camp.goods).toEqual(CAMP.START_GOODS)
    expect(save.camp.orders).toHaveLength(CAMP.ORDERS_PER_DAY)
    const before = structuredClone(save.camp)
    expect(act({ type: 'camp.open' }).ok).toBe(false)
    expect(save.camp).toEqual(before)
  })
})

describe('生产', () => {
  const farm = CAMP_BUILDING_INDEX.get('farm')!
  const kitchen = CAMP_BUILDING_INDEX.get('kitchen')!

  it('分批推进与一次推进逐位相同，收取次数不影响总量', () => {
    const { save } = setup()
    save.camp.buildings.farm.posts[0] = 'libing'
    save.camp.buildings.kitchen.queue = [{ recipeId: 'campRation', count: 9 }, { recipeId: 'campHotMeal', count: 4 }]
    const once = structuredClone(save.camp)
    const many = structuredClone(save.camp)
    rollCamp(once, MONDAY + 13 * HOUR + 17)
    for (let t = MONDAY; t < MONDAY + 13 * HOUR; t += 1_234_567) rollCamp(many, t)
    rollCamp(many, MONDAY + 13 * HOUR + 17)
    expect(many).toEqual(once)

    const a = setup()
    const b = setup()
    a.ctx.now = b.ctx.now = MONDAY + DAY
    a.act({ type: 'camp.collect' })
    for (let h = 1; h <= 24; h++) {
      b.ctx.now = MONDAY + h * HOUR
      b.act({ type: 'camp.collect' })
    }
    expect(b.save.camp.goods).toEqual(a.save.camp.goods)
  })

  it('最多累计 24 小时，满了保留，收取后继续', () => {
    const { save, act, ctx } = setup()
    ctx.now = MONDAY + 90 * DAY
    act({ type: 'camp.collect' })
    expect(save.camp.goods.campGrain).toBe(CAMP.START_GOODS.campGrain + farm.perDay)
    ctx.now += DAY / 2
    act({ type: 'camp.collect' })
    expect(save.camp.goods.campGrain).toBe(CAMP.START_GOODS.campGrain + farm.perDay * 1.5)
  })

  it('改派驻或升级只影响之后的产量，长期离线不丢精度', () => {
    const { save, act, ctx } = setup()
    ctx.now = MONDAY + DAY / 2
    const posts = campPosts(save.camp)
    posts.farm[0] = Object.keys(save.heroes).find((id) => campMatch(id, farm) === 'main')!
    expect(act({ type: 'camp.assign', posts }).ok).toBe(true)
    ctx.now = MONDAY + DAY
    act({ type: 'camp.collect' })
    expect(save.camp.goods.campGrain).toBe(CAMP.START_GOODS.campGrain + farm.perDay / 2 + farm.perDay / 2 * 1.3)

    const state = save.camp.buildings.farm
    state.level = CAMP.MAX_LEVEL
    rollCamp(save.camp, ctx.now + 3650 * DAY)
    expect(Number.isSafeInteger(state.progress)).toBe(true)
  })

  it('加工一次最多排满 24 小时，派驻加成加在成品数量上', () => {
    const { save, act, ctx } = setup()
    fill(save)
    const craft = (count: number) => act({ type: 'camp.craft', buildingId: 'kitchen', jobs: [{ recipeId: 'campRation', count }] })
    expect(craft(kitchen.perDay + 1).ok).toBe(false)
    expect(craft(kitchen.perDay).ok).toBe(true)
    expect(craft(1).ok).toBe(false)
    expect(freeWork(kitchen, save.camp.buildings.kitchen)).toBe(0)
    const posts = campPosts(save.camp)
    posts.kitchen[0] = HEROES.slice(0, 20).find((h) => campMatch(h.id, kitchen) === 'main')?.id ?? 'libai'
    const bonus = CAMP.POST_BONUS_PCT[campMatch(posts.kitchen[0]!, kitchen)]
    act({ type: 'camp.assign', posts })
    ctx.now += DAY
    rollCamp(save.camp, ctx.now)
    expect(save.camp.buildings.kitchen.queue).toEqual([])
    expect(campReady(kitchen, save.camp.buildings.kitchen)).toEqual({ campRation: kitchen.perDay * (100 + bonus) / 100 })
  })

  it('撤下加工退回原料，正在做的那一份留下', () => {
    const { save, act, ctx } = setup()
    fill(save, 200)
    act({ type: 'camp.craft', buildingId: 'kitchen', jobs: [{ recipeId: 'campRation', count: 10 }] })
    ctx.now += HOUR
    const out = act({ type: 'camp.clearQueue', buildingId: 'kitchen' })
    expect(out).toMatchObject({ ok: true, result: { campGrain: 24, campWood: 8 } })
    expect(save.camp.buildings.kitchen.queue).toEqual([{ recipeId: 'campRation', count: 1 }])
    expect(act({ type: 'camp.clearQueue', buildingId: 'kitchen' }).ok).toBe(false)
  })

  it('按委托安排：先留出委托直接要的原料，结果总能提交', () => {
    const { save, act } = setup()
    for (const goods of [30, 60, 150, 1000]) {
      save.camp.goods = { campGrain: goods, campWood: goods, campRation: 0, campHotMeal: 0 }
      save.camp.buildings.kitchen.queue = []
      const jobs = suggestJobs(save.camp, 'kitchen')
      if (jobs.length === 0) continue
      const need = ordersNeed(save.camp, save.camp.orders.map((o) => o.id))
      expect(act({ type: 'camp.craft', buildingId: 'kitchen', jobs }).ok).toBe(true)
      expect(save.camp.goods.campGrain).toBeGreaterThanOrEqual(Math.min(goods, need.campGrain ?? 0))
    }
  })
})

describe('委托', () => {
  it('每天增加，最多积压 12 份且互不重复，离开多久都不减少', () => {
    const { save } = setup()
    for (const [days, want] of [[1, 8], [2, 12], [400, 12]] as const) {
      rollCamp(save.camp, MONDAY + days * DAY)
      expect(save.camp.orders).toHaveLength(want)
      expect(new Set(save.camp.orders.map((o) => o.templateId)).size).toBe(want)
    }
  })

  it('时钟回拨不会多发委托、更换次数和周额度', () => {
    const { save } = setup()
    rollCamp(save.camp, MONDAY + 8 * DAY)
    save.camp.weekDelivered = 20
    save.camp.swapsUsed = 2
    save.camp.orders = []
    rollCamp(save.camp, MONDAY)
    rollCamp(save.camp, MONDAY + 8 * DAY)
    expect(save.camp).toMatchObject({ weekDelivered: 20, swapsUsed: 2, orders: [] })
  })

  it('交付是原子的：重复提交、物资不足都不改存档，同一份写两次只算一份', () => {
    const { save, act } = setup()
    fill(save)
    const crystals = save.player.crystals
    const id = save.camp.orders[0].id
    expect(act({ type: 'camp.deliver', orderIds: [id, id] }).ok).toBe(true)
    expect(save.player.crystals).toBe(crystals + CAMP.ORDER_CRYSTALS)
    save.camp.goods.campGrain = save.camp.goods.campWood = save.camp.goods.campRation = save.camp.goods.campHotMeal = 0
    const before = structuredClone(save)
    expect(act({ type: 'camp.deliver', orderIds: [id] }).ok).toBe(false)
    expect(act({ type: 'camp.deliver', orderIds: [save.camp.orders[0].id] }).ok).toBe(false)
    expect(save).toEqual(before)
  })

  it('每周前 20 份给结晶，之后给银两，手册每天只有前几份有，周一零点重置', () => {
    const { save, act, ctx } = setup()
    fill(save, 1e6)
    const start = save.player.crystals
    const deliverAll = () => {
      const out = act({ type: 'camp.deliver', orderIds: save.camp.orders.map((o) => o.id) })
      return out.ok ? (out.result as { silver?: number; items?: Record<string, number> }) : {}
    }
    rollCamp(save.camp, ctx.now = MONDAY + 2 * DAY)
    deliverAll()
    rollCamp(save.camp, ctx.now = MONDAY + 5 * DAY)
    const extra = deliverAll()
    expect(save.player.crystals - start).toBe(700)
    expect(extra.silver).toBeGreaterThan(0)
    expect(Object.keys(extra.items ?? {}).length).toBeGreaterThan(0)
    rollCamp(save.camp, ctx.now = MONDAY + 5 * DAY + HOUR)
    save.camp.orders = [{ id: 9001, templateId: 'porridge' }]
    expect(deliverAll().items).toBeUndefined()
    // 北京时间周日 23:59 仍是本周，下一分钟进入新的一周
    const nextMonday = MONDAY - 9 * HOUR + 7 * DAY
    save.camp.orders = [{ id: 9002, templateId: 'porridge' }]
    ctx.now = nextMonday - 60_000
    act({ type: 'camp.deliver', orderIds: [9002] })
    expect(save.player.crystals - start).toBe(700)
    save.camp.orders = [{ id: 9003, templateId: 'porridge' }]
    ctx.now = nextMonday
    act({ type: 'camp.deliver', orderIds: [9003] })
    expect(save.player.crystals - start).toBe(735)
  })

  it('每天能换两份，换来的不与现有委托重复', () => {
    const { save, act } = setup()
    for (let i = 0; i < CAMP.SWAPS_PER_DAY; i++) {
      const old = save.camp.orders[0]
      expect(act({ type: 'camp.swapOrder', orderId: old.id }).ok).toBe(true)
      expect(save.camp.orders[0].templateId).not.toBe(old.templateId)
      expect(new Set(save.camp.orders.map((o) => o.templateId)).size).toBe(4)
    }
    expect(act({ type: 'camp.swapOrder', orderId: save.camp.orders[0].id }).ok).toBe(false)
  })

  it('可交付列表的合计不会超过现有物资', () => {
    const { save } = setup()
    rollCamp(save.camp, MONDAY + 5 * DAY)
    save.camp.goods = { campGrain: 40, campWood: 30, campRation: 9, campHotMeal: 4 }
    const need = ordersNeed(save.camp, deliverableOrders(save.camp))
    for (const [id, n] of Object.entries(need)) expect(n).toBeLessThanOrEqual(save.camp.goods[id as 'campGrain'])
    expect(CAMP_ORDER_INDEX.size).toBeGreaterThan(CAMP.ORDER_BACKLOG)
  })
})

describe('派驻与升级', () => {
  it('一键派驻合法、优先对口，并先用没有出战的队员', () => {
    const { save, act } = setup()
    for (const b of CAMP_BUILDINGS) save.camp.buildings[b.id].level = CAMP.MAX_LEVEL
    const posts = autoCampPosts(save)
    expect(validCampPosts(save, posts)).toBe(true)
    expect(Object.values(posts).flat()).not.toContain(null)
    const farm = CAMP_BUILDING_INDEX.get('farm')!
    const farmers = Object.keys(save.heroes).filter((id) => campMatch(id, farm) === 'main')
    save.team.slots = [farmers[0], null, null, null, null, null]
    if (farmers.length > 3) expect(autoCampPosts(save).farm).not.toContain(farmers[0])
    expect(act({ type: 'camp.assign', posts }).ok).toBe(true)
    expect(save.team.slots[0]).toBe(farmers[0])
  })

  it('拒绝未开放的岗位、未入队和重复的队员', () => {
    const { save, act } = setup()
    const [a, b] = Object.keys(save.heroes)
    const bad: [number, string][][] = [[[1, a]], [[0, 'nobody']], [[0, '__proto__']]]
    for (const row of bad) {
      const posts = campPosts(save.camp)
      for (const [slot, id] of row) posts.farm[slot] = id
      expect(act({ type: 'camp.assign', posts }).ok).toBe(false)
    }
    const twice = campPosts(save.camp)
    twice.farm[0] = twice.woodlot[0] = b
    expect(act({ type: 'camp.assign', posts: twice }).ok).toBe(false)
  })

  it('升级扣物资和银两，满级后拒绝', () => {
    const { save, act } = setup()
    fill(save, 1e6)
    const cost = campUpgradeCost(save, 'farm')!
    const silver = save.player.silver
    const before = campPerDay(CAMP_BUILDING_INDEX.get('farm')!, save.camp.buildings.farm)
    expect(act({ type: 'camp.upgrade', buildingId: 'farm' })).toMatchObject({ ok: true, result: { level: 2 } })
    expect(save.player.silver).toBe(silver - cost.silver)
    expect(save.camp.goods.campGrain).toBe(1e6 - cost.goods.campGrain!)
    expect(campPerDay(CAMP_BUILDING_INDEX.get('farm')!, save.camp.buildings.farm)).toBeGreaterThan(before)
    save.camp.buildings.farm.level = CAMP.MAX_LEVEL
    expect(act({ type: 'camp.upgrade', buildingId: 'farm' }).ok).toBe(false)
    save.player.silver = 0
    expect(act({ type: 'camp.upgrade', buildingId: 'woodlot' }).ok).toBe(false)
  })
})

describe('剧情与存续', () => {
  it('剧情委托只做一次，不给结晶', () => {
    const { save, act } = setup()
    fill(save)
    const crystals = save.player.crystals
    const story = CAMP_STORIES[0]
    expect(act({ type: 'camp.story', storyId: story.id }).ok).toBe(true)
    expect(save.camp.stories).toEqual([story.id])
    expect(save.player.crystals).toBe(crystals)
    expect(act({ type: 'camp.story', storyId: story.id }).ok).toBe(false)
  })

  it('队伍重整后营地不变', () => {
    const { save, act } = setup()
    fill(save)
    save.campaign.clearedStage = 310
    Object.values(save.heroes)[0].level = 240
    const before = structuredClone(save.camp)
    expect(act({ type: 'rebirth.do' }).ok).toBe(true)
    expect(save.camp).toEqual(before)
  })

  it('教学在首次交付后完成', () => {
    const { save, act } = setup()
    save.tutorial.modules.camp = { started: false, done: false }
    fill(save)
    act({ type: 'camp.collect' })
    expect(save.tutorial.modules.camp?.done).toBe(false)
    act({ type: 'camp.deliver', orderIds: [save.camp.orders[0].id] })
    expect(save.tutorial.modules.camp?.done).toBe(true)
  })

  it('红点：刚开放、原料攒了一阵、委托能交时亮，平时不亮', () => {
    const { save } = setup(false)
    expect(campAlert(save)).toBe(true)
    const open = setup().save
    fill(open, 0)
    expect(campAlert(open)).toBe(false)
    rollCamp(open.camp, MONDAY + HOUR)
    expect(campAlert(open)).toBe(false)
    rollCamp(open.camp, MONDAY + CAMP.ALERT_HOURS * HOUR)
    expect(campAlert(open)).toBe(true)
    save.campaign.clearedStage = 0
    expect(campAlert(save)).toBe(false)
  })
})

describe('存档', () => {
  it('旧档升级后未开放，坏数据逐项兜底', () => {
    const old = JSON.parse(JSON.stringify(setup(false).save))
    delete old.camp
    old.version = 15
    expect(migrate(normalizeSave(old)).camp.openedAt).toBe(0)

    const { save } = setup()
    const bad = JSON.parse(JSON.stringify(save))
    bad.camp.goods.campGrain = -5
    bad.camp.buildings.farm = { level: 99, posts: ['nobody', 'x'], queue: 'x' }
    bad.camp.buildings.kitchen.queue = [{ recipeId: 'gold', count: 9 }]
    bad.camp.orders.push({ id: 77, templateId: 'gone' })
    const fixed = normalizeSave(bad).camp
    expect(fixed.goods.campGrain).toBe(0)
    expect(fixed.buildings.farm).toMatchObject({ level: CAMP.MAX_LEVEL, posts: [null, null, null] })
    expect(fixed.buildings.kitchen.queue).toEqual([])
    expect(fixed.orders).toHaveLength(4)
  })

  it('导入保留等级、物资和派驻，不采信周额度与累计产出', () => {
    const { save } = setup()
    save.camp.buildings.farm.level = 5
    save.camp.buildings.farm.posts[0] = 'libai'
    save.camp.weekDelivered = 0
    save.camp.delivered = 999
    save.camp.orderSeq = 50
    save.camp.buildings.farm.filledMs = 1
    const now = MONDAY + 3 * DAY
    const camp = validateImportedSave(exportSave(save), now, () => 42).camp
    expect(camp.buildings.farm).toMatchObject({ level: 5, measuredAt: now, progress: 0, filledMs: 0 })
    expect(camp.buildings.farm.posts[0]).toBe('libai')
    expect(camp).toMatchObject({ delivered: 0, seed: 42, orderSeq: CAMP.ORDERS_PER_DAY })
    for (const mutate of [
      (c: SaveData['camp']) => { c.buildings.farm.level = 11 },
      (c: SaveData['camp']) => { c.goods.campWood = -1 },
    ]) {
      const raw = structuredClone(save)
      mutate(raw.camp)
      expect(() => validateImportedSave(exportSave(raw), now, () => 42)).toThrow()
    }
    const early = structuredClone(save)
    early.campaign.clearedStage = 3
    expect(() => validateImportedSave(exportSave(early), now, () => 42)).toThrow()
  })
})

describe('节奏目标', () => {
  const base = { days: 56, chapter: 1, weekdays: EVERY_DAY, staffed: true, upgrade: true }

  it('一周隔天上线 4 次，只靠 1 级基础产量也能交满 20 份', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = simulateCamp({ ...base, weekdays: [0, 2, 4, 6], staffed: false, upgrade: false, seed })
      expect(r.crystals.every((n) => n === 700), `种子 ${seed}：${r.crystals.join(' ')}`).toBe(true)
    }
  })

  it('前三天每天至少能升一级，每周结晶不超过 700', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = simulateCamp({ ...base, seed })
      expect(Math.min(...r.upgrades.slice(0, 3)), `种子 ${seed}`).toBeGreaterThanOrEqual(1)
      expect(Math.max(...r.crystals)).toBeLessThanOrEqual(700)
    }
  })

  it('超额委托的手册经验不超过当日挂机的 5%', () => {
    for (let chapter = 1; chapter <= 10; chapter++) {
      expect(simulateCamp({ ...base, days: 21, chapter }).maxDailyExp).toBeLessThanOrEqual(chapterDailyExp(chapter) * 0.05)
    }
  })
})

describe('山城外观', () => {
  it('看平均等级换档，进度从 0 到 100', () => {
    const { camp } = setup().save
    const set = (...levels: number[]) => CAMP_BUILDINGS.forEach((b, i) => { camp.buildings[b.id].level = levels[i] })
    set(1, 1, 1)
    expect([campCityLook(camp), campCityProgress(camp)]).toEqual([1, { pct: 0, toNext: 9 }])
    set(3, 4, 4)
    expect([campCityLook(camp), campCityProgress(camp).toNext]).toEqual([1, 1])
    set(10, 1, 1)
    expect(campCityLook(camp)).toBe(2)
    set(8, 8, 8)
    expect([campCityLook(camp), campCityProgress(camp).toNext]).toEqual([3, 0])
    set(CAMP.MAX_LEVEL, CAMP.MAX_LEVEL, CAMP.MAX_LEVEL)
    expect(campCityProgress(camp).pct).toBe(100)
  })

  it('每一档外观的图层都已发布', () => {
    for (let look = 1; look <= CAMP.LOOK_LEVELS.length; look++) {
      for (const path of [campCityArt(look), ...CAMP_BUILDINGS.map((b) => campBuildingArt(b.id, look))]) {
        expect(existsSync(`public${path}`), path).toBe(true)
      }
    }
    for (const s of CAMP_STORIES) expect(existsSync(`public${campDecorLayer(s.decor.id)}`)).toBe(true)
  })
})
