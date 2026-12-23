<script setup lang="ts">
/**
 * 英灵**速览抽屉**（圣殿页 · v15）。
 *
 * ## 它是什么
 *
 * 点圣殿页的英灵卡片**不再直接跳页**，而是先升起这个底部抽屉：
 * 立绘 / 星级 / 等级 / 六维 / 战力 / 技能等级一眼看完，
 * 玩家可以**横向比较**几名英灵而不必离开列表；
 * 确认要细看再点底栏的「查看详情 ›」进 `/hero/:id` 整页。
 *
 * ## 口径只有一份
 *
 * ⚠ 六维与战力一律经 `presentation/utils/hero-view.ts`
 *   （内部走 core 的 `resolveStats` / `computePower`）——
 *   **与英灵详情页共用同一份**（v14 的教训：同一份内容写两遍必然对不上）。
 * ⚠ 名字 / 定位 / 五行 / 稀有度 / 时代地域全取 core 的 `HeroDef`，
 *   立绘路径用 `def.portrait`（表现层不自己拼美术路径，铁律 #8）。
 * ⚠ 本抽屉**只读**：不提供任何会改存档的操作（铁律 #11 / #28）——
 *   养成操作留在详情页，编队操作留在阵位页。
 */
import HeroPartner from './HeroPartner.vue'
import GuideAckButton from './GuideAckButton.vue'
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { HERO_CAMP_SKILLS } from '../../core/config/camp.ts'
import { slotKind } from '../../core/systems/team.ts'
import { heroExpProgress, heroFinalStats, heroPower, heroRuntime } from '../utils/hero-view.ts'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import { formatNumber, formatPercent } from '../utils/format'

const props = defineProps<{ heroId: string; order?: string[] }>()
const emit = defineEmits<{ (e: 'close'): void }>()

const store = useGameStore()
const router = useRouter()

/** 英灵定义（core 配置表） */
const def = computed(() => HERO_INDEX.get(props.heroId) ?? null)

/** 存档里的英灵状态 */
const state = computed(() => store.save.heroes[props.heroId] ?? null)

/** 运行时对象（遗物槽取自存档，不自己拼） */
const runtime = computed(() => heroRuntime(store.save, props.heroId))

/** 最终属性（与详情页同一份口径） */
const stats = computed(() => (runtime.value ? heroFinalStats(runtime.value) : null))

/** 单人战力 */
const power = computed(() => (runtime.value ? heroPower(runtime.value) : 0))

/** 经验进度 */
const expProgress = computed(() => (state.value ? heroExpProgress(state.value) : null))

/**
 * **六项主属性**（展示用）：攻 / 防 / 血 / 速 + **暴击 / 暴伤**。
 *
 * ⚠ 与英灵详情页**共用同一份**口径（`heroFinalStats` → core 的 `resolveStats`），
 *   两处显示的六维必然一致（v14 的教训：同一份内容写两遍必然对不上）。
 * ⚠ `crit` / `cdmg` 是小数（0.07 / 0.6）⇒ 必须走 `formatPercent`，
 *   `formatNumber` 会 `Math.floor` 成 "0"。
 */
const statRows = computed(() => {
  const s = stats.value
  if (!s) return []
  return [
    { key: 'atk' as const, label: '攻击', text: formatNumber(s.atk) },
    { key: 'def' as const, label: '防御', text: formatNumber(s.def) },
    { key: 'hp' as const, label: '生命', text: formatNumber(s.hp) },
    { key: 'spd' as const, label: '速度', text: formatNumber(s.spd) },
    { key: 'crit' as const, label: '暴击', text: formatPercent(s.crit) },
    { key: 'cdmg' as const, label: '暴伤', text: formatPercent(s.cdmg) },
  ]
})

/** 技能等级摘要（名字取 core 的 `SkillDef`） */
const skillRows = computed(() => {
  const d = def.value
  const s = state.value
  if (!d || !s) return []
  return d.skills.map((skill, i) => ({
    name: skill.name,
    level: s.skillLevels[i] ?? 0,
  }))
})

const campSkills = computed(() => HERO_CAMP_SKILLS[props.heroId])

/** 编队位置（真实槽位号；不在队里 ⇒ null） */
const slotIndex = computed(() => store.save.team.slots.indexOf(props.heroId))

/** 编队位置文案（前排 1 / 后排 2 …） */
const slotText = computed(() => {
  const idx = slotIndex.value
  if (idx < 0) return '未上阵'
  const kind = slotKind(idx)
  const order = kind === 'front' ? idx + 1 : idx - 3 + 1
  return `${kind === 'front' ? '前排' : '后排'} ${order}`
})

/** 打开期间锁住内容区滚动（背景不动，玩家不会「滑着滑着把抽屉滑没了」） */
onMounted(() => lockBodyScroll())
onBeforeUnmount(() => unlockBodyScroll())

