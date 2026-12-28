<script setup lang="ts">
/**
 * 开包演出。画面和音效由 gacha-reveal.ts 按时刻推导，本组件只保存：
 * - t：演出时刻，到闸门点停住等点击；
 * - clock：墙钟，只驱动呼吸、扫光、金屑等氛围动效；
 * - 卡位的屏幕坐标：发牌和传说大卡的起落点。
 *
 * 行内样式承载演出，不要用 CSS animation，它的优先级更高，会顶掉行内的淡出（铁律 #23）。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { GACHA } from '../../core/config/economy.ts'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import {
  clamp01, cuesBetween, ease, lerp, nextStop, planReveal, projectReveal, REVEAL_TIMING, revealCues,
  shakeOffset, span, sparkAt, sparks, type RevealCue, type RevealItem, type Spark,
} from '../utils/gacha-reveal.ts'
import { duckMusic, playGachaClip } from '../utils/battle-sound.ts'

/** 卡包外观，取自 core 的 PACK_ART */
export interface PackSkin {
  base: string
  edge: string
  seal: string
  sigil: string
}

const props = defineProps<{
  items: RevealItem[]
  title?: string
  skin?: PackSkin
  /** 包内张数 */
  count?: number
  /** 账号里的音效开关 */
  sound?: boolean
}>()
const emit = defineEmits<{ (e: 'finished'): void }>()

const skin = computed<PackSkin>(() => props.skin ?? { base: '#4a3a18', edge: '#c8a951', seal: '#f0d89a', sigil: '灵' })
const plan = planReveal(props.items)
const cues = revealCues(plan)
const cards = props.items.map(item => {
  const hero = HERO_INDEX.get(item.heroId)
  return {
    ...item,
    cls: `rarity-${item.rarity.toLowerCase()}`,
    name: hero?.name ?? item.heroId,
    art: hero?.portrait ?? '',
    origin: hero ? `${hero.region} · ${hero.era}` : '',
  }
})
/** 十连排成 3、4、3，三行居中 */
const rows = (() => {
  const index = cards.map((_, i) => i)
  if (index.length === 10) return [index.slice(0, 3), index.slice(3, 7), index.slice(7)]
  return Array.from({ length: Math.ceil(index.length / 4) }, (_, r) => index.slice(r * 4, r * 4 + 4))
})()

const t = ref(0)
const clock = ref(0)
const state = computed(() => projectReveal(t.value, plan))
const waiting = computed(() => state.value.burst?.waiting ?? false)

// ── 位置 ──
const root = ref<HTMLElement>()
const canvasRef = ref<HTMLCanvasElement>()
/** 演出中心，卡包和传说大卡都在这里 */
const center = ref({ x: 0, y: 0 })
const slots = ref<{ x: number; y: number; w: number }[]>([])
const bigWidth = ref(300)
function measure() {
  const el = root.value
  if (!el) return
  center.value = { x: el.clientWidth / 2, y: el.clientHeight * 0.46 }
  bigWidth.value = Math.min(el.clientWidth * 0.76, el.clientHeight * 0.44, 340)
  // 用布局坐标，不受震屏和发牌位移影响
  slots.value = [...el.querySelectorAll<HTMLElement>('.slot')].map(slot => {
    let x = slot.offsetWidth / 2
    let y = slot.offsetHeight / 2
    for (let n: HTMLElement | null = slot; n && n !== el; n = n.offsetParent as HTMLElement | null) {
      x += n.offsetLeft
      y += n.offsetTop
    }
    return { x, y, w: slot.offsetWidth }
  })
}

// ── 样式 ──
const LIGHT = { plain: '240, 226, 200', glow: '132, 192, 255', burst: '255, 206, 110' }
const rootStyle = computed(() => {
  const s = shakeOffset(t.value, plan)
  return {
    transform: `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, 0)`,
    '--pack-base': skin.value.base,
    '--pack-edge': skin.value.edge,
    '--pack-seal': skin.value.seal,
    '--light': LIGHT[plan.top],
    '--big': `${bigWidth.value.toFixed(1)}px`,
  }
})

