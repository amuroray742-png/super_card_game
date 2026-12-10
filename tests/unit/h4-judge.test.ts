/**
 * H4 判定的**纯逻辑**单测：四档判定 / Fisher 精确检验 / 变体自检。
 *
 * ⚠ **为什么必须有这组用例**：这几样东西是「**要不要改玩法**」的闸门。
 *   判定逻辑原本埋在 `collect.ts`（脚本，import 即执行）⇒ 阈值被人手改也拦不住
 *   （历史教训：显著性门槛一度被放到 0.2 ⇒ p = 0.155 这种**不显著**的样本
 *   会被判成「可拍板」⇒ 拿噪声改玩法）。
 *   ⇒ 抽成 `tools/h4/judge.ts` 的纯函数后，在这里把几条边界钉死。
 *
 * ⚠ **四档**（2026-12-10 起）：`below-threshold` / `not-significant` /
 *   **`confounded`**（主指标显著，但两组**首战胜率**差得显著 ⇒ 差异可能来自战斗运气）
 *   / `significant`。
 */
import { describe, expect, it } from 'vitest'
import {
  CONFOUND_MIN_DIFF_PP,
  MIN_PLAYED_PER_GROUP,
  SIGNIFICANCE_P,
  VARIANT_CHECK_TOLERANCE,
  VERDICT_THRESHOLD_PP,
  checkVariant,
  fisherTwoSided,
  judgeConfound,
  judgeH4,
  judgeH4WithConfound,
} from '../../tools/h4/judge.ts'

describe('H4 判定 · Fisher 精确检验', () => {
  it('完全分离时 p 极小', () => {
    expect(fisherTwoSided(12, 0, 0, 12)).toBeLessThan(0.05)
  })

  it('完全相同的两组 p = 1', () => {
    expect(fisherTwoSided(6, 6, 6, 6)).toBeCloseTo(1, 6)
  })

  it('11/12 对 7/12 不显著（历史踩过的坑：p ≈ 0.155）', () => {
    const p = fisherTwoSided(11, 1, 7, 5)
    expect(p).toBeGreaterThan(0.05)
    expect(p).toBeLessThan(0.2)
  })
})

describe('H4 判定 · 三档', () => {
  it('差异不足 15pp ⇒ 未达判据（维持现状）', () => {
    const v = judgeH4({ aStart: 5, aN: 12, bStart: 6, bN: 12 })
    expect(v.tier).toBe('below-threshold')
    expect(v.summary).toContain('继续暂缓')
  })
  it('差异够大但 p ≥ α ⇒ 统计上不显著 ⇒ 再跑一轮（不许拍板）', () => {
    const v = judgeH4({ aStart: 11, aN: 12, bStart: 7, bN: 12 })
    expect(Math.abs(v.diffPp)).toBeGreaterThanOrEqual(VERDICT_THRESHOLD_PP)
    expect(v.p).toBeGreaterThanOrEqual(SIGNIFICANCE_P)
    expect(v.tier).toBe('not-significant')
    expect(v.summary).toContain('再跑一轮')
    expect(v.summary).toContain('先不拍板')
  })

  it('差异够大且 p < α ⇒ 达标且显著 ⇒ 可拍板', () => {
    const v = judgeH4({ aStart: 12, aN: 12, bStart: 0, bN: 12 })
    expect(v.tier).toBe('significant')
    expect(v.p).toBeLessThan(SIGNIFICANCE_P)
    expect(v.summary).toContain('统计上显著')
  })

  it('显著性门槛必须是 0.05（不是 0.2）⇒ p ≈ 0.155 不许判成「可拍板」', () => {
    expect(SIGNIFICANCE_P).toBe(0.05)
    const v = judgeH4({ aStart: 11, aN: 12, bStart: 7, bN: 12 })
    expect(v.tier).not.toBe('significant')
  })
})

