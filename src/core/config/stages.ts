/**
 * 章节与关卡（§5.8 / §6.4）。
 *
 * 310 关 = 10 章 × 31 关（第 31 关为章 BOSS）。
 * 关卡难度由 `STAGE.SCALE_ANCHORS`（逐章锚点，真实难度）与
 * `STAGE.POWER_ANCHORS`（逐章锚点，战力门槛）两条曲线决定，详见 economy.ts。
 * 章主题通过**环境氛围**表达，不指向任何真实历史人物或族群。
 */
import type { ChapterDef, StageDef } from '../model/types.ts'
import { BATTLE, STAGE, PVE_TACTICS as P } from './economy.ts'
import { enemyPositions } from '../systems/battle-grid.ts'
import { windUpSkill, getEnemy } from './enemies.ts'
import { computePower } from '../systems/stats.ts'

interface ChapterSpec {
  id: number
  name: string
  theme: string
  intro: string
  bossEnemyId: string
  /** 本章普通敌人，依次是前排型和后排型 */
  enemyPool: string[]
  /** 本章关卡名素材 */
  stageWords: string[]
}

const CHAPTER_SPECS: ChapterSpec[] = [
  {
    id: 1,
    name: '荒原之息',
    theme: '干渠穿过荒原，通往被裂隙生物占据的上游水闸',
    intro: '天还没亮，闸板已经装车。村井快见底了，远征队要沿干渠夺回上游闸口。',
    bossEnemyId: 'boss_wasteland',
    enemyPool: ['wanderer', 'dust_shade'],
    stageWords: ['营地外沿', '枯井', '干渠', '倒伏车辙', '荒垒', '沙痕', '窄堤', '侧渠', '闸前滩地', '渠首外道'],
  },
  {
    id: 2,
    name: '沙海回响',
    theme: '流沙起伏如潮，蜃景在热浪里不断重塑',
    intro: '粮车被沙暴困在断路上。标出还走得通的路，把粮食送到沙海另一侧。',
    bossEnemyId: 'boss_mirage',
    enemyPool: ['burrower', 'sand_mirage'],
    stageWords: ['流沙', '蜃楼', '盐壳', '陷坑', '驼铃', '砾原', '风蚀柱', '枯井', '沙脊', '迷城'],
  },
  {
    id: 3,
    name: '潮汐遗构',
    theme: '被海水反复冲刷的旧日造物，仍在运转',
    intro: '旧港的闸机还在运转，码头却已被异界造物占满。夺回泊位，好让补给船重新靠岸。',
    bossEnemyId: 'boss_tide',
    enemyPool: ['tide_construct', 'brine_wisp'],
    stageWords: ['浅滩', '遗构', '盐沼', '潮门', '沉钟', '碎珊瑚', '灯浮', '咸雾', '旧港', '退潮线'],
  },
  {
    id: 4,
    name: '雷壑',
    theme: '裂谷之上雷云常年不散，电流在岩壁间游走',
    intro: '裂谷切断了几个聚落的通讯。越过雷区，夺回还能转发求援的中继站。',
    bossEnemyId: 'boss_storm',
    enemyPool: ['storm_golem', 'spark_wisp'],
    stageWords: ['裂谷', '雷髓', '悬台', '电痕', '断桥', '风穴', '雷池', '碎岩', '啸谷', '晦日'],
  },
  {
    id: 5,
    name: '幽林',
    theme: '枝叶交错成穹顶，林中兽影与孢雾同行',
    intro: '野药生在孢雾最浓的地方。清出往返的林道，让采药队能安全把药带回去。',
    bossEnemyId: 'boss_grove',
    enemyPool: ['thorn_beast', 'spore_drake'],
    stageWords: ['根道', '孢雾', '古藤', '兽径', '苔阶', '林隙', '枯木', '菌坛', '鹿径', '深荫'],
  },
  {
    id: 6,
    name: '熔火地脉',
    theme: '地脉开裂，熔流在岩层间缓慢移动',
    intro: '沿途聚落缺工具修路。夺回熔火地脉的旧工场，运出还能使用的零件。',
    bossEnemyId: 'boss_magma',
    enemyPool: ['magma_hound', 'forge_sprite'],
    stageWords: ['熔道', '炉腔', '烬原', '熔池', '赤脊', '铸坑', '炉心', '火喉', '黑曜', '炽流'],
  },
  {
    id: 7,
    name: '霜寂山原',
    theme: '寒风抹平一切痕迹，连脚印也留不久',
    intro: '雪线另一边的人快耗尽燃料。先清出山口，车队才能把过冬的物资送进去。',
    bossEnemyId: 'boss_frost',
    enemyPool: ['ice_guard', 'frost_wraith'],
    stageWords: ['霜原', '冻湖', '雪谷', '冰隙', '寒阶', '冰柱', '白垩', '风口', '冻河', '寂岭'],
  },
  {
    id: 8,
    name: '织梦之境',
    theme: '光与影在此折叠成布，织出未曾存在的景象',
    intro: '裂隙的幻象让车队反复绕回原处。找到真正的路标，给被困的人留一条归路。',
    bossEnemyId: 'boss_dream',
    enemyPool: ['illusion', 'dream_weaver'],
    stageWords: ['织台', '幻廊', '镜沼', '丝渊', '倒影', '悬丝', '梦匣', '重影', '眠阶', '絮海'],
  },
  {
    id: 9,
    name: '沉渊',
    theme: '光线在此止步，只有回声证明曾有东西坠落',
    intro: '深处的旧站仍在回传裂隙读数。沿停运的升降道下去，取回下一次远征所需的记录。',
    bossEnemyId: 'boss_abyss',
    enemyPool: ['abyss_lurker', 'void_echo'],
    stageWords: ['渊口', '空腔', '坠道', '回声井', '断层', '幽渊', '沉环', '无光带', '深喉', '渊底'],
  },
  {
    id: 10,
    name: '星陨',
    theme: '坠落的星辉凝成残片，仍在夜里缓慢燃烧',
    intro: '失控的裂隙仍在吞没旧路。夺回碎星落下的观测站，为聚落找出下一条安全路线。',
    bossEnemyId: 'boss_star',
    enemyPool: ['star_shard', 'void_mirror'],
    stageWords: ['星痕', '坠坑', '辉核', '天穹残片', '陨环', '静轨', '碎星', '夜幕', '长昼', '终焉'],
  },
]

