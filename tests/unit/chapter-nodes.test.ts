import { describe, expect, it } from 'vitest'
import {
  CHAPTER_NODE_FLOW_LABELS,
  CHAPTER_NODE_FLOW_NOTES,
  chapterNodeTable,
} from '../../src/core/config/chapter-map.ts'
import { STAGES_PER_CHAPTER, chapterStageWords, getStage } from '../../src/core/config/stages.ts'
import {
  chapterEndToast,
  deriveChapterNodes,
} from '../../src/core/systems/chapter-nodes.ts'
import { createNewSave } from '../../src/core/save/schema.ts'

/**
 * 首章叙事反馈 · 节点状态推导的单测。
 *
 * ## 守什么
 *
 * ① **确定性**：同一个 `clearedStage` ⇒ 同一张节点图（不含随机、不读时钟）。
 * ② **边界**：`clearedStage` = 0 / 1 / 2 / 10 / 11 / 30 / 31 / 32 / 310。
 * ③ **单调性**：节点状态**只前进不后退**（`clearedStage` 增大 ⇒「已通水」集合单调不减）。
 * ④ **第 2 / 3 / 4 轮不参与**：词表循环三次，但只有**首次出现**那一轮转态。
 * ⑤ **章末节点只在章末首领关首胜时转态**（承载「村子由断水变为已通水」）。
 * ⑥ **回归护栏**：推导**不写存档**（不产生任何字段变化）。
 * ⑦ **单一数据源**：节点名取自 `stageWords`，状态名 / 说明句 / 提示句只有一份。
 * ⑧ **本期只做首章**：没登记节点表的章节返回空数组（不套用「断水 / 已通水」语义）。
 */