/**
 * 「首战胜率」这条混淆项（2026-12-10 拍板时加的一等公民）
 *
 * ⚠ **为什么必须单独测**：主指标的触发谓词是 `campaign.clearedStage >= 1`
 *   ⇒ 它**被首战胜率卡着** ⇒ 两组首战胜率一旦差得显著，主指标的差异就
 *   **可能整段来自战斗运气** ⇒ 这种情况下**不许拍板 B1**。
 */
describe('H4 判定 · 首战胜率混淆项', () => {
  /** 主指标显著：A 8/20 = 40%，B 18/20 = 90% ⇒ 差 50pp，p ≈ 0.0022 */
  const MAIN_SIGNIFICANT = { aStart: 8, aN: 20, bStart: 18, bN: 20 }

  it('主指标显著 + 首战胜率差 40pp 且其 p < α ⇒ 判成「混淆」⇒ 不可拍板', () => {
    const v = judgeH4WithConfound(MAIN_SIGNIFICANT, { aWin: 18, aN: 20, bWin: 10, bN: 20 })
    expect(v.confound.diffPp).toBeCloseTo(-40, 6)
    expect(v.confound.p).toBeLessThan(SIGNIFICANCE_P)
    expect(v.confound.confounding).toBe(true)
    expect(v.tier).toBe('confounded')
    expect(v.summary).toContain('不可拍板')
    expect(v.summary).toContain('战斗运气')
  })

  it('主指标显著 + 首战胜率只差 5pp ⇒ 不构成混淆 ⇒ 仍可拍板', () => {
    const v = judgeH4WithConfound(MAIN_SIGNIFICANT, { aWin: 12, aN: 20, bWin: 11, bN: 20 })
    expect(v.confound.confounding).toBe(false)
    expect(v.tier).toBe('significant')
    expect(v.summary).toContain('不构成显著混淆')
  })

  it('首战胜率差够大（25pp）但 p ≥ α ⇒ 不降级，但要写进「待排除的混淆」', () => {
    const v = judgeH4WithConfound(MAIN_SIGNIFICANT, { aWin: 12, aN: 20, bWin: 7, bN: 20 })
    expect(Math.abs(v.confound.diffPp)).toBeGreaterThanOrEqual(CONFOUND_MIN_DIFF_PP)
    expect(v.confound.p).toBeGreaterThanOrEqual(SIGNIFICANCE_P)
    expect(v.confound.confounding).toBe(false)
    expect(v.tier).toBe('significant')
    expect(v.summary).toContain('待排除的混淆')
  })

  it('有一组没人玩过（分母 0）⇒ 混淆项「判不了」⇒ 不能装作干净', () => {
    const v = judgeH4WithConfound(MAIN_SIGNIFICANT, { aWin: 0, aN: 0, bWin: 10, bN: 20 })
    expect(v.confound.applicable).toBe(false)
    expect(v.confound.confounding).toBe(false)
    expect(v.tier).toBe('significant')
    expect(v.summary).toContain('判不了')
  })

  it('主指标不显著时，混淆项照样要报出来（不许挑着报）', () => {
    const v = judgeH4WithConfound(
      { aStart: 11, aN: 20, bStart: 15, bN: 20 },
      { aWin: 18, aN: 20, bWin: 10, bN: 20 },
    )
    expect(v.tier).toBe('not-significant')
    expect(v.summary).toContain('再跑一轮')
    expect(v.summary).toContain('混淆项')
  })

  it('基础判定（judgeH4）**不会**返回 confounded ⇒ 现场必须用带混淆的那版', () => {
    const base = judgeH4(MAIN_SIGNIFICANT)
    expect(base.tier).toBe('significant')
    const full = judgeH4WithConfound(MAIN_SIGNIFICANT, { aWin: 18, aN: 20, bWin: 10, bN: 20 })
    expect(full.tier).toBe('confounded')
  })

  it('judgeConfound：分母为 0 ⇒ applicable = false（不是「没有混淆」）', () => {
    const c = judgeConfound({ aWin: 0, aN: 0, bWin: 0, bN: 0 })
    expect(c.applicable).toBe(false)
    expect(c.confounding).toBe(false)
    expect(c.p).toBe(1)
  })

  it('混淆门槛与主指标判据同值（15pp）⇒ 低于它的差异不足以推翻一条显著结论', () => {
    expect(CONFOUND_MIN_DIFF_PP).toBe(VERDICT_THRESHOLD_PP)
  })
})

