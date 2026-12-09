import { onBeforeUnmount, onMounted, watch } from 'vue'
import { type MaybeRef, toValue } from 'vue'
import { useGuideStore } from '../stores/guide'

/**
 * **页面声明「我在承载这条模块教学」**（细化稿 §6.1）。
 *
 * ## 为什么需要它
 *
 * 「玩家进入了某个模块」**不等于**「路由 == 模块入口路由」：
 *
 * | 模块 | 实际承载它的界面 |
 * |---|---|
 * | 战术偏好 | 阵位页的**预设抽屉**里（`TeamPresetSheet`） |
 * | 遗物装备与仓库 | 遗物**详情页**里（`RelicDetailContent`） |
 * | 遗物强化 | 遗物**详情页**里（`RelicDetailContent`） |
 * | 补给线 | 副本页（三种通道共用一条；锚点按通道分列，评审 §14 · B6） |
 *
 * ⇒ 路由对不上 ⇒ 只能由**界面自己声明**（抽屉开 ⇒ 承载；抽屉关 ⇒ 不承载）。
 * 表现层**不许自己推导**触发条件（铁律 #3）：触发判定仍在 core 的 `moduleTriggered`。
 *
 * ## 用法
 *
 * ```ts
 * // 固定的一条
 * useGuideModule('temple_roster')
 *
 * // 随界面状态变化的一条（**id 必须来自模块表**，不许自己拼）
 * useGuideModule(computed(() => TUTORIAL_MODULE_INDEX.get(someId)!.id))
 * ```
 *
 * ⚠ **不要按通道拼 id**（旧写法 `dungeon_${kind}`）：模块表里只有一条「补给线」，
 *   拼出来的 id 指向不存在的模块 ⇒ 表现层**静默承载不到任何东西**（教学永远不出现）。
 *
 * @param moduleId 模块 id（可传 ref / computed）
 */
export function useGuideModule(moduleId: MaybeRef<string>): void {
  const guide = useGuideStore()
  let hosted: string | null = null

  function sync(next: string): void {
    if (hosted === next) return
    if (hosted !== null) guide.unhost(hosted)
    hosted = next
    if (hosted) guide.host(hosted)
  }

  onMounted(() => {
    sync(toValue(moduleId))
  })

  // ⚠ id 变了（例：副本页切换通道）⇒ 换一条承载
  watch(() => toValue(moduleId), (next) => sync(next))

  onBeforeUnmount(() => {
    if (hosted !== null) guide.unhost(hosted)
    hosted = null
  })
}
