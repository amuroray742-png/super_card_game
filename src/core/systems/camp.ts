/**
 * 营地经营的规则（纯函数，两端共用）。
 *
 * 生产、委托刷新和周额度都由「现在几点」推出来，没有定时任务：
 * `rollCamp` 把状态推进到当前时刻，分多次推进与一次推进的结果相同。
 * 服务端在每个营地动作前调用它，客户端对镜像副本调用同一个函数来显示进度。
 */
import {
  CAMP_BUILDINGS,
  CAMP_BUILDING_INDEX,
  CAMP_GOOD_IDS,
  CAMP_ORDERS,
  CAMP_ORDER_INDEX,
  CAMP_RECIPES,
  CAMP_RECIPE_INDEX,
  CAMP_STORIES,
  CAMP_STORY_INDEX,
  HERO_CAMP_SKILLS,
  type CampBuildingDef,
  type CampGoods,
  type CampStoryDef,
} from '../config/camp.ts'
import { CAMP, DROP_TABLES, EXP_BOOK, IDLE, STAGE, type DropTableDef } from '../config/economy.ts'
import { HERO_INDEX } from '../config/heroes/index.ts'
import { STAGES_PER_CHAPTER } from '../config/stages.ts'
import type { CampBuildingId, CampBuildingState, CampGoodId, CampState, RewardBundle, SaveData } from '../model/types.ts'
import { Rng, hashSeed } from '../rng.ts'
import { dayIndex, weekIndex } from '../time.ts'
import { computeOfflineEfficiency } from './idle.ts'

const DAY_MS = 86_400_000
const STORE_MS = CAMP.STORE_HOURS * 3_600_000
/**
 * 一份产物或一个工时对应的进度。
 * 进度 = 毫秒 × 每天产量 × 等级百分比 × 派驻百分比，全程整数，分批结算不会丢零头。
 */
const UNIT = DAY_MS * 100 * 100

const POST_COUNT = CAMP.POST_LEVELS.length

export type CampPosts = Record<CampBuildingId, (string | null)[]>

// ─────────────────────────── 建立与兜底 ───────────────────────────

function newBuilding(now: number): CampBuildingState {
  return {
    level: 1,
    posts: Array.from({ length: POST_COUNT }, () => null),
    measuredAt: now,
    progress: 0,
    filledMs: 0,
    queue: [],
    ready: {},
  }
}

export function emptyCamp(): CampState {
  return {
    openedAt: 0,
    seed: 0,
    goods: Object.fromEntries(CAMP_GOOD_IDS.map((id) => [id, 0])) as Record<CampGoodId, number>,
    buildings: Object.fromEntries(CAMP_BUILDINGS.map((b) => [b.id, newBuilding(0)])) as Record<CampBuildingId, CampBuildingState>,
    orders: [],
    orderSeq: 0,
    day: 0,
    swapsUsed: 0,
    extraToday: 0,
    week: 0,
    weekDelivered: 0,
    delivered: 0,
    stories: [],
  }
}

function count(v: unknown, max = Number.MAX_SAFE_INTEGER): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0
}

