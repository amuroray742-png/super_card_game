import { isCloseupMode } from '../model/types.ts'
import { positiveId } from './mail.ts'

/**
 * 动作协议（客户端 ↔ 服务端，**单一数据源**）。
 *
 * 服务端权威化后，客户端不再自己算结果，只发「意图」：
 *
 *   客户端 → `POST /api/action` { actionId, action }
 *   服务端 → 校验 → 改存档 → 落库 → 回 { ok, result, save, ... }
 *
 * ⚠ 铁律 #4：请求 / 响应结构、动作负载、动作结果、错误码表**各只有这一份**，
 *   服务端与客户端共同 import。客户端负责「把界面操作翻译成动作」，
 *   服务端负责「按动作改存档」，两边都不许自己复算数值。
 *
 * ── 幂等 ────────────────────────────────────────────────────────────
 * 每次动作带一个 `actionId`（客户端生成，服务端不信任其内容，只当去重键）。
 * 除心跳外，已成功动作在保留期内回放结果，超期只返回已执行状态。
 * 已记账的 `actionId` 在账号存续期间均不会再次执行。
 *
 * ── 失败语义 ────────────────────────────────────────────────────────
 * - **业务失败**（余额不足 / 目标不存在 / 状态不合法）→ HTTP 200 + `{ ok: false, code }`，
 *   存档**一个字节都没变**，客户端按 `code` 翻译文案。
 * - **协议失败**（负载不合法 / 未登录 / 限流）→ 4xx，错误体 `{ error }`。
 */
import type { GameAction, GameActionType, ActionResultMap, IdleActionResult } from './actions.ts'
import { SAVE_IMPORT } from '../config/save-import.ts'
import { CAMP, LADDER, RELIC, RELIC_STONE_TIER_IDS, type RelicStoneTierId } from '../config/economy.ts'
import { isExpBook, type ItemId } from '../config/items.ts'
import type { GameErrorCode } from '../config/game-errors.ts'
import type { CampBuildingId, Element, IdleChannelKind, Rarity, TacticPrefs } from '../model/types.ts'
import { ELEMENTS, RARITY_ORDER } from '../model/types.ts'
import type { BattleResult } from '../model/types.ts'
import { IDLE_CHANNEL_KINDS } from './idle.ts'
import { TEAM_SIZE } from './team.ts'
import { CAMP_BUILDINGS, CAMP_BUILDING_INDEX, CAMP_RECIPES, CAMP_RECIPE_INDEX } from '../config/camp.ts'
import type { CampJob, CampPosts } from './camp.ts'

/** 动作请求体（客户端 → 服务端） */
export interface ActionRequest {
  /** 幂等键：同一个 actionId 重放不会重复扣费 */
  actionId: string
  /** 动作负载（判别联合，定义在 core/systems/actions.ts） */
  action: GameAction
}

/** 存档快照（服务端 → 客户端） */
export interface SaveSnapshot {
  /** 序列化后的客户端存档投影 */
  payload: string
  /** 存档版本时间戳（越大越新） */
  savedAt: number
}

/** 动作响应体（服务端 → 客户端） */
export interface ActionResponse {
  /** 是否成功 */
  ok: boolean
  /** 回显 actionId（客户端据此对齐请求与响应） */
  actionId: string
  /** 成功时的动作结果（类型由动作决定） */
  result?: ActionResultMap[GameActionType]
  /** 失败时的错误码（core/config/game-errors.ts） */
  code?: GameErrorCode
  /** 提示文案（服务端给的原文，客户端优先用它） */
  message?: string
  /** 提示语气 */
  messageKind?: 'info' | 'ok' | 'warn'
  /** 静默失败：不弹提示 */
  silent?: boolean
  /** 服务端权威存档快照（客户端据此刷新本地镜像） */
  save?: SaveSnapshot
  /** 本次入口触发的离线结算明细（客户端据此弹结算窗）；null = 本次没有离线收益 */
  offline?: IdleActionResult | null
  /**
   * **战斗回放**（挑战类动作的一次性回传）。
   *
   * ⚠ **不进幂等日志**：`BattleResult.log` 上限 1500 条，单条约 120 KB，
   *   存进 24 小时幂等日志 = 每天几十 MB（设计稿 §3.7）。
   *   副作用：24 小时内重放同一 actionId 时拿不到回放数据 →
   *   客户端按「已结算」处理，不再重播演出（结果与奖励仍一致）。
   */
  replay?: BattleResult
  /** 三队天梯保留每场摘要，战报按真实队号单独回传，空队无条目。 */
  squadLogs?: { index: number; log: BattleResult['log'] }[]
  /** 该 actionId 已执行，本次未重复执行 */
  replayed?: boolean
}

