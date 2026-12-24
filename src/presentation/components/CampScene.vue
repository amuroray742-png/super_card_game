<script setup lang="ts">
/**
 * 聚落主城：山城底图上叠农圃、林场、陈设、灶房四层透明图，各层与底图等大，不需要坐标。
 * 点按区与名牌的位置按底图（832×1064）的百分比写，换底图要同步改 `ZONES`。
 */
import { computed, onBeforeUnmount, ref } from 'vue'
import { campBuildingArt, campCityArt, campDecorLayer } from '../../core/config/art.ts'
import { CAMP_BUILDINGS, CAMP_BUILDING_INDEX, CAMP_STORIES } from '../../core/config/camp.ts'
import { CAMP } from '../../core/config/economy.ts'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import type { CampBuildingId, CampState } from '../../core/model/types.ts'
import { campCityLook, campCityProgress, campLook, campReady } from '../../core/systems/camp.ts'
import { useGameStore } from '../stores/game'
import CampGoods from './CampGoods.vue'

const props = defineProps<{ camp: CampState }>()
const emit = defineEmits<{ (e: 'open', id: CampBuildingId): void }>()
const store = useGameStore()

/** 两侧各留 12%：高屏会裁掉左右边缘 */
const ZONES: Record<CampBuildingId, { x: number; y: number; w: number; h: number }> = {
  farm: { x: 12, y: 40, w: 28, h: 24 },
  woodlot: { x: 56, y: 35, w: 32, h: 26 },
  kitchen: { x: 40, y: 63, w: 46, h: 25 },
}
/** 各图层里建筑的下沿与上沿，升起动画按它推进 */
const RISE: Record<CampBuildingId, { from: number; to: number }> = {
  farm: { from: 100, to: 38 }, woodlot: { from: 80, to: 30 }, kitchen: { from: 96, to: 52 },
}
/** 灶房各档外观的出烟口 */
const SMOKE: { x: number; y: number }[][] = [[{ x: 59, y: 76 }], [{ x: 59, y: 67.5 }], [{ x: 58.5, y: 55.8 }, { x: 63.5, y: 55.8 }]]
const zoneStyle = (id: CampBuildingId) => {
  const z = ZONES[id]
  return { left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, height: `${z.h}%` }
}

type Looks = Record<CampBuildingId | 'city', number>
const looksOf = (camp: CampState): Looks => ({
  farm: campLook(camp.buildings.farm.level),
  woodlot: campLook(camp.buildings.woodlot.level),
  kitchen: campLook(camp.buildings.kitchen.level),
  city: campCityLook(camp),
})

// ── 建成动画：推近 → 新建筑自下而上升起 → 落成；山城跟着换貌时再拉远演一段 ──
type Phase = 'zoom' | 'rise' | 'done' | 'city' | 'cityDone'
interface Play { id: CampBuildingId; level: number; from: Looks; to: Looks; phase: Phase }
const STEP_MS = { zoom: 450, rise: 1500, done: 1300, city: 2200, cityDone: 1500 }
const play = ref<Play | null>(null)
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
let timer = 0
let run = 0

function step(phases: Phase[]) {
  const [phase, ...rest] = phases
  if (!phase || !play.value) {
    play.value = null
    return
  }
  play.value.phase = phase
  timer = window.setTimeout(() => step(rest), STEP_MS[phase])
}
function skip() {
  window.clearTimeout(timer)
  run++
  play.value = null
}
onBeforeUnmount(skip)

/** 新图先解码好再开演，慢网下最多等 1.5 秒 */
async function preload(srcs: string[]) {
  const loads = srcs.map((src) => {
    const img = new Image()
    img.src = src
    return img.decode().catch(() => undefined)
  })
  await Promise.race([Promise.all(loads), new Promise((done) => { window.setTimeout(done, 1500) })])
}

