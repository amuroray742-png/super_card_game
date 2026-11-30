/**
 * 圣殿页用的前置存档（造数据 → 走服务端动作层导入）。
 *
 * ## 为什么造数据而不是「抽卡抽出来」
 *
 * 圣殿页要验的是**列表页的版面**（首屏能看到几件、筛选收不收得进抽屉、
 * 排序首位对不对、返回能不能回到原位）⇒ 需要**数量够、分布全、等级错开**的英灵。
 * 真抽卡做不到：
 * - 十连只给 10 位，且**重复位**不补 ⇒ 数量凑不齐；
 * - 稀有度随机 ⇒ 分布不可控（「SSR 6」这种断言会偶发红）；
 * - 等级全是 1 ⇒ 排序根本分不出高下。
 *
 * 现在改用**玩家可用的 `save.import` 动作**导入前置存档
 * —— 与 `tools/capture/relic-fixture.ts` 同一口径（走服务端动作层，不碰数据库）：
 * 一次到位，不依赖真实时间与随机掉落。
 *
 * ⚠ 导入只能对「服务端还没有存档」的账号做（`IMPORT_FORBIDDEN`）：
 *   所以必须**先导入、再打开页面**——页面首屏若先建了档，导入就永远被拒。
 */
import { createNewSave } from '../../src/core/save/schema.ts'
import { exportSave } from '../../src/core/save/serialize.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import type { SaveData } from '../../src/core/model/types.ts'

/**
 * 前置英灵：id → [等级, 星级]。
 *
 * ⚠ **等级刻意错开**，让三种排序的首位各不相同（否则断言分不出排序真的生效了）：
 * - 默认排序（稀有度↓ → 等级↓）⇒ 首位 = **项羽**（SSR 里等级最高的）；
 * - 等级排序 ⇒ 首位 = **特斯拉**（Lv60，全场最高，但只有 SR）；
 * - 星级排序 ⇒ 首位 = **南丁格尔**（★6，但只有 Lv9）。
 *
 * ⚠ 稀有度分布 6 / 6 / 6 / 6 ⇒ 与**名册规模**（SSR 12 / SR 24 / R 24 / N 12）明显不同，
 *   这样「概览行写的是已拥有数、不是名册规模」这条断言才有意义。
 */
const FIXTURE_HEROES: Record<string, [number, number]> = {
  // ── SSR 6 位 ──
  xiangyu: [42, 3],
  hanxin: [40, 2],
  libai: [38, 2],
  zhugeliang: [36, 1],
  sunwu: [31, 1],
  zuchongzhi: [20, 1],
  // ── SR 6 位 ──
  tesla: [60, 4],
  huatuo: [25, 2],
  luban: [22, 1],
  turing: [15, 1],
  bianque: [12, 1],
  nangdengel: [9, 6],
  // ── R 6 位 ──
  zhangfei: [30, 2],
  zhaoyun: [28, 1],
  caocao: [26, 1],
  hanfei: [24, 1],
  shenkuo: [14, 1],
  xuanzang: [11, 1],
  // ── N 6 位 ──
  fuhao: [8, 1],
  caiwenji: [7, 1],
  wangzhaojun: [6, 1],
  taoyuanming: [5, 1],
  lishizhen: [4, 1],
  yuanchonghuan: [3, 1],
}

/** 队伍（满编 6 人 ⇒「上阵中」徽标有得看） */
const FIXTURE_TEAM = ['xiangyu', 'hanxin', 'libai', 'tesla', 'huatuo', 'zhangfei'] as const

/** 造圣殿页的前置存档 */
export function buildTempleFixture(now = Date.now()): SaveData {
  const save = createNewSave(now)
  applyTempleFixture(save, now)
  return save
}

/**
 * 把前置英灵与队伍**写进已有存档**。
 *
 * ⚠ E2E 用 `helpers.ts` 的 `importFixture(page, prefix, mutate)` 造前置时用这个
 *   （那条路径自己建档再交给 mutate）；截图工具用 `buildTempleFixture()`。
 */
export function applyTempleFixture(save: SaveData, now = Date.now()): void {
  for (const [id, [level, star]] of Object.entries(FIXTURE_HEROES)) {
    save.heroes[id] = { ...createHeroState(id, now), level, star }
  }

  FIXTURE_TEAM.forEach((id, slot) => {
    save.team.slots[slot] = id
  })
}

/**
 * 把前置存档导入隔离后端（走玩家那条 `POST /api/action`）。
 *
 * ⚠ 与 `relic-fixture.ts` / `dungeon-fixture.ts` 同一口径：
 *   走服务端动作层，**不碰数据库**（铁律 #11）。
 */
export async function importTempleFixture(
  api: string,
  accessToken: string,
  save: SaveData,
): Promise<void> {
  const res = await fetch(`${api.replace(/\/$/, '')}/api/action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({
      actionId: `shot-temple-fixture-${Date.now()}`,
      action: { type: 'save.import', payload: exportSave(save) },
    }),
  })
  const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null
  if (!res.ok || !body?.ok) {
    throw new Error(`导入前置存档失败：HTTP ${res.status} ${body?.message ?? '(无回包)'}`)
  }
}
