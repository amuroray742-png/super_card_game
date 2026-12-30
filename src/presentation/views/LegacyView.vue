<script setup lang="ts">
/**
 * 传承：竞技场、演武场和图鉴的入口，加队伍重整和兑换码。
 * 重整的条件和加成取 core 的 `previewRebirth`，会清掉什么写在确认框里。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { GATE_ART, portraitPath } from '../../core/config/art.ts'
import { getHero } from '../../core/config/heroes/index.ts'
import GameIcon from '../components/GameIcon.vue'
import { formatNumber } from '../utils/format'
import { formatRate } from '../utils/reward-text'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import { useGuideModule } from '../utils/useGuideModule'
import { useGuideRestriction } from '../utils/useGuideRestriction'

const store = useGameStore()
const router = useRouter()

useGuideModule('rebirth')
const rebirthLock = useGuideRestriction('rebirth.do')

const preview = computed(() => store.rebirthPreview)

/** 图鉴封面用稀有度最高的四名队员 */
const RANK = { SSR: 0, SR: 1, R: 2, N: 3 }
const owned = computed(() => Object.keys(store.save.heroes))
const covers = computed(() =>
  owned.value.map(getHero).sort((a, b) => RANK[a.rarity] - RANK[b.rarity]).slice(0, 4),
)

const confirmOpen = ref(false)
async function doRebirth() {
  const result = await store.doRebirth()
  confirmOpen.value = false
  if (result) store.notify(`重整完成，永久加成 ${formatRate(result.nextPermBoost)}`, 'ok')
}

/** 兑换码的校验与发放都在服务端，客户端没有码表 */
const codeOpen = ref(false)
const codeInput = ref('')
async function redeem() {
  const code = codeInput.value.trim().toUpperCase()
  if (code && (await store.redeemCode(code))) codeInput.value = ''
}
watch(codeOpen, (open) => (open ? lockBodyScroll() : unlockBodyScroll()))
onBeforeUnmount(() => { if (codeOpen.value) unlockBodyScroll() })
</script>

<template>
  <div class="legacy page">
    <h1 class="sr-only">传承</h1>

    <button class="gate" data-testid="arena-entry" :style="{ backgroundImage: `url(${GATE_ART.arena})` }" @click="router.push('/arena')">
      <b>竞技场</b>
      <span>对战分 {{ formatNumber(store.save.arena.pvpPoints) }}</span>
    </button>
    <button class="gate" data-testid="ladder-entry" :style="{ backgroundImage: `url(${GATE_ART.ladder})` }" @click="router.push('/ladder')">
      <b>演武场</b>
      <span>{{ store.ladderTier }}段位</span>
    </button>
    <button class="gate codex" data-testid="codex-entry" @click="router.push('/codex')">
      <b>图鉴</b>
      <span>已收集 {{ owned.length }} 名队员</span>
      <i aria-hidden="true">
        <img v-for="hero in covers" :key="hero.id" :src="portraitPath(hero.id)" alt="" :data-rarity="hero.rarity" />
      </i>
    </button>

    <section class="rebirth">
      <div>
        <h2>队伍重整</h2>
        <p v-if="preview.gainedPermBoost > 0" class="boost">
          永久加成 <b>{{ formatRate(preview.currentPermBoost) }} → {{ formatRate(preview.nextPermBoost) }}</b>
        </p>
        <p v-else class="boost">永久加成 <b>{{ formatRate(preview.currentPermBoost) }}</b>，已到上限</p>
      </div>
      <button
        class="btn"
        :class="{ 'btn-primary': preview.eligible }"
        data-testid="legacy-rebirth"
        data-guide-anchor="legacy-rebirth"
        :disabled="!preview.eligible"
        @click="confirmOpen = true"
      >
        重整
      </button>
      <p v-if="!preview.eligible" class="reason">{{ preview.reason }}</p>
    </section>

    <button class="code-entry" data-testid="code-open" @click="codeOpen = true">
      兑换码 <GameIcon name="next" :size="16" />
    </button>

    <div v-if="codeOpen" class="sheet-mask" @click.self="codeOpen = false">
      <form class="sheet" data-testid="code-sheet" @submit.prevent="redeem">
        <div class="panel-title">
          <span>兑换码</span>
          <button type="button" class="btn btn-sm btn-ghost" @click="codeOpen = false">关闭</button>
        </div>
        <div class="code-row">
          <input v-model="codeInput" aria-label="兑换码" placeholder="输入兑换码" autocomplete="off" />
          <button class="btn btn-primary" :disabled="!codeInput.trim()">兑换</button>
        </div>
        <p v-if="store.save.codes.length" class="used">已使用：{{ store.save.codes.join('、') }}</p>
      </form>
    </div>

    <div v-if="confirmOpen" class="mask" @click.self="confirmOpen = false">
      <div class="dialog" role="dialog" aria-modal="true" aria-label="确认重整">
        <div class="panel-title"><span>确认重整</span></div>
        <dl class="effects">
          <dt class="lose">会清空</dt>
          <dd>{{ preview.resetHeroes }} 名队员的等级、经验、星级和技能等级，所有遗物的强化等级，还没领取的挂机时长</dd>
          <dt class="keep">会保留</dt>
          <dd>队员、碎片、道具、遗物、远征进度、图鉴和段位</dd>
          <dt class="gain">永久加成</dt>
          <dd>{{ formatRate(preview.currentPermBoost) }} → {{ formatRate(preview.nextPermBoost) }}</dd>
        </dl>
        <p v-if="rebirthLock.restricted.value" class="guide-lock-hint">{{ rebirthLock.hint.value }}</p>
        <div class="confirm-row">
          <button class="btn" @click="confirmOpen = false">取消</button>
          <button v-if="rebirthLock.restricted.value" class="btn" data-testid="guide-ack-rebirth" @click="store.ackTutorial('rebirth')">
            看过了
          </button>
          <button
            class="btn btn-primary"
            data-testid="legacy-rebirth-confirm"
            :class="{ 'is-restricted': rebirthLock.restricted.value }"
            :aria-disabled="rebirthLock.restricted.value ? 'true' : undefined"
            @click="rebirthLock.guard() || doRebirth()"
          >
            确认重整
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped src="../styles/legacy.css"></style>
