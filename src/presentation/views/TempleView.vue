<script setup lang="ts">
/**
 * 圣殿：英灵收藏与筛选（**列表型页面 · v15 交互优化**）。
 *
 * ## 版面契约
 *
 * 旧版是「收藏概览 / 每日 / 筛选」三块面板纵向堆叠在英灵网格上方
 * ⇒ 页面叫「圣殿」，**首屏却看不到英灵**（360×640 的首屏底边只有 582px）。
 *
 * 现在：
 * - 顶部**吸顶**一行概览（已收藏 + 进度条 + 每日入口 + 前往召唤）
 *   与一行收藏分布（**已拥有**口径）+ 一行筛选（搜索框 + 筛选按钮）；
 * - 英灵网格**从第一屏就开始**（3 列紧凑卡片）；
 * - 筛选 / 排序 / 搜索收进**底部抽屉**（`TempleFilterSheet`）；
 * - 点英灵先开**速览抽屉**（`HeroPeekSheet`），确认要细看再进 `/hero/:id`。
 *
 * ## 口径
 *
 * - 筛选与排序全在 `presentation/utils/temple-filter.ts`（纯函数，可单测），
 *   组件只负责取行与渲染；
 * - 条件放 **URL query** ⇒ 从详情页返回时条件还在（组件会重建）；
 * - 收藏数字取**已拥有**口径（旧版写的是名册规模，属实说谎）。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { HEROES } from '../../core/config/heroes/index.ts'
import { CAMP_ART } from '../../core/config/art.ts'
import { TEAM_SIZE } from '../../core/systems/team.ts'
import { heroRuntime, heroPower } from '../utils/hero-view.ts'
import { formatPower } from '../utils/format.ts'
import GameIcon from '../components/GameIcon.vue'
import CampTabs from '../components/CampTabs.vue'
import { campUnlocked } from '../../core/systems/camp.ts'
import {
  DEFAULT_TEMPLE_FILTERS,
  activeFilterCount,
  filterTempleRows,
  parseTempleQuery,
  templeQuery,
  templeRows,
  type TempleFilters,
} from '../utils/temple-filter.ts'
import { bodyScrollTop, rememberScroll, restoreScrollWhenReady } from '../utils/scroll-memory.ts'
import { useGuideModule } from '../utils/useGuideModule'
import { useGuideStore } from '../stores/guide'
import TempleFilterSheet from '../components/TempleFilterSheet.vue'
import HeroPeekSheet from '../components/HeroPeekSheet.vue'
import GuidePendingSheet from '../components/GuidePendingSheet.vue'
import type { Rarity } from '../../core/model/types.ts'

const store = useGameStore()
const route = useRoute()
const router = useRouter()
const guide = useGuideStore()
const settled = computed(() => campUnlocked(store.save))

// ⚠ 「营地名册」教学由**营地页承载**（入口路由 `temple`）。
useGuideModule('temple_roster')

/**
 * ⚠ **营地名册教学不再锁搜索与筛选**（评审 §14 · B4，2026-12-08）。
 *
 * ⚠ **为什么**：限制的价值在**防误操作**（会消耗资源 / 改变状态的动作），
 *   不在「教学」—— 锁住搜索与筛选这类**信息获取型**功能，
 *   是在**阻止玩家获取信息**（反向教学）：
 *   玩家想搜某个队员，搜索却被锁，而锁的理由是「你还没看过名册」。
 * ⇒ 名册这条现在**只提示、不锁任何东西**；
 *   教学本身照旧：进名册页 ⇒ 说明卡 ⇒ 点一名队员看速览 ⇒ 「看过了」落库。
 */

