<script setup lang="ts">
/**
 * 竞技场：归一化对战。
 * 快照、段位与对局结果均来自 core；产出隔离文案为合规硬要求。
 */
import { resourceName } from '../../core/config/resources.ts'
import { computed, ref, nextTick, shallowRef } from 'vue'
import DuelReplay from '../components/DuelReplay.vue'
import DuelMvp from '../components/DuelMvp.vue'
import TeamBondSheet from '../components/TeamBondSheet.vue'
import { unlockBattleSound } from '../utils/battle-sound'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { tierForPoints } from '../../core/systems/arena.ts'
import { ARENA_CAPS } from '../../core/config/economy.ts'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { RELIC_SETS } from '../../core/systems/relic.ts'
import { formatNumber } from '../utils/format'
import { arenaBondProgressList, nearestBond } from '../utils/team-view.ts'
import { useGuideModule } from '../utils/useGuideModule'
import { useGuideRestriction } from '../utils/useGuideRestriction'
import type { ArenaMatch } from '../../core/model/types.ts'

const store = useGameStore()
const router = useRouter()

/**
 * ⚠ **竞技场承载「镜像试炼」这条模块教学**（细化稿 §6.4 第 16 条）。
 *
 * ⚠ 教学**不改变竞技结算口径**，也不额外扣分 —— 只提示「用自己阵容的快照当对手」。
 */
useGuideModule('arena_mirror')

/**
 * ⚠ **额外对局**在教学未完成时被挡住（细化稿 §6.4 第 16 条：只开放首场引导对局）。
 *
 * ⚠ **首场引导对局本身不受限**：`arena.settle` 才是这条教学的动作，
 *   把挑战按钮锁了就是死路（铁律 #22）。
 * ⇒ 这里只在「已经出过一场结果、而教学还没落库」时挡住下一次对局。
 */
const extraChallengeLock = useGuideRestriction('arena.challenge.extra')

const arena = computed(() => store.save.arena)
const loadout = computed(() => store.arenaLoadout)
const hash = computed(() => store.arenaHash)

/** 当前段位 */
const tier = computed(() => tierForPoints(arena.value.tierPoints))

/** 铭文槽位（上限由 core 配置决定） */
const runeSlots = computed(() => loadout.value.runes.length)

/** 当前阵容的竞技羁绊：已激活的直接列出，未激活的只提最近一条，其余进抽屉 */
const bonds = computed(() => arenaBondProgressList(store.arenaBondStates))
const activeBonds = computed(() => bonds.value.filter((b) => b.active))
const nearest = computed(() => nearestBond(bonds.value))
const bondOpen = ref(false)

/** 对战结果 */
const match = shallowRef<ArenaMatch | null>(null)
const playing = ref(false)
const summary = ref<HTMLElement>()
function reveal() {
  playing.value = false
  nextTick(() => summary.value?.scrollIntoView({block:'nearest'}))
}
function replay() {
  unlockBattleSound(store.save.settings)
  playing.value = true
}

/**
 * **这一局到底该不该被挡**。
 *
 * ⚠ **首场引导对局不受限**：`arena.settled` 才是这条教学的完成动作，
 *   把挑战按钮锁了就是**死路**（铁律 #22：任何限制不得让玩家发不出完成教学的动作）。
 * ⇒ 只有「**已经出过一场结果**、而教学还没落库」时才挡下一次对局。
 *
 * ⚠ **置灰显示与拦截必须用同一个条件**：
 *   历史上这里显示层写着 `restricted && match !== null`，
 *   拦截层却是**无条件** `guard()` ⇒ 教学把自己的完成动作挡住了（首场对局点不动）。
 *
 * ⚠⚠ **ref 在 script 里不会自动解包**：`match` 是 `ref`，
 *   在 computed 里写 `match !== null` **恒为真**（对象 ≠ null）
 *   ⇒ 首场对局也会被误判成「额外对局」⇒ 必须写 `match.value !== null`。
 */
const extraChallengeBlocked = computed(
  () => extraChallengeLock.restricted.value && match.value !== null,
)

/**
 * 发起挑战中（防连点）。
 *
 * ⚠ 这是**界面层**的第二道防线；真正的保证在服务端
 *   （同一个挑战号只结算一次，见 `core/systems/actions.ts` 的 `actionArenaSettle`）。
 */
const challenging = ref(false)

/**
 * **双方同归于尽**（竞技「同时结算」下可能出现）。
 *
 * ⚠ 竞技用同时结算：伤害在本回合内立即生效，死亡延后到回合末统一判定
 *   ⇒ 双方可能在同一回合被清空，胜负按「本局累计伤害」判定。
 *   界面必须把这条规则写出来，否则会出现「胜利 · 我方存活 0/6」这种
 *   看起来自相矛盾的回显（铁律 #27：规则要在玩家眼前）。
 */
