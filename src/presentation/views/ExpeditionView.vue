<script setup lang="ts">
/**
 * 远征：第一屏只有场景、当前关卡、挑战，以及三个副本和补给的入口。
 *
 * 规则和明细点开再看：战力差距在弹窗里，四条补给通道在底部抽屉里，
 * 关卡列表和路线图是二级页。整页在 360×640 上不滚动（铁律 #68）。
 *
 * 掉落、战力门槛和可领次数都取 core 与服务端，页面不自己推算（铁律 #62）。
 */
import { relicIconPath, resourceIconPath } from '../../core/config/art.ts'
import { FIRST_RELIC_STAGE } from '../../core/systems/dungeons.ts'
import { canFindFirstRelic, recommendRelic } from '../../core/systems/expedition-guide.ts'
import { firstRelicRoute } from '../utils/guide-entry'
import ExpeditionTip from '../components/ExpeditionTip.vue'
import GameIcon from '../components/GameIcon.vue'
import { CAMP_ART, expeditionArt } from '../../core/config/art.ts'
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
/** 首章是横幅，城关在右侧。其余章节是竖图，居中即可 */
const scene = computed(() => {
  const art = expeditionArt(stage.value.id)
  return { backgroundImage: 'url(' + art + ')', backgroundPositionX: art === CAMP_ART ? '90%' : '50%' }
})
const chapterLabel = computed(() => '第' + '一二三四五六七八九十'[chapter.value - 1] + '章')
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
      hint: skillName ? null : `通关${DUNGEON_LABELS.skill}后开启`,
      enabled: skill.target !== null,
    },
    {
      kind: 'enhance',
      targetName: enhanceName,
      rolls: store.idlePending.enhance,
      perRoll: '对应档位的强化石',
      hint: enhanceName ? null : `通关${DUNGEON_LABELS.enhance}后开启`,
      enabled: enhance.target !== null,
    },
    {
      kind: 'relic',
      targetName: relicName,
      rolls: store.idlePending.relic,
      perRoll: '遗物',
      hint: relicName ? null : `通关${DUNGEON_LABELS.relic}后开启`,
      enabled: relic.target !== null,
    },
  ]
})

/** 全部可结算次数（四通道相加） */
const totalRolls = computed(() => channels.value.reduce((sum, c) => sum + c.rolls, 0))

/** 没开的通道数，写在补给条上 */
const closedCount = computed(() => channels.value.filter((c) => !c.enabled).length)