/** 逐字段兜底：缺字段补默认值，配置里已不存在的 id 丢弃 */
export function normalizeCamp(raw: unknown, ownedHeroes: Record<string, unknown>): CampState {
  const camp = emptyCamp()
  if (!raw || typeof raw !== 'object') return camp
  const r = raw as Partial<CampState>
  for (const key of ['openedAt', 'seed', 'orderSeq', 'day', 'swapsUsed', 'extraToday', 'week', 'weekDelivered', 'delivered'] as const) {
    camp[key] = count(r[key])
  }
  for (const id of CAMP_GOOD_IDS) camp.goods[id] = count(r.goods?.[id])

  const seen = new Set<string>()
  for (const def of CAMP_BUILDINGS) {
    const from = r.buildings?.[def.id]
    const to = camp.buildings[def.id]
    // 后续版本新增的建筑从开放时刻起算，首次结算会按累计上限封顶
    if (!from || typeof from !== 'object') {
      to.measuredAt = camp.openedAt
      continue
    }
    to.level = Math.max(1, count(from.level, CAMP.MAX_LEVEL))
    to.measuredAt = count(from.measuredAt)
    to.progress = count(from.progress)
    to.filledMs = count(from.filledMs, STORE_MS)
    to.posts = to.posts.map((_, i) => {
      const heroId = from.posts?.[i]
      if (i >= postCount(to.level) || !heroId || seen.has(heroId) || !Object.hasOwn(ownedHeroes, heroId)) return null
      seen.add(heroId)
      return heroId
    })
    if (def.kind === 'workshop') {
      to.queue = (Array.isArray(from.queue) ? from.queue : [])
        .filter((job) => CAMP_RECIPE_INDEX.get(job?.recipeId)?.buildingId === def.id && count(job.count) > 0)
        .map((job) => ({ recipeId: job.recipeId, count: count(job.count) }))
      for (const recipe of recipesOf(def.id)) {
        const n = count(from.ready?.[recipe.id])
        if (n > 0) to.ready[recipe.id] = n
      }
    }
  }

  const ids = new Set<number>()
  for (const order of Array.isArray(r.orders) ? r.orders : []) {
    if (!CAMP_ORDER_INDEX.has(order?.templateId) || !Number.isSafeInteger(order.id) || ids.has(order.id)) continue
    ids.add(order.id)
    camp.orders.push({ id: order.id, templateId: order.templateId })
  }
  camp.stories = [...new Set(Array.isArray(r.stories) ? r.stories : [])].filter((id) => CAMP_STORY_INDEX.has(id))
  return camp
}

/** 是否已满足开放条件 */
export function campUnlocked(save: SaveData): boolean {
  return save.campaign.clearedStage >= CAMP.UNLOCK_CHAPTER * STAGES_PER_CHAPTER
}

export function openCamp(camp: CampState, now: number, seed: number): void {
  camp.openedAt = now
  camp.seed = seed
  for (const id of CAMP_GOOD_IDS) camp.goods[id] = CAMP.START_GOODS[id]
  for (const def of CAMP_BUILDINGS) camp.buildings[def.id] = newBuilding(now)
  startPeriods(camp, now)
}

/** 从现在起重新计日、计周，并给出第一批委托 */
function startPeriods(camp: CampState, now: number): void {
  camp.week = weekIndex(now)
  camp.weekDelivered = 0
  camp.day = dayIndex(now)
  camp.swapsUsed = 0
  camp.extraToday = 0
  camp.orders = []
  addOrders(camp, CAMP.ORDERS_PER_DAY)
}

/** 导入存档用：保留等级、物资、派驻和剧情，产出、委托和额度不采信导入值 */
export function rebaseCamp(camp: CampState, now: number, seed: number): void {
  if (camp.openedAt === 0) return
  camp.openedAt = now
  camp.seed = seed
  camp.orderSeq = 0
  camp.delivered = 0
  for (const def of CAMP_BUILDINGS) {
    const { level, posts } = camp.buildings[def.id]
    camp.buildings[def.id] = { ...newBuilding(now), level, posts }
  }
  startPeriods(camp, now)
}

// ─────────────────────────── 生产 ───────────────────────────

/** 当前等级开放的岗位数 */
export function postCount(level: number): number {
  return CAMP.POST_LEVELS.filter((need) => level >= need).length
}

/** 当前等级的外观档位，从 1 起 */
export function campLook(level: number): number {
  return CAMP.LOOK_LEVELS.filter((need) => level >= need).length
}

const totalLevel = (camp: CampState) => CAMP_BUILDINGS.reduce((sum, { id }) => sum + camp.buildings[id].level, 0)

/** 山城与石环的外观档位，看全部建筑的平均等级 */
export function campCityLook(camp: CampState): number {
  return campLook(Math.floor(totalLevel(camp) / CAMP_BUILDINGS.length))
}

