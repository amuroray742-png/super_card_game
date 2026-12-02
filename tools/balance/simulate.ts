/**
 * 数值模拟（Phase 10 / §18）。
 *
 * 输出两张对比图的数据：
 *   1. 关卡难度曲线（310 关的战力门槛）
 *   2. 养成曲线（不同投入下的编队战力）
 *
 * 两者交叉点 = 卡关点，是数值调参的核心依据。
 */
import { STAGES } from '../../src/core/config/stages.ts'
import { ARENA_CAPS, ARENA_TEMPLATES, STAGE } from '../../src/core/config/economy.ts'
import { computePower, resolveStats } from '../../src/core/systems/stats.ts'
import { getHeroPassiveMods } from '../../src/core/systems/growth.ts'
import { getHeroSetMods } from '../../src/core/systems/relic.ts'
import { getTeamPower, getBondMods, preferredSlotForRole } from '../../src/core/systems/team.ts'
import { generateRelic, makeRelicUid } from '../../src/core/systems/relic.ts'
import { Rng } from '../../src/core/rng.ts'
import { HEROES } from '../../src/core/config/heroes/index.ts'
// 加载遗物 / 敌人配置（内部会注册到各自索引）
import '../../src/core/config/relics.ts'
import '../../src/core/config/enemies.ts'
import type { HeroRuntime, HeroState } from '../../src/core/model/types.ts'
// 养成档位的**唯一来源**（与难度标定、守护单测同一把尺，铁律 #4）
import { referenceGearAt } from './reference-build.ts'

/** 模拟用的遗物 uid 计数器（不入存档，但同批内必须唯一） */
let relicSeq = 0

/** 构造一支指定投入水平的队伍 */
function buildTeam(
  level: number,
  star: number,
  skillLevel: number,
  relicLevel: number,
): HeroRuntime[] {
  const rng = new Rng(20261110)
  const roster = HEROES.filter((h) => h.rarity === 'SSR').slice(0, 6)
  // 按定位排阵：猛将 / 统帅在前排，谋士 / 医者 / 器者在后排
  // —— 目标选择按槽位序并列判定，前排先挨打，站位会直接影响模拟结果，
  //    所以模拟用的阵型必须和玩家实际会摆的一致。
  //
  // 前排占 slot 0-2、后排占 slot 3-5（与 FRONT_SLOTS 一致），
  // 前排不足 3 人时由后排补位——这正是玩家在编队页的实际摆法。
  const front = roster.filter((h) => preferredSlotForRole(h.role) === 'front')
  const back = roster.filter((h) => preferredSlotForRole(h.role) === 'back')
  const frontLine = [...front, ...back].slice(0, 3)
  const backLine = [...back, ...front].filter((h) => !frontLine.includes(h)).slice(0, 3)
  const ordered = [...frontLine, ...backLine]

  return ordered.map((def, slot) => {
    const state: HeroState = {
      id: def.id,
      level,
      exp: 0,
      star,
      skillLevels: [skillLevel, skillLevel, skillLevel],
      shards: 0,
      coreAwakened: star >= 4,
      obtainedAt: 0,
    }
    const setId = def.relicAffinity[0]
    const relics = Array.from({ length: 6 }, (_, i) => {
      const relicDef = `${setId}_${(i % 5) + 1}`
      relicSeq += 1
      return generateRelic(relicDef, rng, relicLevel, makeRelicUid(relicSeq))
    })
    return { def, state, relics, slot }
  })
}

/** 某个养成投入下的编队战力 */
function powerAt(
  level: number,
  star: number,
  skillLevel: number,
  relicLevel: number,
  permBoost = 0,
): number {
  const team = buildTeam(level, star, skillLevel, relicLevel)
  const progressMods =
    permBoost > 0
      ? (['atk', 'def', 'hp', 'spd'] as const).map((stat) => ({
          stat,
          kind: 'pct' as const,
          value: permBoost,
          zone: 'progress' as const,
        }))
      : []
  return getTeamPower(team, { mode: 'pve', teamMods: { progress: progressMods } })
}

