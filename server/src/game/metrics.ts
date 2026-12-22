/**
 * 试玩指标：首胜、首件遗物、次日回访。
 *
 * 只统计 v7 之后在本服新建存档的账号。更早的账号无从得知真实发生时间，
 * 补算会把旧进度记成「刚刚发生」，所以不进入任何分母。
 */
import type { SaveData } from '../../../src/core/model/types.ts'
import { beijingDayIndex } from '../../../src/core/time.ts'
import { type Db, getRow } from '../db.ts'

/** 「打到第 N 关前已有遗物」的 N（roadmap 首件遗物目标） */
export const RELIC_GOAL_STAGE = 10

interface ProgressRow {
  started_at: number
  first_win_at: number | null
  first_relic_at: number | null
  goal_stage_at: number | null
  next_day_at: number | null
}

/** 建档时开始统计。重置存档不会重新开始。 */
export function startProgress(db: Db, userId: number, now: number): void {
  db.prepare('INSERT OR IGNORE INTO player_progress(user_id, started_at) VALUES (?, ?)').run(userId, now)
}

/**
 * 记下首次达成的时刻，只写一次。
 *
 * 调用方须传完整存档，并排除心跳：挂着页面过夜不算次日回访。
 */
export function trackProgress(db: Db, userId: number, save: SaveData, now: number): void {
  const row = getRow<ProgressRow>(db, 'SELECT * FROM player_progress WHERE user_id = ?', userId)
  if (!row) return
  const cleared = save.campaign.clearedStage
  const win = row.first_win_at ?? (cleared >= 1 ? now : null)
  const relic = row.first_relic_at ?? (save.relics.length > 0 ? now : null)
  const goal = row.goal_stage_at ?? (cleared >= RELIC_GOAL_STAGE - 1 ? now : null)
  const nextDay = row.next_day_at
    ?? (beijingDayIndex(now) === beijingDayIndex(row.started_at) + 1 ? now : null)
  if (
    win === row.first_win_at && relic === row.first_relic_at
    && goal === row.goal_stage_at && nextDay === row.next_day_at
  ) return
  db.prepare(
    `UPDATE player_progress SET first_win_at = ?, first_relic_at = ?, goal_stage_at = ?, next_day_at = ?
     WHERE user_id = ?`,
  ).run(win, relic, goal, nextDay, userId)
}

/** 一个比例的分子与分母 */
export interface Ratio {
  hit: number
  total: number
}

export interface ProgressReport {
  players: number
  firstWin: Ratio
  firstRelic: Ratio
  /** 打到第 10 关的玩家中，在此之前已有遗物的人 */
  relicBeforeGoal: Ratio
  /** 次日已完整过去的玩家中，次日回来过的人 */
  nextDay: Ratio
}

export function progressReport(db: Db, now: number): ProgressReport {
  const rows = db.prepare('SELECT * FROM player_progress').all() as unknown as ProgressRow[]
  const ratio = (from: ProgressRow[], hit: (r: ProgressRow) => boolean): Ratio =>
    ({ hit: from.filter(hit).length, total: from.length })
  const today = beijingDayIndex(now)
  return {
    players: rows.length,
    firstWin: ratio(rows, (r) => r.first_win_at !== null),
    firstRelic: ratio(rows, (r) => r.first_relic_at !== null),
    relicBeforeGoal: ratio(
      rows.filter((r) => r.goal_stage_at !== null),
      (r) => r.first_relic_at !== null && r.first_relic_at <= r.goal_stage_at!,
    ),
    nextDay: ratio(
      rows.filter((r) => beijingDayIndex(r.started_at) + 1 < today),
      (r) => r.next_day_at !== null,
    ),
  }
}