/** 刚升完 1 级时调用。建筑或山城换了外观才演，返回是否开演 */
function celebrate(id: CampBuildingId): boolean {
  const { buildings } = props.camp
  const { level } = buildings[id]
  const from = looksOf({ ...props.camp, buildings: { ...buildings, [id]: { ...buildings[id], level: level - 1 } } })
  const to = looksOf(props.camp)
  const built = to[id] > from[id]
  const city = to.city > from.city
  if (!built && !city) return false
  skip()
  const mine = run
  play.value = { id, level, from, to, phase: 'zoom' }
  const phases: Phase[] = []
  if (built) phases.push(...(reduced ? ['done'] as const : ['zoom', 'rise', 'done'] as const))
  if (city) phases.push(...(reduced ? ['cityDone'] as const : ['city', 'cityDone'] as const))
  void preload([...(built ? [campBuildingArt(id, to[id])] : []), ...(city ? [campCityArt(to.city)] : [])])
    .then(() => { if (mine === run) step(phases) })
  return true
}
defineExpose({ celebrate })

interface Layer { key: string; src: string; state: '' | 'old' | 'rise'; style?: Record<string, string>; testid?: string }
/** 一处的图层：平时一张，演到升起时旧图在下、新图在上 */
function layersOf(id: CampBuildingId | 'city', art: (look: number) => string, style?: Record<string, string>): Layer[] {
  const p = play.value
  const now = p ? p.to[id] : looksOf(props.camp)[id]
  const one = (look: number, state: Layer['state']): Layer => ({ key: art(look), src: art(look), state, style })
  if (!p || p.from[id] === now) return [one(now, '')]
  if (id === 'city') {
    if (p.phase === 'cityDone') return [one(now, '')]
    return p.phase === 'city' ? [one(p.from.city, ''), one(now, 'rise')] : [one(p.from.city, '')]
  }
  if (p.phase === 'zoom') return [one(p.from[id], '')]
  return p.phase === 'rise' ? [one(p.from[id], 'old'), one(now, 'rise')] : [one(now, '')]
}
const riseRange = (id: CampBuildingId) => ({ '--from': `${RISE[id].from}%`, '--to': `${RISE[id].to}%` })
const building = (id: CampBuildingId) => layersOf(id, (look) => campBuildingArt(id, look), riseRange(id))
const layers = computed<Layer[]>(() => [
  ...layersOf('city', campCityArt, { '--from': '75%', '--to': '0%' }),
  ...building('farm'),
  ...building('woodlot'),
  ...CAMP_STORIES.filter((s) => props.camp.stories.includes(s.id)).map((s) => ({
    key: s.decor.id, src: campDecorLayer(s.decor.id), state: '' as const, testid: `camp-decor-${s.decor.id}`,
  })),
  ...building('kitchen'),
])

const buildings = computed(() => CAMP_BUILDINGS.map((def) => {
  const state = props.camp.buildings[def.id]
  const idle = def.kind === 'workshop' && state.queue.length === 0
  return {
    def, level: state.level, ready: campReady(def, state),
    status: def.kind === 'raw' && state.filledMs >= CAMP.STORE_HOURS * 3_600_000 ? '已攒满' : idle ? '空闲' : '',
    crew: state.posts.flatMap((id) => HERO_INDEX.get(id ?? '') ?? []),
  }
}))

const progress = computed(() => campCityProgress(props.camp))
function explainRing() {
  const { toNext } = progress.value
  store.notify(toNext > 0 ? `建筑总共再升 ${toNext} 级，山城换新貌` : '山城已是最高外观')
}

const smokes = computed(() => SMOKE[(play.value ? play.value.to : looksOf(props.camp)).kitchen - 1])
const cityLook = computed(() => looksOf(props.camp).city)

const zoomed = computed(() => play.value && ['zoom', 'rise', 'done'].includes(play.value.phase) && play.value.from[play.value.id] !== play.value.to[play.value.id])
const stageStyle = computed(() => {
  const z = play.value && ZONES[play.value.id]
  return z ? { transformOrigin: `${z.x + z.w / 2}% ${z.y + z.h / 2}%` } : {}
})
const banner = computed(() => {
  const p = play.value
  if (p?.phase === 'done') return { title: `${CAMP_BUILDING_INDEX.get(p.id)!.name}落成`, sub: `${p.level} 级` }
  if (p?.phase === 'cityDone') return { title: '山城换新貌', sub: `石环修复 ${progress.value.pct}%` }
  return null
})
</script>

