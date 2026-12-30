<script setup lang="ts">
/**
 * 副本：一次看一个关卡。上面选副本，中间选难度，看掉落，下面挑战或设为挂机。
 *
 * 关卡、解锁、掉落概率、保底和额度都取 core。技能和强化副本掉材料（`stage.drop`），
 * 遗物副本掉遗物（`stage.relicPool`），一关只有其中一种。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { gateDungeon, relicIconPath, resourceIconPath } from '../../core/config/art.ts'
import {
  DUNGEON_DIFFICULTY_ORDER,
  DUNGEON_INDEX,
  DUNGEON_VARIANT_ORDER,
  dungeonStageById,
  dungeonStageId,
  dungeonStagesOfVariant,
  dungeonVariantLabel,
  findDungeonVariant,
  findRelicDungeonVariant,
  type DungeonKind,
  type DungeonStageDef,
  type DungeonVariant,
  type DungeonVariantId,
} from '../../core/config/dungeons.ts'
import {
  DUNGEON_DIFFICULTIES,
  RELIC_DROP,
  type DungeonDifficultyId,
  type RelicStoneTierId,
} from '../../core/config/economy.ts'
import { DUNGEON_LABELS } from '../../core/config/game-terms.ts'
import { ITEM_DEFS } from '../../core/config/items.ts'
import { relicIdsBySet } from '../../core/config/relics.ts'
import type { Element } from '../../core/model/types.ts'
import { dungeonEncounter, dungeonStageUnlocked } from '../../core/systems/dungeons.ts'
import { RELIC_DEFS, RELIC_SETS, relicDropRates, relicQuotaLeft } from '../../core/systems/relic.ts'
import GameIcon from '../components/GameIcon.vue'
import { formatNumber, formatPower } from '../utils/format'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import { useGuideModule } from '../utils/useGuideModule'

const store = useGameStore()
const route = useRoute()
const router = useRouter()

const KINDS: DungeonKind[] = ['skill', 'enhance', 'relic']

function queryValue(key: string): string | undefined {
  const raw = route.query[key]
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' ? value : undefined
}

const kind = computed<DungeonKind>(() => {
  const raw = queryValue('kind')
  if (raw === 'enhance' || raw === 'relic') return raw
  return queryValue('relic') ? 'relic' : 'skill'
})

useGuideModule('dungeon_supply')

const variants = computed(() =>
  DUNGEON_VARIANT_ORDER.map((id) => DUNGEON_INDEX.get(id)!).filter((v) => v.kind === kind.value),
)

const isCleared = (stage: DungeonStageDef) => store.save.dungeons.cleared[stage.id] === true

/** 强化副本看仓库里的最高等级，本地只有已装备的遗物，要等服务端统计 */
const waiting = computed(() => kind.value === 'enhance' && !store.relicStatsLoaded)
const unlockOf = (stage: DungeonStageDef) =>
  dungeonStageUnlocked(store.save, stage, { maxRelicLevel: store.relicStats.maxLevel })
const variantLocked = (v: DungeonVariant) => !waiting.value && !unlockOf(dungeonStagesOfVariant(v.id)[0]!).unlocked

/** 这类副本正在挂机的关卡 */
const idleStage = computed(() => {
  const target = store.save.idle.channels[kind.value].target
  return target && 'dungeonStageId' in target ? dungeonStageById(target.dungeonStageId) : null
})

// ─────────────────────────── 选中的关卡 ───────────────────────────

const variantId = ref<DungeonVariantId>('skillGold')
const difficulty = ref<DungeonDifficultyId>('easy')
const variant = computed(() => DUNGEON_INDEX.get(variantId.value)!)
const stage = computed(() => dungeonStageById(dungeonStageId(variantId.value, difficulty.value))!)

/** 换副本时停在第一个没打过的难度 */
function pick(id: DungeonVariantId): void {
  variantId.value = id
  difficulty.value = dungeonStagesOfVariant(id).find((s) => !isCleared(s))?.difficulty ?? 'hard'
}

