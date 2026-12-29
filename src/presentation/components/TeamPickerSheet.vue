<script setup lang="ts">
/**
 * 阵位页的**选人抽屉**（阵位页交互优化 v16）。
 *
 * ## 它是什么
 *
 * 点阵位页的槽位 → 升起这个底部抽屉 → 在这里挑人上阵。
 *
 * 旧版是一个**居中弹窗**，把玩家**全部已拥有英灵平铺成一行一个**
 * （满图鉴 72 行 ⇒ 4300px），没有搜索、没有筛选、没有排序，
 * 玩家根本没法比较（看不到战力）⇒ 换个人要翻十几屏。
 *
 * ## 口径只有一份
 *
 * ⚠ **筛选与排序复用圣殿的同一份纯函数**
 *   （`presentation/utils/temple-filter.ts`）——
 *   定位 / 五行 / 稀有度 / 上阵状态 / 排序 / 搜索，**一处定义两处用**
 *   （v14 的教训：同一份内容写两遍必然对不上）。
 * ⚠ **战力复用 `presentation/utils/hero-view.ts`**（内部走 core 的
 *   `resolveStats` + `computePower`）—— 与英灵速览抽屉、详情页**同一把尺**。
 * ⚠ 立绘取 core 的 `HeroDef.portrait`（表现层不自己拼美术路径，铁律 #8）。
 *
 * ## 与圣殿筛选抽屉的差别
 *
 * 圣殿的筛选抽屉是「**草稿 + 点确认才生效**」（那里是浏览列表）；
 * 这里是「**即时生效**」（选人就是要立刻看到筛完的结果）。
 * 所以**只复用口径函数，不复用那个组件**。
 */
import { previewGuardLinks } from '../../core/systems/formation-preview.ts'
import HeroPartner from './HeroPartner.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useGameStore } from '../stores/game'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { preferredSlotForRole } from '../../core/systems/team.ts'
import { teamPowerOfSlots } from '../../core/systems/derive.ts'
import {
  DEFAULT_TEMPLE_FILTERS,
  TEMPLE_ELEMENTS,
  TEMPLE_RARITIES,
  TEMPLE_ROLES,
  filterTempleRows,
  templeRows,
  type TempleFilters,
  type TempleRow,
  type TempleSort,
  type TempleStatus,
} from '../utils/temple-filter.ts'
import { heroPower, heroRuntime } from '../utils/hero-view.ts'
import { archetypeTags, slotLabel, trioTag } from '../utils/team-view.ts'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import { formatNumber, formatPower } from '../utils/format'
import type { Element, Rarity, Role } from '../../core/model/types.ts'

const props = defineProps<{
  /** 目标槽位（**真实槽位号** 0-5） */
  slot: number
}>()

const emit = defineEmits<{ (e: 'close'): void }>()

const store = useGameStore()

/** 筛选条件（即时生效） */
const filters = ref<TempleFilters>({ ...DEFAULT_TEMPLE_FILTERS })

/** 搜索词（与筛选条件里的 keyword 同一份） */
const keyword = computed({
  get: () => filters.value.keyword,
  set: (v: string) => {
    filters.value = { ...filters.value, keyword: v }
  },
})

/** 筛选区是否展开（默认收起 ⇒ 列表立刻可见） */
const filterOpen = ref(false)

/** 行数据 = 圣殿行 + 战力 */
type PickRow = TempleRow & { power: number; delta: number }

const rows = computed<PickRow[]>(() => {
  const base = templeRows(store.ownedHeroes, store.save.heroes, store.save.team.slots)
  return base.map((row) => {
    const rt = heroRuntime(store.save, row.id)
    const after = teamPowerOfSlots(store.save, placement(row.id))
    return { ...row, power: rt ? heroPower(rt) : 0, delta: Math.floor(after) - Math.floor(store.teamPower) }
  })
})

/** 筛完的结果 */
const visible = computed(() => filterTempleRows(rows.value, filters.value))

/** 当前槽位上的英灵 */
const guardLink = computed(() => previewGuardLinks(store.save).find(link => link.front === props.slot || link.rear === props.slot))
const currentId = computed(() => store.save.team.slots[props.slot] ?? null)
const currentRow = computed(() =>
  currentId.value ? (rows.value.find((r) => r.id === currentId.value) ?? null) : null,
)

/** 其余槽位（换位区用） */
const otherSlots = computed(() =>
  Array.from({ length: 6 }, (_, i) => i).filter((i) => i !== props.slot),
)