/** 石环修复进度（百分比）。`toNext` 是山城换下一档外观还差的总等级，已是最高档时为 0 */
export function campCityProgress(camp: CampState): { pct: number; toNext: number } {
  const n = CAMP_BUILDINGS.length
  const total = totalLevel(camp)
  const next = CAMP.LOOK_LEVELS[campCityLook(camp)]
  return { pct: Math.floor((total - n) / (n * (CAMP.MAX_LEVEL - 1)) * 100), toNext: next ? next * n - total : 0 }
}

export type CampMatch = 'main' | 'sub' | 'other'

/** 这名队员的专长与建筑是否对口 */
export function campMatch(heroId: string, def: CampBuildingDef): CampMatch {
  const [main, sub] = HERO_CAMP_SKILLS[heroId] ?? []
  if (main && def.skills.includes(main)) return 'main'
  if (sub && def.skills.includes(sub)) return 'sub'
  return 'other'
}

/** 派驻加成合计（百分比） */
export function campBonusPct(def: CampBuildingDef, posts: readonly (string | null)[]): number {
  return posts.reduce((sum, id) => sum + (id ? CAMP.POST_BONUS_PCT[campMatch(id, def)] : 0), 0)
}

function levelPct(level: number): number {
  return 100 + CAMP.LEVEL_OUTPUT_PCT * (level - 1)
}

/** 每天产量（原料）或每天工时（加工），原料已含派驻加成 */
export function campPerDay(def: CampBuildingDef, state: CampBuildingState): number {
  const base = def.perDay * levelPct(state.level) / 100
  return def.kind === 'raw' ? base * (100 + campBonusPct(def, state.posts)) / 100 : base
}

export function recipesOf(buildingId: CampBuildingId) {
  return CAMP_RECIPES.filter((r) => r.buildingId === buildingId)
}

function settleBuilding(def: CampBuildingDef, state: CampBuildingState, now: number): void {
  const elapsed = Math.max(0, now - state.measuredAt)
  state.measuredAt = Math.max(state.measuredAt, now)
  const bonus = 100 + campBonusPct(def, state.posts)
  if (def.kind === 'raw') {
    const ms = Math.min(elapsed, STORE_MS - state.filledMs)
    state.filledMs += ms
    state.progress += ms * def.perDay * levelPct(state.level) * bonus
    return
  }
  if (state.queue.length === 0) return
  // 队列最长一天，离线再久也以做完为限
  const need = state.queue.reduce((sum, job) => sum + job.count * CAMP_RECIPE_INDEX.get(job.recipeId)!.work, 0) * UNIT
  state.progress = Math.min(need, state.progress + elapsed * def.perDay * levelPct(state.level) * 100)
  while (state.queue.length > 0) {
    const job = state.queue[0]
    const unit = CAMP_RECIPE_INDEX.get(job.recipeId)!.work * UNIT
    const done = Math.min(job.count, Math.floor(state.progress / unit))
    if (done === 0) break
    state.progress -= done * unit
    state.ready[job.recipeId] = (state.ready[job.recipeId] ?? 0) + done * bonus
    job.count -= done
    if (job.count === 0) state.queue.shift()
  }
  if (state.queue.length === 0) state.progress = 0
}

/** 建筑里现在可收的物资 */
export function campReady(def: CampBuildingDef, state: CampBuildingState): CampGoods {
  const out: CampGoods = {}
  if (def.kind === 'raw') {
    const n = Math.floor(state.progress / UNIT)
    if (n > 0) out[def.good] = n
    return out
  }
  for (const recipe of recipesOf(def.id)) {
    const n = Math.floor((state.ready[recipe.id] ?? 0) / 100)
    if (n > 0) out[recipe.id] = n
  }
  return out
}

function addGoods(goods: CampGoods, more: CampGoods, times = 1): void {
  for (const id of CAMP_GOOD_IDS) {
    if (more[id]) goods[id] = (goods[id] ?? 0) + more[id] * times
  }
}

export function hasGoods(goods: CampGoods, need: CampGoods): boolean {
  return CAMP_GOOD_IDS.every((id) => (goods[id] ?? 0) >= (need[id] ?? 0))
}

