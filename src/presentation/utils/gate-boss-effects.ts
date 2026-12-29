import { BOSS_IMPACT_MS, EASED_TITLES, type BossMoment } from './gate-boss.ts'
import { iris, irisColor } from './gate-dream-abyss.ts'
import { astralHalo, astralWard } from './gate-starfall.ts'
import { TAU, clamp, glow, ring } from './gate-effects.ts'
import { ray } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }
const gold = '#ffcc62'
const ice = '#62eaff'
const fire = '#ff5830'
function hue(b: BossMoment) {
  if (b.atlas === 'watcher') return irisColor(b.enraged)
  if (b.atlas === 'weaver') return '#ff9fdc'
  if (b.actor.mechanic === 'summon') return '#ffc65c'
  if (b.actor.mechanic === 'regen') return '#5af5d7'
  if (b.actor.mechanic === 'thorns') return '#ffc95f'
  if (b.actor.mechanic === 'armor' && b.actor.element === '火') return fire
  return b.actor.mechanic === 'shieldPhase' ? gold : b.enraged ? fire : ice
}

// 分叉位置固定，细小电弧按时间跳动；暂停和跳转都可复现。
export function bolt(c: Pen, a: Point, b: Point, t: number, color: string, width: number) {
  const tick = Math.floor(t / 55)
  const path = new Path2D()
  const dx = b.x - a.x,
    dy = b.y - a.y
  path.moveTo(a.x, a.y)
  for (let j = 1; j <= 16; j++) {
    const u = j / 16
    const k = Math.sin(j * 13.7 + tick * 2.1) * Math.sin(u * Math.PI) * 0.068
    const x = a.x + dx * u - dy * k,
      y = a.y + dy * u + dx * k
    path.lineTo(x, y)
    if (j % 5 === 3) {
      path.lineTo(x + dy * k * 1.9 + dx * 0.09, y + dy * 0.09 - dx * k * 1.9)
      path.moveTo(x, y)
    }
  }
  c.lineJoin = 'round'
  for (const line of [4, 1.6, 0.56]) {
    c.strokeStyle = line === 4 ? color + '45' : line > 1 ? color : '#fffce5'
    c.lineWidth = width * line
    c.stroke(path)
  }
}

/** 首领脚下落尘、空中蓄雷、狂暴气浪。位于角色后方。 */
export function bossBackdrop(
  c: Pen,
  b: BossMoment,
  x: number,
  y: number,
  size: number,
  t: number,
  fast: boolean,
) {
  const { phase, p } = b
  const color = hue(b)
  c.save()
  c.translate(x, y)
  if (b.atlas === 'empyrean') {
    astralHalo(c, b, size, t, fast)
    c.restore()
    return
  }
  const landing = phase === 'arrival' ? clamp((p - 0.38) / 0.62) : 0
  if (landing > 0 || phase === 'fall') {
    const k = landing || p
    c.save()
    c.globalAlpha *= Math.sin(k * Math.PI)
    for (let j = 0; j < 3; j++) {
      const r = size * (0.14 + k * 0.55 - j * 0.05)
      ring(c, 0, -size * 0.04, r, r * 0.17, color, 3 - j)
    }
    for (let j = 0; j < (fast ? 8 : 28); j++) {
      const speed = 0.12 + (0.42 * (j % 7)) / 6
      const dx = (j % 2 ? 1 : -1) * size * (0.13 + k * speed)
      const dy = -size * (0.02 + 4 * k * (1 - k) * (0.06 + (j % 5) * 0.042))
      ray(c, dx, dy, dx * 1.06, dy - 4, 2 + (j % 4), j % 3 ? '#362334' : color)
    }
    c.restore()
  }
  if (b.enraged || phase === 'charge' || phase === 'release' || phase === 'arrival') {
    const power = phase === 'enrage' ? Math.sin(p * Math.PI) : 0.34
    glow(c, 0, -size * 0.32, size * 0.73, color, power)
    if (!fast && phase !== 'fall') {
      for (let i = 0; i < 23; i++) {
        const f = (i * 0.69 + t * 0.00087) % 1
        const px = (i % 2 ? 1 : -1) * size * (0.24 + (i % 8) * 0.032 + Math.sin(f * 5 + i) * 0.035)
        const py = -size * f * 0.71
        c.fillStyle = color + 'ac'
        c.fillRect(px, py, 1.5 + (i % 3), 3 + (i % 5))
      }
    }
  }
  if (phase === 'enrage') {
    const r = size * (0.12 + p * 0.63)
    c.globalAlpha *= Math.sin(p * Math.PI)
    ring(c, 0, -size * 0.34, r, r, '#ffb96b', 3)
    c.translate(0, -size * 0.34)
    for (let j = 0; j < 26; j++) {
      c.rotate(TAU / 26)
      ray(c, r * 0.5, 0, r * (1.35 + (j % 4) * 0.14), -16, j % 2 ? 6 : 3, j % 2 ? fire : '#ffb259')
    }
  }
  c.restore()
}