/** 每章总关卡数（30 普通 + 1 BOSS） */
export const STAGES_PER_CHAPTER = STAGE.STAGES_PER_CHAPTER + 1

/**
 * 敌人属性缩放倍率（**真实难度曲线**）。
 *
 * 每章首关用该章锚点，章内 30 个普通关等比铺开到 `IN_CHAPTER_SPAN`，
 * 章末 BOSS 再乘 `BOSS_MULTIPLIER`。
 * 全曲线严格递增（章内递增 + 章边界由锚点比 ≥ 章内总跨度 保证）。
 *
 * ⚠ 锚点表可注入（`scaleAnchors`）：`tools/balance/recalibrate.ts` 的标定迭代
 *   需要用**上一轮算出来的锚点**再跑一遍推进模拟（锚点与推进互相依赖），
 *   而配置里的锚点是 `as const` 的标定值，不能就地改。
 *   公式本身只有这一份（铁律 #4）——注入的锚点与配置锚点走的是同一个函数。
 */
export function stageEnemyScaleFor(
  chapter: number,
  index: number,
  isBoss: boolean,
  scaleAnchors: readonly number[] = STAGE.SCALE_ANCHORS,
): number {
  const step = Math.pow(STAGE.IN_CHAPTER_SPAN, 1 / STAGE.STAGES_PER_CHAPTER)
  const base = scaleAnchors[chapter - 1] * Math.pow(step, index - 1)
  return isBoss ? base * STAGE.BOSS_MULTIPLIER : base
}

export function stageEnemyScale(chapter: number, index: number, isBoss: boolean): number {
  return stageEnemyScaleFor(chapter, index, isBoss)
}

/**
 * 关卡战力需求（§5.8）—— **软提示 + 挂机放行线**，单调递增，章边界连续。
 *
 * 章内按等比曲线从「上一章 BOSS 门槛 × CHAPTER_GATE_GAP」升到本章 BOSS 门槛，
 * 于是每章首关严格高于上一章 BOSS（章边界不倒挂）。
 *
 * ⚠ 门槛不是难度本身，而是「玩家推进到这里需要多少战力」的标定值；
 *   它必须**不晚于**该关真正打得赢的时刻，否则挂机会把玩家推进到打不过的关卡。
 *   详见 economy.ts 的 STAGE.POWER_ANCHORS 注释。
 */
