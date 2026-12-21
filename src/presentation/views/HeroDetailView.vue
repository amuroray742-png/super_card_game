<script setup lang="ts">
/**
 * 英灵详情：属性 / 技能 / 被动 / 传记 / 羁绊 / 遗物槽。
 * 规则一律取自 core，组件只做展示与调用 store 的 action。
 */
import HeroShowcase from '../components/HeroShowcase.vue'
import HeroPartner from '../components/HeroPartner.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { BONDS } from '../../core/config/bonds.ts'
import { SKILL, LEVEL, EXP_BOOK } from '../../core/config/economy.ts'
import {
  EXP_BOOK_ITEM_EXP,
  ITEM_BY_ELEMENT,
  ITEM_DEFS,
  ITEM_LIST,
  type ItemId,
} from '../../core/config/items.ts'
import {
  expToNext,
  starUpCost,
  applyExp,
  previewFeed,
  skillLevelCap,
  skillUpCost,
  realmBreakCost,
  atRealmGate,
  type SkillUpCost,
} from '../../core/systems/growth.ts'
import { findDungeonVariant, dungeonDropAmount } from '../../core/config/dungeons.ts'
import { RELIC_DEFS, RELIC_SETS, relicUpgradeCost } from '../../core/systems/relic.ts'
import type { RelicAdvice } from '../../core/systems/relic-advice.ts'
import { relicIconPath, resourceIconPath } from '../../core/config/art.ts'
import { skillTemperRuleHint } from '../utils/skill-hint.ts'
import { computePower, getRealm, nextRealm } from '../../core/systems/stats.ts'
import { RELIC_SLOT_COUNT } from '../../core/systems/loadout.ts'
import { heroFinalStats, heroRuntime } from '../utils/hero-view.ts'
import { formatNumber, formatPercent } from '../utils/format'
import { useGuideModule } from '../utils/useGuideModule'
import { useGuideRestriction } from '../utils/useGuideRestriction'
import type { RelicInstance, HeroRuntime, FinalStats } from '../../core/model/types.ts'

const store = useGameStore()
const route = useRoute()
const router = useRouter()

/**
 * ⚠ **队员详情承载三条模块教学**（细化稿 §6.4 第 7 / 8 / 9 条）：
 *
 * - 「队员升星」（`upgrade-star`）；
 * - 「技能升级」（`hero-skill-upgrade`）；
 * - 「训练进阶」（`break-realm`，只在撞到进阶门槛时才有那个按钮）。
 *
 * ⚠ **三条各���记录进度、互不阻塞**：引导层按「锚点在页面上指得到」挑
 *   当前该提示哪一条（升星的条件不成立就不会触发，天然让位给技能升级）。
 */
useGuideModule('hero_star')
useGuideModule('skill_upgrade')
useGuideModule('realm_break')

/**
 * ⚠ **自动装备**在「遗物装备与仓库」教学未完成时被挡住
 * （细化稿 §6.4 第 11 条：分解与批量分解由玩家自行决定，教学只要求装备）。
 * ⚠ 服务端动作 `relic.autoEquip` 也一并被 core 拒收（`isActionRestricted`）。
 */
const autoEquipLock = useGuideRestriction('relic.autoEquip')

// 章节导航定位同一份内容，滚动和教学引导都能直接命中原控件。
const root = ref<HTMLElement>()
const sections = {stats:'属性', growth:'养成', skills:'技能', relics:'遗物', bonds:'羁绊'} as const
type Section = keyof typeof sections
const activeSection = ref<Section>('stats')
let scroller: HTMLElement | null = null
function jump(key: Section, selector?: string) {
  const el = root.value?.querySelector<HTMLElement>(selector ?? '[data-part="' + key + '"]')
  if (!el) return
  el.scrollIntoView({ block: 'start', behavior: 'instant' })
  activeSection.value = key
}
function syncSection() {
  if (!scroller) return
  const line = scroller.getBoundingClientRect().top + 58
  let active: Section = 'stats'
  for (const el of root.value?.querySelectorAll<HTMLElement>('[data-part]') ?? []) {
    if (el.getBoundingClientRect().top <= line) active = el.dataset.part as Section
  }
  activeSection.value = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2 ? 'bonds' : active
}
onMounted(() => {
  scroller = root.value?.closest('.body') ?? null
  scroller?.addEventListener('scroll', syncSection, {passive: true})
  if (scroller) scroller.scrollTop = 0
})
onBeforeUnmount(() => scroller?.removeEventListener('scroll', syncSection))

const heroId = computed(() => String(route.params.id ?? ''))
const def = computed(() => HERO_INDEX.get(heroId.value) ?? null)
const state = computed(() => store.save.heroes[heroId.value] ?? null)
const owned = computed(() => !!state.value)
const availableSections = computed(() => owned.value ? sections : {stats:sections.stats, skills:sections.skills, relics:sections.relics, bonds:sections.bonds})

/**
 * 可用的经验书（背包里有的那些）。
 *
 * ⚠ **实施修正（资源/背包版本 v10）**：玩家经验池退役 →
 *   喂经验改为「选经验书 + 选数量 + 预览 + 使用」（设计稿 §2）。
 */
const bookList = computed(() => ITEM_LIST.filter((b) => b.category === 'expBook'))

/** 选中的经验书 */
const selectedBook = ref<ItemId>(EXP_BOOK.small.id)

/** 选中的书当前持有量 */
const bookOwned = computed(() => store.save.items[selectedBook.value] ?? 0)

/** 想喂的本数 */
const feedCount = ref(1)

/**
 * 喂书预览（**纯计算**，不改存档）。
 *
 * ⚠ 预览走 core 的 `previewFeed()`——表现层不得自己算「能升几级」
 *   （铁律 #4：口径只有一份）。
 */
const feedPreview = computed(() => {
  const s = state.value
  if (!s) return null
  const exp = EXP_BOOK_ITEM_EXP[selectedBook.value] ?? 0
  return previewFeed(s, exp, feedCount.value)
})

/** 当前境界 */
const realmLabel = computed(() => {
  const s = state.value
  if (!s) return ''
  const r = getRealm(s.level)
  return `${r.name}（Lv${r.minLevel}-${r.maxLevel}）`
})

/**
 * 境界门槛信息。卡在门槛（凡阶末 Lv60 / 名阶末 Lv120 / 圣阶末 Lv180）时才非空。
 *
 * ⚠ **实施修正（资源/背包版本 v10）**：突破改扣**银两**（印记已退役）。
 */
