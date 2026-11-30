/**
 * 阵位页用的前置存档（造数据 → 走服务端动作层导入）。
 *
 * ## 为什么造数据而不是「抽卡抽出来」
 *
 * 阵位页要验的是**决策型页面的版面**（整页零滚动、6 个槽位在不在首屏、
 * 选人抽屉有没有战力列、一键编队对不对、预设能不能还原）⇒
 * 需要**数量够、等级错开、既有上阵也有空位**的英灵。
 * 真抽卡做不到：十连只给 10 位、稀有度随机、等级全是 1。
 *
 * 与 `tools/capture/temple-fixture.ts` **同一口径**：走玩家可用的
 * `save.import` 动作（服务端动作层，不碰数据库，铁律 #11）。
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
 * ⚠ 与圣殿前置**同一批英灵**（24 位，稀有度 6/6/6/6，等级错开）——
 *   同一批数据在两个页面上表现一致，截图对照时不会「同一套英灵长得不一样」。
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

/**
 * 满编 6 人（**槽位号即数组下标**：0-2 前排 / 3-5 后排）。
 *
 * ⚠ 前排放猛将 / 统帅、后排放谋士 / 医者 / 器者 ——
 *   与 core 的 `preferredSlotForRole` 一致，「推荐阵位」标记才有看头。
 */
const FIXTURE_TEAM = ['xiangyu', 'hanxin', 'libai', 'tesla', 'huatuo', 'zhangfei'] as const

/**
 * 预设编队（与当前队伍**故意不同** ⇒ 「应用预设」能看出槽位真的换了）。
 *
 * ⚠ 预设里的英灵必须都在 `save.heroes` 里（`save.import` 会校验）。
 */
const FIXTURE_PRESET_SLOTS = [
  'hanxin',
  'xiangyu',
  'libai',
  'turing',
  'zuchongzhi',
  'nangdengel',
] as const

/** 前置存档的可调项 */
export interface FormationFixtureOptions {
  /** 上阵人数（0~6，默认 6 = 满编）⇒ 用来造「有空位」的场景 */
  teamCount?: number
  /** 是否写入 1 套预设（默认 true） */
  withPreset?: boolean
}

/** 造阵位页的前置存档 */
export function buildFormationFixture(
  now = Date.now(),
  options: FormationFixtureOptions = {},
): SaveData {
  const save = createNewSave(now)
  applyFormationFixture(save, now, options)
  return save
}

/**
 * 把前置英灵、队伍与预设**写进已有存档**。
 *
 * ⚠ E2E 用 `helpers.ts` 的 `importFixture(page, prefix, mutate)` 造前置时用这个
 *   （那条路径自己建档再交给 mutate）；截图工具用 `buildFormationFixture()`。
 */
export function applyFormationFixture(
  save: SaveData,
  now = Date.now(),
  options: FormationFixtureOptions = {},
): void {
  const { teamCount = FIXTURE_TEAM.length, withPreset = true } = options

  for (const [id, [level, star]] of Object.entries(FIXTURE_HEROES)) {
    save.heroes[id] = { ...createHeroState(id, now), level, star }
  }

  FIXTURE_TEAM.slice(0, Math.max(0, Math.min(FIXTURE_TEAM.length, teamCount))).forEach(
    (id, slot) => {
      save.team.slots[slot] = id
    },
  )

  if (withPreset) {
    save.team.presets = [
      {
        id: 'preset_fixture_1',
        name: '主力队',
        slots: [...FIXTURE_PRESET_SLOTS],
      },
    ]
  }
}

/**
 * 把前置存档导入隔离后端（走玩家那条 `POST /api/action`）。
 *
 * ⚠ 与 `relic-fixture.ts` / `temple-fixture.ts` 同一口径：
 *   走服务端动作层，**不碰数据库**（铁律 #11）。
 */
export async function importFormationFixture(
  api: string,
  accessToken: string,
  save: SaveData,
): Promise<void> {
  const res = await fetch(`${api.replace(/\/$/, '')}/api/action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({
      actionId: `shot-formation-fixture-${Date.now()}`,
      action: { type: 'save.import', payload: exportSave(save) },
    }),
  })
  const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null
  if (!res.ok || !body?.ok) {
    throw new Error(`导入前置存档失败：HTTP ${res.status} ${body?.message ?? '(无回包)'}`)
  }
}