export function stagePowerRequiredFor(
  chapter: number,
  index: number,
  isBoss: boolean,
  powerAnchors: readonly number[] = STAGE.POWER_ANCHORS,
): number {
  const lo =
    chapter === 1
      ? STAGE.FIRST_STAGE_POWER
      : powerAnchors[chapter - 2] * STAGE.CHAPTER_GATE_GAP
  const hi = powerAnchors[chapter - 1]
  // ⚠ 锚点异常时（hi ≤ lo，含 0）不能让门槛算出 NaN / 递减曲线：
  //   NaN 会让挂机的放行判断 `power >= next.powerRequired` 恒为 false
  //   → 玩家被**静默**卡在第 1 关（打了一整天，零推进）。
  //   这里兜底成「不低于上一章门槛」，宁可略紧也不产生坏值。
  const safeHi = Number.isFinite(hi) && hi > lo ? hi : lo
  // index 1..30 为普通关（等比铺开），章末 BOSS 直接取本章 BOSS 锚点
  const t = isBoss ? 1 : (index - 1) / STAGE.STAGES_PER_CHAPTER
  return Math.round(lo * Math.pow(safeHi / lo, t))
}

export function stagePowerRequired(chapter: number, index: number, isBoss: boolean): number {
  return stagePowerRequiredFor(chapter, index, isBoss)
}

/**
 * 关卡的**真实难度** = 敌方基础战力 × 属性缩放倍率。
 *
 * ⚠ 难度**不是**缩放本身：敌方**基础属性**本身跨章增长约 **1.25×/章**
 *   （§6.5 的「已知限制」：BOSS 基础战力 897 → 6,382），
 *   所以章边界处新一章首关的**缩放**必然低于上一章 BOSS 的缩放
 *   （否则难度增速会跑赢玩家养成），但**难度**仍然递增。
 *   「难度不倒挂」必须按这个口径核对——
 *   按缩放核对会把「基础属性增长」误判成「难度倒挂」（§6.5 实施修正）。
 *
 * ⚠ 这是**唯一**一份难度口径：配置校验（tools/validate-config.ts）与
 *   守护单测（tests/unit/save-config.test.ts）都必须走它（铁律 #4）。
 */
export function stageDifficulty(stage: StageDef): number {
  const powers = stage.enemyIds.map((id) => computePower(getEnemy(id).baseStats))
  const base = powers.reduce((a, b) => a + b, 0) / Math.max(1, powers.length)
  return base * stage.enemyScale
}

// ─────────────────────────── 难度曲线不变量 ───────────────────────────

export interface StageMonotonicityIssue {
  /** 前一关 id */
  prevId: number
  /** 违反不变量的关卡 id */
  stageId: number
  /** 人类可读的说明 */
  reason: string
}

/**
 * 难度曲线的**不变量核对**（唯一一份口径）。
 *
 * 返回违反不变量的关卡对；空数组 = 全部通过。
 * 配置校验（`tools/validate-config.ts`）与守护单测
 * （`tests/unit/save-config.test.ts`）都必须走它（铁律 #4）。
 *
 * 三条不变量：
 *  ① **战力门槛全局严格递增**——门槛是挂机放行线，倒挂会让玩家推进到打不过的关卡。
 *  ② **章内敌方缩放严格递增**——章末 BOSS 尖峰。
 *  ③ **章首难度（基础属性 × 缩放）跨章严格递增**——章与章之间不倒挂。
 *
 * ⚠ **章内相邻关的「难度绝对值」允许波动**：敌人在 1~3 只之间轮换，基础属性不同 ⇒
 *   「基础属性 × 缩放」会跟着振荡。章内难度只看**缩放**（②）。
 * ⚠ **章末 BOSS → 下一章首关的难度允许回落**：BOSS 的基础属性是普通敌的 3.6~6.9 倍，
 *   跨章回落是设计上的「喘息」（下一章再重新爬坡）。
 *   章与章之间的不倒挂由 ③ 的「章首 vs 章首」守住。
 */
