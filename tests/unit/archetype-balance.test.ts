import { describe, expect, it } from 'vitest'
import { ARCHETYPE_LIST } from '../../src/core/config/archetypes.ts'
import { averageCeiling, sampleTeams } from '../../tools/balance/archetype-teams.ts'

/** 目标见 artifacts/archetype-design.md 的强度目标。抽样误差约 3%，这里只拦明显跑偏，细调看 `npm run balance:archetype`。 */
describe.each(ARCHETYPE_LIST)('$name的队伍强度', ({ id }) => {
  const TEAMS = 16
  const base = averageCeiling(sampleTeams(id, 0, 0, TEAMS))
  const gain = (makers: number, users: number) =>
    Math.exp(averageCeiling(sampleTeams(id, makers, users, TEAMS)) - base) - 1
  it('完整一套强过五名输出，但不超过太多', () => {
    const full = gain(2, 2)
    expect(full).toBeGreaterThan(0.07)
    expect(full).toBeLessThan(0.18)
  }, 30_000)
  it('一名制造者加一名利用者不弱于纯输出', () => {
    expect(gain(1, 1)).toBeGreaterThan(-0.05)
  }, 30_000)
})
