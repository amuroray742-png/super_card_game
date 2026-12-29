<script setup lang="ts">
/**
 * 推征（L1 主循环页）：**一屏**跑完「看当前关卡 → 挑战 → 领挂机」。
 *
 * ## 为什么是「一屏」
 *
 * 旧版是 7 块纵向堆叠（主线面板 / 四张通道卡 / 副本入口 / 31 格关卡网格 /
 * 编队概览），实测约 1490px —— 而 360×640 机型的可视内容区只有 534px，
 * 于是「全部领取」这个每日高频按钮落在**第 2 屏中部**。
 *
 * 现在（L1 一屏化）：
 * 1. **主卡**：当前章节 / 关卡名 / 队伍战力 / 战力条 / 「挑战此关」；
 * 2. 可暂缓的成长建议 + 三个带产出说明的资源副本入口；
 * 3. 挂机通道摘要、目标、次数与「全部领取」。
 *
 * 低频信息全部下沉到**带返回按钮的二级页**（页面深度 ≤ 3 级）：
 * - 本章关卡网格 → `/stages`（新增二级页）；
 * - 通道明细（每次产出 / 未开启原因）→ **底部抽屉**（不跳页、不加深度）；
 * - 副本关卡 → `/dungeon?kind=…`（既有二级页）；
 * - 编队 → 底栏「阵位」（既有标签页）。
 *
 * ⚠ **表现层不自推导战斗事实 / 掉落口径 / 通道状态**：一律取 core 与服务端回包。
 * ⚠ 「可结算 N 次」一律取**服务端口径** `store.idlePending`（铁律 #62：
 *   界面写的次数只能少写，绝不能多写）。
 */
import { relicIconPath, resourceIconPath } from '../../core/config/art.ts'
import { FIRST_RELIC_STAGE } from '../../core/systems/dungeons.ts'
import { canFindFirstRelic, recommendRelic } from '../../core/systems/expedition-guide.ts'
import { firstRelicRoute } from '../utils/guide-entry'
import ExpeditionTip from '../components/ExpeditionTip.vue'
import GameIcon from '../components/GameIcon.vue'
import { expeditionArt } from '../../core/config/art.ts'
import { getChapter, stageEncounter } from '../../core/config/stages.ts'
import { stageCounter } from '../../core/systems/mechanics.ts'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { TEAM_SIZE } from '../../core/systems/team.ts'
import { openingFinished } from '../../core/systems/tutorial.ts'
import { type DungeonKind } from '../../core/config/dungeons.ts'
import { DUNGEON_LABELS, IDLE_CHANNEL_LABELS } from '../../core/config/game-terms.ts'
import { relicQuotaLeft } from '../../core/systems/relic.ts'
import { formatNumber, formatPower } from '../utils/format'
import { rewardLines } from '../utils/reward-text'
import { dungeonIdleTargetName, mainIdleTargetName } from '../utils/idle-target'
import { useGuideModule } from '../utils/useGuideModule'
import StageDetailModal from '../components/StageDetailModal.vue'
import type { IdleChannelKind } from '../../core/model/types.ts'

const store = useGameStore()
const router = useRouter()

// ⚠ 「主线补给」教学由**远征页承载**（入口路由 `expedition`）。
useGuideModule('main_idle')

/** 关卡详情弹窗（就地打开，URL 不变） */
const detailStageId = ref<number | null>(null)

/** 挂机通道明细抽屉是否打开 */
const idleSheet = ref(false)
const guidance = ref<HTMLDialogElement>()

const stage = computed(() => store.nextChallengeStage)
const counter = computed(() => stageCounter(stageEncounter(stage.value).enemies))
const chapter = computed(() => stage.value.chapter)
const chapterName = computed(() => getChapter(chapter.value).name)
const stageName = computed(() => stage.value.name.replace(chapterName.value + '·', ''))
const scene = computed(() => ({ '--scene': 'url(' + expeditionArt(stage.value.id) + ')' }))
const loading = ref<'claim' | 'battle' | null>(null)
async function perform(kind: 'claim' | 'battle') {
  if (loading.value) return
  loading.value = kind
  try {
    await (kind === 'claim' ? claimAll() : challenge())
  } finally {
    loading.value = null
  }
}