/**
 * 筛选条件的**本地镜像**（初始化自 URL）。
 *
 * ⚠ 为什么不是「每次都从 URL 读」：
 *   打字是即时生效的，而 `router.replace` 是**异步**的 ⇒
 *   「打字写 URL」与「筛选抽屉写 URL」两条路径会互相覆盖
 *   （后写的把先写的条件冲掉）。所以本地先记一份，写 URL 时**同步**更新它。
 *
 * ⚠ 为什么**不从 URL 回读**：
 *   回读会把「自己刚写进去的旧值」当成外部变化 ⇒ 输入框内容来回跳。
 *   页面组件在每次路由变化时都会重建 ⇒ 返回时按 URL 初始化就足够了。
 */
const current = ref<TempleFilters>(parseTempleQuery(route.query as Record<string, unknown>))

/** 实时搜索词（打字即时生效） */
const keyword = ref(current.value.keyword)

/** 生效中的条件（搜索词取实时值） */
const filters = computed<TempleFilters>(() => ({ ...current.value, keyword: keyword.value }))

/**
 * 写回 URL。
 *
 * ⚠ 用 `replace` 而不是 `push`：否则玩家每点一次筛选就多一条历史记录，
 *   手机上要退半天才退得回列表。
 */
function writeQuery(next: TempleFilters): void {
  current.value = next
  void router.replace({ path: route.path, query: templeQuery(next) })
}

/** 输入框变化 → 写回 URL（打字即时生效） */
watch(keyword, (v) => {
  writeQuery({ ...current.value, keyword: v })
})

/** 全部已拥有英灵 → 列表行 */
const rows = computed(() => templeRows(store.ownedHeroes, store.save.heroes, store.save.team.slots))

/** 过滤 + 排序后的结果 */
const powered = computed(() => rows.value.map(row => {
  const rt = heroRuntime(store.save, row.id)
  return { ...row, power: rt ? heroPower(rt) : 0 }
}))
const visible = computed(() => filterTempleRows(filters.value.sort === 'power' ? powered.value : rows.value, filters.value))

/** 已拥有数 / 名册总数 */
const ownedCount = computed(() => rows.value.length)
const totalCount = HEROES.length

/** 收藏进度（百分比） */
const progressPct = computed(() =>
  totalCount <= 0 ? 0 : Math.min(100, (ownedCount.value / totalCount) * 100),
)

/** 已拥有的稀有度分布（**已拥有**口径，不是名册规模） */
const distribution = computed(() => {
  const map: Record<Rarity, number> = { SSR: 0, SR: 0, R: 0, N: 0 }
  for (const row of rows.value) map[row.rarity] += 1
  return map
})

/** 上阵人数 */
const teamCount = computed(() => store.save.team.slots.filter(Boolean).length)

/** 生效中的筛选维度数（筛选按钮上的角标） */
const activeCount = computed(() => activeFilterCount(filters.value))

/** 速览抽屉当前打开的英灵 */
const peekId = ref<string | null>(null)

/** 筛选抽屉是否打开 */
const filterOpen = ref(false)

/** 应用筛选抽屉的草稿 */
function applyFilters(next: TempleFilters) {
  // ⚠ 先同步本地镜像，再写 URL ⇒ 打字与筛选两条路径不会互相覆盖
  current.value = { ...next }
  keyword.value = next.keyword
  writeQuery({ ...current.value, keyword: keyword.value })
}

/** 搜索词即时生效 */
function setKeyword(value: string) {
  keyword.value = value
}

/** 清除全部筛选（回到默认条件） */
function clearFilters() {
  // ⚠ 先把本地镜像恢复默认，再改搜索框 ⇒ 搜索框引发的 URL 回写不会把旧条件带回来
  current.value = { ...DEFAULT_TEMPLE_FILTERS }
  keyword.value = ''
  writeQuery({ ...current.value })
}

// ─────────────────────────── 未完成的教学（R6 兜底发现路径） ───────────────────────────

/**
 * **未完成的教学**（已触发 ∧ 未完成，按模块表顺序）。
 *
 * ⚠ 这张表是 core 的 `moduleTriggered` 口径（表现层不自己推导，铁律 #3）。
 * ⚠ **没有任何未完成模块时入口隐藏**（细化稿 §6.6）。
 */
