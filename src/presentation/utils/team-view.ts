/**
 * 阵位页的**纯函数口径**（表现层工具，无 DOM ⇒ 可单测）。
 *
 * ## 为什么要有它
 *
 * 阵位页要显示的东西**都是战斗 / 编队事实**：槽位归属、羁绊进度、
 * 「离激活还差几人」。这些事实**只能由 core 产出**（铁律 #2 / #4 / #16），
 * 表现层**不自己推导**。
 *
 * ⚠ **单一数据源**：
 * - 槽位号 = `save.team.slots` 的**真实槽位**（0-2 前排 / 3-5 后排）；
 * - 定位 / 五行 / 稀有度 / 立绘 = core 的 `HeroDef`（`HERO_INDEX`）；
 * - 等级 / 星级 = 存档里的 `HeroState`；
 * - 羁绊进度 = core 的 `BondState`（`computeBondState` 的产物）。
 *
 * ⚠ 本文件在 `presentation/` 层，**允许**碰存档结构（铁律 #1 的零 DOM 约束
 *   只管 `src/core/`）；但它**不碰 DOM**。
 */
import { HEROES, HERO_INDEX } from '../../core/config/heroes/index.ts'
import { ARCHETYPES } from '../../core/config/archetypes.ts'
import { heroArchetypes, type TeamArchetype } from '../../core/systems/archetype.ts'
import { TRIO_BY_HERO, TRIO_LIST, type TrioDef } from '../../core/config/trios.ts'
import {
  FRONT_SLOTS,
  preferredSlotForRole,
  slotKind,
  TEAM_SIZE,
  type BondState,
} from '../../core/systems/team.ts'
import { ARENA_CAPS } from '../../core/config/economy.ts'
import { formatPercent } from '../../core/utils/format.ts'
import { statName } from './relic-stat.ts'
import type { ArchetypeId, BondCondition, BondDef, HeroDef, Rarity, SaveData } from '../../core/model/types.ts'

// ─────────────────────────── 羁绊进度 ───────────────────────────

/**
 * 羁绊进度摘要。
 *
 * ⚠ `need` 取 `bond.condition.count`（4 种条件类型都有这个字段）：
 *   role / element / distinctElements / rarity 都是「攒够 N 个就激活」。
 */
export interface BondProgress {
  id: string
  name: string
  /** 条件说明（core 配置表原文，表现层不自己拼） */
  desc: string
  /** 效果说明（core 配置表原文） */
  effects: string[]
  /** 当前计数 */
  count: number
  /** 激活阈值 */
  need: number
  /** 还差几个（0 = 已激活） */
  missing: number
  /** 「还差几个」的完整说法（差的是人还是五行，按条件写） */
  missingText: string
  active: boolean
}

/** 条件要的是什么（量词在内） */
function bondUnit(cond: BondCondition): string {
  switch (cond.type) {
    case 'pair':
      return '位上阵'
    case 'role':
      return '名' + cond.role
    case 'element':
      return '名' + cond.element + '属性队员'
    case 'distinctElements':
      return '种五行'
    case 'rarity':
      return '名队员'
  }
}

/**
 * 羁绊状态 → 进度摘要（**还差几人**）。
 *
 * ⚠ 铁律 #27：养成规则必须在玩家眼前 —— 只写「2」玩家不知道要几个，
 *   所以这里把 `count / need` 与「还差 N」都算出来。
 */
export function bondProgressList(states: BondState[]): BondProgress[] {
  return states.map((s) => {
    const need = s.bond.condition.count
    const missing = Math.max(0, need - s.count)
    return {
      id: s.bond.id,
      name: s.bond.name,
      desc: s.bond.desc,
      effects: s.bond.effects.map((e) => e.desc),
      count: s.count,
      need,
      missing,
      missingText: `还差 ${missing} ${bondUnit(s.bond.condition)}`,
      active: s.active,
    }
  })
}

/**
 * 一条竞技羁绊在对局里**实际**给的属性加成。
 *
 * 由 `mods` 乘竞技系数算出，不用配置里的 `desc`：那里写的是折算前的数字。
 * `extra`（异常伤害、治疗、冷却）战斗没有读取，不列出来。
 */
export function arenaBondEffects(bond: BondDef): string[] {
  const out: string[] = []
  const byValue = new Map<number, string[]>()
  for (const mod of bond.effects.flatMap((e) => e.mods)) {
    // 暴击率是在原值上乘，写成「+6%」会被当成多 6 个百分点
    if (mod.stat === 'crit') out.push(`全队暴击率 ×${+(1 + mod.value * ARENA_CAPS.BOND_SCALE).toFixed(3)}`)
    else byValue.set(mod.value, [...(byValue.get(mod.value) ?? []), statName(mod.stat)])
  }
  for (const [value, names] of byValue) {
    out.push(`全队${names.join('、')} +${formatPercent(value * ARENA_CAPS.BOND_SCALE)}`)
  }
  return out
}