// 背包、套装页和成长提示会带着五行、石档、套装或关卡过来
watch(
  () => route.fullPath,
  () => {
    if (route.name !== 'dungeon') return
    const linked = dungeonStageById(queryValue('stage') ?? '')
    if (linked && DUNGEON_INDEX.get(linked.variantId)?.kind === kind.value) {
      variantId.value = linked.variantId
      difficulty.value = linked.difficulty
      return
    }
    const wanted = kind.value === 'relic'
      ? findRelicDungeonVariant(queryValue('relic') ?? '')
      : findDungeonVariant(kind.value, queryValue('element') as Element | undefined, queryValue('tier') as RelicStoneTierId | undefined)
    pick(wanted?.id ?? idleStage.value?.variantId
      ?? variants.value.find((v) => !variantLocked(v))?.id ?? variants.value[0]!.id)
  },
  { immediate: true },
)

const art = computed(() => gateDungeon(stage.value.id)!)
const unlock = computed(() => unlockOf(stage.value))
const placeName = computed(() => stage.value.name.split(' · ').at(-1))
const introductory = computed(() => dungeonEncounter(store.save, stage.value).introductory)
const lacking = computed(() => Math.max(0, stage.value.powerRequired - store.teamPower))
const isIdle = computed(() => idleStage.value?.id === stage.value.id)
const pityLeft = computed(() => Math.max(1, RELIC_DROP.PITY_SSR - (store.save.relicPity[stage.value.id] ?? 0)))
/** 额度按服务端同一套日期算，时间用注入的时钟 */
const quotaLeft = computed(() => relicQuotaLeft(store.save, store.now()))

const range = (r: { min: number; max: number }) => (r.min === r.max ? `${r.min}` : `${r.min}~${r.max}`)

/** 进不去时该去哪 */
const exit = computed(() => {
  if (waiting.value || unlock.value.unlocked) return null
  if (kind.value === 'relic') return { id: 'dungeon-go-expedition', label: '去远征', to: '/expedition' }
  if (kind.value === 'enhance') return { id: 'dungeon-go-relic-dungeon', label: `去${DUNGEON_LABELS.relic}`, to: '/dungeon?kind=relic' }
  return { id: 'dungeon-go-gacha', label: '去招募', to: '/gacha' }
})

// ─────────────────────────── 说明抽屉 ───────────────────────────

const infoOpen = ref(false)
watch(infoOpen, (open) => (open ? lockBodyScroll() : unlockBodyScroll()))
onBeforeUnmount(() => { if (infoOpen.value) unlockBodyScroll() })

/** 公示和实际掉落用同一个函数。先取两位小数，免得 0.45 印成 45.0%。 */
const rateRows = computed(() => {
  const tables = DUNGEON_DIFFICULTY_ORDER.map((id) => ({ id, rates: relicDropRates(id) }))
  return [...tables[0]!.rates].reverse().map(({ rarity }) => ({
    rarity,
    cells: tables.map((t) => ({
      id: t.id,
      text: `${Number(((t.rates.find((r) => r.rarity === rarity)?.percent ?? 0) * 100).toFixed(2))}%`,
    })),
  }))
})

// 通关记录、套装件数都可能在别的设备上变过，进页面刷新一次
onMounted(() => {
  void store.loadRelicStats()
  void store.refreshSave()
})

function switchKind(next: DungeonKind) {
  void router.replace({ path: '/dungeon', query: { kind: next } })
}

/** 打赢一次就算通关 */
async function challenge() {
  if (store.teamEmpty) {
    void router.push('/formation')
    return
  }
  const target = stage.value
  const res = await store.challengeDungeon(target.id)
  if (!res) return
  if (res.win && !target.drop) void store.loadRelicStats()
  store.queueChallengeNotice(() => notifyDungeon(target, res))
}