const pendingGuides = computed(() => guide.modules)

/** 「未完成的教学」抽屉是否打开 */
const pendingOpen = ref(false)

/**
 * 打开抽屉前先补一次**仓库统计**。
 *
 * ⚠ **为什么**：客户端镜像里 `save.relics` 只有**已装备**件 ⇒
 *   「持有 ≥1 件遗物」「有可强化的遗物」「强化补给已解锁」这三个谓词
 *   客户端按存档算**永远算不对** ⇒ 不拉服务端统计，这三条教学**一次都不会出现**。
 *   （与细化稿 §6.4.3 差异三同一个口径：两边必须是**同一个**服务端口径。）
 *
 * ⚠ **先取统计、再开抽屉**：抽屉里列的是「已触发 ∧ 未完成」，
 *   统计没到位时清单是**少几条的** ⇒ 玩家看到的清单和服务端口径对不上。
 */
async function openPendingSheet() {
  if (!store.relicStatsLoaded) await store.loadRelicStats()
  pendingOpen.value = true
}

// ─────────────────────────── 滚动位置记忆 ───────────────────────────
//
// ⚠ 滚动容器是 `.body`（不是 window）⇒ Vue Router 的 `savedPosition` 天然无效
//   （`router.ts` 的 `scrollBehavior` 返回 `{ top: 0 }`）。
//   这里自己记 `.body` 的 `scrollTop`，返回时复原。
//
// 离开时记：按 `route.fullPath` 存（筛选条件不同 = 不同的列表）。
onBeforeRouteLeave(() => {
  rememberScroll(route.fullPath, bodyScrollTop())
})

// 回来时复原：等列表真的渲染出来再设（列表是异步的）。
onMounted(() => {
  void restoreScrollWhenReady(
    route.fullPath,
    () => document.querySelector('.hero-grid-tight') !== null,
  )
  /**
   * ⚠ **进营地页就补一次仓库统计**（与副本页 / 遗物册页同一口径）。
   *
   * ⚠ **为什么必须在这里拉**：客户端镜像里 `save.relics` 只有**已装备**件 ⇒
   *   「持有遗物」「有可强化的遗物」「强化补给已解锁」这三个谓词
   *   客户端**算不出来** ⇒ 「未完成的教学」清单会**少三条**。
   *   更糟的是：如果**这三条是唯一未完成的**，入口会因为「清单为空」而**整个隐藏**
   *   ⇒ 玩家永远打不开清单 ⇒ 统计也就永远拉不到（铁律 #10：入口必须可达）。
   *   ⇒ 入口的可见性依赖这份统计 ⇒ 进页面就得先把它取回来。
   */
  if (!store.relicStatsLoaded) void store.loadRelicStats()
})
</script>