/** 蓄力后半段才漏光，先攒一点悬念 */
const leak = computed(() => ease.inCubic(clamp01((state.value.charge - 0.3) / 0.7)))
const packStyle = computed(() => {
  const { charge, tear, flash } = state.value
  const enter = ease.outBack(span(t.value, 0, 320))
  const shiver = tear > 0 ? 0 : leak.value * (plan.top === 'burst' ? 4.5 : 2.6)
  const out = tear >= 1 ? span(t.value, REVEAL_TIMING.PACK_MS + REVEAL_TIMING.TEAR_MS, REVEAL_TIMING.FLASH_MS * 0.5) : 0
  return {
    opacity: (clamp01(enter * 1.6) * (1 - out)).toFixed(3),
    transform:
      `translate(-50%, calc(-50% + ${(Math.sin(clock.value / 480) * 4 + out * 70).toFixed(2)}px)) ` +
      `rotate(${(Math.sin(t.value * 0.085) * shiver * 0.5).toFixed(2)}deg) ` +
      `translateX(${(Math.sin(t.value * 0.11) * shiver).toFixed(2)}px) ` +
      `scale(${(lerp(0.7, 1, enter) + ease.inCubic(charge) * 0.06 + flash * 0.05).toFixed(4)})`,
    '--leak': leak.value.toFixed(3),
    '--rip': `${(ease.inOut(clamp01(tear / 0.62)) * 100).toFixed(1)}%`,
    '--sheen': `${(130 - ((clock.value % 2200) / 2200) * 150).toFixed(1)}%`,
  }
})
/** 裂口走完全程后，封口条被掀飞 */
const stripStyle = computed(() => {
  const p = clamp01((state.value.tear - 0.55) / 0.45)
  return {
    transform: `translate(${(p * 46).toFixed(1)}px, ${(-ease.outCubic(p) * 130).toFixed(1)}px) rotate(${(p * 34).toFixed(1)}deg)`,
    opacity: (1 - ease.inCubic(p)).toFixed(3),
  }
})
/** 裂口向上喷出的光 */
const fanStyle = computed(() => {
  const p = ease.outCubic(clamp01(state.value.tear * 1.2))
  const fade = 1 - span(t.value, REVEAL_TIMING.PACK_MS + REVEAL_TIMING.TEAR_MS, REVEAL_TIMING.FLASH_MS * 0.7)
  return { opacity: (p * fade).toFixed(3), transform: `translateX(-50%) scale(${lerp(0.5, 1.15, p).toFixed(3)}, ${p.toFixed(3)})` }
})
const flashStyle = computed(() => {
  const b = state.value.burst
  const open = state.value.flash * (plan.top === 'plain' ? 0.7 : 1)
  const hit = b && b.age >= 0 && b.age < 420 ? (1 - b.age / 420) ** 2 : 0
  return { opacity: Math.max(open, hit * 0.95).toFixed(3) }
})

function entryStyle(i: number) {
  const c = state.value.cards[i]
  const slot = slots.value[i]
  const d = ease.outCubic(c.deal)
  const sx = slot ? center.value.x - slot.x : 0
  const sy = slot ? center.value.y - 90 - slot.y : 0
  const quake = c.omen > 0 && !c.away ? c.omen : 0
  const x = sx * (1 - d) + Math.sin(t.value * 0.12) * quake * 3
  const y = sy * (1 - d) - Math.sin(Math.PI * d) * 46 - c.lift * 10
  const dim = c.omen > 0 ? 1 : 1 - state.value.focus * 0.78
  return {
    opacity: c.away ? '0' : (clamp01(c.deal * 5) * dim).toFixed(3),
    zIndex: c.lift > 0 || c.omen > 0 ? 3 : c.glow > 0 ? 2 : 1,
    transform:
      `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${((1 - d) * (i % 2 ? 26 : -26) + Math.sin(t.value * 0.09) * quake * 2).toFixed(2)}deg) ` +
      `scale(${(lerp(0.45, 1, d) + c.lift * (c.glow || plan.events[i].tier === 'glow' ? 0.22 : 0.1) + quake * 0.14).toFixed(4)})`,
  }
}
function flipStyle(i: number) {
  return { transform: `rotateY(${(ease.inOut(state.value.cards[i].flip) * 180).toFixed(2)}deg)` }
}
/** 收尾时从左到右扫一道光 */
function sheenStyle(i: number) {
  const column = slots.value[i] ? slots.value[i].x / Math.max(1, center.value.x * 2) : 0
  const p = clamp01(state.value.settle * 1.7 - column * 0.7)
  return { backgroundPosition: `${(130 - p * 160).toFixed(1)}% 0` }
}
function haloStyle(i: number) {
  const c = state.value.cards[i]
  const pulse = c.omen ? 0.8 + 0.2 * Math.sin(t.value * 0.03) : 1
  return {
    opacity: (Math.max(c.glow, c.omen) * pulse).toFixed(3),
  }
}

const stageStyle = computed(() => ({ opacity: state.value.burst ? (0.22 + state.value.burst.release * 0.78).toFixed(3) : '1' }))
const veilStyle = computed(() => ({ opacity: state.value.focus.toFixed(3) }))

