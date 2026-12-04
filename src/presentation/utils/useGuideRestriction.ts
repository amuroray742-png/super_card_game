import { computed } from 'vue'
import { GAME_ERROR_CODES, GAME_ERROR_MESSAGES } from '../../core/config/game-errors.ts'
import type { TutorialUiRestriction } from '../../core/config/tutorial.ts'
import { useGameStore } from '../stores/game'
import { useGuideStore } from '../stores/guide'

/**
 * **受限控件的「置灰 + 解释」**（细化稿 §6.3）。
 *
 * ## 语义
 *
 * - `restricted` = 此刻这个界面能力**被教学挡住**（core 的 `restrictedUiIds` 口径）；
 * - `guard()` = 点了受限控件时**中止操作并给一句解释**（**绝不静默拒绝**）。
 *
 * ## 为什么用 `aria-disabled` 而不是 `disabled`
 *
 * `disabled` 会让浏览器**直接吞掉点击** ⇒ 玩家点了什么反应都没有，
 * 那就是「静默拒绝」。`aria-disabled` 只改语义、不改行为 ⇒
 * 点击仍会进到处理函数，由 `guard()` 给出解释。
 *
 * ⚠ **真正拦住动作的是服务端**：core 在 `applyAction` 入口按
 *   `isActionRestricted` 真的拒收（深链 / 旧客户端 / 脚本都绕不过界面）。
 *
 * ## 用法
 *
 * ```vue
 * <button :class="{ 'is-restricted': restricted }" :aria-disabled="restricted ? 'true' : undefined"
 *         @click="guard() || doThing()">…</button>
 * <span v-if="restricted" class="guide-lock-hint">{{ hint }}</span>
 * ```
 *
 * @param id 受限项 id（取自 core 的共享词表 `TutorialUiRestriction`）
 */
export function useGuideRestriction(id: TutorialUiRestriction) {
  const guide = useGuideStore()
  const game = useGameStore()

  /** 这个控件此刻是否被教学限制 */
  const restricted = computed(() => guide.isUiRestricted(id))

  /** 受限时给玩家看的那一句（**文案只有一份**：错误码表） */
  const hint = GAME_ERROR_MESSAGES[GAME_ERROR_CODES.TUTORIAL_RESTRICTED]

  /**
   * 点了受限控件 ⇒ 给一句解释并**返回 true**（调用方据此中止操作）。
   *
   * @returns 是否被拦住
   */
  function guard(): boolean {
    if (!restricted.value) return false
    game.notify(hint, 'warn')
    return true
  }

  return { restricted, hint, guard }
}