function notifyDungeon(stage: DungeonStageDef, res: NonNullable<Awaited<ReturnType<typeof store.challengeDungeon>>>) {
  const drop = stage.drop
  if (drop) {
    // 材料副本：产出是堆叠物 → 报「道具名 ×数量」
    const itemName = ITEM_DEFS[drop.itemId].name
    const amount = res.rewards.items?.[drop.itemId] ?? 0
    if (res.win) {
      store.notify(
        res.firstClear
          ? `首次通关 ${stage.name} · ${itemName} ×${amount}`
          : `${stage.name} 胜利 · ${itemName} ×${amount}`,
        'ok',
      )
    } else {
      store.notify(`${stage.name} 挑战失败`, 'warn')
    }
    return
  }
  // ⚠ 遗物副本：产出是**实例**（`rewards.relics` 是遗物定义 id 列表，不是数量）
  //   —— 报件数与名字，别去读 `rewards.items`（那儿是空的）。
  const names = (res.rewards.relics ?? []).map((id) => RELIC_DEFS.get(id)?.name ?? id)
  if (res.win) {
    const detail = names.length > 0 ? names.join('、') : '无产出'
    store.notify(
      res.firstClear ? `首次通关 ${stage.name} · 遗物 ${detail}` : `${stage.name} 胜利 · 遗物 ${detail}`,
      'ok',
    )
  } else {
    store.notify(`${stage.name} 挑战失败`, 'warn')
  }
}

/** 只有通关过的关卡能挂机 */
async function setAsIdleChannel() {
  const target = stage.value
  const res = await store.setIdleChannel({ channel: kind.value, dungeonStageId: target.id })
  if (res) store.notify(`挂机已换成 ${target.name}`, 'ok')
}
</script>

