import { test, expect, type Page } from '@playwright/test'
import type { BattleLogEntry, BattleResult } from '../../src/core/model/types.ts'
import { getStage } from '../../src/core/config/stages.ts'
import { dismissOfflineReport, giveTeam, importFixture, waitForAction } from './helpers'

/**
 * 五条搭档规则的完整链路：编队、服务端战斗、回放、战报显示。
 *
 * 单测用的是人工构造的单位，这里用真实队伍。每条规则一正一反：
 * 正例看紧跟着搭档条目的后果，反例换掉其中一人，引爆照常发生但没有搭档效果。
 */

/** 队伍里的一个人，slot 是编队槽位：0-2 前排，3-5 后排 */
interface Member {
  id: string
  slot: number
}
const line = (...ids: string[]): Member[] => ids.map((id, slot) => ({ id, slot }))

interface BondCase {
  name: string
  /** 进动作编号，只能用 ASCII */
  slug: string
  pair: readonly [string, string]
  team: readonly Member[]
  /** 换掉搭档之一的队伍 */
  strangers: readonly Member[]
  /** 搭档条目之后的战报 */
  effect: (bond: BattleLogEntry, after: readonly BattleLogEntry[], replay: BattleResult) => void
}

/**
 * 编好队 → 打指定关卡 → 拿回服务端的权威战报。
 *
 * ⚠ 走的是**玩家那条路**（推征页的「挑战此关」），不是直接发动作：
 *   动作层与战斗层是分开的，只有走界面才能同时覆盖「服务端执行 + 表现层渲染」。
 */
async function challengeStage(
  page: Page,
  prefix: string,
  stageId: number,
  team: readonly Member[],
  level: number,
): Promise<{ result: { stageId: number; win: boolean }; replay: BattleResult }> {
  await importFixture(
    page,
    prefix,
    (save) => {
      giveTeam(
        save,
        team.map((m) => m.id),
        level,
        team.map((m) => m.slot),
      )
      // ⚠ 主线推进的唯一路径是**手动挑战**，且只能打「下一关」（不能跳关）
      //   ⇒ 想打某一关，得先把进度垫到它前一关。
      save.campaign.clearedStage = stageId - 1
    },
    // ⚠ **打第 1 关**时前置进度必须是 0 ⇒ 不能让 helper 把它抬到 1
    //   （抬了就会变成打第 2 关，`stage-detail-open` 指到的关卡就错了）。
    //   代价是账号仍在开场阶段（第 3 步）⇒ `/expedition` 在放行名单里，页面照常可开。
    { openingDone: stageId > 1 },
  )

  await page.goto('/#/expedition')
  await page.waitForLoadState('networkidle')
  await dismissOfflineReport(page)

  // ⚠ **先等存档真的加载完**：SPA 走 hash 路由，`networkidle` 立刻满足，
  //   但 store 还没拿到服务端存档时，页面会以为「没编队」，
  //   点「挑战此关」会被送去阵位页而不是发起挑战（铁律 #13）。
  //   「主卡指向下一关的名字」就是存档已加载的证据。
  await expect(page.getByTestId('stage-detail-open')).toContainText(getStage(stageId).name)

  const body = await waitForAction(page, 'campaign.challenge', {
    trigger: async () => {
      await page.getByTestId('campaign-challenge').click()
    },
  })

  const result = body.result as unknown as { stageId: number; win: boolean }
  expect(result.stageId, '推征页的「挑战此关」必须打下一关').toBe(stageId)
  const replay = body.replay as BattleResult
  expect(replay, '服务端必须把战斗回放放在响应的 replay 字段').toBeTruthy()
  return { result, replay }
}

/**
 * 断言「羁绊条目在战报面板里看得见」。
 *
 * 铁律 #27：会改变战斗结果的规则必须在玩家眼前。
 * `.log-line.linked` 是羁绊条目的专属样式（金色左边框）。
 */
async function expectBondVisible(page: Page, bond: BattleLogEntry, name: string): Promise<void> {
  const panel = page.getByTestId('challenge-replay')
  await expect(panel).toBeVisible({ timeout: 10_000 })
  await panel.getByTestId('battle-skip').click()
  await expect(panel.getByTestId('battle-log-list')).toContainText(bond.text)
  await expect(panel.locator('.log-line.linked').filter({ hasText: name }).first()).toBeVisible()
}

/** 第 31 关首领，Lv50。每支队伍实测 100 个以上种子，胜率和触发率都是 100%。 */
const STAGE = 31
const LEVEL = 50