// ─────────────────────────── 负载校验 ───────────────────────────

/** actionId 允许的字符集（客户端生成 uuid / 递增序号） */
const ACTION_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/

/** 解析结果：要么得到合法请求，要么给出可回显的拒绝理由 */
export type ParsedActionRequest =
  | { ok: true; request: ActionRequest }
  | { ok: false; message: string }

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw)
}

function str(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length > 0 ? raw : null
}

function int(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isInteger(raw) ? raw : null
}

function campBuildingId(raw: unknown): CampBuildingId | null {
  return typeof raw === 'string' && CAMP_BUILDING_INDEX.has(raw) ? (raw as CampBuildingId) : null
}

function nullableStr(raw: unknown): string | null | undefined {
  if (raw === null) return null
  return typeof raw === 'string' ? raw : undefined
}

/**
 * 批量负载的 uid 列表（协议层量纲校验）。
 *
 * 上限与 `RELIC.BATCH_MAX` 对齐：批量动作是**同步执行**的，
 * 一次几千件会让服务端事务长时间持锁。
 */
function uidList(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > RELIC.BATCH_MAX) return null
  const out: string[] = []
  for (const item of raw) {
    const uid = str(item)
    if (!uid || uid.length > 64) return null
    out.push(uid)
  }
  return out
}

/**
 * 字符串列表（协议层量纲校验）。
 *
 * ⚠ **任一元素非法 ⇒ 整条列表拒绝**（不静默丢元素）：
 *   筛选条件被悄悄改掉比直接报错更危险 —— 玩家以为清的是 A，实际清的是 B。
 *
 * @param maxCount   最多几个（量纲护栏）
 * @param maxLen     单个元素最长多少字符
 * @param allowEmpty 空数组是否放行
 *   ⚠ **筛选类字段放行空数组**（=「不限」，与 core 的筛选口径一致：
 *     `normalizeCleanupFilter` 里「空 = 不限」）；
 *     批量 uid 列表不放行（空批次是真错误）。
 */
function strList(raw: unknown, maxCount: number, maxLen: number, allowEmpty = false): string[] | null {
  if (!Array.isArray(raw) || raw.length > maxCount) return null
  if (!allowEmpty && raw.length === 0) return null
  const out: string[] = []
  for (const item of raw) {
    const value = str(item)
    if (!value || value.length > maxLen) return null
    out.push(value)
  }
  return out
}

/**
 * 三队天梯的阵容负载（协议层量纲校验）。
 *
 * 形状固定：3 队 × 6 槽，每槽是「英灵 id 或 null」。
 * 「英灵是否存在 / 是否已拥有」由 core 的动作层判定——协议层只管形状与长度。
 */
function ladderSquads(raw: unknown): (string | null)[][] | null {
  if (!Array.isArray(raw) || raw.length !== LADDER.SQUAD_COUNT) return null
  const out: (string | null)[][] = []
  for (const row of raw) {
    if (!Array.isArray(row) || row.length !== LADDER.SQUAD_SIZE) return null
    const slots: (string | null)[] = []
    for (const slot of row) {
      if (slot === null) {
        slots.push(null)
        continue
      }
      const id = str(slot)
      if (!id || id.length > 64) return null
      slots.push(id)
    }
    out.push(slots)
  }
  return out
}

/**
 * **战术偏好**的负载（协议层量纲校验）。
 *
 * 形状：`{ 英灵 id: { aoe?: 'ready' | 'atLeastTwo', interrupt?: boolean } }`。
 *
 * ⚠ 协议层只管**形状与枚举合法性**；
 *   「这个英灵是否在编队里」由 core 的动作层判定。
 */