/** 队伍人数（槽位总数取 core 的 `TEAM_SIZE`，不写死 6） */
const teamCount = computed(() => store.team.length)

const powerGap = computed(() => {
  const need = stage.value.powerRequired
  const have = store.teamPower
  // 未编队时战力为 0，不能做除法（会得到 Infinity）
  if (have <= 0) return { need, have, ratio: 0, enough: false, empty: true }
  return { need, have, ratio: have / Math.max(1, need), enough: have >= need, empty: false }
})

// ─────────────────────────── 四通道挂机 ───────────────────────────

interface ChannelCard {
  kind: IdleChannelKind
  /** 目标显示名（`null` = 未设置） */
  targetName: string | null
  /** 可结算次数 */
  rolls: number
  /** 每次产出说明 */
  perRoll: string
  /** 未启用 / 目标失效时的提示 */
  hint: string | null
  /** 是否已启用 */
  enabled: boolean
}

/**
 * **今日剩余遗物额度**（件）。
 *
 * ⚠ 走 core 的 `relicQuotaLeft`（**唯一一份**，按 UTC 日期键判定）；
 *   时间取**注入时钟** `store.now()`，禁止 `Date.now()`（铁律 #12）。
 * ⚠ 额度只管**挂机**：手动挑战遗物副本不受限（界面必须写清楚，
 *   否则玩家会以为「额度用尽 = 遗物彻底拿不到」）。
 */
const relicQuotaLeftNow = computed(() => relicQuotaLeft(store.save, store.now()))

/** 四张通道卡（次数取**服务端口径**：心跳回执的 `idlePending`） */
const channels = computed<ChannelCard[]>(() => {
  const main = store.save.idle.channels.main
  const skill = store.save.idle.channels.skill
  const enhance = store.save.idle.channels.enhance
  const relic = store.save.idle.channels.relic
  const skillName = dungeonIdleTargetName(store.save, 'skill')
  const enhanceName = dungeonIdleTargetName(store.save, 'enhance')
  const relicName = dungeonIdleTargetName(store.save, 'relic')
  return [
    {
      kind: 'main',
      targetName: mainIdleTargetName(store.save, store.clearedStage),
      rolls: store.idlePending.main,
      perRoll: '训练手册 / 银两',
      hint: store.clearedStage <= 0 ? '首次手动通关后开始计量' : null,
      enabled: main.target !== null,
    },
    {
      kind: 'skill',
      targetName: skillName,
      rolls: store.idlePending.skill,
      perRoll: '对应五行的技能材料',
      hint: skillName ? null : `通关一个${DUNGEON_LABELS.skill}关卡后即可开启`,
      enabled: skill.target !== null,
    },
    {
      kind: 'enhance',
      targetName: enhanceName,
      rolls: store.idlePending.enhance,
      perRoll: '对应档位的强化石',
      hint: enhanceName ? null : `通关一个${DUNGEON_LABELS.enhance}关卡后即可开启`,
      enabled: enhance.target !== null,
    },
    {
      kind: 'relic',
      targetName: relicName,
      rolls: store.idlePending.relic,
      perRoll: '遗物实例',
      hint: relicName ? null : `通关一个${DUNGEON_LABELS.relic}关卡后即可开启`,
      enabled: relic.target !== null,
    },
  ]
})

/** 全部可结算次数（四通道相加） */
const totalRolls = computed(() => channels.value.reduce((sum, c) => sum + c.rolls, 0))

/**
 * **一键领取**（四通道同时结算）。
 *
 * ⚠ 动作层只有 `idle.tick`（**一次结算全部通道**），没有「单通道领取」这个动作——
 *   所以遗物通道上的「可领 N 次」按钮调的是同一个 `tickIdle`：
 *   按钮上写的 N 是**遗物通道自己**的待结算次数（服务端口径），
 *   实发只会**不少于**它（铁律 #62：界面只能少写，不能多写）。
 */
