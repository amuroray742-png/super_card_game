import type { RedeemReward } from '../../../src/core/systems/actions.ts'

/**
 * 有效兑换码（大写）。每账号每码限用一次。
 *
 * 只能放在服务端：前端引用到的 `src/` 内容会打进玩家下载的包，等于公开码表。
 */
export const REDEEM_CODES: Readonly<Record<string, RedeemReward>> = {
  // 开服体验
  'SGW-WELCOME-2026': {
    crystals: 3_000,
    silver: 100_000,
    items: { expBookLarge: 10, expBookSmall: 50 },
  },
}
