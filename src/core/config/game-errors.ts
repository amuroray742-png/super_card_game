/**
 * 动作错误码表（**单一数据源**，服务端与客户端共用）。
 *
 * 背景：服务端权威化后，客户端不再自己判定「余额够不够 / 状态合不合法」，
 * 这些判定全部由服务端执行。服务端只回一个**错误码**，客户端按码翻译成对外文案
 * （与 `core/config/account.ts` 的账号错误码同一套路）。
 *
 * ⚠ 铁律 #4：动作负载 / 动作结果 / 错误码表都**只有这一份**，
 *   服务端与客户端共同 import，不各写一套（两处各写一套必然对不上）。
 *
 * ⚠ 动作失败时**服务端不落库**（存档保持原样），
 *   因此错误码必须能完整表达「为什么没成功」，不能靠服务端 message 兜底。
 */

/** 动作错误码 */
export const GAME_ERROR_CODES = {
  MAIL_UNAVAILABLE: 'MAIL_UNAVAILABLE',
  MAIL_OVERFLOW: 'MAIL_OVERFLOW',
  /** 资源不足（银两 / 强化石 / 术式结晶 / 经验 / 印记 / 碎片等） */
  INSUFFICIENT_FUNDS: 'INSUFFICIENT_FUNDS',
  /** 目标不存在（英灵 / 遗物 / 预设） */
  NOT_FOUND: 'NOT_FOUND',
  /** 等级已达上限 */
  MAX_LEVEL: 'MAX_LEVEL',
  /** 境界已达上限 */
  MAX_REALM: 'MAX_REALM',
  /** 还没到境界门槛 */
  REALM_GATE: 'REALM_GATE',
  /** 星级已达上限 */
  MAX_STAR: 'MAX_STAR',
  /** 当前等级无法继续提升技能 */
  SKILL_CAP: 'SKILL_CAP',
  /** 遗物强化等级已达上限 */
  MAX_RELIC_LEVEL: 'MAX_RELIC_LEVEL',
  /** 遗物已锁定，不可分解 */
  RELIC_LOCKED: 'RELIC_LOCKED',
  /** 批量操作没有选中任何遗物 */
  RELIC_BATCH_EMPTY: 'RELIC_BATCH_EMPTY',
  /** 批量操作超过单次上限 */
  RELIC_BATCH_TOO_LARGE: 'RELIC_BATCH_TOO_LARGE',
  /** 编队为空 */
  TEAM_EMPTY: 'TEAM_EMPTY',
  /** 今天已经签到过了 */
  ALREADY_SIGNED: 'ALREADY_SIGNED',
  /** 任务 id 不存在 */
  TASK_NOT_FOUND: 'TASK_NOT_FOUND',
  /** 任务还没完成 */
  TASK_NOT_COMPLETED: 'TASK_NOT_COMPLETED',
  /** 本周期该任务已领取过了 */
  TASK_ALREADY_CLAIMED: 'TASK_ALREADY_CLAIMED',
  /** 竞技场（Phase 11；首发仅为 PVE 天梯段位数据） */
  ARENA_NOT_FOUND: 'ARENA_NOT_FOUND',
  /** 三队天梯：三队都是空的 */
  LADDER_NO_SQUAD: 'LADDER_NO_SQUAD',
  /** 三队天梯：本周已经结算过了 */
  LADDER_ALREADY_SETTLED: 'LADDER_ALREADY_SETTLED',
  /** 三队天梯：阵容不合法（未拥有的英灵 / 同队重复） */
  LADDER_INVALID_LINEUP: 'LADDER_INVALID_LINEUP',
  /** 没有可领取的回流奖励 */
  RETURN_NOT_AVAILABLE: 'RETURN_NOT_AVAILABLE',
  /** 兑换码无效 */
  CODE_INVALID: 'CODE_INVALID',
  /** 兑换码已使用 */
  CODE_USED: 'CODE_USED',
  /** 圣杯重启条件未满足 */
  REBIRTH_LOCKED: 'REBIRTH_LOCKED',
  /** 存档导入内容无效 */
  IMPORT_INVALID: 'IMPORT_INVALID',
  IMPORT_FORBIDDEN: 'IMPORT_FORBIDDEN',
  /** 动作类型不认识 */
  UNKNOWN_ACTION: 'UNKNOWN_ACTION',
  /** 服务端暂时不可用 */
  SERVER_UNAVAILABLE: 'SERVER_UNAVAILABLE',
  /** 账号还没有存档（需要先建档） */
  SAVE_MISSING: 'SAVE_MISSING',
  /** 账号已经有存档了（不能重复建档） */
  SAVE_EXISTS: 'SAVE_EXISTS',
  /** 动作已执行，原结果超过重放保留期 */
  ACTION_REPLAY_EXPIRED: 'ACTION_REPLAY_EXPIRED',
  /**
   * 客户端版本过旧（调用了已退役的动作）。
   *
   * ⚠ **实施修正（资源/背包版本 v10）**：`hero.feedExp` 保留在动作联合类型里，
   *   但恒定返回本码——旧客户端调它时得到一个**明确**的拒绝，
   *   而不是静默失败（静默失败会让玩家以为「经验不足」）。
   */
  CLIENT_OUTDATED: 'CLIENT_OUTDATED',
  /** 材料副本未解锁 */
  MATERIAL_UNLOCKED: 'MATERIAL_UNLOCKED',
  /** 旧档的一次性分配权益已经分配过了 */
  LEGACY_ALREADY_ALLOCATED: 'LEGACY_ALREADY_ALLOCATED',
  /**
   * 教学确认通道调用不合法。
   *
   * ⚠ `tutorial.ack` 的几种拒绝理由共用这一个码（服务端会带更具体的 message）：
   *   ① 该教学**没有**确认通道（只有纯查看型教学才有）；
   *   ② 该教学**当前未触发**（前置条件不成立）；
   *   ③ 确认目标**不属于玩家**（没拥有的队员 / 物资）；
   *   ④ 该教学**不支持跳过**（评审 §14 · B8：没标 `skippable` 的教学不许跳）；
   *   ⑤ 跳过**配置有误**（标了可跳过，但 `completeOn` 没列 `'tutorial.skipped'`）。
   */
  TUTORIAL_ACK_INVALID: 'TUTORIAL_ACK_INVALID',
  /**
   * 该功能被**教学限制**挡住（教学未完成）。
   *
   * ⚠ **绝不静默拒绝**（细化稿 §6.3）：失败要带一句解释，
   *   玩家点了要知道「先完成这一步的引导」，而不是「操作失败」。
   * ⚠ 服务端是**唯一**能拦住的地方（客户端置灰只是第一层，
   *   深链 / 旧客户端 / 脚本都能绕过界面）⇒ 这一层必须真的拒收。
   */
  TUTORIAL_RESTRICTED: 'TUTORIAL_RESTRICTED',
  /** 聚落还没开放 */
  CAMP_LOCKED: 'CAMP_LOCKED',
  /** 营地操作不成立：没有可收的产出、队列已满、派驻不合法等 */
  CAMP_INVALID: 'CAMP_INVALID',
} as const