describe('章节路线节点 · 状态推导', () => {
  const CH1 = 1

  /** 已通水的节点 id 集合 */
  function flowingIds(clearedStage: number, chapterId = CH1): string[] {
    return deriveChapterNodes(clearedStage, chapterId)
      .filter((n) => n.state === 'flowing')
      .map((n) => n.id)
  }

  it('新号（clearedStage = 0）：11 个节点全是「断水」', () => {
    const nodes = deriveChapterNodes(0, CH1)
    expect(nodes).toHaveLength(11)
    expect(nodes.every((n) => n.state === 'dry')).toBe(true)
  })

  it('第 1 关首胜：**只有 1 个**节点转「已通水」（营地外沿）', () => {
    const nodes = deriveChapterNodes(1, CH1)
    const flowing = nodes.filter((n) => n.state === 'flowing')
    expect(flowing).toHaveLength(1)
    expect(flowing[0].name).toBe('营地外沿')
    expect(flowing[0].kind).toBe('route')
    expect(flowing[0].stageIndex).toBe(1)
  })

  it('第 2 / 3 关首胜：各多亮一个节点（枯井 / 干渠）', () => {
    expect(flowingIds(2)).toEqual(['ch1-route-1', 'ch1-route-2'])
    expect(flowingIds(3)).toEqual(['ch1-route-1', 'ch1-route-2', 'ch1-route-3'])
  })

  it('第 10 关首胜：10 个路线节点全亮，章末节点仍断水', () => {
    const flowing = flowingIds(10)
    expect(flowing).toHaveLength(10)
    expect(flowing).not.toContain('ch1-end')
  })

  it('第 11 ~ 30 关：**第 2 / 3 / 4 轮不参与**，节点状态不变', () => {
    const at10 = flowingIds(10)
    for (const cleared of [11, 15, 20, 29, 30]) {
      expect(flowingIds(cleared), `第 ${cleared} 关不该改变任何节点`).toEqual(at10)
    }
  })

  it('第 31 关（章末首领关）首胜：章末节点「上游闸口」转「已通水」', () => {
    const nodes = deriveChapterNodes(31, CH1)
    const end = nodes.find((n) => n.kind === 'chapterEnd')
    expect(end).toBeTruthy()
    expect(end!.name).toBe('上游闸口')
    expect(end!.state).toBe('flowing')
    expect(end!.stageIndex).toBe(STAGES_PER_CHAPTER)
    expect(flowingIds(31)).toHaveLength(11)
  })

  it('第 32 关起：状态不回退（章末节点保持已通水）', () => {
    expect(flowingIds(32)).toHaveLength(11)
    expect(flowingIds(310)).toHaveLength(11)
  })

  it('单调性：clearedStage 增大 ⇒「已通水」集合单调不减', () => {
    let previous: string[] = []
    for (let cleared = 0; cleared <= 40; cleared++) {
      const current = flowingIds(cleared)
      for (const id of previous) {
        expect(current, `第 ${cleared} 关时节点 ${id} 不该退回断水`).toContain(id)
      }
      previous = current
    }
  })

  it('节点 id 带章号（第 2 章的「枯井」不会与首章撞名）', () => {
    const ids = deriveChapterNodes(1, CH1).map((n) => n.id)
    expect(ids.every((id) => id.startsWith('ch1-'))).toBe(true)
  })

  it('路线节点名**取自 stageWords**（不另写一份词表）', () => {
    const words = chapterStageWords(CH1)
    const names = deriveChapterNodes(0, CH1)
      .filter((n) => n.kind === 'route')
      .map((n) => n.name)
    expect(names).toEqual([...words])
  })

  it('状态名与说明句只有一份（表现层直接用 core 的）', () => {
    // 路线节点**不带专属说明句**（10 个节点是同一句 ⇒ 界面放图例）
    expect(deriveChapterNodes(0, CH1)[0].note).toBeUndefined()
    // 章末节点有专属说明句（随状态变化）
    const endDry = deriveChapterNodes(0, CH1).find((n) => n.kind === 'chapterEnd')!
    const endFlowing = deriveChapterNodes(31, CH1).find((n) => n.kind === 'chapterEnd')!
    expect(endDry.note).toBe(chapterNodeTable(CH1)!.chapterEnd.notes.dry)
    expect(endFlowing.note).toBe(chapterNodeTable(CH1)!.chapterEnd.notes.flowing)
    // 状态名与图例说明各只有一份
    expect(CHAPTER_NODE_FLOW_LABELS.dry).toBe('断水')
    expect(CHAPTER_NODE_FLOW_LABELS.flowing).toBe('已通水')
    expect(CHAPTER_NODE_FLOW_NOTES.dry).toBe('补给车还走不了')
    expect(CHAPTER_NODE_FLOW_NOTES.flowing).toBe('补给车能走了')
  })

  it('章末提示句只有一份；没有节点表的章节不发提示', () => {
    expect(chapterEndToast(CH1)).toBe(chapterNodeTable(CH1)!.chapterEnd.toast)
    expect(chapterEndToast(2)).toBeNull()
  })

  it('本期只做首章：没登记节点表的章节返回空数组（不套用断水 / 已通水）', () => {
    expect(deriveChapterNodes(31, 2)).toEqual([])
    expect(deriveChapterNodes(62, 3)).toEqual([])
  })

  it('回归护栏：推导**不写存档**（不产生任何字段变化）', () => {
    const save = createNewSave(0)
    save.campaign.clearedStage = 7
    const before = JSON.stringify(save)
    deriveChapterNodes(save.campaign.clearedStage, CH1)
    expect(JSON.stringify(save)).toBe(before)
  })

  it('章末节点对应本章的**最后一关**（首领关）', () => {
    const boss = getStage(STAGES_PER_CHAPTER)
    expect(boss.isBoss).toBe(true)
    expect(boss.chapter).toBe(CH1)
    const end = deriveChapterNodes(0, CH1).find((n) => n.kind === 'chapterEnd')!
    expect(end.stageIndex).toBe(boss.index)
  })
})