const realmGate = computed(() => {
  const s = state.value
  if (!s) return null
  if (!atRealmGate(s.level)) return null
  const cost = realmBreakCost(s.level)
  if (!cost) return null
  const next = nextRealm(s.level)
  const silver = store.save.player.silver
  return { cost, nextName: next?.name ?? '', silver, ok: silver >= cost.silver }
})

/** 喂书的可用性与提示 */
function feedHint(): { ok: boolean; text: string } {
  const s = state.value
  if (!s) return { ok: false, text: '' }
  if (s.level >= LEVEL.MAX) return { ok: false, text: '已达最高等级' }
  if (bookOwned.value < feedCount.value) {
    return {
      ok: false,
      text: `${ITEM_DEFS[selectedBook.value].name}不足（${formatNumber(bookOwned.value)} / ${formatNumber(feedCount.value)}）`,
    }
  }
  return { ok: true, text: '' }
}

/** 升级后的下一级所需经验（用于经验条） */
const expNeed = computed(() => (state.value ? expToNext(state.value.level) : 0))
const expPct = computed(() => {
  if (!state.value || expNeed.value <= 0) return 0
  return Math.min(100, (state.value.exp / expNeed.value) * 100)
})

/** 升星消耗（**只扣同名碎片**，印记已退役） */
const starCost = computed(() => (state.value ? starUpCost(state.value.star) : null))
const shards = computed(() => store.save.player.shards[heroId.value] ?? 0)

/** 升技能用的五行材料名（取登记表，不就地写中文名） */
const skillMaterialName = computed(() => {
  const element = def.value?.element
  if (!element) return ''
  return ITEM_DEFS[ITEM_BY_ELEMENT[element]].name
})

/**
 * **第一项能升级的技能下标**（引导锚点落在这里）。
 *
 * ⚠ 不能固定落在第 0 项：第 0 项可能已经到等级上限（按钮是灰的）
 *   ⇒ 指针压在一个点不动的按钮上等于没教。
 */
const firstUpgradeableSkillIndex = computed(() => {
  const s = state.value
  if (!s || !def.value) return -1
  for (let i = 0; i < def.value.skills.length; i++) {
    if (skillUpHint(i).ok) return i
  }
  return -1
})

/** 6 个遗物槽 */
const relicSlots = computed<(RelicInstance | null)[]>(
  () => store.equippedMap.get(heroId.value) ?? new Array(RELIC_SLOT_COUNT).fill(null),
)

/** 与该英灵相关的羁绊（并附当前编队的达成情况） */
const heroBonds = computed(() => {
  const d = def.value
  if (!d) return []
  return BONDS.map((bond) => {
    const team = store.bondStates.find((s) => s.bond.id === bond.id)
    const cond = bond.condition
    let relevant = true
    if (cond.type === 'role') relevant = cond.role === d.role
    else if (cond.type === 'element') relevant = cond.element === d.element
    return {
      bond,
      relevant,
      count: team?.count ?? 0,
      active: team?.active ?? false,
    }
  }).filter((x) => x.relevant)
})

// ─────────────────────────── 属性与提升预览 ───────────────────────────

/**
 * 该英灵的运行时对象。
 *
 * ⚠ 经 `presentation/utils/hero-view.ts` 取（内部是 core 的 `buildHeroRuntime`），
 *   **不自己拼** `HeroRuntime`（遗物槽拼错就会算出错的属性）。
 * ⚠ 该工具**同时被圣殿页的速览抽屉使用** ⇒ 两处显示的四维 / 战力必然一致
 *   （v14 的教训：同一份内容写两遍必然对不上）。
 */
const runtime = computed<HeroRuntime | null>(() => heroRuntime(store.save, heroId.value))

/** 取属性（PVE 路径，含境界 / 遗物 / 星级被动 / 遗物套装；不含羁绊） */
function statsOf(rt: HeroRuntime): FinalStats {
  return heroFinalStats(rt)
}

/** 当前属性 */
const currentStats = computed(() => (runtime.value ? statsOf(runtime.value) : null))
/** 当前战力 */
const currentPower = computed(() => (currentStats.value ? computePower(currentStats.value) : 0))

/**
 * **六项主属性**（展示用）：攻 / 防 / 血 / 速 + **暴击 / 暴伤**。
 *
 * ⚠ `crit` / `cdmg` 在 `Stats` 里是**小数**（0.07 / 0.6），
 *   必须走 `formatPercent` —— `formatNumber` 会 `Math.floor` 成 "0"（暴击率显示成 0）。
 * ⚠ 数值一律取 `resolveStats` 的结果（`heroFinalStats`），**表现层不自己算**（铁律 #2）。
 */
