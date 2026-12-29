<script setup lang="ts">
/**
 * 阵位：6 槽编队（前排 3 / 后排 3）、羁绊与预设编队。
 *
 * ## 版面契约（**决策型**页面 · 阵位页交互优化 v16）
 *
 * 阵位页是**决策型**页面（内容固定：6 个槽 + 羁绊 + 预设）⇒
 * **整页不许有纵向滚动**（AGENTS.md 铁律 #68）。
 * 旧版是「总览 / 前排 / 后排 / 羁绊（12 条全平铺）/ 预设」五块面板纵向堆叠
 * ⇒ 羁绊约 660px，把页面拉到三屏以上，而**编队这个主操作**只在第一屏。
 *
 * 现在：
 * - 一行**概览**（编队战力 + 上阵 n/6 + 羁绊入口）；
 * - 一行**操作**（一键编队 / 预设 / 前往推征）；
 * - 一行**羁绊提示**（离激活最近的那条 · 还差几个 —— 铁律 #27）；
 * - **前排 3 格 + 后排 3 格**（3:4 卡面，紧凑）；
 * - 羁绊与预设收进**底部抽屉**（不跳页、不加页面深度）。
 *
 * ## 口径
 *
 * - 槽位 / 羁绊进度一律取 `presentation/utils/team-view.ts`（纯函数，可单测）；
 * - 自动编队方案取 core 的 `planAutoTeam`（纯函数，可单测）；
 * - 战力取 store（core 计算），组件不自行判定；
 * - 改存档**一律走服务端动作**（`team.setSlots` / `team.applyPreset` …），
 *   客户端不直接改 `store.save.team.slots`（铁律 #11 / #29）。
 */
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import HeroPixel from '../components/HeroPixel.vue'
import { expeditionArt } from '../../core/config/art.ts'
import { FRONT_SLOTS, TEAM_SIZE } from '../../core/systems/team.ts'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { teamArchetypes } from '../../core/systems/archetype.ts'
import { planAutoTeam } from '../../core/systems/derive.ts'
import {
  archetypeHint,
  bondProgressList,
  filledSlotCount,
  formationSlotRows,
  nearestBond,
  trioHint,
} from '../utils/team-view.ts'
import { formatNumber, formatPower } from '../utils/format'
import { chargeRuleText } from '../../core/utils/charge.ts'
import TeamPickerSheet from '../components/TeamPickerSheet.vue'
import { previewGuardLinks } from '../../core/systems/formation-preview.ts'
import TeamBondSheet from '../components/TeamBondSheet.vue'
import TeamPresetSheet from '../components/TeamPresetSheet.vue'
import TeamOrderSheet from '../components/TeamOrderSheet.vue'
import { useGuideModule } from '../utils/useGuideModule'

const store = useGameStore()
const router = useRouter()

// ⚠ 「编队预设」教学由**阵位页承载**（入口路由 `formation`）；
//   「战术偏好」在预设抽屉里，由 `TeamPresetSheet` 自己声明（抽屉开 ⇒ 承载）。
useGuideModule('team_preset')

/** 槽位行（按真实槽位序：0-2 前排 / 3-5 后排） */
const rows = computed(() => formationSlotRows(store.save))
const guardLinks = computed(() => previewGuardLinks(store.save))
const focusedSlot = ref<number | null>(null)
const guardHint = computed(() => guardLinks.value.find(link => link.front === focusedSlot.value || link.rear === focusedSlot.value))
// 阵位页默认展示正式卡牌立绘。像素小人只作为可选的战场预览，不抢主视图。
const pixel = ref(false)
const field = computed(() => ({ '--field': 'url(' + expeditionArt(store.nextChallengeStage.id) + ')' }))
const lines = computed(() => [
  { title: '前排', role: '承伤', slots: rows.value.filter((r) => r.kind === 'front') },
  { title: '后排', role: '输出', slots: rows.value.filter((r) => r.kind === 'back') },
])

/** 已上阵人数 */
const teamCount = computed(() => filledSlotCount(store.save))

/** 羁绊进度（已激活数 / 总数 / 离激活最近的那条） */
const bondProgress = computed(() => bondProgressList(store.bondStates))
const activeBonds = computed(() => bondProgress.value.filter((b) => b.active).length)
const nearest = computed(() => nearestBond(bondProgress.value))
const archetype = computed(() => archetypeHint(store.save, store.archetypes))
const trio = computed(() => trioHint(store.save))

/** 自动编队方案（core 纯函数） */
const autoPlan = computed(() => planAutoTeam(store.save))
/** 方案凑成了哪一套，或者还差哪种人 */
const autoHints = computed(() => {
  const { slots, heroIds } = autoPlan.value
  const save = { ...store.save, team: { ...store.save.team, slots } }
  return [archetypeHint(save, teamArchetypes(heroIds.map((id) => HERO_INDEX.get(id)!))), trioHint(save)]
})

/**
 * **终结技蓄力规则摘要**（core 口径）。
 *
 * ⚠ 阵位页是**开战前**的页面，而蓄力是**每场战斗内**的状态（每场从 0 开始）
 *   ⇒ 这里**没有真实进度可显示**，只能显示这条**全局规则**
 *   （规则对全部英灵都一样，显示一次即可）。
 * ⚠ 文案取 core 的 `chargeRuleText()`，不在这儿写死「3 格」「+1 格」。
 */
