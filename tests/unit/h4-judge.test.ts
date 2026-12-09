/**
 * H4 判定的**纯逻辑**单测：三档判定 / Fisher 精确检验 / 变体自检。
 *
 * ⚠ **为什么必须有这组用例**：这三样东西是「**要不要改玩法**」的闸门。
 *   判定逻辑原本埋在 `collect.ts`（脚本，import 即执行）⇒ 阈值被人手改也拦不住
 *   （历史教训：显著性门槛一度被放到 0.2 ⇒ p = 0.155 这种**不显著**的样本
 *   会被判成「可拍板」⇒ 拿噪声改玩法）。
 *   ⇒ 抽成 `tools/h4/judge.ts` 的纯函数后，在这里把三条边界钉死。
 */
import { describe, expect, it } from 'vitest'
import {
  SIGNIFICANCE_P,
  VARIANT_CHECK_TOLERANCE,
  VERDICT_THRESHOLD_PP,
  checkVariant,
  fisherTwoSided,
  judgeH4,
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