const burstIndex = computed(() => state.value.burst?.event.index ?? 0)
/** 登场前是蓄势，亮相后全开，收束时收掉 */
const burstGlow = computed(() => {
  const b = state.value.burst
  return b ? (b.age < 0 ? b.rise * 0.35 : 1) * (1 - b.release) : 0
})
function raysStyle(speed: number) {
  const b = state.value.burst
  const kick = b && b.age >= 0 ? 1 - ease.outCubic(clamp01(b.age / 700)) : 0
  return {
    opacity: (burstGlow.value * (0.55 + kick * 0.45)).toFixed(3),
    transform: `rotate(${(clock.value * speed).toFixed(2)}deg) scale(${(1.05 - kick * 0.35).toFixed(3)})`,
  }
}
const bigStyle = computed(() => {
  const b = state.value.burst
  const slot = slots.value[burstIndex.value]
  if (!b || !slot) return { opacity: '0' }
  const away = b.release > 0 ? ease.inOut(b.release) : 1 - ease.inOut(b.rise)
  const kick = b.age >= 0 ? 1 - ease.outCubic(clamp01(b.age / 420)) : 0
  const bob = b.age > 0 ? Math.sin(clock.value / 620) * 5 * (1 - b.release) : 0
  const turn = b.age < 0 ? 180 + ease.inCubic(b.rise) * 140 : 320 + ease.outBack(clamp01(b.age / 380)) * 40
  const idle = b.named * (1 - b.release)
  return {
    transform:
      `translate(calc(-50% + ${((slot.x - center.value.x) * away).toFixed(1)}px), calc(-50% + ${((slot.y - center.value.y) * away + bob).toFixed(1)}px)) ` +
      `rotateX(${(Math.sin(clock.value / 900) * 3 * idle).toFixed(2)}deg) rotateY(${(turn + Math.sin(clock.value / 1300) * 7 * idle).toFixed(2)}deg) ` +
      `scale(${(lerp(1, slot.w / bigWidth.value, away) + kick * 0.16).toFixed(4)})`,
    '--wipe': `${lerp(-16, 116, b.wipe).toFixed(2)}%`,
    '--shine': `${(150 - ((clock.value % 3600) / 1500) * 200).toFixed(1)}%`,
    '--flow': `${(50 + 50 * Math.sin(clock.value / 700)).toFixed(1)}%`,
  }
})
const wordStyle = computed(() => {
  const b = state.value.burst
  const p = b ? clamp01(b.age / 190) : 0
  return { opacity: (p * (1 - (b?.release ?? 0) * 1.6)).toFixed(3), transform: `translate(-50%, -50%) scale(${(2.3 - ease.outCubic(p) * 1.3).toFixed(3)})` }
})
const plateStyle = computed(() => {
  const b = state.value.burst
  const p = b?.named ?? 0
  return { opacity: (p * (1 - (b?.release ?? 0) * 1.6)).toFixed(3), transform: `translateX(-50%) scale(${(1.35 - ease.outCubic(p) * 0.35).toFixed(3)})` }
})
const titleStyle = computed(() => ({ opacity: (span(t.value, 200, 400) * (1 - state.value.focus)).toFixed(3) }))
const hintStyle = computed(() => ({ opacity: (0.7 + 0.3 * Math.sin(clock.value / 320)).toFixed(3) }))
const bigSub = computed(() => {
  const item = cards[burstIndex.value]
  return item.isNew ? '新队员加入' : `重复 · 同名碎片 +${GACHA.DUPLICATE_SHARDS[item.rarity]}`
})

// ── 粒子 ──
const gather = sparks(0x5a17, 54)
const spray = sparks(0x31c5, 70)
const pop = sparks(0x7a11, 30)
const blast = sparks(0xb0a5, 150)

/** 沿飞行方向拉长的火花 */
function drawSparks(c: CanvasRenderingContext2D, list: Spark[], x: number, y: number, age: number, life: number, radius: number, light: string) {
  if (age < 0 || age > life + 100) return
  c.lineCap = 'round'
  for (const s of list) {
    const p = sparkAt(s, age, life)
    if (!p) continue
    const px = x + p.x * radius
    const py = y + p.y * radius
    const len = 2 + p.tail * radius * 0.13
    c.strokeStyle = s.tint > 0.6 ? `rgba(255, 252, 240, ${p.alpha})` : `rgba(${light}, ${p.alpha})`
    c.lineWidth = s.size * (0.4 + p.alpha * 0.6)
    c.beginPath()
    c.moveTo(px, py)
    c.lineTo(px - Math.cos(s.angle) * len, py - Math.sin(s.angle) * len)
    c.stroke()
  }
}
function drawRing(c: CanvasRenderingContext2D, x: number, y: number, age: number, life: number, radius: number, light: string) {
  const p = age / life
  if (p <= 0 || p >= 1) return
  c.strokeStyle = `rgba(${light}, ${(1 - p) ** 2 * 0.9})`
  c.lineWidth = 1 + (1 - p) * 9
  c.beginPath()
  c.arc(x, y, ease.outCubic(p) * radius, 0, Math.PI * 2)
  c.stroke()
}