<template>
  <div class="page camp" :style="{ '--camp': 'url(' + CAMP_ART + ')' }">
    <!-- 吸顶：概览 + 收藏分布 + 筛选 -->
    <div class="sticky-top">
      <!-- 概览行：收藏进度 + 每日入口 + 召唤入口（核心循环入口不许只剩纯文案） -->
      <div class="temple-overview">
        <div class="roster-label" :class="{ settled }">
        <CampTabs v-if="settled" active="temple" />
        <h1 v-else>营地名册</h1>
        <span class="temple-count" data-testid="temple-owned-count">
          {{ ownedCount }}<span class="muted"> / {{ totalCount }}</span>
        </span>
        <div class="bar temple-bar">
          <i :style="{ width: `${progressPct}%` }"></i>
        </div>
        </div>
        <button class="chip-sm temple-daily" data-testid="daily-entry" @click="router.push('/daily')">
          每日
          <span v-if="!store.dailyStatus.signedToday" class="dot" data-testid="daily-dot" />
        </button>
        <!--
          ⚠ **未完成的教学**（细化稿 §6.6 的兜底发现路径）：
          模块教学只在玩家进入该模块时触发 ⇒ 长期不进那个模块，这条就一直悬着。
          这里列出「已满足触发条件但尚未完成」的全部模块，点一条直达。
          没有未完成模块时**整个入口隐藏**。

          ⚠ **可见文案只写「教学」**：360px 的概览行是**一整行塞满**的
          （收藏数 + 进度条 + 每日 + 本入口 + 前往招募）⇒ 写成「未完成的教学」会把
          「前往招募」挤成两行（实测：按钮被 flex 压缩，文字折行）。
          ⇒ 可见文案取**短名**，全称放在 `title` / `aria-label`（读屏与长按提示都拿得到）。

          ⚠ **角标是圆点，不是计数**（评审 §14 · B5，2026-12-08）：
          一个「教学 ⑪」的大数字在概览行里和「今日可领补给」「可打首领」这类**真目标**
          抢显著度，而且它提醒的是**没做完的事**（玩家悔恨感）⇒ 可见只留一颗圆点。
          ⚠ **条数不丢**：在 `title` / `aria-label`（读屏 / 长按提示）与**抽屉头部**里
          （清单内部仍显示条数）⇒ 想知道还剩几条，点开清单一眼看到。
        -->
        <button
          v-if="pendingGuides.length > 0"
          class="chip-sm temple-pending"
          data-testid="guide-pending-entry"
          :title="`未完成的教学（${pendingGuides.length} 条）`"
          :aria-label="`未完成的教学（${pendingGuides.length} 条待完成）`"
          @click="openPendingSheet"
        >
          教学
          <span class="dot" data-testid="guide-pending-dot" aria-hidden="true" />
        </button>
        <button class="btn btn-sm btn-primary temple-gacha" @click="router.push('/gacha')">前往招募</button>
      </div>

      <!-- 收藏分布：**已拥有**口径 -->
      <div class="temple-dist tiny muted" data-testid="temple-distribution">
        <span>SSR {{ distribution.SSR }}</span>
        <span>SR {{ distribution.SR }}</span>
        <span>R {{ distribution.R }}</span>
        <span>N {{ distribution.N }}</span>
        <span>上阵 {{ teamCount }}/{{ TEAM_SIZE }}</span>
        <span>共 {{ visible.length }} 位</span>
      </div>

      <!-- 筛选行：搜索框 + 筛选按钮（其余维度收进抽屉） -->
      <!--
        ⚠ 搜索与筛选**不再被教学锁**（评审 §14 · B4）：信息获取型功能不该被挡住。
      -->
      <div class="temple-filter-row">
        <GameIcon name="search" :size="17" />
        <input
          type="search"
          aria-label="搜索队员名或拼音"
          v-model="keyword"
          class="temple-search"
          placeholder="搜索队员名或拼音"
          data-testid="temple-search"
        />
        <button
          class="chip-sm temple-filter-btn"
          data-testid="temple-filter-open"
          @click="filterOpen = true"
        >
          <GameIcon name="filter" :size="16" />筛选
          <span v-if="activeCount > 0" class="temple-badge" data-testid="temple-filter-badge">{{ activeCount }}</span>
        </button>
      </div>
    </div>

    <!-- 一个英灵都没有 -->
    <div v-if="ownedCount === 0" class="empty">
      尚未招募队员<br />
      <button class="btn btn-sm btn-primary" style="margin-top: 8px" @click="router.push('/gacha')">
        招募首批队员
      </button>
    </div>

    <!-- 筛选后一个都不剩 -->
    <div v-else-if="visible.length === 0" class="empty">
      没有符合当前条件的队员<br />
      <button class="btn btn-sm" style="margin-top: 8px" data-testid="temple-clear-filters" @click="clearFilters">
        清除筛选条件
      </button>
    </div>

    <!-- 英灵网格 -->
    <div v-else class="hero-grid-tight">
      <button
        v-for="(row, index) in visible"
        :key="row.id"
        class="hero-cell hero-cell-tight"
        :data-rarity="row.rarity"
        :title="row.name"
        :data-testid="`temple-hero-${row.id}`"
        :data-guide-anchor="index === 0 ? 'temple-hero' : undefined"
        @click="peekId = row.id"
      >
        <img
          :src="row.portrait"
          class="portrait"
          :class="`portrait-${row.rarity.toLowerCase()}`"
          alt=""
          width="120"
          height="160"
          loading="lazy"
        />
        <span class="tag hero-rarity" :class="`tag-${row.rarity.toLowerCase()}`">{{ row.rarity }}</span>
        <span v-if="row.onTeam" class="hero-team" data-testid="temple-hero-onteam">上阵</span>
        <span class="hero-name-row">
          <span class="hero-name">{{ row.name }}</span>
          <span class="hero-stars">{{ row.star }}★</span>
        </span>
        <span class="hero-line">
          <template v-if="filters.sort === 'power' && row.power !== undefined">战力 {{ formatPower(row.power) }}</template>
          <template v-else>Lv{{ row.level }}　{{ row.role }}·<span :class="`el-${row.element}`">{{ row.element }}</span></template>
        </span>
      </button>
    </div>

    <!-- 筛选抽屉 -->
    <TempleFilterSheet
      v-if="filterOpen"
      :rows="rows"
      :filters="filters"
      :keyword="keyword"
      @update="applyFilters"
      @update-keyword="setKeyword"
      @close="filterOpen = false"
    />

    <!-- 英灵速览抽屉（点卡片先看摘要，再决定要不要进详情页） -->
    <HeroPeekSheet v-if="peekId" :hero-id="peekId" :order="visible.map(row => row.id)" @close="peekId = null" />

    <!-- 未完成的教学（抽屉：列出待完成的模块，点一条直达） -->
    <GuidePendingSheet v-if="pendingOpen" @close="pendingOpen = false" />
  </div>
