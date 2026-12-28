import { test, expect, type Page } from '@playwright/test'
import type { BattleLogEntry, BattleResult } from '../../src/core/model/types.ts'
import { getStage } from '../../src/core/config/stages.ts'
import { dismissOfflineReport, giveTeam, importFixture, waitForAction } from './helpers'

/**
 * **PvE 指定搭档羁绊的真实触发**（端到端）。
 *
 * ## 这条用例守什么
 *
 * 36 对指定搭档（`core/config/partners.ts`）的触发逻辑由 core 的
 * `systems/partner-battle.ts` 独家产出。此前**只有 core 单测**守着
 * （`tests/unit/pve-partners.test.ts`），**没有任何端到端用例**证明
 * 「玩家真把两个人编在一起 → 服务端真在战斗里打出羁绊 → 战报里真看得见」。
 *
 * 单测用的是人工构造的单位，绕开了整条真实链路：
 * 服务端执行战斗 → 回放一次性回传 → 表现层把战报渲染成玩家能读的列表。
 * 这三段里任何一段没接上，单测照样全绿（历史教训：配置齐全 ≠ 功能可用）。
 *
 * ## 每条规则断言四层
 *
 * ① **真触发**：服务端的权威回放里有 `bond` 条目，且发起者 / 搭档 / 目标都对；
 * ② **真生效**：羁绊条目**紧跟着**的那条战报，就是机制本身产出的后果
 *    （补盾 / 补血 / 追加轻击 / 追击 / 循标命中…）——不是一句空文案；
 * ③ **看得见**：战报面板里这条羁绊带专属样式（金色左边框 · `.log-line.linked`）；
 * ④ **成对**：只上一人 ⇒ 零羁绊（反例必须真的打过一场，否则是空转）。
 *
 * ⚠ 不写「伤害恰好 0.7 倍」这类**数值比值**断言：服务端的战斗种子不可控，
 *   且每发直伤各自滚随机系数 ⇒ 比值必抖。改用 core 在机制内部产出的
 *   **标记条目**（如「破阵压制」）来证明数值真被改过。
 */

/** 一支队伍里的一个人（`slot` 是**真实编队槽位**：0-2 前排 / 3-5 后排） */
interface Member {
  id: string
  slot: number
}

/** 羁绊后果的断言上下文 */
interface BondCtx {
  replay: BattleResult
  /** 羁绊条目本身 */
  bond: BattleLogEntry
  /** 羁绊条目在战报里的下标 */
  index: number
}