const chargeHint = computed(() => chargeRuleText())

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

function openPicker(index: number): void {
  focusedSlot.value = index
  pickerSlot.value = index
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
    <!-- 概览行：编队战力 + 上阵人数 + 羁绊入口 -->
    <div class="formation-head">
      <div class="formation-power">
        <div class="tiny muted">编队战力</div>
        <b data-testid="formation-power">{{ formatPower(store.teamPower) }}</b>
      </div>
      <div class="tiny muted formation-count" data-testid="formation-team-count">
        上阵 {{ teamCount }} / {{ TEAM_SIZE }}
      </div>
      <button class="chip-sm" data-testid="formation-view" :aria-pressed="pixel" aria-label="切换阵位视图" @click="pixel = !pixel">
        {{ pixel ? '看卡面' : '看像素' }}
      </button>
      <button class="chip-sm" data-testid="formation-bond-open" @click="bondOpen = true">
        羁绊 {{ activeBonds }}/{{ bondProgress.length }}
      </button>
    </div>

    <!-- 操作行：主操作都在这里（不许沉到第二屏） -->
    <div class="formation-actions">
      <button
        class="chip-sm"
        data-testid="formation-autofill"
        data-guide-anchor="formation-autofill"
        @click="openAutoConfirm"
      >
        一键编队
      </button>
      <button class="chip-sm" data-testid="formation-preset-open" @click="presetOpen = true">
        预设 {{ store.save.team.presets.length }} 套
      </button>
      <button class="chip-sm" data-testid="formation-order-open" @click="orderOpen = true">
        出手顺序
      </button>
      <button class="chip-sm" data-testid="formation-expedition" @click="router.push('/expedition')">
        前往远征
      </button>
    </div>

    <button
      v-if="store.ownedHeroes.length > 0"
      class="tiny formation-hint formation-archetype"
      data-testid="formation-archetype-hint"
      @click="bondOpen = true"
    >
      <b>{{ archetype.title }}</b> <span class="muted">{{ archetype.detail }} ›</span>
    </button>

    <button
      v-if="trio"
      class="tiny formation-hint formation-archetype"
      data-testid="formation-trio-hint"
      @click="bondOpen = true"
    >
      <b>{{ trio.title }}</b> <span class="muted">{{ trio.detail }} ›</span>
    </button>

    <!-- 羁绊提示：离激活最近的那条（铁律 #27：养成规则必须在玩家眼前） -->
    <div
      v-if="bondProgress.length > 0"
      class="tiny formation-hint"
      data-testid="formation-bond-hint"
    >
      <template v-if="guardHint"><b>{{ guardHint.text }}</b></template>
      <template v-else-if="nearest">
        离激活最近：<b>{{ nearest.name }}</b> · 还差 {{ nearest.missing }} 个
        <span class="muted">（{{ nearest.desc }}）</span>
      </template>
      <span v-else class="muted">全部羁绊已激活</span>
    </div>

    <!--
      终结技蓄力规则（铁律 #27：会改变战斗结果的规则必须在玩家眼前）。
      ⚠ 阵位页在开战前，没有真实蓄力进度 ⇒ 这里显示的是**规则**。
    -->
    <div class="tiny muted formation-hint" data-testid="formation-charge-hint">
      {{ chargeHint }}
    </div>

    <!-- 一个英灵都没有：空态 + 核心循环入口（铁律 #10） -->
    <div v-if="store.ownedHeroes.length === 0" class="empty formation-empty">
      尚未招募队员<br />
      <button class="btn btn-sm btn-primary" style="margin-top: 8px" @click="router.push('/gacha')">
        前往招募
      </button>
    </div>

    <div v-else class="war-field" :class="{ pixel }">
      <div v-for="line in lines" :key="line.title" class="formation-row">
        <div class="formation-row-title tiny">
          <span>{{ line.title }}</span>
          <span class="muted">{{ line.slots.length }} 槽 · {{ line.role }}</span>
        </div>
        <div class="formation-slots">
          <button
            v-for="row in line.slots"
            :key="row.index"
            class="formation-slot"
            :data-rarity="row.rarity"
            :class="{ filled: !!row.heroId, guarded: guardHint?.rear === row.index }"
            :data-testid="`formation-slot-${row.index}`"
            @click="openPicker(row.index)"
          >
            <HeroPixel v-if="row.heroId && pixel" :hero-id="row.heroId" />
            <img
              v-else-if="row.heroId"
              :src="row.portrait"
              class="formation-slot-portrait"
              :class="`portrait-${row.rarity.toLowerCase()}`"
              alt=""
            />
            <span v-else class="formation-slot-empty">空位 {{ row.index + 1 }}</span>
            <span v-if="row.heroId" class="formation-rank">
              <b>{{ row.rarity }}</b> {{ row.star }}★
            </span>
            <span v-if="row.heroId" class="formation-slot-name">
              <span class="formation-slot-name-text">{{ row.name }}</span>
              <span class="formation-slot-meta">Lv{{ row.level }}</span>
            </span>
          </button>
        </div>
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
<style scoped>
.formation-archetype { display: block; width: 100%; text-align: left; border: 0; background: none; color: var(--c-gold-2); }
.formation-slot.guarded { outline: 2px solid var(--c-gold-2); outline-offset: -2px; }
</style>
