<script setup lang="ts">
/**
 * 卡牌页：按稀有度看全部队员。
 *
 * 顶栏只有收藏数、搜索、筛选和招募，卡面只留稀有度、名字、星级、等级和上阵标记。
 * 定位、五行等信息点开速览再看。筛选条件写在 URL 里，从详情页返回时仍然有效。
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { HEROES } from '../../core/config/heroes/index.ts'
import { CAMP_ART } from '../../core/config/art.ts'
import { heroRuntime, heroPower } from '../utils/hero-view.ts'
import { formatPower } from '../utils/format.ts'
import GameIcon from '../components/GameIcon.vue'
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
import TempleFilterSheet from '../components/TempleFilterSheet.vue'
import HeroPeekSheet from '../components/HeroPeekSheet.vue'

const store = useGameStore()
const route = useRoute()
const router = useRouter()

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

/** 搜索框平时收起，有搜索词时保持展开 */
const searchOpen = ref(false)
const searching = computed(() => searchOpen.value || keyword.value !== '')
const searchInput = ref<HTMLInputElement | null>(null)

async function toggleSearch() {
  searchOpen.value = !searching.value
  if (searchOpen.value) {
    await nextTick()
    searchInput.value?.focus()
  } else keyword.value = ''
}

/** 清除全部筛选（回到默认条件） */
function clearFilters() {
  // ⚠ 先把本地镜像恢复默认，再改搜索框 ⇒ 搜索框引发的 URL 回写不会把旧条件带回来
  current.value = { ...DEFAULT_TEMPLE_FILTERS }
  keyword.value = ''
  writeQuery({ ...current.value })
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
})
</script>

<template>
  <div class="page camp" :style="{ '--camp': 'url(' + CAMP_ART + ')' }">
    <header class="roster-head">
      <div class="roster-bar">
        <h1>卡牌</h1>
        <span class="temple-count" data-testid="temple-owned-count">{{ ownedCount }} / {{ totalCount }}</span>
        <button
          class="roster-tool" :class="{ on: searching }" aria-label="搜索队员" :aria-expanded="searching"
          data-testid="temple-search-open" @click="toggleSearch"
        >
          <GameIcon name="search" />
        </button>
        <button class="roster-tool" aria-label="筛选与排序" data-testid="temple-filter-open" @click="filterOpen = true">
          <GameIcon name="filter" />
          <span v-if="activeCount > 0" class="temple-badge" data-testid="temple-filter-badge">{{ activeCount }}</span>
        </button>
        <button class="btn btn-primary temple-gacha" data-testid="temple-gacha" @click="router.push('/gacha')">招募</button>
      </div>
      <input
        v-if="searching"
        ref="searchInput"
        v-model="keyword"
        type="search"
        class="temple-search"
        aria-label="搜索队员名或拼音"
        placeholder="队员名或拼音"
        data-testid="temple-search"
      />
    </header>

    <!-- 还没有队员 -->
    <div v-if="ownedCount === 0" class="empty">
      还没有队员，先去招募一批
    </div>

    <!-- 筛选后一个都不剩 -->
    <div v-else-if="visible.length === 0" class="empty">
      没有符合当前条件的队员<br />
      <button class="btn btn-sm" style="margin-top: 8px" data-testid="temple-clear-filters" @click="clearFilters">
        清除筛选条件
      </button>
    </div>

    <!-- 队员网格 -->
    <div v-else class="hero-grid-tight">
      <button
        v-for="(row, index) in visible"
        :key="row.id"
        class="hero-cell hero-cell-tight"
        :data-rarity="row.rarity"
        :title="row.name"
        :data-testid="`temple-hero-${row.id}`"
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
        <span class="hero-name">{{ row.name }}</span>
        <span class="hero-line">
          <span class="hero-stars"><GameIcon name="star" :size="12" />{{ row.star }}</span>
          <template v-if="filters.sort === 'power' && row.power !== undefined">战力 {{ formatPower(row.power) }}</template>
          <template v-else>Lv{{ row.level }}</template>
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
      @close="filterOpen = false"
    />

    <!-- 队员速览 -->
    <HeroPeekSheet v-if="peekId" :hero-id="peekId" :order="visible.map(row => row.id)" @close="peekId = null" />
  </div>
</template>

<style scoped src="../styles/camp.css"></style>
