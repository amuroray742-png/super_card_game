/**
 * H4 灰盒对照（**花 50% vs 花 15%**）的**共享口径**。
 *
 * ⚠ **所有数值都从 core 取**（铁律 #4 / #5）：起始结晶、首个十连的价都**不写死**，
 *   否则「两组的差别只是起始资源」这句话就不可信了（万一 core 改了价，两组就不等价了）。
 *
 * ## 两组只差一样东西
 *
 * | 组 | 新号起始结晶 | 首个十连要花 | 占起始池 |
 * |---|---|---|---|
 * | A | `START_RESOURCES.crystals`（现状 6,000） | 3,000 | **50%** |
 * | B | 3,000 ÷ 15% = 20,000 | 3,000 | **15%** |
 *
 * ⚠ **抽卡价格与概率一个字都没动** ⇒ 合规面零改动（公示 = 实际 仍然成立）。
 * ⚠ **已知混淆**：B 组整体购买力更大 ⇒ 差异可能混着「花掉的占比」与「资源更多」两种原因。
 *   本轮按拍板**不加第三组** ⇒ 这条混淆**如实记录**在报告里，不假装没有。
 */
import { GACHA, START_RESOURCES } from '../../src/core/config/economy.ts'
import { existsSync, readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'

/** 首个十连要花掉的结晶（口径取 core：单价 × 张数） */
export const TEN_PULL_COST = GACHA.COST_SINGLE * GACHA.TEN_PULL_COUNT

/**
 * 每一抽的结晶价（core 是**逐抽计价**：单抽与十连同价）
 *
 * ⚠ 有了它就能**精确还原**每个人实际花掉的结晶 = 抽数 × 本值
 *   ⇒ 报告里能写出「这人实际花掉了起始池的百分之几」
 *   （否则组名里的「花 15%」会被误读成「每个人都只花 15%」——
 *   实际抽了六个十连的人，早就花超了）。
 */
export const COST_PER_PULL = GACHA.COST_SINGLE

/** B 组的目标占比（文档 §13.7 的 H4 判据） */
export const TARGET_SPEND_RATIO = 0.15

/**
 * 现场**每组**的人数（合计 2 × 本值）
 *
 * ⚠ **2026-12-10 拍板**：从每组 12 人提到**每组 20 人（合计 40）**。
 *   理由：主指标（`main_idle`）的触发谓词是 `campaign.clearedStage >= 1`
 *   ⇒ 它**被首战胜率卡着** ⇒ 每组 12 人时，光是战斗运气就能造出 ≥ 判据（15pp）的差
 *   （实测 A 组首胜 11/12 = 92%、B 组 7/12 = 58%）
 *   ⇒ 12 人的样本量**没有区分力** ⇒ 提到 20 人提高功效。
 * ⚠ 人数口径只有这一处（`seed.ts` 的默认值与 `serve.ts` 的提示都读它）
 *   ⇒ 避免「脚本说 20、文档写 12」这类对不上。
 */
export const DEFAULT_PER_GROUP = 20

export interface H4Group {
  key: 'A' | 'B'
  /** 现场给玩家看的组名（**别让玩家知道自己属于哪组**） */
  label: string
  /** 新号起始结晶 */
  startCrystals: number
  /** 首个十连占起始池的比例 */
  spendRatio: number
  /** 后端端口 */
  apiPort: number
  /** 前端（preview）端口 */
  webPort: number
  /** 账号前缀（采集时据此分组） */
  usernamePrefix: string
}

/**
 * 本轮某组的库文件（**每轮唯一** ⇒ 旧库一律不碰）。
 *
 * ⚠ 见 `MANIFEST_FILE` 的注释：删旧库在 Windows 上不可靠 ⇒ 改用唯一文件名。
 */
export function dbFileOf(runId: string, key: 'A' | 'B'): string {
  return join(RUN_DIR, `${key.toLowerCase()}-${runId}.db`)
}

/**
 * 运行目录。
 *
 * ⚠ 里面装的是**玩家账号与存档** ⇒ 放在 `server/data/` 下
 *   （`.gitignore` 已忽略 ⇒ 绝不入库）。
 */
export const RUN_DIR = join('server', 'data', 'h4')

/**
 * 本轮的**清单**（serve 写、seed / collect 读）。
 *
 * ⚠ **为什么用清单而不是写死库名**：删旧库在 Windows 上不可靠
 *   （文件被上一个进程占着时删不掉 ⇒ 旧行会**复活**进新库：
 *   实测 `users` 被清了、`saves` 却复活 ⇒ 新账号「继承」了上一轮玩家的存档 ⇒ 样本被污染）。
 *   ⇒ 改成**每次跑用唯一库名**（`a-<runId>.db`），旧库一律不碰。
 */
export const MANIFEST_FILE = join(RUN_DIR, 'manifest.json')

/** 现场用的账号清单（用户名 + 口令）落在运行目录里 ⇒ 同样不入库 */
export const ACCOUNTS_FILE = join(RUN_DIR, 'accounts.md')

/**
 * 现场**叫号表**（交替 A/B 的实叫顺序）⇒ 同样不入库（里面有口令）。
 *
 * ⚠ **为什么要单独一张表**：`accounts.md` 是**按组分列**的（A 组一段、B 组一段），
 *   现场按 §2「交替分配」叫人时得在两组之间来回跳 ⇒ 容易叫错、也容易漏。
 *   ⇒ 叫号表把 **A01 → B01 → A02 → B02 …** 的实叫顺序摊平，
 *   观察员**顺着往下念**即可（顺序即分配 ⇒ 杜绝「A 组总在上午」的时段效应）。
 */
export const CALL_SHEET_FILE = join(RUN_DIR, 'call-sheet.md')

/** 采集报告 */
export const REPORT_FILE = join(RUN_DIR, 'report.md')

/**
 * 脱离模式起的栈的 pid 清单（`h4:serve -- --detach` 写、`h4:stop` 读）。
 *
 * ⚠ 为什么要有它：栈挂在会话的后台任务上会被运行时连带子进程一起杀掉
 *   （实测两次：一次 60 分钟上限、一次会话结束时）⇒ 现场必须让栈**脱离**会话进程树。
 */
export const PIDS_FILE = join(RUN_DIR, 'pids.json')

export interface H4Manifest {
  /** 本轮标识（时间戳） */
  runId: string
  /** 开跑时刻（ISO） */
  startedAt: string
  /**
   * **本轮性质**（写在报告抬头，**防误读**用）。
   *
   * ⚠ **为什么必须有**：报告是「要不要改玩法」的依据 ⇒ 拿一份**机器人干跑**的报告
   *   当成真人数据来拍板，是这类实验最致命的一种误用。
   *   ⇒ 起栈时用 `--label` 写清楚（如「真人局（H4 对照正式数据）」/
   *   「机器人干跑（**非真人数据，不可用于拍板 B1**）」），
   *   采集时原样盖在报告抬头 ⇒ **看报告第一眼就知道这份数据能不能拍板**。
   */
  label?: string
  groups: {
    key: 'A' | 'B'
    label: string
    dbFile: string
    apiPort: number
    webPort: number
    startCrystals: number
  }[]
}

/** 读本轮清单；没有就返回 null（调用方要自己报错，不要静默用默认值） */
export function readManifest(): H4Manifest | null {
  const p = join(process.cwd(), MANIFEST_FILE)
  if (!existsSync(p)) return null
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as H4Manifest
  } catch {
    return null
  }
}

