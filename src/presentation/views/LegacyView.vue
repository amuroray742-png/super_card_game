<script setup lang="ts">
/**
 * 传承：圣杯重启（永久加成）、兑换码，以及竞技场 / 图鉴 / 天梯入口。
 * 重整条件与收益全部取自 core 的 previewRebirth，组件只做展示与确认。
 */
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import GuideAckButton from '../components/GuideAckButton.vue'
import { REBIRTH, REDEEM_CODES } from '../../core/config/economy.ts'
import { tierForPoints } from '../../core/systems/arena.ts'
import { formatRate } from '../utils/format'
import { useGuideModule } from '../utils/useGuideModule'
import { useGuideRestriction } from '../utils/useGuideRestriction'

const store = useGameStore()
const router = useRouter()

/**
 * ⚠ **传承页承载「队伍重整」这条模块教学**（细化稿 §6.4 第 18 条）。
 *
 * ⚠ **教学是只读的**：只教「重整会重置什么、保留什么、能换来什么」，
 *   **不重置存档**（真正重整走 `rebirth.do`，那条动作在教学未完成时被挡住）。
 */
useGuideModule('rebirth')

/**
 * ⚠ **实际重整**在教学未完成时被挡住（细化稿 §6.4 第 18 条）。
 * ⚠ 服务端动作 `rebirth.do` 也一并被 core 拒收（`isActionRestricted`）。
 */
const rebirthLock = useGuideRestriction('rebirth.confirm')

const preview = computed(() => store.rebirthPreview)

/** 我的段位（天梯段位分口径，与竞技场页同一来源） */
const myTier = computed(() => tierForPoints(store.save.arena.tierPoints ?? 0))

/** 重启二次确认 */
const confirmOpen = ref(false)

/** 兑换码 */
const codeInput = ref('')

async function doRebirth() {
  const result = await store.doRebirth()
  confirmOpen.value = false
  if (result) store.notify(`队伍重整完成 · 永久加成 ${formatRate(result.nextPermBoost)}`, 'ok')
}

/** 兑换码：store 目前没有 redeem 动作，先按配置表发放并记录 */
async function redeem() {
  const code = codeInput.value.trim().toUpperCase()
  if (!code) return
  // 兑换码校验与发放由 store 负责（兑换表取自 core 配置）
  if (await store.redeemCode(code)) {
    codeInput.value = ''
  }
}
</script>

