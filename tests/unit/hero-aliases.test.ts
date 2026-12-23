/** 「曹大家」是班昭的尊称，已换成宣文君；旧档里的队员必须完整转过来。 */
import { describe, expect, it } from 'vitest'
import { HERO_ID_ALIASES, ROSTER } from '../../src/core/config/heroes/roster.ts'
import { createNewSave, normalizeSave } from '../../src/core/save/schema.ts'
import { restoreSave, splitSave } from '../../src/core/save/serialize.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import type { SaveData } from '../../src/core/model/types.ts'

const OLD = 'caodajia'
const NEW = 'xuanwenjun'

function oldSave(): SaveData {
  const save = createNewSave(1_700_000_000_000, 7)
  save.heroes[OLD] = { ...createHeroState(OLD, 1), level: 88, star: 4, skillLevels: [3, 5, 7] }
  save.heroes.banzhao = createHeroState('banzhao', 1)
  save.player.shards = { [OLD]: 6, banzhao: 2 }
  save.equipped = { [`${OLD}#2`]: { heroId: OLD, relicId: 'r1' } }
  save.team.slots = [null, 'banzhao', null, OLD, null, null]
  save.team.tactics = { [OLD]: { interrupt: true } }
  save.team.presets = [{ id: 'p', name: '授书', slots: [OLD, null, null, null, null, null], tactics: { [OLD]: { aoe: 'ready' } } }]
  save.gacha.history = [{ poolId: 'standard', heroId: OLD, rarity: 'N', isNew: true, at: 1 }]
  save.arena.ladder.squads[0][0] = OLD
  save.arena.defenseLoadout = {
    heroes: [OLD, null, null, null, null, null], stars: [4], skills: [[3, 5, 7]], relicSets: [[]], runes: [], arenaLevel: 1,
  }
  return save
}

describe('已更换英灵的旧档折算', () => {
  it('对照表指向现行名册，旧 id 不再使用', () => {
    const ids = new Set(ROSTER.map((hero) => hero.id))
    for (const [from, to] of Object.entries(HERO_ID_ALIASES)) {
      expect(ids.has(from)).toBe(false)
      expect(ids.has(to)).toBe(true)
    }
  })

  it('养成、碎片、遗物、编队、预设、抽卡记录和竞技阵容全部保留', () => {
    const { body } = splitSave(oldSave())
    const save = restoreSave(JSON.parse(JSON.stringify(body)), [])
    expect(save.heroes[NEW]).toMatchObject({ id: NEW, level: 88, star: 4, skillLevels: [3, 5, 7] })
    expect(save.player.shards).toEqual({ [NEW]: 6, banzhao: 2 })
    expect(save.equipped).toEqual({ [`${NEW}#2`]: { heroId: NEW, relicId: 'r1' } })
    expect(save.team.slots).toEqual([null, 'banzhao', null, NEW, null, null])
    expect(save.team.tactics).toEqual({ [NEW]: { interrupt: true } })
    expect(save.team.presets[0]).toMatchObject({ name: '授书', slots: [NEW, null, null, null, null, null], tactics: { [NEW]: { aoe: 'ready' } } })
    expect(save.gacha.history[0].heroId).toBe(NEW)
    expect(save.arena.ladder.squads[0][0]).toBe(NEW)
    expect(save.arena.defenseLoadout?.heroes[0]).toBe(NEW)
    expect(JSON.stringify(save)).not.toContain(OLD)
  })

  it('离线缓存只走 normalizeSave 也能折算，且不改动传入的存档', () => {
    const raw = oldSave()
    expect(normalizeSave(raw).heroes[NEW].level).toBe(88)
    expect(raw.heroes[OLD].level).toBe(88)
  })

  it('新旧 id 并存时碎片相加，重复载入结果不变', () => {
    const raw = oldSave()
    raw.player.shards[NEW] = 4
    raw.heroes[NEW] = { ...createHeroState(NEW, 1), level: 90 }
    const once = normalizeSave(raw)
    expect(once.player.shards[NEW]).toBe(10)
    expect(once.heroes[NEW].level).toBe(90)
    expect(normalizeSave(once).player.shards[NEW]).toBe(10)
  })
})
