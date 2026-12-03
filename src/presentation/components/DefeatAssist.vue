<script setup lang="ts">
/**
 * **开场战败兜底**（细化稿 §5.4）。
 *
 * 第 1 关战败时，战斗结算面板**额外**给出两个出口：
 *
 * | 出口 | 行为 | 对教学的影响 |
 * |---|---|---|
 * | **调整阵容** | 跳 `/formation`，改完阵容直接再战 | **不**把 `openingStep` 退回 2（阵容已保存过） |
 * | **用起始训练手册训练队员** | 就地投喂一名队员，再直接再战 | 走 `hero.feedBooks` ⇒ **同时满足 `hero_train` 模块的完成凭证** |
 *
 * ⚠ **不提供数值兜底**：不加临时战力、不白送遗物、不改第 1 关难度。
 *   依据是设计稿 §3.4 的新号基线 —— 第 1 关在新号 3 组种子 × 4 档阵容下**无卡关记录**，
 *   战败只可能来自操作或阵容取舍 ⇒ 兜底应当是「让你自己调整」，不是「系统送你赢」。
 *
 * ⚠ **为什么内嵌在回放覆盖层里**：开场期间**背包页被门禁挡住**
 *   （`/forge` 不在放行名单里，见 `OPENING_SAFE_ROUTES`），
 *   而训练手册就放在背包里 ⇒ 训练入口必须**就地**给出来，不能把人送去一个进不去的页面。
 *
 * ⚠ **口径全部取 core**：投喂预览走 `previewFeed`（core 独家），
 *   道具名称取 `ITEM_DEFS`，表现层不自己算「喂 N 本升几级」（铁律 #4 / #8）。
 */
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { EXP_BOOK_ITEM_EXP, itemsOfCategory, type ItemId } from '../../core/config/items.ts'
import { previewFeed } from '../../core/systems/growth.ts'
import { formatNumber } from '../utils/format'

const props = defineProps<{
  /** 是否处于「开场第 1 关战败」这一情形（由父组件判定） */
  active: boolean
}>()

const emit = defineEmits<{
  /** 训练完成 ⇒ 直接再战 */
  (e: 'retry'): void
  /** 收起覆盖层（调整阵容时要先收起，否则会盖住新页面） */
  (e: 'close'): void
}>()

const store = useGameStore()
const router = useRouter()

/** 训练面板是否展开 */
const panelOpen = ref(false)
/** 选中的队员 id（空 = 取列表首位） */
const heroId = ref('')
/** 选中的训练手册 */
const bookId = ref<ItemId>('expBookSmall')
/** 想投喂的本数 */
const count = ref(1)

/** 背包里真有的训练手册（没有就一个都不列） */
const books = computed(() =>
  itemsOfCategory('expBook')
    .map((def) => ({ def, count: store.save.items[def.id] ?? 0 }))
    .filter((b) => b.count > 0),
)

/** 可选的队员（玩家持有的，按稀有度 / 等级排序） */
const heroes = computed(() => store.ownedHeroes)

/** 当前选中的队员（定义 + 状态） */
const heroDef = computed(() => {
  const id = heroId.value || heroes.value[0]?.id || ''
  return id ? heroes.value.find((h) => h.id === id) ?? null : null
})
const heroState = computed(() => {
  const id = heroDef.value?.id
  return id ? store.save.heroes[id] ?? null : null
})

/** 背包里这本还剩几本 */
const available = computed(() => store.save.items[bookId.value] ?? 0)

/**
 * **实际会喂的本数**（= 预览与执行共用的口径）。
 *
 * ⚠ 与背包页同一口径（`Math.min(想喂的, 背包里有的)`）——
 *   预览若用未截断的数，就会出现「预览喂 3 本、实际只喂了 1 本」的对不上（铁律 #4）。
 */
const effectiveCount = computed(() => Math.max(0, Math.min(count.value, available.value)))

/** 投喂预览（**core 独家口径**，表现层不自己算） */
const preview = computed(() => {
  const h = heroState.value
  const book = books.value.find((b) => b.def.id === bookId.value)
  if (!h || !book) return null
  return previewFeed(h, EXP_BOOK_ITEM_EXP[book.def.id] ?? 0, effectiveCount.value)
})

/** 能不能训练（要有队员、要有书、预览要真的喂得进去） */
const canTrain = computed(
  () => heroes.value.length > 0 && books.value.length > 0 && (preview.value?.booksUsed ?? 0) > 0,
)

/** 打开面板时挑默认值：书取背包里最多的那本，队员取第一位 */
watch(panelOpen, (open) => {
  if (!open) return
  const best = books.value.slice().sort((a, b) => b.count - a.count)[0]
  if (best) bookId.value = best.def.id
  heroId.value = heroes.value[0]?.id ?? ''
  count.value = 1
})

/** 战败面板整体收起时把训练面板也收掉（换一场战斗不会留着旧选择） */
watch(
  () => props.active,
  (on) => {
    if (!on) panelOpen.value = false
  },
)

/**
 * **调整阵容** → 回阵位页。
 *
 * ⚠ 先收起覆盖层再跳页：覆盖层是全局的（`App.vue` 唯一挂载），
 *   不收的话它会盖在新页面上（`ChallengeReplay` 也会在路由变化时自动收起，
 *   但这里主动收一次，少一帧闪烁）。
 */