async function claimAll() {
  const res = await store.tickIdle()
  if (!res) return
  if (res.rolls === 0) {
    store.notify('当前可用的挂机时间尚不足一次结算', 'info')
    return
  }
  // ⚠ 结算明细的名称一律取登记表（铁律 #8：禁止就地写中文名）
  const parts: string[] = []
  for (const ch of res.channels) {
    const label = IDLE_CHANNEL_LABELS[ch.channel]
    const lines = rewardLines(ch.rewards).map((l) => `${l.label} ${formatNumber(l.value)}`)
    parts.push(`${label} ${ch.rolls} 次：${lines.join('、') || '无产出'}`)
  }
  store.notify(parts.join(' · ') || '挂机结算完成', 'ok')
}

const dungeons = [
  { kind: 'relic', icon: relicIconPath(FIRST_RELIC_STAGE.relicPool![0]!), reward: '获得遗物' },
  { kind: 'skill', icon: resourceIconPath('skillMatWater'), reward: '技能材料' },
  { kind: 'enhance', icon: resourceIconPath('relicStoneTier1'), reward: '强化石' },
] as const
const enabledCount = computed(() => channels.value.filter(ch => ch.enabled).length)

/** 跳到某个副本种类的 tab */
function gotoDungeon(kind: DungeonKind) {
  void router.push(kind === 'relic' && canFindFirstRelic(store.save)
    ? firstRelicRoute
    : { path: '/dungeon', query: { kind } })
}

/**
 * **去设置某条挂机通道的目标**。
 *
 * ⚠ 主线通道的目标是**主线关卡** ⇒ 走二级页的选关模式（`/stages?pick=main`）；
 *   三个副本通道的目标是**副本关卡** ⇒ 直接跳副本页对应 tab
 *   （副本页每关已有「设为挂机通道」按钮）。
 */
function gotoChannel(kind: IdleChannelKind) {
  idleSheet.value = false
  if (kind === 'main') {
    void router.push({ path: '/stages', query: { pick: 'main' } })
    return
  }
  gotoDungeon(kind === 'skill' ? 'skill' : kind === 'enhance' ? 'enhance' : 'relic')
}

/** 跳到关卡一览（二级页） */
function goStages() {
  void router.push('/stages')
}

/**
 * **跳到路线图**（二级页：首章叙事反馈，节点断水 / 已通水）。
 *
 * ⚠ **开场期间不显示这个入口**：开场门禁只放行远征 / 营地 / 当前步骤的目标路由
 *   ⇒ 这一页在开场三步里会被守卫重定向回当前步骤
 *   ⇒ 留着按钮就是「点了没反应」的死按钮（铁律 #10：入口必须真的可达）。
 */
function goRouteMap() {
  void router.push('/chapter-route')
}

/** 开场是否已完成（读服务端存档的教学状态，铁律 #11） */
const openingDone = computed(() => openingFinished(store.save))

// ─────────────────────────── 手动挑战 ───────────────────────────

/**
 * **手动挑战下一关**（主线推进的唯一路径）。
 *
 * ⚠ 战斗在服务端执行（core 同一份），回放一次性回传（不进幂等日志）。
 */
async function challenge() {
  if (store.teamEmpty) {
    // ⚠ 未编队不是「死路」：按钮直接把人送到阵位页（铁律 #27：入口必须够得着）
    store.notify('请先在阵位中编队', 'warn')
    void router.push('/formation')
    return
  }
  // ⚠ **结果提示由 store 统一发**（唯一一份）：章末首胜那句不能被这里再顶掉。
  await store.challengeStage()
}
</script>

