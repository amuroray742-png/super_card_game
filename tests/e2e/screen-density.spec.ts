import { test, expect, type Page } from '@playwright/test'
import type { SaveData } from '../../src/core/model/types.ts'
import { ITEM_DEFS } from '../../src/core/config/items.ts'
import { RELIC_INDEX } from '../../src/core/config/relics.ts'
import { makeRelicUid } from '../../src/core/systems/relic.ts'
import { giveTeam, importFixture, openDungeonChannel } from './helpers'

/**
 * 小屏第一屏不能堆满字：不超过 140 字，最小 12px，只有一个金色主按钮。
 * 存档特意给得满：六人上阵、十二名队员、三十件遗物、所有材料和碎片，四条挂机补给全开。
 */
const TEAM = ['chengjisihan', 'zhugeliang', 'nangdengel', 'xiangyu', 'huatuo', 'libai']
const BENCH = ['hanxin', 'luban', 'zhangfei', 'caocao', 'zhaoyun', 'napoleon']

function fullSave(save: SaveData): void {
  giveTeam(save, [...TEAM, ...BENCH], 60)
  save.team.slots = [...TEAM]
  save.campaign.clearedStage = 36
  save.player.silver = 123_456_789
  save.player.crystals = 98_765
  for (const id of Object.keys(ITEM_DEFS) as (keyof typeof ITEM_DEFS)[]) save.items[id] = 12_345
  for (const id of [...TEAM, ...BENCH]) save.player.shards[id] = 88
  save.relics = [...RELIC_INDEX.values()].slice(0, 30).map((def, i) => ({
    uid: makeRelicUid(i + 1),
    defId: def.id,
    level: 1 + i,
    subStats: def.subStatPool.slice(0, 2),
    locked: i % 5 === 0,
  }))
  save.relicSeq = save.relics.length
}

/** 屏幕上真正看得见的文字，被抽屉盖住或滚出屏幕的不算 */
async function measure(page: Page) {
  return page.evaluate(() => {
    let text = ''
    const small = new Set<string>()
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const el = node.parentElement!
      const words = node.textContent!.replace(/\s/g, '')
      if (!words || el.closest('.sr-only, script, style')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const r = range.getBoundingClientRect()
      const x = r.x + r.width / 2
      const y = r.y + r.height / 2
      if (r.width < 3 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue
      const top = document.elementsFromPoint(x, y).find((e) => e.closest('.guide-layer') === el.closest('.guide-layer'))
      const box = el.closest('button') ?? el
      if (top && !top.contains(el) && !box.contains(top)) continue
      text += words
      if (parseFloat(getComputedStyle(el).fontSize) < 12) small.add(words)
    }
    const gold = [...document.querySelectorAll<HTMLElement>('.btn-primary')].filter((el) => {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return !!hit && el.contains(hit)
    })
    const body = document.querySelector('.body')!
    return { text, small: [...small], gold: gold.map((el) => el.innerText.trim()), sideways: body.scrollWidth - body.clientWidth }
  })
}

/** `ready` 是这一屏的主操作，不用滚就要看得到 */
const SCREENS: { name: string; path: string; ready: string | RegExp; open?: string }[] = [
  { name: '远征', path: '/expedition', ready: 'campaign-challenge' },
  { name: '远征的挂机明细', path: '/expedition', ready: 'idle-total', open: 'idle-detail-open' },
  { name: '阵位', path: '/formation', ready: 'formation-autofill' },
  { name: '卡牌', path: '/temple', ready: 'temple-filter-open' },
  { name: '背包的遗物', path: '/forge?tab=relics', ready: 'relic-atlas-open' },
  { name: '背包的材料', path: '/forge?tab=items', ready: 'backpack-item-expBookSmall' },
  { name: '背包的材料说明', path: '/forge?tab=items', ready: 'backpack-item-expBookSmall', open: 'backpack-item-expBookSmall' },
  { name: '背包的碎片', path: '/forge?tab=shards', ready: 'backpack-shard-xiangyu' },
  { name: '招募', path: '/gacha', ready: 'gacha-buy-pack_newbie_ten' },
  { name: '技能副本', path: '/dungeon?kind=skill', ready: /^dungeon-challenge-/ },
  { name: '强化副本', path: '/dungeon?kind=enhance&tier=relicStoneTier3', ready: 'dungeon-go-relic-dungeon' },
  { name: '遗物副本', path: '/dungeon?kind=relic', ready: /^dungeon-challenge-/ },
  { name: '没解锁的遗物副本', path: '/dungeon?kind=relic', ready: /^dungeon-challenge-/, open: 'dungeon-variant-relicJunHeng' },
  { name: '每日', path: '/daily', ready: 'daily-signin' },
  { name: '每日的本周目标', path: '/daily', ready: 'daily-signin', open: 'daily-period-weekly' },
  { name: '传承', path: '/legacy', ready: 'legacy-rebirth' },
]

for (const guided of [false, true]) {
  test.describe(guided ? '第一屏的文字量 · 带引导气泡' : '第一屏的文字量', () => {
    test.use({ viewport: { width: 360, height: 640 } })
    for (const screen of SCREENS) {
      test(screen.name, async ({ page }) => {
        const { token } = await importFixture(page, 'density', fullSave, { tutorialDone: !guided })
        await openDungeonChannel(token, 'skill', 'skillFire')
        await openDungeonChannel(token, 'enhance', 'enhanceTier1')
        await openDungeonChannel(token, 'relic', 'relicZhanTan')
        await page.goto('/#' + screen.path)
        await page.reload()
        await expect(page.getByTestId(screen.ready)).toBeInViewport({ ratio: 1 })
        if (screen.open) await page.getByTestId(screen.open).click()
        // 数据、图片和引导气泡都到位后再量
        await page.waitForTimeout(1200)
        const m = await measure(page)
        expect(m.text.length, m.text).toBeLessThanOrEqual(140)
        expect(m.small, '小于 12px 的文字').toEqual([])
        expect(m.gold.length, `金色主按钮：${m.gold.join('、')}`).toBeLessThanOrEqual(1)
        expect(m.sideways, '页面能左右滚动').toBeLessThanOrEqual(0)
      })
    }
  })
}