/** 全部收取，不足一份的零头留在建筑里 */
export function collectCamp(camp: CampState): CampGoods {
  const got: CampGoods = {}
  for (const def of CAMP_BUILDINGS) {
    const state = camp.buildings[def.id]
    const ready = campReady(def, state)
    if (Object.keys(ready).length === 0) continue
    addGoods(got, ready)
    if (def.kind === 'raw') {
      state.progress %= UNIT
      state.filledMs = 0
    } else {
      for (const recipe of recipesOf(def.id)) {
        if (state.ready[recipe.id]) state.ready[recipe.id]! %= 100
      }
    }
  }
  addGoods(camp.goods, got)
  return got
}

// ─────────────────────────── 加工 ───────────────────────────

export interface CampJob {
  recipeId: CampGoodId
  count: number
}

/** 还能排进多少工时：队列合计不超过一天 */
export function freeWork(def: CampBuildingDef, state: CampBuildingState): number {
  const queued = state.queue.reduce((sum, job) => sum + job.count * CAMP_RECIPE_INDEX.get(job.recipeId)!.work, 0)
  return Math.max(0, Math.floor(campPerDay(def, state) * CAMP.STORE_HOURS / 24 - queued + state.progress / UNIT))
}

/** 队列全部做完还要多少毫秒 */
export function queueMs(def: CampBuildingDef, state: CampBuildingState): number {
  const queued = state.queue.reduce((sum, job) => sum + job.count * CAMP_RECIPE_INDEX.get(job.recipeId)!.work, 0)
  return Math.max(0, (queued - state.progress / UNIT) / campPerDay(def, state) * DAY_MS)
}

export function jobsCost(jobs: readonly CampJob[]): CampGoods {
  const cost: CampGoods = {}
  for (const job of jobs) addGoods(cost, CAMP_RECIPE_INDEX.get(job.recipeId)!.cost, job.count)
  return cost
}

export function enqueueJobs(camp: CampState, buildingId: CampBuildingId, jobs: readonly CampJob[]): void {
  addGoods(camp.goods, jobsCost(jobs), -1)
  const queue = camp.buildings[buildingId].queue
  for (const job of jobs) {
    const last = queue[queue.length - 1]
    if (last?.recipeId === job.recipeId) last.count += job.count
    else queue.push({ ...job })
  }
}

/** 撤下还没开工的部分并退回原料，正在做的那一份留下 */
export function clearQueue(camp: CampState, buildingId: CampBuildingId): CampGoods {
  const state = camp.buildings[buildingId]
  const started = state.progress > 0 && state.queue.length > 0 ? state.queue[0].recipeId : null
  const removed = state.queue
    .map((job, i) => ({ ...job, count: job.count - (i === 0 && started ? 1 : 0) }))
    .filter((job) => job.count > 0)
  const refund = jobsCost(removed)
  addGoods(camp.goods, refund)
  state.queue = started ? [{ recipeId: started, count: 1 }] : []
  return refund
}

/** 未交委托一共需要什么 */
function pendingNeed(camp: CampState): CampGoods {
  const need: CampGoods = {}
  for (const order of camp.orders) addGoods(need, CAMP_ORDER_INDEX.get(order.templateId)!.need)
  return need
}

