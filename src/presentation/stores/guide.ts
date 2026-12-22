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
 * ⚠ 「收起」不是「跳过」：收起说明卡不推进教学步骤。
 *   ⚠ 例外（评审 §14 · B8）：**纯查看型教学**另有一条「跳过」出路 ——
 *   只有配置里标了 `skippable` 的模块才有（服务端校验，客户端不自己判）。
 *
 * ⚠ 收起 ≠ 删除信息：收起后留下一行摘要（引子 + 「展开」），
 *   点它能再展开完整说明。
 *   ⇒ 早先的实现是「卡片直接消失、只剩一个点不动的金色高亮框」
 *   ⇒ 玩家看到的是「框在、字没了」，教学信息被删除而不是转移。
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
  /**
   * **落地提示**（可选）：直达目标页后告诉玩家「接下来要点哪里」。
   *
   * ⚠ 只有少数教学需要（锚点不在直达目标页上时）⇒
   *   没有就**不显示这一行**（表现层不自己编一句）。
   */
  landingHint?: string
  /**
   * **这条教学能否「跳过」**（评审 §14 · B8）。
   *
   * ⚠ 只有**纯查看型**教学为 true（配置里标了 `skippable`）：
   *   跳过 = 立即完成这条教学（它锁住的功能随之解除），且不再提示。
   * ⚠ 服务端会校验这个标记 ⇒ 客户端就算传了也跳不了一条没标记的教学。
   */
  skippable?: boolean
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
        landingHint: def.landingHint,
        skippable: def.skippable,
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
  const hostedCounts = ref<Record<string, number>>({})

  /** 当前承载中的模块 id 列表（计数 > 0 的） */
  const hosted = computed(() =>
    Object.keys(hostedCounts.value).filter((id) => hostedCounts.value[id] > 0),
  )

  /**
   * 页面声明：我在承载这条模块教学（同一个 id 可以被多处承载 ⇒ 计数 +1）
   *
   * ⚠ 为什么是「计数」而不是「集合」（实测踩到的坑）：
   *   同一条教学可能被两个组件同时承载 ——
   *   「遗物装备与仓库」既由遗物仓库页承载（RelicWarehouse），
   *   又由遗物详情抽屉承载（RelicDetailContent，抽屉开 ⇒ 才有详情页）。
   *   ⇒ 抽屉一关，它会 unhost('relic_equip')，
   *   把仓库页那一份也一起带走（集合语义）⇒
   *   教学在仓库页凭空消失，玩家永远学不会（死路）。
   * ⇒ 改成计数：卸载一次只减一，减到 0 才真的不算承载。
   */
  function host(id: string): void {
    const cur = hostedCounts.value[id] ?? 0
    hostedCounts.value = { ...hostedCounts.value, [id]: cur + 1 }
  }

  /**
   * 页面离开（或抽屉关闭）：不再承载这条模块教学（计数 −1，减到 0 才移除）
   */
  function unhost(id: string): void {
    const cur = hostedCounts.value[id] ?? 0
    if (cur <= 0) return
    const next = { ...hostedCounts.value }
    if (cur <= 1) delete next[id]
    else next[id] = cur - 1
    hostedCounts.value = next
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
        landingHint: def.landingHint,
        skippable: def.skippable,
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

  /**
   * 收起 / 展开切换
   *
   * ⚠ 收起后不是「什么都不剩」：引导层会留下一行摘要（引子 + 「展开」），
   *   点它能再展开完整说明 ⇒ 说明信息是被折叠，不是被删除。
   */
  function toggleCard(): void {
    if (cardHidden.value) showCard()
    else hideCard()
  }

  // 稍后再说仅收起当前阶段的建议，不替玩家完成教学。
  const deferredTip = ref<string | null>(null)

  /**
   * 聚焦的模块 id（会话内瞬时；清单点条目时写入）
   *
   * ⚠ 为什么需要它：同一页可能承载多条教学 ——
   *   队员详情页同时承载「队员升星 / 技能升级 / 训练进阶」，
   *   引导层默认按模块表顺序挑「锚点指得到」的那一条
   *   ⇒ 玩家在清单里点「技能升级」，落地却看到「队员升星」（点 A 弹出 B）。
   * ⇒ 记下玩家点的是哪一条，落地后优先提示那一条。
   *
   * ⚠ 只做「优先」，不做「强制」：该条在本页指不到锚点时
   *   仍然回落到默认挑选（降级形态，§7.5）。
   */
  const focusId = ref<string | null>(null)

  /** 记下玩家刚点的那一条教学 */
  function focus(id: string): void {
    focusId.value = id
  }

  /** 清掉聚焦 */
  function clearFocus(): void {
    focusId.value = null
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
    deferredTip,
    focusId,
    focus,
    clearFocus,
    restrictedUi,
    isUiRestricted,
    suspend,
    resume,
    hideCard,
    showCard,
    toggleCard,
  }
})
