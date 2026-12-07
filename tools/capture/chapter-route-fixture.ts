/**
 * 路线图截图场景用的前置存档（造数据 → 走服务端动作层导入）。
 *
 * ## 为什么造数据而不是「真打十关」
 *
 * 路线图要验的是**版面**（11 个节点一屏放不放得下、状态色对不对），
 * 需要的是「主线打到了第几关」这个**确定性状态**：
 *
 * - `clearedStage = 10` ⇒ 10 个路线节点已通水，章末节点仍是断水
 *   （一屏里两种状态都有 ⇒ 截图能看出配色差别）。
 *
 * ⚠ 导入只能对「服务端还没有存档」的账号做（`IMPORT_FORBIDDEN`）：
 *   所以必须**先导入、再打开页面**——页面首屏若先建了档，导入就永远被拒。
 *   ⇒ 场景里每个状态各注册一个新账号。
 */
import { createNewSave } from '../../src/core/save/schema.ts'
import { exportSave } from '../../src/core/save/serialize.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import type { SaveData } from '../../src/core/model/types.ts'

/** 前置队员（够编一队，够让战力条有内容） */
const FIXTURE_HEROES = ['xiangyu', 'hanxin', 'libai'] as const

/**
 * 路线图：主线打到第 10 关（10 个路线节点已通水，章末节点仍断水）。
 *
 * ⚠ 开场步骤由服务端按存档现状**重新推导**（`deriveOpeningStep`）：
 *   `clearedStage = 10 ≥ 1` ⇒ 开场已完成 ⇒ 路线图这一页**不被门禁拦**。
 */
export function buildChapterRouteFixture(now = Date.now()): SaveData {
  const save = createNewSave(now)
  FIXTURE_HEROES.forEach((id, slot) => {
    save.heroes[id] = createHeroState(id, now)
    save.team.slots[slot] = id
  })
  save.campaign.clearedStage = 10
  return save
}

/**
 * 把前置存档导入隔离后端（走玩家那条 `POST /api/action`）。
 *
 * ⚠ 与 `relic-fixture.ts` / `temple-fixture.ts` / `tutorial-fixture.ts` 同一口径：
 *   走服务端动作层，**不碰数据库**（铁律 #11）。
 */
export async function importChapterRouteFixture(
  api: string,
  accessToken: string,
  save: SaveData,
): Promise<void> {
  const res = await fetch(`${api.replace(/\/$/, '')}/api/action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({
      actionId: `shot-chapter-route-fixture-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      action: { type: 'save.import', payload: exportSave(save) },
    }),
  })
  const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null
  if (!res.ok || !body?.ok) {
    throw new Error(`导入前置存档失败：HTTP ${res.status} ${body?.message ?? '(无回包)'}`)
  }
}
