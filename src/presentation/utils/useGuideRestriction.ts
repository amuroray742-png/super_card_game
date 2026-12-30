import { computed } from 'vue'
import type { RestrictableActionType } from '../../core/config/tutorial.ts'
import { useGameStore } from '../stores/game'
import { useGuideStore } from '../stores/guide'

/**
 * 引导没做完时先拦住的按钮。用 `aria-disabled` 置灰但仍可点，点了由 `guard()` 说明要先做什么。
 * 服务端也会拒绝同一个动作。
 */
export function useGuideRestriction(action: RestrictableActionType) {
  const guide = useGuideStore()
  const game = useGameStore()
  const hint = computed(() => guide.lockHint(action))
  const restricted = computed(() => hint.value !== null)

  /** 被拦住时提示原因并返回 true */
  function guard(): boolean {
    if (!hint.value) return false
    game.notify(hint.value, 'warn')
    return true
  }

  return { restricted, hint, guard }
}