const mutualWipe = computed(() => {
  const m = match.value
  if (!m) return false
  const alive = (side: 'ally' | 'enemy') =>
    m.result.roster.filter((u) => u.side === side && (m.result.hpById[u.id] ?? 0) > 0).length
  return alive('ally') === 0 && alive('enemy') === 0
})

/** 判定方式（写给玩家看的规则说明） */
const verdictText = computed(() => {
  if (mutualWipe.value) return '同归于尽 · 按累计伤害判定'
  if (match.value?.tiebreak === 'hp-ratio') return '回合用尽 · 按剩余血量判定'
  return ''
})

async function runMatch() {
  if (challenging.value || playing.value) return
  if (store.teamEmpty) {
    store.notify('请先在阵位中编队', 'warn')
    return
  }
  // 对局与结算由服务端一次完成（原子），这里拿回结果回显
  challenging.value = true
  unlockBattleSound(store.save.settings)
  try {
    const result = await store.runArenaMatch()
    if (!result) return
    await store.settleArena(result)
    match.value = result
    if (store.arenaReplayed) {
      // ⚠ 幂等命中：同一场挑战的重放，**没有**重复计分（铁律 #27：写给玩家看）
      store.notify('该挑战已结算过 · 未重复计分', 'info')
      reveal()
      return
    }
    if (result.result.log.length && !store.save.settings.skipAnim) playing.value = true
    else reveal()
  } finally {
    challenging.value = false
  }
}

function heroName(id: string | null): string {
  if (!id) return '空'
  return HERO_INDEX.get(id)?.name ?? id
}

/**
 * **点「发起挑战」**。
 *
 * ⚠ **首场引导对局不受限**（铁律 #22）：这条教学的完成动作就是这场对局，
 *   在这里挡住它 ⇒ 教学永远完不成（死路）。
 */
function onChallenge(): void {
  if (extraChallengeBlocked.value) {
    extraChallengeLock.guard()
    return
  }
  void runMatch()
}

