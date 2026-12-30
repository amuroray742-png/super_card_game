<script setup lang="ts">
/**
 * 招募：一次看一个卡池，首屏就能买。概率公示、招募记录和名单各进一个抽屉。
 *
 * 付费入口只有卡包一个，价格、余额是否够和概率都取 core 的函数。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { useGuideStore } from '../stores/guide'
import { POOLS, resolvePoolHeroIds } from '../../core/config/pools.ts'
import { packTitle, visibleShelves } from '../../core/config/packs.ts'
import { GACHA } from '../../core/config/economy.ts'
import { packCost, resolvePackPayment } from '../../core/systems/gacha.ts'
import { unlockGachaSound } from '../utils/battle-sound.ts'
import type { RevealItem } from '../utils/gacha-reveal.ts'
import type { PackDef } from '../../core/model/types.ts'
import GachaReveal from '../components/GachaReveal.vue'
import GameIcon from '../components/GameIcon.vue'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { formatNumber, formatRate } from '../utils/format'
import { resourceIconPath } from '../../core/config/art.ts'
import { resourceName } from '../../core/config/resources.ts'
import type { Rarity } from '../../core/model/types.ts'

const store = useGameStore()
const guide = useGuideStore()
const route = useRoute()
const router = useRouter()

/**
 * 选中的卡池 id（决定概率公示绑定哪个池）。
 *
 * ⚠ 旧深链 `/gacha/:poolId` 仍然可用 —— 直接定位到该池的卡包展位。
 */
const selectedPoolId = ref('')

/**
 * 可见的卡池展位（卡包货架）。
 *
 * 新手保底资格用掉后，新手包从货架消失。
 */
const shelves = computed(() => visibleShelves(store.save.gacha.newbieUsed))

/** 旧深链兼容：路由带 poolId 时优先选中该池 */
watch(
  () => route.params.poolId,
  (id) => {
    const wanted = String(id ?? '')
    if (wanted && shelves.value.some((s) => s.pool.id === wanted)) {
      selectedPoolId.value = wanted
    }
  },
  { immediate: true },
)

/** 默认选中第一个有货的展位 */
watch(
  shelves,
  (list) => {
    if (list.length === 0) {
      selectedPoolId.value = ''
      return
    }
    if (!list.some((s) => s.pool.id === selectedPoolId.value)) {
      selectedPoolId.value = list[0].pool.id
    }
  },
  { immediate: true },
)

/** 选中的展位 */
const selected = computed(() => shelves.value.find((s) => s.pool.id === selectedPoolId.value) ?? null)

/** 概率公示按选中的卡池计算（纪元池只收录 SSR/SR，概率与常驻池不同） */
watch(
  selectedPoolId,
  (id) => {
    if (id) store.currentPoolId = id
  },
  { immediate: true },
)

function selectPool(id: string) {
  selectedPoolId.value = id
  // 保持路由与选中项一致（旧的 `/gacha/:poolId` 深链仍然有效）
  void router.replace(id === shelves.value[0]?.pool.id ? '/gacha' : `/gacha/${id}`)
}

const RARITIES: Rarity[] = ['SSR', 'SR', 'R', 'N']

/** 当前卡池能招募到的队员 */
const roster = computed(() => {
  const pool = POOLS.find((p) => p.id === selectedPoolId.value)
  return pool ? resolvePoolHeroIds(pool).flatMap((id) => HERO_INDEX.get(id) ?? []) : []
})

/** 扇面上的五位传说队员，中间是保底队员。各池错开取人，免得看起来都一样。 */
const faces = computed(() => {
  const ssr = roster.value.filter((h) => h.rarity === 'SSR')
  const lead = ssr.findIndex((h) => h.id === selected.value?.pool.guaranteedHeroId)
  const from = lead >= 0 ? lead : shelves.value.findIndex((s) => s.pool.id === selectedPoolId.value) * 5
  return [0, 1, -1, 2, -2].slice(0, ssr.length).map((at, i) => ({ at, hero: ssr[(from + i) % ssr.length] }))
})

