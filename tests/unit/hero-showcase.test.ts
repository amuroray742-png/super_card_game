import { describe, expect, it } from 'vitest'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { buildTeamPower } from '../../src/core/systems/derive.ts'
import { previewHeroUltimate } from '../../src/core/systems/gate-preview.ts'
import { equipRelic, RELIC_SLOT_COUNT } from '../../src/core/systems/loadout.ts'
import { gateTimeline } from '../../src/presentation/utils/battle-timeline.ts'
import { ultimateClip } from '../../src/presentation/utils/ultimate-clip.ts'
import { previewRelicFits } from '../../src/presentation/utils/relic-fit.ts'
import { heroRuntime, heroPower } from '../../src/presentation/utils/hero-view.ts'
import {
  filterTempleRows,
  parseTempleQuery,
  templeQuery,
  templeRows,
} from '../../src/presentation/utils/temple-filter.ts'
import { buildBackpackFixture } from '../../tools/capture/relic-fixture.ts'

describe('营地档案', () => {
  it('每位英灵的试映只播放本人实际消耗蓄力的一个动作', () => {
    for (const hero of HEROES) {
      const sample = previewHeroUltimate(hero.id, 32)
      expect(sample, hero.name).toBeTruthy()
      const { battle, actorId } = sample!
      expect(battle.roster.find((unit) => unit.id === actorId)).toMatchObject({
        side: 'ally',
        defId: hero.id,
      })
      const timeline = gateTimeline(battle)
      const clip = ultimateClip(timeline, actorId)!
      expect(clip.end).toBeGreaterThan(clip.start)
      expect(clip.end).toBeLessThanOrEqual(timeline.duration)
      const calls = timeline.events.filter(
        (e) => e.at >= clip.start && e.at <= clip.end && e.entry.kind === 'skill',
      )
      expect(calls, hero.name).toHaveLength(1)
      expect(calls[0].entry.actorId).toBe(actorId)
      expect(calls[0].entry.charge?.spent).toBeTruthy()
      expect(ultimateClip(timeline, 'missing')).toBeNull()
    }
    expect(previewHeroUltimate('unknown', 32)).toBeNull()
  })
  it('战力排序与搜索条件一起往返，保持原名册顺序', () => {
    const save = buildBackpackFixture(1)
    const rows = templeRows(HEROES.slice(0, 3), save.heroes, save.team.slots).map((r, i) => ({
      ...r,
      power: [123, 200, 65][i],
    }))
    const filters = parseTempleQuery({ sort: 'power' })
    expect(templeQuery(filters)).toEqual({ sort: 'power' })
    expect(filterTempleRows(rows, filters).map((r) => r.power)).toEqual([200, 123, 65])
    expect(rows.map((r) => r.power)).toEqual([123, 200, 65])
    expect(filterTempleRows(rows, { ...filters, keyword: rows[0].id })[0].id).toBe(rows[0].id)
  })
})

describe('遗物装备试算', () => {
  it('只持有已装备件的镜像可以预览仓库散件，推荐编队增益最大者', () => {
    const save = buildBackpackFixture(1)
    const item = save.relics[0]
    save.relics = []
    save.equipped = {}
    const original = JSON.stringify(save)
    const result = previewRelicFits(save, item)
    expect(JSON.stringify(save)).toBe(original)
    expect(result.recommended).toBeTruthy()
    const id = result.recommended!
    const preview = result.fits.get(id)!
    expect(preview.delta).toBe(Math.max(...Array.from(result.fits.values(), (v) => v.delta)))
    const base = Math.floor(buildTeamPower(save))
    save.relics.push(item)
    equipRelic(save, id, 0, item.uid)
    expect(preview.after).toBe(heroPower(heroRuntime(save, id)!))
    expect(preview.delta).toBe(Math.floor(buildTeamPower(save)) - base)
  })
  it('移交和卸下都计入原持有者，禁止推荐覆盖满槽', () => {
    const save = buildBackpackFixture(1)
    const [from, to, full] = save.team.slots.map((id) => id!)
    const item = save.relics[0]
    equipRelic(save, from, 0, item.uid)
    for (let i = 0; i < RELIC_SLOT_COUNT; i++) equipRelic(save, full, i, save.relics[i + 1].uid)
    const base = Math.floor(buildTeamPower(save))
    const { fits } = previewRelicFits(save, item)
    expect(fits.get(from)?.remove).toBe(true)
    expect(fits.get(from)!.delta).toBeLessThan(0)
    expect(fits.has(full)).toBe(false)
    equipRelic(save, to, 0, item.uid)
    expect(fits.get(to)!.delta).toBe(Math.floor(buildTeamPower(save)) - base)
  })
})