/**
 * 样本量门槛（2026-12-10 补）
 *
 * ⚠ **为什么必须有**：实测只跑 1 个人时，脚本照样打出
 *   「**未达判据：两组差异不足 15pp ⇒ H4 未被证实 ⇒ B1 继续暂缓**」
 *   —— 一句**看着像结论**的话，底下只有 1 个样本。
 *   ⇒ 「H4 未被证实」和「H4 已被证实」一样，都必须建立在够大的样本上。
 */
describe('H4 判定 · 样本量门槛', () => {
  it('任一组实际玩过的人数 < 10 ⇒ 判成「样本不足」，不给任何结论', () => {
    const v = judgeH4WithConfound(
      { aStart: 1, aN: 20, bStart: 0, bN: 20, aPlayed: 1, bPlayed: 0 },
      { aWin: 1, aN: 1, bWin: 0, bN: 0 },
    )
    expect(v.tier).toBe('insufficient-sample')
    expect(v.summary).toContain('样本不足')
    expect(v.summary).toContain('先继续叫人')
    // ⚠ **不许**出现「像结论」的话术（结论档的措辞）
    //   （注意：提醒句里会出现「不能说 H4 未被证实」这种字样 ⇒ 只查结论档的原文）
    expect(v.summary).not.toContain('未达判据')
    expect(v.summary).not.toContain('继续暂缓')
    expect(v.summary).not.toContain('再跑一轮')
  })

  it('两组都 ≥ 10 人 ⇒ 正常给出结论档（不再被样本量挡住）', () => {
    const v = judgeH4WithConfound(
      { aStart: 5, aN: 20, bStart: 6, bN: 20, aPlayed: 12, bPlayed: 14 },
      { aWin: 6, aN: 12, bWin: 7, bN: 14 },
    )
    expect(v.tier).not.toBe('insufficient-sample')
    expect(v.tier).toBe('below-threshold')
  })

  it('基础判定也守这条门槛（不靠「现场记得用带混淆那版」）', () => {
    const v = judgeH4({ aStart: 0, aN: 20, bStart: 0, bN: 20, aPlayed: 2, bPlayed: 3 })
    expect(v.tier).toBe('insufficient-sample')
  })

  it('门槛是每组 10 人', () => {
    expect(MIN_PLAYED_PER_GROUP).toBe(10)
  })
})

describe('H4 判定 · 变体自检（与抽数无关的口径）', () => {
  it('池子差 14,000 ⇒ 变体生效', () => {
    const r = checkVariant(6_310, 20_310, 14_000)
    expect(r.ok).toBe(true)
    expect(r.gap).toBe(14_000)
  })

  it('签到 +300 这类小额收入差异在容差内 ⇒ 仍算生效', () => {
    expect(checkVariant(6_300, 20_300, 14_000).ok).toBe(true)
    expect(VARIANT_CHECK_TOLERANCE).toBeGreaterThanOrEqual(300)
  })

  it('两组池子一样 ⇒ 变体没生效 ⇒ 必须报出来', () => {
    expect(checkVariant(6_310, 6_310, 14_000).ok).toBe(false)
  })

  it('抽数不同也不影响池子差（结余 + 已花 两项同向变动）', () => {
    // A 组抽 1 次十连（结余 3,300 + 已花 3,000 = 6,300）；B 组抽 3 次（结余 11,300 + 已花 9,000 = 20,300）
    const aPool = 3_300 + 3_000
    const bPool = 11_300 + 9_000
    expect(checkVariant(aPool, bPool, 14_000).ok).toBe(true)
  })
})
