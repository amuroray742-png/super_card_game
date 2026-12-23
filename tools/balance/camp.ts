/** 营地经营节奏报表：`npm run balance:camp` */
import { CAMP } from '../../src/core/config/economy.ts'
import { chapterDailyExp, chapterSilverPerHour } from '../../src/core/systems/camp.ts'
import { computeOfflineEfficiency } from '../../src/core/systems/idle.ts'
import { simulateCamp, type CampPlan } from './camp-sim.ts'

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
const plans: [string, Partial<CampPlan>][] = [
  ['每天上线，派驻并升级', {}],
  ['每天上线，不派驻', { staffed: false }],
  ['每周 4 天，不派驻不升级', { weekdays: [0, 2, 4, 6], staffed: false, upgrade: false }],
  ['每周连续 4 天，不派驻不升级', { weekdays: [0, 1, 2, 3], staffed: false, upgrade: false }],
  ['每周 4 天，不派驻但升级', { weekdays: [0, 2, 4, 6], staffed: false }],
]
for (const [name, part] of plans) {
  const r = simulateCamp({ days: 56, chapter: 1, weekdays: EVERY_DAY, staffed: true, upgrade: true, ...part })
  console.log(`\n${name}`)
  console.log(`  每周结晶 ${r.crystals.join(' ')}（上限 ${CAMP.ORDER_CRYSTALS * CAMP.WEEKLY_CRYSTAL_ORDERS}）`)
  console.log(`  每周交付 ${r.delivered.join(' ')}`)
  console.log(`  前 7 天升级 ${r.upgrades.slice(0, 7).join(' ')}，${r.maxedOnDay ? `第 ${r.maxedOnDay} 天三座全满` : '56 天内未满级'}`)
}

console.log('\n各章收支（每天上线，派驻并升级）')
for (const chapter of [1, 5, 10]) {
  const r = simulateCamp({ days: 56, chapter, weekdays: EVERY_DAY, staffed: true, upgrade: true })
  const daySilver = chapterSilverPerHour(chapter) * computeOfflineEfficiency(24 * 3600)
  console.log(`  第 ${chapter} 章：手册经验最高 ${(r.maxDailyExp / chapterDailyExp(chapter) * 100).toFixed(1)}%/天，`
    + `升级共花 ${(r.silverSpent / daySilver).toFixed(1)} 天银两，委托返 ${(r.silverEarned / daySilver).toFixed(1)} 天银两`)
}
