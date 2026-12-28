import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { GATE_ULTIMATE_ART, GATE_SHOWCASE_STAGE } from '../../src/core/config/art.ts'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import {
  advanceGateTime,
  directGate,
  fullCut,
  gateMoment,
} from '../../src/presentation/utils/gate-director.ts'
import { buildTimeline, projectState } from '../../src/presentation/utils/battle-timeline.ts'

function play(stage: number = GATE_SHOWCASE_STAGE, seed = 1001) {
  const b = previewGate(stage, seed)
  return directGate(buildTimeline(b.log, b.roster))
}

describe('终结技特写', () => {
  it('六人试映的立绘各不相同，标题与命中读取本场日志', () => {
    for (let seed = 1001; seed <= 1032; seed++) {
      const { ultimates } = play(GATE_SHOWCASE_STAGE, seed)
      const shots = ultimates.filter((c) => fullCut(c, 'first', 1))
      expect(shots).toHaveLength(6)
      const cells = new Set<string>()
      for (const shot of shots) {
        const { style, actor, name } = shot.ultimate
        const sheet = GATE_ULTIMATE_ART[style]
        cells.add(sheet.path + '@' + sheet.x)
        expect(existsSync('public' + sheet.path)).toBe(true)
        expect(shot.entry.actorId).toBe(actor.id)
        expect(shot.entry.skill?.name).toBe(name)
        expect(
          shot.targets.every((ev) => ev.entry.actionId === shot.entry.actionId && ev.entry.amount > 0),
        ).toBe(true)
      }
      expect(cells.size).toBe(6)
    }
  })

  it('立绘在真正出手前退出，重播和跳转还原特写与战报', () => {
    const plan = play()
    for (const c of plan.ultimates.filter((c) => c.first)) {
      const t = advanceGateTime(plan, c.at, 530, 'first', 1)
      const frame = gateMoment(plan, projectState(plan.tl, t), t, 'first', 1)
      expect(frame.intro).toBeCloseTo(0.5)
      expect(t).toBeLessThan(c.leap?.takeoff ?? c.targets[0].at)
      const at = c.targets[0].at
      expect(gateMoment(plan, projectState(plan.tl, at), at, 'first', 1).intro).toBeUndefined()
      expect(advanceGateTime(plan, t, 0, 'first', 1)).toBe(t)
      expect(advanceGateTime(plan, c.at, 265, 'first', 2)).toBeCloseTo(t)
      expect(gateMoment(plan, projectState(plan.tl, t), t, 'first', 1)).toEqual(frame)
    }
  })

  it('跨特写边界的时差不丢失。关闭与高倍速保留全部攻击，恢复常速不补播', () => {
    const plan = play()
    const c = plan.ultimates[0]
    const from = c.at - 90
    let small = from
    for (let i = 0; i < 500; i++) small = advanceGateTime(plan, small, 17, 'first', 1)
    expect(small).toBeCloseTo(advanceGateTime(plan, from, 8500, 'first', 1), 5)
    expect(advanceGateTime(plan, from, 900, 'off', 1)).toBe(from + 900)
    expect(advanceGateTime(plan, from, 900, 'all', 4)).toBe(from + 3600)
    expect(advanceGateTime(plan, from, 900, 'all', 8)).toBe(from + 7200)
    expect(advanceGateTime(plan, from, 1000000, 'all', 1)).toBe(plan.tl.duration)
    const later = plan.ultimates.find((a) => !a.first)!
    expect(fullCut(later, 'first', 1)).toBe(false)
    expect(fullCut(later, 'all', 1)).toBe(true)
    expect(fullCut({ ...c, ultimate: { ...c.ultimate, wide: true } }, 'all', 1)).toBe(false)
  })

  it('空目标终结技只收势，不给已退场敌人补命中或插入空特写', () => {
    const plan = play(124)
    const empty = plan.casts.filter((c) => c.entry.charge?.spent && !c.targets.length)
    expect(empty.length).toBeGreaterThan(0)
    expect(empty.every((c) => !fullCut(c, 'all', 1) && !c.ultimate)).toBe(true)
  })
})