function tacticPrefs(raw: unknown): Record<string, TacticPrefs> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out: Record<string, TacticPrefs> = {}
  for (const [heroId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!heroId || heroId.length > 64) return null
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const prefs: TacticPrefs = {}
    const aoe = (value as { aoe?: unknown }).aoe
    if (aoe !== undefined && aoe !== 'ready' && aoe !== 'atLeastTwo') return null
    if (aoe !== undefined) prefs.aoe = aoe
    const interrupt = (value as { interrupt?: unknown }).interrupt
    if (interrupt !== undefined && typeof interrupt !== 'boolean') return null
    if (typeof interrupt === 'boolean') prefs.interrupt = interrupt
    out[heroId] = prefs
  }
  return out
}

/**
 * 编队 6 槽的负载（协议层量纲校验）。
 *
 * 形状固定：6 个槽位，每槽是「英灵 id 或 null」。
 * 「英灵是否存在 / 是否已拥有」由 core 的动作层判定——协议层只管形状与长度。
 *
 * ⚠ 槽位数量取 core 的 `TEAM_SIZE`（**不写死 6**，铁律：禁硬编码）。
 */
function teamSlots(raw: unknown): (string | null)[] | null {
  if (!Array.isArray(raw) || raw.length !== TEAM_SIZE) return null
  const slots: (string | null)[] = []
  for (const slot of raw) {
    if (slot === null) {
      slots.push(null)
      continue
    }
    const id = str(slot)
    if (!id || id.length > 64) return null
    slots.push(id)
  }
  return slots
}

/**
 * 把任意 JSON 解析成合法的动作负载。
 *
 * 解析失败返回 `null` → 服务端回 400（协议级失败）。
 * 这里只做**协议层**的形状与量纲校验（类型 / 范围 / 长度），
 * 业务合法性（余额够不够、目标存不存在）一律由 core 的动作层判定——
 * 两处各判一套必然对不上（铁律 #4）。
 */
