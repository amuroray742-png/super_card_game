<script setup lang="ts">
/**
 * 阵位：6 个槽位、战力、一行提示和「一键编队」。
 *
 * 预设、出手顺序、羁绊和像素视图收在「更多」里，规则点开再看。
 * 这是决策型页面，整页在 360×640 上不滚动（铁律 #68 / #71）。
 *
 * 槽位和提示取 `utils/team-view.ts`，自动编队方案取 core 的 `planAutoTeam`，
 * 改队伍一律走服务端动作（铁律 #11）。
 */
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import HeroPixel from '../components/HeroPixel.vue'
import GameIcon from '../components/GameIcon.vue'
import { expeditionArt } from '../../core/config/art.ts'
import { FRONT_SLOTS } from '../../core/systems/team.ts'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { teamArchetypes } from '../../core/systems/archetype.ts'
import { planAutoTeam } from '../../core/systems/derive.ts'
import {
  archetypeHint,
  bondProgressList,
  formationHint,
  formationSlotRows,
  trioHint,
} from '../utils/team-view.ts'
import { formatNumber, formatPower } from '../utils/format'
import TeamPickerSheet from '../components/TeamPickerSheet.vue'
import TeamBondSheet from '../components/TeamBondSheet.vue'
import TeamPresetSheet from '../components/TeamPresetSheet.vue'
import TeamOrderSheet from '../components/TeamOrderSheet.vue'
import { useGuideModule } from '../utils/useGuideModule'

const store = useGameStore()
const router = useRouter()

// 「战术偏好」的引导由预设抽屉自己声明
useGuideModule('team_preset')

/** 槽位行（按真实槽位序：0-2 前排 / 3-5 后排） */
const rows = computed(() => formationSlotRows(store.save))
// 阵位页默认展示正式卡牌立绘。像素小人只作为可选的战场预览，不抢主视图。
const pixel = ref(false)
const field = computed(() => ({ '--field': 'url(' + expeditionArt(store.nextChallengeStage.id) + ')' }))
const lines = computed(() => [
  { title: '前排', slots: rows.value.filter((r) => r.kind === 'front') },
  { title: '后排', slots: rows.value.filter((r) => r.kind === 'back') },
])

const bondProgress = computed(() => bondProgressList(store.bondStates))
/** 顶上唯一的一行提示 */
const hint = computed(() => formationHint(store.save, store.archetypes, bondProgress.value))

function openHint(): void {
  if (hint.value.slot === undefined) bondOpen.value = true
  else pickerSlot.value = hint.value.slot
}

/** 自动编队方案（core 纯函数） */
const autoPlan = computed(() => planAutoTeam(store.save))
/** 方案凑成了哪一套，或者还差哪种人 */
const autoHints = computed(() => {
  const { slots, heroIds } = autoPlan.value
  const save = { ...store.save, team: { ...store.save.team, slots } }
  return [archetypeHint(save, teamArchetypes(heroIds.map((id) => HERO_INDEX.get(id)!))), trioHint(save)]
})

/** 一键编队方案里的人名（前排 / 后排） */
function planNames(kind: 'front' | 'back'): string {
  const ids = autoPlan.value.slots.filter(
    (id, i) => id !== null && (kind === 'front' ? i < FRONT_SLOTS : i >= FRONT_SLOTS),
  )
  if (ids.length === 0) return '（无）'
  return ids
    .map((id) => store.ownedHeroes.find((h) => h.id === id)?.name ?? '未知')
    .join(' · ')
}

// ─────────────────────────── 抽屉状态 ───────────────────────────

/** 选人抽屉打开的槽位（null = 关闭） */
const pickerSlot = ref<number | null>(null)
const bondOpen = ref(false)
const presetOpen = ref(false)
/** 出手顺序抽屉（战斗重设计 §6：预计首回合顺序 + 相生支援链） */
const orderOpen = ref(false)
/** 一键编队的确认框 */
const autoConfirmOpen = ref(false)

/** 「更多」里的四项，点一项就收起它 */
const moreOpen = ref(false)
const more = computed(() => [
  { id: 'formation-preset-open', icon: 'save', label: '预设', run: () => (presetOpen.value = true) },
  { id: 'formation-order-open', icon: 'order', label: '出手顺序', run: () => (orderOpen.value = true) },
  { id: 'formation-bond-open', icon: 'bond', label: '羁绊', run: () => (bondOpen.value = true) },
  { id: 'formation-view', icon: 'pixel', label: pixel.value ? '卡面' : '像素小人', run: () => (pixel.value = !pixel.value) },
] as const)
function runMore(run: () => void): void {
  moreOpen.value = false
  run()
}

// ─────────────────────────── 一键编队 ───────────────────────────

function openAutoConfirm(): void {
  if (autoPlan.value.heroIds.length === 0) {
    store.notify('尚未招募队员', 'warn')
    return
  }
  autoConfirmOpen.value = true
}

/**
 * 应用自动编队方案（**一次** `team.setSlots`，原子落库）。
 *
 * ⚠ 战力差 = 方案战力 − 当前战力，两者**同一口径**（都含羁绊与永久加成）。
 */
async function applyAuto(): Promise<void> {
  const before = store.teamPower
  const plan = autoPlan.value
  const res = await store.setSlots(plan.slots)
  autoConfirmOpen.value = false
  if (!res) return
  const delta = plan.power - before
  store.notify(`已自动编队，战力 ${delta >= 0 ? '+' : ''}${formatNumber(delta)}`, 'ok')
}
</script>

