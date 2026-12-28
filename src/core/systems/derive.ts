/**
 * 存档派生（**纯函数**，客户端与服务端共用）。
 *
 * 存档是**唯一真源**，其余一切（编队运行时对象、战力、竞技快照）都是它的**派生**。
 * 服务端权威化后，客户端不再自己维护这些派生值，而是：
 *   - 客户端：从服务端返回的 `save` 派生（用于显示）；
 *   - 服务端：从自己持有的权威 `save` 派生（用于算战斗 / 战力）。
 *
 * 同一份派生代码 → 两端算出的战力与战斗必然一致（铁律 #2 属性解析单一入口）。
 *
 * ⚠ 这里**不得**读 `Date.now()` / `Math.random()`：派生必须是存档的纯函数。
 */
import type {
  ArchetypeId,
  ArenaLoadout,
  HeroDef,
  HeroRuntime,
  HeroState,
  RelicInstance,
  Role,
  SaveData,
} from '../model/types.ts'
import { ARCHETYPE_LIST } from '../config/archetypes.ts'
import { ARCHETYPE } from '../config/economy.ts'
import { HEROES, HERO_INDEX } from '../config/heroes/index.ts'
import { heroArchetypes } from './archetype.ts'
import { getEquippedRelics } from './loadout.ts'
import { buildArenaLoadout } from './arena.ts'
import { FRONT_SLOTS, preferredSlotForRole, TEAM_SIZE, getTeamPower } from './team.ts'
import { computePower, resolveStats } from './stats.ts'
import { getHeroPassiveMods } from './growth.ts'
import type { BattleContext, StatMod } from '../model/types.ts'
import { RELIC_DEFS, getHeroSetMods } from './relic.ts'
import '../config/relics.ts'

/** 真实挂机、预览、战力共用的PVE上下文。竞技入口不得调用。 */
export function buildPveContext(save: SaveData, seed = 1): BattleContext {
  const progress: StatMod[] = (['hp', 'atk', 'def', 'spd'] as const).map(stat => ({
    stat, value: save.player.permBoost, kind: 'pct', zone: 'progress',
  }))
  return { mode: 'pve', seed, teamMods: { progress } }
}

/** 存档 → 英灵状态表 */
export function buildHeroIndex(save: SaveData): Map<string, HeroState> {
  const map = new Map<string, HeroState>()
  for (const [id, state] of Object.entries(save.heroes)) map.set(id, state)
  return map
}

/** 存档 → 遗物实例表（uid → 实例） */
export function buildRelicsByUid(save: SaveData): Map<string, RelicInstance> {
  const map = new Map<string, RelicInstance>()
  for (const r of save.relics) map.set(r.uid, r)
  return map
}

/** 存档 → 每名英灵的 6 个遗物槽 */
export function buildEquippedMap(save: SaveData): Map<string, (RelicInstance | null)[]> {
  const map = new Map<string, (RelicInstance | null)[]>()
  for (const heroId of Object.keys(save.heroes)) {
    map.set(heroId, getEquippedRelics(save, heroId))
  }
  return map
}

/**
 * 存档 → 单个英灵的运行时对象。
 *
 * `slot` 是**真实编队槽位号**（0-5），不是「队伍里的第几个」——
 * 队伍会跳过空槽位，用紧凑序号会让后排的人被当成前排（铁律 #16）。
 */
export function buildHeroRuntime(save: SaveData, heroId: string): HeroRuntime | null {
  const def = HERO_INDEX.get(heroId)
  const state = save.heroes[heroId]
  if (!def || !state) return null
  return {
    def,
    state,
    relics: getEquippedRelics(save, heroId),
    slot: save.team.slots.indexOf(heroId),
  }
}

/**
 * 存档 → 当前编队的运行时对象列表。
 *
 * 槽位号沿用真实槽位（0-2 前排 / 3-5 后排），空槽位直接跳过。
 */
