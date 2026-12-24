<script setup lang="ts">
/** 建筑抽屉：产量、加工、派驻与升级。选人在同一个抽屉里换页 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { CAMP_BUILDING_INDEX, CAMP_RECIPE_INDEX, HERO_CAMP_SKILLS, type CampGoods as Goods } from '../../core/config/camp.ts'
import { CAMP } from '../../core/config/economy.ts'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { RESOURCE_DEFS } from '../../core/config/resources.ts'
import type { CampBuildingId } from '../../core/model/types.ts'
import {
  autoCampPosts, campBonusPct, campLook, campMatch, campPerDay, campPosts, campReady, campUpgradeCost,
  freeWork, hasGoods, jobsCost, postCount, queueMs, recipesOf, suggestJobs, type CampPosts,
} from '../../core/systems/camp.ts'
import { useGameStore } from '../stores/game'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import { formatNumber } from '../utils/format'
import CampGoods from './CampGoods.vue'

const props = defineProps<{ buildingId: CampBuildingId }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'upgraded', id: CampBuildingId): void }>()
const store = useGameStore()
const camp = computed(() => store.camp)
const def = computed(() => CAMP_BUILDING_INDEX.get(props.buildingId)!)
const state = computed(() => camp.value.buildings[props.buildingId])
const bonus = computed(() => campBonusPct(def.value, state.value.posts))
const ready = computed(() => campReady(def.value, state.value))
const perDay = computed(() => campPerDay(def.value, state.value))
const one = (n: number) => formatNumber(Math.floor(n))

function hours(ms: number): string {
  const minutes = Math.ceil(ms / 60_000)
  return minutes >= 60 ? `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分` : `${minutes} 分`
}
const fillText = computed(() => {
  const left = CAMP.STORE_HOURS * 3_600_000 - state.value.filledMs
  return left > 0 ? `${hours(left)}后攒满` : '已攒满，收取后继续生产'
})

// ── 升级 ──
const cost = computed(() => campUpgradeCost(store.save, props.buildingId))
const canUpgrade = computed(() => cost.value !== null
  && hasGoods(camp.value.goods, cost.value.goods) && store.save.player.silver >= cost.value.silver)
const nextPerDay = computed(() => campPerDay(def.value, { ...state.value, level: state.value.level + 1 }))
const newPost = computed(() => postCount(state.value.level + 1) > postCount(state.value.level))

/** 再升几级换外观，已是最高档为 0 */
const toNextLook = computed(() => (CAMP.LOOK_LEVELS[campLook(state.value.level)] ?? state.value.level) - state.value.level)
async function upgrade() {
  if (await store.campAction({ type: 'camp.upgrade', buildingId: props.buildingId })) emit('upgraded', props.buildingId)
}

// ── 加工 ──
const recipes = computed(() => def.value.kind === 'workshop' ? recipesOf(props.buildingId) : [])
const free = computed(() => freeWork(def.value, state.value))
const suggested = computed(() => suggestJobs(camp.value, props.buildingId))
const counts = reactive<Record<string, number>>({})
const manual = computed(() => recipes.value.filter((r) => (counts[r.id] ?? 0) > 0).map((r) => ({ recipeId: r.id, count: counts[r.id] })))
/** 在已选其他加工的前提下，这种最多还能排几份 */
function maxOf(id: string): number {
  const recipe = CAMP_RECIPE_INDEX.get(id)!
  const others = manual.value.filter((j) => j.recipeId !== id)
  const work = free.value - others.reduce((sum, j) => sum + j.count * CAMP_RECIPE_INDEX.get(j.recipeId)!.work, 0)
  const used: Goods = jobsCost(others)
  return Math.max(0, Math.min(Math.floor(work / recipe.work), ...Object.entries(recipe.cost).map(([g, n]) =>
    Math.floor((camp.value.goods[g as keyof Goods]! - (used[g as keyof Goods] ?? 0)) / n))))
}
function setCount(id: string, n: number) {
  counts[id] = Math.max(0, Math.min(maxOf(id), Math.floor(n) || 0))
}
function typeCount(id: string, event: Event) {
  const input = event.target as HTMLInputElement
  setCount(id, Number(input.value))
  input.value = String(counts[id])
}
async function craft(jobs: { recipeId: typeof recipes.value[number]['id']; count: number }[]) {
  if (await store.campAction({ type: 'camp.craft', buildingId: props.buildingId, jobs })) {
    for (const r of recipes.value) counts[r.id] = 0
  }
}