/** 按委托安排加工：先补足未交委托，再备一些常用的，都以现有原料和空闲工时为限 */
export function suggestJobs(camp: CampState, buildingId: CampBuildingId): CampJob[] {
  const def = CAMP_BUILDING_INDEX.get(buildingId)!
  const state = camp.buildings[buildingId]
  const need = pendingNeed(camp)
  const left: CampGoods = { ...camp.goods }
  let work = freeWork(def, state)
  const jobs = new Map<CampGoodId, number>()
  const plan = (recipeId: CampGoodId, want: number) => {
    const recipe = CAMP_RECIPE_INDEX.get(recipeId)!
    let n = Math.min(want, Math.floor(work / recipe.work))
    for (const id of CAMP_GOOD_IDS) {
      // 委托直接要的原料先留出来
      if (recipe.cost[id]) n = Math.min(n, Math.floor(Math.max(0, (left[id] ?? 0) - (need[id] ?? 0)) / recipe.cost[id]))
    }
    if (n <= 0) return
    work -= n * recipe.work
    addGoods(left, recipe.cost, -n)
    jobs.set(recipeId, (jobs.get(recipeId) ?? 0) + n)
  }
  for (const extra of [false, true]) {
    for (const recipe of recipesOf(buildingId)) {
      const coming = state.queue.filter((j) => j.recipeId === recipe.id).reduce((sum, j) => sum + j.count, 0)
      const have = camp.goods[recipe.id] + Math.floor((state.ready[recipe.id] ?? 0) / 100) + coming + (jobs.get(recipe.id) ?? 0)
      plan(recipe.id, (need[recipe.id] ?? 0) + (extra ? recipe.buffer : 0) - have)
    }
  }
  return [...jobs].map(([recipeId, n]) => ({ recipeId, count: n }))
}

// ─────────────────────────── 委托 ───────────────────────────

/** 现有建筑能产出的全部物资 */
const PRODUCIBLE: ReadonlySet<string> = new Set([
  ...CAMP_BUILDINGS.flatMap((b) => (b.kind === 'raw' ? [b.good] : [])),
  ...CAMP_RECIPES.map((r) => r.id),
])

function nextOrder(camp: CampState, exclude: ReadonlySet<string>) {
  const pool = CAMP_ORDERS.filter((o) => !exclude.has(o.id) && Object.keys(o.need).every((id) => PRODUCIBLE.has(id)))
  camp.orderSeq += 1
  const rng = new Rng(hashSeed(`camp:${camp.seed}:${camp.orderSeq}`))
  return { id: camp.orderSeq, templateId: rng.pick(pool).id }
}

function addOrders(camp: CampState, n: number): void {
  for (let i = 0; i < n && camp.orders.length < CAMP.ORDER_BACKLOG; i++) {
    camp.orders.push(nextOrder(camp, new Set(camp.orders.map((o) => o.templateId))))
  }
}

/** 原位换成另一份，换下的那份不会立刻换回来 */
export function swapOrder(camp: CampState, index: number): void {
  camp.orders[index] = nextOrder(camp, new Set(camp.orders.map((o) => o.templateId)))
  camp.swapsUsed += 1
}

/** 现有物资够交哪些委托：按列表顺序逐份扣减，不够的跳过 */
export function deliverableOrders(camp: CampState): number[] {
  const left: CampGoods = { ...camp.goods }
  const ids: number[] = []
  for (const order of camp.orders) {
    const need = CAMP_ORDER_INDEX.get(order.templateId)!.need
    if (!hasGoods(left, need)) continue
    addGoods(left, need, -1)
    ids.push(order.id)
  }
  return ids
}

export function ordersNeed(camp: CampState, ids: readonly number[]): CampGoods {
  const need: CampGoods = {}
  for (const order of camp.orders) {
    if (ids.includes(order.id)) addGoods(need, CAMP_ORDER_INDEX.get(order.templateId)!.need)
  }
  return need
}

/** 交付并算出奖励。调用前须确认委托存在且物资足够，奖励由动作层入库 */
export function deliverOrders(save: SaveData, ids: readonly number[]): RewardBundle {
  const camp = save.camp
  addGoods(camp.goods, ordersNeed(camp, ids), -1)
  camp.orders = camp.orders.filter((o) => !ids.includes(o.id))
  const rewards: RewardBundle = {}
  for (let i = 0; i < ids.length; i++) {
    camp.delivered += 1
    if (camp.weekDelivered < CAMP.WEEKLY_CRYSTAL_ORDERS) {
      camp.weekDelivered += 1
      rewards.crystals = (rewards.crystals ?? 0) + CAMP.ORDER_CRYSTALS
      continue
    }
    const extra = extraOrderReward(save, camp.extraToday < CAMP.EXTRA_BOOK_ORDERS_PER_DAY)
    camp.extraToday += 1
    rewards.silver = (rewards.silver ?? 0) + (extra.silver ?? 0)
    for (const [id, n] of Object.entries(extra.items ?? {})) {
      rewards.items = { ...rewards.items, [id]: (rewards.items?.[id as keyof typeof rewards.items] ?? 0) + n }
    }
  }
  return rewards
}

