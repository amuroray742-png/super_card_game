import { gateStanceFrame, gateVictoryFrame, gateFrame, type GateSprite } from '../../core/config/art.ts'
import type { BattleUnitRosterEntry } from '../../core/model/types.ts'
import type { BattleTimeline, BattleState } from './battle-timeline.ts'
import { clamp, glow, label, PALETTE, ring, TAU } from './gate-effects.ts'
import { ray } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Anchor = { x: number; y: number; size: number }
type Actor = { sprite: GateSprite; image: CanvasImageSource }

export function victoryAt(tl: BattleTimeline, t: number) {
  const end = tl.duel?.mvp?.at ?? tl.duration
  if (tl.victoryAt === undefined || t < tl.victoryAt || t >= end) return
  return (t - tl.victoryAt) / (end - tl.victoryAt)
}

export function celebratingTeam(tl: BattleTimeline, state: BattleState) {
  return tl.roster.filter((u) => u.side === 'ally' && state.units[u.id].visible && state.units[u.id].alive)
}

/** 前排中央先举手，左右与后排随后响应。坐标从原阵位过渡，空槽不补位。 */
export function victoryPose(
  u: BattleUnitRosterEntry,
  home: Anchor,
  w: number,
  h: number,
  p: number,
  fast: boolean,
) {
  const rank = Math.floor(u.slot / 3),
    side = (u.slot % 3) - 1
  const step = fast ? 1 : clamp((p - 0.06 * rank - 0.035 * Math.abs(side)) / 0.87)
  const turn = 1 - (1 - clamp(step / 0.42)) ** 3
  const rise = clamp((step - 0.19) / 0.29)
  const jump = 4 * rise * (1 - rise)
  const frame: 0 | 1 | 2 = step < 0.19 ? 0 : step < 0.76 ? 1 : 2
  const size = home.size + (Math.min(w * 0.315, h * 0.198) - home.size) * turn
  const y = home.y + ((0.593 + rank * 0.27) * h - home.y) * turn
  return {
    x: home.x + (w * (0.5 + 0.31 * side) - home.x) * turn,
    y,
    size,
    frame,
    lift: jump * size * (rank ? 0.12 : 0.175),
    land: clamp((step - 0.45) / 0.2),
  }
}

function fanfare(c: Pen, w: number, h: number, p: number, fast: boolean) {
  const y = h * 0.227
  const a = fast ? 1 : clamp(p * 6)
  c.save()
  c.globalAlpha = a
  const shade = c.createLinearGradient(0, 0, 0, h)
  shade.addColorStop(0, '#130b22ba')
  shade.addColorStop(0.65, '#21113068')
  shade.addColorStop(1, '#140c1ac4')
  c.fillStyle = shade
  c.fillRect(0, 0, w, h)
  if (!fast) {
    c.save()
    c.translate(w / 2, y)
    c.rotate(p * 0.29)
    for (let i = 0; i < 30; i++) {
      c.rotate(TAU / 30)
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(90 + w * 0.36, 6)
      c.lineTo(110 + w * 0.42, 16)
      c.fillStyle = i % 2 ? '#ffcf6819' : '#ffe6a52c'
      c.fill()
    }
    c.restore()
    for (let i = 0; i < 64; i++) {
      const v = (p * 0.83 + i * 0.618) % 1
      const x = w * ((i * 0.383 + p * 0.05) % 1) + Math.sin(i + v * 12) * 10
      c.fillStyle = i % 5 === 0 ? '#ff8866' : i % 2 === 0 ? '#ffe194' : '#fff7db'
      c.fillRect(x, v * h, 1 + Math.abs(Math.cos(i + v * 9)) * 3, (i % 3) + 2)
    }
  }
  glow(c, w * 0.5, y, w * 0.53, '#ffb843', 0.57)
  c.translate(w / 2, y)
  const scale = fast ? 1 : 0.75 + 0.25 * a + 0.08 * Math.sin(a * Math.PI)
  c.scale(scale, scale)
  const r = Math.min(w * 0.215, h * 0.124)
  ring(c, 0, 0, r, r, '#ffe1a8c9', 1.6)
  ring(c, 0, 0, r * 0.93, r * 0.93, '#ffca6595', 1)
  c.save()
  c.rotate(-0.036)
  const ink = c.createLinearGradient(-w * 0.5, 0, w * 0.5, 0)
  for (const [offset, alpha] of [
    [0, '00'],
    [0.25, 'f7'],
    [0.75, 'f7'],
    [1, '00'],
  ] as const)
    ink.addColorStop(offset, '#401528' + alpha)
  c.fillStyle = ink
  c.fillRect(-w / 2, -r * 0.63, w, r * 1.26)
  for (const s of [-1, 1]) {
    ray(c, -w * 0.42, s * r * 0.63, w * 0.42, s * r * 0.63, 1.4, '#ffd380')
    const x = s * w * 0.295
    for (let j = 0; j < 3; j++) ray(c, x + j * s * 7, -8, x + j * s * 7 - s * 6, 8, 2.5, '#ffdf86')
  }
  c.fillStyle = '#fff2be'
  c.strokeStyle = '#793a1c'
  c.lineWidth = 4
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = '900 ' + Math.round(r * 0.9) + 'px "STKaiti","KaiTi",serif'
  c.shadowColor = '#ffb047'
  c.shadowBlur = 10
  c.strokeText('胜 利', 0, 1)
  c.fillText('胜 利', 0, 1)
  c.restore()
  c.restore()
}

export function drawVictory(
  c: Pen,
  w: number,
  h: number,
  p: number,
  fast: boolean,
  team: BattleUnitRosterEntry[],
  positions: Map<string, Anchor>,
  actors: Map<string, Actor>,
  stances: Map<string, HTMLImageElement>,
  cheers: Map<string, HTMLImageElement>,
) {
  fanfare(c, w, h, p, fast)
  for (const u of team) {
    const { x, y, size, frame, lift, land } = victoryPose(u, positions.get(u.id)!, w, h, p, fast)
    const { image, sprite } = actors.get(u.id)!
    const sheet = cheers.get(u.id),
      stance = stances.get(u.id)
    const src = sheet
      ? gateVictoryFrame(frame)
      : stance
        ? gateStanceFrame([0, 1, 3][frame])
        : gateFrame(sprite, frame === 1 ? 2 : 0)
    const color = PALETTE[u.element]
    c.save()
    ring(c, x, y, size * 0.356, size * 0.066, '#170d19b0', 6)
    ring(c, x, y, size * 0.356, size * 0.066, color, 1.3)
    glow(c, x, y - size * 0.36, size * 0.64, color, 0.26)
    if (land > 0 && land < 1) {
      c.save()
      c.globalAlpha = 1 - land
      ring(c, x, y, size * (0.31 + land * 0.2), size * 0.09, '#fff8cc', 3)
      c.restore()
    }
    c.imageSmoothingEnabled = false
    c.drawImage(
      sheet ?? stance ?? image,
      src.x,
      src.y,
      src.w,
      src.h,
      Math.round(x - size / 2),
      Math.round(y - size - lift),
      Math.round(size),
      Math.round(size),
    )
    const font = Math.min(14, Math.floor((w * 0.285) / u.name.length))
    label(c, u.name, x, y + 20, '#fff2c5', font)
    c.restore()
  }
}
