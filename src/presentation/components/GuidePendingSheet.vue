<script setup lang="ts">
/**
 * **未完成的教学**（底部抽屉）：模块教学的**兜底发现路径**（细化稿 §6.6）。
 *
 * ## 为什么要有这个抽屉
 *
 * 模块教学**只在玩家进入该模块时**触发，不主动弹窗打断（细化稿 §2.4）。
 * ⇒ 玩家长期不进某个模块，那条教学就**永远悬着**、他永远不知道自己漏了什么。
 * ⇒ 这里给出另一条路：营地页上的「未完成的教学」入口，**列出所有已满足触发条件
 *   但尚未完成的模块**，点一条直达那个模块。
 *
 * ## 口径
 *
 * - 清单 = `guide.modules`（已触发 ∧ 未完成，按模块表顺序）⇒
 *   判定一律走 core 的 `moduleTriggered`（表现层不自己推导，铁律 #3）。
 * - 标题 / 说明句取 **core 模块表**（唯一一份），组件不写中文名（铁律 #8）。
 * - **这个入口本身不触发任何教学**（它不是「进入模块」）：打开清单不会让任何一条
 *   教学变成「已完成」，也不会把教学推进。
 * - 点某一条 ⇒ **直达**那个模块（`guideEntryTarget`：带参数的路由按登记解析）。
 *
 * ⚠ 让位：抽屉贴底（z-index 140）而引导说明卡贴底（z-index 145）⇒
 *   `.sheet-col` 已按 `--guide-card-h` 抬底边（global.css）⇒ 说明卡落在抽屉**下面**，
 *   不会吃掉抽屉里的点击（细化稿 §6.4.3 的第三个死路）。
 */
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { useGuideStore } from '../stores/guide'
import { guideEntryTarget } from '../utils/guide-entry'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'

const store = useGameStore()
const guide = useGuideStore()
const router = useRouter()

const emit = defineEmits<{ (e: 'close'): void }>()

/**
 * **未完成的教学清单**（已触发 ∧ 未完成）。
 *
 * ⚠ 这张表是**纯读**：打开抽屉不会改变任何教学进度（入口不是「进入模块」）。
 */
const pending = computed(() => guide.modules)

/**
 * 第一个已拥有队员（队员类教学的直达参数）。
 *
 * ⚠ 取**名册口径的第一位**（稀有度↓ → 等级↓）⇒ 落到的是队里最强的那位。
 */
const firstHeroId = computed(() => store.ownedHeroes[0]?.id)

/** 点某一条 ⇒ 直达那个模块 */
function goto(id: string): void {
  const target = pending.value.find((m) => m.id === id)
  if (!target) return
  // ⚠ 记下玩家点的是哪一条 ⇒ 落到目标页面后优先提示那一条
  //   （同页承载多条教学时，默认按模块表顺序挑 ⇒ 会「点 A 弹出 B」）
  guide.focus(target.id)
  // ⚠ 先关抽屉再跳：留在原地时抽屉会**盖住目标页面**（它贴底、盖住一整块）
  emit('close')
  void router.push(guideEntryTarget(target, firstHeroId.value))
}

onMounted(() => {
  lockBodyScroll()
  /**
   * ⚠ **引导层让位**（§7.4 的同一套机制）。
   *
   * ⚠ **为什么**：引导层的高亮框画在**被抽屉盖住的**队员格上
   *   ⇒ 描边会**透过抽屉**印在清单的文字上（实测截图：金色描边横在条目中间）；
   *   说明卡又贴底（z-index 145）⇒ 卡片按钮会把抽屉底栏的「关闭」截走。
   *
   * ⚠ **让位不是取消**：抽屉关掉后引导层回到原步骤，不重置进度。
   * ⚠ 让位与抽屉挂载在**同一帧**里生效 ⇒ 玩家看不到「先撑高再落下」的跳动。
   */
  guide.suspend('guide-pending-sheet')
})
onBeforeUnmount(() => {
  unlockBodyScroll()
  guide.resume('guide-pending-sheet')
})
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <!--
      ⚠ 用 `.sheet-col` 的**列变体**：主体滚动（`.sheet-body`）+ 底栏固定（`.sheet-foot`）。
      ⇒ 待完成的教学可能有十几条 ⇒ 不给主体滚动的话，列表下半截会被
      `.sheet-col` 的 `overflow: hidden` **直接裁掉**（点不到）。
    -->
    <div class="sheet-col pending-sheet" data-testid="guide-pending-sheet">
      <div class="panel-title">
        <span>未完成的教学</span>
        <span class="tiny muted pending-total">{{ pending.length }} 条</span>
      </div>

      <p class="tiny muted pending-hint">
        教学不会主动打断你。做完一条就少一条，做完这条就不会再提醒。
      </p>

      <!-- 主体（可滚） -->
      <div class="sheet-body">
        <div class="pending-list">
          <button
            v-for="m in pending"
            :key="m.id"
            class="pending-row"
            :data-testid="`guide-pending-item-${m.id}`"
            @click="goto(m.id)"
          >
            <span class="pending-main">
              <b class="pending-title">{{ m.title }}</b>
              <span class="tiny muted pending-desc">{{ m.instruction }}</span>
              <!--
                ⚠ **落地提示**（可选）：直达目标页上指不到这条教学的锚点时，
                  告诉玩家「到了那儿要点哪里」（例：遗物强化 ⇒ 打开任意一件遗物）。
              -->
              <span
                v-if="m.landingHint"
                class="tiny muted pending-landing"
                :data-testid="`guide-pending-landing-${m.id}`"
              >
                {{ m.landingHint }}
              </span>
            </span>
            <span class="pending-arrow">›</span>
          </button>
        </div>

        <div v-if="pending.length === 0" class="tiny muted pending-empty">
          没有待完成的教学了。
        </div>
      </div>

      <!-- 底栏（固定） -->
      <div class="sheet-foot">
        <button class="btn btn-sm btn-ghost" data-testid="guide-pending-close" @click="emit('close')">
          关闭
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/**
 * 顶部那句解释（教学不主动打断）
 *
 * ⚠ `.sheet-col` 的全局样式是 `padding: 12px 12px 0` ⇒ 这里补一点下边距，
 *   让「关闭」按钮不贴着屏幕底。
 */
.pending-sheet {
  padding-bottom: 4px;
}

.pending-total {
  flex: 0 0 auto;
}

.pending-hint {
  margin: 0 0 8px;
  flex: 0 0 auto;
}

/** 一条未完成的教学 */
.pending-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 0;
  text-align: left;
  border-bottom: 1px solid var(--c-line);
}

.pending-row:last-child {
  border-bottom: none;
}

.pending-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
}

.pending-title {
  font-size: 13px;
  color: var(--c-text);
}

.pending-desc {
  line-height: 1.5;
}

/** 落地提示（可选）：比说明更轻的一行，指「到了那儿再做什么」 */
.pending-landing {
  line-height: 1.5;
  color: var(--c-gold-2);
}

.pending-arrow {
  flex: none;
  font-size: 16px;
  color: var(--c-text-dim);
}

.pending-empty {
  padding: 10px 0 2px;
}
</style>
