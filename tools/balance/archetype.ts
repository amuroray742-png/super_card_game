/** 流派强度报表：`npm run balance:archetype` */
import { ARCHETYPE_LIST } from '../../src/core/config/archetypes.ts'
import { averageCeiling, sampleTeams } from './archetype-teams.ts'

const TEAMS = 24
const percent = (n: number) => `${((Math.exp(n) - 1) * 100).toFixed(1)}%`

for (const a of ARCHETYPE_LIST) {
  const base = averageCeiling(sampleTeams(a.id, 0, 0, TEAMS))
  console.log(`\n${a.name}，引爆倍率 ${a.ratio}，与一名医者加五名输出相比（十章首领平均）`)
  for (const [makers, users] of [[2, 2], [1, 2], [2, 1], [1, 1], [2, 0], [0, 2]]) {
    const gap = averageCeiling(sampleTeams(a.id, makers, users, TEAMS)) - base
    console.log(`  ${makers} 名制造者 + ${users} 名利用者  ${percent(gap)}`)
  }
}