<template>
  <div class="page expedition">
    <section class="stage" :style="scene">
      <div class="routes">
        <span>第 {{ chapter }} 章　{{ chapterName }}</span>
        <div class="stage-links">
          <button v-if="openingDone" data-testid="chapter-route-entry" @click="goRouteMap"><GameIcon name="map" :size="16" />路线图</button>
          <button data-testid="stage-stage-list" @click="goStages">关卡 <GameIcon name="next" :size="13" /></button>
        </div>
      </div>
      <div>
        <button class="stage-name" data-testid="stage-detail-open" :aria-label="stage.name" @click="detailStageId = stage.id">
          <span class="seal"><span>第</span>{{ stage.index }}<span>关</span></span>
          <strong><span class="sr-only">{{ chapterName }}·</span>{{ stageName }}</strong>
          <GameIcon name="next" :size="17" />
        </button>
        <div class="team">出战队伍　{{ teamCount }}/{{ TEAM_SIZE }}<span v-if="counter" data-testid="stage-counter-tag">　{{ counter.name }}流克制首领</span></div>
      </div>
      <div class="stage-actions">
        <button class="gauge" @click="guidance?.showModal()" title="查看战力与成长建议" data-testid="power-guidance">
          队伍战力<span v-if="!powerGap.enough" class="hint">{{ powerGap.empty ? '去编队' : '战力不足' }} ›</span>
          <span class="numbers"><b>{{ formatPower(powerGap.have) }}</b> / {{ formatPower(powerGap.need) }}</span>
          <div class="bar"><i :style="{ width: Math.min(100, powerGap.ratio * 100) + '%' }"></i></div>
        </button>
        <button class="btn btn-primary challenge" data-testid="campaign-challenge" data-guide-anchor="campaign-challenge"
          :disabled="store.offline || !!loading" :aria-busy="loading === 'battle'" @click="perform('battle')">
          <GameIcon v-if="!store.teamEmpty" name="expedition" :size="19" />
          {{ loading === 'battle' ? '出战中…' : store.teamEmpty ? '先在阵位编队' : '挑战此关' }}
        </button>
      </div>
    </section>

    <ExpeditionTip v-if="!store.challengeReplay" />
    <section class="dungeons" aria-label="资源副本">
      <button v-for="d in dungeons" :key="d.kind" class="dungeon" :class="d.kind"
        :data-testid="'dungeon-entry-' + d.kind" @click="gotoDungeon(d.kind)">
        <img :src="d.icon" alt="" width="42" height="42" />
        <b>{{ DUNGEON_LABELS[d.kind] }}</b>
        <span class="tiny">{{ d.reward }}</span>
        <span v-if="d.kind === 'relic' && recommendRelic(store.save)" class="recommend">推荐</span>
      </button>
    </section>

    <section class="panel supply">
      <div class="panel-title">
        <h2><GameIcon name="gift" :size="18" /><span>挂机补给</span></h2>
        <span class="muted enabled">已开启 {{ enabledCount }}/{{ channels.length }}</span>
        <button data-testid="idle-detail-open" @click="idleSheet = true">详情 <GameIcon name="next" :size="14" /></button>
      </div>
      <button v-for="ch in channels" :key="ch.kind" class="chan-row" :title="ch.targetName ?? ch.hint ?? ''"
        :data-testid="'idle-channel-' + ch.kind" :data-enabled="ch.enabled ? 'true' : 'false'" @click="gotoChannel(ch.kind)">
        <span class="chan-dot" :class="{ on: ch.enabled }"></span>
        <span class="chan-left">
          <b>{{ IDLE_CHANNEL_LABELS[ch.kind] }}</b>
          <span class="tiny muted">{{ ch.targetName ?? '去设置' }}</span>
        </span>
        <span class="chan-right">
          <span v-if="!ch.enabled">未开启</span>
          <span v-else class="sr-only">已开启</span>
          <span :class="{ 'sr-only': !ch.enabled }"><span class="sr-only">可结算 </span><b>{{ ch.rolls }}</b> 次</span>
          <GameIcon class="chan-arrow" :data-testid="'idle-channel-' + ch.kind + '-pick'" name="next" :size="13" />
        </span>
      </button>
      <button class="btn btn-block collect" data-testid="idle-claim-all" :disabled="store.offline || !!loading"
        :aria-busy="loading === 'claim'" @click="perform('claim')">
        {{ loading === 'claim' ? '正在领取…' : '全部领取（' + totalRolls + ' 次）' }}
      </button>
      <div class="tiny muted quota">遗物今日额度 {{ relicQuotaLeftNow }} 件 · 手动挑战不受额度限制</div>
    </section>

    <dialog ref="guidance" class="dialog guidance" aria-label="队伍战力与成长建议">
      <div class="panel-title">队伍战力<button class="btn btn-sm" @click="guidance?.close()">关闭</button></div>
      <div class="row-between">当前 {{ Math.floor(powerGap.have).toLocaleString('zh-CN') }} <span>推荐 {{ Math.ceil(powerGap.need).toLocaleString('zh-CN') }}</span></div>
      <p v-if="powerGap.enough">已达到推荐战力，可以继续挑战。</p>
      <p v-else-if="powerGap.empty">先把队员放入阵位，再回来挑战。</p>
      <p v-else>还差 {{ Math.ceil(powerGap.need - powerGap.have).toLocaleString('zh-CN') }} 战力。{{ teamCount < TEAM_SIZE ? '有空缺阵位，优先补齐队伍。' : '可在营地训练出战队员，或调整阵位激活羁绊。' }}</p>
      <div class="grid-2">
        <button class="btn" @click="router.push('/temple')">前往营地</button>
        <button class="btn btn-primary" @click="router.push('/formation')">调整阵位</button>
      </div>
    </dialog>

    <!-- 挂机通道明细（底部抽屉：不跳页、不加页面深度） -->
    <div v-if="idleSheet" class="sheet-mask" @click.self="idleSheet = false">
      <div class="sheet" data-testid="idle-detail">
        <div class="panel-title">
          <span>补给通道</span>
          <button class="btn btn-sm btn-ghost" data-testid="idle-detail-close" @click="idleSheet = false">关闭</button>
        </div>

        <div
          v-for="ch in channels"
          :key="ch.kind"
          class="chan-detail"
          :data-testid="`idle-detail-${ch.kind}`"
        >
          <div class="row-between">
            <b class="tiny">{{ IDLE_CHANNEL_LABELS[ch.kind] }}</b>
            <span class="tag" :class="ch.enabled ? 'tag-sr' : ''">{{ ch.enabled ? '已开启' : '未开启' }}</span>
          </div>
          <div class="tiny" style="margin-top: 4px">{{ ch.targetName ?? '未设置目标' }}</div>
          <div class="tiny muted" style="margin-top: 2px">
            可结算 {{ ch.rolls }} 次 · 每次产出 {{ ch.perRoll }}
          </div>
          <div v-if="ch.kind === 'relic'" class="tiny muted" style="margin-top: 2px">
            今日剩余额度 {{ relicQuotaLeftNow }} 件 · 手动挑战不受额度限制
          </div>
          <div v-if="ch.hint" class="tiny warn-text" style="margin-top: 2px">{{ ch.hint }}</div>
          <button
            class="btn btn-sm btn-ghost btn-block"
            style="margin-top: 6px"
            :data-testid="`idle-detail-${ch.kind}-pick`"
            @click="gotoChannel(ch.kind)"
          >
            {{ ch.enabled ? '更换目标' : '去设置' }}
          </button>
        </div>

        <p class="tiny muted" style="margin: 8px 0 0">
          挂机<b>不跑战斗</b>：按掉落表逐次掷奖直接入库，只挂已通关的内容，永不卡关。
        </p>
      </div>
    </div>

    <!-- 关卡详情弹窗 -->
    <StageDetailModal v-if="detailStageId !== null" :stage-id="detailStageId" @close="detailStageId = null" />
  </div>
</template>

<style scoped src="../styles/expedition.css"></style>
