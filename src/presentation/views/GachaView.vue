<script setup lang="ts">
/**
 * 召唤：**卡包货架**。
 *
 * ⚠ **付费入口只有卡包一个**（铁律 #4）：玩家买的是「包」，不是「池」。
 *   卡包 = 卡池 + 张数 + 封面（`core/config/packs.ts` 是唯一口径）。
 *   价格、余额是否够、卡池归属，一律取 core 的函数——
 *   表现层**不自算价格、不自选卡池**。
 *
 * 概率公示绑定**当前选中的卡池**（公示 = 实际，与抽卡执行同源）。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { useGuideStore } from '../stores/guide'
import { POOLS, resolvePoolHeroIds } from '../../core/config/pools.ts'
import { packSubtitle, packTitle, visibleShelves } from '../../core/config/packs.ts'
import { GACHA } from '../../core/config/economy.ts'
import { packCost, resolvePackPayment } from '../../core/systems/gacha.ts'
import { unlockGachaSound } from '../utils/battle-sound.ts'
import type { RevealItem } from '../utils/gacha-reveal.ts'
import type { PackDef } from '../../core/model/types.ts'
import GachaReveal from '../components/GachaReveal.vue'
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

/** 该卡池可抽取的英灵 */
function heroesOf(poolId: string) {
  const pool = POOLS.find((p) => p.id === poolId)
  if (!pool) return []
  return resolvePoolHeroIds(pool)
    .map((id) => HERO_INDEX.get(id))
    .filter((h) => !!h)
}

/** 货架上只展示前 HERO_PREVIEW 个英灵标签，其余用「+N」计数（计数不参与裁剪，永远可见） */
const HERO_PREVIEW = 8
function moreCount(poolId: string): number {
  return Math.max(0, heroesOf(poolId).length - HERO_PREVIEW)
}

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
const singleRates = computed(() => rates.value.rows.map((r) => `${r.rarity} ${formatRate(r.singleEffective / 100)}`))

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

/**
 * **开包演出 / 结果弹窗打开时，引导层让位**（细化稿 §7.4）。
 *
 * ⚠ 必须让位：这两层都是全屏的，引导层的说明卡浮在上面会挡住点击，
 *   而且它指向的锚点（购买按钮）在演出期间根本没意义。
 * ⚠ 让位**不是取消**：弹窗关掉后引导层回到原步骤，不重置进度。
 */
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

/**
 * 重复转化收益。
 *
 * ⚠ **实施修正（资源/背包版本 v10）**：重复卡**只给同名碎片**，全稀有度适用
 *   （设计稿 §2「某英灵的同名卡碎片｜抽到该英灵的重复卡，N、R、SR、SSR 均适用｜
 *   只给该英灵升星」）。英灵印记与「N 卡重复给银两」两条旧路径同时退役。
 */