<template>
  <div class="scene" data-testid="camp-scene" :data-phase="play?.phase">
    <div class="frame">
      <div class="stage" :class="{ zoomed }" :style="stageStyle">
        <img
          v-for="l in layers" :key="l.key" :src="l.src" :style="l.style" :class="['layer', l.state]" alt=""
          :data-testid="l.testid" width="832" height="1064" draggable="false"
        />
        <template v-if="!play">
          <i v-if="cityLook === CAMP.LOOK_LEVELS.length" class="ring-glow" aria-hidden="true" />
          <template v-for="(p, i) in smokes" :key="i"><i v-for="n in 4" :key="n" class="smoke" :style="{ left: `${p.x}%`, top: `${p.y}%`, animationDelay: `${n * -1.3 - i * 0.6}s` }" aria-hidden="true" /></template>
        </template>
        <div v-if="play?.phase === 'rise'" class="works" :style="zoneStyle(play.id)" aria-hidden="true">
          <i class="scan" /><i v-for="n in 5" :key="n" class="dust" :style="{ left: `${n * 20 - 18}%`, animationDelay: `${n * 0.13}s` }" />
          <i v-for="n in 12" :key="`s${n}`" class="spark" :style="{ left: `${(n * 37) % 100}%`, animationDelay: `${(n * 0.11) % 0.9}s` }" />
        </div>
        <div v-if="play?.phase === 'city'" class="ring-flash" aria-hidden="true" />
        <template v-if="!play">
          <button class="ring plate" data-testid="camp-ring" @click="explainRing">石环 <small>修复 {{ progress.pct }}%</small></button>
          <button
            v-for="b in buildings" :key="b.def.id" class="building" :style="zoneStyle(b.def.id)"
            :data-testid="`camp-building-${b.def.id}`" @click="emit('open', b.def.id)"
          >
            <span v-if="Object.keys(b.ready).length" class="ready"><CampGoods :goods="b.ready" /></span>
            <span v-if="b.crew.length" class="crew"><img v-for="h in b.crew" :key="h.id" :src="h.portrait" :alt="h.name" /></span>
            <span class="plate">{{ b.def.name }} <small>{{ b.level }}级</small><em v-if="b.status" class="status">{{ b.status }}</em></span>
          </button>
        </template>
      </div>
    </div>
    <div v-if="play" class="playing" data-testid="camp-build-play" @click="skip">
      <div v-if="banner" :key="banner.title" class="banner" :class="play.phase" role="status"><b>{{ banner.title }}</b><span>{{ banner.sub }}</span></div>
      <small>点击跳过</small>
    </div>
  </div>
</template>