function draw() {
  const canvas = canvasRef.value
  const c = canvas?.getContext('2d')
  if (!canvas || !c) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  // 改尺寸会清掉变换，要放在后面（铁律 #17）
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, w, h)
  c.globalCompositeOperation = 'lighter'
  const { x, y } = center.value
  const now = t.value
  const light = LIGHT[plan.top]
  const reach = Math.max(w, h)

  // 蓄力：光点被吸向卡包，越来越快
  if (now < REVEAL_TIMING.PACK_MS + 200) {
    for (const s of gather) {
      const p = (now / (900 - s.speed * 260) + s.tint) % 1
      const dist = (1 - p * p) * reach * (0.3 + s.speed * 0.16)
      const a = Math.sin(Math.PI * p) * (0.25 + leak.value * 0.75)
      const len = 3 + p * 20 * leak.value
      c.strokeStyle = `rgba(${light}, ${a.toFixed(3)})`
      c.lineWidth = s.size * 0.7
      c.beginPath()
      c.moveTo(x + Math.cos(s.angle) * dist, y + Math.sin(s.angle) * dist)
      c.lineTo(x + Math.cos(s.angle) * (dist + len), y + Math.sin(s.angle) * (dist + len))
      c.stroke()
    }
  }
  const openAt = REVEAL_TIMING.PACK_MS + REVEAL_TIMING.TEAR_MS
  drawSparks(c, spray, x, y - 90, now - openAt + 90, 900, reach * 0.42, light)
  drawRing(c, x, y - 40, now - openAt, 620, reach * 0.55, light)

  for (const e of plan.events) {
    const slot = slots.value[e.index]
    if (!slot) continue
    if (e.tier === 'glow') {
      const age = now - e.fxAt + REVEAL_TIMING.GLOW_FLIP_MS * 0.4
      drawSparks(c, pop, slot.x, slot.y, age, 640, slot.w * 1.7, LIGHT.glow)
      drawRing(c, slot.x, slot.y, age, 460, slot.w * 1.25, LIGHT.glow)
    } else if (e.tier === 'burst' && now < e.endAt) {
      const age = now - e.fxAt
      drawSparks(c, blast, x, y, age, 1150, reach * 0.62, LIGHT.burst)
      drawRing(c, x, y, age, 700, reach * 0.62, LIGHT.burst)
      drawRing(c, x, y, age - 130, 760, reach * 0.5, LIGHT.burst)
    }
  }
  // 停住后缓缓飘落的金屑
  const calm = state.value.burst ? state.value.burst.named * (1 - state.value.burst.release) : 0
  if (calm > 0) {
    for (const s of gather) {
      const p = (clock.value / (5200 + s.speed * 2600) + s.tint) % 1
      const px = w * ((s.angle / 6.283 + 1) % 1) + Math.sin(clock.value / 900 + s.angle * 5) * 16
      const flicker = 0.55 + 0.45 * Math.sin(clock.value / 170 + s.angle * 9)
      c.fillStyle = `rgba(${LIGHT.burst}, ${(Math.sin(Math.PI * p) * flicker * calm * 0.85).toFixed(3)})`
      c.beginPath()
      c.arc(px, p * h, s.size * 0.75, 0, Math.PI * 2)
      c.fill()
    }
  }
}

// ── 播放 ──
let raf = 0
let last = 0
/** 音效已经播到的时刻 */
let heard = -1
let stops: (() => void)[] = []

