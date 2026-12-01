/**
 * **属性百分比展示口径**（六维面板的暴击 / 暴伤）。
 *
 * ⚠ 这条口径只有一份：`core/utils/format.ts` 的 `formatPercent`。
 *   表现层（详情页 / 速览抽屉 / 遗物详情）都从这里取，
 *   **不就地写 `(v * 100).toFixed(1)`**（两处各写一套必然会漂移）。
 */
import { describe, expect, it } from 'vitest'
import { formatNumber, formatPercent, formatRate } from '../../src/core/utils/format.ts'

describe('formatPercent（属性百分比 · 一位小数）', () => {
  it('小数 → 百分比', () => {
    expect(formatPercent(0.05)).toBe('5.0%')
    expect(formatPercent(0.5)).toBe('50.0%')
    expect(formatPercent(0)).toBe('0.0%')
    expect(formatPercent(1)).toBe('100.0%')
  })

  it('保留一位小数（暴击 4.04% 这类值要看得出来）', () => {
    expect(formatPercent(0.0404)).toBe('4.0%')
    expect(formatPercent(0.0728)).toBe('7.3%')
  })

  it('与概率公示口径 formatRate 分工明确（两位 vs 一位）', () => {
    expect(formatRate(0.05)).toBe('5.00%')
    expect(formatPercent(0.05)).toBe('5.0%')
  })

  it('百分比绝不能走 formatNumber（它会地板成 0）', () => {
    // 这是「暴击率显示成 0」那个坑的成因 —— 钉住它，防止有人改回去。
    expect(formatNumber(0.05)).toBe('0')
    expect(formatNumber(0.5)).toBe('0')
  })
})