<template>
  <div class="dungeon-page page">
    <div class="scene" :style="{ backgroundImage: `url(${art.path})` }"></div>
    <h1 class="sr-only">副本</h1>

    <nav class="kind-tabs" aria-label="副本种类">
      <button
        v-for="k in KINDS"
        :key="k"
        :aria-pressed="k === kind"
        :data-testid="`dungeon-kind-${k}`"
        @click="switchKind(k)"
      >
        {{ DUNGEON_LABELS[k] }}
      </button>
    </nav>

    <div class="variants" :aria-label="DUNGEON_LABELS[kind]">
      <button
        v-for="v in variants"
        :key="v.id"
        :class="{ locked: variantLocked(v) }"
        :aria-pressed="v.id === variantId"
        :data-testid="`dungeon-variant-${v.id}`"
        @click="pick(v.id)"
      >
        <i>
          <img
            :src="v.itemId ? resourceIconPath(ITEM_DEFS[v.itemId].iconKey) : relicIconPath(relicIdsBySet(v.relicSetIds![0]!)[0]!)"
            alt=""
            width="44"
            height="44"
          />
          <GameIcon v-if="variantLocked(v)" name="lock" :size="18" />
          <em v-else-if="idleStage?.variantId === v.id">挂机</em>
        </i>
        {{ v.element ?? dungeonVariantLabel(v) }}
      </button>
    </div>

    <section class="stage-card" :data-testid="`dungeon-stage-${stage.id}`">
      <h2>{{ placeName }}</h2>
      <div class="levels" role="group" aria-label="难度">
        <button
          v-for="d in DUNGEON_DIFFICULTIES"
          :key="d.id"
          :aria-pressed="d.id === difficulty"
          :data-testid="`dungeon-difficulty-${d.id}`"
          @click="difficulty = d.id"
        >
          {{ d.name }}
          <GameIcon
            v-if="store.save.dungeons.cleared[dungeonStageId(variantId, d.id)]"
            name="check"
            :size="15"
            role="img"
            aria-label="已通关"
          />
        </button>
      </div>

      <div class="ground">
        <!-- 材料 -->
        <div v-if="stage.drop" class="loot">
          <img :src="resourceIconPath(ITEM_DEFS[stage.drop.itemId].iconKey)" alt="" width="72" height="72" />
          <div>
            <b>{{ ITEM_DEFS[stage.drop.itemId].name }}</b>
            <span>每胜 {{ range(stage.drop) }} 个</span>
            <span>已有 {{ formatNumber(store.save.items[stage.drop.itemId] ?? 0) }}</span>
          </div>
        </div>

        <!-- 遗物：两套各五件，拥有的亮起来 -->
        <template v-else>
          <button
            v-for="setId in variant.relicSetIds ?? []"
            :key="setId"
            class="set-row"
            :data-testid="`relic-set-progress-${setId}`"
            @click="router.push('/forge/sets')"
          >
            <b>{{ RELIC_SETS.get(setId)?.name ?? setId }}</b>
            <img
              v-for="id in relicIdsBySet(setId)"
              :key="id"
              :class="{ off: !store.relicStats.byDefId[id] }"
              :data-rarity="RELIC_DEFS.get(id)?.rarity"
              :src="relicIconPath(id)"
              :alt="RELIC_DEFS.get(id)?.name"
              width="42"
              height="42"
            />
          </button>
          <div class="relic-facts">
            <span>每胜 {{ range(RELIC_DROP.COUNT[stage.difficulty]) }} 件</span>
            <span :data-testid="`relic-pity-${stage.id}`">再 {{ pityLeft }} 件保底 SSR</span>
          </div>
        </template>

        <div class="state-row">
          <span v-if="waiting">{{ store.offline ? '离线时看不到仓库' : '正在读取仓库…' }}</span>
          <span v-else-if="!unlock.unlocked" class="low">{{ unlock.reason }}</span>
          <span v-else-if="introductory" class="good">首件优待，敌人已削弱</span>
          <span v-else-if="lacking > 0" class="low">还差 {{ formatPower(lacking) }} 战力</span>
          <span v-else class="good">战力充足</span>
          <button data-testid="dungeon-info-open" @click="infoOpen = true">{{ kind === 'relic' ? '概率公示' : '说明' }}</button>
        </div>

        <div class="actions">
          <button
            class="btn"
            :data-testid="`dungeon-set-channel-${stage.id}`"
            :disabled="!isCleared(stage) || isIdle"
            @click="setAsIdleChannel"
          >
            {{ isIdle ? '挂机中' : isCleared(stage) ? '设为挂机' : '通关后可挂机' }}
          </button>
          <button v-if="exit" class="btn btn-primary" :data-testid="exit.id" @click="router.push(exit.to)">{{ exit.label }}</button>
          <button
            v-else
            class="btn btn-primary"
            :data-testid="`dungeon-challenge-${stage.id}`"
            :data-guide-anchor="waiting ? undefined : `dungeon-challenge-${kind}`"
            :disabled="waiting || store.offline"
            @click="challenge"
          >
            {{ store.teamEmpty ? '去编队' : '挑战' }}
          </button>
        </div>
      </div>
    </section>

    <div v-if="infoOpen" class="sheet-mask" @click.self="infoOpen = false">
      <div class="sheet" data-testid="dungeon-info">
        <div class="panel-title">
          <span>{{ DUNGEON_LABELS[kind] }}说明</span>
          <button class="btn btn-sm btn-ghost" data-testid="dungeon-info-close" @click="infoOpen = false">关闭</button>
        </div>
        <template v-if="kind === 'relic'">
          <table class="rates">
            <thead>
              <tr><th>每件概率</th><th v-for="d in DUNGEON_DIFFICULTIES" :key="d.id">{{ d.name }}</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in rateRows" :key="row.rarity">
                <td><span class="tag" :class="`tag-${row.rarity.toLowerCase()}`">{{ row.rarity }}</span></td>
                <td v-for="c in row.cells" :key="c.id" :data-testid="`relic-rate-${c.id}-${row.rarity}`">{{ c.text }}</td>
              </tr>
            </tbody>
          </table>
          <p class="quota">
            今日挂机还能得 <b data-testid="relic-daily-quota">{{ quotaLeft }}</b> 件，每天最多 {{ RELIC_DROP.DAILY_CAP }} 件，手动挑战不限。
          </p>
        </template>
        <ul>
          <li v-if="kind === 'relic'">同一关连续 {{ RELIC_DROP.PITY_SSR }} 件没有 SSR，下一件就是 SSR。</li>
          <li>打赢一次就能设为挂机，和远征同时进行。</li>
          <li>副本只掉这里写的东西，不影响远征进度。</li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped src="../styles/dungeon.css"></style>
