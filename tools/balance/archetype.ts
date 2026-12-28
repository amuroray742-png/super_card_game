/** 流派强度报表：`npm run balance:archetype`，约十分钟。末尾加 `-- --quick` 跳过搭档。 */
import { ARCHETYPE_LIST } from '../../src/core/config/archetypes.ts'
import { PARTNERS, type PartnerRule } from '../../src/core/config/partners.ts'
import { average, averageCeiling, bossPace, partnerGain, sampleTeams } from './archetype-teams.ts'

const TEAMS = 40
const percent = (n: number) => `${((Math.exp(n) - 1) * 100).toFixed(1)}%`

const plain = sampleTeams('designate', 0, 0, TEAMS)
const base = averageCeiling(plain)
const pace = average(plain, bossPace)
console.log('与一名医者加五名输出相比，十章首领平均')
for (const a of ARCHETYPE_LIST) {
  console.log(`\n${a.name}，引爆倍率 ${a.ratio}`)
  for (const [makers, users] of [[2, 2], [1, 2], [2, 1], [1, 1], [2, 0], [0, 2]]) {
    const teams = sampleTeams(a.id, makers, users, TEAMS)
    console.log(
      `  ${makers} 名制造者 + ${users} 名利用者  强度 ${percent(averageCeiling(teams) - base)}` +
        `  每回合伤害 ${percent(average(teams, bossPace) - pace)}`,
    )
  }
}

if (!process.argv.includes('--quick')) {
  console.log('\n单对搭档生效时的强度提升')
  const names: Record<PartnerRule, string> = {
    ...(Object.fromEntries(ARCHETYPE_LIST.map((a) => [a.id, a.name])) as Record<PartnerRule, string>),
    support: '通用辅助',
  }
  for (const [rule, name] of Object.entries(names)) {
    const pairs = PARTNERS.filter((p) => p.rule === rule)
    const gains = pairs.map((p) => partnerGain(p.members, plain.slice(0, 8)))
    console.log(`  ${name}  平均 ${percent(gains.reduce((a, b) => a + b, 0) / gains.length)}`)
    pairs.forEach((p, i) => console.log(`    ${p.desc.split(' · ')[0]}  ${percent(gains[i])}`))
  }
}
