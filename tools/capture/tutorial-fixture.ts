/**
 * 新手引导截图场景用的前置存档（造数据 → 走服务端动作层导入）。
 *
 * ## 为什么造数据而不是「真抽一次」
 *
 * 引导场景要验的是**说明卡与高亮框的版面**（卡片有没有盖住目标、有没有溢出视口），
 * 需要的只是「教学处于哪一步」这个**确定性状态**：
 *
 * - 开场第 1 步 = 存档里一个队员都没有；
 * - 开场第 2 步 = 有队员、没编队；
 * - 开场第 3 步 = 已编队、首胜前；
 * - 模块教学 = 已过开场（主线首胜）+ 相关教学未完成。
 *
 * 真抽卡做不到：稀有度随机、编队要手动点、首胜要真打一场。
 * 现在改用**玩家可用的 `save.import` 动作**导入前置存档
 * —— 与 `tools/capture/relic-fixture.ts` / `temple-fixture.ts` 同一口径
 * （走服务端动作层，不碰数据库）：一次到位，不依赖真实时间与随机掉落。
 *
 * ⚠ 导入只能对「服务端还没有存档」的账号做（`IMPORT_FORBIDDEN`）：
 *   所以必须**先导入、再打开页面**——页面首屏若先建了档，导入就永远被拒。
 *   ⇒ 场景里**每个状态各注册一个新账号**。
 *
 * ⚠ 开场步骤由服务端按存档现状**重新推导**（`deriveOpeningStep`），
 *   客户端说了不算 ⇒ 这里的四份存档分别对应第 1 / 2 / 3 步与「已过开场」。
 */
import { createNewSave } from '../../src/core/save/schema.ts'
import { exportSave } from '../../src/core/save/serialize.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import type { SaveData } from '../../src/core/model/types.ts'

/** 前置队员（够铺满首屏前几格，也够编一队） */
const FIXTURE_HEROES = ['xiangyu', 'hanxin', 'libai'] as const

/** 给存档塞队员（等级 1 ⇒ 不会让任何模块教学被状态代理判成「已完成」） */
function giveHeroes(save: SaveData, now: number): void {
  for (const id of FIXTURE_HEROES) {
    save.heroes[id] = createHeroState(id, now)
  }
}

/** 把前三名队员放进前排三个槽位（`team.slots` 有任一非空 ⇒ 开场第 3 步） */
function giveTeam(save: SaveData): void {
  FIXTURE_HEROES.forEach((id, slot) => {
    save.team.slots[slot] = id
  })
}

/** 开场第 1 步「招募远征队」：全新存档（一个队员都没有） */
export function buildOpeningStep1Fixture(now = Date.now()): SaveData {
  return createNewSave(now)
}

/** 开场第 2 步「编队出发」：有队员、没编队 */
export function buildOpeningStep2Fixture(now = Date.now()): SaveData {
  const save = createNewSave(now)
  giveHeroes(save, now)
  return save
}

/** 开场第 3 步「打通营地外沿」：已编队、主线一关都没通 */
export function buildOpeningStep3Fixture(now = Date.now()): SaveData {
  const save = createNewSave(now)
  giveHeroes(save, now)
  giveTeam(save)
  return save
}

/**
 * 模块教学：已过开场（主线第 1 关首胜）+ 队员 + 编队。
 *
 * ⚠ 20 条模块教学在这里**全部未完成**：状态代理（`MODULE_COMPLETE_BY`）看的都是
 *   「玩家真的做过那件事」的凭证（升过星 / 存过预设 / 打过副本……），
 *   这份存档一件都没做过 ⇒ 触发谓词成立而完成凭证不成立 ⇒ 教学会出现。
 */
export function buildModuleFixture(now = Date.now()): SaveData {
  const save = createNewSave(now)
  giveHeroes(save, now)
  giveTeam(save)
  save.campaign.clearedStage = 1
  return save
}

/**
 * 「队伍重整」教学专用：满足重整条件（任一队员 Lv120 **且** 通关第 5 章，每章 31 关）。
 *
 * ⚠ 重整教学的触发谓词就是「重整条件成立」（`previewRebirth(save).eligible`）
 *   ⇒ 不造这个前置，传承页上根本不会出现这条教学（截图场景会直接报「说明卡没出现」）。
 * ⚠ 队员 Lv120 ⇒ 「训练进阶」会被状态代理判成**已完成**（`h.level > REALMS[0].maxLevel`）
 *   ⇒ 这份存档不用于验那条教学。
 */
export function buildRebirthFixture(now = Date.now()): SaveData {
  const save = buildModuleFixture(now)
  save.heroes.xiangyu.level = 120
  save.campaign.clearedStage = 5 * 31
  return save
}

/**
 * 把前置存档导入隔离后端（走玩家那条 `POST /api/action`）。
 *
 * ⚠ 与 `relic-fixture.ts` / `temple-fixture.ts` 同一口径：
 *   走服务端动作层，**不碰数据库**（铁律 #11）。
 */
export async function importTutorialFixture(
  api: string,
  accessToken: string,
  save: SaveData,
): Promise<void> {
  const res = await fetch(`${api.replace(/\/$/, '')}/api/action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({
      actionId: `shot-tutorial-fixture-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      action: { type: 'save.import', payload: exportSave(save) },
    }),
  })
  const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null
  if (!res.ok || !body?.ok) {
    throw new Error(`导入前置存档失败：HTTP ${res.status} ${body?.message ?? '(无回包)'}`)
  }
}
