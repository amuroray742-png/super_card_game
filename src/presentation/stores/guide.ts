import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { TUTORIAL_OPENING_STEP_INDEX } from '../../core/config/tutorial.ts'
import { openingStepOf } from '../../core/systems/tutorial.ts'
import { useGameStore } from './game'

/**
 * **引导层的客户端状态**（细化稿 §7）。
 *
 * ⚠ **不持有权威进度**（铁律 #11：只有服务端能写存档）：
 *   开场步骤一律读服务端存档里的 `save.tutorial.openingStep`，
 *   本 store 只持有**会话内**的瞬时状态（让位原因、说明卡是否被收起）。
 *
 * ⚠ **「知道了」不是「跳过」**：收起说明卡**不推进**教学步骤
 *   （D1：模块教学不可跳过）。切页回来时说明卡会重新出现。
 */
export const useGuideStore = defineStore('guide', () => {
  const game = useGameStore()

  /**
   * **让位原因**（战斗回放 / 开包演出 / 离线结算……）。
   *
   * ⚠ 用**集合**而不是计数器：同一个原因可能被挂起两次（组件重挂载），
   *   计数器会让「挂起两次、恢复一次」后引导层永久隐藏。
   */
  const suspendReasons = ref<string[]>([])

  /** 说明卡是否被玩家收起（**不是跳过**：教学步骤不推进） */
  const cardHidden = ref(false)

  function suspend(reason: string): void {
    if (suspendReasons.value.includes(reason)) return
    suspendReasons.value = [...suspendReasons.value, reason]
  }

  function resume(reason: string): void {
    if (!suspendReasons.value.includes(reason)) return
    suspendReasons.value = suspendReasons.value.filter((r) => r !== reason)
  }

  /** 是否有弹层需要让位 */
  const suspended = computed(() => suspendReasons.value.length > 0)

  /** 当前开场步骤（0 = 不在开场阶段） */
  const step = computed(() => {
    const s = openingStepOf(game.save)
    return s >= 1 && s <= 3 ? s : 0
  })

  /** 当前步骤的定义（null = 不在开场阶段） */
  const current = computed(() => {
    const s = step.value
    if (!s) return null
    return TUTORIAL_OPENING_STEP_INDEX.get(s) ?? null
  })

  /** 开场是否进行中 */
  const active = computed(() => step.value > 0)

  /** 收起说明卡（切页后自动恢复） */
  function hideCard(): void {
    cardHidden.value = true
  }

  function showCard(): void {
    cardHidden.value = false
  }

  return {
    suspendReasons,
    cardHidden,
    suspended,
    step,
    current,
    active,
    suspend,
    resume,
    hideCard,
    showCard,
  }
})