// 有补给可领时才提示去领，避免气泡指着一个领不到东西的按钮。
useGuideModule(computed(() => (totalRolls.value > 0 ? 'main_idle' : '')))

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
  { kind: 'relic', icon: relicIconPath(FIRST_RELIC_STAGE.relicPool![0]!) },
  { kind: 'skill', icon: resourceIconPath('skillMatWater') },
  { kind: 'enhance', icon: resourceIconPath('relicStoneTier1') },
] as const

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
    <div class="art" :style="scene" aria-hidden="true"></div>

    <section class="stage">
      <h1 class="chapter">{{ chapterLabel }}　{{ chapterName }}</h1>
      <nav v-if="openingDone" class="rail" aria-label="远征入口">
        <button data-testid="daily-entry" @click="router.push('/daily')">
          <i><GameIcon name="calendar" /><b v-if="!store.dailyStatus.signedToday" class="alert-dot" data-testid="daily-dot"></b></i>
          <span>签到</span>
        </button>
        <button data-testid="chapter-route-entry" @click="goRouteMap"><i><GameIcon name="map" /></i><span>路线</span></button>
        <button data-testid="stage-stage-list" @click="goStages"><i><GameIcon name="list" /></i><span>关卡</span></button>
      </nav>

      <button class="stage-name" data-testid="stage-detail-open" :aria-label="stage.name + '，查看关卡详情'" @click="detailStageId = stage.id">
        <span class="seal"><i>第</i><i>{{ stage.index }}</i><i>关</i></span>
        <strong><span class="sr-only">{{ chapterName }}·</span>{{ stageName }}</strong>
      </button>
      <div v-if="counter" class="counter" data-testid="stage-counter-tag">{{ counter.name }}流克制首领</div>
      <button class="state" :class="{ low: !powerGap.enough }" data-testid="power-guidance" @click="guidance?.showModal()">
        {{ powerGap.empty ? '还没有编队' : powerGap.enough ? '战力充足' : '还差 ' + formatPower(powerGap.need - powerGap.have) + ' 战力' }}
        <GameIcon name="next" :size="13" />
      </button>
      <button class="btn btn-primary challenge" data-testid="campaign-challenge" data-guide-anchor="campaign-challenge"
        :disabled="store.offline || !!loading" :aria-busy="loading === 'battle'" @click="perform('battle')">
        <GameIcon v-if="!store.teamEmpty" name="expedition" :size="21" />
        {{ loading === 'battle' ? '出战中…' : store.teamEmpty ? '去编队' : '挑战' }}
      </button>
    </section>

    <ExpeditionTip v-if="!store.challengeReplay" />

    <section class="dungeons" aria-label="资源副本">
      <button v-for="d in dungeons" :key="d.kind" class="dungeon" :class="d.kind"
        :data-testid="'dungeon-entry-' + d.kind" @click="gotoDungeon(d.kind)">
        <img :src="d.icon" alt="" width="62" height="62" />
        <b>{{ DUNGEON_LABELS[d.kind] }}</b>
        <span v-if="d.kind === 'relic' && recommendRelic(store.save)" class="recommend">推荐</span>
      </button>
    </section>

    <section class="supply" aria-label="挂机补给">
      <button class="supply-info" data-testid="idle-detail-open" @click="idleSheet = true">
        <GameIcon name="gift" :size="28" />
        <span>
          <b data-testid="idle-total" :data-rolls="totalRolls">
            <template v-if="totalRolls > 0">补给可领 <em>{{ formatNumber(totalRolls) }}</em> 次</template>
            <template v-else>暂无补给</template>
          </b>
          <small>{{ closedCount > 0 ? '还有 ' + closedCount + ' 条可开启' : '查看补给来源' }} ›</small>
        </span>
      </button>
      <button class="btn collect" :class="{ empty: totalRolls === 0 }" data-testid="idle-claim-all" :disabled="store.offline || !!loading"
        :aria-busy="loading === 'claim'" @click="perform('claim')">
        {{ loading === 'claim' ? '领取中…' : '领取' }}
      </button>
    </section>

    <dialog ref="guidance" class="dialog guidance" aria-label="队伍战力与成长建议">
      <div class="panel-title">队伍战力<button class="btn btn-sm" @click="guidance?.close()">关闭</button></div>
      <div class="row-between">当前 {{ Math.floor(powerGap.have).toLocaleString('zh-CN') }} <span>推荐 {{ Math.ceil(powerGap.need).toLocaleString('zh-CN') }}</span></div>
      <p v-if="powerGap.enough">已达到推荐战力，可以继续挑战。</p>
      <p v-else-if="powerGap.empty">先把队员放入阵位，再回来挑战。</p>
      <p v-else>还差 {{ Math.ceil(powerGap.need - powerGap.have).toLocaleString('zh-CN') }} 战力。{{ teamCount < TEAM_SIZE ? '有空缺阵位，优先补齐队伍。' : '可以训练出战队员，或调整阵位激活羁绊。' }}</p>
      <div class="grid-2">
        <button class="btn" @click="router.push('/temple')">训练队员</button>
        <button class="btn btn-primary" @click="router.push('/formation')">调整阵位</button>
      </div>
    </dialog>

    <!-- 四条补给通道：目标、次数和去处 -->
    <div v-if="idleSheet" class="sheet-mask" @click.self="idleSheet = false">
      <div class="sheet" data-testid="idle-detail">
        <div class="panel-title">
          <span>挂机补给</span>
          <button class="btn btn-sm btn-ghost" data-testid="idle-detail-close" @click="idleSheet = false">关闭</button>
        </div>
        <button v-for="ch in channels" :key="ch.kind" class="chan-row" :data-testid="'idle-channel-' + ch.kind"
          :data-enabled="ch.enabled ? 'true' : 'false'" @click="gotoChannel(ch.kind)">
          <span class="chan-dot" :class="{ on: ch.enabled }"></span>
          <span class="chan-name">
            <b>{{ IDLE_CHANNEL_LABELS[ch.kind] }}<i class="muted">{{ ch.perRoll }}</i></b>
            <span class="muted">{{ ch.hint ?? ch.targetName ?? '还没选目标' }}</span>
          </span>
          <span class="chan-right">
            <span v-if="ch.enabled" :data-rolls="ch.rolls"><b>{{ formatNumber(ch.rolls) }}</b> 次</span>
            <span v-else>去开启</span>
            <GameIcon class="chan-arrow" name="next" :size="13" />
          </span>
        </button>
        <p v-if="store.save.idle.channels.relic.target" class="muted chan-note" data-testid="idle-quota">今天还能补给 {{ relicQuotaLeftNow }} 件遗物，手动挑战不限。</p>
      </div>
    </div>

    <!-- 关卡详情弹窗 -->
    <StageDetailModal v-if="detailStageId !== null" :stage-id="detailStageId" @close="detailStageId = null" />
  </div>
</template>

<style scoped src="../styles/expedition.css"></style>
