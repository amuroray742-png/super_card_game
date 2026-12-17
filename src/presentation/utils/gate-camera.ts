import type { GateMoment } from './gate-director.ts'
import type { leapPose } from './gate-melee.ts'
import { clamp, TAU } from './gate-effects.ts'
import { kick } from './gate-impact.ts'
import { ray } from './gate-ultimate.ts'

interface Point {
  x: number
  y: number
}

function ease(p: number) {
  const u = clamp(p)
  return u * u * (3 - 2 * u)
}

/** 地面跟随焦点，人物层用较小的位移。远近层共用一个时间量，无阻尼历史。 */
export function cameraAt(
  moment: GateMoment,
  t: number,
  speed: number,
  w: number,
  h: number,
  source: Point | undefined,
  target: Point | undefined,
  jump: ReturnType<typeof leapPose> | undefined,
  locked: boolean,
  bossPush: number,
  victory?: number,
  camp?: 'ally' | 'enemy',
) {
  const { cast, slow, warning, contact, cinematic, focus } = moment
  const fast = speed > 2
  const quake = kick(contact, t, speed)
  let mode: 'wide' | 'follow' | 'ultimate' | 'victory' | 'ally' | 'enemy' = 'wide'
  let strength = 0
  let aimX = 0.5,
    aimY = 0.5
  let zoom = fast ? 0 : bossPush
  if (victory !== undefined) {
    mode = 'victory'
    zoom = fast ? 0 : 0.095 * ease(victory / 0.54)
  } else if (!fast && !locked && !warning && cast && source) {
    // 移向行动方，在接敌前把焦点交给跟拍。前后两招在交界处共享全景。
    if (camp && !cinematic) {
      const weight = ease((t - cast.at) / 125) * ease((cast.end - t) / 160)
      strength = weight
      aimX = source.x / w
      aimY = camp === 'ally' ? 0.74 : 0.26
      mode = camp
      zoom += 0.092 * weight
    }
    // 连放保持同一层推近，起跳跟拍只叠加额外的位移与变焦，落地时连续归零。
    if (cinematic) zoom += moment.zoom * 0.107
    const leap = cast.leap
    if (leap && jump && target) {
      const rise = ease((t - leap.start) / Math.max(1, leap.hit.at - leap.start))
      const back = ease((t - leap.recoil) / Math.max(1, leap.end - leap.recoil))
      const track = Math.sqrt(rise) * (1 - back)
      // 腾空时跟随脚下的抛物线，接敌时把敌人与英灵都纳入取景框。
      const x = (jump.x + (target.x - jump.x) * jump.reach * 0.45) / w
      const y = (jump.feet + (target.y - jump.feet) * jump.reach * 0.46) / h - 0.055
      aimX = strength ? aimX + (x - aimX) * track : x
      aimY = strength ? aimY + (y - aimY) * track : y
      strength = Math.max(strength, track)
      mode = 'follow'
      zoom += track * (cinematic ? 0.085 : camp ? 0.058 : 0.109)
    } else if (cinematic) {
      const hit = cast.slow?.hit ?? cast.contact
      const pan = ease((t - hit + 230) / 260)
      aimX = (source.x + ((target?.x ?? source.x) - source.x) * pan) / w
      aimY = (source.y + ((target?.y ?? source.y) - source.y) * pan) / h - 0.06
      strength = leap ? 0 : focus
      mode = 'ultimate'
    }
  }
  let pulse = 0
  if (slow && !locked && !warning && !fast) {
    pulse =
      ease((t - slow.at) / Math.max(1, slow.hit - slow.at)) *
      ease((slow.end - t) / Math.max(1, slow.end - slow.hit))
    zoom += pulse * 0.058
  }
  zoom += quake.push
  const panX = (0.5 - aimX) * strength * 0.235
  const panY = (0.5 - aimY) * strength * 0.19
  // 2D / WebGL 都要给最外侧保留裁切余量。
  const bound = (v: number) => Math.max(-0.32 * (zoom + 0.045), Math.min(0.32 * (zoom + 0.045), v))
  const dx = bound(panX + quake.x / w),
    dy = bound(panY + quake.y / h)
  const scale = 1 + Math.min(0.073, zoom * 0.32)
  // 两侧队员外缘距中线最多 (0.306 + 0.296 / 2) 倍屏宽。
  const travel = Math.max(0, w * (0.5 - 0.455 * scale) - 1)
  const left = (1 - scale) * w * 0.5 + Math.max(-travel, Math.min(travel, panX * w * 0.49 + quake.x))
  // 纵向靠近时把底排名牌限制在画布内，首领血条固定在屏幕坐标。
  const top = Math.min((1 - scale) * h * 0.5 + panY * h * 0.49 + quake.y, (1 - scale) * (h - 47) + 9)
  return { mode, zoom, dx, dy, scale, left, top, pulse, aimX, aimY }
}

/** 慢镜头用周边收束线标示重击时点，中心留给实际伤害落点。 */
export function impactFocus(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  aim: Point,
  p: number,
  color: string,
) {
  if (p <= 0) return
  c.save()
  c.globalAlpha = p * 0.58
  for (let i = 0; i < 34; i++) {
    const a = (TAU * i) / 34
    const x = w * (0.5 + Math.cos(a) * 0.68)
    const y = h * (0.5 + Math.sin(a) * 0.68)
    const f = 0.18 + (i % 4) * 0.052 + p * 0.084
    ray(
      c,
      x,
      y,
      x + (aim.x - x) * f,
      y + (aim.y - y) * f,
      i % 3 === 0 ? 2 : 1,
      i % 2 === 0 ? color : '#fff6da',
    )
  }
  c.restore()
}