export function stageMonotonicityIssues(
  stages: readonly StageDef[] = STAGES,
): StageMonotonicityIssue[] {
  const issues: StageMonotonicityIssue[] = []
  for (let i = 1; i < stages.length; i++) {
    const prev = stages[i - 1]
    const cur = stages[i]
    if (cur.powerRequired <= prev.powerRequired) {
      issues.push({
        prevId: prev.id,
        stageId: cur.id,
        reason: `门槛 ${cur.powerRequired} 未高于关卡 ${prev.id} 的 ${prev.powerRequired}（放行线倒挂）`,
      })
    }
    if (prev.chapter === cur.chapter && cur.enemyScale <= prev.enemyScale) {
      issues.push({
        prevId: prev.id,
        stageId: cur.id,
        reason: `章内缩放 ${cur.enemyScale} 未高于关卡 ${prev.id} 的 ${prev.enemyScale}（章内难度倒挂）`,
      })
    }
  }

  // ③ 章首 vs 章首：**不是**「上一章末关 vs 本章首关」——
  //   章末 BOSS 的基础属性是普通敌的 3.6~6.9 倍，拿它比会把设计上的
  //   「喘息」误判成倒挂。跨章递增比的是**两章的首关**。
  const firstOf = (chapter: number): StageDef | undefined =>
    stages.find((s) => s.chapter === chapter && s.index === 1)
  const chapters = [...new Set(stages.map((s) => s.chapter))].sort((a, b) => a - b)
  for (let i = 1; i < chapters.length; i++) {
    const prevFirst = firstOf(chapters[i - 1])
    const curFirst = firstOf(chapters[i])
    if (!prevFirst || !curFirst) continue
    if (curFirst.enemyScale <= prevFirst.enemyScale) {
      issues.push({
        prevId: prevFirst.id,
        stageId: curFirst.id,
        reason:
          `第 ${curFirst.chapter} 章首关缩放 ${curFirst.enemyScale} 未高于 ` +
          `第 ${prevFirst.chapter} 章首关的 ${prevFirst.enemyScale}（跨章倒挂）`,
      })
    }
    if (stageDifficulty(curFirst) <= stageDifficulty(prevFirst)) {
      issues.push({
        prevId: prevFirst.id,
        stageId: curFirst.id,
        reason:
          `第 ${curFirst.chapter} 章首关难度 ${stageDifficulty(curFirst).toFixed(0)} 未高于 ` +
          `第 ${prevFirst.chapter} 章首关的 ${stageDifficulty(prevFirst).toFixed(0)}（跨章难度倒挂）`,
      })
    }
  }
  return issues
}

/** 第一章的三个固定教学阵容；敌人美术、掉落与身份仍来自原定义。 */
interface OpeningEncounter {
  ids: string[]
  slots: number[]
  attack?: { slot: number; skill: Parameters<typeof windUpSkill>[0] }
}

const OPENING_ENCOUNTERS: Record<number, OpeningEncounter> = {
  1: { ids: ['wanderer'], slots: [1] },
  2: {
    ids: ['dust_shade'], slots: [1],
    attack: { slot: 1, skill: {
      name: '流沙贯阵', scope: 'middleColumn', turns: P.tutorialWindUp,
      ratio: P.openingColumnStrike, cooldown: BATTLE.MAX_ROUNDS,
    } },
  },
  3: {
    ids: ['wanderer', 'dust_shade'], slots: [1, 4],
    attack: { slot: 4, skill: {
      name: '飞沙越阵', scope: 'rear', turns: P.tutorialWindUp,
      ratio: P.tutorialStrike, cooldown: P.tutorialCooldown,
    } },
  },
}

/** [enemyPool 里的第几种, 站位]。0-2 前排，3-5 后排，除 3 同余的是同一列。 */
type Formation = readonly (readonly [number, number])[]
const FRONT: Formation = [[0, 1]]
const BACK: Formation = [[1, 1]]
const WIDE: Formation = [[0, 0], [1, 2]]
const COLUMN: Formation = [[0, 1], [1, 4]]
const LINE: Formation = [[0, 0], [0, 1]]
const ROW: Formation = [[0, 0], [1, 1], [0, 2]]
const WEDGE: Formation = [[0, 1], [1, 3], [1, 5]]