/** 某个槽位上的英灵名 */
function heroNameOf(index: number): string {
  const id = store.save.team.slots[index]
  if (!id) return '空位'
  return HERO_INDEX.get(id)?.name ?? '未知'
}

/** 某行英灵当前在第几槽（不在队里则 -1） */
function slotOf(heroId: string): number {
  return store.save.team.slots.indexOf(heroId)
}

/** 该定位的推荐阵位（取 core 的 `preferredSlotForRole`，唯一一份） */
function recommendedOf(role: Role): 'front' | 'back' {
  return preferredSlotForRole(role)
}

/** 当前生效的筛选维度数（筛选按钮上的角标） */
const activeCount = computed(() => {
  const f = filters.value
  let n = 0
  if (f.role !== DEFAULT_TEMPLE_FILTERS.role) n += 1
  if (f.element !== DEFAULT_TEMPLE_FILTERS.element) n += 1
  if (f.rarity !== DEFAULT_TEMPLE_FILTERS.rarity) n += 1
  if (f.status !== DEFAULT_TEMPLE_FILTERS.status) n += 1
  return n
})

const SORTS: { key: TempleSort; label: string }[] = [
  { key: 'rarity', label: '稀有度' },
  { key: 'level', label: '等级' },
  { key: 'power', label: '战力' },
  { key: 'star', label: '星级' },
  { key: 'team', label: '上阵优先' },
]

const STATUSES: { key: TempleStatus; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'onTeam', label: '上阵中' },
  { key: 'offTeam', label: '未上阵' },
]

function setRole(role: Role | '全部') {
  filters.value = { ...filters.value, role }
}
function setElement(element: Element | '全部') {
  filters.value = { ...filters.value, element }
}
function setRarity(rarity: Rarity | '全部') {
  filters.value = { ...filters.value, rarity }
}
function setStatus(status: TempleStatus) {
  filters.value = { ...filters.value, status }
}
function setSort(sort: TempleSort) {
  filters.value = { ...filters.value, sort }
}
function clearFilters() {
  filters.value = { ...DEFAULT_TEMPLE_FILTERS }
}

/**
 * 放置英灵到目标槽位。
 *
 * ⚠ **整队覆盖**（`team.setSlots`）而不是逐槽增量：
 *   换位在增量语义下会丢人（先搬 A 再搬 B ⇒ A 空了）。
 * ⚠ 换人时**先把他从旧槽位摘掉**（与 core 的 `team.setSlot` 语义一致），
 *   否则同一个人会占两个槽位（core 会兜底去重，但客户端就别制造重复）。
 */
function placement(heroId: string) {
  const next = store.save.team.slots.slice()
  const existing = next.indexOf(heroId)
  if (existing >= 0) next[existing] = null
  next[props.slot] = heroId
  return next
}

async function place(heroId: string): Promise<void> {
  const next = placement(heroId)
  // ⚠ **战力播报**（评审 §14 · B3）：编队成功那一刻把战力变化**讲出来**。
  //   抽卡（拿到奖）之后紧接着就是「纯配置」⇒ 情感曲线在这里掉进谷底；
  //   用**已有数据**（同一把尺的 `store.teamPower`）做筹码放大，不新增任何系统。
  // ⚠ 只在「队伍从空变成有人」时播报（开场第 2 步完成的那一刻）——
  //   后续换人再报就成了噪音。
  const wasEmpty = store.teamEmpty
  const before = store.teamPower
  const res = await store.setSlots(next)
  if (!res) return
  if (wasEmpty && !store.teamEmpty) {
    store.notify(`编队战力 ${formatPower(before)} → ${formatPower(store.teamPower)}`, 'ok')
  }
  emit('close')
}

/** 与另一个槽位交换位置（一次动作，原子） */
async function swapTo(target: number): Promise<void> {
  const next = store.save.team.slots.slice()
  const tmp = next[props.slot]
  next[props.slot] = next[target]
  next[target] = tmp
  const res = await store.setSlots(next)
  if (res) emit('close')
}

/** 清空本槽 */
async function clearSlot(): Promise<void> {
  const next = store.save.team.slots.slice()
  next[props.slot] = null
  const res = await store.setSlots(next)
  if (res) emit('close')
}

