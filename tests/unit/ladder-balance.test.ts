/**
 * 三队天梯梯队的**实战**守护（`LADDER.SCALE_ANCHORS`）。
 *
 * ⚠ 为什么要单测真实战斗：梯队锚点是「逐梯队二分出来的敌方缩放」，
 *   战力数字（computePower）**不跑战斗**，而且 6v6 对缩放极其敏感
 *   （实测缩放从 0.75× 提到 1.0×，通关率就从 90% 掉到 0%）。
 *   锚点一旦与真实难度脱节，界面上的段位分就会出现「稳拿 / 拿不到」的断层，
 *   而**没有任何报错**。
 *
 * ⚠ 这条守护是被一次真实事故逼出来的：
 *   梯队锚点停在 2026-12-01 的标定值，之后数值又动过（技能材料阀门等），
 *   锚点没跟着重标 ⇒ 实测第 2 层梯队 2 = 97% / 梯队 3 = 2%
 *   （目标 65% / 40%）——**半年没人发现**，因为梯队**一个数值单测都没有**。
 *
 * 本文件守护三条不变量：
 *   1. **逐格通关率贴住目标**（梯队 1 ≈ 90% / 梯队 2 ≈ 65% / 梯队 3 ≈ 40%）。
 *      容差按 16 场的二项噪声给，能抓住「差 40 个百分点」这种断层，
 *      又不会被随机波动误伤。
 *   2. **层与层之间难度不倒挂**：上一层的最大缩放 < 下一层的最小缩放。
 *   3. **参考队伍的技能等级跟着主线实测轨迹走**——不许再写死旧口径
 *      （技能上限 20 → 50 之后，旧口径会系统性低估真实玩家）。
 *
 * ⚠ 参考队伍（阵容 / 等级 / 星级 / 技能 / 遗物）由
 *   `tools/balance/ladder-reference.ts` 独家产出，
 *   与 `npm run balance:ladder -- --calibrate` 的标定口径**完全一致**——
 *   两边算的不是同一支队伍，这条守护就白守了（铁律 #4 单一数据源）。
 */
import { describe, expect, it } from 'vitest'
import { LADDER } from '../../src/core/config/economy.ts'
import { LADDER_TIERS } from '../../src/core/config/ladder.ts'
import { getEnemy } from '../../src/core/config/enemies.ts'
import { simulateWinRate } from '../../src/core/systems/battle.ts'
import {
  ladderInvestmentAt,
  ladderReferenceTeam,
} from '../../tools/balance/ladder-reference.ts'
import { referenceGearAt } from '../../tools/balance/reference-build.ts'
import '../../src/core/config/relics.ts'

/**
 * 每格跑多少场。
 *
 * ⚠ 40 场是权衡出来的：`simulateWinRate` 的种子是固定的（`12345 + i`），
 *   所以这条守护**完全可复现**、不会随机翻车；
 *   场次只影响「测得多不多细」与「跑得快不快」。
 *   24 格 × 40 场 ≈ 1 秒，容差按 40 场的二项噪声给。
 */
const TRIALS = 40

/**
 * 三个梯队的目标通关率与容差带。
 *
 * ⚠ 容差是按「40 场的二项噪声」给的（σ = √(p(1-p)/n)，取 ±2σ），
 *   不是拍脑袋：
 *   真实标定值（每格 120 场实测）梯队 1 = 90~94% / 梯队 2 = 56~79% /
 *   梯队 3 = 30~50%，全部落在带内；而事故现场那组
 *   （梯队 2 = 97% / 梯队 3 = 2%）**明确落在带外**——这条守护能抓住它。
 */
const BANDS: Array<{ min: number; max: number }> = [
  { min: 0.7, max: 1 },
  { min: 0.4, max: 0.88 },
  { min: 0.15, max: 0.7 },
]

describe('三队天梯 · 梯队难度实战守护', () => {
  for (let t = 0; t < LADDER_TIERS.length; t++) {
    it(`第 ${t} 层：逐梯队通关率贴住目标（90% / 65% / 40%）`, () => {
      const tier = LADDER_TIERS[t]
      const team = ladderReferenceTeam(t, 0)
      const inv = ladderInvestmentAt(t)
      for (let s = 0; s < tier.squads.length; s++) {
        const enemies = tier.squads[s].enemyIds.map((id) => getEnemy(id))
        const rate = simulateWinRate(
          {
            allies: team,
            enemies,
            enemyScale: LADDER.SCALE_ANCHORS[t][s],
            ctx: { mode: 'pve' },
          },
          TRIALS,
        ).winRate
        const band = BANDS[s]
        expect(
          rate,
          `第 ${t} 层梯队 ${s + 1} 通关率 ${(rate * 100).toFixed(0)}% 越界`
            + `（目标 ${Math.round(band.min * 100)}~${Math.round(band.max * 100)}%，`
            + `参考 L${inv.level}/${inv.star}★/技${inv.skill}，`
            + `缩放 ${LADDER.SCALE_ANCHORS[t][s]}）`,
        ).toBeGreaterThanOrEqual(band.min)
        expect(
          rate,
          `第 ${t} 层梯队 ${s + 1} 通关率 ${(rate * 100).toFixed(0)}% 越界`
            + `（目标 ${Math.round(band.min * 100)}~${Math.round(band.max * 100)}%）`,
        ).toBeLessThanOrEqual(band.max)
      }
    })
  }

  it('层与层之间难度不倒挂（上一层的最大缩放 < 下一层的最小缩放）', () => {
    for (let t = 0; t < LADDER_TIERS.length - 1; t++) {
      const upper = Math.max(...LADDER.SCALE_ANCHORS[t])
      const lower = Math.min(...LADDER.SCALE_ANCHORS[t + 1])
      expect(
        upper,
        `第 ${t} 层最大缩放 ${upper} 不该高于第 ${t + 1} 层最小缩放 ${lower}`,
      ).toBeLessThan(lower)
    }
  })

  it('参考队伍的技能等级跟着主线实测轨迹走（不许再写死旧口径）', () => {
    for (let t = 0; t < LADDER_TIERS.length; t++) {
      const inv = ladderInvestmentAt(t)
      expect(inv.skill, `第 ${t} 层的技能等级没有走主线参考曲线`).toBe(
        referenceGearAt(inv.level)[1],
      )
    }
    // 顶层参考玩家必须已经吃到阀门带来的淬炼段（旧口径写死 18 ⇒ 整条曲线偏弱）
    expect(ladderInvestmentAt(LADDER_TIERS.length - 1).skill).toBeGreaterThanOrEqual(40)
  })
})