const statRows = computed(() => {
  const s = currentStats.value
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

/**
 * 属性差值（预览 - 当前）。
 *
 * ⚠ `crit` / `cdmg` 返回的是**百分点差**（`(pre.crit - cur.crit) * 100`），
 *   不是小数差 —— 展示层直接拼 "+4.0%"，不要再乘一次 100。
 * ⚠ `power` 已含暴击乘区（`computePower` = 主战 × (1 + crit×cdmg) × 速度乘区），
 *   所以暴击行是**分解展示**，**不是**在战力之外额外加算。
 */
function gainOf(pre: FinalStats, cur: FinalStats) {
  return {
    atk: Math.round(pre.atk - cur.atk),
    def: Math.round(pre.def - cur.def),
    hp: Math.round(pre.hp - cur.hp),
    spd: Math.round(pre.spd - cur.spd),
    crit: (pre.crit - cur.crit) * 100,
    cdmg: (pre.cdmg - cur.cdmg) * 100,
    power: Math.round(computePower(pre) - computePower(cur)),
  }
}

/**
 * 各档位喂经验后的提升预览。
 *
 * ⚠ **逐档算**，而不是只算最大档——否则玩家点「喂 1.0万」时看到的
 *   是「喂 10.0万」的收益，预览与实际不符。
 *   试算用 `applyExp` 的**同一套语义**在克隆体上做（不碰真实存档），
 *   所以预览显示的等级与实际喂经验的结果必然一致。
 *
 * ⚠ **实施修正（资源/背包版本 v10）**：档位从「喂 N 经验」改成
 *   「喂一本经验书」——经验池退役后，玩家能选的单位是**本数**。
 */
const levelPreviews = computed(() => {
  const rt = runtime.value
  const cur = currentStats.value
  if (!rt || !cur) return []
  const out: { feed: number; levels: number; gain: ReturnType<typeof gainOf> }[] = []
  for (const book of bookList.value) {
    const exp = EXP_BOOK_ITEM_EXP[book.id] ?? 0
    if (exp <= 0) continue
    const clone: HeroRuntime = { ...rt, state: { ...rt.state } }
    const res = applyExp(clone.state, exp)
    if (res.levelsGained <= 0) continue
    out.push({ feed: exp, levels: res.levelsGained, gain: gainOf(statsOf(clone), cur) })
  }
  return out
})

/** 试算本次训练的可见增量。 */
const trainingGain = computed(() => {
  const rt = runtime.value, cur = currentStats.value
  if (!rt || !cur || !feedPreview.value?.levelsGained || !feedHint().ok) return null
  const clone = { ...rt, state: { ...rt.state } }
  applyExp(clone.state, feedPreview.value.applied)
  const after = statsOf(clone)
  return [
    {name:'战力', before:currentPower.value, after:computePower(after)},
    ...statRows.value.filter(row => row.key !== 'crit' && row.key !== 'cdmg' && Math.floor(cur[row.key]) !== Math.floor(after[row.key]))
      .map(row => ({name:row.label, before:cur[row.key], after:after[row.key]})),
  ]
})

/** 升星后的提升预览（升星会解锁新的星级被动） */
const starGain = computed(() => {
  const rt = runtime.value
  const cur = currentStats.value
  if (!rt || !cur || !starCost.value) return null
  const clone: HeroRuntime = { ...rt, state: { ...rt.state, star: rt.state.star + 1 } }
  return { gain: gainOf(statsOf(clone), cur) }
})

// ─────────────────────────── 交互 ───────────────────────────

/** 遗物选择器 */
const pickerOpen = ref(false)
const pickerSlot = ref(0)
/**
 * 选择器里的仓库列表（**服务端分页**）。
 *
 * ⚠ 客户端镜像里只有已装备遗物，仓库里可能几千件 → 选择器也走分页接口，
 *   不把整个仓库拉进内存。
 */
const pickerPage = ref(1)
const pickerSize = 30
const pickerItems = ref<RelicInstance[]>([])
const pickerTotal = ref(0)
const pickerPages = ref(1)
const pickerLoading = ref(false)

async function loadPicker(page = pickerPage.value) {
  pickerLoading.value = true
  const result = await store.queryRelics({ page, size: pickerSize })
  pickerLoading.value = false
  if (!result) return
  pickerPage.value = result.page
  pickerItems.value = result.items
  pickerTotal.value = result.total
  pickerPages.value = result.pages
}

/** 已装备遗物的操作菜单 */
const menuSlot = ref<number | null>(null)

/** 菜单当前对应的遗物 */
const menuRelic = computed(() =>
  menuSlot.value === null ? null : (relicSlots.value[menuSlot.value] ?? null),
)

/** 分解二次确认 */
const confirmRelic = ref<RelicInstance | null>(null)

/**
 * 菜单里那件遗物的强化花费与可用性（银两 / 强化石不够就把差额写出来）。
 *
 * ⚠ **实施修正（资源/背包版本 v10）**：强化石分三档，扣的是**目标等级所属档**，
 *   持有量与花费都按档读 `save.items`（不再是单一的 `player.relicStones`）。
 */
const menuUpgrade = computed(() => {
  const r = menuRelic.value
  if (!r) return { cost: null, ok: false, text: '' }
  const cost = relicUpgradeCost(r.level)
  if (!cost) return { cost, ok: false, text: '已达最高强化等级' }
  const p = store.save.player
  if (p.silver < cost.silver) {
    return { cost, ok: false, text: `银两不足（${formatNumber(p.silver)} / ${formatNumber(cost.silver)}）` }
  }
  for (const [id, need] of Object.entries(cost.stones)) {
    const owned = store.save.items[id as ItemId] ?? 0
    if (owned < (need ?? 0)) {
      const name = ITEM_DEFS[id as ItemId]?.name ?? id
      return {
        cost,
        ok: false,
        text: `${name}不足（${formatNumber(owned)} / ${formatNumber(need ?? 0)}）`,
      }
    }
  }
  return { cost, ok: true, text: '' }
})

/** 遗物强化石消耗文案（**按档位**，名称取登记表） */
const menuStoneCostText = computed(() => {
  const stones = menuUpgrade.value.cost?.stones ?? {}
  return Object.entries(stones)
    .map(([id, n]) => `${ITEM_DEFS[id as ItemId]?.name ?? id} ${n}`)
    .join(' · ')
})

function openPicker(slot: number) {  pickerSlot.value = slot
  menuSlot.value = null
  pickerOpen.value = true
  void loadPicker(1)
}

function chooseRelic(uid: string) {
  store.equip(heroId.value, pickerSlot.value, uid)
  pickerOpen.value = false
}

function upgradeRelic(uid: string) {
  store.upgradeRelic(uid)
}

function askDecompose(relic: RelicInstance) {
  menuSlot.value = null
  confirmRelic.value = relic
}

function doDecompose() {
  const relic = confirmRelic.value
  if (!relic) return
  store.decomposeRelic(relic.uid)
  confirmRelic.value = null
}

function unequip(slot: number) {
  store.unequip(heroId.value, slot)
  menuSlot.value = null
}

function relicName(relic: RelicInstance): string {
  return RELIC_DEFS.get(relic.defId)?.name ?? relic.defId
}

// ─────────────────────────── 套装效果 ───────────────────────────

/**
 * 该英灵身上的套装进度。
 *
 * ⚠ 套装效果**早已存在**（`config/relics.ts` 的 2/4/6 档 + `getSetMods`，
 *   战斗与战力计算都已接上），但界面**完全没展示**它——
 *   玩家不知道「再凑 1 件就能开 4 件套」，这条养成线等于隐形。
 *
 * 档位判定一律读 `RELIC_SETS[].bonuses`（不硬编码 2/4/6，配置改了自动跟）。
 */
const setRows = computed(() => {
  const counts = new Map<string, number>()
  for (const r of relicSlots.value) {
    if (!r) continue
    const def = RELIC_DEFS.get(r.defId)
    if (!def) continue
    counts.set(def.setId, (counts.get(def.setId) ?? 0) + 1)
  }

  // 仓库里每个套装共有多少件（含未装备的）——用来提示「还能换」
  // ⚠ 仓库件数由**服务端统计**给出（客户端镜像里只有已装备遗物）
  const owned = new Map<string, number>()
  for (const [defId, count] of Object.entries(store.relicStats.byDefId)) {
    const def = RELIC_DEFS.get(defId)
    if (!def) continue
    owned.set(def.setId, (owned.get(def.setId) ?? 0) + count)
  }

  return [...counts.entries()]
    .map(([setId, count]) => {
      const set = RELIC_SETS.get(setId)
      const tiers = (set?.bonuses ?? []).map((b) => ({
        pieces: b.pieces,
        desc: b.desc,
        active: count >= b.pieces,
        need: Math.max(0, b.pieces - count),
      }))
      const next = tiers.find((t) => !t.active)
      return {
        setId,
        name: set?.name ?? setId,
        desc: set?.desc ?? '',
        count,
        tiers,
        nextPieces: next?.pieces ?? 0,
        nextNeed: next?.need ?? 0,
        // 仓库里该套装还有几件是**没装在这名英灵身上**的
        spare: Math.max(0, (owned.get(setId) ?? 0) - count),
      }
    })
    .sort((a, b) => b.count - a.count)
})

// ─────────────────────────── 一键推荐装备 ───────────────────────────

/**
 * 遗物推荐方案（**服务端计算**）。
 *
 * ⚠ 分包后客户端镜像里只有已装备遗物，本地算不出「仓库里哪件更强」→
 *   预览必须走服务端；服务端用的是与 `relic.autoEquip` 同一个函数，
 *   所以「预览 = 执行」（铁律 #2 / #4）。
 */
const relicAdvice = ref<RelicAdvice | null>(null)

async function loadRelicAdvice() {
  const id = heroId.value
  const advice = await store.fetchRelicAdvice(id)
  if (heroId.value === id) relicAdvice.value = advice
}

/** 进页面 / 换英灵时拉一次预览 */
watch(heroId, () => {
  relicAdvice.value = null
  pickerOpen.value = false
  menuSlot.value = confirmRelic.value = null
  selectedBook.value = EXP_BOOK.small.id
  feedCount.value = 1
  activeSection.value = 'stats'
  // 在教学锚点定位前回到页首，避免覆盖引导滚动。
  if (scroller) scroller.scrollTop = 0
  void loadRelicAdvice()
}, { immediate: true })

async function applyRecommendation() {
  const res = await store.autoEquipRelics(heroId.value)
  if (res) relicAdvice.value = res
  await loadRelicAdvice()
}

/**
 * 当前技能升 1 级的**实际花费**。
 *
 * ⚠ **实施修正（技能材料阀门）**：淬炼段（Lv > `SKILL.OVER_SEGMENT_START`）
 *   每级材料按 `COST_GROWTH` 递增 ⇒ 按钮上写的价格**不能**再是常数
 *   `SKILL.MATERIAL_PER_LEVEL`，必须取 core 的 `skillUpCost()` 真值
 *   （铁律 #62：界面只能少写，不能多写；公示 = 实际）。
 */
function skillCostOf(index: number): SkillUpCost | null {
  const s = state.value
  const element = def.value?.element
  if (!s || !element) return null
  return skillUpCost(s.skillLevels[index] ?? 0, element)
}

/**
 * 技能升级按钮的可用性与提示。
 *
 * ⚠ **实施修正（资源/背包版本 v10）**：消耗的是**该英灵五行对应的技能材料**
 *   （金 → 金系技能材料 …，材料 id 取 core 的 `ITEM_BY_ELEMENT`）+ 银两，
 *   不再是单一的术式结晶。这里直接把「差多少」写出来，玩家不必自己换算。
 */
function skillUpHint(index: number): { ok: boolean; text: string } {
  const s = state.value
  if (!s) return { ok: false, text: '' }
  const cur = s.skillLevels[index] ?? 0
  if (cur >= skillLevelCap(s.level)) {
    return { ok: false, text: '当前等级无法继续提升（需先提升队员等级）' }
  }
  const element = def.value?.element
  if (!element) return { ok: false, text: '' }
  const cost = skillUpCost(cur, element)
  if (!cost) return { ok: false, text: '当前等级无法继续提升' }
  const owned = store.save.items[cost.materialId] ?? 0
  if (owned < cost.material) {
    return {
      ok: false,
      text: `${ITEM_DEFS[cost.materialId].name}不足（${formatNumber(owned)} / ${formatNumber(cost.material)}）`,
    }
  }
  if (store.save.player.silver < cost.silver) {
    return {
      ok: false,
      text: `银两不足（${formatNumber(store.save.player.silver)} / ${formatNumber(cost.silver)}）`,
    }
  }
  return { ok: true, text: '' }
}

/**
 * 技能材料对应的**副本入口**（闭环）。
 *
 * ⚠ 设计稿 §3「材料不足时，养成页直接打开匹配的副本，
 *   并显示差额、每胜产量和返回主线入口」。
 *
 * ⚠ 每胜产量取自 core 的 `dungeonDropAmount`——表现层不自己算（铁律 #4）。
 *
 * ⚠ **存档 v12 起变体有两类产出**：技能副本发堆叠材料（`itemId` 有值），
 *   遗物副本发**实例**（`itemId === null`、`drop === null`）。
 *   这里只处理技能副本，但**必须判空**——不判空会在类型检查与运行期各炸一次。
 */
const skillDungeon = computed(() => {
  const element = def.value?.element
  if (!element) return null
  const variant = findDungeonVariant('skill', element)
  if (!variant) return null
  // ⚠ 遗物副本没有堆叠道具与产量区间 → 这里取不到就当「没有副本入口」
  if (!variant.itemId) return null
  const drop = dungeonDropAmount(variant, 'easy')
  if (!drop) return null
  return {
    variant,
    materialName: ITEM_DEFS[variant.itemId].name,
    perWin: `${drop.min} ~ ${drop.max}`,
    query: `/dungeon?kind=skill&element=${element}&difficulty=easy`,
  }
})
</script>

<template>
  <div class="page hero-detail" ref="root">
    <div v-if="!def" class="empty">
      未找到该队员<br />
      <span class="tiny">请返回营地重新选择</span>
    </div>

    <template v-else>
      <HeroShowcase :key="heroId" :hero="def" :state="state" :power="currentPower" />
      <nav class="hero-nav" aria-label="队员档案">
        <button v-for="(label,key) in availableSections" :key="key" :aria-current="activeSection===key?'location':undefined"
          :data-testid="'hero-tab-'+key" @click="jump(key)">{{ label }}</button>
      </nav>
      <section class="panel hero-stats" data-part="stats">
        <template v-if="state">
          <div class="stat-row hero-progress">
            <div class="row-between tiny">
              <span class="muted">等级</span>
              <b>Lv{{ state.level }}</b>
            </div>
            <div class="row-between tiny">
              <span class="muted">经验</span>
              <span>{{ formatNumber(state.exp) }} / {{ formatNumber(expNeed) }}</span>
            </div>
            <div class="bar" style="margin: 4px 0 6px">
              <i :style="{ width: `${expPct}%` }"></i>
            </div>
            <div class="row-between tiny">
              <span class="muted">训练阶段</span>
              <span>{{ realmLabel }}</span>
            </div>
            <div class="row-between tiny">
              <span class="muted">同名碎片</span>
              <b>{{ formatNumber(shards) }}</b>
            </div>
            <div class="row-between tiny">
              <span class="muted">核心觉醒</span>
              <b>{{ state.coreAwakened ? '已觉醒' : '未觉醒' }}</b>
            </div>
          </div>

          <!-- 属性 -->
          <div v-if="currentStats" class="stat-row">
            <div class="row-between tiny">
              <span class="muted">属性</span>
              <span class="tiny muted">不含羁绊加成</span>
            </div>
            <div class="stat-grid" data-testid="hero-stat-grid">
              <div v-for="row in statRows" :key="row.key" class="stat-cell" :data-stat="row.key">
                <div class="tiny muted">{{ row.label }}</div>
                <b>{{ row.text }}</b>
              </div>
            </div>
            <div class="row-between tiny" style="margin-top: 6px">
              <span class="muted">战力</span>
              <b>{{ formatNumber(currentPower) }}</b>
            </div>
          </div>

          <div class="growth-links" data-part="growth">
            <button class="btn btn-primary" @click="jump('growth', '[data-books]')">训练升级</button>
            <button v-if="realmGate" class="btn" @click="jump('growth', '[data-gate]')">训练进阶</button>
            <button class="btn" @click="jump('growth', '[data-testid=upgrade-star]')">升星 · {{ formatNumber(shards) }} 碎片</button>
          </div>
          <!-- 提升预览：让「升级 / 升星」有明确的收益 -->
          <!--
            ⚠ 暴击 / 暴伤行**有变化才显示**：
              喂经验不成长 crit/cdmg（等级乘区只作用于攻/防/血/速，
              且喂经验**不跨境界**）⇒ 恒不出现；
              升星到 4★ 会解锁被动「洞隙」（描述写「暴击提升 4%」，
              实际是**乘区百分比**：0.07 → 0.0728）⇒ 必须报出来，否则漏报收益。
            ⚠ 战力已含暴击乘区 ⇒ 暴击行是**分解展示**，不是额外加算。
          -->
          <div v-if="levelPreviews.length > 0 || starGain" class="preview-box">
            <div v-for="p in levelPreviews" :key="p.feed" class="tiny">
              喂 {{ formatNumber(p.feed) }} 经验（升 {{ p.levels }} 级）→
              <span class="ok-text">
                攻 +{{ p.gain.atk }} · 防 +{{ p.gain.def }} · 生命 +{{ p.gain.hp }} · 战力
                +{{ formatNumber(p.gain.power) }}
              </span>
            </div>
            <div v-if="starGain" class="tiny">
              升星 →
              <span class="ok-text">
                攻 +{{ starGain.gain.atk }} · 防 +{{ starGain.gain.def }} · 生命
                +{{ starGain.gain.hp }}<template v-if="starGain.gain.crit !== 0">
                  · 暴击 +{{ starGain.gain.crit.toFixed(1) }}%</template
                ><template v-if="starGain.gain.cdmg !== 0">
                  · 暴伤 +{{ starGain.gain.cdmg.toFixed(1) }}%</template
                > · 战力 +{{ formatNumber(starGain.gain.power) }}
              </span>
            </div>
            <div v-if="levelPreviews.length === 0 && !starGain && !realmGate" class="tiny muted">
              当前已无法继续提升等级或星级。
            </div>
          </div>

          <!-- 境界门槛：卡住时给出突破入口 -->
          <div v-if="realmGate" data-gate class="preview-box">
            <div class="tiny warn-text">
              已达进阶门槛。完成训练进阶后进入{{ realmGate.nextName }}阶段（Lv{{ realmGate.cost.targetLevel }}）。
            </div>
            <button
              class="btn btn-sm btn-block"
              style="margin-top: 6px"
              data-testid="break-realm"
              :disabled="!realmGate.ok"
              @click="store.breakRealm(heroId)"
            >
              训练进阶（银两 {{ formatNumber(realmGate.cost.silver) }}）
            </button>
            <div v-if="!realmGate.ok" class="tiny warn-text" style="margin-top: 3px">
              银两不足（{{ formatNumber(realmGate.silver) }} / {{ formatNumber(realmGate.cost.silver) }}）
              <button class="source" @click="router.push('/expedition')">前往远征 ›</button>
            </div>
          </div>

          <!--
            喂经验书（**实施修正 · 资源/背包版本 v10**）：
            玩家经验池退役 → 改为「选书 + 选数量 + 预览 + 使用」。
            预览走 core 的 `previewFeed()`，表现层不自己算能升几级（铁律 #4）。
          -->
          <div class="preview-box" style="margin-top: 8px">
            <div class="row-between tiny muted" data-books>
              <b>使用训练手册</b>
              <button class="source" @click="router.push('/expedition')">主线补给 ›</button>
            </div>
            <div class="row" style="gap: 6px; margin-top: 4px; flex-wrap: wrap">
              <button
                v-for="book in bookList"
                :key="book.id"
                class="btn btn-sm"
                :class="{ 'btn-primary': selectedBook === book.id }"
                :data-book="book.id"
                :disabled="(store.save.items[book.id] ?? 0) <= 0"
                @click="selectedBook = book.id"
              >
                {{ book.name }}（{{ formatNumber(store.save.items[book.id] ?? 0) }}）
              </button>
            </div>
            <div class="row" style="gap: 6px; margin-top: 6px; align-items: center">
              <span class="tiny muted">数量</span>
              <input
                v-model.number="feedCount"
                class="input"
                type="number"
                min="1"
                :max="Math.max(1, bookOwned)"
                data-testid="feed-count"
                style="width: 90px"
              />
              <button
                class="btn btn-sm"
                :disabled="bookOwned <= 0"
                data-testid="feed-max"
                @click="feedCount = Math.max(1, bookOwned)"
              >
                最大
              </button>
            </div>
            <div v-if="feedPreview" class="tiny muted" style="margin-top: 4px" data-testid="feed-preview">
              预计：投入 {{ formatNumber(feedPreview.applied) }} 经验
              <template v-if="feedPreview.levelsGained > 0">
                · 提升 {{ feedPreview.levelsGained }} 级
              </template>
              <template v-else-if="feedPreview.blockedByRealm">· 已达进阶门槛</template>
              <template v-else>· 不足以升 1 级</template>
              <template v-if="feedPreview.expRemaining > 0">
                · 存于该队员 {{ formatNumber(feedPreview.expRemaining) }} 经验
              </template>
            </div>
            <div v-if="trainingGain" class="compare" data-testid="feed-comparison">
              <div v-for="item in trainingGain" :key="item.name">
                {{ item.name }}<span>{{ formatNumber(item.before) }}</span><b>→ {{ formatNumber(item.after) }}</b>
              </div>
            </div>
            <div v-if="!feedHint().ok" class="tiny warn-text" style="margin-top: 3px">
              {{ feedHint().text }}
            </div>
            <button
              class="btn btn-sm btn-primary btn-block"
              style="margin-top: 6px"
              data-testid="feed-books"
              :disabled="!feedHint().ok"
              @click="store.feedBooks(heroId, selectedBook, feedCount)"
            >
              使用{{ ITEM_DEFS[selectedBook].name }} ×{{ feedCount }}
            </button>
          </div>

          <button
            class="btn btn-sm btn-block"
            style="margin-top: 6px"
            :disabled="!starCost || shards < starCost.shards"
            data-testid="upgrade-star"
            @click="store.upgradeStar(heroId)"
          >
            升星
            <template v-if="starCost">
              （同名碎片 {{ starCost.shards }}）
            </template>
            <template v-else>（已达上限）</template>
          </button>
          <button v-if="starCost && shards < starCost.shards" class="source" @click="router.push('/gacha')">招募重复队员获取碎片 ›</button>
        </template>

        <div v-else class="empty" style="padding: 16px">
          尚未获得该队员<br />
          <button class="btn btn-sm btn-primary" @click="router.push('/gacha')">前往招募</button>
        </div>
      </section>

      <!-- 技能 -->
      <section class="panel" data-part="skills" data-testid="hero-skills">
        <div class="panel-title"><span>技能</span></div>
        <HeroPartner :hero-id="def.id" />
        <div v-for="(skill, i) in def.skills" :key="skill.id" class="skill">
          <div class="row-between">
            <div class="row" style="gap: 6px">
              <b class="skill-name">{{ skill.name }}</b>
              <span class="tag">{{ skill.kind === 'ultimate' ? '终极技' : skill.kind === 'battle' ? '战技' : '普攻' }}</span>
            </div>
            <span v-if="state" class="tag tag-sr">Lv{{ state.skillLevels[i] }}</span>
          </div>
          <div class="tiny muted" style="margin-top: 3px">{{ skill.desc }}</div>
          <!--
            ⚠ 技能**不再有解锁门槛**（2026-12：星级与等级门槛全部取消）⇒
              不再显示「解锁：X★ · LvY」——那行现在是误导。
              改显**等级上限**：那才是真正会挡住玩家升级的东西。
            ⚠ 终结技 `cooldown = 0`（以蓄满为释放间隔），
              写「冷却 0 回合」不友好 ⇒ 分支成「无冷却 · 蓄满释放」。
            ⚠ **普攻的冷却也是 0**，但它不是「蓄满释放」——
              旧写法按 `cooldown` 分支 ⇒ 普攻也被算成了「蓄满释放」（错的）。
              现在按 `kind` 分支：普攻「无冷却」/ 战技「冷却 N 回合」/ 终结技「无冷却 · 蓄满释放」。
            ⚠ 蓄力格数写在**技能说明**里（core 的 `desc`），
              这里不重复写数字，避免两处各写一套。
          -->
          <div class="row-between tiny muted" style="margin-top: 3px">
            <span v-if="skill.cooldown > 0">冷却 {{ skill.cooldown }} 回合</span>
            <span v-else-if="skill.kind === 'ultimate'">无冷却 · 蓄满释放</span>
            <span v-else>无冷却</span>
            <span v-if="state">等级上限 Lv{{ skillLevelCap(state.level) }}</span>
          </div>
          <button
            v-if="state"
            class="btn btn-sm btn-block"
            style="margin-top: 6px"
            :data-guide-anchor="i === firstUpgradeableSkillIndex ? 'hero-skill-upgrade' : undefined"
            :disabled="!skillUpHint(i).ok"
            @click="store.upgradeSkill(heroId, i)"
          >
            提升等级（{{ skillMaterialName }} {{ skillCostOf(i)?.material ?? '—' }} · 银两
            {{ formatNumber(SKILL.SILVER_PER_LEVEL) }}）
          </button>
          <div v-if="state && !skillUpHint(i).ok" class="tiny warn-text" style="margin-top: 3px">
            {{ skillUpHint(i).text }}
          </div>
          <!--
            ⚠ **实施修正（技能材料阀门）**：淬炼段的「价格递增 + 收益递减」是
              一条**会改变战斗结果**的规则 ⇒ 必须写在玩家眼前（铁律 #27）。
              文案与数字取 core 配置（表现层不自己写 0.5% / ×1.15）。
          -->
          <div
            v-if="state && skillTemperRuleHint(state.skillLevels[i] ?? 0)"
            class="tiny muted"
            style="margin-top: 3px"
            data-testid="skill-temper-hint"
          >
            {{ skillTemperRuleHint(state.skillLevels[i] ?? 0) }}
          </div>
          <!--
            闭环（设计稿 §3）：材料不足时**直接打开匹配的副本**，
            并显示「每胜产量」——玩家不必自己换算缺多少。
          -->
          <div v-if="state && skillDungeon" class="tiny muted" style="margin-top: 4px">
            {{ skillDungeon.materialName }} 来源：{{ skillDungeon.variant.name }} · 每胜
            {{ skillDungeon.perWin }} 个
            <button class="btn btn-sm btn-ghost" style="margin-left: 6px" @click="router.push(skillDungeon.query)">
              前往副本
            </button>
          </div>
        </div>
      </section>

      <!-- 被动 -->
      <section class="panel">
        <div class="panel-title"><span>星级被动</span></div>
        <div v-for="passive in def.passives" :key="passive.id" class="skill">
          <div class="row-between">
            <b class="skill-name">{{ passive.name }}</b>
            <span class="tag" :class="state && state.star >= passive.unlockStar ? 'tag-sr' : ''">
              {{ passive.unlockStar }}★ 解锁
            </span>
          </div>
          <div class="tiny muted" style="margin-top: 3px">{{ passive.desc }}</div>
        </div>
      </section>

      <!-- 个人特长（战斗重设计 §4）：始终生效的战斗规则，必须写在玩家眼前 -->
      <section v-if="def.trait" class="panel" data-testid="hero-trait">
        <div class="panel-title">
          <span>个人特长</span>
          <span class="tiny muted">始终生效</span>
        </div>
        <div class="skill">
          <div class="row-between">
            <b class="skill-name">{{ def.trait.name }}</b>
            <span class="tag tag-sr">战斗生效</span>
          </div>
          <div class="tiny muted" style="margin-top: 3px">{{ def.trait.desc }}</div>
        </div>
      </section>

      <!-- 遗物槽 -->
      <section class="panel" data-part="relics">
        <div class="panel-title">
          <span>遗物槽</span>
          <span class="tiny muted">{{ relicSlots.filter(Boolean).length }} / {{ RELIC_SLOT_COUNT }}</span>
        </div>
        <div class="relic-grid">
          <button
            v-for="(relic, slot) in relicSlots"
            :key="slot"
            class="relic-slot"
            :data-rarity="relic && RELIC_DEFS.get(relic.defId)?.rarity"
            :class="{ filled: !!relic }"
            @click="relic ? (menuSlot = menuSlot === slot ? null : slot) : openPicker(slot)"
          >
            <img
              v-if="relic"
              class="relic-icon"
              :src="relicIconPath(relic.defId)"
              :alt="relicName(relic)"
              width="36"
              height="36"
              loading="lazy"
            />
            <span class="tiny">{{ slot + 1 }}</span>
            <span v-if="relic" class="relic-name">{{ relicName(relic) }}</span>
            <span v-else class="tiny dim">空</span>
            <span v-if="relic" class="tiny muted">
              {{ RELIC_SETS.get(RELIC_DEFS.get(relic.defId)?.setId ?? '')?.name ?? '—' }} · Lv{{ relic.level }}
            </span>
          </button>
        </div>

        <!-- 一键推荐装备 -->
        <button
          class="btn btn-sm btn-block"
          style="margin-top: 8px"
          data-testid="relic-recommend"
          :class="{ 'is-restricted': autoEquipLock.restricted.value }"
          :aria-disabled="autoEquipLock.restricted.value ? 'true' : undefined"
          :disabled="!relicAdvice || relicAdvice.gain <= 0"
          @click="autoEquipLock.guard() || applyRecommendation()"
        >
          <template v-if="relicAdvice && relicAdvice.gain > 0">
            一键推荐装备（战力 +{{ formatNumber(relicAdvice.gain) }}）
          </template>
          <template v-else>一键推荐装备</template>
        </button>
        <p v-if="autoEquipLock.restricted.value" class="guide-lock-hint">{{ autoEquipLock.hint }}</p>
        <div v-if="relicAdvice && relicAdvice.gain <= 0" class="tiny muted" style="margin-top: 4px">
          当前已是最优配置（仓库里没有更强的遗物可换）。
        </div>
        <div v-else class="tiny muted" style="margin-top: 4px">
          推荐只在未装备在其他队员身上的遗物中挑选，不会抢走别人的装备。
        </div>

        <p class="tiny muted" style="margin: 8px 0 0">
          点击空槽选择遗物，点击已装备遗物可强化、分解或卸下。
        </p>
      </section>

      <!-- 套装效果（2 / 4 / 6 件阶梯加成） -->
      <section class="panel">
        <div class="panel-title">
          <span>套装效果</span>
          <span class="tiny muted">{{ setRows.length ? `${setRows.length} 套在身` : '无' }}</span>
        </div>
        <div v-if="setRows.length === 0" class="empty" style="padding: 14px">
          尚未装备套装件<br />
          <span class="tiny">同套装装备 2 / 4 / 6 件可激活阶梯加成</span>
        </div>
        <div v-for="row in setRows" :key="row.setId" class="set-row">
          <div class="row-between">
            <b>{{ row.name }}</b>
            <span class="tag" :class="row.tiers.some((t) => t.active) ? 'tag-sr' : ''">
              {{ row.count }} 件
            </span>
          </div>
          <div class="tiny muted" style="margin-top: 2px">{{ row.desc }}</div>
          <div
            v-for="tier in row.tiers"
            :key="tier.pieces"
            class="tiny"
            :class="tier.active ? 'ok-text' : 'muted'"
          >
            {{ tier.pieces }} 件 · {{ tier.desc }}
            <template v-if="tier.active">（已生效）</template>
            <template v-else-if="tier.need > 0">（还差 {{ tier.need }} 件）</template>
          </div>
          <div v-if="row.spare > 0" class="tiny muted" style="margin-top: 2px">
            仓库里还有 {{ row.spare }} 件「{{ row.name }}」可换
            <template v-if="row.nextNeed > 0">（换上即可补齐 {{ row.nextPieces }} 件套）</template>
          </div>
        </div>
      </section>

      <!-- 羁绊 -->
      <section class="panel" data-part="bonds">
        <div class="panel-title"><span>羁绊</span></div>
        <div v-if="heroBonds.length === 0" class="empty" style="padding: 16px">暂无相关羁绊</div>
        <div v-for="b in heroBonds" :key="b.bond.id" class="bond">
          <div class="row-between">
            <b>{{ b.bond.name }}</b>
            <span class="tag" :class="b.active ? 'tag-sr' : ''">
              {{ b.active ? '已激活' : `未激活 ${b.count}` }}
            </span>
          </div>
          <div class="tiny muted" style="margin-top: 3px">{{ b.bond.desc }}</div>
        </div>
      </section>

      <!-- 传记 -->
      <section class="panel">
        <div class="panel-title"><span>传记</span></div>
        <p v-for="(para, i) in def.bio" :key="i" class="bio">{{ para }}</p>
      </section>

      <button class="btn btn-block btn-ghost" @click="router.options.history.state.back ? router.back() : router.replace('/temple')">返回</button>
    </template>

    <!-- 遗物选择器 -->
    <div v-if="pickerOpen" class="mask" @click.self="pickerOpen = false">
      <div class="dialog">
        <div class="panel-title">
          <span>选择遗物 · 第 {{ pickerSlot + 1 }} 槽</span>
          <button class="btn btn-sm btn-ghost" @click="pickerOpen = false">关闭</button>
        </div>
        <div v-if="pickerLoading" class="empty">加载中…</div>
        <div v-else-if="pickerItems.length === 0" class="empty">遗物仓库为空</div>
        <button
          v-for="r in pickerItems"
          :key="r.uid"
          class="list-item pick-row"
          @click="chooseRelic(r.uid)"
        >
          <img
            class="relic-icon"
            :src="relicIconPath(r.defId)"
            :alt="relicName(r)"
            width="36"
            height="36"
            loading="lazy"
          />
          <div style="flex: 1; min-width: 0">
            <div class="row" style="gap: 6px">
              <span class="tag" :class="`tag-${(RELIC_DEFS.get(r.defId)?.rarity ?? 'N').toLowerCase()}`">
                {{ RELIC_DEFS.get(r.defId)?.rarity ?? 'N' }}
              </span>
              <b>{{ relicName(r) }}</b>
            </div>
            <div class="tiny muted" style="margin-top: 2px">
              {{ RELIC_SETS.get(RELIC_DEFS.get(r.defId)?.setId ?? '')?.name ?? '—' }} · 强化 +{{ r.level }}
            </div>
          </div>
          <span class="tiny muted">装备</span>
        </button>
        <div class="row-between" style="margin-top: 8px">
          <button class="btn btn-sm btn-ghost" :disabled="pickerPage <= 1" @click="loadPicker(pickerPage - 1)">
            上一页
          </button>
          <span class="tiny muted">共 {{ pickerTotal }} 件 · {{ pickerPage }} / {{ pickerPages }}</span>
          <button class="btn btn-sm btn-ghost" :disabled="pickerPage >= pickerPages" @click="loadPicker(pickerPage + 1)">
            下一页
          </button>
        </div>
      </div>
    </div>

    <!-- 已装备遗物的操作 -->
    <div v-if="menuRelic" class="mask" @click.self="menuSlot = null">
      <div class="dialog">
        <div class="panel-title">
          <span>{{ relicName(menuRelic) }}</span>
          <button class="btn btn-sm btn-ghost" @click="menuSlot = null">关闭</button>
        </div>
        <div class="tiny muted" style="margin-bottom: 10px">
          强化 +{{ menuRelic.level }} · 槽位 {{ (menuSlot ?? 0) + 1 }}
        </div>
        <div class="row" style="gap: 6px; flex-wrap: wrap">
          <button
            class="btn btn-sm"
            style="flex: 1"
            data-testid="relic-upgrade"
            :disabled="!menuUpgrade.ok"
            @click="upgradeRelic(menuRelic.uid)"
          >
            强化 +{{ menuRelic.level + 1 }}
          </button>
          <button class="btn btn-sm" style="flex: 1" @click="unequip(menuSlot ?? 0)">卸下</button>
          <button
            class="btn btn-sm btn-danger"
            style="flex: 1"
            @click="askDecompose(menuRelic)"
          >
            分解
          </button>
        </div>
        <div v-if="menuUpgrade.cost" class="tiny muted" style="margin-top: 4px">
          强化消耗：银两 {{ formatNumber(menuUpgrade.cost.silver) }} · {{ menuStoneCostText }}
        </div>
        <div v-if="menuUpgrade.cost && !menuUpgrade.ok" class="tiny warn-text" style="margin-top: 2px">
          {{ menuUpgrade.text }}
        </div>
      </div>
    </div>

    <!-- 分解二次确认 -->
    <div v-if="confirmRelic" class="mask" @click.self="confirmRelic = null">
      <div class="dialog">
        <div class="panel-title">分解确认</div>
        <p class="tiny muted" style="margin: 0 0 10px; line-height: 1.8">
          分解后该遗物会被移除，对应槽位同时清空，返还银两（不返还副本材料）。
        </p>
        <div class="row" style="gap: 8px">
          <button class="btn btn-sm" style="flex: 1" @click="confirmRelic = null">取消</button>
          <button class="btn btn-sm btn-danger" style="flex: 1" @click="doDecompose">确认分解</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped src="../styles/hero-detail.css"></style>
<style scoped>
.stat-row {
  margin-top: 12px;
  padding: 10px;
  border-radius: 8px;
  background: var(--c-bg-2);
  border: 1px solid var(--c-line);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* 属性六宫格（攻 / 防 / 血 / 速 / 暴击 / 暴伤）
   ⚠ 3 列 × 2 行：4 列排 6 项会留半行空格；360px 窄机型下每格约 105px，放得下「暴击 5.0%」。 */
.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-top: 4px;
}

.stat-cell {
  padding: 5px 4px;
  border-radius: 6px;
  background: var(--c-panel);
  text-align: center;
  line-height: 1.4;
}

.stat-cell b {
  font-size: 13px;
}

/* 提升预览 */
.preview-box {
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px dashed var(--c-line-2);
  background: var(--c-bg-2);
  display: flex;
  flex-direction: column;
  gap: 4px;
  line-height: 1.6;
}

.ok-text {
  color: var(--c-green);
}

.warn-text {
  color: #e0a06a;
}

.skill {
  padding: 8px 0;
  border-bottom: 1px solid var(--c-line);
}

.skill:last-child {
  border-bottom: none;
}

.skill-name {
  font-size: 13px;
}

.bio {
  margin: 0 0 8px;
  font-size: 13px;
  line-height: 1.75;
  color: var(--c-text-dim);
  text-indent: 2em;
}

.bond {
  padding: 6px 0;
  border-bottom: 1px solid var(--c-line);
}

.bond:last-child {
  border-bottom: none;
}

.relic-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.relic-slot {
  min-height: 62px;
  padding: 6px 4px;
  border-radius: 8px;
  border: 1px dashed var(--c-line-2);
  background: var(--c-bg-2);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  text-align: center;
}

.relic-slot.filled {
  border-style: solid;
  border-color: var(--c-gold);
  background: #2a2419;
}

.relic-icon {
  width: 36px;
  height: 36px;
  /* 同 ForgeView：AI 遗物图为方形满幅，圆裁会切掉器物。 */
  border-radius: 5px;
  object-fit: cover;
  display: block;
  flex: none;
  background: #0d0d14;
}

.set-row {
  padding: 8px 0;
  border-bottom: 1px solid var(--c-line);
  line-height: 1.7;
}

.set-row:last-child {
  border-bottom: none;
}

.relic-name {
  font-size: 12px;
  color: var(--c-gold-2);
  line-height: 1.3;
}

.dim {
  color: var(--c-text-mute);
}

.pick-row {
  width: 100%;
  text-align: left;
}

.stars {
  font-size: 12px;
  color: var(--c-gold);
  letter-spacing: -1px;
}
</style>
