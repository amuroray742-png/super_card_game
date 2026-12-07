/**
 * 章节路线节点 · **状态推导**（纯逻辑层，零 DOM、不读时钟、不写存档）。
 *
 * ## 它是什么
 *
 * 把「主线打到了第几关」推成「本章路线上哪些节点已经通水」：
 *
 * | 节点 | 转「已通水」的条件 |
 * |---|---|
 * | 路线节点 i（0 起，取自该章 `stageWords`） | `clearedStage ≥ (chapterId - 1) * 31 + i + 1` |
 * | 章末节点 | `clearedStage ≥ chapterId * 31` |
 *
 * ⚠ **只取「首次出现」那一轮**：词表会循环三次（第 11 关又是「营地外沿 2」），
 *   第 2 / 3 / 4 轮**不参与**转态判定。
 *
 * ## 口径
 *
 * - **纯派生**：状态由 `campaign.clearedStage` 推导 ⇒ **不升存档版本、不加字段**
 *   （`campaign.clearedStage` 是单调高水位，队伍重整与每日 / 每周都不碰它）。
 * - **不写存档**：本函数**不产生任何字段变化**（回归护栏）。
 * - **确定性**：同一个存档 ⇒ 同一张图（不含随机、不读时钟）。
 * - 本期**只做首章**：没有登记节点表的章节返回**空数组**
 *   （第 2 章起没有「断水 / 已通水」这套水路语义）。
 *
 * 关联：[节点表配置](../config/chapter-map.ts)、
 * [首章叙事反馈设计稿 §3.4](../../artifacts/chapter1-narrative-feedback-design.md)。
 */
import {
  chapterNodeTable,
  type ChapterNodeFlow,
} from '../config/chapter-map.ts'
import { STAGES_PER_CHAPTER, chapterStageWords } from '../config/stages.ts'

/** 节点种类：路线节点 / 章末节点 */
export type ChapterNodeKind = 'route' | 'chapterEnd'

/** 一个节点的当前状态 */
export interface ChapterNodeState {
  /** 稳定 id（带章号） */
  id: string
  /** 节点名（路线节点取自 `stageWords`，章末节点取自节点表） */
  name: string
  /** 节点种类 */
  kind: ChapterNodeKind
  /** 通水状态 */
  state: ChapterNodeFlow
  /**
   * 该节点**专属**的说明句。
   *
   * ⚠ **只有章末节点有**：路线节点的状态说明对 10 个节点是同一句
   *   （「补给车还走不了」）⇒ 逐行重复没有信息量，
   *   界面统一放在面板顶部当**图例**（走 `CHAPTER_NODE_FLOW_NOTES`）。
   */
  note?: string
  /** 该节点对应的章内关卡序号（章末节点 = 本章最后一关） */
  stageIndex: number
}

/**
 * **推导某章的路线节点状态**。
 *
 * @param clearedStage 主线已通关的最高关卡 id（全局）
 * @param chapterId 章节 id
 * @returns 节点状态数组（没有节点表的章节 ⇒ 空数组）
 */
export function deriveChapterNodes(clearedStage: number, chapterId: number): ChapterNodeState[] {
  const table = chapterNodeTable(chapterId)
  if (!table) return []

  /** 本章第 1 关的全局 id */
  const base = (chapterId - 1) * STAGES_PER_CHAPTER
  const nodes: ChapterNodeState[] = []

  // ① 路线节点：名字取自该章词表，第 i 个词对应章内第 i + 1 关（首次出现那一轮）
  //    ⚠ 路线节点**不带专属说明句**（10 个节点是同一句状态说明 ⇒ 界面放图例）
  const words = chapterStageWords(chapterId)
  words.forEach((name, index) => {
    const stageIndex = index + 1
    const flowing = clearedStage >= base + stageIndex
    nodes.push({
      id: `ch${chapterId}-route-${stageIndex}`,
      name,
      kind: 'route',
      state: flowing ? 'flowing' : 'dry',
      stageIndex,
    })
  })

  // ② 章末节点：章末首领关首胜才转态（承载「村子由断水变为已通水」）
  const end = table.chapterEnd
  const endFlowing = clearedStage >= base + STAGES_PER_CHAPTER
  nodes.push({
    id: end.id,
    name: end.name,
    kind: 'chapterEnd',
    state: endFlowing ? 'flowing' : 'dry',
    note: endFlowing ? end.notes.flowing : end.notes.dry,
    stageIndex: STAGES_PER_CHAPTER,
  })

  return nodes
}

/**
 * **章末首胜的提示句**（没有节点表的章节 ⇒ `null`，即不发这条提示）。
 *
 * ⚠ **唯一一份**：表现层只调用它取句子，不自己写中文（铁律 #8）。
 */
export function chapterEndToast(chapterId: number): string | null {
  return chapterNodeTable(chapterId)?.chapterEnd.toast ?? null
}
