/**
 * 数值脚本的引导前置：让模拟的玩家已经做完引导。
 *
 * 引导没做完时，服务端会拒绝分解遗物。脚本没有界面，也没人检查返回值，被拒后数字会悄悄偏低。
 * 锁的范围以前更大，曾让整条遗物线失效而不报错，所以结束时还要跑 `assertRelicLineAlive`。
 */
import { TUTORIAL_MODULES } from '../../src/core/config/tutorial.ts'
import type { SaveData } from '../../src/core/model/types.ts'

/**
 * 把模块引导全部标记为已完成（开场进度一并置为「已结束」）。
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
        `换装链路断了，或者动作被引导的锁拒绝。` +
        `检查 completeAllTutorials() 是否在 createNewSave() 之后、任何业务动作之前调用。`,
    )
  }
}
