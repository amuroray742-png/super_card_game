<script setup lang="ts">
/**
 * 战后结算：胜负、评价、每名队员的数据。
 * 规则和数字都来自 core 的 `reviewBattle`，这里只排版。插槽放在评价和数据之间，用来放奖励。
 */
import { computed, onMounted, ref } from 'vue'
import type { BattleResult } from '../../core/model/types.ts'
import type { DropTableDef } from '../../core/config/economy.ts'
import { reviewBattle } from '../../core/systems/battle-review.ts'
import { portraitPath, resourceIconPath } from '../../core/config/art.ts'
import { RESOURCE_DEFS } from '../../core/config/resources.ts'
import { formatNumber } from '../utils/format'
import { dropTableLines } from '../utils/reward-text'
import BattleStats from './BattleStats.vue'

const props = defineProps<{
  battle: BattleResult
  duel?: 'arena' | 'ladder'
  /** 掉落表（只读展示），与关卡详情页共用一份口径 */
  drops?: DropTableDef
}>()

const review = computed(() => reviewBattle(props.battle, props.duel))
const mvp = computed(() => review.value.units.find((u) => u.mvp))
const dropItems = computed(() => dropTableLines(props.drops))

const root = ref<HTMLElement>()
onMounted(() => root.value?.scrollIntoView({ block: 'start' }))
</script>

<template>
  <section ref="root" class="result-panel" :class="battle.win ? 'won' : 'lost'" aria-label="战后结算">
    <header class="banner">
      <img v-if="mvp" class="hero" :src="portraitPath(mvp.defId)" alt="" />
      <div class="outcome">
        <h2 data-testid="battle-outcome">{{ battle.win ? '胜利' : '失败' }}</h2>
        <b data-testid="battle-verdict">{{ review.verdict }}</b>
        <p v-if="review.reason" data-testid="battle-reason">{{ review.reason }}</p>
        <p v-if="mvp" :data-testid="duel ? 'duel-mvp' : 'battle-mvp'" :data-unit="mvp.id">
          表现最佳 <b>{{ mvp.name }}</b>
        </p>
      </div>
      <div v-if="review.grade" class="grade" :class="review.grade" data-testid="battle-grade" :aria-label="`评价 ${review.grade}`">
        {{ review.grade }}<small>评价</small>
      </div>
    </header>

    <ul v-if="review.goals.length" class="goals" data-testid="battle-goals">
      <li v-for="goal in review.goals" :key="goal.text" :class="{ met: goal.met }">
        <span aria-hidden="true">{{ goal.met ? '✓' : '✗' }}</span><span class="sr-only">{{ goal.met ? '达成' : '未达成' }}</span>{{ goal.text }}
      </li>
    </ul>

    <dl class="facts">
      <div><dt>回合数</dt><dd>{{ battle.rounds }}</dd></div>
      <div><dt>存活</dt><dd>{{ battle.survivors.length }}/{{ review.units.length }}</dd></div>
      <div><dt>总伤害</dt><dd>{{ formatNumber(review.damage) }}</dd></div>
      <div><dt>每回合伤害</dt><dd>{{ formatNumber(review.damagePerRound) }}</dd></div>
    </dl>

    <slot />

    <BattleStats :review="review" />
    <p v-if="review.threat" class="note">敌方伤害最高：{{ review.threat.name }}，{{ formatNumber(review.threat.damage) }}</p>
    <p v-if="battle.tacticalHighlight" class="note gold" data-testid="battle-highlight">{{ battle.tacticalHighlight }}</p>

    <!-- 掉落预览 -->
    <div v-if="drops" class="drops">
      <div class="tiny muted">掉落</div>
      <div class="row-between tiny">
        <span class="muted res-label">
          <img class="res-icon" :src="resourceIconPath('silver')" :alt="RESOURCE_DEFS.silver.name" width="16" height="16" />{{ RESOURCE_DEFS.silver.name }}
        </span>
        <b>{{ formatNumber(drops.silver[0]) }} ~ {{ formatNumber(drops.silver[1]) }}</b>
      </div>
      <div v-for="row in dropItems" :key="row.key" class="row-between tiny">
        <span class="muted res-label">
          <img class="res-icon" :src="resourceIconPath(row.iconKey ?? 'silver')" :alt="row.label" width="16" height="16" />{{ row.label }}
        </span>
        <b>{{ row.text }}</b>
      </div>
    </div>
  </section>
</template>

<style scoped>
.result-panel {
  position: relative;
  --tone: #ffdc9c;
  display: grid;
  gap: 8px;
  margin-bottom: 10px;
  padding: 0 10px 10px;
  scroll-margin-top: 12px;
  border: 1px solid #8a6b3f;
  border-radius: 8px;
  background: linear-gradient(#2a2620, #171c21 60%);
  overflow: hidden;
}
.result-panel.lost {
  --tone: #b9c6d3;
  border-color: #4c5a68;
  background: linear-gradient(#232a33, #14191f 60%);
}
.banner {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 98px;
  margin-inline: -10px;
  padding: 8px 12px 8px 104px;
  background: linear-gradient(100deg, #6b4a22, #3a2c1c 55%, transparent);
  border-bottom: 1px solid #ffffff1c;
}
.lost .banner {
  background: linear-gradient(100deg, #3a4654, #262f3a 55%, transparent);
}
.hero {
  position: absolute;
  inset: 0 auto 0 0;
  width: 104px;
  height: 100%;
  object-fit: cover;
  object-position: 50% 8%;
  mask-image: linear-gradient(90deg, #000 62%, transparent);
}
.lost .hero {
  filter: saturate(0.45) brightness(0.85);
}
.outcome {
  flex: 1;
  min-width: 0;
  color: var(--tone);
  line-height: 1.4;
}
h2 {
  display: inline;
  margin: 0 8px 0 0;
  font: 700 28px/1.15 var(--display-font);
  letter-spacing: 0.12em;
}
p {
  margin: 0;
  font-size: 12px;
}
.outcome p {
  color: var(--c-text);
}
.outcome p b {
  color: var(--tone);
}
.grade {
  --quality: var(--r-n);
  flex: none;
  display: grid;
  justify-items: center;
  width: 58px;
  color: var(--quality);
  font: italic 700 50px/0.95 Georgia, serif;
  text-shadow: 0 2px 10px #000a;
  animation: stamp 0.32s ease-out;
}
.grade small {
  margin-top: 3px;
  font: 400 11px/1.2 var(--display-font);
  letter-spacing: 0.2em;
  text-indent: 0.2em;
}
.grade.S {
  --quality: var(--r-ssr);
}
.grade.A {
  --quality: var(--r-sr);
}
.grade.B {
  --quality: var(--r-r);
}
@keyframes stamp {
  from {
    opacity: 0;
    transform: scale(1.7);
  }
}
@media (prefers-reduced-motion: reduce) {
  .grade {
    animation: none;
  }
}
.goals {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  white-space: nowrap;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
  color: var(--c-text-mute);
}
.goals span:first-child {
  margin-right: 3px;
}
.goals .met {
  color: #f6dfae;
}
.goals .met span:first-child {
  color: var(--c-green);
}
.facts {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin: 0;
  padding: 4px 0;
  border-block: 1px solid #ffffff14;
  text-align: center;
}
dt {
  color: var(--c-text-mute);
  font-size: 11px;
}
dd {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.3;
}
.note {
  color: var(--c-text-dim);
}
.note.gold {
  color: var(--c-gold-2);
}
.drops {
  padding-top: 6px;
  border-top: 1px solid #ffffff14;
}
</style>
