import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  TUTORIAL_MODULES,
  TUTORIAL_OPENING_STEP_INDEX,
  type RestrictableActionType,
  type TutorialModuleEntry,
} from '../../core/config/tutorial.ts'
import { actionLockHint, moduleTriggered, openingStepOf, type TutorialFacts } from '../../core/systems/tutorial.ts'
import { useGameStore } from './game'

/** 正在提示的一条引导，开场步骤和模块引导用同一个形状 */
export interface ActiveGuide {
  kind: 'opening' | 'module'
  /** 开场步骤号（1..3）或模块 id */
  id: string
  title: string
  instruction: string
  /** 目标候选（`data-guide-anchor` 或 `data-testid`） */
  anchors: readonly string[]
  route: string
  entry?: TutorialModuleEntry
  /** 不在目标页时气泡上的按钮，只有开场步骤有 */
  actionLabel?: string
}

/** 引导的会话状态。进度在服务端存档里，这里只记让位、关掉和当前页面承载了哪些引导。 */
export const useGuideStore = defineStore('guide', () => {
  const game = useGameStore()

  // 战斗回放、开包演出、弹窗打开时让位。同一原因重复挂起也只算一次。
  const suspendReasons = ref<string[]>([])
  const suspended = computed(() => suspendReasons.value.length > 0)

  function suspend(reason: string): void {
    if (!suspendReasons.value.includes(reason)) suspendReasons.value = [...suspendReasons.value, reason]
  }

  function resume(reason: string): void {
    suspendReasons.value = suspendReasons.value.filter((r) => r !== reason)
  }

  /** 当前开场步骤（0 = 不在开场阶段） */
  const step = computed(() => {
    const s = openingStepOf(game.save)
    return s >= 1 && s <= 3 ? s : 0
  })
  const current = computed(() => TUTORIAL_OPENING_STEP_INDEX.get(step.value) ?? null)
  const active = computed(() => step.value > 0)

  const opening = computed<ActiveGuide | null>(() => {
    const def = current.value
    if (!def) return null
    return {
      kind: 'opening',
      id: String(def.step),
      title: def.title,
      instruction: def.instruction,
      anchors: [def.anchor],
      route: def.route,
      actionLabel: def.actionLabel,
    }
  })

  // 客户端存档里只有已装备的遗物，仓库件数和最高等级要用服务端统计
  const facts = computed<TutorialFacts>(() => ({
    relicTotal: game.relicStats.total,
    relicMaxLevel: game.relicStats.maxLevel,
  }))

  /** 已触发但没做完的模块引导，也是设置页「未完成的引导」清单 */
  const modules = computed<ActiveGuide[]>(() => {
    const now = game.now()
    return TUTORIAL_MODULES.filter((m) => moduleTriggered(game.save, m.id, now, facts.value)).map(
      ({ id, title, instruction, anchors, route, entry }) => ({ kind: 'module', id, title, instruction, anchors, route, entry }),
    )
  })

  // 页面用 useGuideModule 声明自己承载哪些引导。同一条可能由页面和抽屉同时承载，所以计数。
  const hostedCounts = ref<Record<string, number>>({})

  function host(id: string): void {
    hostedCounts.value = { ...hostedCounts.value, [id]: (hostedCounts.value[id] ?? 0) + 1 }
  }

  function unhost(id: string): void {
    const left = (hostedCounts.value[id] ?? 0) - 1
    hostedCounts.value = { ...hostedCounts.value, [id]: Math.max(0, left) }
  }

  const activeModules = computed(() => modules.value.filter((m) => (hostedCounts.value[m.id] ?? 0) > 0))

  // 点 × 关掉的引导，本次打开游戏期间不再出现。不算完成，设置页还能找回来。
  const dismissed = ref<string[]>([])

  function dismiss(id: string): void {
    dismissed.value = [...dismissed.value, id]
    if (focusId.value === id) focusId.value = null
  }

  function restore(id: string): void {
    dismissed.value = dismissed.value.filter((d) => d !== id)
  }

  /** 从清单点进来的那一条，优先提示并滚到目标处 */
  const focusId = ref<string | null>(null)

  function focus(id: string): void {
    restore(id)
    focusId.value = id
  }

  /** 按优先顺序排好的候选。开场期间只有开场步骤。 */
  const candidates = computed(() => {
    const list = opening.value ? [opening.value] : activeModules.value
    return list
      .filter((g) => !dismissed.value.includes(g.id))
      .sort((a, b) => Number(b.id === focusId.value) - Number(a.id === focusId.value))
  })

  /** 不可逆动作此刻为什么不能做，能做时返回 null */
  function lockHint(action: RestrictableActionType): string | null {
    return actionLockHint(game.save, action, game.now(), facts.value)
  }

  // 稍后再说仅收起当前阶段的建议，不替玩家完成教学。
  const deferredTip = ref<string | null>(null)

  return {
    suspended,
    suspend,
    resume,
    step,
    current,
    active,
    opening,
    modules,
    activeModules,
    host,
    unhost,
    dismiss,
    restore,
    focusId,
    focus,
    candidates,
    lockHint,
    deferredTip,
  }
})