const CASES: readonly BondCase[] = [
  {
    name: '合围',
    slug: 'designate',
    pair: ['hanxin', 'zhangliang'],
    team: line('hanxin', 'libai', 'nangdengel', 'zhangliang'),
    strangers: line('hannibal', 'xiangyu', 'zhangfei', 'zhangliang', 'nangdengel'),
    effect: (bond, [next]) => {
      expect(next, '标定搭档应当立刻再补一击').toMatchObject({
        kind: 'damage',
        actorId: 'hanxin',
        targetId: bond.targetId,
      })
      expect(next.detonate).toBeUndefined()
    },
  },
  {
    name: '拓印',
    slug: 'dot',
    pair: ['tesla', 'zhouyu'],
    team: line('zhouyu', 'libai', 'nangdengel', 'tesla'),
    strangers: line('wentianxiang', 'libai', 'hanxin', 'zhouyu', 'nangdengel'),
    effect: (bond) => {
      expect(bond.text).toContain('防御')
      expect(bond.targetId).toBe('boss_wasteland#0')
    },
  },
  {
    name: '破阵',
    slug: 'stun',
    pair: ['xiangyu', 'fankuai'],
    team: line('xiangyu', 'fankuai', 'libai', 'nangdengel'),
    strangers: line('xiangyu', 'libai', 'hanxin', 'turing', 'nangdengel'),
    effect: (bond) => {
      expect(bond.chargeGain, '震慑搭档应当拿到蓄力').toMatchObject({ id: 'fankuai' })
      expect(bond.chargeGain!.cur).toBeGreaterThan(0)
    },
  },
  {
    name: '接骑',
    slug: 'shield',
    pair: ['zhaoyun', 'mayuan'],
    team: line('zhaoyun', 'mayuan', 'libai', 'nangdengel'),
    strangers: line('mayuan', 'libai', 'xiangyu', 'qijiguang', 'nangdengel'),
    effect: (_, [next]) => {
      expect(next, '护盾搭档应当立刻补盾').toMatchObject({
        kind: 'shield',
        actorId: 'zhaoyun',
        targetId: 'mayuan',
      })
      expect(next.amount).toBeGreaterThan(0)
    },
  },
  {
    name: '接诊',
    slug: 'support',
    pair: ['huatuo', 'lishizhen'],
    team: line('hanxin', 'libai', 'xiangyu', 'huatuo', 'lishizhen'),
    strangers: line('hanxin', 'libai', 'xiangyu', 'huatuo', 'nangdengel'),
    effect: (bond, _, replay) => {
      expect(bond.text).toContain('鼓舞')
      expect(replay.roster.find((u) => u.id === bond.targetId)?.side).toBe('ally')
    },
  },
]

test.describe('主线搭档的真实触发', () => {
  for (const c of CASES) {
    test(`${c.pair.join(' × ')} 触发「${c.name}」，战报里看得见后果`, async ({ page }) => {
      const { result, replay } = await challengeStage(page, 'bond-' + c.slug, STAGE, c.team, LEVEL)
      expect(result.win).toBe(true)
      const index = replay.log.findIndex((e) => e.bond && c.pair.includes(e.bond.initiator))
      expect(index, `服务端战报里没有「${c.name}」`).toBeGreaterThanOrEqual(0)
      const bond = replay.log[index]
      expect(bond.bond!.name).toBe(c.name)
      expect([bond.bond!.initiator, bond.bond!.partner].sort()).toEqual([...c.pair].sort())
      c.effect(bond, replay.log.slice(index + 1), replay)
      // 每对每回合最多一次
      const rounds = replay.log.filter((e) => e.bond && c.pair.includes(e.bond.initiator)).map((e) => e.round)
      expect(new Set(rounds).size).toBe(rounds.length)
      await expectBondVisible(page, bond, c.name)
    })

    test(`缺了一人，「${c.name}」不触发`, async ({ page }) => {
      const { replay } = await challengeStage(page, 'bond-solo-' + c.slug, STAGE, c.strangers, LEVEL)
      expect(c.pair.every((id) => replay.roster.some((u) => u.id === id))).toBe(false)
      if (c.slug !== 'support')
        expect(
          replay.log.some((e) => e.detonate?.archetype === c.slug),
          '换了人也应当照常引爆，否则这条用例是空转',
        ).toBe(true)
      expect(replay.log.filter((e) => e.bond)).toHaveLength(0)
    })
  }
})
