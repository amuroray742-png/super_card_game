import type { StatMod } from '../../core/model/types.ts'
import { formatNumber, formatPercent } from './format'

const STAT_NAMES: Record<string, string> = {
  atk: '攻击',
  def: '防御',
  hp: '生命',
  spd: '速度',
  crit: '暴击',
  cdmg: '暴伤',
}

export function statName(key: string): string {
  return STAT_NAMES[key] ?? key
}

export function statText(mod: StatMod): string {
  // ⚠ 百分比走 `formatPercent`（core 的唯一口径），**不就地写 `(v*100).toFixed(1)`**
  //   ——两处各写一套必然会漂移（铁律 #4 / #8）。
  return mod.kind === 'pct' ? formatPercent(mod.value) : formatNumber(mod.value)
}
