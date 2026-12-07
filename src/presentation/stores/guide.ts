import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  TUTORIAL_MODULES,
  TUTORIAL_OPENING_STEP_INDEX,
  type TutorialModuleEntry,
  type TutorialModuleId,
  type TutorialUiRestriction,
} from '../../core/config/tutorial.ts'
import { moduleTriggered, openingStepOf, restrictedUiIds, type TutorialFacts } from '../../core/systems/tutorial.ts'
import { useGameStore } from './game'

/**
 * **引导层的客户端状态**（细化稿 §7）。
 *
 * ⚠ **不持有权威进度**（铁律 #11：只有服务端能写存档）：
 *   开场步骤一律读服务端存档里的 `save.tutorial.openingStep`，
 *   模块教学一律读 `save.tutorial.modules[id].done`；
 *   本 store 只持有**会话内**的瞬时状态（让位原因、说明卡是否被收起）。
 *
 * ⚠ **「知道了」不是「跳过」**：收起说明卡**不推进**教学步骤
 *   （D1：模块教学不可跳过）。切页回来时说明卡会重新出现。
 */

/**
 * **当前正在提示的一条教学**（开场步骤或模块教学，形状统一）。
 *
 * ⚠ 形状统一 ⇒ 引导层只认这一个形状，不必分别写两套渲染。
 */