function hex(c: Pen, x: number, y: number, r: number, fill: string, stroke: string) {
  c.beginPath()
  for (let i = 0; i < 6; i++) c.lineTo(x + r * Math.cos((i * TAU) / 6), y + r * Math.sin((i * TAU) / 6))
  c.closePath()
  c.fillStyle = fill
  c.fill()
  c.strokeStyle = stroke
  c.lineWidth = 1.4
  c.stroke()
}

/** 金甲展开与破盾用同一组蜂巢位置。退场时碎片按各自的冲量分离，克制到期时倒着合拢。 */
function ward(c: Pen, b: BossMoment, size: number, t: number, tint = gold) {
  const broken = b.phase !== 'guard'
  const p = b.phase === 'restored' ? 1 - b.p : broken ? b.p : 0
  const r = size * 0.071
  c.globalAlpha *= broken ? 1 - p * p : b.cue ? 0.82 : 0.45 + 0.1 * Math.sin(t / 175)
  for (let i = -3; i <= 3; i++)
    for (let j = -1; j <= 1; j++) {
      if (Math.abs(i) === 3 && j === 1) continue
      const dx = i * 1.53 * r
      const dy = (j + Math.abs(i % 2) * 0.5) * 1.77 * r
      const drift = Math.sin(i * 41 + j * 16)
      const impulse = p * (1.1 + drift * 0.55)
      c.save()
      c.translate(
        dx * (1 + impulse) + drift * size * p * 0.24,
        dy * (1 + impulse) + size * (0.45 * p * p - 0.32 * p),
      )
      c.rotate(drift * p * 4)
      const scale = broken ? 1 - p * 0.79 : 1
      c.scale(scale, scale)
      if (broken) {
        for (let side = 0; side < 3; side++) {
          c.rotate(TAU / 3)
          c.beginPath()
          c.moveTo(0, p * r * 0.66)
          c.lineTo(-r * 0.76, r * (0.67 + p))
          c.lineTo(r * 0.5, r * (0.84 + p))
          c.closePath()
          c.fillStyle = side ? tint + 'b5' : '#ffffd2'
          c.fill()
        }
      } else hex(c, 0, 0, r, '#ffc33620', tint)
      c.restore()
    }
  if (broken || b.cue) {
    glow(c, 0, 0, size * 0.51, tint, 1 - b.p)
    ring(c, 0, 0, size * (0.26 + b.p * 0.32), size * (0.19 + b.p * 0.29), '#fff6d3', 2.6)
  }
}

