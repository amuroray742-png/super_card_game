/**
 * 格式化工具（纯函数，不含规则判断）。
 *
 * 单一数据源：表现层 `src/presentation/utils/format.ts` 改为从这里再导出，
 * 动作层（core）生成的提示文案与界面显示用**同一套**格式化口径。
 */

/** 大数格式化：万 / 亿 */
export function formatNumber(n: number): string {
  const v = Math.floor(n)
  if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`
  if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`
  return v.toLocaleString('en-US')
}

/** 百分比，保留两位小数（概率公示强制口径） */
export function formatRate(v: number): string {
  return `${(v * 100).toFixed(2)}%`
}

/**
 * **属性百分比**，保留一位小数。
 *
 * 用于**以小数存储的属性**的展示：`crit`（暴击率）/ `cdmg`（暴击伤害）等
 * （`Stats` 里存的是 0.05 / 0.5 这种小数，不是 5 / 50）。
 *
 * ⚠ **百分比绝不能走 `formatNumber`**：它内部 `Math.floor`，
 *   `formatNumber(0.05)` 会得到 `"0"` ⇒ 暴击率会显示成 0。
 *
 * 与 `formatRate` 的分工：`formatRate` = **概率公示**（两位小数）；
 * `formatPercent` = **属性展示**（一位小数）。
 */
export function formatPercent(v: number): string {
  return `${(v * 100).toFixed(1)}%`
}

/** 战力简写 */
export function formatPower(n: number): string {
  return formatNumber(n)
}

/** 百分比（整数，用于 UI 进度） */
export function percent(part: number, total: number): number {
  if (total <= 0) return 0
  return Math.max(0, Math.min(100, (part / total) * 100))
}

/** 秒 → 时分 */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h} 小时 ${m} 分`
  if (m > 0) return `${m} 分钟`
  return `${s} 秒`
}