<template>
  <div class="page">
    <div class="page-title">传承</div>

    <!-- 竞技场 / 图鉴 / 天梯入口 -->
    <section class="panel">
      <div class="panel-title">
        <span>玩法入口</span>
        <span class="tiny muted">竞技场 · 图鉴 · 天梯</span>
      </div>
      <button class="btn btn-sm btn-block" data-testid="arena-entry" @click="router.push('/arena')">
        竞技场 · 镜像试炼<span class="tiny muted" style="margin-left: 6px">{{ myTier }}</span>
      </button>
      <button
        class="btn btn-sm btn-block"
        style="margin-top: 6px"
        data-testid="ladder-entry"
        @click="router.push('/ladder')"
      >
        演武场 · 三队天梯<span class="tiny muted" style="margin-left: 6px">{{ myTier }}</span>
      </button>
      <button class="btn btn-sm btn-block" style="margin-top: 6px" data-testid="codex-entry" @click="router.push('/codex')">
        图鉴 · 队员与遗物
      </button>
    </section>

    <!-- 重启概览 -->
    <section class="panel">
      <div class="panel-title">
        <span>队伍重整</span>
        <span class="tag" :class="preview.eligible ? 'tag-sr' : ''">
          {{ preview.eligible ? '条件达成' : '条件未达成' }}
        </span>
      </div>

      <div class="boost-box">
        <div class="row-between tiny">
          <span class="muted">当前永久加成</span>
          <b>{{ formatRate(preview.currentPermBoost) }}</b>
        </div>
        <div class="row-between tiny">
          <span class="muted">重整后加成</span>
          <b class="gold">{{ formatRate(preview.nextPermBoost) }}</b>
        </div>
        <div class="row-between tiny">
          <span class="muted">本次获得</span>
          <b>{{ formatRate(preview.gainedPermBoost) }}</b>
        </div>
        <div class="row-between tiny">
          <span class="muted">距上限还差</span>
          <b>{{ formatRate(preview.permBoostCapRemaining) }}</b>
        </div>
        <div class="bar" style="margin-top: 8px">
          <i :style="{ width: `${Math.min(100, (preview.nextPermBoost / REBIRTH.PERM_BOOST_CAP) * 100)}%` }"></i>
        </div>
        <div class="tiny muted" style="margin-top: 5px">
          永久加成上限 {{ formatRate(REBIRTH.PERM_BOOST_CAP) }} · 已重整 {{ store.save.player.rebirthCount }} 次
        </div>
      </div>

      <div class="row-between tiny" style="margin-top: 10px">
        <span class="muted">将被重置的队员</span>
        <b>{{ preview.resetHeroes }} 名</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">将被保留的队员</span>
        <b>{{ preview.keptHeroes }} 名</b>
      </div>

      <p v-if="!preview.eligible" class="reason">{{ preview.reason }}</p>

      <button
        class="btn btn-primary btn-block"
        style="margin-top: 10px"
        data-testid="legacy-rebirth"
        data-guide-anchor="legacy-rebirth"
        :disabled="!preview.eligible"
        @click="confirmOpen = true"
      >
        开始重整
      </button>
      <p class="tiny muted" style="margin: 8px 0 0">
        重整条件：任一队员达到 {{ REBIRTH.MIN_LEVEL }} 级，且通关第 {{ REBIRTH.MIN_CHAPTER }} 章。
      </p>
    </section>

    <!-- 重启说明 -->
    <section class="panel">
      <div class="panel-title"><span>重整效果</span></div>
      <div class="row-between tiny">
        <span class="muted">重置</span>
        <span>等级 · 经验 · 星级 · 技能等级 · 遗物强化等级 · 未领取的挂机时长</span>
      </div>
      <div class="row-between tiny" style="margin-top: 4px">
        <span class="muted">保留</span>
        <span>已招募队员 · 同名碎片 · 背包道具 · 遗物 · 主线进度 · 图鉴 · 段位</span>
      </div>
      <div class="row-between tiny" style="margin-top: 4px">
        <span class="muted">累计</span>
        <span>每轮 {{ formatRate(REBIRTH.PERM_BOOST_PER_ROUND) }} 永久加成</span>
      </div>
    </section>

    <!-- 兑换码 -->
    <section class="panel">
      <div class="panel-title"><span>兑换码</span></div>
      <div class="row" style="gap: 6px">
        <input v-model="codeInput" class="code-input" placeholder="输入兑换码" />
        <button class="btn btn-sm" @click="redeem">兑换</button>
      </div>
      <div v-if="store.save.codes.length" class="code-list">
        <div v-for="c in store.save.codes" :key="c" class="row-between tiny">
          <span class="muted">{{ c }}</span>
          <span>{{ REDEEM_CODES[c]?.note ?? '已使用' }}</span>
        </div>
      </div>
      <div v-else class="tiny muted" style="margin-top: 8px">尚未使用过兑换码。</div>
    </section>

    <!-- 重启二次确认 -->
    <div v-if="confirmOpen" class="mask" @click.self="confirmOpen = false">
      <div class="dialog">
        <div class="panel-title">重整确认</div>
        <p class="tiny muted" style="margin: 0 0 10px; line-height: 1.8">
          执行后，{{ preview.resetHeroes }} 名队员的<b>等级、经验、星级、技能等级</b>与
          <b>全部遗物的强化等级</b>都会重置，未领取的挂机时长也会清空。永久加成提升至
          {{ formatRate(preview.nextPermBoost) }}。已招募队员、道具和主线进度会保留。
        </p>
        <div class="row" style="gap: 8px">
          <button class="btn btn-sm" style="flex: 1" @click="confirmOpen = false">取消</button>
          <!--
            ⚠ 「队伍重整」教学的确认入口（确认通道 `tutorial.ack`）。
            这是**只读**教学：确认「我已了解说明」就完成，**不重置存档**。
          -->
          <GuideAckButton module-id="rebirth" label="看过了" />
          <button
            class="btn btn-sm btn-primary"
            style="flex: 1"
            data-testid="legacy-rebirth-confirm"
            :class="{ 'is-restricted': rebirthLock.restricted.value }"
            :aria-disabled="rebirthLock.restricted.value ? 'true' : undefined"
            @click="rebirthLock.guard() || doRebirth()"
          >
            确认重整
          </button>
        </div>
        <p v-if="rebirthLock.restricted.value" class="guide-lock-hint">{{ rebirthLock.hint }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.boost-box {
  margin-top: 4px;
  padding: 10px;
  border-radius: 8px;
  background: var(--c-bg-2);
  border: 1px solid var(--c-line);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.gold {
  color: var(--c-gold-2);
}

.reason {
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: #2a2419;
  border: 1px solid var(--c-line-2);
  font-size: 12px;
  color: #e0a06a;
}

.code-input {
  flex: 1;
  min-width: 0;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid var(--c-line);
  background: var(--c-bg-2);
  outline: none;
}

.code-input:focus {
  border-color: var(--c-line-2);
}

.code-list {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--c-line);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
