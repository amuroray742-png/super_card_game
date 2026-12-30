<script setup lang="ts">
/**
 * 每日：七天签到，加今日任务和本周目标。
 *
 * 条目、进度和奖励都取 core，界面不判断完成与否。
 */
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { CAMP_ART, resourceIconPath, type ResourceIconKey } from '../../core/config/art.ts'
import { DAILY } from '../../core/config/economy.ts'
import type { TaskPeriod } from '../../core/config/tasks.ts'
import { taskViews, type TaskView } from '../../core/systems/tasks.ts'
import { dayIndex } from '../../core/time.ts'
import GameIcon from '../components/GameIcon.vue'
import { formatNumber } from '../utils/format'
import { rewardLines, rewardText } from '../utils/reward-text'
import { useGuideModule } from '../utils/useGuideModule'

const store = useGameStore()
const router = useRouter()

useGuideModule('daily_signin')
useGuideModule('daily_tasks')

// ─────────────────────────── 签到 ───────────────────────────

/** 与服务端同一口径：北京时间 */
const today = computed(() => dayIndex(store.now()))
const signedToday = computed(() => store.save.daily.lastSignInDay === today.value)
/** 本轮已签的天数。昨天没签就从头算，签满一轮也从头算。 */
const signedDays = computed(() => {
  const { signInStreak, lastSignInDay } = store.save.daily
  if (signedToday.value) return signInStreak
  return lastSignInDay === today.value - 1 ? signInStreak % DAILY.SIGN_IN_CYCLE : 0
})

const picked = ref<number | null>(null)
/** 正在看哪天的奖励，默认是今天那份 */
const shownDay = computed(() => picked.value ?? (signedToday.value ? signedDays.value - 1 : signedDays.value))
const shownRewards = computed(() => rewardLines(DAILY.SIGN_IN_REWARDS[shownDay.value]))

async function signIn() {
  picked.value = null
  const reward = await store.signInDaily()
  if (reward) store.notify(`签到成功：${rewardText(reward)}`, 'ok')
}

// ─────────────────────────── 任务 ───────────────────────────

const lists = computed(() => ({
  daily: taskViews(store.save.daily, store.now(), 'daily'),
  weekly: taskViews(store.save.daily, store.now(), 'weekly'),
}))
const claimable = (view: TaskView) => view.completed && !view.claimed
const firstClaimable = computed(() => [...lists.value.daily, ...lists.value.weekly].find(claimable)?.def.id)

// 只有本周目标可领时，直接停在本周
const period = ref<TaskPeriod>(!lists.value.daily.some(claimable) && lists.value.weekly.some(claimable) ? 'weekly' : 'daily')
const PERIODS: { id: TaskPeriod; name: string }[] = [
  { id: 'daily', name: '今日任务' },
  { id: 'weekly', name: '本周目标' },
]

const taskRewards = (view: TaskView) => {
  const { small, large } = view.def.rewards.expBooks ?? {}
  return rewardLines({ items: { ...(small && { expBookSmall: small }), ...(large && { expBookLarge: large }) } })
}

async function claim(view: TaskView) {
  const reward = await store.claimTask(view.def.id)
  if (reward) store.notify(`已领取：${rewardText(reward)}`, 'ok')
}
</script>

<template>
  <div class="daily page">
    <div class="art" :style="{ backgroundImage: `url(${CAMP_ART})` }"></div>

    <section class="sign">
      <h1>每日签到</h1>
      <div class="days">
        <button
          v-for="(reward, i) in DAILY.SIGN_IN_REWARDS"
          :key="i"
          :class="{ signed: i < signedDays, next: i === signedDays && !signedToday }"
          :aria-pressed="i === shownDay"
          :aria-label="`第 ${i + 1} 天`"
          @click="picked = i"
        >
          <img :src="resourceIconPath('crystals')" alt="" width="30" height="30" />
          <b>{{ reward.crystals }}</b>
          <GameIcon v-if="i < signedDays" name="check" :size="16" role="img" aria-label="已签" />
          <span v-else>第{{ i + 1 }}天</span>
        </button>
      </div>
      <div class="sign-foot">
        <div class="gifts" data-testid="signin-rewards">
          <span v-for="line in shownRewards" :key="line.key">
            <img :src="resourceIconPath(line.iconKey as ResourceIconKey)" :alt="line.label" width="28" height="28" />
            {{ formatNumber(line.value) }}
          </span>
        </div>
        <button
          class="btn"
          :class="{ 'btn-primary': !signedToday }"
          data-testid="daily-signin"
          data-guide-anchor="daily-signin"
          :disabled="signedToday || store.offline"
          @click="signIn"
        >
          {{ signedToday ? '已签到' : '签到' }}
        </button>
      </div>
    </section>

    <nav class="periods" aria-label="任务">
      <button
        v-for="p in PERIODS"
        :key="p.id"
        :aria-pressed="p.id === period"
        :data-testid="`daily-period-${p.id}`"
        @click="period = p.id"
      >
        {{ p.name }}
        <i v-if="p.id !== period && lists[p.id].some(claimable)" class="alert-dot" aria-label="有奖励可领"></i>
      </button>
    </nav>

    <article
      v-for="view in lists[period]"
      :key="view.def.id"
      class="task"
      :class="{ claimed: view.claimed }"
      :data-testid="`task-${view.def.id}`"
    >
      <div class="what">
        <b>{{ view.def.title }}</b>
        <div class="meter">
          <div class="bar"><i :style="{ width: `${Math.min(100, (view.progress / view.def.target) * 100)}%` }"></i></div>
          <span>{{ view.progress }} / {{ view.def.target }}</span>
        </div>
      </div>
      <div class="books">
        <span v-for="line in taskRewards(view)" :key="line.key">
          <img :src="resourceIconPath(line.iconKey as ResourceIconKey)" :alt="line.label" width="30" height="30" />
          <em>{{ line.value }}</em>
        </span>
      </div>
      <button
        v-if="view.completed || !view.def.route"
        class="btn"
        :class="{ 'btn-primary': signedToday && view.def.id === firstClaimable, ready: claimable(view) }"
        :data-testid="`task-claim-${view.def.id}`"
        :data-guide-anchor="view.def.id === firstClaimable ? 'task-claim' : undefined"
        :disabled="!claimable(view)"
        @click="claim(view)"
      >
        {{ view.claimed ? '已领取' : '领取' }}
      </button>
      <button v-else class="btn" :data-testid="`task-go-${view.def.id}`" @click="router.push({ name: view.def.route })">
        前往
      </button>
    </article>
  </div>
</template>

<style scoped src="../styles/daily.css"></style>
