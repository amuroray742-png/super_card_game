import type { GateWeapon } from '../../core/config/art.ts'
import type { BattleLogEntry } from '../../core/model/types.ts'
import type { Cast, Contact } from './gate-director.ts'
import { clamp, glow, projectile, ring, TAU } from './gate-effects.ts'

type Point = { x: number; y: number }
type Pen = CanvasRenderingContext2D
// 飞行时间、发射后坐力、音效起止频率。枪矢直接出手，药瓶、木鸟走高弧线。
const launches = {
  arrow: [138, 0.055, 1100, 290],
  gear: [158, 0.06, 380, 845],
  bird: [174, 0.025, 680, 1320],
  vial: [167, 0.026, 910, 1380],
  arc: [114, 0.075, 1370, 122],
  pistol: [86, 0.13, 220, 38],
  music: [155, 0.024, 784, 740],
  fan: [135, 0.03, 256, 612],
  seal: [145, 0.038, 335, 660],
} as const
export type Missile = keyof typeof launches
export function missile(kind: GateWeapon | undefined, e: BattleLogEntry) {
  if (!kind || !Object.hasOwn(launches, kind)) return
  if (e.kind === 'damage' || (kind === 'vial' && e.kind === 'heal') || kind === 'music' || kind === 'fan')
    return kind as Missile
}
export function launchAt(kind: Missile, start: number, hit: number) {
  return hit - Math.min(launches[kind][0], (hit - start) * 0.59)
}
export function weaponShot(cast: Cast) {
  if (!cast.weapon || cast.leap) return
  for (const ev of cast.targets) {
    const kind = missile(cast.weapon.kind, ev.entry)
    if (kind)
      return {
        kind,
        at: launchAt(kind, cast.at, ev.at),
        hit: ev.at,
        target: ev.entry.targetId,
        tones: launches[kind],
      }
  }
}
/** 用各自的真实举弓、蓄力、发射、收招姿势衔接本人待机。镜像沿用同一个发射时刻。 */
export function shotPose(shot: NonNullable<ReturnType<typeof weaponShot>>, cast: Cast, t: number) {
  const lead = clamp((t - cast.at) / Math.max(1, shot.at - cast.at))
  const recoil = clamp((t - shot.at) / Math.max(1, Math.min(265, cast.end - shot.at)))
  const bow = shot.kind === 'arrow'
  const frame = lead < 0.34 ? 0 : lead < (bow ? 0.64 : 1) ? 1 : (bow ? lead < 1 : recoil < 0.34) ? 2 : 3
  const push = Math.sin(Math.PI * recoil ** 0.6) * shot.tones[1]
  const advance = 0.07 * lead ** 2 * (1 - recoil) - push
  return {
    frame,
    advance,
    rest: lead < 0.14 || recoil >= 0.7,
    stance: lead < 0.14 ? 2 : lead < 0.42 ? 0 : lead < 1 ? 3 : recoil < 0.7 ? 1 : recoil < 0.86 ? 3 : 2,
  }
}
/** 起跳前举兵器，回程卸力后才站稳。残影按采样时间独立选帧。 */
export function transitionFrame(leap: NonNullable<Cast['leap']>, t: number) {
  if (t < leap.start + (leap.takeoff - leap.start) * 0.36) return 3
  const back = (t - leap.recoil) / Math.max(1, leap.end - leap.recoil)
  if (back > 0.86) return 2
  if (back > 0.58) return 0
  if (back > 0.34) return 1
}
/** 受击硬直先停顿、再回弹。只有实际扣血参与位移，方向由施受双方的战场坐标决定。 */
export function staggerAt(hit: Contact, from: Point, to: Point, t: number, fast: boolean) {
  const hard = hit.kind === 'heavy' || hit.kind === 'crit'
  const p = clamp((t - hit.at) / (hard ? 255 : 184))
  const dx = to.x - from.x,
    dy = to.y - from.y
  const kick = p < 0.16 ? 1 - (1 - p / 0.16) ** 3 : p < 0.33 ? 1 : (1 - (p - 0.33) / 0.67) ** 2
  const range =
    ((hit.target.mechanic ? 3 : hard ? 14 : 8) * (fast ? 0.42 : 1) * kick) / Math.max(1, Math.hypot(dx, dy))
  return { x: dx * range, y: dy * range, frame: Math.min(4, Math.floor(p * 5)) }
}
export function defense(e: BattleLogEntry) {
  if (e.kind === 'guard') return { id: e.actorId, kind: 'guard' as const }
  if (e.kind !== 'damage' || e.immuneElement) return
  if (e.shieldState?.broken) return { id: e.targetId, kind: 'break' as const }
  if (e.absorbed || e.shieldState?.absorbed) return { id: e.targetId, kind: 'absorb' as const }
}
export function barrier(c: Pen, e: BattleLogEntry, centers: Map<string, Point>, age: number, fast: boolean) {
  const cue = defense(e)
  if (!cue || age < 0 || age >= 360) return
  const pos = centers.get(cue.id)
  if (!pos) return
  const p = age / 360,
    broken = cue.kind === 'break',
    tint = broken ? '#ffcf77' : '#8eefff'
  c.save()
  c.globalAlpha *= 1 - p * p
  if (cue.kind === 'guard') {
    const target = centers.get(e.targetId)
    if (target) {
      c.strokeStyle = '#a5edff'
      c.lineWidth = 2
      c.setLineDash([5, 3])
      c.lineDashOffset = -24 * p
      c.beginPath()
      c.moveTo(target.x, target.y)
      c.lineTo(pos.x, pos.y)
      c.stroke()
      c.setLineDash([])
    }
  }
  c.translate(pos.x, pos.y)
  const r = 24 + 6 * Math.sin(p * Math.PI)
  glow(c, 0, 0, r * 1.6, tint, 0.42)
  for (let i = 0; i < 6; i++) {
    c.rotate(TAU / 6)
    c.save()
    if (broken) {
      c.translate((fast ? 14 : 32) * p, 0)
      c.rotate(p * (i % 2 ? 2 : -3))
    }
    c.beginPath()
    c.moveTo(r * 0.86, -r * 0.5)
    c.lineTo(r * 0.86, r * 0.5)
    c.lineTo(r * (broken ? 0.28 : 0.73), 0)
    c.closePath()
    c.fillStyle = tint + '66'
    c.fill()
    c.lineWidth = 1.7
    c.strokeStyle = tint
    c.stroke()
    c.restore()
  }
  c.restore()
}
/** 以手部为发射点。所有曲线在 p=1 落到本条事件目标的中心。 */
export function weaponFlight(
  c: Pen,
  kind: Missile,
  source: Point,
  to: Point,
  size: number,
  p: number,
  tint: string,
  fast: boolean,
) {
  const from = { x: source.x + (to.x < source.x ? -1 : 1) * size * 0.24, y: source.y - size * 0.14 }
  if (kind === 'gear' || kind === 'arrow') return projectile(c, kind, from, to, p, tint, false)
  const dx = to.x - from.x,
    dy = to.y - from.y
  const arc = kind === 'vial' ? 42 : kind === 'bird' ? 25 : 0
  const point = (q: number) => ({ x: from.x + dx * q, y: from.y + dy * q - 4 * q * (1 - q) * arc })
  const head = point(p)
  c.save()
  c.lineJoin = 'round'
  c.lineWidth = 2
  c.strokeStyle = tint
  if (kind === 'arc') {
    c.beginPath()
    c.moveTo(from.x, from.y)
    for (let i = 1; i < 9; i++) {
      const a = point((p * i) / 9)
      c.lineTo(a.x + Math.sin(i * 33 + Math.floor(p * 5)) * 8, a.y)
    }
    c.lineTo(head.x, head.y)
    c.strokeStyle = '#78adff'
    c.lineWidth = 5
    c.stroke()
    c.lineWidth = 1.8
    c.strokeStyle = '#ebffff'
    c.stroke()
  } else if (!fast) {
    for (let i = 1; i <= 7; i++) {
      const a = point(Math.max(0, p - i * 0.033))
      c.globalAlpha = (8 - i) / 10
      c.fillStyle = tint
      c.fillRect(Math.round(a.x), Math.round(a.y), 3, 3)
    }
    c.globalAlpha = 1
  }
  c.translate(head.x, head.y)
  glow(c, 0, 0, 19, tint, 0.83)
  c.rotate(Math.atan2(dy - 4 * arc * (1 - 2 * p), dx))
  c.fillStyle = '#fff7c6'
  if (kind === 'bird') {
    c.fillRect(-10, -3, 18, 6)
    c.fillRect(7, -5, 6, 4)
    c.fillStyle = '#cc8134'
    for (const side of [-1, 1])
      for (let j = 0; j < 4; j++) c.fillRect(-j * 3, side * (3 + j * (2 + Math.sin(p * TAU * 2))) - 2, 7, 4)
  } else if (kind === 'vial') {
    c.rotate(p * TAU)
    c.fillRect(-5, -4, 10, 10)
    c.fillRect(-3, -8, 6, 5)
    c.fillStyle = '#04aa75'
    c.fillRect(-4, -1, 8, 6)
    c.fillStyle = '#ae602c'
    c.fillRect(-4, -10, 8, 3)
  } else if (kind === 'music' || kind === 'fan') {
    for (let i = 0; i < 3; i++) {
      c.beginPath()
      c.arc(-11 - i * 7, 0, 14 + i * 3, -1, 1)
      c.strokeStyle = i ? tint : '#fffbea'
      c.stroke()
    }
    if (kind === 'music') {
      c.fillRect(-5, -8, 2, 12)
      c.fillRect(-10, 2, 7, 5)
      c.fillRect(-4, -8, 6, 3)
    }
  } else if (kind === 'pistol') {
    c.fillStyle = '#ff9935'
    c.fillRect(-27, -3, 26, 6)
    c.fillStyle = '#fffde5'
    c.fillRect(-20, -1, 22, 3)
  } else {
    c.rotate(p * TAU)
    c.fillRect(-3, -3, 6, 6)
    c.strokeRect(-7, -7, 14, 14)
    ring(c, 0, 0, 11, 11, tint)
  }
  c.restore()
}
/** 只在 death 事件的窗口内逐列消散，保留原色与像素轮廓。 */
export function disperse(
  c: Pen,
  sheet: CanvasImageSource,
  src: { x: number; y: number; w: number; h: number },
  x: number,
  y: number,
  size: number,
  height: number,
  p: number,
) {
  const phase = Math.floor(p * 8) / 8
  for (let i = 0; i < 8; i++) {
    const fall = clamp((phase * 1.35 - ((i * 5) % 8) * 0.064) / 0.72)
    const dx = Math.round(x + size * (i / 8 - 0.5) + (i - 3.5) * fall * 3)
    const dy = Math.round(y - height + height * (0.09 * phase + 0.22 * fall ** 2))
    c.drawImage(
      sheet,
      src.x + (i * src.w) / 8,
      src.y,
      src.w / 8,
      src.h,
      dx,
      dy,
      Math.ceil(size / 8),
      Math.round(height),
    )
  }
}
