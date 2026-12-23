/**
 * 数值脚本的「教学前置」—— 让被模拟的玩家**已经走完强制引导**。
 *
 * ## 为什么必须有这一步（2026-12-14 对账挖出的**静默**缺陷）
 *
 * `applyAction` 入口有教学闸门（`isActionRestricted`）：模块教学未完成时，
 * **该模块自身的动作会被拒收**。数值脚本会踩到其中两个：
 *
 * | 被拒的动作 | 所属教学 | 后果 |
 * |---|---|---|
 * | `relic.autoEquip` | 遗物装备与仓库 | 装备恒为空 ⇒ 养成只强化「已装备」遗物 ⇒ **遗物线整条死掉** |
 * | `idle.setChannel` | 主线补给 | 挂机目标停在默认值 ⇒ 掷奖 4,725/天 掉到 3,155/天 |
 *
 * 数值脚本没有界面，**永远发不出 `tutorial.ack`** ⇒ 闸门永不解除。
 *
 * 实测后果（`npm run balance:recalibrate`）：
 * - 被咬住：40 天只到第 309 关、满级战力 7,333,161、遗物等级恒为 0；
 * - 补上这一步：39 天通关、战力 14,375,754，且与 12-02 的机读基线**逐字节一致**。
 *
 * ⚠ **它不报错**：脚本收到的是 `ok: false`，而调用处没有人检查返回值 ⇒
 *   回收判定照样输出「✓ 全部通过」，数字只是偏悲观。所以必须「前置补齐 + 断言」两道防线。
 *
 * ## 口径
 *
 * 与 E2E 的 `markModulesDone`（`tests/e2e/helpers.ts`）一致：
 * **真人必然被强制引导走完**，模拟里的玩家不该比真人更弱。
 * 这不是「给玩家开挂」，而是「别把引导的锁算进数值曲线」。
 */
import { TUTORIAL_MODULES } from '../../src/core/config/tutorial.ts'
import type { SaveData } from '../../src/core/model/types.ts'

/**
 * 把 19 条模块教学全部标记为已完成（开场进度一并置为「已结束」）。
 *
 * ⚠ 必须在 `createNewSave()` **之后、任何业务动作之前**调用：
 *   动作一跑就可能触发模块（触发谓词是状态谓词，例如「有遗物 ∧ 有队员」），
 *   而闸门从触发那一刻起生效。
 *
 * ⚠ 语义与测试侧的两份助手**逐位相同**（本文件的作用域只有 tools，
 *   不能反向 import 测试代码）：`tests/unit/helpers.ts` 的 `markTutorialDone`、
 *   `tests/e2e/helpers.ts` 的 `markModulesDone`。
 */
export function completeAllTutorials(save: SaveData): void {
  save.tutorial.openingStep = 4
  for (const def of TUTORIAL_MODULES) {
    save.tutorial.modules[def.id] = { started: true, done: true }
  }
}

/**
 * **不变量断言**：仓库里有遗物、却一件都没装备 ⇒ 教学闸门又咬住了（或换装链路被改坏）。
 *
 * ⚠ 只在**模拟结束时**调用：开局第一天还没拿到遗物是合法的空仓库。
 *   一旦「仓库非空 ∧ 装备为空」，就绝不可能是理性玩家的正常状态 ——
 *   必须当场报错，否则数字会静默偏悲观（历史教训：遗物线整条死掉，39 天通关变 40 天 309 关）。
 */
export function assertRelicLineAlive(save: SaveData, label: string): void {
  const equipped = Object.keys(save.equipped).length
  if (save.relics.length > 0 && equipped === 0) {
    throw new Error(
      `[${label}] 仓库里有 ${save.relics.length} 件遗物，却一件都没装备 —— ` +
        `模拟里的玩家被困在教学闸门里（relic.autoEquip 被拒）。` +
        `检查 completeAllTutorials() 是否在 createNewSave() 之后、任何业务动作之前调用。`,
    )
  }
}