// ── 派驻 ──
const picking = ref<number | null>(null)
const slots = computed(() => CAMP.POST_LEVELS.map((level, i) => ({
  index: i, level, open: state.value.level >= level, hero: HERO_INDEX.get(state.value.posts[i] ?? '') ?? null,
})))
const pct = (heroId: string) => CAMP.POST_BONUS_PCT[campMatch(heroId, def.value)]
const postedAt = computed(() => new Map(Object.entries(camp.value.buildings)
  .flatMap(([id, b]) => b.posts.filter((h) => h !== null).map((h) => [h, CAMP_BUILDING_INDEX.get(id)!.name] as const))))
const candidates = computed(() => store.ownedHeroes
  .map((h) => ({
    hero: h, pct: pct(h.id), skills: HERO_CAMP_SKILLS[h.id], at: postedAt.value.get(h.id),
    fighting: store.save.team.slots.includes(h.id),
  }))
  .sort((a, b) => b.pct - a.pct || Number(!!a.at) - Number(!!b.at) || Number(a.fighting) - Number(b.fighting)))

async function assign(posts: CampPosts) {
  if (await store.campAction({ type: 'camp.assign', posts })) picking.value = null
}
function place(heroId: string | null) {
  const posts = campPosts(camp.value)
  if (heroId) for (const row of Object.values(posts)) row.forEach((id, i) => { if (id === heroId) row[i] = null })
  posts[props.buildingId][picking.value!] = heroId
  void assign(posts)
}