<style scoped>
.scene {
  position: relative;
  overflow: hidden;
  background: #2b3539;
}
.frame {
  position: absolute;
  inset: 0;
  container-type: size;
}
/* 按 832:1064 铺满，横向居中，纵向多留顶部的石环 */
.stage {
  position: absolute;
  left: 50%;
  top: 20%;
  width: max(100cqw, 100cqh * 832 / 1064);
  aspect-ratio: 832 / 1064;
  translate: -50% -20%;
  transition: scale 0.45s ease-out;
}
.stage.zoomed {
  scale: 1.4;
}
.layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
}
.layer.rise {
  animation: rise 1.4s cubic-bezier(0.35, 0.1, 0.3, 1) both;
}
.layer.old {
  animation: old-out 0.7s 0.7s both;
}
@keyframes rise {
  from { clip-path: inset(var(--from) 0 0 0); filter: brightness(1.7) saturate(0.7); }
  70% { filter: brightness(1.35); }
  to { clip-path: inset(var(--to) 0 0 0); filter: none; }
}
@keyframes old-out {
  to { opacity: 0; }
}
.works {
  position: absolute;
  pointer-events: none;
}
.scan {
  position: absolute;
  inset: auto -12% 0;
  height: 14%;
  background: radial-gradient(closest-side, #ffe7a8cc, #ffbe5a55 50%, transparent);
  mix-blend-mode: screen;
  animation: scan 1.4s cubic-bezier(0.35, 0.1, 0.3, 1) both;
}
@keyframes scan {
  from { bottom: -8%; }
  80% { opacity: 1; }
  to { bottom: 112%; opacity: 0; }
}
.dust {
  position: absolute;
  bottom: -8%;
  width: 34%;
  aspect-ratio: 1.5;
  border-radius: 50%;
  background: radial-gradient(closest-side, #d8bd93b8, #b0956a55 55%, transparent);
  opacity: 0;
  animation: dust 1.1s ease-out both;
}
@keyframes dust {
  20% { opacity: 1; }
  to { opacity: 0; transform: translateY(-55%) scale(1.8); }
}
.spark {
  position: absolute;
  bottom: 0;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #fff0c0;
  box-shadow: 0 0 6px 2px #ffb84d;
  opacity: 0;
  animation: spark 0.9s ease-out both;
}
@keyframes spark {
  15% { opacity: 1; }
  to { opacity: 0; transform: translateY(-110px); }
}
.smoke {
  position: absolute;
  width: 5%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(closest-side, #efe7dbcc, #d6cdc266 55%, transparent);
  pointer-events: none;
  opacity: 0;
  animation: smoke 5.2s linear infinite;
}
@keyframes smoke {
  from { opacity: 0; transform: translate(-50%, -60%) scale(0.5); }
  15% { opacity: 0.85; }
  to { opacity: 0; transform: translate(20%, -480%) scale(2.6); }
}
.ring-glow {
  position: absolute;
  left: 50%;
  top: 17%;
  width: 40%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  background: radial-gradient(closest-side, #a8ffe899, #5fd8c433 60%, transparent);
  mix-blend-mode: screen;
  pointer-events: none;
  animation: ring-glow 4s ease-in-out infinite alternate;
}
@keyframes ring-glow {
  from { opacity: 0.15; }
  to { opacity: 0.75; }
}
.ring-flash {
  position: absolute;
  left: 50%;
  top: 18%;
  width: 78%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  background: radial-gradient(closest-side, #dcfff4, #7fe3d066 42%, transparent);
  mix-blend-mode: screen;
  pointer-events: none;
  animation: ring-flash 2.2s ease-out both;
}
@keyframes ring-flash {
  from { opacity: 0; transform: scale(0.35); }
  60% { opacity: 1; transform: scale(1); }
  to { opacity: 0; transform: scale(1.35); }
}
.building {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  padding: 0;
  border: 0;
  background: none;
  color: #fff1ce;
}
.building:active .plate {
  transform: scale(0.95);
}
.plate {
  padding: 1px 8px;
  border: 1px solid #94754c;
  border-radius: 4px;
  background: #101b24e0;
  color: #fff1ce;
  font: 700 13px/18px var(--display-font);
  white-space: nowrap;
}
.plate small {
  font-weight: 400;
  color: #e4c98f;
}
.ring {
  position: absolute;
  left: 50%;
  top: 31%;
  min-height: 0;
  translate: -50% -50%;
}
/* 名牌本身太矮，点按区向外扩 */
.ring::after {
  content: '';
  position: absolute;
  inset: -9px;
}
.status {
  margin: 0 -4px 0 5px;
  padding: 1px 5px;
  border-radius: 3px;
  background: #973d24;
  font: 11px/14px sans-serif;
}
.ready {
  padding: 1px 6px;
  border-radius: 9px;
  background: #101b24d9;
  font-size: 11px;
  white-space: nowrap;
}
.ready :deep(.camp-goods) {
  flex-wrap: nowrap;
  font-size: 12px;
}
.crew {
  display: flex;
  padding-left: 6px;
}
.crew img {
  width: 23px;
  height: 23px;
  margin-left: -6px;
  border-radius: 50%;
  border: 1px solid #e2bd7c;
  object-fit: cover;
  object-position: 50% 8%;
}
.playing {
  position: absolute;
  inset: 0;
  z-index: 3;
}
.playing > small {
  position: absolute;
  right: 12px;
  bottom: 10px;
  color: #f3ead6;
  text-shadow: 0 1px 3px #000;
}
.banner {
  position: absolute;
  inset: 24% 0 auto;
  display: grid;
  justify-items: center;
  padding: 10px 0 12px;
  background: linear-gradient(90deg, transparent, #0b1218e6 28%, #0b1218e6 72%, transparent);
  color: #ffdc9c;
  animation: banner 0.45s cubic-bezier(0.2, 1.4, 0.4, 1) both;
}
/* 让出石环 */
.banner.cityDone {
  top: 46%;
}
.banner b {
  font: 700 27px/34px var(--display-font);
  letter-spacing: 3px;
}
.banner span {
  font-size: 14px;
  color: #f3ead6;
}
@keyframes banner {
  from { opacity: 0; transform: scale(1.25); }
}
@media (prefers-reduced-motion: reduce) {
  .stage { transition: none; }
  .banner,
  .ring-glow { animation: none; }
  .smoke { display: none; }
}
</style>