const sheet = ref<'rates' | 'records' | 'roster' | null>(null)
const SHEET_TITLES = { rates: '概率公示', records: '招募记录', roster: '可招募队员' }
watch(sheet, (now, before) => {
  if (now && !before) lockBodyScroll()
  if (!now && before) unlockBodyScroll()
})
onBeforeUnmount(() => { if (sheet.value) unlockBodyScroll() })

// ─────────────────────────── 价格（口径取 core） ───────────────────────────

/** 卡包价格（**表现层不自算**，取 core 的 `packCost`） */
function priceOf(pack: PackDef): number {
  return packCost(pack).crystals
}

/** 余额是否够（取 core 的 `resolvePackPayment` —— 与服务端同一份口径） */
function canBuy(pack: PackDef): boolean {
  return resolvePackPayment(pack, store.save.player.crystals) !== null
}

/** 概率公示 */
const rates = computed(() => store.rates)

/** 本池是否收录全部四档稀有度 */
const allInPool = computed(() => rates.value.rows.every((r) => r.inPool))

/** 池外稀有度并入的档位（取池内存在的最低稀有度） */
const mergedInto = computed(() => {
  const inPool = rates.value.rows.filter((r) => r.inPool).map((r) => r.rarity)
  const order = ['N', 'R', 'SR', 'SSR']
  return order.find((r) => inPool.includes(r as never)) ?? 'SR'
})

/** 单抽当前概率（按保底进度推导） */
const singleRates = computed(() => rates.value.rows.map((r) => `${r.rarity} ${formatRate(r.singleEffective / 100)}`).join(' · '))

// ─────────────────────────── 开包 ───────────────────────────

/** 抽卡结果弹窗 */
const resultOpen = ref(false)
const result = ref<{ shards: Record<string, number>; newHeroes: string[] } | null>(null)

/**
 * 演出中的名册（非空 = 正在演出；演完才出结算弹窗）。
 *
 * 连同**卡包元信息**一起带上 —— 序幕要画这张包的封面与配色。
 */
const revealItems = ref<RevealItem[] | null>(null)
const revealPack = ref<PackDef | null>(null)

// 开包演出和结果弹窗打开时，引导气泡让位
watch(
  () => revealItems.value,
  (v) => (v ? guide.suspend('gacha-reveal') : guide.resume('gacha-reveal')),
  { immediate: true },
)
watch(
  () => resultOpen.value,
  (v) => (v ? guide.suspend('gacha-result') : guide.resume('gacha-result')),
  { immediate: true },
)
/** 本次是否触发新手保底（演出结束后再提示，避免盖住演出） */
const guaranteeTriggered = ref(false)

onMounted(() => unlockGachaSound(store.save.settings))

async function openPack(pack: PackDef) {
  // 音频上下文必须在**用户手势**内解锁（移动端自动播放策略）
  unlockGachaSound(store.save.settings)
  const summary = await store.openPack(pack.id)
  // 余额不足 / 存档冲突时 store 已给出提示，这里直接中止
  if (!summary) return
  result.value = summary
  guaranteeTriggered.value = summary.guaranteedTriggered
  // 先播演出，演完再出结算
  revealPack.value = pack
  revealItems.value = summary.items
}

/** 演出结束 → 出结算弹窗 */
function onRevealFinished() {
  revealItems.value = null
  revealPack.value = null
  resultOpen.value = true
  if (guaranteeTriggered.value) {
    store.notify('新手保底已触发 · 十连内获得 1 位传说队员', 'ok')
  }
}

/** 抽卡历史（末 10 条） */
const history = computed(() => [...store.save.gacha.history].slice(-10).reverse())

function heroName(id: string | undefined): string {
  if (!id) return '未记录'
  return HERO_INDEX.get(id)?.name ?? id
}

/** 重复的队员只转成他自己的碎片 */
const duplicateText = RARITIES.map((r) => `${r} ${GACHA.DUPLICATE_SHARDS[r]}`).join(' · ')

/** 结算弹窗里的碎片明细（按英灵分堆） */
const shardRows = computed(() => {
  if (!result.value) return []
  return Object.entries(result.value.shards).map(([heroId, n]) => ({
    heroId,
    name: heroName(heroId),
    n,
  }))
})
const shardTotal = computed(() => shardRows.value.reduce((s, r) => s + r.n, 0))

