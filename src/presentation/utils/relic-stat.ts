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

/** 遗物的暴击、暴伤是在队员原值上乘，写成「暴击 +6%」会被当成多 6 个百分点。套装说明用同一种写法 */
const RELATIVE_NAMES: Record<string, string> = {
  crit: '暴击率提高原值的',
  cdmg: '暴伤提高原值的',
}

/** 遗物词条的名称，后面接 `statText` */
export function relicStatName(mod: StatMod): string {
  return RELATIVE_NAMES[mod.stat] ?? statName(mod.stat)
}

/** 一条遗物词条的完整写法，如「攻击 +12.0%」「暴击率提高原值的 6.0%」 */
export function relicStatLine(mod: StatMod): string {
  return `${relicStatName(mod)} ${mod.stat in RELATIVE_NAMES ? '' : '+'}${statText(mod)}`
}

export function statText(mod: StatMod): string {
  // ⚠ 百分比走 `formatPercent`（core 的唯一口径），**不就地写 `(v*100).toFixed(1)`**
  //   ——两处各写一套必然会漂移（铁律 #4 / #8）。
  return mod.kind === 'pct' ? formatPercent(mod.value) : formatNumber(mod.value)
}
