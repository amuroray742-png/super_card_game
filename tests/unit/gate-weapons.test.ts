import { describe, it, expect } from 'vitest'
import sharp from 'sharp'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { gateWeapon, gateSprite, WEAPON_DEMOS, GATE_SHOWCASE_STAGE } from '../../src/core/config/art.ts'
import { previewGate, previewDuel } from '../../src/core/systems/gate-preview.ts'
import { buildTimeline } from '../../src/presentation/utils/battle-timeline.ts'
import { directGate } from '../../src/presentation/utils/gate-director.ts'
import {
  weaponShot,
  shotPose,
  defense,
  staggerAt,
  transitionFrame,
} from '../../src/presentation/utils/gate-weapons.ts'

describe('武器动作与防御反馈', () => {
  it('全体英灵及其镜像共用对应武器，首批十二人各有四幅透明出手图', async () => {
    const paths = new Set<string>()
    for (const hero of HEROES) {
      const defId = hero.id
      const w = gateWeapon(gateSprite({ defId, side: 'ally' })!)!
      expect(w.kind).toBeTruthy()
      expect(gateWeapon(gateSprite({ defId, side: 'enemy', mirror: true })!)).toEqual(w)
      if (!w.path) continue
      paths.add(w.path)
      const sheet = sharp('public' + w.path)
      expect(await sheet.metadata()).toMatchObject({ width: 512, height: 128, hasAlpha: true })
      const frames = new Set<string>()
      for (let i = 0; i < 4; i++) {
        const pixels = await sheet
          .clone()
          .extract({ left: i * 128, top: 0, width: 128, height: 128 })
          .extractChannel('alpha')
          .raw()
          .toBuffer()
        expect(pixels.includes(255)).toBe(true)
        expect(pixels[0]).toBe(0)
        frames.add(pixels.toString('base64'))
      }
      expect(frames.size).toBe(4)
    }
    expect(paths.size).toBe(12)
  })
  it.each(WEAPON_DEMOS)('$key 真实出手可回跳，飞行、接敌和收招以战报为准', ({ key, ids }) => {
    const battle = previewGate(GATE_SHOWCASE_STAGE, 1001, key),
      plan = directGate(buildTimeline(battle.log, battle.roster))
    const used = new Set<string>()
    for (const cast of plan.casts) {
      if (cast.ultimate) expect(cast.weapon).toBeUndefined()
      if (!cast.weapon) continue
      const shot = weaponShot(cast)
      if (shot) {
        expect(shot.at).toBeGreaterThan(cast.at)
        expect(shot.at).toBeLessThan(shot.hit)
        const frame = (t: number) => shotPose(shot, cast, t).frame
        const samples = Array.from({ length: cast.end - cast.at }, (_, i) => cast.at + i)
        const a = samples.map(frame)
        expect(new Set(a).size).toBe(4)
        expect(samples.reverse().map(frame).reverse()).toEqual(a)
      } else if (cast.leap) {
        const l = cast.leap
        expect(transitionFrame(l, l.hit.at)).toBeUndefined()
        expect(transitionFrame(l, l.end - 1)).toBe(2)
      } else continue
      used.add(cast.entry.actorId)
    }
    expect(used).toEqual(new Set(ids))
  })
  it('保护者挡刀，吸收与破盾分别识别，免疫不触发碎片', () => {
    const entry = { round: 1, actorId: 'a', targetId: 'b', amount: 17, text: '', kind: 'damage' as const }
    expect(defense({ ...entry, kind: 'guard' })).toEqual({ id: 'a', kind: 'guard' })
    expect(defense({ ...entry, absorbed: true })).toEqual({ id: 'b', kind: 'absorb' })
    expect(defense({ ...entry, shieldState: { remaining: 0, absorbed: 3, broken: true } })?.kind).toBe(
      'break',
    )
    expect(defense({ ...entry, shieldState: { remaining: 0 } })).toBeUndefined()
    expect(defense({ ...entry, immuneElement: '金' })).toBeUndefined()
  })
  it('镜像双方均可出手，暴击后沿来袭方向击退、复位，快进降低幅度', () => {
    const b = previewDuel('arena', 1001)
    const plan = directGate(buildTimeline(b.log, b.roster))
    const actorIds = new Set(plan.casts.filter((c) => c.weapon).map((c) => c.entry.actorId))
    expect(b.roster.some((u) => u.mirror && actorIds.has(u.id))).toBe(true)
    const hit = { ...Array.from(plan.contacts.values())[0], kind: 'crit' as const }
    const at = (age: number, fast = false) =>
      staggerAt(hit, { x: 10, y: 5 }, { x: 3, y: 18 }, hit.at + age, fast)
    expect(at(56).x).toBeLessThan(0)
    expect(at(56).y).toBeGreaterThan(at(56, true).y)
    expect(Math.hypot(at(255).x, at(255).y)).toBeCloseTo(0)
  })
})