/** 打开期间锁住内容区滚动 */
onMounted(() => lockBodyScroll())
onBeforeUnmount(() => unlockBodyScroll())
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="team-picker-sheet">
      <div class="panel-title">
        <span>选择队员 · {{ slotLabel(slot) }}</span>
        <button class="btn btn-sm btn-ghost" data-testid="team-picker-close" @click="emit('close')">
          关闭
        </button>
      </div>

      <div class="sheet-body">
        <!-- 当前槽位上的英灵 -->
        <div v-if="currentRow" class="picker-current">
          <img
            :src="currentRow.portrait"
            class="picker-current-portrait"
            :class="`portrait-${currentRow.rarity.toLowerCase()}`"
            alt=""
          />
          <div class="picker-current-info">
            <b>{{ currentRow.name }}</b>
            <div class="tiny muted">
              Lv{{ currentRow.level }} · 战力 {{ formatNumber(currentRow.power) }}
            </div>
          </div>
          <span class="tag">当前</span>
        </div>

        <HeroPartner v-if="currentId" :hero-id="currentId" />
        <div class="tiny" v-if="guardLink">{{ guardLink.text }}</div>
        <!-- 换位区（只有该槽有人时才出现） -->
        <div v-if="currentId" class="picker-swap">
          <div class="tiny muted" style="margin-bottom: 4px">换到别的槽位</div>
          <div class="picker-swap-chips">
            <button
              v-for="i in otherSlots"
              :key="i"
              class="chip-sm"
              :class="{ 'guard-target': guardLink?.rear === i }"
              :data-testid="`team-picker-swap-${i}`"
              @click="swapTo(i)"
            >
              {{ slotLabel(i) }} · {{ heroNameOf(i) }}
            </button>
          </div>
        </div>

        <!-- 搜索 -->
        <div class="picker-search-row">
          <input
            v-model="keyword"
            class="temple-search"
            placeholder="搜索队员名或拼音"
            data-testid="team-picker-search"
          />
          <button
            class="chip-sm picker-filter-btn"
            :class="{ on: filterOpen }"
            data-testid="team-picker-filter-toggle"
            @click="filterOpen = !filterOpen"
          >
            筛选
            <span v-if="activeCount > 0" class="temple-badge">{{ activeCount }}</span>
          </button>
        </div>

        <!-- 筛选维度（默认收起 ⇒ 列表立刻可见） -->
        <div v-if="filterOpen" class="picker-filters">
          <div class="filter-seg">
            <div class="tiny muted">定位</div>
            <div class="filter-chips">
              <button class="chip-sm" :class="{ on: filters.role === '全部' }" @click="setRole('全部')">
                全部
              </button>
              <button
                v-for="r in TEMPLE_ROLES"
                :key="r"
                class="chip-sm"
                :class="{ on: filters.role === r }"
                :data-testid="`team-picker-role-${r}`"
                @click="setRole(r)"
              >
                {{ r }}
              </button>
            </div>
          </div>

          <div class="filter-seg">
            <div class="tiny muted">五行</div>
            <div class="filter-chips">
              <button
                class="chip-sm"
                :class="{ on: filters.element === '全部' }"
                @click="setElement('全部')"
              >
                全部
              </button>
              <button
                v-for="e in TEMPLE_ELEMENTS"
                :key="e"
                class="chip-sm"
                :class="{ on: filters.element === e }"
                :data-testid="`team-picker-element-${e}`"
                @click="setElement(e)"
              >
                <span :class="`el-${e}`">{{ e }}</span>
              </button>
            </div>
          </div>

          <div class="filter-seg">
            <div class="tiny muted">稀有度</div>
            <div class="filter-chips">
              <button
                class="chip-sm"
                :class="{ on: filters.rarity === '全部' }"
                @click="setRarity('全部')"
              >
                全部
              </button>
              <button
                v-for="r in TEMPLE_RARITIES"
                :key="r"
                class="chip-sm"
                :class="{ on: filters.rarity === r }"
                :data-testid="`team-picker-rarity-${r}`"
                @click="setRarity(r)"
              >
                {{ r }}
              </button>
            </div>
          </div>

          <div class="filter-seg">
            <div class="tiny muted">状态</div>
            <div class="filter-chips">
              <button
                v-for="s in STATUSES"
                :key="s.key"
                class="chip-sm"
                :class="{ on: filters.status === s.key }"
                :data-testid="`team-picker-status-${s.key}`"
                @click="setStatus(s.key)"
              >
                {{ s.label }}
              </button>
            </div>
          </div>

          <div class="filter-seg">
            <div class="tiny muted">排序</div>
            <div class="filter-chips">
              <button
                v-for="s in SORTS"
                :key="s.key"
                class="chip-sm"
                :class="{ on: filters.sort === s.key }"
                :data-testid="`team-picker-sort-${s.key}`"
                @click="setSort(s.key)"
              >
                {{ s.label }}
              </button>
            </div>
          </div>

          <button class="btn btn-sm btn-ghost" data-testid="team-picker-clear" @click="clearFilters">
            清除筛选
          </button>
        </div>

        <!-- 结果计数 -->
        <div class="tiny muted picker-count" data-testid="team-picker-count">
          共 {{ visible.length }} 位符合条件的队员
        </div>

        <!-- 一个英灵都没有 -->
        <div v-if="rows.length === 0" class="empty">尚未招募队员</div>

        <!-- 英灵列表 -->
        <div v-else class="picker-list">
          <button
            v-for="row in visible"
            :key="row.id"
            class="formation-pick-row"
            :data-testid="`team-pick-row-${row.id}`"
            @click="place(row.id)"
          >
            <img
              :src="row.portrait"
              class="portrait"
              :class="`portrait-${row.rarity.toLowerCase()}`"
              width="40"
              height="40"
              loading="lazy"
            />
            <div class="pick-info">
              <div class="row" style="gap: 6px; flex-wrap: wrap">
                <b>{{ row.name }}</b>
                <span class="tag">{{ row.role }}</span>
                <span class="tiny" :class="`el-${row.element}`">{{ row.element }}</span>
                <span v-for="tag in archetypeTags(row.id)" :key="tag" class="tag tag-sr">{{ tag }}</span>
                <span v-if="trioTag(store.save, row.id)" class="tag tag-ssr">{{ trioTag(store.save, row.id) }}</span>
              </div>
              <div class="tiny muted">
                Lv{{ row.level }} · {{ '★'.repeat(row.star) }} · 推荐{{
                  recommendedOf(row.role) === 'front' ? '前排' : '后排'
                }}
              </div>
            </div>
            <div class="pick-power">
              <b data-testid="team-pick-power">{{ formatNumber(row.power) }}</b>
              <div class="tiny" data-testid="team-delta" :class="row.delta > 0 ? 'ok-text' : row.delta < 0 ? 'warn-text' : 'muted'">
                编队 {{ row.delta > 0 ? '+' : row.delta < 0 ? '−' : '' }}{{ formatPower(Math.abs(row.delta)) }}
              </div>
            </div>
            <span v-if="slotOf(row.id) >= 0" class="tiny pick-onteam">
              {{ slotOf(row.id) === slot ? '当前' : slotLabel(slotOf(row.id)) }}
            </span>
          </button>
        </div>
      </div>

      <!-- 底栏：主操作固定在这里（不会被内容顶出可视区） -->
      <div class="sheet-foot">
        <button
          class="btn btn-sm btn-danger"
          data-testid="team-picker-clear-slot"
          :disabled="!currentId"
          @click="clearSlot"
        >
          清空本槽
        </button>
        <button class="btn btn-sm btn-primary" style="flex: 1" @click="emit('close')">取消</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.guard-target { outline: 2px solid var(--c-gold-2); outline-offset: -2px; }
