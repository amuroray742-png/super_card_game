import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { createHash } from 'node:crypto'
import {
  GATE_ART,
  GATE_SHOWCASE_STAGE,
  GATE_ULTIMATE_ART,
  gateSprite,
  gateTechnique,
  gateTechniqueFrame,
  gateUltimateArt,
} from '../../src/core/config/art.ts'
import { BATTLE } from '../../src/core/config/economy.ts'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import { buildTimeline, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import { directGate, fullCut, gateMoment } from '../../src/presentation/utils/gate-director.ts'
import { techniquePose } from '../../src/presentation/utils/gate-techniques.ts'

function second(seed = 1001) {
  const b = previewGate(GATE_SHOWCASE_STAGE, seed, 'second')
  return directGate(buildTimeline(b.log, b.roster))
}

describe('第二队终结技', () => {
  it('六人独立立绘与透明动作图集一一对应，每人有四个不同姿势', async () => {
    const identities = new Set<string>()
    const poses = new Set<string>()
    for (const defId of BATTLE.GATE_TECHNIQUE_DEMO.ids) {
      const key = gateTechnique(gateSprite({ side: 'ally', defId })!)!
      expect(key).toBeDefined()
      const art = GATE_ULTIMATE_ART[key]
      expect(gateUltimateArt(defId)).toEqual(art)
      identities.add(art.path + '@' + art.x)
      const portrait = await sharp('public' + art.path)
        .extract({ left: art.x, top: 0, width: art.width, height: art.height })
        .extractChannel('alpha')
        .raw()
        .toBuffer()
      // WebP 量化后不透明像素的 alpha 可能只有 254。
      expect(portrait.filter((a) => a < 30).length).toBeGreaterThan(portrait.length * 0.1)
      expect(portrait.filter((a) => a > 225).length).toBeGreaterThan(portrait.length * 0.45)
      for (let i = 0; i < 4; i++) {
        const { x, y, w, h } = gateTechniqueFrame(key, i)
        const pixels = await sharp('public' + GATE_ART.techniques)
          .extract({ left: x, top: y, width: w, height: h })
          .extractChannel('alpha')
          .raw()
          .toBuffer()
        const count = pixels.filter((v) => v > 100).length
        expect(count).toBeGreaterThan(w * h * 0.1)
        expect(count).toBeLessThan(w * h * 0.85)
        poses.add(createHash('sha256').update(pixels).digest('hex'))
      }
    }
    expect(identities.size).toBe(6)
    expect(poses.size).toBe(24)
  })

  it('首轮六人连续开大，护盾、控制与治疗只用真实事件，普攻不套用终结技', () => {
    for (let seed = 1001; seed <= 1032; seed++) {
      const plan = second(seed)
      const shots = plan.ultimates.filter((c) => fullCut(c, 'first', 1))
      expect(shots.map((c) => c.ultimate.technique)).toEqual([
        'trigram',
        'woodbird',
        'falcon',
        'dragon',
        'roar',
        'lute',
      ])
      expect(shots.every((c) => c.entry.round === 4)).toBe(true)
      const opening = plan.tl.events.filter((e) => e.entry.actionId === shots[0].entry.actionId)
      expect(opening.map((e) => e.entry.kind)).toEqual(['skill', 'debuff', 'damage', 'control'])
      expect(shots[0].targets.map((e) => e.entry.kind)).toEqual(['damage'])
      const dragon = shots[3]
      expect(dragon.targets.map((e) => e.entry.kind)).toEqual(['shield', 'damage'])
      expect(dragon.leap!.start).toBeGreaterThan(dragon.contact)
      expect(dragon.leap!.hit).toBe(dragon.targets[1])
      expect(shots[4].leap!.profile.height).toBeGreaterThan(dragon.leap!.profile.height)
      expect(shots[5].targets.map((e) => e.entry.kind)).toEqual(['shield', 'shield', 'shield', 'heal'])
      expect(plan.casts.filter((c) => !c.entry.charge?.spent).every((c) => !c.ultimate)).toBe(true)
    }
  })

  it('木鸟离手时切到空手，重复跳转、关闭特写和四倍速均不改变出手与落点', () => {
    const plan = second()
    const bird = plan.ultimates.find((c) => c.ultimate.technique === 'woodbird')!
    const { at, contact, end } = bird
    const pose = (t: number) => techniquePose('woodbird', t, at, contact, end)
    expect([at, at + 90, contact - 160, contact - 100, contact, contact - 160].map(pose)).toEqual([
      0, 1, 2, 3, 3, 2,
    ])
    for (const shot of plan.ultimates.filter((c) => c.first)) {
      const state = projectState(plan.tl, shot.at)
      for (const [mode, speed] of [
        ['all', 4],
        ['off', 1],
      ] as const) {
        const frame = gateMoment(plan, state, shot.at, mode, speed)
        expect(frame.intro).toBeUndefined()
        expect(frame.cast).toBe(shot)
      }
      if (!shot.leap) {
        const frames = new Set<number>()
        for (let t = shot.at; t < shot.end; t += 10)
          frames.add(techniquePose(shot.ultimate.technique!, t, shot.at, shot.contact, shot.end))
        expect([...frames]).toEqual([0, 1, 2, 3])
      }
    }
    expect(directGate(plan.tl).ultimates).toEqual(plan.ultimates)
  })
})
