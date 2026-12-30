<script setup lang="ts">
/**
 * 背包：遗物、材料、碎片。
 *
 * 格子只显示图标和数量，点开再看用途、来源和下一步。
 * 训练只在队员详情页做，这里选好人就跳过去。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import RelicWarehouse from '../components/RelicWarehouse.vue'
import {
  ITEM_DEFS,
  ITEM_LIST,
  isExpBook,
  itemDesc,
  itemElement,
  type ItemId,
} from '../../core/config/items.ts'
import { LEVEL } from '../../core/config/economy.ts'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { resourceIconPath } from '../../core/config/art.ts'
import { starUpCost } from '../../core/systems/growth.ts'
import { formatNumber } from '../utils/format'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'

const store = useGameStore()
const route = useRoute()
const router = useRouter()

const TABS = { relics: '遗物', items: '材料', shards: '碎片' } as const
type Tab = keyof typeof TABS
/** 旧链接里的三个材料分类都并进了「材料」 */
const OLD_ITEM_TABS = ['skillMat', 'relicStone', 'expBook']

const tab = computed<Tab>(() => {
  const value = String(route.query.tab ?? '')
  if (value in TABS) return value as Tab
  return OLD_ITEM_TABS.includes(value) ? 'items' : 'relics'
})

function selectTab(next: Tab) {
  void router.replace({ path: route.path, query: { tab: next } })
}

// ─────────────── 材料 ───────────────

const itemId = ref<ItemId | null>(null)
const picking = ref(false)
const item = computed(() => (itemId.value ? ITEM_DEFS[itemId.value] : null))

function itemCount(id: ItemId) {
  return store.save.items[id] ?? 0
}

function goSource() {
  const id = itemId.value
  if (!id) return
  if (isExpBook(id)) return void router.push('/expedition')
  const element = itemElement(id)
  void router.push({
    path: '/dungeon',
    query: element ? { kind: 'skill', element } : { kind: 'enhance', tier: id },
  })
}

/** 能训练的队员，上阵的排前面 */
const trainees = computed(() => {
  const team = store.save.team.slots
  return store.ownedHeroes
    .map((hero) => ({
      hero,
      level: store.save.heroes[hero.id]?.level ?? 1,
      onTeam: team.includes(hero.id),
    }))
    .filter((row) => row.level < LEVEL.MAX)
    .sort((a, b) => Number(b.onTeam) - Number(a.onTeam) || b.level - a.level || (a.hero.id < b.hero.id ? -1 : 1))
})

// ─────────────── 碎片 ───────────────

const shardId = ref<string | null>(null)

/** 有碎片的队员，能升星的排前面 */
const shardRows = computed(() =>
  Object.entries(store.save.player.shards)
    .filter(([, count]) => count > 0)
    .flatMap(([id, count]) => {
      const hero = HERO_INDEX.get(id)
      const state = store.save.heroes[id]
      if (!hero || !state) return []
      const need = starUpCost(state.star)?.shards ?? 0
      return [{ hero, count, star: state.star, need, ready: need > 0 && count >= need }]
    })
    .sort((a, b) => Number(b.ready) - Number(a.ready) || b.count - a.count || (a.hero.id < b.hero.id ? -1 : 1)),
)
const shard = computed(() => shardRows.value.find((row) => row.hero.id === shardId.value) ?? null)

// ─────────────── 抽屉 ───────────────

const sheetOpen = computed(() => !!item.value || !!shard.value)

function closeSheet() {
  itemId.value = null
  shardId.value = null
  picking.value = false
}

watch(sheetOpen, (open) => (open ? lockBodyScroll() : unlockBodyScroll()))
watch(tab, closeSheet)
onBeforeUnmount(() => {
  if (sheetOpen.value) unlockBodyScroll()
})
</script>

