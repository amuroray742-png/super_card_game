import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { existsSync } from 'node:fs'
import {
  GATE_ART,
  GATE_BOSS_DEMOS,
  GATE_SHOWCASE_STAGE,
  gateFrame,
  gateSprite,
  gateUltimateArt,
  hasGateScene,
  portraitPath,
} from '../../src/core/config/art.ts'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { STAGES, getStage, stageEncounter } from '../../src/core/config/stages.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { runBattle } from '../../src/core/systems/battle.ts'
import { buildTimeline } from '../../src/presentation/utils/battle-timeline.ts'
import { canShowGate, directGate, gatePosition } from '../../src/presentation/utils/gate-director.ts'

function replay(start: number, stageId: number) {
  const stage = getStage(stageId)
  const result = runBattle({
    allies: HEROES.slice(start, start + 6).map((def, slot) => ({
      def,
      slot,
      relics: [],
      state: { ...createHeroState(def.id, 0), level: 31 },
    })),
    ...stageEncounter(stage),
    enemyScale: stage.enemyScale,
    ctx: { mode: 'pve', seed: 1001 },
  })
  return buildTimeline(result.log, result.roster)
}

describe('第一章混编回放', () => {
  it('逐人核对四帧透明图集、配色和大招立绘，补帧不能借用其他队员', async () => {
    const sheets = new Map<string, { data: Buffer; width: number; height: number }>()
    const variants = new Set<string>()
    const art = new Set<string>()
    for (const hero of HEROES) {
      const sprite = gateSprite({ side: 'ally', defId: hero.id })!
      expect(sprite, hero.name).toBeDefined()
      const path = 'public' + GATE_ART[sprite.atlas]
      if (!sheets.has(path)) {
        const { data, info } = await sharp(path)
          .extractChannel('alpha')
          .raw()
          .toBuffer({ resolveWithObject: true })
        sheets.set(path, { data, width: info.width, height: info.height })
      }
      const sheet = sheets.get(path)!
      variants.add([sprite.atlas, sprite.row, sprite.hue ?? 0].join('/'))
      const splash = gateUltimateArt(hero.id)
      expect(existsSync('public' + splash.path)).toBe(true)
      art.add(splash.path + '@' + ('x' in splash ? splash.x : 0))
      if (!sprite.splash) expect(splash.path).toBe(portraitPath(hero.id))
      if (sprite.leapSheet) expect(sprite.splash && sprite.melee).toBeTruthy()
      if (sprite.projectile) expect(sprite.melee).toBeUndefined()
      for (let frame = 0; frame < 4; frame++) {
        const { x, y, w, h } = gateFrame(sprite, frame)
        expect(x + w).toBeLessThanOrEqual(sheet.width)
        expect(y + h).toBeLessThanOrEqual(sheet.height)
        let pixels = 0
        for (let row = y; row < y + h; row++) {
          const offset = row * sheet.width + x
          for (let j = offset; j < offset + w; j++) if (sheet.data[j] > 100) pixels++
        }
        expect(pixels, hero.name).toBeGreaterThan(w * h * 0.1)
        expect(pixels, hero.name).toBeLessThan(w * h * 0.92)
      }
    }
    expect(art.size).toBe(HEROES.length)
    expect(variants.size).toBe(HEROES.length)
  })

  it('每一关的真实名册都能进场，保留其他章节、未知敌人和无主线关卡的回退', () => {
    for (const stage of STAGES) {
      const supported = stage.chapter === 1 || GATE_BOSS_DEMOS.some((trial) => trial.stage === stage.id)
      expect(hasGateScene(stage.id)).toBe(supported)
      if (!supported) continue
      const tl = replay((stage.id * 6) % HEROES.length, stage.id)
      expect(canShowGate(stage.id, tl.roster)).toBe(true)
    }
    const { roster } = replay(0, 1)
    expect(canShowGate(1, [...roster, { ...roster.at(-1)!, side: 'enemy', defId: 'missing' }])).toBe(false)
    for (const id of [0, 0.5, undefined, NaN]) expect(canShowGate(id, roster)).toBe(false)
  })

  it('混编上场时按本人的动作和立绘出招，纯增减益、控制、持续效果也有特写', () => {
    const kinds = new Set<string>()
    for (let i = 0; i < HEROES.length; i += 6) {
      const plan = directGate(replay(i, GATE_SHOWCASE_STAGE))
      for (const c of plan.ultimates) {
        const { actor, art } = c.ultimate
        const sprite = gateSprite(actor)!
        expect(art).toEqual(gateUltimateArt(actor.defId))
        const damage = c.targets.find((ev) => ev.entry.kind === 'damage')
        expect(c.leap?.hit).toBe(sprite.melee ? damage : undefined)
        for (const { entry } of c.targets) {
          expect(entry.actionId).toBe(c.entry.actionId)
          expect(entry.actorId).toBe(actor.id)
          expect(entry.targetId).toBeTruthy()
          if (entry.kind === 'dot') expect(entry.amount).toBe(0)
          if (entry.kind === 'heal') expect(entry.amount).toBeGreaterThan(0)
          kinds.add(entry.kind)
        }
      }
    }
    for (const kind of ['buff', 'debuff', 'control', 'dot', 'damage', 'shield', 'heal'])
      expect(kinds.has(kind), kind).toBe(true)
  })

  it.each([
    [360, 572],
    [360, 732],
    [430, 864],
  ])('第 3 关同列两只怪在 %i × %i 的前后排和技能栏之间留够间距', (w, h) => {
    const tl = replay(0, 3)
    const [front, rear] = tl.roster
      .filter((u) => u.side === 'enemy')
      .sort((a, b) => a.slot - b.slot)
      .map((u) => gatePosition(u, w, h, true))
    expect(rear.x).toBe(front.x)
    expect(rear.y - rear.height).toBeGreaterThan(75)
    expect(rear.y + 33).toBeLessThan(front.y - front.height)
  })
})
