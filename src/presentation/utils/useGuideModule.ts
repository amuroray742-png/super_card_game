import { onBeforeUnmount, onMounted, watch } from 'vue'
import { type MaybeRef, toValue } from 'vue'
import { useGuideStore } from '../stores/guide'

/**
 * 页面声明自己承载哪条模块引导，抽屉里的引导随抽屉开合。是否该提示由 core 判断。
 * @param moduleId 模块 id，可以是随界面变化的 computed，空串表示暂不承载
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