</template>

<style scoped src="../styles/camp.css"></style>
<style scoped>
/**
 * 「未完成的教学」入口（概览行里，紧挨「每日」）。
 *
 * ⚠ **不占额外高度**：概览行是**吸顶**的，加一行会把英灵网格压出首屏
 *   （营地页有「首屏至少 6 位英灵完整可见」的契约）⇒ 只能挤在同一行里。
 */
.temple-pending {
  flex: 0 0 auto;
  gap: 4px;
  white-space: nowrap;
}

/**
 * 「前往招募」按钮（核心循环入口）。
 *
 * ⚠ **不许被 flex 压成两行**：flex 子项默认可压缩 ⇒ 文字会**折行**，
 *   按钮从 28px 高变成 46px，概览行整个长高一截（实测截图）。
 *   ⇒ 固定宽度 + 不折行：真放不下时**宁可让概览行横向溢出**（能被量测抓到），
 *   也不许悄悄把 CTA 折行。
 */
.temple-gacha {
  flex: 0 0 auto;
  white-space: nowrap;
}

/** 有切换控件时，收藏数移到它下面，给右侧按钮留位置 */
.roster-label.settled .temple-count {
  display: block;
  margin-top: 3px;
  font-size: 12px;
}
.roster-label.settled .temple-bar {
  display: none;
}

/** 名字 + 星级同行（名字过长时省略，星级不被挤掉） */
.hero-name-row {
  display: flex;
  align-items: center;
  gap: 3px;
  max-width: 100%;
  min-width: 0;
}

.hero-cell-tight .hero-name {
  flex: 0 1 auto;
  min-width: 0;
}

.hero-stars {
  flex: 0 0 auto;
}

/**
 * 概览行上的「有待办」圆点。
 *
 * ⚠ **同一套圆点语言**：每日未签到（金点）与有未完成的教学（金点）都用它
 *   ⇒ 概览行里「有事要做」只有一个视觉符号，不用大数字抢显著度
 *   （评审 §14 · B5：大数字提醒的是「没做完的事」⇒ 玩家悔恨感）。
 */
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--c-gold);
  display: inline-block;
  flex: none;
}
</style>
