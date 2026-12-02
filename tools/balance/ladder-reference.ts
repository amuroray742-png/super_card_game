/**
 * 三队天梯的**参考玩家**定义（档位表 + 参考队伍构造）。
 *
 * ⚠ 为什么单独抽一个模块：
 *   标定脚本（`tools/balance/ladder.ts`）与守护单测
 *   （`tests/unit/ladder-balance.test.ts`）必须用**同一支队伍**，
 *   否则两边算的不是同一个数（铁律 #4 单一数据源 / 铁律 #41）。
 *   以前这套构造写在脚本里、单测根本没法引用 ⇒ 梯队锚点**长期无人看守**，
 *   于是出现了「锚点停在 12-01，数值又动过，梯队实际难度早就偏了」
 *   （实测第 2 层梯队 2 = 97% / 梯队 3 = 2%）而没人发现。
 *
 * 队伍构造口径（与 `tools/balance/reference-build.ts` 的主线参考队伍同构）：
 *   - 阵容：三套**固定**阵容（各 6 人，覆盖全部 5 个定位）；
 *   - 等级 / 星级 / 遗物强化：取自本文件的档位表；
 *   - 技能等级：走主线参考曲线 `referenceGearAt(level)`。
 */
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { generateRelic, makeRelicUid } from '../../src/core/systems/relic.ts'
import { preferredSlotForRole } from '../../src/core/systems/team.ts'
import { Rng } from '../../src/core/rng.ts'
import type { HeroRuntime, HeroState } from '../../src/core/model/types.ts'
import { referenceGearAt } from './reference-build.ts'
// 加载遗物配置（内部会注册到遗物索引）
import '../../src/core/config/relics.ts'

/** 模拟用的遗物 uid 计数器（不入存档，但同批内必须唯一） */
let relicSeq = 0

/**
 * 参考队伍的养成档位：等级 / 星级 / 遗物强化。
 *
 * 与 `LADDER.REFERENCE_LEVELS`（梯队层 → 预期等级）一一对应：
 * 等级越高，星级 / 遗物强化也越高（与主线投放曲线同向）。
 *
 * ⚠ **技能等级不在本表**——它走主线参考曲线 `referenceGearAt(level)`：
 *   那是**实测出来的「理性玩家技能轨迹」**（技能材料阀门之后，淬炼段打开、
 *   技能随等级一路推到 Lv50），是全项目**唯一**一份技能档位口径。
 *
 *   为什么必须共用：技能上限从 20 提到 50 之后，本表若继续写死
 *   「技能 15 / 18」，描述的参考玩家就比真实玩家弱一大截
 *   （真实玩家在 Lv164 / Lv193 的技能实测是 ~41 / ~49），
 *   梯队于是比标定的更简单。
 *
 * ⚠ **星级 / 遗物强化仍是梯队自己的曲线**（与主线参考曲线同向但不等值，
 *   早期梯队略强：Lv10 → 2★ / 遗物 Lv10，主线参考曲线是 1★ / 遗物 Lv4）。
 *   这两个维度**没有被阀门改动**，所以刻意不动——
 *   动它等于改梯队的难度设计，不是「修过期档位」。
 */
export interface LadderInvestment {
  level: number
  star: number
  relic: number
}

export const LADDER_INVESTMENTS: LadderInvestment[] = [
  { level: 10, star: 2, relic: 10 },
  { level: 31, star: 2, relic: 10 },
  { level: 62, star: 3, relic: 25 },
  { level: 78, star: 3, relic: 25 },
  { level: 108, star: 4, relic: 40 },
  { level: 133, star: 4, relic: 40 },
  { level: 164, star: 5, relic: 50 },
  { level: 193, star: 5, relic: 50 },
]

/** 该层参考队伍的技能等级（主线参考曲线 = 实测轨迹，单一数据源） */
export function ladderSkillAt(level: number): number {
  return referenceGearAt(level)[1]
}

/** 某层的完整档位（含派生出来的技能等级） */
export function ladderInvestmentAt(tierIndex: number): LadderInvestment & { skill: number } {
  const inv = LADDER_INVESTMENTS[tierIndex] ?? LADDER_INVESTMENTS[LADDER_INVESTMENTS.length - 1]
  return { ...inv, skill: ladderSkillAt(inv.level) }
}

/**
 * 三套**均衡阵容**（各 6 人，覆盖全部 5 个定位）。
 *
 * ⚠ 为什么固定阵容：12 名 SSR 的强度并不均匀（定位 / 五行 / 羁绊都不同），
 *   随便切一段会得到强弱差很大的队伍——同一档投入下通关率能从 3% 跳到 100%，
 *   标定结果全是阵容噪声。固定阵容后，唯一变量只剩**投入水平**。
 *
 * 三套阵容的定位覆盖一致 → 「三支不同队伍 vs 同一支队伍」的差值
 * 反映的是**阵容多样性**的边际收益，而不是投入差异。
 */
export const LADDER_REFERENCE_TEAMS: readonly string[][] = [
  ['xiangyu', 'alexander', 'hanxin', 'zhugeliang', 'archimedes', 'jeannedarc'],
  ['libai', 'hannibal', 'caesar', 'zhugeliang', 'zuchongzhi', 'jeannedarc'],
  ['xiangyu', 'napoleon', 'sunwu', 'zhugeliang', 'archimedes', 'jeannedarc'],
]

/** 构造某层的参考队伍（阵型与玩家实际摆法一致） */
export function ladderReferenceTeam(tierIndex: number, variant = 0): HeroRuntime[] {
  const inv = ladderInvestmentAt(tierIndex)
  const ids = LADDER_REFERENCE_TEAMS[variant % LADDER_REFERENCE_TEAMS.length]
  const rng = new Rng(20261110)
  const roster = ids.map((id) => HEROES.find((h) => h.id === id)!).filter(Boolean)
  const front = roster.filter((h) => preferredSlotForRole(h.role) === 'front')
  const back = roster.filter((h) => preferredSlotForRole(h.role) === 'back')
  const frontLine = [...front, ...back].slice(0, 3)
  const backLine = [...back, ...front].filter((h) => !frontLine.includes(h)).slice(0, 3)

  return [...frontLine, ...backLine].map((def, slot) => {
    const state: HeroState = {
      id: def.id,
      level: inv.level,
      exp: 0,
      star: inv.star,
      skillLevels: [inv.skill, inv.skill, inv.skill],
      shards: 0,
      coreAwakened: inv.star >= 4,
      obtainedAt: 0,
    }
    const setId = def.relicAffinity[0]
    const relics = Array.from({ length: 6 }, (_, i) => {
      relicSeq += 1
      return generateRelic(`${setId}_${(i % 5) + 1}`, rng, inv.relic, makeRelicUid(relicSeq))
    })
    return { def, state, relics, slot }
  })
}
