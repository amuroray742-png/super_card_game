import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { GATE_ART, gateFrame, gateLandscape, gateSprite } from '../../src/core/config/art.ts'
import { getHero } from '../../src/core/config/heroes/index.ts'
import { getStage, stageEncounter } from '../../src/core/config/stages.ts'
import { runBattle } from '../../src/core/systems/battle.ts'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { buildTimeline, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import { bossMoment, bossPose, summonRanks } from '../../src/presentation/utils/gate-boss.ts'
import { directGate, gateMoment, gatePosition } from '../../src/presentation/utils/gate-director.ts'

/** 群攻加三名医者，援军反复被清、反复补位，战斗接近回合上限 */
const LASTING = ['tesla', 'zhouyu', 'sunbin', 'nangdengel', 'huatuo', 'bianque']
function prolonged(stageId: number) {
  const stage = getStage(stageId)
  return runBattle({
    allies: LASTING.map((id, slot) => ({
      def: getHero(id),
      state: { ...createHeroState(id, 0), level: 54, star: 2 },
      relics: [],
      slot,
    })),
    ...stageEncounter(stage),
    enemyScale: stage.enemyScale,
    ctx: { mode: 'pve', seed: 1001 },
  })
}

describe('章节战场与召唤站位', () => {
  it('按关卡选景，十四种小怪和七个首领的 102 帧都有独立透明轮廓', async () => {
    expect(
      [31, 32, 62, 63, 93, 94, 124, 125, 155, 156, 186, 187, 217, 218, 248, 249, 279, 280, 310, 311].map(gateLandscape),
    ).toEqual([
      'gate',
      'dunes',
      'dunes',
      'harbor',
      'harbor',
      'ravine',
      'ravine',
      'grove',
      'grove',
      'foundry',
      'foundry',
      'snowfield',
      'snowfield',
      'reverie',
      'reverie',
      'chasm',
      'chasm',
      'starfall',
      'starfall',
      undefined,
    ])
    const frames = new Set<string>()
    for (const stage of [61, 62, 92, 93, 185, 186, 216, 217, 247, 248, 278, 279, 309, 310]) {
      const { roster } = previewGate(stage, 1001, 'boss')
      for (const u of roster.filter((u) => u.side === 'enemy' && u.appearRound === 1)) {
        const sprite = gateSprite(u)!
        const count = u.mechanic === 'enrage' || u.mechanic === 'shieldPhase' ? 8 : u.mechanic ? 6 : 4
        for (let i = 0; i < count; i++) {
          const { x, y, w, h } = gateFrame(sprite, i)
          const alpha = await sharp('public' + GATE_ART[sprite.atlas])
            .extract({ left: x, top: y, width: w, height: h })
            .extractChannel('alpha')
            .raw()
            .toBuffer()
          const coverage = alpha.filter((n) => n > 125).length / (w * h)
          expect(coverage).toBeGreaterThan(0.1)
          expect(coverage).toBeLessThan(0.88)
          expect(
            alpha.some((v, j) => v > 0 && (j < w || j >= w * (h - 1) || j % w === 0 || j % w === w - 1)),
          ).toBe(false)
          frames.add(alpha.toString('base64'))
        }
      }
    }
    expect(frames.size).toBe(102)
  })

  it.each([62, 248])('第 %i 关援军逐条入场，首领击破后保留幸存者，回跳召唤前收回两翼', (stage) => {
    const b = previewGate(stage, 1001, 'boss')
    const tl = buildTimeline(b.log, b.roster)
    const boss = directGate(tl).boss!
    const [, first, second] = boss.cues
    const fall = boss.cues.at(-1)!
    if (stage === 248) {
      expect(boss.atlas).toBe('weaver')
      for (const c of [first, second]) {
        expect(c.event.entry.round).toBe(4)
        expect(tl.roster.find((u) => u.id === c.event.entry.targetId)?.defId).toBe('dream_weaver')
      }
    }
    const count = (t: number) =>
      Object.values(projectState(tl, t).units).filter((u) => u.visible && u.alive).length
    expect(count(first.at - 1)).toBe(7)
    expect(count(first.at)).toBe(8)
    expect(count(second.at)).toBe(9)
    for (const cue of [first, second, fall]) {
      const frame = bossMoment(boss, projectState(tl, cue.at), cue.at)!
      expect(bossPose(frame, 0, false).frame).toBe(cue === fall ? 5 : 4)
    }
    expect(count(fall.end)).toBeGreaterThan(6)
    expect(fall.end).toBeLessThan(tl.duration)
    expect(summonRanks(boss, fall.end)).toEqual({ flanks: 1, rear: 0 })
    expect(summonRanks(boss, first.at - 1)).toEqual({ flanks: 0, rear: 0 })
    expect(count(first.at - 1)).toBe(7)
  })

  it.each([
    [360, 572],
    [360, 732],
    [430, 864],
  ])('长战斗同槽补位无重影，%i × %i 前后排给名牌留空', (w, h) => {
    const b = prolonged(62)
    const tl = buildTimeline(b.log, b.roster)
    const boss = directGate(tl).boss!
    expect(boss.rearAt).toBeDefined()
    expect(summonRanks(boss, boss.rearAt! - 1)?.rear).toBe(0)
    const summons = boss.cues.filter((c) => c.kind === 'summon')
    expect(summons.length).toBeGreaterThan(5)
    for (const cue of summons) {
      const { units } = projectState(tl, cue.end)
      const ranks = summonRanks(boss, cue.end)
      const enemies = tl.roster.filter((u) => u.side === 'enemy' && units[u.id].visible)
      expect(new Set(enemies.map((u) => u.slot)).size).toBe(enemies.length)
      expect(units[cue.event.entry.targetId].visible).toBe(true)
      const positions = enemies.map((u) => gatePosition(u, w, h, true, ranks))
      for (const rear of positions) {
        expect(rear.y - rear.height).toBeGreaterThanOrEqual(93)
        for (const front of positions) {
          if (front.y <= rear.y || Math.abs(front.x - rear.x) >= (front.size + rear.size) / 2) continue
          expect(rear.y + 33).toBeLessThan(front.y - front.height)
        }
      }
    }
  })

  it('敌人全部退场后不空挥，仍播放队友的护盾和治疗', () => {
    const b = previewGate(93, 1001, 'boss')
    const tl = buildTimeline(b.log, b.roster)
    const plan = directGate(tl)
    const end = plan.boss!.cues.at(-1)!.end
    const tail = plan.casts.filter((c) => c.at >= end)
    expect(tail.some((c) => c.targets.length === 0)).toBe(true)
    for (const kind of ['heal', 'shield'])
      expect(tail.some((c) => c.targets.some((e) => e.entry.kind === kind))).toBe(true)
    for (const c of tail) {
      const moment = gateMoment(plan, projectState(tl, c.at), c.at, 'off', 1)
      expect(moment.cast).toBe(c.targets.length ? c : undefined)
    }
  })

  it('再生只记录真实回血，含满血截断，回放结尾和核心剩余生命一致', () => {
    for (const b of [prolonged(93), previewGate(93, 1001, 'boss')]) {
      const tl = buildTimeline(b.log, b.roster)
      const { boss, casts } = directGate(tl)
      const id = boss!.actor.id
      const regen = boss!.cues.filter((c) => c.kind === 'regen')
      expect(regen.length).toBeGreaterThan(0)
      expect(regen.reduce((sum, c) => sum + c.event.entry.amount, 0)).toBe(b.healById[id])
      for (const cue of regen) {
        const e = cue.event.entry
        expect(e).toMatchObject({ kind: 'heal', actorId: id, targetId: id })
        expect(e.amount).toBeGreaterThan(0)
        expect(casts.some((c) => c.targets.includes(cue.event))).toBe(false)
        const state = projectState(tl, cue.at)
        expect(state.units[id].hp - projectState(tl, cue.at - 1).units[id].hp).toBeCloseTo(e.amount)
        expect(bossPose(bossMoment(boss, state, cue.at)!, 0, false).frame).toBe(4)
      }
      expect(Math.round(projectState(tl, tl.duration).units[id].hp)).toBe(b.hpById[id])
    }
  })
})
