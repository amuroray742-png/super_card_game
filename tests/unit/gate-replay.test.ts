import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import { GATE_ART, gateSprite, gateFrame } from '../../src/core/config/art.ts'
import { parseGameAction } from '../../src/core/systems/action-protocol.ts'
import { buildTimeline, collectEffects, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import {
  canShowGate,
  directGate,
  gateMoment,
  gatePosition,
} from '../../src/presentation/utils/gate-director.ts'

const timeline = (stage: number, seed = 1001) => {
  const battle = previewGate(stage, seed)
  return buildTimeline(battle.log, battle.roster)
}

describe('闸口演出', () => {
  it('资源完整，未知队员或其他关卡整场回落', () => {
    const tl = timeline(31)
    expect(canShowGate(31, tl.roster)).toBe(true)
    expect(canShowGate(1, tl.roster)).toBe(true)
    expect(canShowGate(310, tl.roster)).toBe(true)
    expect(canShowGate(311, tl.roster)).toBe(false)
    expect(canShowGate(31, [{ ...tl.roster[0], defId: 'missing' }])).toBe(false)
    for (const file of Object.values(GATE_ART)) expect(existsSync('public' + file)).toBe(true)
    const boss = gateSprite(tl.roster.find((u) => u.mechanic)!)!
    expect(gateFrame(boss, 3)).toEqual({ x: 288, y: 192, w: 288, h: 192 })
  })

  it('实战护盾只出现一次，全吸收不掉血，溢出破盾只结算实际损失', () => {
    const tl = timeline(31)
    const boss = tl.roster.find((u) => u.mechanic)!
    const hits = tl.events.filter((e) => e.entry.targetId === boss.id && e.entry.shieldState)
    expect(hits.filter((e) => e.entry.shieldState!.raised)).toHaveLength(1)
    const first = hits[0]
    expect(first.entry.absorbed).toBe(true)
    expect(projectState(tl, first.at).units[boss.id].hp).toBe(boss.maxHp)
    const broken = hits.find((e) => e.entry.shieldState!.broken)!
    const after = projectState(tl, broken.at).units[boss.id]
    const before = projectState(tl, broken.at - 1).units[boss.id]
    expect(before.shield).toBeGreaterThan(0)
    expect(after.shield).toBe(0)
    expect(after.hp).toBeCloseTo(before.hp - broken.entry.amount)
    expect(projectState(tl, first.at).units[boss.id].shield).toBe(first.entry.shieldState!.remaining)
    expect(collectEffects(tl, broken.at).some((e) => e.kind === 'hit')).toBe(true)
    const absorption = collectEffects(tl, broken.at).filter(
      (e) => e.targetId === boss.id && e.kind === 'float-absorb',
    )
    expect(absorption.some((e) => e.value === broken.entry.shieldState!.absorbed)).toBe(true)
  })

  it('预告和撤销可跳转，还原同一时刻。退场后的空目标不能补命中', () => {
    const tl = timeline(92)
    const warning = tl.events.find((e) => e.entry.telegraph)!
    const unit = warning.entry.actorId
    const released = tl.events.find(
      (e) => e.at > warning.at && e.entry.actorId === unit && e.entry.kind === 'skill',
    )!
    expect(projectState(tl, released.at).units[unit].warning).toBeUndefined()
    expect(projectState(tl, warning.at).units[unit].warning?.telegraph?.column).toBe(
      warning.entry.telegraph!.column,
    )
    expect(projectState(tl, warning.at - 1).units[unit].warning).toBeUndefined()
    const short = timeline(30, 1002)
    const last = short.events.filter((e) => e.entry.kind === 'death').at(-1)!
    const later = directGate(short).casts.filter((c) => c.at > last.at)
    expect(later.some((c) => c.targets.length === 0)).toBe(true)
    expect(later.flatMap((c) => c.targets).some((h) => h.entry.kind === 'damage')).toBe(false)
  })

  it('按实际释放标记首次，跳转、重播、特写偏好、倍速不影响战斗状态', () => {
    const tl = timeline(31)
    const plan = directGate(tl)
    const ult = plan.casts.filter((c) => c.entry.charge?.spent)
    expect(ult.filter((c) => c.first)).toHaveLength(6)
    expect(ult.every((c) => c.entry.skill?.id && c.entry.skill.kind === 'ultimate')).toBe(true)
    const first = ult[0].at + 100,
      later = ult.find((u) => !u.first)!.at + 100
    const a = projectState(tl, first),
      b = projectState(tl, later)
    expect(gateMoment(plan, b, later, 'first', 1).cinematic).toBe(false)
    expect(gateMoment(plan, b, later, 'all', 1).cinematic).toBe(true)
    expect(gateMoment(plan, a, first, 'off', 1).cinematic).toBe(false)
    expect(gateMoment(plan, a, first, 'first', 1).cinematic).toBe(true)
    expect(gateMoment(plan, a, first, 'first', 4).cinematic).toBe(false)
    expect(projectState(tl, first)).toEqual(a)
    expect(collectEffects(tl, first).every((e) => e.at <= first)).toBe(true)
  })

  it('连续特写保留推近，首领横扫完整覆盖六个落点', () => {
    const tl = timeline(31)
    const plan = directGate(tl)
    const chain = plan.casts.filter((c) => c.first)
    const seam = chain[1].at
    const moment = (t: number) => gateMoment(plan, projectState(tl, t), t, 'first', 1)
    expect(moment(seam - 1).zoom).toBeCloseTo(moment(seam).zoom)
    expect(moment(seam).zoom).toBeGreaterThan(0)
    const sweep = plan.casts.find(
      (c) => c.targets.length === 6 && c.entry.actorId === tl.roster.find((u) => u.mechanic)!.id,
    )!
    expect(sweep.targets.every((ev) => moment(ev.at).cast === sweep)).toBe(true)
    expect(moment(sweep.at).zoom).toBe(0)
  })

  it.each([
    [360, 572],
    [360, 732],
    [430, 864],
  ])('满编 %i × %i 两排信息不重叠', (w, h) => {
    const party = timeline(31).roster.filter((u) => u.side === 'ally')
    for (const unit of party) {
      const point = gatePosition(unit, w, h)
      expect(point.x - point.size / 2).toBeGreaterThan(0)
      expect(point.x + point.size / 2).toBeLessThan(w)
      expect(point.y + 33).toBeLessThan(h)
      if (unit.slot < 3) {
        const rear = gatePosition(party[unit.slot + 3], w, h)
        expect(rear.y - rear.height).toBeGreaterThan(point.y + 33)
      }
    }
  })

  it('只接受已定义的特写档位', () => {
    expect(parseGameAction({ type: 'settings.update', closeup: 'off' })).toMatchObject({ closeup: 'off' })
    expect(parseGameAction({ type: 'settings.update', closeup: 'never' })).toBeNull()
    expect(parseGameAction({ type: 'settings.update' })).toBeNull()
  })
})