export function parseGameAction(raw: unknown): GameAction | null {
  if (!isRecord(raw)) return null
  const type = raw.type

  switch (type) {
    case 'gacha.openPack': {
      // ⚠ **付费入口只有卡包一个**（铁律 #4）：客户端只报 packId，
      //   卡池与张数由服务端按配置反查 —— 表现层无法自选卡池或自算张数。
      const packId = str(raw.packId)
      if (!packId || packId.length > 64) return null
      return { type: 'gacha.openPack', packId }
    }
    case 'idle.tick':
      return { type: 'idle.tick' }
    case 'idle.heartbeat':
      return { type: 'idle.heartbeat' }
    case 'idle.claimOffline':
      return { type: 'idle.claimOffline' }
    case 'idle.setChannel': {
      // ⚠ **挂机改版 v11 / 遗物副本 v12**：四条通道各自独立账本；目标必须是**已通关**的内容。
      const channel = str(raw.channel)
      if (!channel || !IDLE_CHANNEL_KINDS.includes(channel as IdleChannelKind)) return null
      const out: Extract<GameAction, { type: 'idle.setChannel' }> = {
        type: 'idle.setChannel',
        channel: channel as IdleChannelKind,
      }
      if (raw.disabled === true) {
        out.disabled = true
        return out
      }
      if (raw.disabled !== undefined && raw.disabled !== false) return null
      if (raw.stageId !== undefined && raw.stageId !== null) {
        const stageId = int(raw.stageId)
        if (stageId === null || stageId < 1) return null
        out.stageId = stageId
      } else if (raw.stageId === null) {
        // 显式 null = 跟随最新通关关卡
        out.stageId = null
      }
      if (raw.dungeonStageId !== undefined) {
        const dungeonStageId = str(raw.dungeonStageId)
        if (!dungeonStageId || dungeonStageId.length > 64) return null
        out.dungeonStageId = dungeonStageId
      }
      // 一个目标都没给 = 无效负载（关闭通道必须显式传 disabled）
      if (out.stageId === undefined && !out.dungeonStageId) return null
      return out
    }
    case 'campaign.challenge': {
      const out: Extract<GameAction, { type: 'campaign.challenge' }> = { type: 'campaign.challenge' }
      if (raw.stageId !== undefined) {
        const stageId = int(raw.stageId)
        if (stageId === null || stageId < 1) return null
        out.stageId = stageId
      }
      return out
    }
    case 'dungeon.challenge': {
      const stageId = str(raw.stageId)
      if (!stageId || stageId.length > 64) return null
      return { type: 'dungeon.challenge', stageId }
    }
    // ⚠ `relic.acquire`（遗物祈愿）已于存档 v12 **下线**：
    //   遗物唯一来源 = 遗物副本（`dungeon.challenge` 的遗物关卡）。
    //   协议里保留这个分支会让人以为「祈愿」还在 ⇒ 显式拒绝并说明原因。
    case 'relic.acquire':
      return null
    case 'settings.update': {
      const out: Extract<GameAction, { type: 'settings.update' }> = { type: 'settings.update' }
      if (raw.speed !== undefined) {
        const speed = int(raw.speed)
        if (speed === null) return null
        out.speed = speed
      }
      if (raw.sfx !== undefined) {
        if (typeof raw.sfx !== 'boolean') return null
        out.sfx = raw.sfx
      }
      if (raw.music !== undefined) {
        if (typeof raw.music !== 'boolean') return null
        out.music = raw.music
      }
      if (raw.skipAnim !== undefined) {
        if (typeof raw.skipAnim !== 'boolean') return null
        out.skipAnim = raw.skipAnim
      }
      if (raw.closeup !== undefined) {
        if (!isCloseupMode(raw.closeup)) return null
        out.closeup = raw.closeup
      }
      if (Object.keys(out).length === 1) return null
      return out
    }
    case 'hero.feedExp': {
      const heroId = str(raw.heroId)
      const amount = int(raw.amount)
      if (!heroId || heroId.length > 64 || amount === null || amount < 1) return null
      return { type: 'hero.feedExp', heroId, amount }
    }
    case 'hero.feedBooks': {
      const heroId = str(raw.heroId)
      const bookId = str(raw.bookId)
      const count = int(raw.count)
      if (!heroId || heroId.length > 64) return null
      if (!bookId || !isExpBook(bookId as ItemId)) return null
      if (count === null || count < 1 || count > 9999) return null
      return { type: 'hero.feedBooks', heroId, bookId: bookId as ItemId, count }
    }
    case 'hero.breakRealm': {
      const heroId = str(raw.heroId)
      if (!heroId) return null
      return { type: 'hero.breakRealm', heroId }
    }
    case 'hero.upgradeSkill': {
      const heroId = str(raw.heroId)
      const index = int(raw.index)
      if (!heroId || index === null || index < 0) return null
      return { type: 'hero.upgradeSkill', heroId, index }
    }
    case 'hero.upgradeStar': {
      const heroId = str(raw.heroId)
      if (!heroId) return null
      return { type: 'hero.upgradeStar', heroId }
    }
    case 'relic.upgrade': {
      const uid = str(raw.uid)
      if (!uid || uid.length > 64) return null
      return { type: 'relic.upgrade', uid }
    }
    case 'relic.decompose': {
      const uid = str(raw.uid)
      if (!uid || uid.length > 64) return null
      return { type: 'relic.decompose', uid }
    }
    case 'relic.lock': {
      const uid = str(raw.uid)
      if (!uid || uid.length > 64 || typeof raw.locked !== 'boolean') return null
      return { type: 'relic.lock', uid, locked: raw.locked }
    }
    case 'relic.decomposeBatch': {
      const uids = uidList(raw.uids)
      if (!uids) return null
      return { type: 'relic.decomposeBatch', uids }
    }
    case 'relic.upgradeBatch': {
      const uids = uidList(raw.uids)
      if (!uids) return null
      const out: Extract<GameAction, { type: 'relic.upgradeBatch' }> = { type: 'relic.upgradeBatch', uids }
      if (raw.targetLevel !== undefined) {
        const targetLevel = int(raw.targetLevel)
        if (targetLevel === null) return null
        out.targetLevel = targetLevel
      }
      return out
    }
    case 'relic.decomposeByFilter': {
      const out: Extract<GameAction, { type: 'relic.decomposeByFilter' }> = { type: 'relic.decomposeByFilter' }
      // ⚠ `rarity` 是**稀有度上限**（`≤` 语义）：`'R'` 命中 **R + N**。
      //   （v17.1 起由「精确匹配」改成上限语义，与 `maxLevel` 同构。）
      if (raw.rarity !== undefined) {
        const rarity = str(raw.rarity)
        if (!rarity || !RARITY_ORDER.includes(rarity as Rarity)) return null
        out.rarity = rarity as Rarity
      }
      if (raw.maxLevel !== undefined) {
        const maxLevel = int(raw.maxLevel)
        if (maxLevel === null) return null
        out.maxLevel = maxLevel
      }
      if (raw.setId !== undefined) {
        const setId = str(raw.setId)
        if (!setId || setId.length > 64) return null
        out.setId = setId
      }
      // ⚠ 多选套装 id：任一元素非法 ⇒ 整条动作拒绝（空数组 = 不限，放行）
      if (raw.setIds !== undefined) {
        const list = strList(raw.setIds, 32, 64, true)
        if (!list) return null
        out.setIds = list
      }
      // ⚠ v17：**`includeEquipped` 已删除** —— 它是一条「能清掉玩家特意装上的遗物」
      //   的旁路，界面从没用过。删掉后「永不清理已装备件」成为结构保证。
      return out
    }
    case 'relic.equip': {
      const heroId = str(raw.heroId)
      const slot = int(raw.slot)
      const relicId = nullableStr(raw.relicId)
      if (!heroId || slot === null || slot < 0 || slot > 16 || relicId === undefined) return null
      return { type: 'relic.equip', heroId, slot, relicId }
    }
    case 'relic.autoEquip': {
      const heroId = str(raw.heroId)
      if (!heroId) return null
      return { type: 'relic.autoEquip', heroId }
    }
    case 'team.setSlot': {
      const index = int(raw.index)
      const heroId = nullableStr(raw.heroId)
      if (index === null || index < 0 || index > 16 || heroId === undefined) return null
      return { type: 'team.setSlot', index, heroId }
    }
    case 'team.setSlots': {
      const slots = teamSlots(raw.slots)
      if (!slots) return null
      return { type: 'team.setSlots', slots }
    }
    case 'team.savePreset': {
      const name = str(raw.name)
      if (!name || name.length > 24) return null
      return { type: 'team.savePreset', name }
    }
    case 'team.applyPreset': {
      const presetId = str(raw.presetId)
      if (!presetId || presetId.length > 64) return null
      return { type: 'team.applyPreset', presetId }
    }
    case 'team.removePreset': {
      const presetId = str(raw.presetId)
      if (!presetId || presetId.length > 64) return null
      return { type: 'team.removePreset', presetId }
    }
    case 'team.setTactics': {
      const tactics = tacticPrefs(raw.tactics)
      if (!tactics) return null
      return { type: 'team.setTactics', tactics }
    }
    case 'rebirth.do':
      return { type: 'rebirth.do' }
    case 'arena.settle': {
      // ⚠ **挑战号必填**（竞技结算幂等的凭据，见 `actions.ts` 的 `actionArenaSettle`）：
      //   同一个挑战号只结算一次。字符集与 `actionId` 同口径（客户端生成 uuid）。
      const challengeId = str(raw.challengeId)
      if (!challengeId || !ACTION_ID_PATTERN.test(challengeId)) return null
      return { type: 'arena.settle', challengeId }
    }
    case 'arena.ladderSaveSquads': {
      const squads = ladderSquads(raw.squads)
      if (!squads) return null
      return { type: 'arena.ladderSaveSquads', squads }
    }
    case 'arena.ladderChallenge':
      return { type: 'arena.ladderChallenge' }
    case 'arena.ladderClaimReturn':
      return { type: 'arena.ladderClaimReturn' }
    case 'daily.signIn':
      return { type: 'daily.signIn' }
    case 'mail.claim':
      return Object.keys(raw).length === 2 && positiveId(raw.id) ? { type: 'mail.claim', id: raw.id } : null
    case 'mail.claimAll':
      return Object.keys(raw).length === 1 ? { type: 'mail.claimAll' } : null
    case 'daily.claimTask': {
      const taskId = str(raw.taskId)
      if (!taskId || taskId.length > 64) return null
      return { type: 'daily.claimTask', taskId }
    }
    case 'code.redeem': {
      const code = str(raw.code)
      if (!code || code.length > 64) return null
      return { type: 'code.redeem', code }
    }
    case 'legacy.allocateMaterials': {
      const skillElement = str(raw.skillElement)
      const relicTier = str(raw.relicTier)
      if (!skillElement || !ELEMENTS.includes(skillElement as Element)) return null
      if (!relicTier || !RELIC_STONE_TIER_IDS.includes(relicTier as RelicStoneTierId)) return null
      return {
        type: 'legacy.allocateMaterials',
        skillElement: skillElement as Element,
        relicTier: relicTier as RelicStoneTierId,
      }
    }
    case 'save.create':
      return { type: 'save.create' }
    case 'save.reset':
      return { type: 'save.reset' }
    case 'save.import': {
      const payload = str(raw.payload)
      if (!payload || payload.length > SAVE_IMPORT.MAX_ENCODED_CHARS) return null
      // legacy = 存量旧档迁移（服务端据此记账号标记，防止旧档被迁给第二个账号）
      return { type: 'save.import', payload, legacy: raw.legacy === true }
    }
    case 'camp.open':
    case 'camp.collect':
      return { type }
    case 'camp.deliver': {
      const orderIds = raw.orderIds
      if (!Array.isArray(orderIds) || orderIds.length === 0 || orderIds.length > CAMP.ORDER_BACKLOG) return null
      if (!orderIds.every((id) => int(id) !== null)) return null
      return { type, orderIds }
    }
    case 'camp.swapOrder': {
      const orderId = int(raw.orderId)
      return orderId === null ? null : { type, orderId }
    }
    case 'camp.craft': {
      const buildingId = campBuildingId(raw.buildingId)
      if (!buildingId || !Array.isArray(raw.jobs) || raw.jobs.length === 0 || raw.jobs.length > CAMP_RECIPES.length) return null
      const jobs: CampJob[] = []
      for (const job of raw.jobs) {
        const recipe = isRecord(job) ? CAMP_RECIPE_INDEX.get(String(job.recipeId)) : undefined
        const count = isRecord(job) ? int(job.count) : null
        if (!recipe || count === null || count < 1 || count > 9999) return null
        jobs.push({ recipeId: recipe.id, count })
      }
      return { type, buildingId, jobs }
    }
    case 'camp.clearQueue':
    case 'camp.upgrade': {
      const buildingId = campBuildingId(raw.buildingId)
      return buildingId ? { type, buildingId } : null
    }
    case 'camp.assign': {
      if (!isRecord(raw.posts)) return null
      const posts = {} as CampPosts
      for (const { id } of CAMP_BUILDINGS) {
        const row = raw.posts[id]
        if (!Array.isArray(row) || row.length !== CAMP.POST_LEVELS.length) return null
        if (!row.every((v) => v === null || (typeof v === 'string' && v.length > 0 && v.length <= 64))) return null
        posts[id] = row
      }
      return { type, posts }
    }
    case 'camp.story': {
      const storyId = str(raw.storyId)
      return storyId && storyId.length <= 64 ? { type, storyId } : null
    }
    case 'tutorial.ack': {
      const moduleId = str(raw.moduleId)
      if (!moduleId || moduleId.length > 64) return null
      const out: Extract<GameAction, { type: 'tutorial.ack' }> = { type: 'tutorial.ack', moduleId }
      // 目标可选：需要目标的模块（队员 / 物资）没给就由 core 拒绝
      if (raw.targetId !== undefined && raw.targetId !== null) {
        const targetId = str(raw.targetId)
        if (!targetId || targetId.length > 64) return null
        out.targetId = targetId
      }
      // ⚠ 「跳过」标记（评审 §14 · B8）：**只认布尔**。
      //   传字符串 / 数字一律判非法 ⇒ 不能靠 `"true"` 之类糊弄过去
      //   （真值字符串会被当成跳过 ⇒ 客户端就能绕开「是否可跳过」的校验）。
      if (raw.skipped !== undefined && raw.skipped !== null) {
        if (typeof raw.skipped !== 'boolean') return null
        out.skipped = raw.skipped
      }
      return out
    }
    default:
      return null
  }
}

/** 解析整个请求体 */
export function parseActionRequest(raw: unknown): ParsedActionRequest {
  if (!isRecord(raw)) return { ok: false, message: '请求格式不正确' }
  const actionId = str(raw.actionId)
  if (!actionId || !ACTION_ID_PATTERN.test(actionId)) {
    return { ok: false, message: '缺少合法的动作编号' }
  }
  const action = parseGameAction(raw.action)
  if (!action) return { ok: false, message: '未知的操作' }
  return { ok: true, request: { actionId, action } }
}