function play(cue: Pick<RevealCue, 'name' | 'gain' | 'rate'>) {
  if (!props.sound) return
  const stop = playGachaClip(cue.name, cue.gain, cue.rate)
  // 只有铺垫的长音需要在快进时掐掉
  if (stop && (cue.name === 'charge' || cue.name === 'omen')) stops.push(stop)
  if (cue.name === 'omen') duckMusic((REVEAL_TIMING.OMEN_MS + REVEAL_TIMING.RISE_MS + 2200) / 1000)
}
function frame() {
  for (const cue of cuesBetween(cues, heard, t.value)) play(cue)
  heard = t.value
  draw()
}
function loop(ts: number) {
  // 卡顿时限幅，避免跳过关键画面
  const dt = last ? Math.min(64, ts - last) : 0
  last = ts
  clock.value += dt
  if (!waiting.value) {
    const gate = plan.gates.find(g => g > t.value) ?? plan.duration
    t.value = Math.min(gate, t.value + dt)
  }
  frame()
  if (state.value.done) emit('finished')
  else raf = requestAnimationFrame(loop)
}
/** 跳到某一刻，中间的音效不补播 */
function seek(to: number) {
  stops.forEach(stop => stop())
  stops = []
  t.value = to
  heard = to - 0.01
}
/** 停住时点击继续，其余时候快进到下一个看点 */
function onTap() {
  // 点购买时的连击不算
  if (t.value < 250) return
  if (waiting.value) t.value += 1
  else seek(nextStop(t.value, plan))
}
function skip() {
  if (t.value >= plan.duration) return
  seek(plan.duration)
  play({ name: 'skip' })
}

onMounted(() => {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    emit('finished')
    return
  }
  for (const card of cards) new Image().src = card.art
  measure()
  window.addEventListener('resize', measure)
  raf = requestAnimationFrame(loop)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('resize', measure)
})
</script>

<template>
  <div ref="root" class="reveal" data-testid="gacha-reveal" :data-phase="state.phase" :style="rootStyle" @click="onTap">
    <div class="title" :style="titleStyle">{{ title }}</div>

    <div class="fan" :style="fanStyle"></div>
    <div v-if="state.packVisible" class="pack" data-testid="gacha-pack" :style="packStyle">
      <div class="pack-aura"></div>
      <div class="pack-piece pack-main">
        <div class="pack-sigil">{{ skin.sigil }}</div>
        <div class="pack-name">{{ title }}</div>
        <div v-if="count" class="pack-count">{{ count }} 张</div>
        <div class="pack-sheen"></div>
      </div>
      <div class="pack-piece pack-strip" :style="stripStyle"></div>
      <div class="pack-seam"></div>
      <div class="pack-rip"></div>
    </div>

    <div class="stage" :class="{ single: cards.length === 1 }" :style="stageStyle">
      <div v-for="(row, r) in rows" :key="r" class="row">
        <div v-for="i in row" :key="i" class="slot" data-testid="gacha-reveal-card">
          <div class="entry" :style="entryStyle(i)">
            <div class="halo" :class="cards[i].cls" :style="haloStyle(i)"></div>
            <div class="card" :style="flipStyle(i)">
              <div class="face back"><span>{{ skin.sigil }}</span></div>
              <div class="face front" :class="cards[i].cls">
                <img :src="cards[i].art" :alt="cards[i].name" />
                <span class="rank" :class="`tag-${cards[i].rarity.toLowerCase()}`">{{ cards[i].rarity }}</span>
                <span v-if="cards[i].isNew" class="new">新</span>
                <span class="name">{{ cards[i].name }}</span>
                <div class="sheen" :style="sheenStyle(i)"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="veil" :style="veilStyle"></div>
    <template v-if="state.burst">
      <div class="rays" :style="raysStyle(0.009)"></div>
      <div class="rays thin" :style="raysStyle(-0.014)"></div>
    </template>
    <canvas ref="canvasRef" class="fx"></canvas>

    <template v-if="state.burst">
      <div class="word" :style="wordStyle">传说</div>
      <div class="big-box">
        <div class="big" :style="bigStyle">
          <div class="face back"><span>{{ skin.sigil }}</span></div>
          <div class="face front rarity-ssr">
            <img :src="cards[burstIndex].art" :alt="cards[burstIndex].name" />
            <div class="shine"></div>
            <div v-if="state.burst.wipe < 1" class="foil"></div>
            <div v-if="state.burst.wipe > 0 && state.burst.wipe < 1" class="foil-edge"></div>
          </div>
        </div>
        <div class="plate" data-testid="gacha-burst" :style="plateStyle">
          <div class="plate-row"><span class="tag tag-ssr">SSR</span><span class="plate-origin">{{ cards[burstIndex].origin }}</span></div>
          <div class="name">{{ cards[burstIndex].name }}</div>
          <div class="sub">{{ bigSub }}</div>
        </div>
      </div>
      <div v-if="waiting" class="hint" data-testid="gacha-hold-hint" :style="hintStyle">点击任意处继续</div>
    </template>

    <div class="flash" :style="flashStyle"></div>
    <button class="skip" data-testid="gacha-skip" @click.stop="skip">跳过</button>
  </div>