onMounted(lockBodyScroll)
onBeforeUnmount(unlockBodyScroll)
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="camp-building-sheet">
      <template v-if="picking === null">
        <div class="panel-title">
          <span>{{ def.name }} {{ state.level }} 级</span>
          <button class="btn btn-sm btn-ghost" data-testid="camp-building-close" @click="emit('close')">关闭</button>
        </div>
        <div class="sheet-body">
          <p class="desc">{{ def.desc }}</p>
          <template v-if="def.kind === 'raw'">
            <div class="line"><span>每天产出</span><CampGoods :goods="{ [def.good]: Math.floor(perDay) }" /></div>
            <div class="line"><span>可收取</span><span>{{ one(ready[def.good] ?? 0) }} <small class="muted">{{ fillText }}</small></span></div>
          </template>
          <template v-else>
            <div class="line"><span>每天工时</span><span>{{ one(perDay) }}<small class="muted">，还能排 {{ free }}</small></span></div>
            <div class="line">
              <span>加工中</span>
              <span v-if="state.queue.length === 0" class="muted">空闲</span>
              <span v-else>
                <template v-for="(job, i) in state.queue" :key="i">{{ i ? '，' : '' }}{{ RESOURCE_DEFS[job.recipeId].name }} ×{{ job.count }}</template>
                <small class="muted">，还要 {{ hours(queueMs(def, state)) }}</small>
              </span>
            </div>
            <div v-if="Object.keys(ready).length" class="line"><span>可收取</span><CampGoods :goods="ready" /></div>
            <div v-for="r in recipes" :key="r.id" class="recipe">
              <div class="grow">
                <b>{{ RESOURCE_DEFS[r.id].name }}</b> <small class="muted">{{ r.work }} 工时，库存 {{ camp.goods[r.id] }}</small><br />
                <CampGoods :goods="r.cost" />
              </div>
              <button class="btn btn-sm" :disabled="!counts[r.id]" :aria-label="`减少${RESOURCE_DEFS[r.id].name}`" @click="setCount(r.id, counts[r.id] - 1)">−</button>
              <input :value="counts[r.id] ?? 0" type="number" inputmode="numeric" min="0" :aria-label="`${RESOURCE_DEFS[r.id].name}份数`" @change="typeCount(r.id, $event)" />
              <button class="btn btn-sm" :disabled="(counts[r.id] ?? 0) >= maxOf(r.id)" :aria-label="`增加${RESOURCE_DEFS[r.id].name}`" @click="setCount(r.id, (counts[r.id] ?? 0) + 1)">+</button>
              <button class="btn btn-sm" :disabled="maxOf(r.id) === 0" @click="setCount(r.id, maxOf(r.id))">最多</button>
            </div>
            <div class="craft-acts">
              <button class="btn btn-sm btn-ghost" data-testid="camp-clear-queue" :disabled="store.campBusy || state.queue.length === 0" @click="store.campAction({ type: 'camp.clearQueue', buildingId })">撤下未开工</button>
              <button class="btn btn-sm" data-testid="camp-craft-manual" :disabled="store.campBusy || manual.length === 0" @click="craft(manual)">开始加工</button>
              <button class="btn btn-sm btn-primary" data-testid="camp-craft-suggest" :disabled="store.campBusy || suggested.length === 0" @click="craft(suggested)">按委托安排</button>
            </div>
          </template>

          <div class="block-title">
            <span>派驻 <small class="muted">产量 +{{ bonus }}%，对口专长 {{ def.skills.join('、') }}</small></span>
            <button class="btn btn-sm" data-testid="camp-auto-assign" :disabled="store.campBusy" @click="assign(autoCampPosts(store.save))">一键派驻</button>
          </div>
          <div class="posts">
            <button v-for="s in slots" :key="s.index" class="post" :disabled="!s.open" :data-testid="`camp-post-${s.index}`" @click="picking = s.index">
              <img v-if="s.hero" :src="s.hero.portrait" alt="" width="42" height="56" />
              <template v-if="s.hero"><b>{{ s.hero.name }}</b><small>+{{ pct(s.hero.id) }}%</small></template>
              <span v-else class="muted">{{ s.open ? '空岗' : `${s.level} 级开放` }}</span>
            </button>
          </div>
          <div class="tiny muted">一键派驻会重排全部建筑。派驻不影响出战，同一名队员只占一个岗位。</div>
        </div>
        <div class="sheet-foot upgrade">
          <template v-if="cost">
            <div class="grow">
              <div class="tiny">
                下一级 {{ def.kind === 'raw' ? '每天产出' : '每天工时' }} {{ one(perDay) }} → {{ one(nextPerDay) }}{{ newPost ? '，多一个岗位' : '' }}{{ toNextLook === 1 ? '，换新外观' : toNextLook > 1 ? `，再升 ${toNextLook} 级换新外观` : '' }}
              </div>
              <CampGoods :goods="cost.goods" :have="camp.goods" />
              <span class="silver" :class="{ short: store.save.player.silver < cost.silver }">{{ RESOURCE_DEFS.silver.name }} {{ formatNumber(cost.silver) }}</span>
            </div>
            <button class="btn btn-primary" data-testid="camp-upgrade" :disabled="store.campBusy || !canUpgrade" @click="upgrade">升级</button>
          </template>
          <span v-else class="muted">已满级</span>
        </div>
      </template>

      <template v-else>
        <div class="panel-title">
          <span>派驻到{{ def.name }}</span>
          <button class="btn btn-sm btn-ghost" data-testid="camp-pick-back" @click="picking = null">返回</button>
        </div>
        <div class="sheet-body">
          <button v-for="c in candidates" :key="c.hero.id" class="formation-pick-row" :data-testid="`camp-pick-${c.hero.id}`" :disabled="store.campBusy" @click="place(c.hero.id)">
            <img :src="c.hero.portrait" class="portrait" alt="" width="40" height="40" loading="lazy" />
            <span class="grow">
              <b>{{ c.hero.name }}</b><br />
              <small class="muted">{{ c.skills.join('、') }}{{ c.fighting ? '，出战中' : '' }}{{ c.at ? `，在${c.at}` : '' }}</small>
            </span>
            <b :class="{ muted: c.pct < CAMP.POST_BONUS_PCT.sub }">+{{ c.pct }}%</b>
          </button>
        </div>
        <div class="sheet-foot">
          <button class="btn btn-block" data-testid="camp-pick-clear" :disabled="store.campBusy || !state.posts[picking]" @click="place(null)">撤下这名队员</button>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.grow {
  flex: 1;
  min-width: 0;
}
.desc {
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--c-text-dim);
}
.line,
.block-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 5px 0;
  font-size: 13px;
}
.line > :first-child {
  color: var(--c-text-dim);
}
.block-title {
  margin-top: 6px;
  border-top: 1px solid var(--c-line);
  padding-top: 9px;
}
.recipe {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 0;
  border-top: 1px solid var(--c-line);
  font-size: 13px;
}
.recipe input {
  width: 42px;
  height: 32px;
  text-align: center;
  background: #0e171e;
  color: inherit;
  border: 1px solid #495356;
  border-radius: 5px;
  appearance: textfield;
}
.craft-acts {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  padding: 4px 0;
}
.posts {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 7px;
  margin-bottom: 5px;
}
.post {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 96px;
  padding: 5px 2px;
  border: 1px solid #735f42;
  border-radius: 6px;
  background: #101921;
  color: inherit;
  font-size: 12px;
}
.post:disabled {
  border-style: dashed;
  opacity: 0.65;
}
.post img {
  object-fit: cover;
  border-radius: 4px;
}
.post small {
  color: var(--c-green);
}
.formation-pick-row {
  width: 100%;
  text-align: left;
}
.silver {
  margin-left: 9px;
  font-size: 13px;
}
.short {
  color: #f0a08f;
}
</style>