/** 竞技羁绊进度。没有任何实际加成的羁绊不列，免得让人白凑。 */
export function arenaBondProgressList(states: BondState[]): BondProgress[] {
  return bondProgressList(states)
    .map((b, i) => ({
      ...b,
      desc: `编入 ${b.need} ${bondUnit(states[i].bond.condition)}`,
      effects: arenaBondEffects(states[i].bond),
    }))
    .filter((b) => b.effects.length > 0)
}

/**
 * 离激活**最近**的那条羁绊（还差最少）。
 *
 * ⚠ 已激活的不算（玩家要的是「下一步能变强的地方」）。
 * ⚠ 没有待激活的羁绊时返回 `null`（页面据此不渲染提示行）。
 */
export function nearestBond(list: BondProgress[]): BondProgress | null {
  let best: BondProgress | null = null
  for (const b of list) {
    if (b.active || b.missing <= 0) continue
    if (!best || b.missing < best.missing) best = b
  }
  return best
}

/** 羁绊展示排序：已激活排前面，其余按「还差得少的」排前面 */
export function sortBondProgress(list: BondProgress[]): BondProgress[] {
  return list.slice().sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1
    if (a.missing !== b.missing) return a.missing - b.missing
    return a.name.localeCompare(b.name)
  })
}

// ─────────────────────────── 流派 ───────────────────────────

export type ArchetypeRole = 'maker' | 'user'
export interface ArchetypeMember {
  id: string
  name: string
  state: 'team' | 'owned' | 'missing'
}

/** 某个流派某一侧的全部队员，已上阵的在前，其次已持有。 */
export function archetypeMembers(save: SaveData, id: ArchetypeId, role: ArchetypeRole): ArchetypeMember[] {
  const side = role === 'maker' ? 'makes' : 'uses'
  const order = { team: 0, owned: 1, missing: 2 }
  return HEROES.filter((h) => heroArchetypes(h)[side].includes(id))
    .map((h) => memberOf(save, h))
    .sort((a, b) => order[a.state] - order[b.state])
}

function memberOf(save: SaveData, { id, name }: HeroDef): ArchetypeMember {
  return { id, name, state: save.team.slots.includes(id) ? 'team' : save.heroes[id] ? 'owned' : 'missing' }
}

export interface TrioProgress {
  trio: TrioDef
  members: ArchetypeMember[]
  /** 还差几位没上阵 */
  missing: number
}

export function trioProgress(save: SaveData, trio: TrioDef): TrioProgress {
  const members = trio.members.map((id) => memberOf(save, HERO_INDEX.get(id)!))
  return { trio, members, missing: members.filter((m) => m.state !== 'team').length }
}

/** 六组合击，已凑齐和差得少的排前面 */
export function trioProgressList(save: SaveData): TrioProgress[] {
  return TRIO_LIST.map((trio) => trioProgress(save, trio)).sort((a, b) => a.missing - b.missing)
}

/** 能放哪组合击，或者只差一位的那组差谁。离得远时不提。 */
export function trioHint(save: SaveData): { title: string; detail: string } | undefined {
  const list = trioProgressList(save)
  const ready = list.filter((t) => !t.missing)
  if (ready.length) {
    return {
      title: `可放合击「${ready.map((t) => t.trio.name).join('」「')}」`,
      detail: names(ready[0].members) + (ready.length > 1 ? '等' : ''),
    }
  }
  const near = list.filter((t) => t.missing === 1)
  if (!near.length) return
  // 手上有人能补的先说
  const last = (t: TrioProgress) => t.members.find((m) => m.state !== 'team')!
  const pick = near.find((t) => last(t).state === 'owned') ?? near[0]
  return {
    title: `合击「${pick.trio.name}」还差一位`,
    detail: (last(pick).state === 'owned' ? '可以换上' : '可以招募') + last(pick).name,
  }
}

/** 选人列表里的合击标签，同组已有人上阵才提示 */
export function trioTag(save: SaveData, heroId: string): string | undefined {
  const trio = TRIO_BY_HERO.get(heroId)
  if (trio?.members.some((id) => id !== heroId && save.team.slots.includes(id))) return '合击 ' + trio.name
}

/** 选人列表里的分工标签 */
export function archetypeTags(heroId: string): string[] {
  const hero = HERO_INDEX.get(heroId)
  if (!hero) return []
  const { makes, uses } = heroArchetypes(hero)
  return [...makes.map((id) => ARCHETYPES[id].name + '制造'), ...uses.map((id) => ARCHETYPES[id].name + '利用')]
}

export function archetypeNeed(team: TeamArchetype): string {
  if (team.formed) return team.chained ? '已成型，可连携' : '已成型，再上一人可连携'
  return team.need === 'user' ? '还差利用者' : team.need === 'maker' ? '还差制造者' : '未组'
}

const names = (heroes: { name: string }[], max = 3) =>
  heroes.slice(0, max).map((h) => h.name).join('、') + (heroes.length > max ? '等' : '')