// ─────────────────────────── 随章节变化的银两与经验 ───────────────────────────

/** 主线挂机所在的章节 */
function currentChapter(save: SaveData): number {
  return Math.min(STAGE.CHAPTERS, Math.max(1, Math.ceil(save.campaign.clearedStage / STAGES_PER_CHAPTER)))
}

function chapterTable(chapter: number): DropTableDef {
  return DROP_TABLES[`stage_${chapter}`]
}

const ROLLS_PER_HOUR = 3600 / IDLE.SECONDS_PER_ROLL

/** 该章主线挂机一小时的期望银两 */
export function chapterSilverPerHour(chapter: number): number {
  const [min, max] = chapterTable(chapter).silver
  return ROLLS_PER_HOUR * (min + max) / 2
}

/** 该章每天只上线一次时的期望挂机经验 */
export function chapterDailyExp(chapter: number): number {
  const exp = chapterTable(chapter).items.reduce((sum, drop) => {
    const book = [EXP_BOOK.small, EXP_BOOK.large].find((b) => b.id === drop.id)
    return sum + (book ? book.exp * drop.chance / 100 * (drop.min + drop.max) / 2 : 0)
  }, 0)
  return computeOfflineEfficiency(24 * 3600) * ROLLS_PER_HOUR * exp
}

/** 价格只留两位有效数字 */
function roundPrice(n: number): number {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1)
  return Math.round(n / step) * step
}

/** 一份超额委托的奖励 */
export function extraOrderReward(save: SaveData, withBooks: boolean): RewardBundle {
  const chapter = currentChapter(save)
  const rewards: RewardBundle = { silver: roundPrice(chapterSilverPerHour(chapter) * CAMP.EXTRA_SILVER_HOURS) }
  if (!withBooks) return rewards
  const exp = chapterDailyExp(chapter) * CAMP.EXTRA_EXP_RATIO / CAMP.EXTRA_BOOK_ORDERS_PER_DAY
  const large = Math.floor(exp / EXP_BOOK.large.exp)
  const small = Math.floor((exp - large * EXP_BOOK.large.exp) / EXP_BOOK.small.exp)
  rewards.items = {
    ...(large > 0 ? { [EXP_BOOK.large.id]: large } : {}),
    ...(small > 0 ? { [EXP_BOOK.small.id]: small } : {}),
  }
  return rewards
}

export interface CampUpgradeCost {
  goods: CampGoods
  silver: number
}

/** 升到下一级的花费，满级为 null */
export function campUpgradeCost(save: SaveData, buildingId: CampBuildingId): CampUpgradeCost | null {
  const level = save.camp.buildings[buildingId].level
  if (level >= CAMP.MAX_LEVEL) return null
  const [from, to] = CAMP.UPGRADE_SILVER_HOURS
  const hours = from + (to - from) * (level - 1) / (CAMP.MAX_LEVEL - 2)
  const goods: CampGoods = {}
  addGoods(goods, CAMP.UPGRADE_GOODS, level)
  return { goods, silver: roundPrice(chapterSilverPerHour(currentChapter(save)) * hours) }
}

export function applyCampUpgrade(save: SaveData, buildingId: CampBuildingId, cost: CampUpgradeCost): number {
  addGoods(save.camp.goods, cost.goods, -1)
  save.player.silver -= cost.silver
  return ++save.camp.buildings[buildingId].level
}

// ─────────────────────────── 派驻 ───────────────────────────

export function campPosts(camp: CampState): CampPosts {
  return Object.fromEntries(CAMP_BUILDINGS.map((b) => [b.id, [...camp.buildings[b.id].posts]])) as CampPosts
}

