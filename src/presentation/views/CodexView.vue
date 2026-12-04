<script setup lang="ts">
/**
 * 图鉴：英灵 / 遗物 / 敌人三册。
 * 数据源为 core 配置表；未获得的内容以剪影与未解锁标注，不泄露具体数值。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { HEROES } from '../../core/config/heroes/index.ts'
import { ENEMIES } from '../../core/config/enemies.ts'
import { RELIC_DEFS, RELIC_SETS } from '../../core/systems/relic.ts'
import '../../core/config/relics.ts'
import { formatNumber } from '../utils/format'
import { useGuideModule } from '../utils/useGuideModule'
import { useGuideRestriction } from '../utils/useGuideRestriction'
import GuideAckButton from '../components/GuideAckButton.vue'
import type { Rarity } from '../../core/model/types.ts'

const store = useGameStore()
const router = useRouter()

/**
 * ⚠ **图鉴承载「图鉴」这一条模块教学**（细化稿 §6.4 第 17 条）。
 *
 * ⚠ 完成走**确认通道**（`tutorial.ack`）：服务端没有「玩家看了某个界面」这种凭证
 *   ⇒ 档案抽屉里放一个「看过了」按钮，进度才能落库（铁律 #11）。
 */
useGuideModule('codex')

/**
 * ⚠ **筛选与切换**在教学未完成时被挡住（细化稿 §6.4 第 17 条）：
 *   图鉴这条先教「队员册里能看到什么」，筛选 / 换册在那之前不给。
 */
const filterLock = useGuideRestriction('codex.filter')
const switchLock = useGuideRestriction('codex.switch')

type Tab = 'heroes' | 'relics' | 'enemies'
const tab = ref<Tab>('heroes')

const RARITIES: Rarity[] = ['SSR', 'SR', 'R', 'N']

/** 英灵册 */
const heroRarityFilter = ref<Rarity | '全部'>('全部')

/**
 * **正在查看档案的队员 id**（null = 没打开）。
 *
 * ⚠ 点**已收录**的队员先开档案抽屉（与营地页「先开速览抽屉」同一套路），
 *   抽屉里再给「传记与详情 ›」进整页。
 */
const archiveId = ref<string | null>(null)

/** 正在查看的队员定义 */
const archiveDef = computed(() => (archiveId.value ? HEROES.find((h) => h.id === archiveId.value) ?? null : null))

/** 正在查看的队员是否已收录 */
const archiveOwned = computed(() => (archiveId.value ? owned(archiveId.value) : false))

/** 打开某个队员的档案 */
function openArchive(heroId: string): void {
  archiveId.value = heroId
}

const heroList = computed(() =>
  HEROES.filter((h) => rarityFilterOk(h.rarity)).sort((a, b) => {
    const rank: Record<string, number> = { SSR: 3, SR: 2, R: 1, N: 0 }
    const ra = rank[a.rarity] ?? 0
    const rb = rank[b.rarity] ?? 0
    if (rb !== ra) return rb - ra
    return a.region.localeCompare(b.region) || a.name.localeCompare(b.name)
  }),
)

function rarityFilterOk(rarity: Rarity): boolean {
  return heroRarityFilter.value === '全部' || rarity === heroRarityFilter.value
}

/**
 * **第一名「已收录」的队员 id**（引导锚点落在这里）。
 *
 * ⚠ 不能落在第一格：图鉴列出的是**全部**队员（含未解锁的）
 *   ⇒ 指向没收录的人，确认通道会被服务端拒收（「确认目标不存在」）。
 */
const firstOwnedHeroId = computed<string | null>(() => {
  for (const h of heroList.value) {
    if (owned(h.id)) return h.id
  }
  return null
})

function owned(heroId: string): boolean {
  return !!store.save.heroes[heroId]
}

/**
 * 遗物册。
 *
 * ⚠ 仓库件数由**服务端统计**给出（客户端镜像里只有已装备遗物），
 *   表现层不自己遍历仓库（那会把几千件塞进首屏）。
 */
const relicOwnedCount = computed(() => {
  const map = new Map<string, number>()
  for (const [defId, count] of Object.entries(store.relicStats.byDefId)) {
    map.set(defId, count)
  }
  return map
})

const relicList = computed(() => [...RELIC_DEFS.values()])
const setList = computed(() => [...RELIC_SETS.values()])

/** 某套装包含的遗物 */
function relicsOfSet(setId: string) {
  return relicList.value.filter((r) => r.setId === setId)
}

/**
 * 打开某遗物定义下已获得的一 instance。
 *
 * ⚠ 仓库里的遗物不在客户端镜像里 → 向服务端要一件（`defId` 精确查）。
 */
async function openRelic(defId: string) {
  if (!relicOwnedCount.value.get(defId)) {
    store.notify('尚未获得该遗物', 'warn')
    return
  }
  const result = await store.queryRelics({ defId, size: 1 })
  const inst = result?.items[0]
  if (!inst) {
    store.notify('尚未获得该遗物', 'warn')
    return
  }
  router.push(`/relic/${inst.uid}`)
}

/** 敌册 */
const enemyList = computed(() => ENEMIES)