.picker-current {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--c-line);
}

.picker-current-portrait {
  width: 40px;
  height: 53px;
  border-radius: 6px;
  object-fit: cover;
  flex: none;
  border: 1px solid var(--c-line);
}

.picker-current-info {
  flex: 1 1 auto;
  min-width: 0;
}

.picker-swap {
  padding: 8px 0;
  border-bottom: 1px solid var(--c-line);
}

.picker-swap-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.picker-search-row {
  display: flex;
  gap: 6px;
  align-items: center;
  padding: 8px 0;
}

.picker-filter-btn {
  flex: 0 0 auto;
}

.picker-filters {
  padding: 4px 0 8px;
  border-bottom: 1px solid var(--c-line);
}

.filter-seg {
  padding: 6px 0;
}

.filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 5px;
}

.picker-count {
  padding: 8px 0 4px;
}

.picker-list {
  display: flex;
  flex-direction: column;
}

/** 一行英灵：立绘 + 信息 + 战力（`.formation-pick-row` 的底座在 global.css） */
.pick-info {
  flex: 1 1 auto;
  min-width: 0;
}

.pick-power {
  flex: 0 0 auto;
  text-align: right;
}

.pick-onteam {
  flex: 0 0 auto;
  color: var(--c-gold-2);
}
</style>