export interface ActiveGuide {
  /** 是开场步骤还是模块教学 */
  kind: 'opening' | 'module'
  /** 开场步骤号（1..3）或模块 id */
  id: string
  /** 展示名 */
  title: string
  /** 叙事引子（守夜人 / 营地口吻） */
  narrative: string
  /** 功能说明（纯操作指令） */
  instruction: string
  /** 引导锚点**候选表**（`data-guide-anchor` 或 `data-testid`；按顺序取第一个能找到的） */
  anchors: readonly string[]
  /** 入口路由名（vue-router 的 name） */
  route: string
  /**
   * **直达目标**（可选）：只有**带参数的路由**才有（`/hero/:id`、`/relic/:uid`）。
   *
   * ⚠ 光有路由名跳不过去（vue-router 缺必填参数会报错）
   *   ⇒ 这几条要说明「参数从哪来」（细化稿 §6.6 的「点击直达」）。
   */
  entry?: TutorialModuleEntry
  /** 「前往」按钮的文案（只有开场步骤有） */
  actionLabel?: string
}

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

  /**
   * **开场步骤（统一形状）**。
   *
   * ⚠ 开场期间**只有**开场教学 ⇒ 模块教学一律让位
   *   （门禁期间玩家也进不去别的模块，但营地 / 远征是放行的 ⇒ 仍要守住优先级）。
   */
  const opening = computed<ActiveGuide | null>(() => {
    const def = current.value
    if (!def) return null
    return {
      kind: 'opening',
      id: String(def.step),
      title: def.title,
      narrative: def.narrative,
      instruction: def.instruction,
      anchors: [def.anchor],
      route: def.route,
      actionLabel: def.actionLabel,
    }
  })

  /**
   * **候选模块教学**（已触发未完成，按模块表顺序）。
   *
   * ⚠ **只列候选，不选「当前这一条」**：选哪一条要看**当前页面有没有这条教学**，
   *   那是「玩家进入了哪个模块」的事实 ⇒ 由页面用 `useGuideModule` 声明。
   *
   * ⚠ 触发判定一律走 core 的 `moduleTriggered`（表现层不自己推导，铁律 #3）。
   *
   * ⚠ **这张表同时是「未完成的教学」入口的清单**（细化稿 §6.6 的兜底发现路径）：
   *   「已满足触发条件但尚未完成」= `moduleTriggered`（它内部先排除已完成的）。
   */
  /**
   * **触发判定需要的「存档之外的事实」**（服务端口径）。
   *
   * ⚠ 客户端镜像里 `save.relics` 只有**已装备**件 ⇒
   *   「持有 ≥1 件遗物」「有可强化的遗物」这两条谓词**客户端算不出来**
   *   ⇒ 传服务端的仓库统计（总件数 / 仓库最高等级）。
   *
   * ⚠ 与服务端**同一个口径**：服务端的存档里 `save.relics` 就是全量仓库
   *   （心跳才只带已装备件）⇒ 两边判出来的结果一致（铁律 #4）。
   */
  const facts = computed<TutorialFacts>(() => ({
    relicTotal: game.relicStats.total,
    relicMaxLevel: game.relicStats.maxLevel,
  }))

  const modules = computed<ActiveGuide[]>(() => {
    const now = game.now()
    const out: ActiveGuide[] = []
    for (const def of TUTORIAL_MODULES) {
      if (!moduleTriggered(game.save, def.id, now, facts.value)) continue
      out.push({
        kind: 'module',
        id: def.id,
        title: def.title,
        narrative: def.narrative,
        instruction: def.instruction,
        anchors: def.anchors,
        route: def.route,
        entry: def.entry,
      })
    }
    return out
  })

  /**
   * **当前页面正在承载的模块教学 id**（页面用 `useGuideModule` 声明）。
   *
   * ⚠ **为什么不让表现层自己按路由推导**：
   *   「进入模块」包含**页内的子页 / 抽屉 / 操作入口**（细化稿 §6.1）——
   *   例如「战术偏好」在阵位页的预设抽屉里、「遗物装备」在遗物详情页里，
   *   两者都不是「路由 == 模块入口路由」⇒ 只能由页面自己声明。
   */
  const hosted = ref<string[]>([])

  /** 页面声明：我在承载这条模块教学 */
  function host(id: string): void {
    if (hosted.value.includes(id)) return
    hosted.value = [...hosted.value, id]
  }

  /** 页面离开（或抽屉关闭）：不再承载这条模块教学 */
  function unhost(id: string): void {
    if (!hosted.value.includes(id)) return
    hosted.value = hosted.value.filter((x) => x !== id)
  }

  /**
   * **此刻该提示的模块教学候选**（已触发未完成 ∧ 当前页面承载着），按模块表顺序。
   *
   * ⚠ **同页多个模块各自记录进度、互不阻塞**：这里只给出**候选列表**，
   *   玩家做完其中一条（教学完成）⇒ 下一次进入提示下一条。
   *
   * ⚠ **到底提示哪一条，由引导层按「锚点能不能找到」来定**
   *   （`GuideOverlay` 逐条解析候选锚点，取**第一个页面上真的能指到**的）。
   *   ⇒ 同一页面上「背包物资」与「遗物装备」共存时，
   *   玩家在遗物页就看到遗物那条、在物资页就看到物资那条 —— 不会串页。
   */
  const activeModules = computed<ActiveGuide[]>(() => {
    if (hosted.value.length === 0) return []
    const now = game.now()
    const out: ActiveGuide[] = []
    for (const def of TUTORIAL_MODULES) {
      if (!hosted.value.includes(def.id)) continue
      if (!moduleTriggered(game.save, def.id, now, facts.value)) continue
      out.push({
        kind: 'module',
        id: def.id,
        title: def.title,
        narrative: def.narrative,
        instruction: def.instruction,
        anchors: def.anchors,
        route: def.route,
        entry: def.entry,
      })
    }
    return out
  })

  /**
   * **当前受限的界面能力 id 集合**（core 口径，表现层只读）。
   *
   * ⚠ 「置灰 + 解释」的第一层在这里；服务端动作那一层由 core 真的拒收。
   */
  const restrictedUi = computed<Set<string>>(
    () => new Set(restrictedUiIds(game.save, game.now(), facts.value)) as Set<string>,
  )

  /** 某个界面能力此刻是否被教学限制 */
  function isUiRestricted(id: TutorialUiRestriction): boolean {
    return restrictedUi.value.has(id)
  }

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
    opening,
    modules,
    activeModules,
    hosted,
    host,
    unhost,
    restrictedUi,
    isUiRestricted,
    suspend,
    resume,
    hideCard,
    showCard,
  }
})