// 遗物册的持有数由服务端统计给出 → 进页面拉一次
onMounted(() => {
  void store.loadRelicStats()
})
</script>

<template>
  <div class="page">
    <div class="page-title">图鉴</div>

    <!-- 分页 -->
    <section class="panel">
      <div class="tabs-row">
        <button
          class="tab-btn"
          :class="{ on: tab === 'heroes', 'is-restricted': switchLock.restricted.value }"
          data-testid="codex-tab-heroes"
          :aria-disabled="switchLock.restricted.value ? 'true' : undefined"
          @click="switchLock.guard() || (tab = 'heroes')"
        >
          队员
        </button>
        <button
          class="tab-btn"
          :class="{ on: tab === 'relics', 'is-restricted': switchLock.restricted.value }"
          data-testid="codex-tab-relics"
          :aria-disabled="switchLock.restricted.value ? 'true' : undefined"
          @click="switchLock.guard() || (tab = 'relics')"
        >
          遗物
        </button>
        <button
          class="tab-btn"
          :class="{ on: tab === 'enemies', 'is-restricted': switchLock.restricted.value }"
          data-testid="codex-tab-enemies"
          :aria-disabled="switchLock.restricted.value ? 'true' : undefined"
          @click="switchLock.guard() || (tab = 'enemies')"
        >
          敌人
        </button>
      </div>
      <p v-if="switchLock.restricted.value" class="guide-lock-hint">{{ switchLock.hint }}</p>
    </section>

    <!-- 英灵册 -->
    <template v-if="tab === 'heroes'">
      <section class="panel">
        <div class="row-between">
          <div class="tiny muted">已收录 {{ Object.keys(store.save.heroes).length }} / {{ HEROES.length }}</div>
          <div class="chips">
            <button
              class="chip"
              :class="{ on: heroRarityFilter === '全部', 'is-restricted': filterLock.restricted.value }"
              data-testid="codex-rarity-all"
              :aria-disabled="filterLock.restricted.value ? 'true' : undefined"
              @click="filterLock.guard() || (heroRarityFilter = '全部')"
            >
              全
            </button>
            <button
              v-for="r in RARITIES"
              :key="r"
              class="chip"
              :class="{ on: heroRarityFilter === r, 'is-restricted': filterLock.restricted.value }"
              :data-testid="`codex-rarity-${r}`"
              :aria-disabled="filterLock.restricted.value ? 'true' : undefined"
              @click="filterLock.guard() || (heroRarityFilter = r)"
            >
              {{ r }}
            </button>
          </div>
        </div>
        <p v-if="filterLock.restricted.value" class="guide-lock-hint">{{ filterLock.hint }}</p>
      </section>

      <div class="hero-grid">
        <button
          v-for="h in heroList"
          :key="h.id"
          class="hero-cell"
          :class="{ locked: !owned(h.id) }"
          :data-testid="`codex-hero-${h.id}`"
          :data-guide-anchor="h.id === firstOwnedHeroId ? 'codex-hero' : undefined"
          @click="owned(h.id) ? openArchive(h.id) : router.push(`/hero/${h.id}`)"
        >
          <img
            :src="h.portrait"
            class="portrait"
            :class="`portrait-${h.rarity.toLowerCase()}`"
            width="72"
            height="72"
            loading="lazy"
          />
          <div class="hero-name">{{ owned(h.id) ? h.name : '未解锁' }}</div>
          <div class="tiny muted">{{ h.role }} · <span :class="`el-${h.element}`">{{ h.element }}</span></div>
          <div class="tiny">
            <span class="tag" :class="`tag-${h.rarity.toLowerCase()}`">{{ h.rarity }}</span>
          </div>
        </button>
      </div>
    </template>

    <!-- 遗物册 -->
    <template v-else-if="tab === 'relics'">
      <section class="panel">
        <div class="row-between">
          <div class="tiny muted">遗物 {{ relicList.length }} 件 · 套装 {{ setList.length }} 套</div>
          <div class="tiny muted">仓库 {{ formatNumber(store.relicStats.total) }} 件</div>
        </div>
      </section>

      <section v-for="set in setList" :key="set.id" class="panel">
        <div class="panel-title">
          <span>{{ set.name }}</span>
          <span class="tiny muted">{{ relicsOfSet(set.id).length }} 件</span>
        </div>
        <div class="tiny muted" style="margin-bottom: 6px">{{ set.desc }}</div>
        <div v-for="bonus in set.bonuses" :key="bonus.pieces" class="row-between tiny">
          <span class="muted">{{ bonus.pieces }} 件</span>
          <span>{{ bonus.desc }}</span>
        </div>
        <div class="relic-rows">
          <button
            v-for="r in relicsOfSet(set.id)"
            :key="r.id"
            class="list-item relic-row"
            @click="openRelic(r.id)"
          >
            <div style="flex: 1; min-width: 0">
              <div class="row" style="gap: 6px">
                <span class="tag" :class="`tag-${r.rarity.toLowerCase()}`">{{ r.rarity }}</span>
                <b>{{ r.name }}</b>
              </div>
              <div class="tiny muted" style="margin-top: 2px">{{ r.desc }}</div>
            </div>
            <span class="tiny muted">{{ relicOwnedCount.get(r.id) ?? 0 }} 件</span>
          </button>
        </div>
      </section>
    </template>

    <!-- 敌册 -->
    <template v-else>
      <section class="panel notice">
        <div class="tiny" style="line-height: 1.8; color: var(--c-text-dim)">
          图鉴中的敌人<b>均为非历史人物</b>形象，由灵体、妖异、幻想体与器械造物构成，
          不指向任何真实历史人物或族群。历史人物只作为正面友方出现。
        </div>
      </section>

      <section class="panel">
        <div class="panel-title">
          <span>敌人图鉴</span>
          <span class="tiny muted">{{ enemyList.length }} 个</span>
        </div>
        <div v-for="e in enemyList" :key="e.id" class="list-item">
          <div class="enemy-mark" :class="`el-${e.element}`">{{ e.element }}</div>
          <div style="flex: 1; min-width: 0">
            <div class="row" style="gap: 6px">
              <b>{{ e.name }}</b>
              <span class="tag">{{ e.role }}</span>
              <span v-if="e.bossMechanic" class="tag tag-sr">特殊机制</span>
            </div>
            <div class="tiny muted" style="margin-top: 2px">
              攻 {{ formatNumber(e.baseStats.atk) }} · 防 {{ formatNumber(e.baseStats.def) }} ·
              生命 {{ formatNumber(e.baseStats.hp) }}
            </div>
          </div>
        </div>
      </section>
    </template>
    <!--
      队员档案抽屉（图鉴教学的落点）。

      ⚠ 「图鉴」这条是**纯查看型**教学：服务端没有「玩家看了某个界面」这种凭证
      ⇒ 必须有**一个明确的「看过了」动作**（发 `tutorial.ack`），
      否则教学进度刷新即丢（铁律 #11）。
    -->
    <div v-if="archiveDef" class="sheet-mask" @click.self="archiveId = null">
      <div class="sheet" data-testid="codex-archive">
        <div class="panel-title">
          <span>{{ archiveDef.name }}</span>
          <button class="btn btn-sm btn-ghost" data-testid="codex-archive-close" @click="archiveId = null">
            关闭
          </button>
        </div>
        <div class="row" style="gap: 6px; flex-wrap: wrap">
          <span class="tag" :class="`tag-${archiveDef.rarity.toLowerCase()}`">{{ archiveDef.rarity }}</span>
          <span class="tag">{{ archiveDef.role }}</span>
          <span class="tag" :class="`el-${archiveDef.element}`">{{ archiveDef.element }}</span>
          <span class="tag" data-testid="codex-archive-collected">
            {{ archiveOwned ? '已收录' : '未收录' }}
          </span>
        </div>
        <p class="tiny muted" style="margin: 8px 0 10px; line-height: 1.8">
          {{ archiveDef.era }} · {{ archiveDef.region }}。传记与完整属性在队员详情页。
        </p>
        <div class="row" style="gap: 8px">
          <GuideAckButton
            v-if="archiveOwned"
            module-id="codex"
            :target-id="archiveDef.id"
            label="看过了"
          />
          <button
            class="btn btn-sm btn-primary"
            style="flex: 1"
            data-testid="codex-archive-detail"
            @click="router.push(`/hero/${archiveDef.id}`)"
          >
            传记与详情 ›
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tabs-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.tab-btn {
  min-height: 40px;
  border-radius: 8px;
  border: 1px solid var(--c-line);
  background: var(--c-bg-2);
  font-size: 13px;
  color: var(--c-text-dim);
}

