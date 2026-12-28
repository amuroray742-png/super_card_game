import { describe, it, expect } from 'vitest'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import { gateSprite, gateLeapFrame } from '../../src/core/config/art.ts'
import { buildTimeline, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import { directGate, gateMoment, gatePosition } from '../../src/presentation/utils/gate-director.ts'
import { leapPose } from '../../src/presentation/utils/gate-melee.ts'

function scene(stage: number, seed = 1001) {
  const battle = previewGate(stage, seed)
  return directGate(buildTimeline(battle.log, battle.roster))
}

describe('近战接敌', () => {
  it('造型按配置选择三种动作。远程、空目标和仅有支援的行动都不跳', () => {
    // 这个种子里最后一只敌人倒下后，还有人空放
    const { casts, tl } = scene(30, 1002)
    const styles = new Set<string>()
    for (const cast of casts) {
      const actor = tl.roster.find((u) => u.id === cast.entry.actorId)!
      const style = gateSprite(actor)?.melee
      const damage = cast.targets.find((e) => e.entry.kind === 'damage')
      if (damage && style) {
        expect(cast.leap?.hit).toBe(damage)
        expect(cast.leap?.style).toBe(style)
        styles.add(style)
      } else {
        expect(cast.leap).toBeUndefined()
      }
    }
    expect([...styles].sort()).toEqual(['cleave', 'crescent', 'thrust'])
    const lastDeath = tl.events.filter((e) => e.entry.kind === 'death').at(-1)!
    const empty = casts.filter((c) => c.at > lastDeath.at)
    expect(empty.length).toBeGreaterThan(0)
    expect(empty.every((c) => !c.leap)).toBe(true)
    expect(gateLeapFrame('crescent', 3)).toEqual({ x: 384, y: 256, w: 128, h: 128 })
  })

  it('先上盾后接敌，全额吸收仍然出招，落斩不改血量与时间轴', () => {
    const { casts, tl } = scene(31)
    const cast = casts.find((c) => c.leap && c.targets.some((h) => h.entry.kind === 'shield'))!
    const leap = cast.leap!
    const shield = cast.targets.filter((h) => h.entry.kind === 'shield').at(-1)!
    expect(leap.start).toBeGreaterThan(shield.at)
    expect(leap.hit.entry.absorbed).toBe(true)
    const { targetId } = leap.hit.entry
    const before = projectState(tl, leap.hit.at - 1).units[targetId]
    const after = projectState(tl, leap.hit.at).units[targetId]
    expect(after.hp).toBe(before.hp)
    expect(after.shield!).toBeLessThan(before.shield!)
    expect(leap.end).toBeLessThanOrEqual(cast.end)
  })

  it.each([
    [360, 572],
    [360, 732],
    [430, 864],
  ])('画布 %i × %i 在接触帧落到敌人身前，回跳精确归位', (w, h) => {
    for (const stage of [30, 31]) {
      const plan = scene(stage)
      const { tl } = plan
      for (const cast of plan.casts) {
        const leap = cast.leap
        if (!leap) continue
        const actor = tl.roster.find((u) => u.id === cast.entry.actorId)!
        const target = gatePosition(tl.roster.find((u) => u.id === leap.hit.entry.targetId)!, w, h)
        // 同一造型换到后排、两翼或中列时，动画仍按真实阵位起落。
        for (const slot of [actor.slot, 3, 4, 5]) {
          const home = gatePosition({ ...actor, slot }, w, h)
          const pose = (t: number) => leapPose(leap, t, home, target, w)
          const peak = pose((leap.takeoff + leap.hit.at) / 2)
          expect(peak.feet).toBeLessThan(peak.ground)
          expect(peak.frame).toBe(1)
          const hit = pose(leap.hit.at)
          expect(hit.frame).toBe(2)
          expect(hit.feet).toBe(hit.ground)
          expect(Math.abs(hit.x - target.x)).toBeLessThan(home.size * 0.53)
          expect(hit.feet).toBeLessThan(home.y - home.height)
          expect(hit.x - home.size / 2).toBeGreaterThan(0)
          expect(hit.x + home.size / 2).toBeLessThan(w)
          expect(pose(leap.start)).toMatchObject({ x: home.x, feet: home.y })
          expect(pose(leap.end)).toMatchObject({ x: home.x, feet: home.y })
          expect(pose(leap.hit.at)).toEqual(hit)
        }
        for (const speed of [1, 2, 4, 8]) {
          expect(gateMoment(plan, projectState(tl, leap.hit.at), leap.hit.at, 'off', speed).cast?.leap).toBe(
            leap,
          )
        }
      }
    }
  })
})