function fmt(n: number): string {
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)}亿`
  if (n >= 1e4) return `${(n / 1e4).toFixed(2)}万`
  return n.toFixed(0)
}

/** 找到玩家战力恰好能推进到的最高关卡 */
function stageForPower(power: number): number {
  let best = 0
  for (const stage of STAGES) {
    if (stage.powerRequired <= power) best = stage.id
    else break
  }
  return best
}

console.log('='.repeat(78))
console.log('《超级圣杯战争》数值模拟报告')
console.log('='.repeat(78))

// ── 1. 关卡难度曲线 ──
const totalSpan = STAGES[STAGES.length - 1].powerRequired / STAGES[0].powerRequired
console.log('\n【关卡难度曲线】共 %d 关，总跨度 %s 倍\n', STAGES.length, totalSpan.toExponential(2))

console.log('  关卡区间        战力门槛        章节倍率')
for (let chapter = 1; chapter <= STAGE.CHAPTERS; chapter++) {
  const first = STAGES.find((s) => s.chapter === chapter && s.index === 1)!
  const last = STAGES.find((s) => s.chapter === chapter && s.isBoss)!
  // 章节倍率 = 本章 BOSS 门槛 / 上一章 BOSS 门槛（逐章锚点，不再是统一指数）
  const ratio =
    chapter === 1
      ? last.powerRequired / first.powerRequired
      : last.powerRequired / STAGES.find((s) => s.chapter === chapter - 1 && s.isBoss)!.powerRequired
  console.log(
    `  第${String(chapter).padStart(2)}章 1-${String(last.index).padStart(2)}   ` +
      `${fmt(first.powerRequired).padStart(8)} → ${fmt(last.powerRequired).padStart(8)}   ` +
      `×${ratio.toFixed(2)}`,
  )
}

// ── 2. 养成曲线 ──
console.log('\n【养成曲线】6 人编队战力（按投入水平）\n')

/**
 * 展示用的投入档位：[等级, 永久加成]
 *
 * ⚠ 星级 / 技能等级 / 遗物强化等级**不在这里另写一份**——
 *   一律走 `referenceGearAt(level)` 取（与难度标定 `recalibrate.ts`、
 *   守护单测 `stage-balance.test.ts` 同一把尺，铁律 #4 单一数据源）。
 *
 *   以前这里硬编码了一份副本：技能上限从 20 提到 50 之后它就过期了——
 *   「满养成」那一行还写着技能 20 ⇒ 报告里的最大战力被系统性低估，
 *   卡点分析与竞技预校都跟着失真。
 *
 * 永久加成是**玩家维度**（不在参考标定口径内），仍保留在本表。
 */
const profiles: Array<[number, number]> = [
  [1, 0],
  [30, 0],
  [60, 0],
  [120, 0.03],
  [180, 0.09],
  [240, 0.18],
  [240, 0.6],
]

console.log('  等级  星级  技能  遗物强化  永久加成     战力         可推进至')
console.log('  ' + '-'.repeat(66))

for (const [level, boost] of profiles) {
  const [star, skill, relic] = referenceGearAt(level)
  const power = powerAt(level, star, skill, relic, boost)
  const stage = stageForPower(power)
  console.log(
    `  ${String(level).padStart(4)}  ${String(star).padStart(4)}  ${String(skill).padStart(4)}  ` +
      `${String(relic).padStart(8)}  ${(boost * 100).toFixed(0).padStart(7)}%   ${fmt(power).padStart(10)}   第 ${stage} 关`,
  )
}

// ── 3. 卡点分析 ──
console.log('\n【卡点分析】各投入水平的卡关位置\n')
for (const [level, boost] of profiles) {
  const [star, skill, relic] = referenceGearAt(level)
  const power = powerAt(level, star, skill, relic, boost)
  const stage = stageForPower(power)
  const next = STAGES.find((s) => s.id === stage + 1)
  const gap = next ? next.powerRequired / Math.max(1, power) : 1
  console.log(
    `  Lv${String(level).padStart(3)}/${star}★ → 卡在第 ${String(stage).padStart(3)} 关` +
      (next ? `，距第 ${next.id} 关还需 ×${gap.toFixed(2)} 战力` : '（已通关）'),
  )
}

// ── 4. 竞技平衡预校（§15.1 隔离阈值） ──
console.log('\n【竞技平衡预校】养成差距 → 归一化后战力差（阈值 15%）\n')

// 「裸装 / 满养成」两支队伍同样走参考档位（不再硬编码技能 20）。
const [nakedStar, nakedSkill, nakedRelic] = referenceGearAt(1)
const [maxStar, maxSkill, maxRelic] = referenceGearAt(240)
const naked = buildTeam(1, nakedStar, nakedSkill, nakedRelic)
const maxed = buildTeam(240, maxStar, maxSkill, maxRelic)

const arenaProfile = {
  runeSlots: 3,
  passiveScale: ARENA_CAPS.PASSIVE_SCALE,
  skillScale: ARENA_CAPS.SKILL_SCALE,
  setScale: ARENA_CAPS.SET_SCALE,
  bondScale: ARENA_CAPS.BOND_SCALE,
  // ⚠ 模板必须**引用** core 的那一份，不能在这里另抄一份：
  //   抄一份就等于有第二套竞技模板，改了配置这里还在用旧值，
  //   隔离阈值就成了「对着旧模板测新模板」（铁律 #4 单一数据源）。
  templates: ARENA_TEMPLATES,
}

function arenaTeamPower(team: HeroRuntime[]): number {
  const bondMods = getBondMods(team)
  return team.reduce((acc, hero) => {
    const stats = resolveStats(
      hero,
      { mode: 'arena', arenaProfile, seed: 1, teamMods: { bond: bondMods } },
      { passives: getHeroPassiveMods(hero), setMods: getHeroSetMods(hero) },
    )
    return acc + computePower(stats)
  }, 0)
}

const pveNaked = getTeamPower(naked, { mode: 'pve' })
const pveMaxed = getTeamPower(maxed, { mode: 'pve' })
const arenaNaked = arenaTeamPower(naked)
const arenaMaxed = arenaTeamPower(maxed)

const pveRatio = pveMaxed / pveNaked
const arenaRatio = arenaMaxed / arenaNaked
const arenaDiffPct = Math.abs(arenaRatio - 1) * 100

console.log(`  PVE 模式：裸装 ${fmt(pveNaked)} → 满养成 ${fmt(pveMaxed)}（×${pveRatio.toFixed(1)}）`)
console.log(`  竞技模式：裸装 ${fmt(arenaNaked)} → 满养成 ${fmt(arenaMaxed)}（×${arenaRatio.toFixed(3)}）`)
console.log(`  归一化后战力差：${arenaDiffPct.toFixed(2)}%  ${arenaDiffPct < 15 ? '✓ 通过' : '✗ 超过 15% 阈值'}`)

console.log('\n' + '='.repeat(78))