/** 演出用的卡包外观（配色 + 徽记来自 core 的 `PACK_ART`） */
const revealSkin = computed(() => {
  const shelf = shelves.value.find((s) => s.pool.id === revealPack.value?.poolId)
  const art = shelf?.art
  if (!art) return undefined
  return { base: art.palette.base, edge: art.palette.edge, seal: art.palette.seal, sigil: art.sigil }
})

/** 演出标题（卡包名，取 core 的唯一派生口径） */
const revealTitle = computed(() => {
  const pack = revealPack.value
  if (!pack) return ''
  const shelf = shelves.value.find((s) => s.pool.id === pack.poolId)
  return shelf ? packTitle(shelf.pool, pack.count) : ''
})
</script>

<template>
  <div
    class="gacha page"
    :style="{ '--pack-base': selected?.art.palette.base }"
  >
    <h1 class="sr-only">招募</h1>
    <nav class="pool-tabs" data-testid="gacha-shelf" aria-label="卡池">
      <button
        v-for="shelf in shelves"
        :key="shelf.pool.id"
        :aria-pressed="shelf.pool.id === selectedPoolId"
        :data-testid="`gacha-shelf-${shelf.pool.id}`"
        @click="selectPool(shelf.pool.id)"
      >
        {{ shelf.pool.name }}
      </button>
    </nav>

    <button class="faces" data-testid="gacha-roster-open" aria-label="查看可招募的队员" @click="sheet = 'roster'">
      <figure v-for="f in faces" :key="f.hero.id" :style="{ '--at': f.at, '--far': Math.abs(f.at) }">
        <img :src="f.hero.portrait" alt="" />
        <figcaption v-if="f.at === 0">{{ f.hero.name }}</figcaption>
      </figure>
      <span class="size">{{ roster.length }} 位队员<GameIcon name="next" :size="14" /></span>
    </button>

    <p class="promise" data-testid="gacha-promise">
      <template v-if="selected?.pool.newbieOnly">首次十连享 1 位传说队员保底</template>
      <template v-else><b>{{ rates.pityRemaining }}</b> 次内保底 1 位传说队员</template>
    </p>

    <div class="pool-links">
      <button data-testid="gacha-rates-open" @click="sheet = 'rates'">概率公示</button>
      <button data-testid="gacha-records-open" @click="sheet = 'records'">招募记录</button>
    </div>

    <!-- 十连排在右边，靠近拇指 -->
    <div class="pool-buy">
      <button
        v-for="pack in [...(selected?.packs ?? [])].reverse()"
        :key="pack.id"
        class="btn"
        :class="{ 'btn-primary': pack.count === GACHA.TEN_PULL_COUNT }"
        :data-testid="`gacha-buy-${pack.id}`"
        :data-guide-anchor="pack.id === 'pack_newbie_ten' ? 'gacha-buy-pack_newbie_ten' : undefined"
        :disabled="!canBuy(pack)"
        @click="openPack(pack)"
      >
        招募 {{ pack.count }} 次
        <span :class="{ lack: !canBuy(pack) }">
          <img :src="resourceIconPath('crystals')" :alt="resourceName('crystals')" width="18" height="18" />
          {{ formatNumber(priceOf(pack)) }}{{ canBuy(pack) ? '' : ' 不足' }}
        </span>
      </button>
    </div>

    <div v-if="sheet" class="sheet-mask" @click.self="sheet = null">
      <div class="sheet" :data-testid="`gacha-${sheet}`">
        <div class="panel-title">
          <span>{{ SHEET_TITLES[sheet] }}<template v-if="sheet !== 'records'"> · {{ selected?.pool.name }}</template></span>
          <button class="btn btn-sm btn-ghost" data-testid="gacha-sheet-close" @click="sheet = null">关闭</button>
        </div>

        <template v-if="sheet === 'rates'">
          <table class="rate-table">
            <thead>
              <tr><th>稀有度</th><th>基础概率</th><th>综合概率</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in rates.rows" :key="row.rarity" :class="{ out: !row.inPool }">
                <td><span class="tag" :class="`tag-${row.rarity.toLowerCase()}`">{{ row.rarity }}</span></td>
                <td>{{ formatRate(row.baseRate / 100) }}</td>
                <td>{{ formatRate(row.tenPullEffective / 100) }}</td>
              </tr>
            </tbody>
          </table>
          <dl class="rule-rows">
            <div><dt>SSR 保底</dt><dd>每 {{ rates.pityMax }} 次至少 1 位，还差 {{ rates.pityRemaining }} 次</dd></div>
            <div><dt>概率提升</dt><dd>第 {{ rates.softPityStart }} 次起逐次提高</dd></div>
            <div><dt>十连保底</dt><dd>至少 1 位 {{ GACHA.TEN_PULL_FLOOR }} 或更高</dd></div>
            <div><dt>下一次概率</dt><dd>{{ singleRates }}</dd></div>
            <div><dt>重复转碎片</dt><dd>{{ duplicateText }}</dd></div>
          </dl>
          <div class="rule-notes">
            <p>综合概率指一次十连内，至少出现 1 次该稀有度或更高的概率。</p>
            <p v-if="rates.newbieGuarantee">综合概率已计入首次十连保底。</p>
            <p v-if="!allInPool">本池没有的稀有度，概率并入 {{ mergedInto }}。</p>
            <p>各卡池共用保底次数。重复获得的队员转成他的碎片，用来升星。</p>
          </div>
        </template>

        <template v-else-if="sheet === 'records'">
          <div v-if="history.length === 0" class="empty">还没有招募过</div>
          <div v-for="(h, i) in history" :key="i" class="hist-row">
            <span class="tag" :class="`tag-${h.rarity.toLowerCase()}`">{{ h.rarity }}</span>
            <span>{{ heroName(h.heroId) }}</span>
            <span>{{ h.isNew ? '新队员' : '转成碎片' }}</span>
          </div>
        </template>

        <template v-else>
          <template v-for="rarity in RARITIES" :key="rarity">
            <section v-if="roster.some((h) => h.rarity === rarity)" class="roster">
              <h3 :class="`tag-${rarity.toLowerCase()}`">{{ rarity }}</h3>
              <div>
                <span v-for="h in roster.filter((x) => x.rarity === rarity)" :key="h.id" class="tag">{{ h.name }}</span>
              </div>
            </section>
          </template>
        </template>
      </div>
    </div>

    <!-- 开包演出（卡包待机 → 撕封 → 光柱 → 光爆 → 逐张翻牌 → SSR 仪式） -->
    <GachaReveal
      v-if="revealItems"
      :items="revealItems"
      :title="revealTitle"
      :skin="revealSkin"
      :count="revealPack?.count"
      :sound="store.save.settings.sfx"
      @finished="onRevealFinished"
    />

    <!-- 招募结果 -->
    <div v-if="resultOpen && result" class="mask" @click.self="resultOpen = false">
      <div class="dialog">
        <div class="panel-title">{{ result.newHeroes.length ? '新队员' : '没有新队员' }}</div>
        <div v-if="result.newHeroes.length" class="new-hero-grid">
          <div v-for="(id, i) in result.newHeroes" :key="i" class="new-hero">
            <img
              :src="HERO_INDEX.get(id)?.portrait"
              alt=""
              class="portrait"
              :class="`portrait-${HERO_INDEX.get(id)?.rarity.toLowerCase()}`"
              width="84"
              height="112"
            />
            <span>{{ heroName(id) }}</span>
          </div>
        </div>
        <div v-if="shardRows.length" class="shard-rows">
          <div class="row-between"><b>重复转碎片</b><b>+{{ formatNumber(shardTotal) }}</b></div>
          <div v-for="row in shardRows" :key="row.heroId" class="row-between muted">
            <span>{{ row.name }}</span>
            <span>+{{ formatNumber(row.n) }}</span>
          </div>
        </div>
        <button class="btn btn-primary btn-block" style="margin-top: 12px" @click="resultOpen = false">收下</button>
      </div>
    </div>
  </div>
</template>

<style scoped src="../styles/gacha.css"></style>