const DUPLICATE_ROWS: { rarity: Rarity; note: string }[] = (
  ['SSR', 'SR', 'R', 'N'] as Rarity[]
).map((rarity) => ({ rarity, note: `同名碎片 ${GACHA.DUPLICATE_SHARDS[rarity]}` }))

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
  <div class="page">
    <div class="page-title">招募</div>

    <!-- 卡包货架 -->
    <section class="panel" data-testid="gacha-shelf">
      <div class="panel-title">
        <span>招募卡包</span>
        <span class="tiny muted">开包后立即通过召唤装置联络</span>
      </div>
      <div class="shelf">
        <article
          v-for="shelf in shelves"
          :key="shelf.pool.id"
          class="shelf-item"
          :class="{ on: shelf.pool.id === selectedPoolId }"
          :data-testid="`gacha-shelf-${shelf.pool.id}`"
          @click="selectPool(shelf.pool.id)"
        >
          <div
            class="pack-visual"
            :style="{
              '--pack-base': shelf.art.palette.base,
              '--pack-edge': shelf.art.palette.edge,
              '--pack-seal': shelf.art.palette.seal,
            }"
          >
            <div class="seal"></div>
            <div class="pack-body">
              <div class="pack-sigil">{{ shelf.art.sigil }}</div>
              <div class="pack-name">{{ shelf.pool.name }}</div>
            </div>
            <div class="pack-sheen"></div>
          </div>

          <div class="pack-info">
            <div class="tiny muted desc">{{ shelf.pool.desc }}</div>
            <div class="tiny muted">可联络 {{ heroesOf(shelf.pool.id).length }} 名人物</div>
            <div class="hero-pool-row">
              <div class="hero-pool">
                <span
                  v-for="h in heroesOf(shelf.pool.id).slice(0, HERO_PREVIEW)"
                  :key="h?.id"
                  class="tag"
                  :class="`tag-${h?.rarity.toLowerCase()}`"
                >
                  {{ h?.name }}
                </span>
              </div>
              <span v-if="moreCount(shelf.pool.id) > 0" class="more-chip">
                +{{ moreCount(shelf.pool.id) }}
              </span>
            </div>

            <button
              v-for="pack in shelf.packs"
              :key="pack.id"
              class="btn btn-primary btn-block buy-btn"
              :class="{ 'btn-sm': pack.count !== 10 }"
              :data-testid="`gacha-buy-${pack.id}`"
              :data-guide-anchor="pack.id === 'pack_newbie_ten' ? 'gacha-buy-pack_newbie_ten' : undefined"
              :disabled="!canBuy(pack)"
              @click.stop="openPack(pack)"
            >
              购买并开包
              <span class="tiny price">
                <img class="coin" :src="resourceIconPath('crystals')" alt="" />
                {{ formatNumber(priceOf(pack)) }}
              </span>
              <span class="tiny muted">{{ packSubtitle(pack) }}</span>
            </button>
            <div v-if="!shelf.packs.some((p) => canBuy(p))" class="tiny muted lack">{{ resourceName('crystals') }}不足</div>
          </div>
        </article>
      </div>
    </section>

    <!-- 概率公示 -->
    <section class="panel">
      <div class="panel-title">
        <span>概率公示</span>
        <span class="tiny muted">精确动态规划计算</span>
      </div>
      <table class="rate-table">
        <thead>
          <tr>
            <th>稀有度</th>
            <th>基础概率</th>
            <th>综合概率</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rates.rows" :key="row.rarity" :class="{ out: !row.inPool }">
            <td><span class="tag" :class="`tag-${row.rarity.toLowerCase()}`">{{ row.rarity }}</span></td>
            <td>{{ formatRate(row.baseRate / 100) }}</td>
            <td>{{ formatRate(row.tenPullEffective / 100) }}</td>
          </tr>
        </tbody>
      </table>
      <p class="tiny muted" style="margin: 8px 0 0; line-height: 1.7">
        综合概率指一次十连内至少出现 1 次该稀有度或更高的概率，由
        <b>精确动态规划</b>计算（与实际抽卡同源，无模拟误差）。
      </p>
      <p class="tiny muted" style="margin: 4px 0 0; line-height: 1.7">
        十连保底规则保证十连内至少 1 个 SR 及以上，故对应行显示
        {{ formatRate(100 / 100) }} 个百分点；有区分度的是 SSR 行与下方「当前保底进度下单抽概率」。
      </p>
      <p v-if="rates.newbieGuarantee" class="tiny muted" style="margin: 4px 0 0; line-height: 1.7">
        综合概率已计入首次十连保底。
      </p>
      <p v-if="!allInPool" class="tiny muted" style="margin: 4px 0 0; line-height: 1.7">
        本池未收录稀有度的单抽概率已并入池内最低稀有度（{{ mergedInto }}）。
      </p>
      <div class="tiny muted" style="margin-top: 6px">
        当前保底进度下单抽概率：{{ singleRates.join(' · ') }}
      </div>
    </section>

    <!-- 保底 -->
    <section class="panel">
      <div class="panel-title"><span>保底规则</span></div>
      <div class="row-between tiny">
        <span class="muted">大保底上限</span>
        <b>{{ rates.pityMax }} 抽</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">距必出还差</span>
        <b>{{ rates.pityRemaining }} 抽</b>
      </div>
      <div class="bar" style="margin: 6px 0 8px">
        <i :style="{ width: `${Math.min(100, (rates.pityRemaining / rates.pityMax) * 100)}%` }"></i>
      </div>
      <div class="row-between tiny">
        <span class="muted">软保底起点</span>
        <b>第 {{ rates.softPityStart }} 抽</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">十连保底</span>
        <b>至少 {{ GACHA.TEN_PULL_FLOOR }}</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">当前计数</span>
        <b>SSR {{ store.save.gacha.pitySSR }} · SR+ {{ store.save.gacha.pity10 }}</b>
      </div>
      <p class="tiny muted" style="margin: 8px 0 0">保底计数在各卡池之间共享继承。</p>
    </section>

    <!-- 钱包 -->
    <section class="panel">
      <div class="panel-title"><span>{{ resourceName('crystals') }}</span></div>
      <div class="row-between tiny">
        <span class="muted">当前余额</span>
        <b data-testid="gacha-crystals">{{ formatNumber(store.save.player.crystals) }}</b>
      </div>
      <p class="tiny muted" style="margin: 8px 0 0; line-height: 1.7">
        每次联络消耗 {{ formatNumber(GACHA.COST_SINGLE) }} 点{{ resourceName('crystals') }}。
        十连包消耗 {{ formatNumber(GACHA.COST_SINGLE * GACHA.TEN_PULL_COUNT) }} 点。
      </p>
    </section>

    <!-- 重复转化 -->
    <section class="panel">
      <div class="panel-title"><span>重复获取转化</span></div>
      <p class="tiny muted" style="margin: 0 0 8px">
        重复获得的队员不会直接提升强度，统一转化为该队员的<b>同名碎片</b>（只用于升星）。
      </p>
      <div v-for="row in DUPLICATE_ROWS" :key="row.rarity" class="row-between tiny dup-row">
        <span class="tag" :class="`tag-${row.rarity.toLowerCase()}`">{{ row.rarity }}</span>
        <span class="muted">{{ row.note }}</span>
      </div>
    </section>

    <!-- 历史 -->
    <section class="panel">
      <div class="panel-title">
        <span>招募记录</span>
        <span class="tiny muted">末 {{ history.length }} 条</span>
      </div>
      <div v-if="history.length === 0" class="empty" style="padding: 16px">尚无招募记录</div>
      <div v-for="(h, i) in history" :key="i" class="row-between tiny hist-row">
        <div class="row" style="gap: 6px">
          <span class="tag" :class="`tag-${h.rarity.toLowerCase()}`">{{ h.rarity }}</span>
          <span>{{ heroName(h.heroId) }}</span>
        </div>
        <span class="tiny muted">{{ h.isNew ? '新获得' : '重复转化' }}</span>
      </div>
    </section>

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

    <!-- 抽卡结果 -->
    <div v-if="resultOpen && result" class="mask" @click.self="resultOpen = false">
      <div class="dialog">
        <div class="panel-title">招募结果</div>
        <div v-if="result.newHeroes.length" class="new-heroes">
          <div class="tiny muted" style="margin-bottom: 6px">本次入队</div>
          <div class="new-hero-grid">
            <div v-for="(id, i) in result.newHeroes" :key="i" class="new-hero">
              <img
                :src="HERO_INDEX.get(id)?.portrait"
                class="portrait"
                :class="`portrait-${HERO_INDEX.get(id)?.rarity.toLowerCase()}`"
                width="84"
                height="112"
              />
              <span>{{ heroName(id) }}</span>
            </div>
          </div>
        </div>
        <div v-else class="tiny muted" style="margin-bottom: 8px">本次没有新队员加入。</div>
        <div class="row-between tiny">
          <span class="muted">同名碎片</span>
          <b>+{{ formatNumber(shardTotal) }}</b>
        </div>
        <div v-for="row in shardRows" :key="row.heroId" class="row-between tiny">
          <span class="muted">{{ row.name }}</span>
          <b>+{{ formatNumber(row.n) }}</b>
        </div>
        <button class="btn btn-primary btn-block" style="margin-top: 12px" @click="resultOpen = false">收下</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ── 卡包货架 ─────────────────────────────────── */
