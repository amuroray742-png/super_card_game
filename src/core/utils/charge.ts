/**
 * **终结技蓄力**的文案与口径（唯一来源）。
 *
 * ## 为什么单独一个模块
 *
 * 蓄力机制有两处必须**永远一致**：
 *
 * 1. **战斗里的实际行为**（产几格、要几格才能放）——`core/systems/battle.ts`；
 * 2. **玩家看到的说明**（技能说明、战报、阵位页提示）——表现层。
 *
 * ⚠ 历史上这两处各写一套：战斗里硬编码 `charge + 1`，技能说明里一个字都没提
 *   ⇒ 玩家完全看不到「终结技要蓄几格才能放」这条**会改变战斗结果**的规则
 *   （铁律 #27：养成规则必须在玩家眼前）。
 *
 * 本模块把「文案怎么写」和「数字从哪来」收成一处：
 * 所有数字一律由 `BATTLE` 插值生成，**不写字面量**——
 * 改 `BATTLE.ULTIMATE_CHARGE_MAX` 或 `BATTLE.SKILL_CHARGE_PRODUCE`，
 * 说明文案自动跟着变，不会出现「说明写 3 格、实际要 4 格」。
 *
 * ## 铁律
 *
 * - **零 DOM 依赖**（铁律 #1）⇒ 可在 Node 下直接单测；
 * - **不 import 表现层**（铁律 #16）⇒ 战斗事实由 core 独家产出。
 */
import { BATTLE } from '../config/economy.ts'
import type { SkillKind } from '../model/types.ts'

/**
 * 某类技能**产生的蓄力格数**。
 *
 * ⚠ 终结技产 0 格——它释放时把蓄力清零，不产格。
 */
export function chargeProduceOf(kind: SkillKind): number {
  return BATTLE.SKILL_CHARGE_PRODUCE[kind]
}

/**
 * **技能说明里的蓄力提示**（追加在 `desc` 末尾）。
 *
 * - 普攻 / 战技：`使用后蓄力 +1 格。`
 * - 终结技：`蓄满 3 格后可释放。`
 *
 * ⚠ 文案里的数字一律由配置插值（`BATTLE`）——不许写字面量。
 */
export function chargeHintOf(kind: SkillKind): string {
  if (kind === 'ultimate') {
    return `蓄满 ${BATTLE.ULTIMATE_CHARGE_MAX} 格后可释放。`
  }
  return `使用后蓄力 +${chargeProduceOf(kind)} 格。`
}

/**
 * **蓄力进度文案**（战报里的「蓄力 2/3」角标）。
 *
 * ⚠ 表现层不自己拼这个字符串（铁律 #4：单一数据源）。
 */
export function chargeProgressText(cur: number, max: number): string {
  return `蓄力 ${cur}/${max}`
}

/**
 * **阵位页那一行规则摘要**。
 *
 * ⚠ 阵位页是**开战前**的页面，蓄力是**每场战斗内**的状态（每场从 0 开始），
 *   所以阵位页**没有真实进度可显示**，只能显示这条**全局规则**
 *   （规则对全部英灵都一样，显示一次即可）。
 */
export function chargeRuleText(): string {
  const max = BATTLE.ULTIMATE_CHARGE_MAX
  const normal = chargeProduceOf('normal')
  const battle = chargeProduceOf('battle')
  return `终结技：蓄满 ${max} 格后释放 · 普攻 +${normal} 格 · 战技 +${battle} 格`
}