/** 减伤亮起：重甲是向炉心收束的火环，冰甲和援军庇护是展开的六棱晶面。 */
function carapace(c: Pen, b: BossMoment, size: number, fast: boolean) {
  const tint = hue(b)
  const hot = tint === fire
  const p = b.p
  const pulse = Math.sin(p * Math.PI)
  const r = size * (hot ? 0.126 : 0.187)
  c.save()
  c.translate(0, size * (hot ? 0.115 : 0.088))
  c.globalAlpha *= clamp((1 - p) * 4)
  glow(c, 0, 0, r * 1.84, tint, 0.28 + pulse * 0.35)
  if (hot) {
    c.rotate(fast ? 0 : 1.6 * p)
    const radius = r * (1.28 - p * 0.48)
    ring(c, 0, 0, radius, radius, '#ff7026', 5)
    ring(c, 0, 0, radius, radius, '#fff9ae', 1.6)
    for (let i = 0; i < 8; i++) {
      c.rotate(TAU / 8)
      const a = radius * 1.12
      ray(c, a, 0, a * 1.19, a * 0.66, 4, '#ff6014')
      ray(c, a, 0, a * 1.17, a * 0.54, 1.7, '#ffe690')
      if (!fast) {
        const d = radius * (1 + ((1 - p + i * 0.37) % 1) * 1.6)
        ray(c, d, 0, d * 1.07, -d * 0.29, 1.6, '#ffdb6e')
      }
    }
    glow(c, 0, 0, r * 0.88, '#fff8b4', 0.48 + pulse * 0.5)
  } else {
    const edge = r * (0.72 + 0.34 * Math.sin(Math.PI * Math.min(p * 1.8, 0.5)))
    c.rotate(Math.PI / 6)
    hex(c, 0, 0, edge, tint + '30', tint)
    hex(c, 0, 0, edge * 0.86, '#9cfbff23', '#e3ffff')
    for (let i = 0; i < 6; i++) {
      c.rotate(TAU / 6)
      ray(c, 0, 0, edge * 1.17, 0, 2.3, '#f6ffff')
      for (const sign of [-1, 1]) ray(c, edge * 0.53, 0, edge * 0.77, edge * sign * 0.22, 1.6, tint)
      if (!fast) {
        const d = edge * (1.11 + p * 0.44)
        ray(c, d, 0, d + r * 0.38, 0, 2.6, '#d7ffff')
      }
    }
  }
  c.restore()
}

export function bossFront(
  c: Pen,
  b: BossMoment,
  x: number,
  y: number,
  size: number,
  t: number,
  fast: boolean,
) {
  const { phase, p } = b
  const color = hue(b)
  c.save()
  c.translate(x, y - size * 0.325)
  if (phase === 'break' || phase === 'guard') {
    if (b.atlas === 'empyrean') astralWard(c, b, size, t, fast)
    else ward(c, b, size, t)
  }
  if (phase === 'armor') carapace(c, b, size, fast)
  if (phase === 'eased' || phase === 'restored') ward(c, b, size, t, color)
  if (phase === 'thorns') {
    glow(c, 0, size * 0.09, size * 0.19, '#ff9d23', 1 - p * 0.7)
    if (!fast) {
      c.save()
      c.globalAlpha *= 1 - p * p
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const x = side * size * 0.31
          const y = (i - 2) * size * 0.055 + 0.05 * size
          const endX = side * size * (0.4 + p * 0.095)
          const endY = y + (i - 2) * size * 0.058
          ray(c, x, y, endX, endY, size * 0.015, '#f7293d')
          ray(c, x, y, endX, endY, size * 0.006, '#ffce79')
        }
      }
      c.restore()
    }
  }
  if (phase === 'fall' && !fast) {
    // 收刀沿最后一击的来向划过。持续伤害没有动作目标时仍由死亡事件独立退场。
    const flank = b.finisher ? (b.finisher.slot % 3) - 1 : 0
    const spread = clamp((p - 0.12) / 0.54)
    if (b.actor.mechanic === 'enrage' && b.atlas !== 'watcher') {
      c.save()
      c.globalAlpha *= Math.sin(p * Math.PI)
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6 + 0.33
        const r = size * (0.16 + p * 0.36)
        bolt(
          c,
          { x: Math.cos(a) * r * 0.29, y: Math.sin(a) * r * 0.19 },
          { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.65 },
          t,
          i % 2 ? color : ice,
          1.6,
        )
      }
      c.restore()
    }
    c.save()
    c.globalAlpha *= Math.sin(Math.PI * clamp(p / 0.64))
    c.rotate(flank === 1 ? 0.57 : -0.57)
    const length = size * (0.18 + 0.68 * (1 - (1 - spread) ** 4))
    for (const side of [-1, 1]) {
      ray(c, 0, 0, side * length, 0, size * 0.046 * (1 - spread), color)
      ray(c, 0, 0, side * length, 0, size * 0.021 * (1 - spread), '#fffce0')
    }
    c.restore()
    if (spread > 0 && spread < 1) {
      c.save()
      c.globalAlpha *= Math.sin(spread * Math.PI)
      const radius = size * (0.14 + 0.6 * spread)
      for (let i = 0; i < 20; i++) {
        c.rotate(TAU / 20)
        ray(
          c,
          radius,
          0,
          radius + size * (0.07 + (i % 4) * 0.05),
          0,
          i % 2 ? 1 : 3,
          i % 2 ? color : '#fff7d3',
        )
      }
      c.restore()
    }
  }
  if (b.atlas === 'watcher') iris(c, b, size, t, fast)
  else if (phase === 'charge' || phase === 'release' || phase === 'interrupt') {
    const interrupt = phase === 'interrupt'
    const release = phase === 'release'
    const pulse = 0.9 + 0.1 * Math.sin(t / 61)
    const k = interrupt ? 1 - p : release ? 1 - p * p : 1
    const r = size * (release ? 0.108 : 0.066) * pulse * k
    c.globalAlpha *= k
    const orb = { x: 0, y: -size * (release ? 0.21 - p * 0.36 : 0.21) }
    for (const side of [-1, 1]) {
      const fist = { x: side * size * 0.235, y: -size * 0.188 }
      if (!fast) bolt(c, fist, orb, t + side * 71, color, 2)
      glow(c, fist.x, fist.y, r * 1.8, color, 0.72)
    }
    glow(c, orb.x, orb.y, r * 2.2, color, 0.96)
    glow(c, orb.x, orb.y, r, '#ffffff', 1)
    c.translate(orb.x, orb.y)
    for (let i = 0; i < 3; i++) {
      c.rotate(t * 0.003 + TAU / 3)
      ring(c, 0, 0, r * 1.8, r * 0.6, i === 2 ? '#fff4c4' : color, 1.9)
    }
  }
  if (phase === 'enrage' || phase === 'fall') {
    const k = clamp(1 - Math.abs(p - 0.34) * 3.4)
    glow(c, 0, 0, size * 0.6, color, 0.86 * k)
    glow(c, 0, 0, size * 0.26, '#fff8cb', k)
    if (!fast) {
      c.globalAlpha *= k
      for (let i = 0; i < 12; i++) {
        c.rotate(TAU / 12)
        ray(c, 0, 0, size * 0.52, 0, 4, '#fff6c1')
      }
    }
  }
  c.restore()
}