<template>
  <div class="page inventory">
    <nav class="bag-tabs" aria-label="背包分类">
      <button
        v-for="(label, key) in TABS"
        :key="key"
        :aria-pressed="tab === key"
        :data-testid="`backpack-tab-${key}`"
        @click="selectTab(key)"
      >
        {{ label }}
      </button>
    </nav>

    <RelicWarehouse v-if="tab === 'relics'" />

    <div v-else-if="tab === 'items'" class="bag-grid">
      <button
        v-for="def in ITEM_LIST"
        :key="def.id"
        class="bag-cell"
        :class="{ off: !itemCount(def.id) }"
        :aria-label="`${def.name} ${itemCount(def.id)}`"
        :data-testid="`backpack-item-${def.id}`"
        @click="itemId = def.id"
      >
        <img :src="resourceIconPath(def.iconKey)" alt="" />
        <b v-if="itemCount(def.id)">{{ formatNumber(itemCount(def.id)) }}</b>
      </button>
    </div>

    <template v-else>
      <div v-if="shardRows.length" class="bag-grid">
        <button
          v-for="row in shardRows"
          :key="row.hero.id"
          class="bag-cell face"
          :data-rarity="row.hero.rarity"
          :aria-label="`${row.hero.name}碎片 ${row.count}${row.ready ? '，可升星' : ''}`"
          :data-testid="`backpack-shard-${row.hero.id}`"
          @click="shardId = row.hero.id"
        >
          <img :src="row.hero.portrait" alt="" loading="lazy" />
          <i v-if="row.ready" class="ready">可升星</i>
          <b>{{ row.count }}</b>
        </button>
      </div>
      <div v-else class="empty">
        招募到重复队员时会得到碎片
        <button class="btn btn-block" data-testid="backpack-go-gacha" @click="router.push('/gacha')">去招募</button>
      </div>
    </template>

    <!-- 材料详情；训练手册点「使用」后在同一个抽屉里选队员 -->
    <div v-if="item" class="sheet-mask" @click.self="closeSheet">
      <section class="sheet-col" role="dialog" :aria-label="item.name" data-testid="backpack-item-info">
        <template v-if="picking">
          <h2 class="pick-title">训练哪名队员</h2>
          <div class="sheet-body" data-testid="backpack-hero-picker">
            <button
              v-for="row in trainees"
              :key="row.hero.id"
              class="picker-row"
              :data-testid="`backpack-pick-hero-${row.hero.id}`"
              @click="router.push({ path: `/hero/${row.hero.id}`, query: { train: item.id } })"
            >
              <img class="pick-face" :src="row.hero.portrait" alt="" loading="lazy" />
              <b>{{ row.hero.name }}</b>
              <span v-if="row.onTeam" class="tag tag-ssr">上阵</span>
              <span class="pick-level">Lv{{ row.level }}</span>
            </button>
            <div v-if="!trainees.length" class="empty">没有可以训练的队员</div>
          </div>
        </template>
        <template v-else>
          <div class="item-head">
            <div class="bag-cell" :class="{ off: !itemCount(item.id) }">
              <img :src="resourceIconPath(item.iconKey)" alt="" />
              <b>{{ formatNumber(itemCount(item.id)) }}</b>
            </div>
            <div>
              <h2>{{ item.name }}</h2>
              <p>{{ itemDesc(item.id) }}</p>
              <small>来自{{ item.source }}</small>
            </div>
          </div>
          <div class="item-actions">
            <button class="btn" data-testid="backpack-item-go" @click="goSource">去获取</button>
            <button
              v-if="isExpBook(item.id) && itemCount(item.id)"
              class="btn btn-primary"
              data-testid="backpack-item-use"
              @click="picking = true"
            >
              使用
            </button>
          </div>
        </template>
      </section>
    </div>

    <div v-else-if="shard" class="sheet-mask" @click.self="closeSheet">
      <section class="sheet-col" role="dialog" :aria-label="shard.hero.name" data-testid="backpack-shard-info">
        <div class="item-head">
          <div class="bag-cell face" :data-rarity="shard.hero.rarity">
            <img :src="shard.hero.portrait" alt="" />
            <b>{{ shard.count }}</b>
          </div>
          <div>
            <h2>{{ shard.hero.name }}的碎片</h2>
            <p>{{ shard.need ? `升到 ${shard.star + 1} 星需要 ${shard.need} 片` : '已满星' }}</p>
            <small>来自招募重复队员</small>
          </div>
        </div>
        <div class="item-actions">
          <button class="btn" data-testid="backpack-shard-gacha" @click="router.push('/gacha')">去招募</button>
          <button
            class="btn"
            :class="{ 'btn-primary': shard.ready }"
            data-testid="backpack-shard-hero"
            @click="router.push({ path: `/hero/${shard.hero.id}`, query: { star: 1 } })"
          >
            {{ shard.ready ? '去升星' : '查看队员' }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped src="../styles/backpack.css"></style>
