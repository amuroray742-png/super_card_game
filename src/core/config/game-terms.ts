import type { IdleChannelKind } from '../model/types.ts'

export const GAME_TITLE = '待旦'

export const DUNGEON_LABELS = {
  skill: '技能副本',
  enhance: '强化副本',
  relic: '遗物副本',
} as const

export const IDLE_CHANNEL_LABELS = {
  main: '主线补给',
  skill: '技能补给',
  enhance: '强化补给',
  relic: '遗物回收',
} as const satisfies Record<IdleChannelKind, string>