/** 一条羁绊规则的端到端用例 */
interface BondCase {
  /** 规则名（战报里 `bond.name`） */
  name: string
  /**
   * 规则的 ASCII 短码。
   *
   * ⚠ **只能是 ASCII**：它会被拼进动作编号（`save.import` 的幂等键），
   *   而动作编号的正则是 `/^[A-Za-z0-9_.:-]{1,64}$/`（`action-protocol.ts`）
   *   ⇒ 塞中文会直接被服务端以 400 拒掉（回包里没有 `ok` 字段）。
   */
  slug: string
  /** 规则一句话说明（失败时给人看的） */
  desc: string
  /** 搭档两人 */
  pair: readonly [string, string]
  /** 正例编队 */
  team: readonly Member[]
  /** 反例编队：只有搭档之一（+ 陪练），羁绊不该触发 */
  solo: readonly Member[]
  /** 关卡 id */
  stage: number
  /** 等级 */
  level: number
  /** 羁绊后果的断言（战报里） */
  effect: (a: BondCtx) => void
  /**
   * 反例的「前置真的发生了」断言。
   *
   * ⚠ 反例必须**证明它不是空转**：机制的前提在反例里照样发生，
   *   只有「羁绊」这一环没发生 ⇒ 才能说明「是搭档在起作用」。
   */
  soloEffect?: (replay: BattleResult) => void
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

/** 羁绊条目之后、**由某个单位产出**的第一条战报（羁绊后果就挂在它身上） */
function firstEntryBy(log: readonly BattleLogEntry[], from: number, actorId: string): BattleLogEntry | undefined {
  return log.slice(from + 1).find((e) => e.actorId === actorId)
}

/** 名册里某个单位的真实槽位（0-2 前排 / 3-5 后排） */
function boardSlotOf(replay: BattleResult, unitId: string): number | undefined {
  return replay.roster.find((u) => u.id === unitId)?.slot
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

/**
 * 11 条规则的端到端矩阵。
 *
 * ⚠ 每一行的关卡 / 槽位 / 等级都是**实测挑出来的**（多组随机种子跑真实战斗，
 *   羁绊触发率与胜率都是 100%），不是猜的。
 */
const CASES: readonly BondCase[] = [
  {
    name: '相济',
    slug: 'aid',
    desc: '一人支援半血以下队友，搭档清除该队友最早的持续伤害',
    pair: ['fanli', 'xianfuren'],
    team: [
      { id: 'fanli', slot: 0 },
      { id: 'xianfuren', slot: 1 },
      { id: 'zhangliang', slot: 2 },
      { id: 'hanxin', slot: 3 },
      { id: 'xiangyu', slot: 4 },
      { id: 'libai', slot: 5 },
    ],
    solo: [
      { id: 'fanli', slot: 0 },
      { id: 'zhangliang', slot: 1 },
      { id: 'hanxin', slot: 2 },
      { id: 'xiangyu', slot: 3 },
      { id: 'libai', slot: 4 },
      { id: 'sunwu', slot: 5 },
    ],
    stage: 141,
    // ⚠ 等级定在 **87**（2026-12-02 难度重标后重挑）。
    //   这个等级是**按当时的难度曲线挑的**——难度一改，它就会掉出「稳定窗口」，
    //   变成随机挂的 flaky 用例（战斗种子来自存档 RNG，每个新账号都不同）。
    //   - Lv80：约 3% 的种子会打输 ⇒ E2E 断言 `win === true` 就会随机挂。
    //   - Lv85（旧值）：**第五章锚点重标后**（73.0165 → 75.8544）
    //     羁绊触发率掉到 99.3%（实测 300 个种子挂了 3 个）。
    //   - 等级也不能更高：Lv93 以上我方赢得太轻松，没人掉到半血以下
    //     ⇒ 「相济」的前提（支援半血以下队友）不成立 ⇒ 羁绊反而不触发（实测 Lv93 只触发 93.7%）。
    //   Lv87 实测 800 个种子：触发 800/800、胜 800/800（Lv86 / Lv88 同样 800/800）。
    level: 87,
    effect: ({ replay, bond }) => {
      // 前提：被支援的队友**身上真的带着持续伤害**（敌方「孢雾翼」的毒雾）
      const burned = replay.log.find(
        (e) => e.kind === 'dot' && e.targetId === bond.targetId && e.round < bond.round,
      )
      expect(burned, '「相济」的前提是队友身上带着持续伤害').toBeTruthy()
      // 后果：搭档把那一层持续伤害**清掉了** ⇒ 净化当回合这位队友不再掉毒
      //   （毒雾每 3 回合才重新挂一次，所以「当回合不再掉毒」就是被净化过的证据）
      expect(
        replay.log.find((e) => e.kind === 'dot' && e.targetId === bond.targetId && e.round === bond.round),
        '「相济」净化之后，被净化者当回合不该再掉持续伤害',
      ).toBeUndefined()
      expect(bond.text).toContain('净化')
    },
    soloEffect: (replay) => {
      // 反例必须证明「毒照样上、支援照样发生」—— 否则「没触发」证明不了任何事
      expect(
        replay.log.filter((e) => e.kind === 'dot' && e.amount > 0).length,
        '没有搭档时，敌方那层毒雾照样会挂上来',
      ).toBeGreaterThan(0)
      expect(
        replay.log.filter((e) => e.kind === 'heal' && e.actorId === 'fanli' && e.amount > 0).length,
        '没有搭档时，支援者照样会治疗队友',
      ).toBeGreaterThan(0)
    },
  },
  {
    name: '合围',
    slug: 'enc',
    desc: '两人从不同列直击同一目标，封住它的下一次援护',
    pair: ['hanxin', 'zhangliang'],
    team: [
      { id: 'hanxin', slot: 0 },
      { id: 'zhangliang', slot: 1 },
      // 班超「探明后阵」会**打后排** ⇒ 才会触发敌方「同列援护」的判定
      { id: 'banchao', slot: 2 },
      { id: 'nangdengel', slot: 3 },
      { id: 'libai', slot: 4 },
      { id: 'zhugeliang', slot: 5 },
    ],
    solo: [
      { id: 'hanxin', slot: 0 },
      { id: 'banchao', slot: 1 },
      { id: 'nangdengel', slot: 2 },
      { id: 'libai', slot: 3 },
      { id: 'zhugeliang', slot: 4 },
      { id: 'xiangyu', slot: 5 },
    ],
    stage: 189,
    level: 150,
    effect: ({ replay, bond }) => {
      // 触发条件：两个人在**同一回合**打到**同一个目标**（且分属不同列）
      for (const who of [bond.bond!.initiator, bond.bond!.partner]) {
        const hit = replay.log.find(
          (e) =>
            e.kind === 'damage' &&
            e.actorId === who &&
            e.targetId === bond.targetId &&
            e.round === bond.round,
        )
        expect(hit, `「合围」要求两人打到同一目标：${who} 在第 ${bond.round} 回合没打到 ${bond.targetId}`).toBeTruthy()
      }
      // 后果：敌方那次「同列援护」被**封住**（战报里点名是谁没能挡下）
      const denied = replay.log.find((e) => e.kind === 'tactic' && e.text.includes('援护被封住'))
      expect(denied, '「合围」没有封住任何一次援护 ⇒ 机制后果没发生').toBeTruthy()
      expect(denied!.actorId, '被封住援护的应当就是被围的那只敌人').toBe(bond.targetId)
      // ⚠ **「封住下一次援护」是一次性的**（`denyNextGuard` 用掉即清，
      //   见 `core/systems/traits.ts` 的 `resolveGuardTarget`）⇒
      //   敌方**之后**仍可照常援护 ⇒ 只断言「**被封的那一次**没有真的挡下」。
      //   旧断言写的是「敌方这局一次都没援护成功」⇒ 与规则文案矛盾，
      //   敌方多一次援护机会的种子就会随机挂（实测约 1/10）。
      expect(
        replay.log.filter(
          (e) => e.kind === 'guard' && e.actorId === denied!.actorId && e.round === denied!.round,
        ),
        '被封住的那一次援护不该真的挡下这一击',
      ).toHaveLength(0)
    },
    soloEffect: (replay) => {
      // 反例必须证明「敌方本来是会援护的」—— 否则「没触发」证明不了任何事
      expect(
        replay.log.filter((e) => e.kind === 'guard' && e.actorId.startsWith('ice_guard')).length,
        '没有搭档时，敌方本该照常同列援护',
      ).toBeGreaterThan(0)
    },
  },
  {
    name: '校射',
    slug: 'sight',
    desc: '一人标定目标，搭档下一次单体攻击循标越阵',
    pair: ['zuchongzhi', 'zhangheng'],
    team: [
      { id: 'zuchongzhi', slot: 0 },
      { id: 'zhangheng', slot: 1 },
    ],
    solo: [
      { id: 'zuchongzhi', slot: 0 },
      { id: 'hanxin', slot: 1 },
      { id: 'libai', slot: 2 },
    ],
    stage: 1,
    // 只有张衡会标定，等级再高第一回合就打完了，轮不到祖冲之循标
    level: 20,
    effect: ({ replay, bond, index }) => {
      // 后果：发起者**循标**打在被标定的目标上（紧跟着羁绊条目的那条伤害）
      const hit = firstEntryBy(replay.log, index, bond.bond!.initiator)
      expect(hit, '「校射」之后发起者应当立刻循标出手').toBeTruthy()
      expect(hit!.kind).toBe('damage')
      expect(hit!.targetId, '「校射」应当打在被标定的目标上').toBe(bond.targetId)
      expect(hit!.amount).toBeGreaterThan(0)
    },
  },
  {
    name: '拓印',
    slug: 'print',
    desc: '搭档击中带有本人持续伤害的敌人时，复制一跳给邻列敌人',
    pair: ['bisheng', 'cailun'],
    team: [
      { id: 'bisheng', slot: 0 },
      { id: 'cailun', slot: 1 },
    ],
    solo: [
      { id: 'bisheng', slot: 0 },
      { id: 'hanxin', slot: 1 },
      { id: 'libai', slot: 2 },
      { id: 'zhugeliang', slot: 3 },
    ],
    stage: 62,
    level: 120,
    effect: ({ replay, bond }) => {
      // 复制目标是**邻列**的敌人（不是本体）⇒ 一定是后召唤上来的援军
      const copied = replay.roster.find((u) => u.id === bond.targetId)
      expect(copied, '「拓印」应当复制到邻列敌人身上').toBeTruthy()
      expect(copied!.side).toBe('enemy')
      expect(copied!.appearRound, '「拓印」的复制目标应当是后上场的邻列敌人').toBeGreaterThan(1)
      // 后果：那只邻列敌人**真的挨了一次持续伤害**
      //   ⚠ 判据用「非墨印」区分：BOSS 扩散给召唤物的墨印渲染成「因墨印损失」，
      //   而拓印复制出来的那一跳渲染成「因中毒损失」。
      const dot = replay.log.find(
        (e) =>
          e.kind === 'dot' &&
          e.targetId === bond.targetId &&
          e.amount > 0 &&
          !e.text.includes('墨印'),
      )
      expect(dot, '「拓印」复制出去的那一跳持续伤害没有出现').toBeTruthy()
      expect(dot!.round, '复制出来的持续伤害应当就在羁绊那一回合结算').toBe(bond.round)
    },
  },
  {
    name: '接诊',
    slug: 'triage',
    desc: '一人有效治疗后，搭档为另一名伤员补血',
    pair: ['nangdengel', 'jeannedarc'],
    team: [
      { id: 'nangdengel', slot: 1 },
      { id: 'jeannedarc', slot: 4 },
    ],
    solo: [
      { id: 'nangdengel', slot: 1 },
      { id: 'hanxin', slot: 0 },
      { id: 'libai', slot: 4 },
    ],
    stage: 2,
    level: 30,
    effect: ({ replay, bond, index }) => {
      // 后果：搭档立刻给**羁绊目标**补血（战报文案是「XX为YY回复生命 N」）
      const heal = firstEntryBy(replay.log, index, bond.bond!.partner)
      expect(heal, '「接诊」之后搭档应当立刻补血').toBeTruthy()
      expect(heal!.kind).toBe('heal')
      expect(heal!.targetId).toBe(bond.targetId)
      expect(heal!.amount).toBeGreaterThan(0)
      expect(heal!.text).toContain('回复生命')
    },
  },
  {
    name: '交防',
    slug: 'defend',
    desc: '一人被敌方直伤打碎护盾时，搭档立即给他补盾',
    pair: ['sunwu', 'mengtian'],
    team: [
      { id: 'sunwu', slot: 0 },
      { id: 'mengtian', slot: 1 },
      { id: 'hanxin', slot: 2 },
      { id: 'libai', slot: 3 },
      { id: 'zhugeliang', slot: 4 },
      { id: 'nangdengel', slot: 5 },
    ],
    solo: [
      { id: 'sunwu', slot: 0 },
      { id: 'hanxin', slot: 1 },
      { id: 'libai', slot: 2 },
      { id: 'zhugeliang', slot: 3 },
      { id: 'nangdengel', slot: 4 },
      { id: 'jeannedarc', slot: 5 },
    ],
    stage: 31,
    level: 60,
    effect: ({ replay, bond, index }) => {
      // 后果：搭档立刻给碎盾的那位补盾（战报文案是「XX为YY补盾 N」）
      const shield = firstEntryBy(replay.log, index, bond.bond!.partner)
      expect(shield, '「交防」之后搭档应当立刻补盾').toBeTruthy()
      expect(shield!.kind).toBe('shield')
      expect(shield!.targetId, '补盾的对象应当就是碎盾的那位').toBe(bond.targetId)
      expect(shield!.amount).toBeGreaterThan(0)
      expect(shield!.text).toContain('补盾')
    },
  },
  {
    name: '接骑',
    slug: 'ride',
    desc: '一人击败前排，搭档追击该列刚暴露的后排',
    pair: ['weiqing', 'huoqingbing'],
    team: [
      { id: 'weiqing', slot: 0 },
      { id: 'huoqingbing', slot: 1 },
    ],
    solo: [
      { id: 'weiqing', slot: 0 },
      { id: 'hanxin', slot: 1 },
      { id: 'libai', slot: 2 },
    ],
    stage: 3,
    level: 60,
    effect: ({ replay, bond, index }) => {
      // 触发前提：同一回合里**前排**敌人被击倒（后排才因此暴露）
      const dead = replay.log.find(
        (e) =>
          e.kind === 'death' &&
          e.round === bond.round &&
          (boardSlotOf(replay, e.targetId) ?? 9) < 3,
      )
      expect(dead, '「接骑」的前提是有人击倒了前排敌人').toBeTruthy()
      // 后果：搭档立刻追击**后排**目标
      expect(boardSlotOf(replay, bond.targetId), '追击目标应当是后排').toBeGreaterThanOrEqual(3)
      const hit = firstEntryBy(replay.log, index, bond.bond!.partner)
      expect(hit, '「接骑」之后搭档应当立刻追击').toBeTruthy()
      expect(hit!.kind).toBe('damage')
      expect(hit!.targetId).toBe(bond.targetId)
      expect(hit!.amount).toBeGreaterThan(0)
    },
  },
  {
    name: '截势',
    slug: 'interrupt',
    desc: '一人打断预告，搭档给原受威胁者中生命比例最低者加盾',
    pair: ['zhugeliang', 'turing'],
    team: [
      { id: 'zhugeliang', slot: 0 },
      { id: 'turing', slot: 1 },
    ],
    solo: [
      { id: 'zhugeliang', slot: 0 },
      { id: 'hanxin', slot: 1 },
      { id: 'libai', slot: 2 },
    ],
    stage: 124,
    // ⚠ 等级定在 **156**（2026-12-02 难度重标后重挑）。
    //   这条用例的等级是**按当时的难度曲线挑的**——难度一改，它就会掉出「稳定窗口」，
    //   变成随机挂的 flaky 用例（战斗种子来自存档 RNG，每个新账号都不同）。
    //   - Lv150（旧值）：**第四章锚点重标后**（41.0054 → 44.3786，敌方缩放 +8.2%）
    //     胜率掉到 83%（实测 300 个种子赢 250 个）⇒ 断言 `win === true` 约 17% 概率挂。
    //   - 羁绊触发率不受影响（一直是 100%）——敌人照样起手蓄力，被打断的机制没问题。
    //   Lv156 实测 800 个种子：胜 800/800、羁绊 800/800（Lv154 / Lv158 同样 800/800）。
    level: 156,
    effect: ({ replay, bond, index }) => {
      // 触发前提：确实打断了敌人的蓄力
      const broken = replay.log.find((e) => e.kind === 'interrupt' && e.round === bond.round)
      expect(broken, '「截势」的前提是有人打断了蓄力').toBeTruthy()
      // 后果：搭档立刻给受威胁者加盾
      const shield = firstEntryBy(replay.log, index, bond.bond!.partner)
      expect(shield, '「截势」之后搭档应当立刻加盾').toBeTruthy()
      expect(shield!.kind).toBe('shield')
      expect(shield!.targetId).toBe(bond.targetId)
      expect(shield!.amount).toBeGreaterThan(0)
      expect(shield!.text).toContain('补盾')
    },
  },
  {
    name: '分流',
    slug: 'divert',
    desc: '两人同列承受一次贯列攻击后，为血量比例较低者恢复生命',
    pair: ['libing', 'archimedes'],
    team: [
      { id: 'libing', slot: 0 },
      { id: 'archimedes', slot: 3 },
    ],
    solo: [
      { id: 'libing', slot: 0 },
      { id: 'hanxin', slot: 1 },
      { id: 'libai', slot: 2 },
    ],
    stage: 64,
    level: 60,
    effect: ({ replay, bond, index }) => {
      // 触发前提：两人**同列**挨了一次贯列攻击
      const column = replay.log.find(
        (e) => e.kind === 'tactic' && e.round === bond.round && e.text.includes('贯穿'),
      )
      expect(column, '「分流」的前提是一次贯列攻击').toBeTruthy()
      expect(column!.text).toContain('李冰')
      expect(column!.text).toContain('阿基米德')
      // 后果：血量比例较低的那位被补血
      const heal = replay.log
        .slice(index + 1)
        .find((e) => e.kind === 'heal' && e.targetId === bond.targetId && e.amount > 0)
      expect(heal, '「分流」之后应当给低血的那位补血').toBeTruthy()
      expect(heal!.text).toContain('回复生命')
    },
  },
  {
    name: '传令',
    slug: 'command',
    desc: '一人放出终结技，搭档下次主动战技可忽略剩余冷却',
    pair: ['shangyang', 'likui'],
    team: [
      { id: 'shangyang', slot: 0 },
      { id: 'likui', slot: 1 },
      { id: 'zhugeliang', slot: 2 },
      { id: 'turing', slot: 3 },
      { id: 'hanxin', slot: 4 },
      { id: 'libai', slot: 5 },
    ],
    solo: [
      { id: 'shangyang', slot: 0 },
      { id: 'zhugeliang', slot: 1 },
      { id: 'turing', slot: 2 },
      { id: 'hanxin', slot: 3 },
      { id: 'libai', slot: 4 },
      { id: 'nangdengel', slot: 5 },
    ],
    stage: 124,
    level: 150,
    effect: ({ replay, bond, index }) => {
      // 触发前提：发起者这一回合真的放出了**终结技**
      const ultimate = replay.log.find(
        (e) =>
          e.kind === 'skill' &&
          e.actorId === bond.bond!.initiator &&
          e.round === bond.round &&
          e.charge?.spent,
      )
      expect(ultimate, '「传令」的前提是发起者放出了终结技').toBeTruthy()
      // 后果：搭档在**同一回合**就接到了下一记行动
      const act = firstEntryBy(replay.log, index, bond.bond!.partner)
      expect(act, '「传令」之后搭档应当在同一回合就行动').toBeTruthy()
      expect(act!.kind).toBe('skill')
      expect(act!.round).toBe(bond.round)
      // 后果：这一记战技**真的绕过了冷却**（战报里点名「无视冷却」）
      //   ⚠ 这半句规则在原配置下不可观测：战技冷却 3 与终结技固定第 4 回合释放恰好重合
      //   ⇒ 传令到达时本来就没有冷却可忽略。现在传令搭档的战技冷却是 5，
      //   命令落下时冷却**还在** ⇒ 战报里才有这条「无视冷却施展」。
      const bypassed = replay.log.find(
        (e) => e.kind === 'tactic' && e.text.includes('无视冷却') && e.actorId === bond.bond!.partner,
      )
      expect(bypassed, '「传令」没有让搭档无视冷却放出战技 ⇒ 机制后果没发生').toBeTruthy()
      expect(bypassed!.round, '无视冷却的那一记应当紧跟在传令之后').toBeGreaterThanOrEqual(bond.round)
    },
  },
  {
    name: '乘隙',
    slug: 'exploit',
    desc: '搭档直接命中本人主动削防的目标时，追加一次轻击',
    pair: ['libai', 'caiwenji'],
    team: [
      { id: 'libai', slot: 0 },
      { id: 'caiwenji', slot: 1 },
    ],
    solo: [
      { id: 'libai', slot: 0 },
      { id: 'hanxin', slot: 1 },
      { id: 'zhugeliang', slot: 2 },
    ],
    stage: 1,
    level: 60,
    effect: ({ replay, bond, index }) => {
      // 后果：发起者**追加一次轻击**（紧跟着羁绊条目的那条伤害）
      const hit = firstEntryBy(replay.log, index, bond.bond!.initiator)
      expect(hit, '「乘隙」之后发起者应当追加轻击').toBeTruthy()
      expect(hit!.kind).toBe('damage')
      expect(hit!.targetId).toBe(bond.targetId)
      expect(hit!.amount).toBeGreaterThan(0)
    },
  },
]

test.describe('PvE 指定搭档羁绊：破阵（项羽 × 樊哙）', () => {
  /**
   * 为什么选第 1 章 BOSS：
   *
   * `boss_wasteland`（荒原巨影）是全项目**第一个带护盾阶段**的敌人
   * （`mechanic: { type: 'shieldPhase', threshold: 0.3 }`），
   * 而「破阵」的触发条件就是**打碎护盾**（`partner-battle.ts` 的 `hit()`：
   * `outcome.shieldBroken` ⇒ 给原目标挂 `suppressNextHit`，压它下一击）。
   *
   * 全项目只有两个护盾阶段 BOSS（荒原巨影 / 星陨幻象），第 1 章这个最好打。
   * 实测（300 个随机种子，Lv60 满编两人）：破阵 300/300 触发、300/300 获胜。
   */
  const BOSS_STAGE_ID = 31
  /** 敌方单位 id 带 `#序号`（铁律 #16）——id 只有 core 知道，表现层不许自己拼 */
  const BOSS_UNIT_ID = 'boss_wasteland#0'

  test('两人上场 ⇒ 破阵真实触发，荒原巨影的下一击被压制（战报与界面都看得见）', async ({ page }) => {
    const { result, replay } = await challengeStage(
      page,
      'bondbreak',
      BOSS_STAGE_ID,
      [
        { id: 'xiangyu', slot: 0 },
        { id: 'fankuai', slot: 1 },
      ],
      60,
    )

    // ① 这支队伍确实打赢了第 1 章 BOSS（否则后面的战报断言没有意义）
    expect(result.win, '项羽 + 樊哙应当能打赢第 1 章 BOSS').toBe(true)

    // ② 战报里有「破阵」羁绊条目，且**两个人都在场**
    const bond = replay.log.find((e) => e.bond?.name === '破阵')
    expect(bond, '服务端战报里没有「破阵」羁绊条目').toBeTruthy()
    expect(
      [bond!.bond!.initiator, bond!.bond!.partner].sort(),
      '破阵的发起者与搭档必须就是项羽与樊哙',
    ).toEqual(['fankuai', 'xiangyu'])
    // 被压制的正是「被打碎护盾的那只 BOSS」
    expect(bond!.targetId, '破阵的目标必须是荒原巨影').toBe(BOSS_UNIT_ID)

    // ③ 羁绊**真的改了战斗**：荒原巨影的下一发直伤被压制
    //    （这条条目由 core 在 `dealDamage` 里挂 `suppressNextHit` 时产出，
    //     出现它就等于伤害确实被乘了压制系数 —— 不是一句空文案）
    const suppressed = replay.log.find(
      (e) => e.kind === 'tactic' && e.text.includes('破阵压制'),
    )
    expect(suppressed, '战报里没有「受到破阵压制」条目 ⇒ 羁绊没有真的生效').toBeTruthy()
    expect(suppressed!.actorId, '被压制的应当是羁绊的目标（荒原巨影自己）').toBe(bond!.targetId)
    expect(suppressed!.round, '压制必须发生在羁绊触发之后').toBeGreaterThanOrEqual(bond!.round)

    // ④ 压制落在一次**真实命中**上（不是挂了个没兑现的标记）
    const hit = replay.log.find(
      (e) =>
        e.kind === 'damage' &&
        e.actorId === BOSS_UNIT_ID &&
        e.targetId === suppressed!.targetId &&
        e.round === suppressed!.round,
    )
    expect(hit, '被压制的这一击没有落到战报里').toBeTruthy()
    expect(hit!.amount).toBeGreaterThan(0)

    // ⑤ 玩家在界面上**真的看得见**这条羁绊（铁律 #27：会改变战斗结果的规则必须在玩家眼前）
    await expectBondVisible(page, bond!, '破阵')
  })

  test('只有项羽 ⇒ 破盾照发生，但破阵不触发（羁绊要求两个人都在场）', async ({ page }) => {
    const { replay } = await challengeStage(
      page,
      'bondsolo',
      BOSS_STAGE_ID,
      [{ id: 'xiangyu', slot: 0 }],
      60,
    )

    // ① 盾**确实被打碎了**（项羽的个人特长：破盾后追击一次）
    //    —— 反例必须真的发生过破盾，否则「没触发」证明不了任何事
    expect(
      replay.log.some((e) => e.kind === 'followup' && e.targetId === BOSS_UNIT_ID),
      '反例里盾应当照常被打碎，否则这条用例是空转',
    ).toBe(true)

    // ② 但**没有任何羁绊条目**（没有搭档 ⇒ 没有破阵）
    expect(replay.log.filter((e) => e.bond), '没有搭档时不该触发任何羁绊').toHaveLength(0)
    expect(replay.log.some((e) => e.text.includes('破阵压制'))).toBe(false)
  })
})

test.describe('PvE 指定搭档羁绊：11 条规则逐条真实触发', () => {
  for (const c of CASES) {
    test(`${c.name}（${c.pair[0]} × ${c.pair[1]}）⇒ 真实触发并影响战报`, async ({ page }) => {
      const { result, replay } = await challengeStage(
        page,
        `bond-${c.slug}`,
        c.stage,
        c.team,
        c.level,
      )

      // ① 这支队伍确实打赢了（否则后面的战报断言没有意义）
      expect(result.win, `${c.desc}——这支队伍应当能打赢第 ${c.stage} 关`).toBe(true)

      // ② 服务端战报里有这条羁绊，且**两个人都在场**
      const index = replay.log.findIndex((e) => e.bond?.name === c.name)
      expect(index, `服务端战报里没有「${c.name}」羁绊条目`).toBeGreaterThanOrEqual(0)
      const bond = replay.log[index]
      expect(
        [bond.bond!.initiator, bond.bond!.partner].sort(),
        `「${c.name}」的发起者与搭档必须就是 ${c.pair.join(' 与 ')}`,
      ).toEqual([...c.pair].sort())
      expect(bond.text, `羁绊文案必须带上规则名`).toContain(c.name)

      // ③ 羁绊**真的改了战斗**（机制产出的后果条目）
      c.effect({ replay, bond, index })

      // ④ 玩家在界面上**真的看得见**这条羁绊（铁律 #27）
      await expectBondVisible(page, bond, c.name)
    })

    test(`只有 ${c.solo[0].id} ⇒「${c.name}」不触发（羁绊要求两个人都在场）`, async ({ page }) => {
      const { replay } = await challengeStage(page, `bond-solo-${c.slug}`, c.stage, c.solo, c.level)

      // ① 反例必须**真的打过一场**（否则「没触发」是空转）
      expect(replay.log.length, '反例也得真的打一场').toBeGreaterThan(0)
      expect(replay.rounds).toBeGreaterThanOrEqual(1)

      // ② 搭档不在场
      const partner = c.pair.find((id) => !c.solo.some((m) => m.id === id))!
      expect(
        replay.roster.some((u) => u.id === partner),
        `反例里「${c.name}」的搭档 ${partner} 不该在场上`,
      ).toBe(false)

      // ③ 没有这条羁绊
      expect(
        replay.log.filter((e) => e.bond?.name === c.name),
        `只有一个人在场时不该触发「${c.name}」`,
      ).toHaveLength(0)

      // ④ 反例的前置**真的发生了**（毒照样上 / 援护照样发生）
      //    —— 否则「没触发」只是因为这一局压根没走到那一步，证明不了任何事。
      c.soloEffect?.(replay)
    })
  }
})