function adjustTeam(): void {
  emit('close')
  void router.push('/formation')
}

/**
 * **训练并再战**：投喂一本（多本）训练手册 ⇒ 直接重打同一关。
 *
 * ⚠ 走 `hero.feedBooks`（服务端动作）⇒ 进度与业务结果**同一事务**落库，
 *   同时满足 `hero_train` 模块的完成凭证（设计稿 §5.4 末条）。
 */
async function trainAndRetry(): Promise<void> {
  const h = heroDef.value
  if (!h) return
  const res = await store.feedBooks(h.id, bookId.value, effectiveCount.value)
  if (!res) return
  store.notify(`已使用 ${res.booksUsed} 本训练手册，经验 +${formatNumber(res.applied)}`, 'ok')
  panelOpen.value = false
  emit('retry')
}
</script>

<template>
  <section v-if="active" class="defeat-assist" data-testid="defeat-assist">
    <div class="panel-title">
      <span>这一关没过</span>
    </div>
    <p class="tiny muted" style="margin: 0 0 8px">
      第 1 关不打数值兜底 —— 换个站位，或把手里的训练手册用上，再来一次。
    </p>

    <!-- 两个出口 -->
    <div v-if="!panelOpen" class="defeat-actions">
      <button
        class="btn btn-sm"
        style="flex: 1"
        data-testid="defeat-adjust-team"
        @click="adjustTeam"
      >
        调整阵容
      </button>
      <button
        class="btn btn-sm btn-primary"
        style="flex: 1"
        data-testid="defeat-train"
        :disabled="books.length === 0 || heroes.length === 0"
        @click="panelOpen = true"
      >
        训练队员
      </button>
    </div>
    <p v-else-if="books.length === 0" class="tiny muted" style="margin: 0">
      背包里没有训练手册了 —— 先调整阵容试试。
    </p>

    <!-- 训练面板（就地投喂） -->
    <div v-if="panelOpen" class="defeat-train" data-testid="defeat-train-panel">
      <!-- 选人 -->
      <div class="row" style="gap: 8px; align-items: flex-start">
        <img
          v-if="heroDef"
          :src="heroDef.portrait"
          class="portrait"
          :class="`portrait-${heroDef.rarity.toLowerCase()}`"
          width="36"
          height="36"
          loading="lazy"
        />
        <div style="flex: 1; min-width: 0">
          <b class="tiny">{{ heroDef?.name ?? '—' }}</b>
          <div class="tiny muted">
            Lv{{ heroState?.level ?? 1 }} · 五行 {{ heroDef?.element ?? '—' }}
          </div>
        </div>
        <select v-model="heroId" class="tiny" data-testid="defeat-train-hero">
          <option v-for="h in heroes" :key="h.id" :value="h.id">{{ h.name }}</option>
        </select>
      </div>

      <!-- 选书 + 本数 -->
      <div class="row" style="gap: 8px; margin-top: 8px">
        <select v-model="bookId" class="tiny" data-testid="defeat-train-book">
          <option v-for="b in books" :key="b.def.id" :value="b.def.id">
            {{ b.def.name }} ×{{ b.count }}
          </option>
        </select>
        <input
          v-model.number="count"
          type="number"
          min="1"
          :max="available"
          class="tiny"
          style="width: 64px"
          data-testid="defeat-train-count"
        />
        <span class="tiny muted">本</span>
      </div>

      <!-- 预览（core 口径） -->
      <p v-if="preview" class="tiny muted" style="margin: 8px 0 0">
        投入 {{ preview.booksUsed }} 本 → 经验 +{{ formatNumber(preview.applied) }}
        <template v-if="preview.levelsGained > 0">· 升 {{ preview.levelsGained }} 级</template>
        <template v-if="preview.blockedByRealm">· 已到进阶门槛</template>
      </p>

      <div class="row" style="gap: 8px; margin-top: 10px">
        <button class="btn btn-sm btn-ghost" style="flex: 1" @click="panelOpen = false">返回</button>
        <button
          class="btn btn-sm btn-primary"
          style="flex: 1"
          data-testid="defeat-train-apply"
          :disabled="!canTrain"
          @click="trainAndRetry"
        >
          训练并再战
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
/*
 * 战败兜底面板：挂在回放覆盖层里（z-index 150）⇒ 在引导层（145）之上，
 * 不会被引导层的说明卡压住。
 *
 * ⚠ 它是 `.overlay` 的**直接 flex 子项**（不在可滚动的 `.overlay-body` 里）⇒
 *   战斗一播完，出口就**始终看得见**，玩家不用先滚一屏。
 */
.defeat-assist {
  flex: 0 0 auto;
  padding: 10px 12px;
  border-top: 1px solid var(--c-line);
  background: rgba(20, 18, 15, 0.96);
}

.defeat-actions {
  display: flex;
  gap: 8px;
}

.defeat-train {
  margin-top: 8px;
  padding: 10px;
  border: 1px solid var(--c-line-2);
  border-radius: 10px;
  background: rgba(30, 27, 21, 0.9);
}
</style>
