import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { GATE_ART, gateSprite } from '../../src/core/config/art.ts'
import { LADDER_TIERS } from '../../src/core/config/ladder.ts'
import { previewDuel } from '../../src/core/systems/gate-preview.ts'
import { buildTimeline, gateTimeline, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import {
  advanceGateTime,
  canShowGate,
  directGate,
  gateMoment,
} from '../../src/presentation/utils/gate-director.ts'
import { duelPhase, duelPosition, duelTravel } from '../../src/presentation/utils/gate-duel.ts'
import { victoryAt } from '../../src/presentation/utils/gate-victory.ts'
import { cameraAt } from '../../src/presentation/utils/gate-camera.ts'

const arena = previewDuel('arena', 1)
const tl = gateTimeline(arena, 'arena')
const plan = directGate(tl)

describe('对峙、切镜与结算特写', () => {
  it('镜像双方保留各自单位、技能和原型，前后排相对', () => {
    expect(canShowGate('arena', tl.roster)).toBe(true)
    expect(new Set(tl.roster.map((u) => u.id)).size).toBe(12)
    for (const actor of tl.roster.filter((u) => u.side === 'ally')) {
      const mirror = tl.roster.find((u) => u.side === 'enemy' && u.slot === actor.slot)!
      expect(mirror).toMatchObject({ mirror: true, defId: actor.defId })
      expect(gateSprite(mirror)).toBe(gateSprite(actor))
      expect(duelPosition(mirror, 360, 570).y).toBeLessThan(duelPosition(actor, 360, 570).y)
    }
    for (const side of ['ally', 'enemy'])
      expect(plan.ultimates.some((c) => c.ultimate.actor.side === side)).toBe(true)
  })
  it('两张战场尺寸一致，8 层 24 支梯队均使用真实敌方名册', async () => {
    expect(GATE_ART.arena).not.toBe(GATE_ART.ladder)
    for (const field of ['arena', 'ladder'] as const)
      expect(await sharp('public' + GATE_ART[field]).metadata()).toMatchObject({ width: 810, height: 1440 })
    for (const tier of LADDER_TIERS)
      for (const [i, s] of tier.squads.entries()) {
        const b = previewDuel('ladder', 1, tier.index, i)
        expect(canShowGate('ladder', b.roster)).toBe(true)
        expect(b.roster.filter((u) => u.side === 'enemy').map((u) => u.defId)).toEqual(s.enemyIds)
      }
  })
  it('四排名牌、蓄力点、人物与技能条各有空间', () => {
    for (const [w, h] of [
      [320, 490],
      [360, 574],
      [390, 780],
      [430, 866],
    ]) {
      const rows = tl.roster
        .filter((u) => u.slot % 3 === 0)
        .map((u) => duelPosition(u, w, h))
        .sort((a, b) => a.y - b.y)
      expect(rows[0].y - rows[0].height).toBeGreaterThan(75)
      for (let i = 1; i < rows.length; i++)
        expect(rows[i].y - rows[i].height).toBeGreaterThan(rows[i - 1].y + 33)
      expect(rows[3].y + 33).toBeLessThan(h)
    }
  })
  it('两侧入场方向相反，回跳复原，4 倍回到全景', () => {
    expect(advanceGateTime(plan, 0, 2050, 'all', 1)).toBeCloseTo(plan.arrival!.end)
    const entry = duelPhase(plan, 55, false)
    expect(entry?.kind).toBe('faceoff')
    expect(duelPhase(plan, 55, true)).toBeUndefined()
    for (const side of ['ally', 'enemy'] as const) {
      const actor = tl.roster.find((u) => u.side === side)!
      expect(Math.sign(duelTravel(actor, entry).dy)).toBe(side === 'ally' ? 1 : -1)
      const cast = plan.casts.find(
        (c) => !c.ultimate && !c.leap && tl.roster.some((u) => u.id === c.entry.actorId && u.side === side),
      )!
      const t = cast.at + 150
      const moment = gateMoment(plan, projectState(tl, t), t, 'all', 1)
      const lens = (speed: number) =>
        cameraAt(
          moment,
          t,
          speed,
          360,
          640,
          duelPosition(actor, 360, 640),
          undefined,
          undefined,
          false,
          0,
          undefined,
          side,
        )
      expect(lens(1).mode).toBe(side)
      expect(Math.sign(lens(1).dy)).toBe(side === 'ally' ? -1 : 1)
      expect(lens(4)).toMatchObject({ mode: 'wide', scale: 1 })
    }
    expect(duelPhase(plan, 55, false)).toEqual(entry)
  })
  it('竞技零血后保留本回合行动，独立死亡事件才允许退场', () => {
    const victim = tl.roster[0]
    const hit = { ...arena.log[0], kind: 'damage' as const, targetId: victim.id, amount: victim.maxHp }
    const sample = buildTimeline(
      [hit, { ...hit, kind: 'skill', actorId: victim.id }, { ...hit, kind: 'death', amount: 0 }],
      tl.roster,
    )
    expect(projectState(sample, sample.events[1].at).units[victim.id]).toMatchObject({ hp: 0, alive: true })
    expect(projectState(sample, sample.events[2].at).units[victim.id]).toMatchObject({ alive: false })
  })
  it('胜负均展示我方实际伤害最高者，退场和庆祝互斥，结果不受跳转影响', () => {
    for (const tier of [0, 2]) {
      const b = previewDuel('ladder', 1, tier)
      expect(b.win).toBe(tier === 0)
      const base = buildTimeline(b.log, b.roster),
        timeline = gateTimeline(b, 'ladder'),
        director = directGate(timeline)
      const { outro, mvp } = timeline.duel!
      expect(outro).toBe(base.duration)
      expect(timeline.rounds).toEqual(base.rounds)
      const unit = mvp!.actor
      expect(unit.side).toBe('ally')
      expect(mvp!.damage).toBe(
        Math.max(...b.roster.filter((u) => u.side === 'ally').map((u) => b.damageById[u.id] ?? 0)),
      )
      expect(mvp!.heal).toBe(b.healById[unit.id] ?? 0)
      expect(duelPhase(director, outro, false)?.kind).toBe(b.win ? undefined : 'defeat')
      expect(victoryAt(timeline, outro)).toBe(b.win ? 0 : undefined)
      expect(victoryAt(timeline, mvp!.at)).toBeUndefined()
      expect(duelPhase(director, mvp!.at, false)?.kind).toBe('mvp')
      expect(duelPhase(director, timeline.duration, false)).toBeUndefined()
      expect(projectState(timeline, timeline.duration)).toEqual(projectState(base, base.duration))
    }
  })
  it('没有我方伤害不显示虚构的 MVP，没有战报不延长结算', () => {
    const none = gateTimeline({ ...arena, win: false, allyMvpId: null }, 'arena')
    expect(none.duel?.mvp).toBeUndefined()
    expect(none.duration - none.duel!.outro).toBe(1450)
    expect(gateTimeline({ ...arena, log: [] }, 'arena').duration).toBe(0)
  })
})
