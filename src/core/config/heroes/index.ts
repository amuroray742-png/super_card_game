/**
 * 英灵装配（§8.3）。
 *
 * 由名册 + 技能模板 + 个人面板偏向装配出完整 HeroDef。
 * 新增英灵只需在 roster.ts 追加条目，此处零改动（数据驱动铁律）。
 */
import type { HeroDef, Rarity, SlotKind, Stats } from '../../model/types.ts'
import { ROSTER, type RosterEntry, type Tier } from './roster.ts'
import { buildPassives, buildSkills } from '../skills.ts'
import { buildPveSkills } from '../pve-skills.ts'
import { getHeroTrait } from '../traits.ts'
import { archetypesUsedBy } from '../archetypes.ts'
import { getHeroPanel } from './panels.ts'
import { TIER_PROFILES, type TierProfile } from './tiers.ts'
import { portraitPath } from '../art.ts'
import { getBio } from '../../../content/bios/index.ts'

/**
 * 稀有度档位 → 基础属性与成长。
 *
 * ⚠ 基准本体在 `heroes/tiers.ts`（**唯一一份**）；
 *   每名英灵还会叠加自己的**个人面板偏向**（`config/heroes/panels.ts`），
 *   装配结果才是最终面板。
 */

const RARITY_TIER: Record<Rarity, Tier> = { N: 1, R: 2, SR: 3, SSR: 4 }

function preferredSlots(role: RosterEntry['role']): SlotKind[] {
  switch (role) {
    case '猛将':
      return ['front']
    case '统帅':
      return ['front', 'back']
    default:
      return ['back']
  }
}

/** 遗物套装偏好（按定位）—— 仅作推荐，不强制 */
function relicAffinity(role: RosterEntry['role']): string[] {
  switch (role) {
    case '猛将':
      return ['set_zhanshen', 'set_bingjie']
    case '统帅':
      return ['set_jiangtun', 'set_shangzhan']
    case '谋士':
      return ['set_tanpo', 'set_liuhe']
    case '医者':
      return ['set_huichun', 'set_shengming']
    case '器者':
      return ['set_jixie', 'set_lingqi']
  }
}

/**
 * 档位基准 + **个人面板偏向** ⇒ 最终面板。
 *
 * ⚠ 个人偏向在**装配期**就乘进去 ⇒ `HeroDef.baseStats` / `growth` 就是最终值，
 *   `resolveStats` 那一层完全不用知道「个人偏向」这件事（铁律 #2 保持）。
 *
 * ⚠ 竞技模式**不吃**个人偏向（走定位模板归一化，见 `resolveStats` 的 arena 分支）。
 */
function applyPanelBias(profile: TierProfile, entry: RosterEntry): {
  base: Stats
  growth: { atk: number; def: number; hp: number; spd: number }
} {
  const bias = getHeroPanel(entry.id)
  if (!bias) {
    return { base: { ...profile.base }, growth: { ...profile.growth } }
  }
  const b = bias.base
  const g = bias.growth
  return {
    base: {
      atk: profile.base.atk * (b.atk ?? 1),
      def: profile.base.def * (b.def ?? 1),
      hp: profile.base.hp * (b.hp ?? 1),
      spd: profile.base.spd * (b.spd ?? 1),
      crit: profile.base.crit + (bias.critFlat ?? 0),
      cdmg: profile.base.cdmg + (bias.cdmgFlat ?? 0),
    },
    growth: {
      atk: profile.growth.atk * (g.atk ?? 1),
      def: profile.growth.def * (g.def ?? 1),
      hp: profile.growth.hp * (g.hp ?? 1),
      spd: profile.growth.spd * (g.spd ?? 1),
    },
  }
}

function buildHero(entry: RosterEntry): HeroDef {
  const profile = TIER_PROFILES[entry.tier]
  const panel = applyPanelBias(profile, entry)
  const arenaSkills = buildSkills(entry.role, entry.ultimateEffect, entry.tier, entry.ultimate, entry.ultimateDesc)
  return {
    id: entry.id,
    name: entry.name,
    pinyin: entry.pinyin,
    era: entry.era,
    region: entry.region,
    rarity: entry.rarity,
    role: entry.role,
    element: entry.element,
    baseStats: panel.base,
    growth: panel.growth,
    skills: buildPveSkills(entry.id, arenaSkills),
    arenaSkills,
    passives: buildPassives(entry.role, entry.tier),
    trait: getHeroTrait(entry.id),
    detonates: archetypesUsedBy(entry.id),
    panel: getHeroPanel(entry.id),
    relicAffinity: relicAffinity(entry.role),
    bio: getBio(entry.id),
    portrait: portraitPath(entry.id),
    accent: entry.accent,
    preferredSlots: preferredSlots(entry.role),
  }
}

export const HEROES: readonly HeroDef[] = ROSTER.map(buildHero)

export const HERO_INDEX = new Map(HEROES.map((h) => [h.id, h]))

export function getHero(id: string): HeroDef {
  const hero = HERO_INDEX.get(id)
  if (!hero) throw new Error(`未知队员：${id}`)
  return hero
}

/** 按稀有度筛选 */
export function heroesByRarity(rarity: Rarity): HeroDef[] {
  return HEROES.filter((h) => h.rarity === rarity)
}

/** 抽卡池可选项（§6.9 竞技池统一开放；此处为 PVE 收集用） */
export function allHeroIds(): string[] {
  return HEROES.map((h) => h.id)
}

export { ROSTER, RARITY_TIER }
export type { RosterEntry, Tier }