function setName(ids: (string | null)[] | undefined): string {
  const counts = new Map<string, number>()
  for (const id of ids ?? []) {
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return [...counts].map(([id, count]) => `${RELIC_SETS.get(id)?.name ?? id} ${count}件`).join(' / ') || '—'
}
</script>

<template>
  <div class="page">
    <div class="page-title">竞技场</div>

    <!-- 隔离说明 -->
    <section class="panel notice">
      <div class="panel-title"><span>竞技归一化</span></div>
      <p class="tiny" style="margin: 0; line-height: 1.8; color: var(--c-text-dim)">
        竞技场内的单位属性按定位模板重置，等级、遗物强化等级、遗物随机词条、印记与永久加成均不参与计算。
        星级被动、羁绊与遗物套装效果按固定系数计入，仅保留策略维度。
      </p>
      <p class="tiny warn-text" style="margin: 8px 0 0; line-height: 1.8">
        竞技场<b>不提供银两、经验、强化石、{{ resourceName('crystals') }}</b>，产出不会回流主线养成经济。
      </p>
      <p class="tiny muted" style="margin: 8px 0 0; line-height: 1.8">
        {{ ARENA_CAPS.MAX_ROUNDS }} 回合仍未分胜负时，按<b>双方剩余血量比例</b>判定（血量比例高的一方获胜）。
      </p>
    </section>

    <!-- 我的段位 -->
    <section class="panel">
      <div class="panel-title">
        <span>我的竞技数据</span>
        <button class="btn btn-sm btn-ghost" @click="router.push('/arena/rank')">天梯 ›</button>
      </div>
      <div class="grid-3">
        <div class="metric">
          <div class="tiny muted">天梯段位</div>
          <div class="metric-num gold">{{ tier }}</div>
        </div>
        <div class="metric">
          <div class="tiny muted">竞技等级</div>
          <div class="metric-num">{{ arena.arenaLevel }}</div>
        </div>
        <div class="metric">
          <div class="tiny muted">勋章</div>
          <div class="metric-num">{{ formatNumber(arena.medals) }}</div>
        </div>
      </div>
      <div class="row-between tiny" style="margin-top: 10px">
        <span class="muted">天梯段位分</span>
        <b>{{ formatNumber(arena.tierPoints) }}</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">对战分</span>
        <b>{{ formatNumber(arena.pvpPoints) }}</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">竞技材料</span>
        <b>{{ formatNumber(arena.arenaMaterials ?? 0) }}</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">战术铭文</span>
        <b>{{ runeSlots }} / 3</b>
      </div>
      <button
        class="btn btn-block"
        style="margin-top: 10px"
        data-testid="arena-goto-ladder"
        @click="router.push('/ladder')"
      >
        前往演武场（三队天梯 · PVE 完整数值）›
      </button>
    </section>

    <!-- 阵容快照 -->
    <section class="panel">
      <div class="panel-title">
        <span>阵容快照</span>
        <span class="tiny muted">指纹 {{ hash }}</span>
      </div>
      <div v-if="store.teamEmpty" class="empty">尚未编队，无法进入竞技</div>
      <div v-else>
        <div v-for="(id, i) in loadout.heroes" :key="i" class="row-between tiny snap-row">
          <span>{{ i + 1 }}. {{ heroName(id) }}</span>
          <span class="muted">
            {{ loadout.stars[i] }}★ · 技能 {{ loadout.skills[i]?.join('/') }} · 套装 {{ setName(loadout.relicSets[i]) }}
          </span>
        </div>
        <div class="arena-bonds" data-testid="arena-bonds">
          <div class="row-between">
            <b>羁绊 · 已激活 {{ activeBonds.length }} / {{ bonds.length }}</b>
            <button class="chip-sm" data-testid="arena-bond-open" @click="bondOpen = true">全部羁绊 ›</button>
          </div>
          <div v-for="b in activeBonds" :key="b.id" class="tiny" data-testid="arena-bond-active">
            <span class="tag tag-sr">{{ b.name }}</span> {{ b.effects.join('，') }}
          </div>
          <div v-if="nearest" class="tiny muted" data-testid="arena-bond-nearest">
            离激活最近：<b class="gold">{{ nearest.name }}</b> · {{ nearest.missingText }}
          </div>
        </div>
        <p class="tiny muted" style="margin: 8px 0 0">匹配后快照即冻结，换阵需重新发起挑战。</p>
      </div>
    </section>

    <!-- 挑战 -->
    <section class="panel">
      <div class="panel-title"><span>挑战</span></div>
      <button
        class="btn btn-primary btn-block"
        data-testid="arena-challenge"
        :class="{ 'is-restricted': extraChallengeBlocked }"
        :aria-disabled="extraChallengeBlocked ? 'true' : undefined"
        :disabled="challenging || store.teamEmpty"
        @click="onChallenge"
      >
        {{ challenging ? '对局中…' : '发起挑战' }}
      </button>
      <p
        v-if="extraChallengeBlocked"
        class="guide-lock-hint"
      >
        {{ extraChallengeLock.hint }}
      </p>
      <p class="tiny muted" style="margin: 8px 0 0">
        同一场挑战只结算一次：断网重试或重复点击不会重复计分。
      </p>
    </section>

    <!-- 对战结果 -->
    <DuelReplay v-if="playing && match" field="arena" :rounds="[{ index: 0, result: match.result }]" @done="reveal" />
    <section v-else-if="match" ref="summary" class="panel" data-testid="arena-result">
      <div class="panel-title">
        <span>对战结果</span>
        <span class="tag" :class="match.result.win ? 'tag-sr' : ''">
          {{ match.result.win ? '胜利' : '失败' }}
        </span>
      </div>
      <DuelMvp :battle="match.result" />
      <div class="row-between tiny">
        <span class="muted">对手</span>
        <b>{{ match.opponentName }}</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">回合数</span>
        <b>{{ match.result.rounds }}</b>
      </div>
      <div v-if="verdictText" class="row-between tiny">
        <span class="muted">判定方式</span>
        <b>{{ verdictText }}</b>
      </div>
      <!-- ⚠ 幂等命中时必须写出来（铁律 #27）：同一场挑战的重放，对战分**没有**再涨 -->
      <div v-if="store.arenaReplayed" class="row-between tiny">
        <span class="muted">结算状态</span>
        <b class="warn-text">已结算过 · 未重复计分</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">我方存活</span>
        <b>{{ match.result.survivors.length }} / {{ match.result.roster.filter(u => u.side === 'ally').length }}</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">对手人数</span>
        <b>{{ match.opponentLoadout.heroes.filter(Boolean).length }}</b>
      </div>
      <div v-if="!store.arenaReplayed" class="row-between tiny">
        <span class="muted">本场对战分</span>
        <b :class="match.pointsDelta >= 0 ? 'ok-text' : 'warn-text'">
          {{ match.pointsDelta >= 0 ? '+' : '' }}{{ match.pointsDelta }}
        </b>
      </div>
      <button v-if="match.result.log.length" class="btn btn-block" data-testid="arena-replay" @click="replay">重播本场</button>
    </section>

    <TeamBondSheet v-if="bondOpen" arena @close="bondOpen = false" />
  </div>
</template>

<style scoped>
.notice {
  border-color: #6b5a2c;
}

.metric {
  padding: 8px;
  border-radius: 8px;
  background: var(--c-bg-2);
  border: 1px solid var(--c-line);
  text-align: center;
}

.metric-num {
  font-size: 18px;
  font-weight: 700;
  margin-top: 2px;
}

.gold {
  color: var(--c-gold-2);
}

.ok-text {
  color: var(--c-green);
}

.warn-text {
  color: #e0a06a;
}

.snap-row {
  padding: 5px 0;
  border-bottom: 1px solid var(--c-line);
}

.snap-row:last-child {
  border-bottom: none;
}

.arena-bonds {
  display: grid;
  gap: 6px;
  margin-top: 10px;
}
</style>