export const GROUPS: H4Group[] = [
  {
    key: 'A',
    label: 'A 组 · 花 50%（现状）',
    startCrystals: START_RESOURCES.crystals,
    spendRatio: TEN_PULL_COST / START_RESOURCES.crystals,
    apiPort: 8792,
    webPort: 4174,
    usernamePrefix: 'h4a',
  },
  {
    key: 'B',
    label: 'B 组 · 花 15%',
    startCrystals: Math.round(TEN_PULL_COST / TARGET_SPEND_RATIO),
    spendRatio: TEN_PULL_COST / Math.round(TEN_PULL_COST / TARGET_SPEND_RATIO),
    apiPort: 8793,
    webPort: 4175,
    usernamePrefix: 'h4b',
  },
]

/**
 * 判定门槛、显著性门槛、变体自检容差在 **`judge.ts`**（纯函数 ⇒ 可单测）
 * ⇒ 这里只留「跑现场需要的东西」。
 */

/** 「首日」的窗口（毫秒）：建档后 24 小时内算首日 */
export const FIRST_DAY_MS = 24 * 60 * 60 * 1000

/** 账号口令（现场统一念同一个 ⇒ 玩家不用记；测完即弃） */
export const DEFAULT_PASSWORD = 'H4Greybox2026'

/** 局域网 IPv4 地址（手机要连的是这个，不是 127.0.0.1） */
export function lanAddresses(): string[] {
  const nets = networkInterfaces()
  const out: string[] = []
  for (const list of Object.values(nets)) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address)
    }
  }
  return out
}