/** 章内按这个顺序循环布阵。第一章放缓，前三关另有教学阵容。 */
const OPENING_MARCH = [FRONT, BACK, COLUMN, FRONT, WIDE, COLUMN]
const MARCH = [FRONT, WIDE, COLUMN, BACK, LINE, ROW, FRONT, WIDE, COLUMN, BACK, LINE, WEDGE]

function formationOf(chapter: number, index: number): Formation {
  const march = chapter === 1 ? OPENING_MARCH : MARCH
  return march[(index - 1) % march.length]
}

export function stageEncounter(stage: StageDef) {
  const opening = OPENING_ENCOUNTERS[stage.id]
  const enemySlots = opening?.slots ?? (stage.isBoss
    ? enemyPositions(stage.enemyIds.length)
    : formationOf(stage.chapter, stage.index).map(([, slot]) => slot))
  const enemies = stage.enemyIds.map((id, index) => {
    const enemy = getEnemy(id)
    const attack = opening?.attack
    if (!attack || attack.slot !== enemySlots[index]) return enemy
    return { ...enemy, skills: [...enemy.skills.filter(s => !s.windUp), windUpSkill(attack.skill)] }
  })
  return { enemies, enemySlots }
}

function buildStages(): StageDef[] {
  const stages: StageDef[] = []
  for (const spec of CHAPTER_SPECS) {
    for (let index = 1; index <= STAGES_PER_CHAPTER; index++) {
      const isBoss = index === STAGES_PER_CHAPTER
      const globalId = (spec.id - 1) * STAGES_PER_CHAPTER + index
      const word = spec.stageWords[(index - 1) % spec.stageWords.length]
      const cycle = Math.floor((index - 1) / spec.stageWords.length)

      const enemyIds = OPENING_ENCOUNTERS[globalId]?.ids ?? (isBoss
        ? [spec.bossEnemyId]
        : formationOf(spec.id, index).map(([kind]) => spec.enemyPool[kind]))

      const scale = stageEnemyScale(spec.id, index, isBoss)

      stages.push({
        id: globalId,
        chapter: spec.id,
        index,
        isBoss,
        name: `${spec.name}·${word}${cycle > 0 ? ` ${cycle + 1}` : ''}`,
        enemyIds,
        enemyScale: scale,
        powerRequired: stagePowerRequired(spec.id, index, isBoss),
        expReward: Math.round(60 * scale),
        silverReward: Math.round(40 * scale),
        dropTableId: isBoss ? `boss_${spec.id}` : `stage_${spec.id}`,
      })
    }
  }
  return stages
}

export const CHAPTERS: readonly ChapterDef[] = CHAPTER_SPECS.map((spec) => ({
  id: spec.id,
  name: spec.name,
  theme: spec.theme,
  intro: spec.intro,
  stageCount: STAGES_PER_CHAPTER,
  bossEnemyId: spec.bossEnemyId,
}))

export const STAGES: readonly StageDef[] = buildStages()

export const STAGE_INDEX = new Map(STAGES.map((s) => [s.id, s]))

export function getStage(id: number): StageDef {
  const stage = STAGE_INDEX.get(id)
  if (!stage) throw new Error(`未知关卡：${id}`)
  return stage
}

export function getChapter(id: number): ChapterDef {
  const chapter = CHAPTERS.find((c) => c.id === id)
  if (!chapter) throw new Error(`未知章节：${id}`)
  return chapter
}

/**
 * **某章的关卡名素材（只读访问器）**。
 *
 * ⚠ **为什么需要它**：`stageWords` 原本只活在模块内的 `CHAPTER_SPECS` 里、
 *   没有导出 ⇒ 章节路线节点（「营地外沿 / 枯井 / 干渠 …」）没法复用这份词表，
 *   表现层与 systems 就只能各写一份（铁律 #8：同一件事只有一份）。
 *   ⇒ 路线节点名**只从这里取**，谁都不许自己拼。
 *
 * ⚠ **不要从 `STAGES[].name` 反解词**：`荒原之息·营地外沿 2` 是**展示串**，
 *   不是数据源（第 2 / 3 / 4 轮会带后缀）。
 *
 * @returns 该章的词表副本（调用方改不动配置本身）
 */
export function chapterStageWords(chapterId: number): readonly string[] {
  const spec = CHAPTER_SPECS.find((s) => s.id === chapterId)
  return spec ? [...spec.stageWords] : []
}

/** 关卡总 */
export const TOTAL_STAGES = STAGES.length
