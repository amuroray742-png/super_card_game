import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import {
  gateDungeon,
  gateSprite,
  gateVictoryFrame,
  gateVictoryPath,
  hasGateScene,
} from '../../src/core/config/art.ts'
import { DUNGEON_STAGES } from '../../src/core/config/dungeons.ts'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { dungeonEnemies } from '../../src/core/systems/dungeons.ts'
import { DUNGEON_DEMOS, previewDungeonGate } from '../../src/core/systems/gate-preview.ts'
import { buildTimeline, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import { cameraAt } from '../../src/presentation/utils/gate-camera.ts'
import {
  advanceGateTime,
  canShowGate,
  directGate,
  gateMoment,
  gatePosition,
} from '../../src/presentation/utils/gate-director.ts'
import { leapPose } from '../../src/presentation/utils/gate-melee.ts'
import { celebratingTeam, victoryAt, victoryPose } from '../../src/presentation/utils/gate-victory.ts'

describe('副本像素战场', () => {
  it('按关卡区分相同敌阵，三档共享主题，所有名册均有出场造型', async () => {
    const paths = new Map<string, string>()
    expect(DUNGEON_STAGES).toHaveLength(42)
    for (const stage of DUNGEON_STAGES) {
      const field = gateDungeon(stage.id)!
      expect(field.stage).toEqual(stage)
      expect(hasGateScene(stage.id)).toBe(true)
      expect(paths.get(stage.variantId) ?? field.path).toBe(field.path)
      paths.set(stage.variantId, field.path)
      const enemies = dungeonEnemies(stage)
      expect(enemies.map((e) => e.id)).toEqual(stage.enemyIds)
      for (const e of enemies) expect(gateSprite({ side: 'enemy', defId: e.id })).toBeDefined()
    }
    expect(paths.size).toBe(14)
    expect(new Set(paths.values()).size).toBe(paths.size)
    for (const path of paths.values()) {
      expect(await sharp('public' + path).metadata()).toMatchObject({ width: 810, height: 1440 })
    }
    expect(gateDungeon(31)).toBeUndefined()
    expect(hasGateScene('31')).toBe(false)
    expect(hasGateScene('missing')).toBe(false)
    expect(
      previewDungeonGate.bind(null, DUNGEON_STAGES.find((s) => s.difficulty === 'hard')!.id, 1),
    ).toThrow()
  })
  it('每个简易试映都有六人胜利与近战终结技', () => {
    expect(DUNGEON_DEMOS).toHaveLength(14)
    for (const stage of DUNGEON_DEMOS) {
      for (let seed = 1; seed <= 8; seed++) {
        const battle = previewDungeonGate(stage.id, seed)
        const tl = buildTimeline(battle.log, battle.roster, battle.win)
        expect(canShowGate(stage.id, battle.roster)).toBe(true)
        expect(tl.victoryAt).toBeDefined()
        expect(celebratingTeam(tl, projectState(tl, tl.duration))).toHaveLength(6)
        expect(directGate(tl).ultimates.some((c) => c.leap && c.slow && !c.ultimate.wide)).toBe(true)
      }
    }
  })
})

const sample = previewDungeonGate(DUNGEON_DEMOS.find((s) => s.variantId === 'relicLingDong')!.id, 1)
const tl = buildTimeline(sample.log, sample.roster, sample.win)
const plan = directGate(tl)
const cast = plan.ultimates.find((c) => c.leap && c.slow && !c.ultimate.wide)!
const leap = cast.leap!
const { hit } = cast.slow!

describe('终结技跟拍与慢动作', () => {
  it('以首次实伤为中心分段变速，能跨越边界，关特写和高速跳过慢镜', () => {
    expect(advanceGateTime(plan, hit - 80, 112, 'all', 1)).toBeCloseTo(hit - 40)
    expect(advanceGateTime(plan, hit - 80, 112, 'first', 2)).toBeCloseTo(hit)
    expect(advanceGateTime(plan, hit + 12, 66, 'all', 1)).toBeCloseTo(hit + 32)
    expect(advanceGateTime(plan, hit - 80, 224 + 60 + 66, 'all', 1)).toBeCloseTo(hit + 32)
    expect(advanceGateTime(plan, hit - 80, 112, 'off', 1)).toBe(hit + 32)
    expect(advanceGateTime(plan, hit - 80, 100, 'all', 4)).toBe(hit + 320)
    expect(advanceGateTime(plan, hit, 0, 'all', 1)).toBe(hit)
    expect(gateMoment(plan, projectState(tl, hit), hit, 'all', 1).slow).toEqual(cast.slow)
    expect(gateMoment(plan, projectState(tl, hit), hit, 'all', 4).slow).toBeUndefined()
  })
  it('吸收、持续掉血、治疗均不慢放，多段只选择首次实际受伤', () => {
    const damage = leap.hit.entry
    const shield = { ...damage, absorbed: true }
    const action = (...effects: (typeof damage)[]) =>
      directGate(buildTimeline([cast.entry, ...effects], tl.roster)).ultimates[0]
    expect(action(shield, { ...damage, kind: 'dot' }, { ...damage, kind: 'heal' }).slow).toBeUndefined()
    const combo = action(shield, damage, damage)
    expect(combo.slow?.hit).toEqual(combo.targets[1].at)
  })
  it('跟拍由跳跃位置推导，落地回到连放镜头，首领和合击可独占构图', () => {
    const w = 360,
      h = 640
    const home = gatePosition(cast.ultimate.actor, w, h)
    const target = gatePosition(tl.roster.find((u) => u.id === leap.hit.entry.targetId)!, w, h)
    const lens = (t: number, speed = 1, locked = false) => {
      const moment = gateMoment(plan, projectState(tl, t), t, 'all', speed)
      const pose = t >= leap.start && t < leap.end ? leapPose(leap, t, home, target, w) : undefined
      return cameraAt(moment, t, speed, w, h, home, target, pose, locked, 0)
    }
    const strike = lens(hit)
    expect(strike).toMatchObject({ mode: 'follow', pulse: 1 })
    expect(strike.aimY).toBeLessThan(lens(leap.takeoff).aimY)
    expect(lens(hit, 1, true).mode).toBe('wide')
    expect(lens(hit, 4)).toMatchObject({ mode: 'wide', zoom: 0, scale: 1, pulse: 0 })
    expect(lens(leap.end - 0.001).zoom).toBeCloseTo(lens(leap.end).zoom, 4)
    for (let t = leap.start; t < leap.end; t += 8) {
      const { left, top, scale } = lens(t)
      expect(left + 0.046 * w * scale).toBeGreaterThanOrEqual(0)
      expect(left + 0.954 * w * scale).toBeLessThanOrEqual(w)
      expect(top + (h - 47) * scale + 38).toBeLessThanOrEqual(h + 0.001)
    }
    expect(lens(hit)).toEqual(strike)
  })
})

describe('全队胜利致意', () => {
  it('仅在胜利战报末尾追加独立时段，不改变事件、回合与战斗状态', () => {
    const base = buildTimeline(sample.log, sample.roster)
    expect(base.victoryAt).toBeUndefined()
    expect(buildTimeline([], [], true).victoryAt).toBeUndefined()
    expect(tl.victoryAt).toBe(base.duration)
    expect(tl.events).toEqual(base.events)
    expect(tl.rounds).toEqual(base.rounds)
    expect(tl.checkpoints).toEqual(base.checkpoints)
    expect(victoryAt(tl, base.duration - 1)).toBeUndefined()
    expect(victoryAt(tl, base.duration)).toBe(0)
    expect(victoryAt(tl, (base.duration + tl.duration) / 2)).toBeCloseTo(0.5)
    expect(victoryAt(tl, tl.duration)).toBeUndefined()
    expect(projectState(tl, tl.duration).units).toEqual(projectState(base, base.duration).units)
  })
  it('仅在场存活的队员按原阵位起跳和致意，倍速时直接定格', () => {
    const state = projectState(tl, tl.duration)
    const [fallen, absent, ...others] = celebratingTeam(tl, state)
    state.units[fallen.id].alive = false
    state.units[absent.id].visible = false
    expect(celebratingTeam(tl, state)).toEqual(others)
    const team = celebratingTeam(tl, projectState(tl, tl.duration))
    const heights = new Set<number>()
    for (const u of team) {
      const home = gatePosition(u, 360, 640)
      const pose = (p: number, fast = false) => victoryPose(u, home, 360, 640, p, fast)
      expect(pose(0)).toMatchObject({ x: home.x, y: home.y, frame: 0, lift: 0 })
      expect(pose(0.35).frame).toBe(1)
      heights.add(pose(0.35).lift)
      expect(pose(0.91)).toMatchObject({ frame: 2, lift: 0 })
      expect(pose(0, true)).toEqual(pose(1))
    }
    expect(heights.size).toBeGreaterThan(1)
  })
  it('全员三帧独立透明图集，边缘留白且动作剪影不重复', async () => {
    const hashes = new Set<string>()
    for (const hero of HEROES) {
      const key = gateSprite({ side: 'ally', defId: hero.id })!.splash!
      const sheet = sharp('public' + gateVictoryPath(key))
      expect(await sheet.metadata()).toMatchObject({ width: 384, height: 128, hasAlpha: true })
      const alpha = await sheet.extractChannel('alpha').raw().toBuffer()
      for (const frame of [0, 1, 2] as const) {
        const { x, y, w, h } = gateVictoryFrame(frame)
        const hash = createHash('sha256')
        let border = 0,
          opaque = 0
        for (let row = y; row < y + h; row++) {
          const start = row * 384 + x
          const line = alpha.subarray(start, start + w)
          hash.update(line)
          for (let i = 0; i < w; i++) {
            if (i === 0 || i === w - 1 || row === y || row === y + h - 1) border += line[i]
            if (line[i] > 128) opaque++
          }
        }
        expect(border, hero.id).toBe(0)
        expect(opaque, hero.id).toBeGreaterThan(500)
        hashes.add(hash.digest('hex'))
      }
    }
    expect(hashes.size).toBe(HEROES.length * 3)
  })
})