</template>

<style scoped>
.reveal {
  position: fixed;
  inset: 0;
  z-index: 200;
  overflow: hidden;
  background: radial-gradient(circle at 50% 46%, #2a2117 0%, #120e0a 55%, #060504 100%);
  will-change: transform;
  user-select: none;
}
.reveal > * {
  position: absolute;
}
.title,
.fan,
.fx,
.veil,
.rays,
.word,
.big-box,
.hint,
.flash,
.pack,
.stage {
  pointer-events: none;
}

.title {
  top: 22px;
  left: 0;
  right: 0;
  text-align: center;
  font-family: var(--display-font);
  font-size: 15px;
  letter-spacing: 0.2em;
  color: var(--c-gold);
}
.skip {
  right: 14px;
  top: 14px;
  z-index: 9;
  padding: 7px 16px;
  font-size: 12px;
  color: var(--c-text-dim);
  border: 1px solid var(--c-line-2);
  border-radius: 999px;
  background: rgba(10, 9, 7, 0.72);
}
.fx {
  inset: 0;
  z-index: 4;
  width: 100%;
  height: 100%;
}
.flash {
  inset: 0;
  z-index: 8;
  background: radial-gradient(circle at 50% 42%, #fffdf4 0%, rgba(var(--light), 0.86) 32%, rgba(var(--light), 0.28) 72%, rgba(var(--light), 0.1) 100%);
  mix-blend-mode: screen;
}

/* 卡包 */
.pack {
  left: 50%;
  top: 46%;
  z-index: 3;
  width: min(58vw, 30vh, 250px);
  aspect-ratio: 3 / 4.3;
}
.pack > * {
  position: absolute;
}
.pack-aura {
  inset: -46%;
  background: radial-gradient(closest-side, rgba(var(--light), 0.75), transparent);
  opacity: var(--leak);
}
.pack-piece {
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding-top: 12%;
  border-radius: 6px;
  color: var(--pack-seal);
  background:
    repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.16) 0 1px, transparent 1px 6px) 0 0 / 100% 6.5% no-repeat,
    repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.16) 0 1px, transparent 1px 6px) 0 100% / 100% 6.5% no-repeat,
    linear-gradient(100deg, rgba(255, 255, 255, 0.2) 0%, transparent 14%, transparent 80%, rgba(0, 0, 0, 0.4) 100%),
    linear-gradient(165deg, color-mix(in srgb, var(--pack-base) 72%, #fff) 0%, var(--pack-base) 48%, color-mix(in srgb, var(--pack-base) 55%, #000) 100%);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--pack-edge) 75%, transparent);
}
/* 上下两片沿同一条齿边分开 */
.pack-main {
  clip-path: polygon(0 15%, 7% 16.4%, 15% 14.6%, 24% 16.2%, 33% 14.8%, 42% 16.5%, 51% 14.7%, 60% 16.3%, 69% 14.5%, 78% 16.4%, 87% 14.8%, 94% 16.1%, 100% 15%, 100% 100%, 0 100%);
}
.pack-strip {
  transform-origin: 100% 15%;
  clip-path: polygon(0 0, 100% 0, 100% 15%, 94% 16.1%, 87% 14.8%, 78% 16.4%, 69% 14.5%, 60% 16.3%, 51% 14.7%, 42% 16.5%, 33% 14.8%, 24% 16.2%, 15% 14.6%, 7% 16.4%, 0 15%);
}
.pack-sigil {
  width: 50%;
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 1px solid var(--pack-edge);
  box-shadow: inset 0 0 0 5px color-mix(in srgb, var(--pack-base) 80%, #000), inset 0 0 0 6px color-mix(in srgb, var(--pack-edge) 60%, transparent), 0 0 26px rgba(var(--light), calc(var(--leak) * 0.8));
  font-family: var(--display-font);
  font-size: 44px;
  text-shadow: 0 0 18px rgba(var(--light), var(--leak));
}
.pack-name {
  font-family: var(--display-font);
  font-size: 15px;
  letter-spacing: 0.08em;
}
.pack-count {
  font-size: 12px;
  opacity: 0.75;
}
.pack-sheen,
.sheen,
.shine {
  position: absolute;
  inset: 0;
  background: linear-gradient(108deg, transparent 34%, rgba(255, 255, 255, 0.4) 48%, rgba(255, 255, 255, 0.08) 54%, transparent 64%) var(--sheen, 130%) 0 / 240% 100% no-repeat;
}
.pack-seam,
.pack-rip {
  left: 0;
  top: 15%;
  height: 3px;
  margin-top: -1px;
  background: #fffdf2;
  box-shadow: 0 0 10px 2px rgba(var(--light), 1), 0 0 34px 8px rgba(var(--light), 0.8);
}
.pack-seam {
  width: 100%;
  opacity: calc(var(--leak) * 0.75);
  transform: scaleX(var(--leak));
}
.pack-rip {
  width: var(--rip);
  opacity: var(--leak);
}
.fan {
  left: 50%;
  bottom: calc(54% + min(29vw, 15vh, 125px));
  z-index: 2;
  width: calc(min(58vw, 30vh, 250px) * 3);
  height: 60vh;
  transform-origin: 50% 100%;
  filter: blur(14px);
}
/* 裁切放在内层，外层的模糊才能柔化边缘 */
.fan::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(to top, rgba(var(--light), 0.95), rgba(var(--light), 0.3) 50%, transparent 92%);
  clip-path: polygon(35% 100%, 65% 100%, 100% 0, 0 0);
}

/* 卡阵 */
.stage {
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  --w: min(22.4vw, 17vh, 150px);
}
.stage.single {
  --w: min(56vw, 34vh, 260px);
}
.row {
  display: flex;
  gap: 8px;
}
.slot {
  position: relative;
  width: var(--w);
  aspect-ratio: 3 / 4;
  perspective: 700px;
}
.entry,
.card,
.halo,
.face {
  position: absolute;
  inset: 0;
}
.card {
  transform-style: preserve-3d;
}
.face {
  overflow: hidden;
  border-radius: 8px;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}
.face img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.back {
  display: grid;
  place-items: center;
  border: 1px solid var(--pack-edge);
  background:
    repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.05) 0 1px, transparent 1px 9px),
    repeating-linear-gradient(-45deg, rgba(255, 255, 255, 0.05) 0 1px, transparent 1px 9px),
    radial-gradient(circle, color-mix(in srgb, var(--pack-base) 80%, #fff) 0%, var(--pack-base) 45%, color-mix(in srgb, var(--pack-base) 45%, #000) 100%);
  box-shadow: inset 0 0 0 3px rgba(0, 0, 0, 0.35), inset 0 0 0 4px color-mix(in srgb, var(--pack-edge) 50%, transparent);
}
.back span {
  display: grid;
  place-items: center;
  width: 52%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--pack-edge) 80%, transparent);
  font-family: var(--display-font);
  font-size: 22px;
  color: var(--pack-seal);
}
.front {
  transform: rotateY(180deg);
  border: 1.5px solid var(--frame);
  background: #14120f;
}
.rarity-n { --frame: #6d6d75; }
.rarity-r { --frame: #4f8d70; }
.rarity-sr { --frame: #7db2ee; --halo: 132, 192, 255; }
.rarity-ssr { --frame: #f0cc78; --halo: 255, 206, 110; }
.halo {
  border-radius: 9px;
  box-shadow: 0 0 0 2px rgba(var(--halo, 0, 0, 0), 0.9), 0 0 22px 6px rgba(var(--halo, 0, 0, 0), 0.75), 0 0 54px 14px rgba(var(--halo, 0, 0, 0), 0.4);
}
.rank,
.new {
  position: absolute;
  top: 4px;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  line-height: 1.5;
}
.rank {
  left: 4px;
  background: rgba(8, 7, 5, 0.8);
}
.new {
  right: 4px;
  color: #2a1c06;
  background: linear-gradient(180deg, #ffe9b0, #dcae55);
}
.front .name {
  position: absolute;
  inset: auto 0 0;
  padding: 14px 3px 4px;
  overflow: hidden;
  font-size: 12px;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--c-text);
  background: linear-gradient(to top, rgba(6, 5, 4, 0.92) 30%, transparent);
}

/* 传说登场 */
.veil {
  inset: 0;
  z-index: 1;
  background: radial-gradient(circle at 50% 46%, rgba(66, 44, 14, 0.75) 0%, rgba(8, 5, 2, 0.93) 60%, #030201 100%);
}
.rays {
  z-index: 3;
  left: 50%;
  top: 46%;
  width: 170vmax;
  height: 170vmax;
  margin: -85vmax 0 0 -85vmax;
  mix-blend-mode: screen;
  background: conic-gradient(
    transparent 0deg, rgba(255, 214, 130, 0.6) 9deg, transparent 17deg 31deg, rgba(255, 214, 130, 0.35) 36deg, transparent 42deg 58deg,
    rgba(255, 226, 160, 0.7) 70deg, transparent 80deg 101deg, rgba(255, 214, 130, 0.4) 107deg, transparent 113deg 128deg,
    rgba(255, 214, 130, 0.65) 141deg, transparent 150deg 172deg, rgba(255, 226, 160, 0.4) 178deg, transparent 185deg 199deg,
    rgba(255, 214, 130, 0.7) 212deg, transparent 222deg 240deg, rgba(255, 214, 130, 0.35) 246deg, transparent 252deg 270deg,
    rgba(255, 226, 160, 0.65) 282deg, transparent 291deg 309deg, rgba(255, 214, 130, 0.4) 316deg, transparent 323deg 338deg,
    rgba(255, 214, 130, 0.5) 347deg, transparent 356deg
  );
  -webkit-mask-image: radial-gradient(circle, #000 4%, rgba(0, 0, 0, 0.55) 18%, transparent 46%);
  mask-image: radial-gradient(circle, #000 4%, rgba(0, 0, 0, 0.55) 18%, transparent 46%);
}
.rays.thin {
  background: repeating-conic-gradient(rgba(255, 236, 190, 0.34) 0deg 0.8deg, transparent 2deg 11deg, rgba(255, 236, 190, 0.2) 12deg 12.6deg, transparent 14deg 24deg);
}
.word {
  left: 50%;
  top: calc(46% - var(--big) * 0.667 - 0.75em);
  z-index: 5;
  font-family: var(--display-font);
  font-size: min(17vw, 11vh, 84px);
  line-height: 1.2;
  letter-spacing: 0.24em;
  text-indent: 0.24em;
  white-space: nowrap;
  color: transparent;
  background: linear-gradient(180deg, #fffbee 10%, #f6d68c 48%, #b8822f 90%);
  -webkit-background-clip: text;
  background-clip: text;
  filter: drop-shadow(0 0 18px rgba(255, 196, 90, 0.75));
}
.big-box {
  left: 50%;
  top: 46%;
  z-index: 5;
  width: 0;
  height: 0;
}
.big {
  position: absolute;
  width: var(--big);
  aspect-ratio: 3 / 4;
  transform-style: preserve-3d;
}
.big-box {
  perspective: 1100px;
}
.big .face {
  border-radius: 14px;
}
.big .front {
  transform: none;
  border-width: 2px;
  box-shadow: 0 0 34px rgba(255, 200, 100, 0.7), 0 0 100px rgba(255, 180, 70, 0.4);
}
.big .back {
  transform: rotateY(180deg);
  box-shadow: 0 0 40px 6px rgba(255, 200, 100, 0.8), inset 0 0 0 5px color-mix(in srgb, var(--pack-edge) 50%, transparent);
}
.big .back span {
  font-size: 64px;
}
.shine {
  --sheen: var(--shine);
  opacity: 0.7;
}
/* 金箔从左上往右下揭开 */
.foil,
.foil-edge {
  position: absolute;
  inset: 0;
}
.foil {
  background:
    repeating-linear-gradient(115deg, rgba(255, 255, 255, 0.28) 0 1px, transparent 1px 7px),
    linear-gradient(115deg, #b98738, #ffeebb 18%, #e6c070 32%, #fff6de 46%, #dcb4a4 58%, #ffe9ae 70%, #c4d3cf 82%, #b98738) var(--flow) 0 / 260% 100%;
  -webkit-mask-image: linear-gradient(135deg, transparent calc(var(--wipe) - 3%), #000 calc(var(--wipe) + 3%));
  mask-image: linear-gradient(135deg, transparent calc(var(--wipe) - 3%), #000 calc(var(--wipe) + 3%));
}
.foil-edge {
  background: linear-gradient(135deg, transparent calc(var(--wipe) - 16%), rgba(255, 224, 150, 0.7) calc(var(--wipe) - 4%), #fff var(--wipe), transparent calc(var(--wipe) + 5%));
}
.plate {
  position: absolute;
  top: calc(var(--big) * 0.667 + 16px);
  width: 90vw;
  text-align: center;
}
.plate-row {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
}
.plate-origin,
.plate .sub {
  font-size: 12px;
  color: var(--c-text-dim);
}
.plate .name {
  font-family: var(--display-font);
  font-size: 34px;
  line-height: 1.35;
  letter-spacing: 0.1em;
  text-indent: 0.1em;
  color: #ffeec2;
  text-shadow: 0 0 20px rgba(255, 196, 90, 0.7);
}
.hint {
  left: 0;
  right: 0;
  bottom: max(5%, 18px);
  z-index: 6;
  text-align: center;
  font-size: 13px;
  letter-spacing: 0.2em;
  color: var(--c-gold-2);
}
</style>