export function buildTeam(save: SaveData): HeroRuntime[] {
  const out: HeroRuntime[] = []
  for (let slot = 0; slot < save.team.slots.length; slot++) {
    const id = save.team.slots[slot]
    if (!id) continue
    const def = HERO_INDEX.get(id)
    const state = save.heroes[id]
    if (!def || !state) continue
    out.push({
      def,
      state,
      relics: getEquippedRelics(save, id),
      slot,
    })
  }
  return out
}

/** 存档 → 编队战力（PVE 口径，与界面显示一致） */
export function buildTeamPower(save: SaveData): number {
  return getTeamPower(buildTeam(save), buildPveContext(save))
}

/**
 * 按**给定槽位**构造运行时列表（跳过空槽）。
 *
 * ⚠ 复用 `buildHeroRuntime`（遗物槽取自存档），只把 `slot` 覆盖成给定槽位号——
 *   **不复制** runtime 的拼装逻辑（拼错遗物槽就会算出错的属性）。
 */
function runtimesOfSlots(save: SaveData, slots: (string | null)[]): HeroRuntime[] {
  const out: HeroRuntime[] = []
  for (let slot = 0; slot < slots.length; slot++) {
    const id = slots[slot]
    if (!id) continue
    const rt = buildHeroRuntime(save, id)
    if (!rt) continue
    out.push({ ...rt, slot })
  }
  return out
}

/**
 * 按**给定槽位**算编队战力（预设 / 自动编队方案预览用）。
 *
 * ⚠ 羁绊按**这组槽位自己的阵容**算（`getTeamPower` 内部按传入的阵容重算羁绊），
 *   所以预设显示的战力 = 该预设自己的羁绊 + 战力，**不是**当前编队的羁绊。
 */
export function teamPowerOfSlots(save: SaveData, slots: (string | null)[]): number {
  const heroes = runtimesOfSlots(save, slots)
  return getTeamPower(heroes, buildPveContext(save))
}

/** 自动编队的候选英灵（已拥有 + 个人战力） */
interface AutoTeamCandidate {
  id: string
  role: Role
  /** 个人战力（**不含羁绊**——羁绊取决于最终阵容，方案算出前算不了） */
  power: number
}

/**
 * 候选英灵 = **已拥有**的英灵，按**个人战力**降序。
 *
 * ⚠ 战力口径与 `presentation/utils/hero-view.ts` 的 `heroFinalStats` **完全一致**
 *   （`resolveStats` + 被动 + 遗物套装，**不含**羁绊与圣杯重启永久加成）——
 *   选人抽屉里显示的战力与自动编队的排序依据必须是同一把尺。
 * ⚠ 稳定排序：同战力保持名册顺序（不因排序抖动）。
 */
function autoTeamCandidates(save: SaveData): AutoTeamCandidate[] {
  const list: AutoTeamCandidate[] = []
  for (const def of HEROES) {
    if (!save.heroes[def.id]) continue
    const rt = buildHeroRuntime(save, def.id)
    if (!rt) continue
    const stats = resolveStats(
      rt,
      { mode: 'pve', seed: 0 },
      { passives: getHeroPassiveMods(rt), setMods: getHeroSetMods(rt) },
    )
    list.push({ id: def.id, role: def.role, power: computePower(stats) })
  }
  list.sort((a, b) => b.power - a.power)
  return list
}

/** 自动编队方案（纯函数） */
export interface AutoTeamPlan {
  /** 6 个真实槽位（0-5），null = 空 */
  slots: (string | null)[]
  /** 选中的英灵（按槽位顺序） */
  heroIds: string[]
  /** 方案战力（PVE 口径，含该方案自身激活的羁绊与永久加成） */
  power: number
}

/**
 * 一键编队：先凑一套流派的三人核心（制造者、利用者、能治疗或加盾的人），再按战力补满。
 *
 * 几套都凑得出时取全队战力最高的。凑出来的队伍战力低于纯按战力排的 AUTO_CORE_POWER 时，
 * 说明核心里有人还没练起来，直接按战力排。
 */
