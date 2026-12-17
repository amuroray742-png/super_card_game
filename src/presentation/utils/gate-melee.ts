import type { MeleeStyle } from '../../core/config/art.ts'
import type { TimelineEvent } from './battle-timeline.ts'
import type { Cast, gatePosition } from './gate-director.ts'

type Anchor = Pick<ReturnType<typeof gatePosition>, 'x' | 'y' | 'height' | 'size'>
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const mix = (a: number, b: number, p: number) => a + (b - a) * p
const arc = (p: number) => 4 * p * (1 - p)

const motion = {
  cleave: { height: 0.86, crouch: 0.24, sideStep: 0, hold: 0.33 },
  thrust: { height: 0.21, crouch: 0.31, sideStep: 0, hold: 0.24 },
  crescent: { height: 0.55, crouch: 0.16, sideStep: 0.24, hold: 0.26 },
} satisfies Record<MeleeStyle, object>
const finishers = {
  solar: { height: 0.32, crouch: 0.32, sideStep: 0.08, hold: 0.34 },
  laurel: { height: 0.63, crouch: 0.18, sideStep: 0.34, hold: 0.28 },
  pincer: { height: 0.2, crouch: 0.23, sideStep: 0.57, hold: 0.25 },
  rush: { height: 0.36, crouch: 0.14, sideStep: 0.15, hold: 0.18 },
  rampart: { height: 0.8, crouch: 0.29, sideStep: 0.05, hold: 0.37 },
  dragon: { height: 0.43, crouch: 0.16, sideStep: 0.25, hold: 0.26 },
  roar: { height: 0.97, crouch: 0.22, sideStep: 0, hold: 0.38 },
}
const polearms = {
  lance: { height: 0.43, crouch: 0.18, sideStep: 0.15, hold: 0.2 },
  serpent: { height: 0.64, crouch: 0.26, sideStep: -0.14, hold: 0.33 },
}

export type Leap = ReturnType<typeof planLeap>

/** 以实际伤害或全额吸收为接触帧。先上盾再打人的技能要在支援结束后才离位。 */
export function planLeap(cast: Cast, hit: TimelineEvent, style: MeleeStyle) {
  let start = Math.max(cast.at, hit.at - 300)
  for (const effect of cast.targets) {
    if (effect.at >= hit.at) break
    start = Math.max(start, effect.at + 12)
  }
  const heavy = !!cast.entry.charge?.spent
  const end = Math.min(cast.end, hit.at + (heavy ? 320 : 250))
  const key = cast.ultimate?.technique
  const weapon = cast.weapon?.kind
  const profile = key && Object.hasOwn(finishers, key) ? finishers[key as keyof typeof finishers]
    : weapon === 'lance' || weapon === 'serpent' ? polearms[weapon] : motion[style]
  const takeoff = mix(start, hit.at, profile.crouch)
  const recoil = hit.at + Math.min(78, (end - hit.at) * profile.hold)
  return { style, hit, start, takeoff, recoil, end, heavy, profile }
}

/** ground 为地面投影，feet 为腾空后的脚底位置。正反两段轨迹都只取决于时刻。 */
export function leapPose(leap: Leap, t: number, home: Anchor, target: Anchor, width: number) {
  const { start, takeoff, hit, recoil, end, profile, heavy } = leap
  const approach = clamp((t - takeoff) / (hit.at - takeoff))
  const retreat = clamp((t - recoil) / (end - recoil))
  const crouch = clamp((t - start) / (takeoff - start))
  const reach = approach - retreat
  const facing = target.x < home.x ? -1 : 1
  const margin = home.size * 0.55
  const bound = (x: number) => Math.max(margin, Math.min(width - margin, x))
  const landingX = bound(target.x - facing * home.size * 0.49)
  const landingY = target.y - target.height * 0.32 + home.height * 0.49
  const drift = arc(approach) * profile.sideStep * home.size
  const x = bound(mix(home.x, landingX, reach) - facing * drift)
  const ground = mix(home.y, landingY, reach)
  const lift = home.height * (arc(approach) * profile.height * (heavy ? 1.16 : 1) + arc(retreat) * 0.29)
  const feet = ground - lift + arc(crouch) * 4
  const frame =
    t < takeoff ? 0 : approach < 0.73 ? 1 : t < hit.at + 30 ? 2 : retreat < 0.22 ? 3 : retreat < 0.84 ? 1 : 0
  return { x, feet, ground, lift, facing, reach, frame }
}
