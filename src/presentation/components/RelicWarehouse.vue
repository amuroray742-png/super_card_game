<script setup lang="ts">
/**
 * 背包里的遗物。
 *
 * 仓库在服务端，可能有几千件，这里每次只读一页，筛选和排序也交给服务端。
 * 套装、保底和今日额度在 `/forge/sets`。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import GameIcon from './GameIcon.vue'
import RelicDetailSheet from './RelicDetailSheet.vue'
import RelicCleanupSheet from './RelicCleanupSheet.vue'
import RelicFilterSheet, { type RelicFilters } from './RelicFilterSheet.vue'
import { RELIC_DEFS, RELIC_SETS } from '../../core/systems/relic.ts'
import { relicIdsBySet } from '../../core/config/relics.ts'
import { RELIC } from '../../core/config/economy.ts'
import { relicIconPath } from '../../core/config/art.ts'
import { formatNumber } from '../utils/format'
import { useGuideModule } from '../utils/useGuideModule'
import type { RelicInstance } from '../../core/model/types.ts'

const PAGE_SIZE = 24

const store = useGameStore()
const router = useRouter()

useGuideModule('relic_equip')
// 强化按钮在详情抽屉里，仓库页也要登记，才能从引导清单直达这里。
useGuideModule('relic_upgrade')

const page = ref(1)
const filters = ref<RelicFilters>({ rarity: '', setId: '', lowFirst: false })
const filterOpen = ref(false)
const cleanupOpen = ref(false)
const opened = ref<RelicInstance | null>(null)

const relics = computed(() => store.relicPage.items)
const pages = computed(() => store.relicPage.pages)
const filtered = computed(() => !!filters.value.rarity || !!filters.value.setId)
const stored = computed(() => store.relicStats.total)
const nearlyFull = computed(() => stored.value >= RELIC.INVENTORY_CAP * RELIC.INVENTORY_WARN_RATIO)
const equipped = computed(() => new Set(Object.values(store.save.equipped).map((e) => e.relicId)))
const completedSets = computed(
  () => [...RELIC_SETS.keys()].filter((id) => (store.relicSetCounts.get(id) ?? 0) >= relicIdsBySet(id).length).length,
)

async function reload(next = 1) {
  picked.value = new Set()
  page.value = next
  const { rarity, setId, lowFirst } = filters.value
  await store.loadRelicPage({
    page: next,
    size: PAGE_SIZE,
    rarity: rarity || undefined,
    setId: setId || undefined,
    sort: lowFirst ? 'level' : undefined,
  })
  await store.loadRelicStats()
}

function applyFilters(next: RelicFilters) {
  filters.value = next
  void reload()
}

onMounted(() => reload())

// ─────────────── 多选 ───────────────

const selecting = ref(false)
const picked = ref(new Set<string>())
const busy = ref(false)
const pickedUids = computed(() => relics.value.map((r) => r.uid).filter((uid) => picked.value.has(uid)))

function toggleSelecting() {
  selecting.value = !selecting.value
  picked.value = new Set()
}

function tap(relic: RelicInstance) {
  if (!selecting.value) {
    opened.value = relic
    return
  }
  const next = new Set(picked.value)
  if (!next.delete(relic.uid)) next.add(relic.uid)
  picked.value = next
}

function pickAll() {
  picked.value = new Set(pickedUids.value.length < relics.value.length ? relics.value.map((r) => r.uid) : [])
}

async function batch(kind: 'upgrade' | 'decompose') {
  if (busy.value || !pickedUids.value.length) return
  busy.value = true
  try {
    if (kind === 'upgrade') {
      const res = await store.upgradeRelics(pickedUids.value)
      if (!res) return
      store.notify(`已强化 ${res.upgraded} 件`, 'ok')
    } else {
      const res = await store.decomposeRelics(pickedUids.value)
      if (!res) return
      store.notify(`已分解 ${res.decomposed} 件，返还银两 ${formatNumber(res.silver)}`, 'ok')
    }
    picked.value = new Set()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="relic-bag">
    <div v-if="relics.length || stored || filtered" class="relic-tools">
      <button class="relic-sets" data-testid="relic-atlas-open" @click="router.push('/forge/sets')">
        套装已集齐 {{ completedSets }} / {{ RELIC_SETS.size }}<GameIcon name="next" :size="14" />
      </button>
      <button :aria-pressed="filtered" aria-label="筛选遗物" data-testid="relic-filter-open" @click="filterOpen = true">
        <GameIcon name="filter" :size="19" />
      </button>
      <button :aria-pressed="selecting" aria-label="多选遗物" data-testid="relic-select" @click="toggleSelecting">
        <GameIcon name="check" :size="19" />
      </button>
      <button aria-label="清理遗物" data-testid="relic-cleanup-open" @click="cleanupOpen = true">
        <GameIcon name="broom" :size="19" />
      </button>
    </div>
    <p v-if="nearlyFull" class="relic-full" data-testid="relic-nearly-full">
      仓库快满了 {{ formatNumber(stored) }} / {{ formatNumber(RELIC.INVENTORY_CAP) }}
    </p>

    <div v-if="store.relicPageError" class="empty">{{ store.relicPageError }}</div>
    <div v-else-if="relics.length" class="bag-grid" :aria-busy="store.relicPageLoading">
      <button
        v-for="r in relics"
        :key="r.uid"
        class="bag-cell relic-cell"
        :class="{ on: picked.has(r.uid) }"
        :data-rarity="RELIC_DEFS.get(r.defId)?.rarity"
        :aria-label="`${RELIC_DEFS.get(r.defId)?.name} +${r.level}`"
        :aria-pressed="selecting ? picked.has(r.uid) : undefined"
        :disabled="busy"
        data-testid="relic-open"
        @click="tap(r)"
      >
        <img :src="relicIconPath(r.defId)" alt="" loading="lazy" />
        <i v-if="equipped.has(r.uid)" class="worn" title="已装备"><GameIcon name="formation" :size="11" /></i>
        <i v-if="r.locked" class="locked" title="已锁定"><GameIcon name="lock" :size="12" /></i>
        <b>+{{ r.level }}</b>
      </button>
    </div>
    <div v-else class="empty">
      {{ store.relicPageLoading ? '正在读取…' : filtered ? '没有符合条件的遗物' : '还没有遗物' }}
    </div>

    <div v-if="pages > 1" class="relic-pages">
      <button aria-label="上一页" :disabled="page <= 1" @click="reload(page - 1)"><GameIcon name="back" /></button>
      {{ page }} / {{ pages }}
      <button aria-label="下一页" :disabled="page >= pages" @click="reload(page + 1)"><GameIcon name="next" /></button>
    </div>

    <div v-if="selecting" class="bag-foot picks" data-testid="relic-batch-bar" :aria-busy="busy">
      <button class="btn" :disabled="busy" @click="pickAll">全选</button>
      <button
        class="btn"
        data-testid="relic-batch-decompose"
        :disabled="busy || !pickedUids.length"
        @click="batch('decompose')"
      >
        分解 {{ pickedUids.length || '' }}
      </button>
      <button
        class="btn btn-primary"
        data-testid="relic-batch-upgrade"
        :disabled="busy || !pickedUids.length"
        @click="batch('upgrade')"
      >
        各强化 1 级
      </button>
    </div>
    <div v-else class="bag-foot">
      <button
        class="btn btn-primary btn-block"
        data-testid="relic-go-dungeon"
        @click="router.push({ path: '/dungeon', query: { kind: 'relic' } })"
      >
        获取遗物
      </button>
    </div>

    <RelicDetailSheet :uid="opened?.uid ?? null" :prefetched="opened" @close="opened = null" />
    <RelicFilterSheet
      v-if="filterOpen"
      :filters="filters"
      @update="applyFilters"
      @close="filterOpen = false"
    />
    <RelicCleanupSheet v-if="cleanupOpen" @close="cleanupOpen = false" />
  </div>
</template>

<style scoped src="../styles/backpack.css"></style>