/** 已成哪一套，或者差哪种人、手上谁能补。 */
export function archetypeHint(save: SaveData, teams: TeamArchetype[]): { title: string; detail: string } {
  const [best] = teams
  const flow = best.name + '流'
  if (best.formed) {
    const of = (ids: string[]) => names(ids.map((id) => HERO_INDEX.get(id) as HeroDef))
    const formed = teams.filter((t) => t.formed)
    const title = `已成${formed.map((t) => t.name).join('、')}流${formed.some((t) => t.chained) ? '，可连携' : ''}`
    return { title, detail: `${of(best.makers)}制造，${of(best.users)}引爆` }
  }
  if (!best.need) return { title: '还没有流派', detail: `${flow}要一名制造者和一名利用者` }
  const pool = archetypeMembers(save, best.id, best.need)
  const owned = pool.filter((m) => m.state === 'owned')
  return {
    title: `${flow}还差一名${best.need === 'user' ? '利用者' : '制造者'}`,
    detail: owned.length ? `可以换上${names(owned)}` : `可以招募${names(pool)}`,
  }
}

export interface FormationHint {
  kind: 'placement' | 'archetype' | 'trio' | 'bond'
  text: string
  /** 点开后直接去调整的槽位，没有就看羁绊抽屉 */
  slot?: number
}

/**
 * 阵位页顶上唯一的一行提示，只说最要紧的一件事：
 * 站位问题 > 流派 > 合击 > 搭档羁绊。其余在羁绊抽屉里。
 */
export function formationHint(save: SaveData, teams: TeamArchetype[], bonds: BondProgress[]): FormationHint {
  const rows = formationSlotRows(save)
  const empty = rows.filter((r) => !r.heroId)
  if (empty.length && Object.keys(save.heroes).length > TEAM_SIZE - empty.length) {
    return { kind: 'placement', text: `还有 ${empty.length} 个空位`, slot: empty[0].index }
  }
  // 前后排各有一人站反时才提，能换才算问题
  const wrong = (kind: 'front' | 'back') => rows.find((r) => r.heroId && r.kind === kind && r.recommended !== kind)
  const front = wrong('front')
  const back = wrong('back')
  if (front && back) return { kind: 'placement', text: `${front.name}和${back.name}该换位`, slot: front.index }

  if (teams[0].formed || teams[0].need) return { kind: 'archetype', text: archetypeHint(save, teams).title }
  const trio = trioHint(save)
  if (trio) return { kind: 'trio', text: trio.title }
  const near = nearestBond(bonds)
  return near
    ? { kind: 'bond', text: `羁绊「${near.name}」${near.missingText}` }
    : { kind: 'bond', text: '羁绊已全部激活' }
}

/** 关卡页那一行：当前队伍能不能用这个流派克制首领。 */
export function counterHint(save: SaveData, teams: TeamArchetype[], id: ArchetypeId): string {
  const team = teams.find((t) => t.id === id)!
  const { title, detail } = archetypeHint(save, [team])
  return team.formed ? `当前队伍${title}` : team.need ? `当前队伍${title}，${detail}` : `当前队伍没有，${detail}`
}

// ─────────────────────────── 槽位行 ───────────────────────────

/** 一个编队槽位（行） */
export interface FormationSlotRow {
  /** 真实槽位号（0-2 前排 / 3-5 后排） */
  index: number
  kind: 'front' | 'back'
  /** 同排里的第几格（1 起） */
  order: number
  /** 槽位上的英灵（空槽为 null） */
  heroId: string | null
  /** 英灵名（空槽为 ''） */
  name: string
  /** 立绘路径（取 core 的 `HeroDef.portrait`，表现层不自己拼） */
  portrait: string
  /** 稀有度（取 core 的 `HeroDef.rarity`） */
  rarity: Rarity
  level: number
  star: number
  /** 该英灵的推荐阵位（空槽沿用该槽的排） */
  recommended: 'front' | 'back'
}

/** 槽位文案（前排 1 / 后排 2 …） */
export function slotLabel(index: number): string {
  const kind = slotKind(index)
  const order = kind === 'front' ? index + 1 : index - FRONT_SLOTS + 1
  return `${kind === 'front' ? '前排' : '后排'} ${order}`
}

/**
 * 存档 → 6 个槽位行（**按真实槽位序**，前排 3 个在前）。
 *
 * ⚠ 槽位号**不是「队伍里的第几个」**——空槽位要留在原位，
 *   否则前排的人会被当成后排（铁律 #16）。
 */
export function formationSlotRows(save: SaveData): FormationSlotRow[] {
  const out: FormationSlotRow[] = []
  for (let index = 0; index < TEAM_SIZE; index++) {
    const id = save.team.slots[index] ?? null
    const def = id ? HERO_INDEX.get(id) : undefined
    const state = id ? save.heroes[id] : undefined
    const kind = slotKind(index)
    out.push({
      index,
      kind,
      order: kind === 'front' ? index + 1 : index - FRONT_SLOTS + 1,
      heroId: id,
      name: def?.name ?? '',
      portrait: def?.portrait ?? '',
      rarity: def?.rarity ?? 'N',
      level: state?.level ?? 1,
      star: state?.star ?? 1,
      recommended: def ? preferredSlotForRole(def.role) : kind,
    })
  }
  return out
}