export type GameErrorCode = (typeof GAME_ERROR_CODES)[keyof typeof GAME_ERROR_CODES]

/**
 * 错误码 → 对外文案（兜底）。
 *
 * 大多数动作会带**更具体**的 message（例如「经验不足（1234 / 1000）」），
 * 这张表只在没有具体文案时兜底。
 */
export const GAME_ERROR_MESSAGES: Record<GameErrorCode, string> = {
  MAIL_UNAVAILABLE: '暂无可领附件，邮件可能已被领取或已过期',
  MAIL_OVERFLOW: '奖励超过可存放数量，未领取任何附件',
  INSUFFICIENT_FUNDS: '资源不足',
  NOT_FOUND: '目标不存在',
  MAX_LEVEL: '该队员已达等级上限',
  MAX_REALM: '已达训练阶段上限',
  REALM_GATE: '尚未达到进阶门槛',
  MAX_STAR: '已达星级上限',
  SKILL_CAP: '当前等级无法继续提升',
  MAX_RELIC_LEVEL: '已达强化等级上限',
  RELIC_LOCKED: '遗物已锁定',
  RELIC_BATCH_EMPTY: '没有选中任何遗物',
  RELIC_BATCH_TOO_LARGE: '单次批量操作的数量过多',
  TEAM_EMPTY: '请先在阵位中编队',
  ALREADY_SIGNED: '今天已经签到过了',
  TASK_NOT_FOUND: '任务不存在',
  TASK_NOT_COMPLETED: '任务还没完成',
  TASK_ALREADY_CLAIMED: '该任务的奖励已经领取过了',
  ARENA_NOT_FOUND: '目标不存在',
  LADDER_NO_SQUAD: '请先在演武场编队',
  LADDER_ALREADY_SETTLED: '本周的天梯已经挑战过了',
  LADDER_INVALID_LINEUP: '阵容不合法',
  RETURN_NOT_AVAILABLE: '当前没有可领取的回流奖励',
  CODE_INVALID: '兑换码无效',
  CODE_USED: '该兑换码已使用',
  REBIRTH_LOCKED: '暂不满足队伍重整条件',
  IMPORT_INVALID: '存档数据无效',
  IMPORT_FORBIDDEN: '仅无云端存档且未迁移的账号可迁移一次旧档，已有进度不可覆盖',
  UNKNOWN_ACTION: '未知的操作',
  SERVER_UNAVAILABLE: '服务器暂时不可用，请稍后再试',
  SAVE_MISSING: '账号还没有存档',
  SAVE_EXISTS: '账号已经有存档了',
  ACTION_REPLAY_EXPIRED: '该操作已执行，结果已过重试期限，请查看当前进度',
  CLIENT_OUTDATED: '客户端版本过旧，请刷新页面',
  MATERIAL_UNLOCKED: '该副本尚未解锁',
  LEGACY_ALREADY_ALLOCATED: '旧档权益已经分配过了',
  TUTORIAL_ACK_INVALID: '该教学当前不可确认',
  TUTORIAL_RESTRICTED: '先完成这一步的引导',
  CAMP_LOCKED: '通关第 1 章后开放聚落',
  CAMP_INVALID: '营地状态已变化，请重试',
}

/** 是否属于「已知的动作错误码」 */
export function isGameErrorCode(code: string): code is GameErrorCode {
  return (Object.values(GAME_ERROR_CODES) as string[]).includes(code)
}
