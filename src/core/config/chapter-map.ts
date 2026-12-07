/**
 * 首章叙事反馈 · **章节路线节点表**（配置层，纯数据）。
 *
 * ## 它是什么
 *
 * 第一章「荒原之息」的路线上有若干节点，每个节点有「断水 / 已通水」两种状态，
 * 状态由主线进度（`campaign.clearedStage`）**纯派生**——
 * 打开营地外沿的那条渠，第一股水流进村渠；章末夺回闸口，村子由断水变为已通水
 * （`artifacts/plan.md` §第一章）。
 *
 * ## 单一数据源（铁律 #4 / #8）
 *
 * - **路线节点名取自 `stages.ts` 的 `stageWords`**（不另写一份词表）；
 *   读取走 `chapterStageWords(chapterId)` 这个**只读访问器**。
 * - **章末节点单独登记**（它不属于任何词；章末首领关的名字落在「营地外沿」的第 4 轮）。
 * - 状态名、状态说明句、章末提示句**只有这一份**，表现层不写中文名。
 *
 * ## 每章一张表（本期只填首章）
 *
 * 结构按「每章一张」留口（节点 id 带章号，第 2 章也有「枯井」），但**本期只填首章**：
 * 第 2 章起没有登记节点表 ⇒ `deriveChapterNodes` 返回空数组 ⇒
 * 界面不显示「断水 / 已通水」（那套水路语义只属于首章）。
 *
 * 关联：[首章叙事反馈设计稿](../../artifacts/chapter1-narrative-feedback-design.md)、
 * [推导函数](../systems/chapter-nodes.ts)。
 */

/** 节点的通水状态（二值：断水 / 已通水） */
export type ChapterNodeFlow = 'dry' | 'flowing'

/** 状态名（界面显示；唯一一份） */
export const CHAPTER_NODE_FLOW_LABELS: Record<ChapterNodeFlow, string> = {
  dry: '断水',
  flowing: '已通水',
}

/**
 * 状态说明句（**面板顶部一行图例**：两种状态各一句，不在 11 行里重复）。
 *
 * ⚠ 措辞取自世界观：物资是**补给车**沿已打通的路段运回来的（`plan.md` §玩家用语），
 *   所以「通水」的含义是「这段路能走了」。
 * ⚠ **要短**：图例是**一行**，两档视口下都不能折行（360×640 的内容区只有 534px）。
 */
export const CHAPTER_NODE_FLOW_NOTES: Record<ChapterNodeFlow, string> = {
  dry: '补给车还走不了',
  flowing: '补给车能走了',
}

/** 章末节点定义 */
export interface ChapterEndNodeDef {
  /** 稳定 id（带章号，避免跨章撞名） */
  id: string
  /** 节点名（「上游闸口」） */
  name: string
  /** 两种状态各自的说明句 */
  notes: Record<ChapterNodeFlow, string>
  /** 章末首胜时的提示句（唯一一份） */
  toast: string
}

/** 一章的节点表 */
export interface ChapterNodeTable {
  /** 章末节点（路线节点名取自该章 `stageWords`，不另写一份） */
  chapterEnd: ChapterEndNodeDef
}

/**
 * **每章一张节点表**（本期只填首章）。
 *
 * ⚠ 加章节时**只加配置**，不改逻辑代码（铁律 #3）：
 *   新增一章 = 在这里登记一张表（路线节点自动取该章的 `stageWords`）。
 */
export const CHAPTER_NODE_TABLES: Record<number, ChapterNodeTable> = {
  1: {
    chapterEnd: {
      id: 'ch1-end',
      name: '上游闸口',
      notes: {
        dry: '闸口还没夺回来，村渠仍是断的',
        flowing: '闸口通水，村渠重新进水',
      },
      toast: '闸口通水，补给车回营',
    },
  },
}

/** 某章有没有节点表（没有 ⇒ 这一章不呈现「断水 / 已通水」） */
export function chapterNodeTable(chapterId: number): ChapterNodeTable | undefined {
  return CHAPTER_NODE_TABLES[chapterId]
}