export function planAutoTeam(save: SaveData): AutoTeamPlan {
  const candidates = autoTeamCandidates(save)
  const strongest = arrange(save, candidates, [])
  const floor = strongest.power * ARCHETYPE.AUTO_CORE_POWER
  let best: AutoTeamPlan | undefined
  for (const { id } of ARCHETYPE_LIST) {
    const core = pickCore(candidates, id)
    if (!core) continue
    const plan = arrange(save, candidates, core)
    if (plan.power >= floor && plan.power > (best?.power ?? 0)) best = plan
  }
  return best ?? strongest
}

/** 战力最高的制造者、利用者和保队的人。前两样缺一就不成套。 */
function pickCore(candidates: readonly AutoTeamCandidate[], id: ArchetypeId): AutoTeamCandidate[] | undefined {
  const of = (c: AutoTeamCandidate) => heroArchetypes(HERO_INDEX.get(c.id)!)
  const maker = candidates.find((c) => of(c).makes.includes(id))
  const user = candidates.find((c) => c !== maker && of(c).uses.includes(id))
  if (!maker || !user) return undefined
  const guard = candidates.find((c) => c !== maker && c !== user && protects(HERO_INDEX.get(c.id)!))
  return guard ? [maker, user, guard] : [maker, user]
}

/** 战技能给队友治疗或加盾 */
function protects(hero: HeroDef) {
  return !!hero.skills
    .find((s) => s.kind === 'battle')
    ?.effects.some((e) => (e.type === 'heal' || e.type === 'shield') && !['self', 'sniped'].includes(e.target))
}

/** 核心先占位，其余按定位偏好和战力补，某一排不足时不限定位。 */
function arrange(
  save: SaveData,
  candidates: readonly AutoTeamCandidate[],
  core: readonly AutoTeamCandidate[],
): AutoTeamPlan {
  const rows = { front: [] as AutoTeamCandidate[], back: [] as AutoTeamCandidate[] }
  const size = { front: FRONT_SLOTS, back: TEAM_SIZE - FRONT_SLOTS }
  const used = new Set<string>()
  const seat = (c: AutoTeamCandidate, row: 'front' | 'back') => {
    if (used.has(c.id) || rows[row].length >= size[row]) return
    rows[row].push(c)
    used.add(c.id)
  }
  for (const c of [...core, ...candidates]) seat(c, preferredSlotForRole(c.role))
  for (const row of ['front', 'back'] as const) for (const c of candidates) seat(c, row)

  const slots: (string | null)[] = new Array(TEAM_SIZE).fill(null)
  // 同一排里战力高的站前面，与补位的先后无关
  const order = new Map(candidates.map((c, i) => [c.id, i]))
  const place = (row: AutoTeamCandidate[], from: number) =>
    row.sort((a, b) => order.get(a.id)! - order.get(b.id)!).forEach((c, i) => (slots[from + i] = c.id))
  place(rows.front, 0)
  place(rows.back, FRONT_SLOTS)
  return {
    slots,
    heroIds: slots.filter((id): id is string => id !== null),
    power: teamPowerOfSlots(save, slots),
  }
}

/**
 * 存档 → 竞技阵容快照。
 *
 * 只读**策略性**字段（星级 / 技能等级 / 遗物所属套装 / 铭文 / 竞技等级），
 * 不含任何 PVE 数值（等级 / 遗物强化等级 / 随机词条 / 永久加成）——
 * 从类型层面阻断竞技场的数值泄漏（铁律：PvP 数值隔离）。
 */
export function buildArenaSnapshot(save: SaveData): ArenaLoadout {
  const equipped = buildEquippedMap(save)
  const relicSetsByHero = Object.fromEntries(
    save.team.slots
      .filter((id): id is string => !!id)
      .map((id) => [
        id,
        (equipped.get(id) ?? []).map((r) => r ? RELIC_DEFS.get(r.defId)?.setId ?? null : null),
      ]),
  )
  return buildArenaLoadout({
    slots: save.team.slots,
    heroes: save.heroes,
    relicSetsByHero,
    runes: save.arena.runes ?? [],
    arenaLevel: save.arena.arenaLevel ?? 1,
  })
}