.tab-btn.on {
  border-color: var(--c-gold);
  color: var(--c-gold-2);
  background: #2a2419;
}

.chips {
  display: flex;
  gap: 4px;
}

.chip {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--c-line);
  background: var(--c-bg-2);
  font-size: 11px;
  color: var(--c-text-dim);
  min-height: 26px;
}

.chip.on {
  border-color: var(--c-gold);
  color: var(--c-gold-2);
  background: #2a2419;
}

.hero-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  gap: 8px;
  margin-bottom: 12px;
}

.hero-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 10px 4px 8px;
  border-radius: 10px;
  border: 1px solid var(--c-line);
  background: var(--c-panel);
  text-align: center;
}

.hero-cell.locked {
  opacity: 0.55;
}

.hero-cell.locked .portrait {
  /* 未解锁只做「去色 + 压暗」，不要压到纯黑：
   * AI 卡面是完整画面而非高对比剪影，brightness(0.35) 会把人物细节全部吃掉，
   * 整格看起来像图片加载失败（占位 SVG 剪影时代才用得住这么狠的值）。 */
  filter: grayscale(0.9) brightness(0.62) contrast(0.95);
}

.hero-name {
  font-size: 13px;
  font-weight: 600;
}

.relic-rows {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.relic-row {
  width: 100%;
  text-align: left;
}

.enemy-mark {
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
  border: 1px solid var(--c-line-2);
  background: var(--c-panel-2);
}

.notice {
  border-color: #6b5a2c;
}
</style>