function goDetail() {
  emit('close')
  void router.push({ path: `/hero/${props.heroId}`, state: { rosterOrder: props.order?.slice() ?? [] } })
}
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="temple-peek-sheet">
      <div class="sheet-body">
        <!-- 头部：立绘 + 基本信息 -->
        <div class="peek-head">
          <img
            v-if="def"
            :src="def.portrait"
            class="peek-portrait"
            :class="`portrait-${def.rarity.toLowerCase()}`"
            alt=""
          />
          <div class="peek-info">
            <div class="row" style="gap: 6px; flex-wrap: wrap">
              <b class="peek-name">{{ def?.name ?? '未知队员' }}</b>
              <span v-if="def" class="tag" :class="`tag-${def.rarity.toLowerCase()}`">{{ def.rarity }}</span>
            </div>
            <div v-if="def" class="row" style="gap: 6px; flex-wrap: wrap; margin-top: 4px">
              <span class="tag">{{ def.role }}</span>
              <span class="tag" :class="`el-${def.element}`">{{ def.element }}</span>
              <span class="tiny muted">{{ def.era }} · {{ def.region }}</span>
            </div>
            <div v-if="state" class="hero-stars" style="margin-top: 4px">
              {{ '★'.repeat(state.star) }}<span class="dim">{{ '★'.repeat(6 - state.star) }}</span>
            </div>
          </div>
        </div>

        <!-- 等级 / 经验 -->
        <div v-if="state && expProgress" class="peek-block">
          <div class="row-between tiny">
            <span class="muted">等级</span>
            <b>Lv{{ state.level }}</b>
          </div>
          <div class="row-between tiny" style="margin-top: 2px">
            <span class="muted">经验</span>
            <span>{{ formatNumber(expProgress.cur) }} / {{ formatNumber(expProgress.need) }}</span>
          </div>
          <div class="bar" style="margin: 4px 0 2px">
            <i :style="{ width: `${expProgress.pct}%` }"></i>
          </div>
        </div>

        <!-- 属性 / 战力 -->
        <div v-if="stats" class="peek-block">
          <div class="row-between tiny">
            <span class="muted">属性</span>
            <span class="tiny muted">不含羁绊加成</span>
          </div>
          <div class="peek-stats" data-testid="peek-stat-grid">
            <div v-for="row in statRows" :key="row.key" class="peek-stat" :data-stat="row.key">
              <div class="tiny muted">{{ row.label }}</div>
              <b>{{ row.text }}</b>
            </div>
          </div>
          <div class="row-between tiny" style="margin-top: 6px">
            <span class="muted">战力</span>
            <b data-testid="temple-peek-power">{{ formatNumber(power) }}</b>
          </div>
        </div>

        <HeroPartner :hero-id="heroId" />
        <!-- 技能等级 -->
        <div v-if="skillRows.length" class="peek-block">
          <div class="tiny muted" style="margin-bottom: 4px">技能</div>
          <div v-for="s in skillRows" :key="s.name" class="row-between tiny">
            <span>{{ s.name }}</span>
            <span class="muted">Lv{{ s.level }}</span>
          </div>
        </div>

        <!-- 营地专长 -->
        <div v-if="campSkills" class="peek-block row-between tiny" data-testid="temple-peek-camp">
          <span class="muted">营地专长</span>
          <span>{{ campSkills.join('、') }}</span>
        </div>

        <!-- 编队位置 -->
        <div class="peek-block">
          <div class="row-between tiny">
            <span class="muted">编队</span>
            <span data-testid="temple-peek-slot">{{ slotText }}</span>
          </div>
        </div>
      </div>

      <!-- 底栏：主操作固定在这里（不会被内容顶出可视区） -->
      <div class="sheet-foot">
        <button class="btn btn-sm btn-ghost" data-testid="temple-peek-close" @click="emit('close')">
          关闭
        </button>
        <!--
          ⚠ 「营地名册」教学的确认入口（确认通道 `tutorial.ack`）。
          服务端**没有**「玩家看了某个界面」这种凭证 ⇒ 纯查看型教学必须由
          客户端显式确认一次，否则教学进度刷新即丢（铁律 #11）。
          ⚠ 这个按钮**只在教学正等着确认时出现**（平时不打扰玩家）。
        -->
        <GuideAckButton module-id="temple_roster" :target-id="heroId" label="看过了" />
        <button class="btn btn-sm btn-primary" style="flex: 1" data-testid="temple-peek-detail" @click="goDetail">
          查看详情 ›
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.peek-head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 10px;
}

/** 立绘：3:4 卡面（不方形裁切，和详情页一致） */
.peek-portrait {
  width: 88px;
  height: 117px;
  border-radius: 8px;
  object-fit: cover;
  flex: none;
  border: 1px solid var(--c-line);
}

.peek-info {
  flex: 1 1 auto;
  min-width: 0;
}

.peek-name {
  font-size: 16px;
}

.dim {
  color: #4a4438;
}

.peek-block {
  padding: 8px 0;
  border-top: 1px solid var(--c-line);
}

/* 属性六宫格（3 列 × 2 行）
   ⚠ 与详情页 `.stat-grid` 同口径：4 列排 6 项会留半行空格，
   360px 窄机型下每格约 105px，放得下「暴击 5.0%」。 */
.peek-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-top: 4px;
}

.peek-stat {
  padding: 4px 2px;
  border-radius: 6px;
  background: var(--c-bg-2);
  text-align: center;
}
</style>
