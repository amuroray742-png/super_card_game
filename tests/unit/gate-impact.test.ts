import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { GATE_ART, GATE_BOSS_DEMOS, gateSprite, gateFrame } from '../../src/core/config/art.ts'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import { buildTimeline, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import { bossMoment, bossPose } from '../../src/presentation/utils/gate-boss.ts'
import { advanceGateTime, directGate, gateMoment } from '../../src/presentation/utils/gate-director.ts'
import { kick } from '../../src/presentation/utils/gate-impact.ts'

function preview(stage: number, seed = 1001) {
  const b = previewGate(stage, seed, GATE_BOSS_DEMOS.some((d) => d.stage === stage) ? 'boss' : 'original')
  return directGate(buildTimeline(b.log, b.roster))
}
describe('雷壑、幽林与打击反馈', () => {
  it('四种敌人和万木之影共 22 帧动作，透明区隔开相邻的帧', async () => {
    const frames = new Set<string>()
    for (const stage of [123, 154, 155]) {
      const { tl } = preview(stage)
      for (const u of tl.roster.filter((u) => u.side === 'enemy')) {
        const sprite = gateSprite(u)!
        expect(sprite.atlas).toBe(u.mechanic ? 'guardian' : 'wilds')
        for (let i = 0; i < (u.mechanic ? 6 : 4); i++) {
          const { x, y, w, h } = gateFrame(sprite, i)
          const alpha = await sharp('public' + GATE_ART[sprite.atlas])
            .extract({ left: x, top: y, width: w, height: h })
            .extractChannel('alpha')
            .raw()
            .toBuffer()
          const coverage = alpha.filter((v) => v > 100).length / (w * h)
          expect(coverage).toBeGreaterThan(0.16)
          expect(coverage).toBeLessThan(0.9)
          expect(
            alpha.some((v, j) => v > 0 && (j < w || j >= w * (h - 1) || j % w === 0 || j % w === w - 1)),
          ).toBe(false)
          frames.add(alpha.toString('base64'))
        }
      }
    }
    expect(frames.size).toBe(22)
  })
  it('仅反伤标记触发反击，按受击者 ID 对齐，普攻与反伤不会串招', () => {
    const plan = preview(155)
    const { boss, tl } = plan
    const cues = boss!.cues.filter((c) => c.kind === 'thorns')
    // 被护盾挡下的反伤没有打到人，不演出
    const hits = tl.events.filter((ev) => ev.entry.bossCue === 'thorns' && !ev.entry.absorbed && ev.entry.amount)
    expect(hits.length).toBeGreaterThan(1)
    expect(cues.map((c) => c.event)).toEqual(hits)
    expect(cues[0].factor).toBeGreaterThan(cues[1].factor)
    for (const { at, entry } of hits) {
      const contact = plan.contacts.get(at)!
      expect(contact.kind).toBe('thorns')
      expect(contact.target.id).toBe(entry.targetId)
      expect(contact.actor).toBe(boss!.actor)
      expect(kick(contact, at, 1)).toEqual({ x: 0, y: 0, push: 0 })
      const before = projectState(tl, at - 1)
      const state = projectState(tl, at)
      expect(before.units[entry.targetId].hp - state.units[entry.targetId].hp).toBe(entry.amount)
      expect(bossPose(bossMoment(boss, state, at)!, 0, false).frame).toBe(4)
      expect(plan.casts.some((c) => c.targets.some((h) => h.at === at))).toBe(false)
    }
    const e = hits[0].entry
    const fake = directGate(
      buildTimeline(
        [
          { ...e, bossCue: undefined },
          { ...e, amount: 0 },
          { ...e, absorbed: true },
        ],
        tl.roster,
      ),
    )
    expect(fake.boss!.cues).toEqual([])
  })
  it('暴击顿帧和震屏跟随时间，跳转与重播无额外状态，高速不减速', () => {
    const plan = preview(123)
    const crit = [...plan.contacts.values()].find((c) => c.kind === 'crit')!
    const { at } = crit
    const moment = (t: number) => gateMoment(plan, projectState(plan.tl, t), t, 'off', 1)
    expect(moment(at - 1).contact).toBeUndefined()
    expect(moment(at).contact).toBe(crit)
    expect(advanceGateTime(plan, at, 84, 'off', 1)).toBeCloseTo(at + 12)
    expect(advanceGateTime(plan, at, 42, 'all', 2)).toBeCloseTo(at + 12)
    expect(kick(crit, at, 1).push).toBeGreaterThan(0)
    expect(kick(crit, at + 160, 1).y).toBeCloseTo(0)
    for (const speed of [4, 8]) {
      expect(advanceGateTime(plan, at, 50, 'all', speed)).toBe(at + 50 * speed)
      expect(kick(crit, at, speed)).toEqual({ x: 0, y: 0, push: 0 })
    }
    expect(moment(at + 190).contact).not.toBe(crit)
    expect(moment(at).contact).toBe(crit)
  })
  it('重击只跟随本次技能首个有效命中，纯吸收与持续掉血不产生打击', () => {
    const shield = preview(31)
    const blocked = shield.tl.events.find((e) => e.entry.absorbed)!
    expect(shield.contacts.has(blocked.at)).toBe(false)
    // 凝视命中全队，带盾的队员整下吃掉，不产生打击
    const abyss = preview(279)
    const swallowed = abyss.boss!.impacts.find((e) => e.entry.absorbed)!
    expect(abyss.contacts.has(swallowed.at)).toBe(false)
    const storm = preview(124)
    const heavy = storm.ultimates
      .flatMap((c) => c.targets)
      .find((ev) => ev.entry.kind === 'damage' && !ev.entry.absorbed && !ev.entry.crit)!
    expect(storm.contacts.get(heavy.at)?.kind).toBe('heavy')
    expect(kick(storm.contacts.get(heavy.at), heavy.at, 1).push).toBeGreaterThan(0)
    const fog = preview(154)
    for (const e of fog.tl.events.filter((e) => e.entry.kind === 'dot'))
      expect(fog.contacts.has(e.at)).toBe(false)
    for (const cast of fog.ultimates) {
      const strikes = cast.targets.filter((e) => fog.contacts.get(e.at)?.kind === 'heavy')
      expect(strikes.length).toBeLessThanOrEqual(1)
    }
  })
  it('五位首领仅在 death 窗口展示终击者，跳回死亡前和空来源均无署名', () => {
    for (const { stage } of GATE_BOSS_DEMOS) {
      const { boss, tl } = preview(stage)
      const death = boss!.cues.at(-1)!
      const get = (t: number) => bossMoment(boss, projectState(tl, t), t)
      expect(get(death.at)?.finisher?.id).toBe(death.event.entry.actorId)
      expect(get(death.at - 1)?.finisher).toBeUndefined()
      expect(get(death.end)).toBeUndefined()
      const uncredited = directGate(buildTimeline([{ ...death.event.entry, actorId: '' }], tl.roster))
      expect(uncredited.boss!.finisher).toBeUndefined()
    }
  })
})