.shelf {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));
  align-items: start;
  gap: 10px;
}

.shelf-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  border-radius: 12px;
  border: 1px solid var(--c-line);
  background: var(--c-bg-2);
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease;
}

.shelf-item.on {
  border-color: var(--c-gold);
  background: #241f16;
}

/* 卡包封面（程序化 SVG，配色取自 core 的 PACK_ART） */
.pack-visual {
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 3.6;
  border-radius: 8px;
  overflow: hidden;
  background: linear-gradient(
    165deg,
    color-mix(in srgb, var(--pack-base) 82%, #fff 18%) 0%,
    var(--pack-base) 46%,
    color-mix(in srgb, var(--pack-base) 72%, #000 28%) 100%
  );
  border: 1px solid var(--pack-edge);
  box-shadow: 0 6px 16px -10px rgba(0, 0, 0, 0.9);
}

.pack-visual .seal {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 12px;
  background: linear-gradient(180deg, var(--pack-seal) 0%, color-mix(in srgb, var(--pack-seal) 62%, #000 38%) 100%);
  clip-path: polygon(
    0% 0%,
    100% 0%,
    100% 58%,
    93.33% 100%,
    86.66% 58%,
    80% 100%,
    73.33% 58%,
    66.66% 100%,
    60% 58%,
    53.33% 100%,
    46.66% 58%,
    40% 100%,
    33.33% 58%,
    26.66% 100%,
    20% 58%,
    13.33% 100%,
    6.66% 58%,
    0% 100%
  );
}

.pack-visual .pack-body {
  position: absolute;
  inset: 12px 0 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 6px 8px 10px;
}

.pack-sigil {
  width: 46%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--pack-seal) 66%, transparent);
  background: radial-gradient(circle at 50% 38%, color-mix(in srgb, var(--pack-seal) 22%, transparent) 0%, transparent 62%);
  color: var(--pack-seal);
  font-size: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 0 0 14px color-mix(in srgb, var(--pack-seal) 26%, transparent);
}

.pack-name {
  font-size: 12px;
  color: var(--pack-seal);
  text-align: center;
  text-shadow: 0 0 10px color-mix(in srgb, var(--pack-seal) 46%, transparent);
}

.pack-sheen {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    108deg,
    transparent 32%,
    rgba(255, 255, 255, 0.26) 47%,
    rgba(255, 255, 255, 0.06) 55%,
    transparent 66%
  );
  background-size: 260% 100%;
  background-position: 130% 0;
  background-repeat: no-repeat;
  transition: background-position 0.7s ease;
}

.shelf-item:hover .pack-sheen {
  background-position: -30% 0;
}

.pack-info {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.pack-info .desc {
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.buy-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 6px;
  line-height: 1.35;
}

.buy-btn .price {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

/* 按钮是浅金底，副标题跟随按钮的深色字，不能用全局的浅色 muted */
.buy-btn .muted {
  color: inherit;
}

.buy-btn .coin {
  width: 12px;
  height: 12px;
  display: inline-block;
}

.lack {
  color: var(--c-text-mute);
  text-align: center;
}

/* 标签区按固定 2 行裁剪；「+N」计数放在裁剪区之外，永远可见 */
.hero-pool-row {
  display: flex;
  align-items: flex-start;
  gap: 4px;
}

.hero-pool {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  max-height: 48px;
  overflow: hidden;
}

.more-chip {
  flex: none;
  align-self: flex-end;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--c-text-mute);
  border: 1px solid var(--c-line-2);
  white-space: nowrap;
}

.dup-row,
.hist-row {
  padding: 4px 0;
}

.new-heroes {
  margin-bottom: 10px;
}

/* 新获得英灵：3:4 完整卡面（与生成的卡面同比例，不裁切） */
.new-hero-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}

.new-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 84px;
  color: var(--c-gold-2);
  font-size: 12px;
  text-align: center;
}
</style>