<template>
  <div class="page war-room" :style="field">
    <header class="formation-head">
      <div class="formation-power">
        <small>编队战力</small>
        <b data-testid="formation-power">{{ formatPower(store.teamPower) }}</b>
      </div>
      <button
        v-if="store.ownedHeroes.length > 0"
        class="formation-hint"
        data-testid="formation-hint"
        :data-kind="hint.kind"
        @click="openHint"
      >
        <GameIcon :name="hint.kind === 'placement' ? 'formation' : 'bond'" :size="17" />
        <span>{{ hint.text }}</span>
        <GameIcon name="next" :size="13" />
      </button>
    </header>

    <!-- 一个队员都没有：给出招募入口（铁律 #10） -->
    <div v-if="store.ownedHeroes.length === 0" class="empty formation-empty">
      尚未招募队员<br />
      <button class="btn btn-primary" @click="router.push('/gacha')">前往招募</button>
    </div>

    <template v-else>
      <div class="war-field" :class="{ pixel }">
        <section v-for="line in lines" :key="line.title" class="formation-row">
          <h2 class="formation-row-title">{{ line.title }}</h2>
          <div class="formation-slots">
            <button
              v-for="row in line.slots"
              :key="row.index"
              class="formation-slot"
              :data-rarity="row.rarity"
              :class="{ filled: !!row.heroId }"
              :data-testid="`formation-slot-${row.index}`"
              :aria-label="row.heroId ? line.title + '，' + row.name : line.title + '，空位'"
              @click="pickerSlot = row.index"
            >
              <HeroPixel v-if="row.heroId && pixel" :hero-id="row.heroId" />
              <img v-else-if="row.heroId" :src="row.portrait" class="formation-slot-portrait" alt="" />
              <span v-else class="formation-slot-empty">＋</span>
              <span v-if="row.heroId" class="formation-slot-name">
                <b>{{ row.name }}</b>
                <small>Lv{{ row.level }}</small>
              </span>
            </button>
          </div>
        </section>
      </div>

      <footer class="formation-actions">
        <button class="btn" data-testid="formation-more" @click="moreOpen = true"><GameIcon name="more" :size="18" />更多</button>
        <button class="btn btn-primary" data-testid="formation-autofill" data-guide-anchor="formation-autofill" @click="openAutoConfirm">
          一键编队
        </button>
      </footer>
    </template>

    <!-- 更多：预设、出手顺序、羁绊、像素视图 -->
    <div v-if="moreOpen" class="sheet-mask" @click.self="moreOpen = false">
      <div class="sheet formation-more" data-testid="formation-more-sheet">
        <button v-for="m in more" :key="m.id" :data-testid="m.id" @click="runMore(m.run)">
          <i><GameIcon :name="m.icon" :size="25" /></i>{{ m.label }}
        </button>
      </div>
    </div>

    <!-- 选人抽屉（点槽位升起） -->
    <TeamPickerSheet
      v-if="pickerSlot !== null"
      :slot="pickerSlot"
      @close="pickerSlot = null"
    />

    <!-- 羁绊抽屉 -->
    <TeamBondSheet v-if="bondOpen" @close="bondOpen = false" />

    <!-- 预设抽屉 -->
    <TeamPresetSheet v-if="presetOpen" @close="presetOpen = false" />

    <!-- 出手顺序抽屉（预计首回合顺序 + 相生支援链） -->
    <TeamOrderSheet v-if="orderOpen" @close="orderOpen = false" />

    <!-- 一键编队：确认框（覆盖玩家当前阵容，必须先看一眼） -->
    <div v-if="autoConfirmOpen" class="mask" @click.self="autoConfirmOpen = false">
      <div class="dialog" data-testid="formation-autofill-dialog">
        <div class="panel-title">
          <span>一键编队</span>
          <button class="btn btn-sm btn-ghost" @click="autoConfirmOpen = false">关闭</button>
        </div>
        <p class="tiny muted" style="margin: 0 0 8px; line-height: 1.7">
          先凑齐一套流派（<b>制造者</b>、<b>利用者</b>和能治疗或加盾的人），再按战力补满 6 人。会覆盖当前阵容。
        </p>
        <p class="tiny" style="margin: 0 0 8px; line-height: 1.7" data-testid="formation-autofill-archetype">
          <template v-for="hint in autoHints" :key="hint?.title">
            <span v-if="hint" style="display: block">
              <b style="color: var(--c-gold-2)">{{ hint.title }}</b> <span class="muted">{{ hint.detail }}</span>
            </span>
          </template>
        </p>
        <div class="row-between tiny" style="margin-bottom: 4px">
          <b>前排</b>
          <span class="muted">{{ planNames('front') }}</span>
        </div>
        <div class="row-between tiny" style="margin-bottom: 4px">
          <b>后排</b>
          <span class="muted">{{ planNames('back') }}</span>
        </div>
        <div class="row-between tiny" style="margin-top: 8px">
          <span class="muted">编队战力</span>
          <span>
            {{ formatNumber(store.teamPower) }} → <b>{{ formatNumber(autoPlan.power) }}</b>
          </span>
        </div>
        <div class="row" style="gap: 6px; margin-top: 12px">
          <button class="btn btn-sm" style="flex: 1" @click="autoConfirmOpen = false">取消</button>
          <button
            class="btn btn-sm btn-primary"
            style="flex: 1"
            data-testid="formation-autofill-apply"
            @click="applyAuto"
          >
            应用这套编队
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped src="../styles/formation.css"></style>
