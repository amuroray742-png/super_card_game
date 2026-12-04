<script setup lang="ts">
/**
 * **「看过了」确认按钮**（确认通道的客户端入口）。
 *
 * ## 它解决什么
 *
 * 纯查看型教学（营地名册 / 背包物资 / 图鉴 / 队伍重整）在服务端**没有**对应
 * 业务动作 ⇒ 它们的完成凭证只能由客户端发一条 `tutorial.ack` 动作上来
 * （否则教学进度刷新即丢，铁律 #11）。
 *
 * ## 口径
 *
 * - **只在这条教学正等着确认时出现**（已触发 ∧ 未完成）⇒
 *   平时不打扰玩家，做完了按钮自己消失；
 * - **服务端校验归属**：确认的队员 / 物资必须真的属于玩家
 *   （校验在 core 的 `ackTutorialModule`，客户端不自己判定）。
 */
import { computed } from 'vue'
import { useGameStore } from '../stores/game'
import { useGuideStore } from '../stores/guide'

const props = defineProps<{
  /** 被确认的教学模块 id */
  moduleId: string
  /** 确认时指明的目标（队员 id / 物资 id；不需要目标时可空） */
  targetId?: string | null
  /** 按钮文案（默认「看过了」） */
  label?: string
}>()

const store = useGameStore()
const guide = useGuideStore()

/** 这条教学此刻是否正等着确认 */
const pending = computed(() => guide.modules.some((m) => m.id === props.moduleId))

async function ack() {
  const res = await store.ackTutorial(props.moduleId, props.targetId ?? null)
  if (!res) return
  if (res.completed) store.notify('已记下', 'ok')
}
</script>

<template>
  <button
    v-if="pending"
    class="btn btn-sm btn-primary"
    :data-testid="`guide-ack-${moduleId}`"
    @click="ack"
  >
    {{ label ?? '看过了' }}
  </button>
</template>