/** 按不规则三角块切开当前帧，每块独立旋转、抛出和下坠。 */
export function collapse(
  c: Pen,
  image: CanvasImageSource,
  src: { x: number; y: number; w: number; h: number },
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
) {
  const u = clamp((p - 0.2) / 0.8)
  c.save()
  c.translate(x - w / 2, y - h)
  c.globalAlpha *= 1 - u * u
  const point = (i: number, j: number) => ({
    x: (w * (i + (i > 0 && i < 6 ? 0.27 * Math.sin(i * 35 + j * 17) : 0))) / 6,
    y: (h * (j + (j > 0 && j < 4 ? 0.27 * Math.cos(i * 21 + j * 8) : 0))) / 4,
  })
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 4; j++) {
      const a = point(i, j),
        b = point(i + 1, j),
        d = point(i, j + 1),
        e = point(i + 1, j + 1)
      for (const third of [b, d]) {
        const cx = (a.x + e.x + third.x) / 3,
          cy = (a.y + e.y + third.y) / 3
        const s = Math.sin(i * 31 + j * 7 + (third === d ? 2 : 0))
        const v = clamp(u * (1.23 + 0.2 * s))
        if (v >= 1) continue
        c.save()
        c.translate(
          cx + (cx - w * 0.5 + s * w * 0.18) * v * 0.93,
          cy + h * (1.5 * v * v - (0.74 + s * 0.42) * v),
        )
        c.rotate(v * s * 3.8)
        c.scale(1 - v * v, 1 - v * v)
        c.translate(-cx, -cy)
        c.beginPath()
        c.moveTo(a.x, a.y)
        c.lineTo(e.x, e.y)
        c.lineTo(third.x, third.y)
        c.closePath()
        c.clip()
        // 只取碎片外接矩形，避免在手机上为每一块反复绘制完整首领。
        const left = Math.min(a.x, e.x, third.x)
        const top = Math.min(a.y, e.y, third.y)
        const width = Math.max(a.x, e.x, third.x) - left
        const height = Math.max(a.y, e.y, third.y) - top
        c.drawImage(
          image,
          src.x + (left * src.w) / w,
          src.y + (top * src.h) / h,
          (width * src.w) / w,
          (height * src.h) / h,
          left,
          top,
          width,
          height,
        )
        c.restore()
      }
    }
  c.restore()
}