/** 一整套派驻是否合法：岗位已开放、队员已入队、一人只占一岗 */
export function validCampPosts(save: SaveData, posts: CampPosts): boolean {
  const seen = new Set<string>()
  return CAMP_BUILDINGS.every((def) => {
    const row = posts[def.id]
    const open = postCount(save.camp.buildings[def.id].level)
    return row?.length === POST_COUNT && row.every((id, i) => {
      if (id === null) return true
      if (i >= open || seen.has(id) || !Object.hasOwn(save.heroes, id)) return false
      seen.add(id)
      return true
    })
  })
}

/** 一键派驻：先排主专长，再排副专长，最后补空岗。同等条件优先没有出战的队员 */
export function autoCampPosts(save: SaveData): CampPosts {
  const team = new Set(save.team.slots)
  const free = Object.keys(save.heroes)
    .filter((id) => HERO_INDEX.has(id))
    .sort((a, b) => Number(team.has(a)) - Number(team.has(b)) || (a < b ? -1 : 1))
  const posts = campPosts(emptyCamp())
  for (const match of ['main', 'sub', 'other'] as const) {
    // 逐岗轮流，避免排在前面的建筑占满人手
    for (let slot = 0; slot < POST_COUNT; slot++) {
      for (const def of CAMP_BUILDINGS) {
        if (slot >= postCount(save.camp.buildings[def.id].level) || posts[def.id][slot]) continue
        const i = free.findIndex((id) => campMatch(id, def) === match)
        if (i >= 0) posts[def.id][slot] = free.splice(i, 1)[0]
      }
    }
  }
  return posts
}

export function applyCampPosts(camp: CampState, posts: CampPosts): void {
  for (const def of CAMP_BUILDINGS) camp.buildings[def.id].posts = [...posts[def.id]]
}

// ─────────────────────────── 剧情 ───────────────────────────

/** 当前可做的剧情委托 */
export function currentStory(save: SaveData): CampStoryDef | null {
  return CAMP_STORIES.find((s) =>
    save.campaign.clearedStage >= s.chapter * STAGES_PER_CHAPTER && !save.camp.stories.includes(s.id)) ?? null
}

export function completeStory(camp: CampState, story: CampStoryDef): void {
  addGoods(camp.goods, story.need, -1)
  addGoods(camp.goods, story.reward)
  camp.stories.push(story.id)
}

// ─────────────────────────── 推进到当前时刻 ───────────────────────────

/** 结算生产，并按北京时间刷新每日委托与每周额度。未开放时不做任何事 */
export function rollCamp(camp: CampState, now: number): void {
  if (camp.openedAt === 0) return
  for (const def of CAMP_BUILDINGS) settleBuilding(def, camp.buildings[def.id], now)
  // 只认更晚的日期：时钟回拨不会重复发放
  const today = dayIndex(now)
  if (today > camp.day) {
    addOrders(camp, (today - camp.day) * CAMP.ORDERS_PER_DAY)
    camp.day = today
    camp.swapsUsed = 0
    camp.extraToday = 0
  }
  const week = weekIndex(now)
  if (week > camp.week) {
    camp.week = week
    camp.weekDelivered = 0
  }
}

/** 营地是否值得回来看一眼：原料攒了一阵、加工全部做完、有委托可交、有剧情可完成，或刚刚开放 */
export function campAlert(save: SaveData): boolean {
  if (!campUnlocked(save)) return false
  const camp = save.camp
  if (camp.openedAt === 0) return true
  const story = currentStory(save)
  return CAMP_BUILDINGS.some((def) => {
    const state = camp.buildings[def.id]
    if (def.kind === 'raw') return state.filledMs >= CAMP.ALERT_HOURS * 3_600_000
    return state.queue.length === 0 && Object.keys(campReady(def, state)).length > 0
  })
    || deliverableOrders(camp).length > 0
    || (story !== null && hasGoods(camp.goods, story.need))
}