export function thunderHit(c: Pen, b: BossMoment, from: Point, to: Point, age: number, fast: boolean) {
  const color = hue(b)
  const p = age / BOSS_IMPACT_MS
  c.save()
  c.globalAlpha *= 1 - p * p
  if (!fast && p < 0.69) {
    bolt(c, from, to, age, color, 4)
    bolt(c, { x: from.x + 27, y: from.y - 18 }, to, age + 176, color, 1.5)
  }
  glow(c, to.x, to.y, 76, color, 1 - p)
  ring(c, to.x, to.y + 20, 25 + p * 55, 9 + p * 18, color, 3 - 2 * p)
  c.restore()
}

/** 题字只占上下两阵之间的留白。蓄力范围与回合仍由原预告栏给出。 */
export function bossTitle(c: Pen, b: BossMoment, w: number, h: number, fast: boolean) {
  if (fast || !b.cue) return
  const { phase, p } = b
  const title =
    phase === 'arrival'
      ? b.actor.name
      : phase === 'break'
        ? '破盾'
        : phase === 'enrage'
          ? '狂暴'
          : phase === 'fall'
            ? '击破'
            : phase === 'eased'
              ? EASED_TITLES[b.actor.mechanic!]
              : undefined
  const astralTitles: Partial<Record<BossMoment['phase'], string>> = {
    guard: '星盘护盾',
    break: '星盘破碎',
    fall: '幻象消散',
  }
  const caption = b.atlas === 'empyrean' ? (astralTitles[phase] ?? title) : title
  if (!caption) return
  const color = hue(b)
  const a = phase === 'fall' ? clamp((p - 0.42) * 6) : clamp(p * 6)
  const k = a * clamp((1 - p) * 6)
  const compact = b.actor.mechanic === 'summon' && phase === 'fall'
  const y = h * 0.51
  c.save()
  c.globalAlpha *= k
  c.translate(w * 0.5, y + 7 * (1 - a))
  if (compact) c.scale(0.48, 0.73)
  const r = w * 0.49
  const g = c.createLinearGradient(-r, 0, r, 0)
  g.addColorStop(0, '#10091900')
  g.addColorStop(0.32, '#100919ed')
  g.addColorStop(0.68, '#100919ed')
  g.addColorStop(1, '#10091900')
  c.fillStyle = g
  const height = Math.min(h * 0.05, 35)
  c.fillRect(-r, -height, r * 2, height * 2)
  for (const side of [-1, 1]) {
    ray(c, side * w * 0.24, -height, side * r * a, -height, 1.6, color)
    ray(c, side * w * 0.24, height, side * r * a, height, 1.6, color)
    ray(c, side * w * 0.27, 0, side * w * 0.43, 0, 2, color)
  }
  c.font = '900 ' + Math.round(height * (b.finisher ? 0.87 : 1.02)) + 'px STKaiti, KaiTi, serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = '#fff2ca'
  c.shadowColor = color
  c.shadowBlur = 9
  c.fillText(caption.split('').join(' '), 0, b.finisher ? -height * 0.24 : 0, w * 0.53)
  if (b.finisher) {
    const actor = b.finisher.name
    c.translate(0, height * 0.52)
    c.scale(compact ? 1.55 : 1, compact ? 1.25 : 1)
    c.font = 'bold ' + Math.round(height * 0.42) + 'px "Microsoft YaHei", sans-serif'
    c.fillStyle = '#ffeab9'
    c.shadowBlur = 3
    c.fillText('终击 · ' + actor, 0, 0, w * 0.52)
  }
  c.restore()
}
